import "../../note-editor.css";
import { ActionIcon } from "../IconButton";
import {
  noteHeadingLevels,
  noteTextFonts,
  noteTextColors,
  type NoteHeadingLevel,
} from "../../types/NoteBlock";
import RichNoteInput from "./RichNoteInput";
import FormattedNoteText from "./FormattedNoteText";
import {
  getNoteInputRange,
  insertNoteInputText,
  readNoteInput,
  readNoteSelectionRange,
  selectNoteInput,
  type NoteSelectionRange,
} from "../../utils/noteInputSelection";
import {
  applyTextFormat,
  editFormattedText,
  sliceTextBlock,
  splitSelectedNoteBlocks,
  textFormatAt,
  type FormattableTextBlock,
} from "../../utils/noteTextFormats";
import NoteTableEditor from "./NoteTableEditor";
import NotePageIcon from "./NotePageIcon";
import SiteLink from "./SiteLink";
import NoteFileLink from "./NoteFileLink";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import type { Note } from "../../types/Note";
import {
  groupNoteRows,
  noteHasBodyContent,
  readCopiedNoteBlocks,
  readSiteUrl,
  type BlockDropPosition,
} from "../../utils/noteBlocks";
import type {
  NoteBlock,
  NoteTextFormat,
  SlashMenuOption,
} from "../../types/NoteBlock";
import type {
  ClipboardEvent,
  DragEvent,
  KeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";

const colorLabels = { red: "빨강", blue: "파랑", green: "초록", purple: "보라" } as const;

// 블록을 추가하거나 이동한 뒤 대상 입력칸으로 커서를 옮긴다.
function focusNoteBlock(
  root: HTMLDivElement | null,
  id: string,
  caret: number | "end" = 0,
) {
  const block = root?.querySelector<HTMLElement>(
    `[data-block-id="${CSS.escape(id)}"]`,
  );
  if (!block) return;

  const input =
    block.querySelector<HTMLElement>(
      ".note-rich-input, .note-block-heading, .note-table-editor input, .note-code-body",
    ) ?? block;
  input.focus({ preventScroll: true });
  if (input instanceof HTMLDivElement && input.matches(".note-rich-input")) {
    selectNoteInput(
      input,
      caret === "end" ? readNoteInput(input).text.length : caret,
    );
  }
}

function removeSlashLine(
  block: Extract<NoteBlock, { type: "TEXT" }>,
  text: string,
  lineStart: number,
  lineEnd: number,
) {
  const start =
    lineEnd === text.length ? Math.max(0, lineStart - 1) : lineStart;
  const end = Math.min(text.length, lineEnd + 1);
  return editFormattedText(
    editFormattedText(block, text),
    text.slice(0, start) + text.slice(end),
  );
}

//KeyboardEvent 브라우저에서 키를 누르는 이벤트

// 부모에서 블록 목록과 변경 함수를 받는다.
interface NoteEditorProps {
  splitDrag?: {
    start: (id: string) => boolean;
    end: () => void;
    canDrop: () => boolean;
    drop: (targetId: string, position: BlockDropPosition) => void;
  };
  onMoveBlockBeside?: (
    draggedId: string,
    targetId: string,
    position: "left" | "right",
  ) => void;
  pageNotes?: Note[];
  currentNoteId?: number;
  blocks: NoteBlock[];
  onUndo?: () => void;
  stickyAction?: { send: () => void; pending: boolean; status: string };
  onTextRangeChange?: (range: NoteSelectionRange | null) => void;
  onCutTextRange?: (range: NoteSelectionRange) => void;
  onCutBlocks?: (ids: string[]) => void;
  onPasteBlocks?: (
    blocks: NoteBlock[],
    targetId?: string,
    range?: { start: number; end: number },
    textSelectionRange?: NoteSelectionRange,
  ) => void;
  onBlockChange: (nextBlock: NoteBlock) => void;
  onInsertBlocks: (id: string, replacement: NoteBlock[]) => void;
  onCreateSubpage?: (sourceBlockId: string) => void;
  onDeleteBlocks: (ids: string[]) => void;
  onMoveSelectedBlocks?: (ids: string[], targetId: string, position: "before" | "after") => void;
  onMoveBlock: (
    draggedId: string,
    targetId: string,
    position: "before" | "after",
  ) => void;
}

//매개변수 꺼내기
// 블록 입력, 선택, 서식 변경과 드래그를 처리한다.
export default function NoteEditor({
  blocks,
  onBlockChange,
  onInsertBlocks,
  onDeleteBlocks,
  onCreateSubpage,
  onMoveBlock,
  onMoveSelectedBlocks,
  onMoveBlockBeside,
  onUndo,
  stickyAction,
  onTextRangeChange,
  onCutTextRange,
  onCutBlocks,
  onPasteBlocks,
  splitDrag,
  pageNotes = [],
  currentNoteId,
}: NoteEditorProps) {
  const [editingCodeId, setEditingCodeId] = useState<string | null>(null);
  const [paragraphTitleId, setParagraphTitleId] = useState<string | null>(null);
  const [blockMenuId, setBlockMenuId] = useState<string | null>(null);
  const blockMenuControlId = useId();
  const blockMenu = useRef<HTMLDivElement>(null);
  const movedBlockHandleId = useRef<string | null>(null);

  useEffect(() => {
    if (!blockMenuId) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      const menu = blockMenu.current;
      if (
        event.target instanceof Node &&
        (menu?.contains(event.target) ||
          menu?.parentElement
            ?.querySelector(".note-block-handle")
            ?.contains(event.target))
      )
        return;
      setBlockMenuId(null);
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [blockMenuId]);

  //dropTarget은 블록 위치를 옮길위치 표시,처음은 null
  const [dropTarget, setDropTarget] = useState<{
    blockId: string;
    position: BlockDropPosition;
  } | null>(null);
  // 옮길 블록을 표시
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);
  const draggedSelection = useRef<string[]>([]);

  const [slashOptionIndex, setSlashOptionIndex] = useState(0);
  const slashMenuElement = useRef<HTMLDivElement>(null);
  const slashOptions: {
    type: SlashMenuOption;
    label: string;
    icon: Parameters<typeof ActionIcon>[0]["icon"];
    level?: NoteHeadingLevel;
  }[] = [
    { type: "TEXT", label: "텍스트", icon: "textFont" },
    ...noteHeadingLevels.map(({ level, label }) => ({
      type: "HEADING" as const,
      icon: "heading" as const,
      label,
      level,
    })),
    { type: "TABLE", label: "표", icon: "table" },
    { type: "CODE", label: "코드 블록", icon: "codeBlock" },
    { type: "COMPACT_CODE", label: "작은 코드 블록", icon: "compactCode" },
  ];
  if (onCreateSubpage)
    slashOptions.push({ type: "SUBPAGE", label: "페이지 생성", icon: "newNote" });
  if (currentNoteId !== undefined)
    slashOptions.push({ type: "LINKPAGE", label: "기존 페이지 연결", icon: "linkPage" });

  const [slashMenu, setSlashMenu] = useState<{
    blockId: string;
    text: string;
    lineStart: number;
    lineEnd: number;
    left: number;
    top: number;
    above: boolean;
  } | null>(null);

  const pageLinkDialog = useRef<HTMLDialogElement>(null);
  const nextBlockFocusId = useRef<string | null>(null);
  const nextBlockCaret = useRef<number | "end">(0);
  const [pageLinkSource, setPageLinkSource] = useState<NonNullable<
    typeof slashMenu
  > | null>(null);
  const [linkedPageId, setLinkedPageId] = useState("");
  const linkablePages = pageNotes.filter((page) => page.id !== currentNoteId);

  // 기존 페이지를 가리키는 링크 블록을 현재 편집 위치에 넣는다.
  function insertPageLink() {
    const page = linkablePages.find((item) => String(item.id) === linkedPageId);
    if (!page || !pageLinkSource) return;
    const { blockId, text, lineStart, lineEnd } = pageLinkSource;
    const block = blocks.find((item) => item.id === blockId);
    if (block?.type !== "TEXT") return;

    const link: NoteBlock = {
      id: crypto.randomUUID(),
      type: "PAGE",
      pageId: page.id,
      reference: true,
      referenceTitle: page.title,
    };
    // 기존 페이지를 가리키는 링크만 삽입하고 페이지 계층은 유지한다.
    pageLinkDialog.current?.close();
    nextBlockFocusId.current = link.id;
    onInsertBlocks(blockId, [
      link,
      removeSlashLine(block, text, lineStart, lineEnd),
    ]);
  }

  useLayoutEffect(() => {
    const menu = slashMenuElement.current;
    const active = menu?.querySelector<HTMLElement>('[data-active="true"]');
    if (!menu || !active) return;
    if (active.offsetTop < menu.scrollTop) {
      menu.scrollTop = active.offsetTop;
    } else if (
      active.offsetTop + active.offsetHeight >
      menu.scrollTop + menu.clientHeight
    ) {
      menu.scrollTop =
        active.offsetTop + active.offsetHeight - menu.clientHeight;
    }
  }, [slashMenu, slashOptionIndex]);

  const [textSelection, setTextSelection] = useState<{
    blockId: string;
    start: number;
    end: number;
    format: NoteTextFormat;
  } | null>(null);

  const selectionMenu = useRef<HTMLDivElement>(null);
  const selectionScroll = useRef<{ page: Element | null; pageTop: number; pane: Element | null; paneTop: number } | null>(null);

  function rememberSelectionScroll() {
    const page = document.scrollingElement;
    const pane = editor.current?.closest(".note-detail-page") ?? null;
    selectionScroll.current = { page, pageTop: page?.scrollTop ?? 0, pane, paneTop: pane?.scrollTop ?? 0 };
  }

  useLayoutEffect(() => {
    const scroll = selectionScroll.current;
    if (!scroll) return;
    selectionScroll.current = null;
    if (scroll.page) scroll.page.scrollTop = scroll.pageTop;
    if (scroll.pane) scroll.pane.scrollTop = scroll.paneTop;
  }, [blocks]);

  useEffect(() => {
    if (!textSelection) return;

    function closeOutside(event: PointerEvent) {
      const menu = selectionMenu.current;
      // 목록 안에서 스크롤하거나 드래그하는 동안에는 메뉴를 유지한다.
      if (menu && !event.composedPath().includes(menu)) setTextSelection(null);
    }

    document.addEventListener("pointerdown", closeOutside, true);
    return () => document.removeEventListener("pointerdown", closeOutside, true);
  }, [textSelection]);

  const editor = useRef<HTMLDivElement>(null);
  const crossBlockRange = useRef<Range | null>(null);
  const crossBlockHighlight = useRef<Highlight | null>(null);
  const textDrag = useRef<{
    pointerId: number;
    anchor: Range;
    crossedBlock: boolean;
  } | null>(null);

  function clearCrossBlockSelection() {
    if (crossBlockHighlight.current && CSS.highlights?.get("note-cross-selection") === crossBlockHighlight.current) {
      CSS.highlights.delete("note-cross-selection");
    }
    crossBlockRange.current = null;
    crossBlockHighlight.current = null;
  }

  useEffect(() => () => clearCrossBlockSelection(), []);

  // 여러 블록에 걸쳐 드래그할 때 처음 선택한 위치를 유지하고 끝점만 옮긴다.
  function extendTextDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = textDrag.current;
    if (
      !drag ||
      event.pointerId !== drag.pointerId ||
      !(event.target instanceof Element)
    )
      return;

    const input = document.elementFromPoint(event.clientX, event.clientY)?.closest(".note-rich-input");
    if (!input || !event.currentTarget.contains(input)) return;
    const anchor = drag.anchor;
    if (!event.currentTarget.contains(anchor.startContainer)) return;
    if (!drag.crossedBlock && input.contains(anchor.startContainer)) return;

    const caret = document.caretRangeFromPoint(event.clientX, event.clientY);
    if (!caret || !input.contains(caret.startContainer)) return;

    // 블록을 넘어가도 처음 누른 글자를 선택의 시작점으로 유지한다.
    drag.crossedBlock = true;
    // 서로 다른 입력칸을 가로지르는 범위는 브라우저 기본 선택과 별도로 보관한다.
    const [first, last] = anchor.compareBoundaryPoints(Range.START_TO_START, caret) <= 0
      ? [anchor, caret] : [caret, anchor];
    const range = document.createRange();
    range.setStart(first.startContainer, first.startOffset);
    range.setEnd(last.startContainer, last.startOffset);
    crossBlockRange.current = range;
    if (CSS.highlights && typeof Highlight !== "undefined") {
      const highlight = new Highlight(range);
      crossBlockHighlight.current = highlight;
      CSS.highlights.set("note-cross-selection", highlight);
    }
  }
  const dropTail = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const menu = selectionMenu.current;
    const root = editor.current;
    if (!textSelection || !menu || !root) return;
    const { blockId, start, end } = textSelection;
    let frame = 0;

    function updatePosition() {
      const input = root?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(blockId)}"] .note-rich-input`);
      if (!menu || !input) {
        if (menu) menu.dataset.offscreen = "true";
        return;
      }

      const pane = input.closest(".note-detail-page");
      const paneRect = pane?.closest('.note-split-panes[data-split="true"]') ? pane.getBoundingClientRect() : null;
      const width = document.documentElement.clientWidth;
      const height = document.documentElement.clientHeight;
      const top = Math.max(0, paneRect?.top ?? 0);
      const bottom = Math.min(height, paneRect?.bottom ?? height);
      const left = Math.max(0, paneRect?.left ?? 0);
      const right = Math.min(width, paneRect?.right ?? width);
      const rects = Array.from(getNoteInputRange(input, start, end).getClientRects());
      const anchor = rects.findLast((rect) =>
        rect.width > 0 && rect.bottom > top && rect.top < bottom && rect.right > left && rect.left < right
      );

      // 선택이 화면 밖으로 나가면 메뉴만 숨겨 열린 목록 상태를 보존한다.
      menu.dataset.offscreen = String(!anchor);
      if (!anchor) return;
      const above = anchor.bottom + menu.offsetHeight + 8 > height && anchor.top > height / 2;
      const anchorY = above ? Math.max(top, anchor.top) - 8 : Math.min(bottom, anchor.bottom) + 8;
      menu.dataset.above = String(above);
      menu.style.left = Math.max(8, Math.min(anchor.right, width - menu.offsetWidth - 8)) + "px";
      menu.style.top = anchorY + "px";
    }

    function schedulePosition() {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(updatePosition);
    }

    updatePosition();
    window.addEventListener("scroll", schedulePosition, true);
    window.addEventListener("resize", schedulePosition);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedulePosition, true);
      window.removeEventListener("resize", schedulePosition);
    };
  }, [textSelection, blocks]);

  function closeOtherFormatLists(menu: HTMLElement, target: EventTarget | null) {
    if (!(target instanceof Node)) return;
    for (const list of menu.querySelectorAll<HTMLDetailsElement>(".note-format-picker[open]")) {
      if (!list.contains(target)) list.open = false;
    }
  }
  const hasBlocks = blocks.length > 0;
  const isSplitEditor = splitDrag !== undefined;

  useLayoutEffect(() => {
    const root = editor.current;
    const tail = dropTail.current;
    if (!root || !tail) return;

    const pane = isSplitEditor
      ? root.closest<HTMLElement>(
          ".note-split-panes[data-split='true'] > .note-detail-page",
        )
      : null;
    let frame = 0;

    function fitDropTail() {
      if (!tail) return;
      const viewportBottom = document.documentElement.clientHeight;
      const bottom = Math.min(
        viewportBottom,
        pane?.getBoundingClientRect().bottom ?? viewportBottom,
      );
      // 스크롤할 때마다 문서가 길어지지 않도록 기준 위치를 고정한다.
      const top =
        tail.getBoundingClientRect().top + (pane?.scrollTop ?? window.scrollY);
      const available = bottom - top - 10;
      tail.style.blockSize = available > 0 ? `${available}px` : "";
    }

    function scheduleFit() {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(fitDropTail);
    }

    fitDropTail();
    const observer = new ResizeObserver(scheduleFit);
    observer.observe(root);
    if (pane) observer.observe(pane);
    window.addEventListener("resize", scheduleFit);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", scheduleFit);
      window.cancelAnimationFrame(frame);
    };
  }, [hasBlocks, isSplitEditor]);

  // 다음 블록이 있으면 그곳으로 이동하고 마지막이면 입력할 자리를 만든다.
  function advanceFromBlock(block: NoteBlock) {
    const next = blocks[blocks.findIndex((item) => item.id === block.id) + 1];
    if (next) {
      focusNoteBlock(editor.current, next.id);
      return;
    }

    const id = crypto.randomUUID();
    nextBlockFocusId.current = id;
    onInsertBlocks(block.id, [block, { id, type: "TEXT", text: "" }]);
  }

  function deleteEmptyBlock(
    event: KeyboardEvent<HTMLElement>,
    block: Extract<NoteBlock, { text: string }>,
    value: string,
  ) {
    if (
      event.key !== "Backspace" ||
      event.nativeEvent.isComposing ||
      value !== ""
    )
      return false;
    event.preventDefault();
    if (event.repeat) return true;

    const index = blocks.findIndex((item) => item.id === block.id);
    const adjacent = blocks[index - 1] ?? blocks[index + 1];
    setTextSelection(null);
    setSelectedBlockIds([]);
    if (block.type === "CODE") setEditingCodeId(null);
    if (adjacent) {
      nextBlockFocusId.current = adjacent.id;
      nextBlockCaret.current = index > 0 ? "end" : 0;
      onDeleteBlocks([block.id]);
    } else {
      const id = crypto.randomUUID();
      nextBlockFocusId.current = id;
      onInsertBlocks(block.id, [{ id, type: "TEXT", text: "" }]);
    }
    return true;
  }

  useLayoutEffect(() => {
    const id = nextBlockFocusId.current;
    if (!id) return;

    nextBlockFocusId.current = null;
    focusNoteBlock(editor.current, id, nextBlockCaret.current);
    nextBlockCaret.current = 0;
  }, [blocks]);

  useLayoutEffect(() => {
    const id = movedBlockHandleId.current;
    if (!id) return;
    movedBlockHandleId.current = null;
    // 행이 새로 렌더링된 뒤 이동한 블록의 손잡이에 포커스를 돌려준다.
    editor.current
      ?.querySelector<HTMLButtonElement>(
        `[data-block-id="${CSS.escape(id)}"] > .note-block-handle`,
      )
      ?.focus();
  }, [blocks, blockMenuId]);

  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([]);
  const [dragRect, setDragRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  const skipCodeClick = useRef(false);

  // 편집기 바깥에서 시작한 드래그도 노트 블록 선택에 사용한다.
  useEffect(() => {
    let start: { x: number; y: number; pointerId: number } | null = null;
    let pointer: { x: number; y: number } | null = null;
    let scrollArea: Element | null = null;
    let frame = 0;

    function pointerDown(event: PointerEvent) {
      skipCodeClick.current = false;
      if (
        event.pointerType !== "mouse" ||
        event.button !== 0 ||
        event.defaultPrevented
      )
        return;
      if (
        !(event.target instanceof Element) ||
        event.target.matches(".note-image-resize")
      )
        return;
      //분할화면 블록이 양쪽에 동시에 선택 되지않게함
      const pane = editor.current?.closest(".note-detail-page");
      const isSplit = pane?.closest('[data-split="true"]');
      if (isSplit && !pane?.contains(event.target)) return;

      if (
        event.target.closest(
          "input, textarea, select, button, a, label, [contenteditable], [data-block-drag], [role='button'], dialog, [role='dialog']",
        )
      )
        return;
      if (
        event.clientX >= document.documentElement.clientWidth ||
        event.clientY >= document.documentElement.clientHeight
      )
        return;

      event.preventDefault();
      const root = editor.current;
      if (!root) return;
      // 시작점은 본문을 기준으로 저장해 휠을 굴려도 같은 위치를 가리킨다.
      start = {
        x: event.clientX,
        y: event.clientY - root.getBoundingClientRect().top,
        pointerId: event.pointerId,
      };
      pointer = { x: event.clientX, y: event.clientY };
      scrollArea = isSplit && pane ? pane : document.scrollingElement;
    }

    function selectionBounds() {
      const root = editor.current;
      if (!root || !start || !pointer) return null;
      const anchorY = root.getBoundingClientRect().top + start.y;
      return {
        left: Math.min(start.x, pointer.x),
        right: Math.max(start.x, pointer.x),
        top: Math.min(anchorY, pointer.y),
        bottom: Math.max(anchorY, pointer.y),
      };
    }

    function viewportBounds() {
      const pane =
        scrollArea && scrollArea !== document.scrollingElement
          ? scrollArea.getBoundingClientRect()
          : null;
      return {
        top: Math.max(0, pane?.top ?? 0),
        bottom: Math.min(window.innerHeight, pane?.bottom ?? window.innerHeight),
      };
    }

    function updateSelection() {
      const bounds = selectionBounds();
      const root = editor.current;
      if (!root || !bounds) return [];

      const { left, right, top, bottom } = bounds;
      if (Math.hypot(right - left, bottom - top) < 4) {
        setDragRect(null);
        return [];
      }
      const visible = viewportBounds();
      const visibleTop = Math.max(top, visible.top);
      const visibleBottom = Math.max(visibleTop, Math.min(bottom, visible.bottom));
      setDragRect({ left, top: visibleTop, width: right - left, height: visibleBottom - visibleTop });

      const ids: string[] = [];
      for (const element of root.querySelectorAll<HTMLElement>("[data-block-id]")) {
        const rect = element.getBoundingClientRect();
        const id = element.dataset.blockId;
        if (id && rect.left <= right && rect.right >= left && rect.top <= bottom && rect.bottom >= top) {
          ids.push(id);
        }
      }
      return ids;
    }

    // 드래그가 화면 가장자리에 닿으면 스크롤하면서 선택 범위를 갱신한다.
    function tick() {
      frame = 0;
      if (!start || !pointer) return;
      const viewport = viewportBounds();
      const edge = 36;
      // 화면 위아래 가장자리에서 드래그를 유지하면 본문도 함께 스크롤한다.
      const distance = pointer.y > viewport.bottom - edge
        ? pointer.y - (viewport.bottom - edge)
        : Math.min(0, pointer.y - (viewport.top + edge));
      const before = scrollArea?.scrollTop;
      if (scrollArea && distance) {
        const bounds = selectionBounds();
        if (bounds && bounds.bottom - bounds.top >= 4) {
          scrollArea.scrollTop += Math.sign(distance) * Math.min(24, Math.ceil(Math.abs(distance) / 2));
        }
      }
      setSelectedBlockIds(updateSelection());
      if (scrollArea?.scrollTop !== before) scheduleSelection();
    }

    function scheduleSelection() {
      if (start && !frame) frame = window.requestAnimationFrame(tick);
    }

    function pointerMove(event: PointerEvent) {
      if (event.pointerId !== start?.pointerId) return;
      pointer = { x: event.clientX, y: event.clientY };
      scheduleSelection();
    }

    function endDrag() {
      start = null;
      pointer = null;
      scrollArea = null;
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      setDragRect(null);
    }

    function pointerUp(event: PointerEvent) {
      if (!start || event.pointerId !== start.pointerId || event.button !== 0) return;
      pointer = { x: event.clientX, y: event.clientY };
      const bounds = selectionBounds();
      skipCodeClick.current = Boolean(bounds &&
        Math.hypot(bounds.right - bounds.left, bounds.bottom - bounds.top) >= 4);
      const ids = updateSelection();
      setSelectedBlockIds(ids);
      if (ids.length > 0) {
        setEditingCodeId(null);
        editor.current?.focus({ preventScroll: true });
      }
      endDrag();
    }

    window.addEventListener("pointerdown", pointerDown);
    window.addEventListener("pointermove", pointerMove);
    window.addEventListener("pointerup", pointerUp);
    window.addEventListener("pointercancel", endDrag);
    window.addEventListener("blur", endDrag);
    window.addEventListener("scroll", scheduleSelection, true);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scheduleSelection, true);
      window.removeEventListener("pointerdown", pointerDown);
      window.removeEventListener("pointermove", pointerMove);
      window.removeEventListener("pointerup", pointerUp);
      window.removeEventListener("pointercancel", endDrag);
      window.removeEventListener("blur", endDrag);
    };
  }, []);

  function showTextSelection(input: HTMLDivElement, block: FormattableTextBlock) {
    const { start, end, text } = readNoteInput(input);
    if (!text.slice(start, end).trim()) return;

    setTextSelection({ blockId: block.id, start, end, format: textFormatAt(block, start) });
  }

  // 선택한 글자 구간에만 글꼴이나 색상 변경을 적용한다.
  function changeSelectionFormat(change: Partial<NoteTextFormat>) {
    if (!textSelection) return;
    const { blockId, start, end } = textSelection;
    const block = blocks.find((item) => item.id === blockId);
    if (block?.type !== "TEXT" && block?.type !== "CODE" && block?.type !== "HEADING") return;

    rememberSelectionScroll();
    const format = { ...textSelection.format, ...change };
    setTextSelection({ ...textSelection, format });
    onBlockChange(applyTextFormat(block, start, end, change));
  }

  function convertSelection(type: "HEADING" | "CODE" | "TABLE") {
    if (!textSelection) return;
    setTextSelection(null);

    const { blockId, start, end } = textSelection;
    const block = blocks.find((item) => item.id === blockId);
    if (block?.type !== "TEXT" && block?.type !== "CODE") return;

    rememberSelectionScroll();
    const before = block.text.slice(0, start);
    const selected = block.text.slice(start, end);
    const id = before ? crypto.randomUUID() : block.id;
    const converted: NoteBlock =
      type === "HEADING"
        ? { id, type, text: selected, level: 2 }
        : type === "CODE"
          ? { id, type, text: selected, language: "plain" }
          : { id, type, cells: [[selected]] };

    const replacement: NoteBlock[] = [];
    if (before) replacement.push(sliceTextBlock(block, 0, start));
    replacement.push(converted);
    replacement.push(
      sliceTextBlock(block, end, block.text.length, crypto.randomUUID()),
    );
    nextBlockFocusId.current = id;
    onInsertBlocks(blockId, replacement);
  }

  function selectOption(option: SlashMenuOption, level: NoteHeadingLevel = 2) {
    if (!slashMenu) return;
    setSlashMenu(null);

    if (option === "LINKPAGE") {
      setPageLinkSource(slashMenu);
      setLinkedPageId("");
      pageLinkDialog.current?.showModal();
      return;
    }

    if (option === "SUBPAGE" || option === "PAGE") {
      onCreateSubpage?.(slashMenu.blockId);
      return;
    }

    const { blockId, text, lineStart, lineEnd } = slashMenu;
    const original = blocks.find((block) => block.id === blockId);
    if (original?.type !== "TEXT") return;

    const id = crypto.randomUUID();
    const newBlocks = {
      TEXT: { id, type: "TEXT", text: "" },
      HEADING: { id, type: "HEADING", text: "", level },
      CODE: { id, type: "CODE", text: "", language: "plain" },
      COMPACT_CODE: { id, type: "CODE", text: "", language: "plain", compact: true },
      TABLE: {
        id,
        type: "TABLE",
        cells: [
          ["", ""],
          ["", ""],
        ],
      },
    } satisfies Record<typeof option, NoteBlock>;

    nextBlockFocusId.current = id;
    if (option === "COMPACT_CODE") setEditingCodeId(id);
    onInsertBlocks(blockId, [
      newBlocks[option],
      removeSlashLine(original, text, lineStart, lineEnd),
    ]);
  }

  const blockClipboardType = "application/x-ai-notes-blocks";

  // 복사와 잘라내기가 같은 블록 형식을 사용하도록 클립보드에 기록한다.
  function handleCopyBlocks(event: ClipboardEvent<HTMLDivElement>, cut = false) {
    if (!onPasteBlocks) return;
    const range = readNoteSelectionRange(event.currentTarget, crossBlockRange.current ?? undefined);
    const selectedRange = range && splitSelectedNoteBlocks(blocks, range);
    if (!selectedRange && event.target !== event.currentTarget) return;
    if (cut && (selectedRange ? !onCutTextRange : !onCutBlocks)) return;

    const selected = new Set(selectedBlockIds);
    const copied = (selectedRange ? selectedRange.selected : blocks.filter((block) => selected.has(block.id)))
      .map((block) => {
        if (block.type !== "PAGE") return block;
        return {
          ...block,
          referenceTitle: pageNotes.find((note) => note.id === block.pageId)?.title ??
            block.referenceTitle ?? `페이지 ${block.pageId}`,
        };
      });
    if (!copied.length) return;

    const plainText = copied
      .map((block) => {
        switch (block.type) {
          case "PAGE":
            return block.referenceTitle ?? `페이지 ${block.pageId}`;
          case "TABLE":
            return block.cells.map((row) => row.join("\t")).join("\n");
          case "IMAGE":
            return block.alt;
          case "SITE_LINK":
            return block.url;
          case "FILE":
            return block.name;
          case "DIVIDER":
            return "---";
          default:
            return block.text;
        }
      })
      .join("\n\n");

    event.preventDefault();
    // 외부 입력칸에는 텍스트를, 노트 편집기에는 블록 구조를 전달한다.
    event.clipboardData.setData("text/plain", plainText);
    event.clipboardData.setData(blockClipboardType, JSON.stringify(copied));
    if (cut) {
      if (range && selectedRange) onCutTextRange?.(range);
      else {
        onCutBlocks?.(copied.map((block) => block.id));
        setSelectedBlockIds([]);
      }
      clearCrossBlockSelection();
      setTextSelection(null);
      window.getSelection()?.removeAllRanges();
    }
  }

  // 복사한 블록 데이터를 읽어 원래 종류와 서식을 유지한다.
  function handlePasteBlocks(event: ClipboardEvent<HTMLDivElement>) {
    if (!onPasteBlocks) return;
    const targetElement = event.target instanceof Element ? event.target : null;
    const data = event.clipboardData.getData(blockClipboardType);
    const target =
      targetElement?.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
    const textInput =
      targetElement?.closest<HTMLDivElement>(".note-rich-input");
    const pasted = data ? readCopiedNoteBlocks(data) : [];
    // 본문에 주소만 붙여넣을 때 링크 블록을 넣는다.
    if (!data && textInput && blocks.some((block) => block.id === target && block.type === "TEXT") &&
        event.clipboardData.files.length === 0) {
      const url = readSiteUrl(event.clipboardData.getData("text/plain"));
      if (url) pasted.push({ id: crypto.randomUUID(), type: "SITE_LINK", url });
    }
    if (!pasted.length) return;
    const lastSelected = blocks.findLast((block) =>
      selectedBlockIds.includes(block.id),
    )?.id;
    event.preventDefault();
    event.stopPropagation();
    onPasteBlocks(
      pasted,
      target ?? lastSelected,
      textInput ? readNoteInput(textInput) : undefined,
      readNoteSelectionRange(event.currentTarget, crossBlockRange.current ?? undefined) ?? undefined,
    );
    clearCrossBlockSelection();
    setSelectedBlockIds(pasted.map((block) => block.id));
    editor.current?.focus({ preventScroll: true });
  }

  function handleEditorKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (
      onUndo &&
      (event.ctrlKey || event.metaKey) &&
      !event.shiftKey &&
      !event.altKey &&
      event.key.toLowerCase() === "z" &&
      !event.nativeEvent.isComposing &&
      !event.defaultPrevented
    ) {
      event.preventDefault();
      if (!event.repeat) {
        clearCrossBlockSelection();
        setTextSelection(null);
        setSelectedBlockIds([]);
        onUndo();
        // 입력하던 블록이 지워져도 이어서 실행 취소할 수 있게 한다.
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) editor.current?.focus({ preventScroll: true });
        });
      }
      return;
    }

    if (event.target !== event.currentTarget || event.nativeEvent.isComposing) {
      return;
    }
    if (selectedBlockIds.length === 0) return;

    if (event.key === "Escape") {
      setSelectedBlockIds([]);
    }

    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      if (event.repeat) return;

      onDeleteBlocks(selectedBlockIds);
      setSelectedBlockIds([]);
    }
  }

  // 블록 좌우 가장자리는 나란히 배치하고, 가운데는 위아래로 배치한다.
  function startBlockDrag(event: DragEvent<HTMLElement>, blockId: string) {
    setBlockMenuId(null);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", blockId);
    // 선택한 블록에서 드래그를 시작하면 선택 전체를 함께 이동한다.
    draggedSelection.current = onMoveSelectedBlocks && selectedBlockIds.length > 1 &&
      selectedBlockIds.includes(blockId) ? selectedBlockIds : [];
    if (!draggedSelection.current.length && splitDrag?.start(blockId)) {
      event.dataTransfer.setData("application/x-ai-notes-split-block", "move");
    }
    setDraggedBlockId(blockId);
  }

  function finishBlockDrag() {
    draggedSelection.current = [];
    splitDrag?.end();
    setDraggedBlockId(null);
    setDropTarget(null);
  }

  function isSplitDrop(event: DragEvent<HTMLElement>) {
    return (
      event.dataTransfer.types.includes("application/x-ai-notes-split-block") &&
      splitDrag?.canDrop()
    );
  }

  // 포인터가 블록의 어느 쪽에 있는지 보고 삽입 위치를 결정한다.
  function getDropPosition(
    event: DragEvent<HTMLDivElement>,
  ): BlockDropPosition {
    const rect = event.currentTarget.getBoundingClientRect();
    const edge = Math.min(8, rect.height / 4);
    if (event.clientY <= rect.top + edge) return "before";
    if (event.clientY >= rect.bottom - edge) return "after";
    if (onMoveBlockBeside && !draggedSelection.current.length) {
      const x = event.clientX - rect.left;
      if (x < rect.width * 0.25) return "left";
      if (x > rect.width * 0.75) return "right";
    }
    return event.clientY < rect.top + rect.height / 2 ? "before" : "after";
  }

  const dropShadows: Record<BlockDropPosition, string> = {
    before: "inset 0 3px #2563eb",
    after: "inset 0 -3px #2563eb",
    left: "inset 3px 0 #2563eb",
    right: "inset -3px 0 #2563eb",
  };

  const rows = groupNoteRows(blocks);
  const lastRow = rows.at(-1);
  const lastBlock = lastRow?.length === 1 ? lastRow[0] : undefined;
  const trailingInputId =
    lastBlock?.type === "TEXT" && !lastBlock.text.trim() ? lastBlock.id : null;

  function moveBlockFromMenu(
    blockId: string,
    targetId: string | undefined,
    position: "before" | "after",
  ) {
    if (!targetId) return;
    movedBlockHandleId.current = blockId;
    setBlockMenuId(null);
    setSelectedBlockIds([]);
    onMoveBlock(blockId, targetId, position);
  }

  return (
    <div
      style={{ position: "relative" }}
      ref={editor}
      data-note-editor
      tabIndex={-1}
      onKeyDown={handleEditorKeyDown}
      onPointerDown={(event) => {
        if (event.button !== 0 || event.pointerType !== "mouse") return;
        textDrag.current = null;
        if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return;
        clearCrossBlockSelection();

        // 본문 글자에서 드래그를 시작할 때만 선택 시작점을 기록한다.
        const input = event.target.closest(".note-rich-input");
        if (!input) return;
        const anchor = document.caretRangeFromPoint(
          event.clientX,
          event.clientY,
        );
        if (anchor && input.contains(anchor.startContainer)) {
          textDrag.current = {
            pointerId: event.pointerId,
            anchor,
            crossedBlock: false,
          };
        }
      }}
      onPointerMove={(event) => {
        if ((event.buttons & 1) === 0) {
          textDrag.current = null;
          return;
        }
        extendTextDrag(event);
      }}
      onPointerCancel={() => {
        textDrag.current = null;
      }}
      onPointerUp={(event) => {
        if (event.button !== 0) return;
        extendTextDrag(event);
        textDrag.current = null;

        const root = event.currentTarget;
        const crossRange = crossBlockRange.current;
        const range = readNoteSelectionRange(root, crossRange ?? undefined);
        onTextRangeChange?.(range);
        if (crossRange && range) {
          setTextSelection(null);
          // 마우스를 놓은 뒤 복사·잘라내기용 브라우저 선택을 복원한다.
          requestAnimationFrame(() => {
            if (crossBlockRange.current !== crossRange || !root.contains(crossRange.commonAncestorContainer)) return;
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(crossRange);
          });
        }
      }}
      onDoubleClick={(event) => {
        const root = event.currentTarget;
        const input = event.target instanceof Element ? event.target.closest<HTMLDivElement>(".note-rich-input") : null;
        const id = input?.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
        const block = blocks.find((item) => item.id === id);
        if (!input || !block || (block.type !== "TEXT" && block.type !== "CODE" && block.type !== "HEADING")) return;
        // 브라우저가 더블클릭한 단어 범위를 만든 뒤 서식 메뉴와 AI에 전달한다.
        requestAnimationFrame(() => {
          if (!root.contains(input)) return;
          const { start, end, text } = readNoteInput(input);
          const selected = text.slice(start, end);
          if (!selected.trim()) return;
          selectNoteInput(input, start + selected.length - selected.trimStart().length, start + selected.trimEnd().length);
          const range = readNoteSelectionRange(root);
          if (range) {
            onTextRangeChange?.(range);
            showTextSelection(input, block);
          }
        });
      }}
      onClickCapture={(event) => {
        if (!selectedBlockIds.length || !(event.target instanceof Element))
          return;
        const clickedBlockId =
          event.target.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
        if (clickedBlockId && !selectedBlockIds.includes(clickedBlockId)) {
          setSelectedBlockIds([]);
        }
      }}
      onCopy={handleCopyBlocks}
      onCut={(event) => handleCopyBlocks(event, true)}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          skipCodeClick.current ||
          !(event.target instanceof Element) ||
          event.target.closest(
            "input, textarea, select, button, a, label, [contenteditable], [data-block-drag], dialog, .note-code-body, .note-image-resize, .note-table-editor",
          )
        )
          return;

        if (crossBlockRange.current) return;
        const lastText = blocks.findLast((block) => block.type === "TEXT");
        if (lastText) focusNoteBlock(editor.current, lastText.id, "end");
      }}
      onPasteCapture={handlePasteBlocks}
    >
      {rows.map((row, rowIndex) => (
        <div
          key={row[0].id}
          data-text-row={
            row.every((block) => block.type === "TEXT") || undefined
          }
          style={{
            display: "grid",
            gridTemplateColumns:
              row.length === 2 ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)",
            gap: 12,
          }}
        >
          {row.map((block) => {
            // 현재 블록에 메뉴를 표시할지 확인한다.
            const menu = slashMenu?.blockId === block.id ? slashMenu : null;
            const selectedByBox = selectedBlockIds.includes(block.id);
            const blockMenuOpen = blockMenuId === block.id;
            // 이웃 행을 이동 기준으로 사용하고 맨 끝 빈 입력칸은 그대로 둔다.
            const previousRowId =
              block.id === trailingInputId ? undefined : rows[rowIndex - 1]?.[0]?.id;
            const nextRow = rows[rowIndex + 1]?.[0];
            const nextRowId = nextRow?.id === trailingInputId ? undefined : nextRow?.id;
            // 박스로 선택한 코드 블록도 몸통에서 이동할 수 있다.
            const selectedForMove = block.type === "CODE" && selectedByBox;
            const linkedPage =
              block.type === "PAGE"
                ? pageNotes.find((page) => page.id === block.pageId)
                : undefined;
            const linkedTitle =
              block.type === "PAGE"
                ? (linkedPage?.title ??
                  block.referenceTitle ??
                  `페이지 ${block.pageId}`)
                : "";
            return (
              //onDragOver 블록 이동추가
              <div
                key={block.id}
                data-block-id={block.id}
                data-list-number={
                  block.type === "TEXT" ? block.listNumber : undefined
                }
                data-list-item={
                  (block.type === "TEXT" &&
                    (block.listNumber !== undefined ||
                      /^(•|\d+\.) /.test(block.text))) ||
                  undefined
                }
                tabIndex={
                  block.type === "IMAGE" || block.type === "DIVIDER" ? 0 : -1
                }
                data-block-selected={selectedByBox || undefined}
                onBlur={(event) => {
                  if (blockMenuOpen && !event.currentTarget.contains(event.relatedTarget)) {
                    setBlockMenuId(null);
                  }
                }}
                onKeyDown={(event) => {
                  if (
                    !event.defaultPrevented &&
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing &&
                    (event.target === event.currentTarget ||
                      ((block.type === "TABLE" || block.type === "CODE") &&
                        event.target instanceof Element &&
                        event.target.matches("input, .note-code-body")))
                  ) {
                    event.preventDefault();
                    advanceFromBlock(block);
                    return;
                  }
                  if (!blockMenuOpen || event.key !== "Escape") return;
                  event.preventDefault();
                  event.stopPropagation();
                  setBlockMenuId(null);
                  event.currentTarget
                    .querySelector<HTMLButtonElement>(".note-block-handle")
                    ?.focus();
                }}
                onDragOver={(event) => {
                  if (
                    !isSplitDrop(event) &&
                    (!draggedBlockId || draggedBlockId === block.id || draggedSelection.current.includes(block.id))
                  )
                    return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  const position = getDropPosition(event);
                  setDropTarget((previous) =>
                    previous?.blockId === block.id &&
                    previous.position === position
                      ? previous
                      : { blockId: block.id, position },
                  );
                }}
                onDragLeave={(event) => {
                  if (
                    event.relatedTarget instanceof Node &&
                    event.currentTarget.contains(event.relatedTarget)
                  )
                    return;
                  setDropTarget((previous) =>
                    previous?.blockId === block.id ? null : previous,
                  );
                }}
                onDrop={(event) => {
                  if (isSplitDrop(event)) {
                    event.preventDefault();
                    splitDrag?.drop(block.id, getDropPosition(event));
                    setDropTarget(null);
                    return;
                  }
                  if (!draggedBlockId || draggedBlockId === block.id || draggedSelection.current.includes(block.id)) return;
                  event.preventDefault();
                  const position = getDropPosition(event);
                  if (position === "left" || position === "right") {
                    onMoveBlockBeside?.(draggedBlockId, block.id, position);
                  } else if (draggedSelection.current.length) {
                    onMoveSelectedBlocks?.(draggedSelection.current, block.id, position);
                  } else {
                    onMoveBlock(draggedBlockId, block.id, position);
                  }
                  setDraggedBlockId(null);
                  setDropTarget(null);
                }}
                style={{
                  minWidth: 0,
                  // Keep the space between blocks inside their drop targets.
                  paddingBlock:
                    "var(--note-block-margin-start, 8px) var(--note-block-margin-end, 8px)",
                  position: "relative",
                }}
              >
                {dropTarget?.blockId === block.id && (
                  <div
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      inset: 0,
                      zIndex: 1,
                      pointerEvents: "none",
                      boxShadow: dropShadows[dropTarget.position],
                    }}
                  />
                )}
                <button
                  type="button"
                  draggable
                  className="note-block-handle"
                  aria-label={
                    block.type === "TABLE"
                      ? "표 옵션 및 이동 손잡이"
                      : block.type === "TEXT"
                        ? "문단 옵션 및 이동 손잡이"
                        : "블록 옵션 및 이동 손잡이"
                  }
                  aria-expanded={blockMenuOpen}
                  aria-controls={blockMenuOpen ? blockMenuControlId : undefined}
                  onClick={() =>
                    setBlockMenuId((previous) => previous === block.id ? null : block.id)
                  }
                  title="블록 옵션 열기 또는 드래그해서 이동"
                  style={{ cursor: "grab" }}
                  onDragStart={(event) => startBlockDrag(event, block.id)}
                  onDragEnd={finishBlockDrag}
                >
                  ⁝⁝
                </button>
                {blockMenuOpen && (
                  <div
                    id={blockMenuControlId}
                    ref={blockMenu}
                    className="note-slash-menu note-block-options"
                    role="group"
                    aria-label="블록 옵션"
                  >
                    <button
                      type="button"
                      disabled={!previousRowId}
                      onClick={() => moveBlockFromMenu(block.id, previousRowId, "before")}
                    >
                      위로 이동
                    </button>
                    <button
                      type="button"
                      disabled={!nextRowId}
                      onClick={() => moveBlockFromMenu(block.id, nextRowId, "after")}
                    >
                      아래로 이동
                    </button>
                    {block.type === "TEXT" && (
                      <button
                        type="button"
                        onClick={() => {
                          setBlockMenuId(null);
                          setParagraphTitleId(block.id);
                        }}
                      >
                        문단 제목 추가
                      </button>
                    )}
                    {block.type === "TABLE" && (
                      <>
                        <button
                          type="button"
                          aria-pressed={block.headerRow === true}
                          onClick={() => onBlockChange({ ...block, headerRow: !block.headerRow })}
                        >
                          제목 행
                          {block.headerRow && <span aria-hidden="true">✓</span>}
                        </button>
                        <button
                          type="button"
                          aria-pressed={block.headerColumn === true}
                          onClick={() =>
                            onBlockChange({ ...block, headerColumn: !block.headerColumn })
                          }
                        >
                          제목 열
                          {block.headerColumn && <span aria-hidden="true">✓</span>}
                        </button>
                      </>
                    )}
                  </div>
                )}

                {selectedByBox && block.type !== "CODE" && (
                  // 선택한 동안에는 입력칸이나 링크 위에서도 블록을 끌 수 있다.
                  <div
                    aria-hidden="true"
                    className="note-block-drag-surface"
                    draggable
                    data-block-drag
                    onClick={() =>
                      setSelectedBlockIds((ids) =>
                        ids.filter((id) => id !== block.id),
                      )
                    }
                    onDragStart={(event) => {
                      const wrapper = event.currentTarget.parentElement;
                      if (wrapper) {
                        const rect = wrapper.getBoundingClientRect();
                        event.dataTransfer.setDragImage(
                          wrapper,
                          event.clientX - rect.left,
                          event.clientY - rect.top,
                        );
                      }
                      startBlockDrag(event, block.id);
                    }}
                    onDragEnd={finishBlockDrag}
                  />
                )}

                {block.type === "TEXT" && paragraphTitleId === block.id && (
                  <input
                    autoFocus
                    className="note-block-heading"
                    aria-label="문단 제목"
                    placeholder="문단 제목 입력"
                    onBlur={(event) => {
                      setParagraphTitleId(null);
                      const text = event.currentTarget.value.trim();
                      // 제목을 입력한 경우에만 기존 소제목 블록으로 저장한다.
                      if (text) {
                        onInsertBlocks(block.id, [
                          { id: crypto.randomUUID(), type: "HEADING", level: 2, text },
                          block,
                        ]);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing) return;
                      if (event.key !== "Enter" && event.key !== "Escape") return;
                      event.preventDefault();
                      event.stopPropagation();
                      if (event.key === "Escape") event.currentTarget.value = "";
                      event.currentTarget.blur();
                      focusNoteBlock(editor.current, block.id);
                    }}
                  />
                )}

                {block.type === "TABLE" ? (
                  <NoteTableEditor block={block} onChange={onBlockChange} />
                ) : block.type === "HEADING" && block.formats?.length ? (
                  <RichNoteInput
                    block={block}
                    text={block.text}
                    className="note-block-heading"
                    aria-label={noteHeadingLevels[block.level - 1].label}
                    style={{ fontSize: noteHeadingLevels[block.level - 1].size }}
                    onTextInput={(input) => onBlockChange(editFormattedText(block, readNoteInput(input).text))}
                    onKeyDown={(event) => {
                      if (deleteEmptyBlock(event, block, block.text)) return;
                      if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                      event.preventDefault();
                      advanceFromBlock(block);
                    }}
                  />
                ) : block.type === "HEADING" ? (
                  <input
                    className="note-block-heading"
                    aria-label={noteHeadingLevels[block.level - 1].label}
                    placeholder={noteHeadingLevels[block.level - 1].label}
                    value={block.text}
                    onKeyDown={(event) => {
                      if (
                        deleteEmptyBlock(
                          event,
                          block,
                          event.currentTarget.value,
                        )
                      )
                        return;
                      if (
                        event.key !== "Enter" ||
                        event.nativeEvent.isComposing
                      )
                        return;
                      event.preventDefault();
                      advanceFromBlock(block);
                    }}
                    style={{
                      fontSize: noteHeadingLevels[block.level - 1].size,
                    }}
                    onChange={(event) =>
                      onBlockChange({
                        ...block,
                        text: event.currentTarget.value,
                      })
                    }
                  />
                ) : block.type === "FILE" ? (
                  <NoteFileLink block={block} />
                ) : block.type === "SITE_LINK" ? (
                  <SiteLink url={block.url} />
                ) : block.type === "PAGE" ? (
                  <Link
                    className="note-page-block-link"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.clearData();
                      startBlockDrag(event, block.id);
                    }}
                    onDragEnd={finishBlockDrag}
                    to={`/mypage/${block.pageId}`}
                  >
                    <span className="note-page-block-badge">
                      <NotePageIcon
                        noteId={block.pageId}
                        userId={linkedPage?.userId}
                        hasContent={Boolean(
                          linkedPage &&
                          noteHasBodyContent(linkedPage.content, linkedPage.id),
                        )}
                      />
                    </span>
                    <span className="note-title-ellipsis" title={linkedTitle}>
                      {linkedTitle}
                    </span>
                  </Link>
                ) : block.type === "CODE" ? (
                  <div className="note-code-area" data-compact={block.compact || undefined}>
                    {editingCodeId === block.id ? (
                      <RichNoteInput
                        block={block}
                        text={block.text}
                        className="note-code-body"
                        style={{ fontFamily: block.fontFamily ? noteTextFonts[block.fontFamily]?.family : undefined }}
                        aria-label={block.compact ? "작은 코드 블록" : "코드 블록"}
                        focusOnMount
                        onPointerDown={() => setTextSelection(null)}
                        onPointerUp={(event) => showTextSelection(event.currentTarget, block)}
                        onBlur={(event) => {
                          if (event.relatedTarget && !selectionMenu.current?.contains(event.relatedTarget)) {
                            setEditingCodeId(null);
                          }
                        }}
                        onTextInput={(element) => {
                          clearCrossBlockSelection();
                          setTextSelection(null);
                          onBlockChange(editFormattedText(block, element.textContent ?? ""));
                        }}
                        onKeyDown={(event) => {
                          if (deleteEmptyBlock(event, block, event.currentTarget.textContent ?? "")) return;
                          if (event.nativeEvent.isComposing) return;
                          if (event.key === "Escape") {
                            event.preventDefault();
                            setEditingCodeId(null);
                          }
                          if (event.key === "Enter" && event.shiftKey) {
                            event.preventDefault();
                            insertNoteInputText(event.currentTarget, "\n");
                            onBlockChange(editFormattedText(block, event.currentTarget.textContent ?? ""));
                          }
                        }}
                      />
                    ) : (
                      <pre
                        tabIndex={0}
                        className="note-code-body"
                        style={{ fontFamily: block.fontFamily ? noteTextFonts[block.fontFamily]?.family : undefined }}
                        aria-label={block.compact ? "작은 코드 블록 편집" : "코드 블록 편집"}
                        title="클릭하거나 스페이스바를 눌러 편집"
                        onClick={(event) => {
                          // 박스 선택을 끝낼 때 생기는 클릭은 편집을 열지 않는다.
                          if (event.detail > 0 && skipCodeClick.current) return;
                          setSelectedBlockIds([]);
                          setEditingCodeId(block.id);
                        }}
                        onKeyDown={(event) => {
                          if (
                            event.key !== " " ||
                            event.nativeEvent.isComposing
                          )
                            return;
                          event.preventDefault();
                          setSelectedBlockIds([]);
                          setEditingCodeId(block.id);
                        }}
                        draggable={selectedForMove}
                        data-block-drag={selectedForMove ? "" : undefined}
                        onDragStart={(event) => startBlockDrag(event, block.id)}
                        onDragEnd={finishBlockDrag}
                      >
                        <FormattedNoteText block={block} />
                      </pre>
                    )}
                  </div>
                ) : block.type === "DIVIDER" ? (
                  <hr className="note-divider" />
                ) : block.type === "IMAGE" ? (
                  <div className="note-image-resize">
                    <img src={block.src} alt={block.alt} onClick={() => {
                      clearCrossBlockSelection();
                      setSelectedBlockIds([block.id]);
                      editor.current?.focus({ preventScroll: true });
                    }} />
                  </div>
                ) : (
                  <RichNoteInput
                    block={block}
                    aria-label="본문"
                    text={menu?.text ?? block.text}
                    onPointerDown={() => setTextSelection(null)}
                    onPointerUp={(event) => { if (!menu) showTextSelection(event.currentTarget, block); }}
                    onBlur={(event) => {
                      if (
                        menu &&
                        !(
                          event.relatedTarget instanceof Element &&
                          event.relatedTarget.closest("[data-slash-menu]")
                        )
                      ) {
                        setSlashMenu(null);
                      }
                    }}
                    onTextInput={(element) => {
                      clearCrossBlockSelection();
                      setTextSelection(null);
                      const { text, start: selectionStart } =
                        readNoteInput(element);
                      if (text === "---") {
                        const textId = crypto.randomUUID();
                        nextBlockFocusId.current = textId;
                        setSlashMenu(null);
                        onInsertBlocks(block.id, [
                          { id: block.id, rowId: block.rowId, type: "DIVIDER" },
                          { id: textId, type: "TEXT", text: "" },
                        ]);
                        return;
                      }
                      const lineStart =
                        selectionStart === 0
                          ? 0
                          : text.lastIndexOf("\n", selectionStart - 1) + 1;
                      const nextBreak = text.indexOf("\n", selectionStart);
                      const lineEnd =
                        nextBreak === -1 ? text.length : nextBreak;

                      // 현재 줄에 슬래시만 있을 때 본문에 저장하지 않고 메뉴를 연다.
                      if (text.slice(lineStart, lineEnd).trim() === "/") {
                        const blockRect = element
                          .closest("[data-block-id]")
                          ?.getBoundingClientRect();
                        if (!blockRect) return;

                        const selection = window.getSelection();
                        const caret = selection?.rangeCount
                          ? selection.getRangeAt(0).getBoundingClientRect()
                          : null;
                        const anchor = caret?.height
                          ? caret
                          : element.getBoundingClientRect();

                        const above =
                          document.documentElement.clientHeight -
                            anchor.bottom <
                          240;
                        setSlashOptionIndex(0);
                        setSlashMenu({
                          blockId: block.id,
                          text,
                          lineStart,
                          lineEnd,
                          left:
                            Math.min(
                              anchor.left,
                              document.documentElement.clientWidth - 240,
                            ) - blockRect.left,
                          top:
                            (above ? anchor.top - 6 : anchor.bottom + 6) -
                            blockRect.top,
                          above,
                        });
                        return;
                      }

                      setSlashMenu(null);
                      onBlockChange(editFormattedText(block, text));
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.key === "Backspace" &&
                        !event.nativeEvent.isComposing &&
                        !menu
                      ) {
                        const { text, start, end } = readNoteInput(
                          event.currentTarget,
                        );
                        if (
                          block.listNumber !== undefined &&
                          start === 0 &&
                          end === 0
                        ) {
                          event.preventDefault();
                          if (!event.repeat)
                            onBlockChange({ ...block, listNumber: undefined });
                          return;
                        }
                        if (deleteEmptyBlock(event, block, text)) return;
                      }
                      if (
                        event.key === " " &&
                        !event.nativeEvent.isComposing &&
                        !event.ctrlKey &&
                        !event.altKey &&
                        !event.metaKey &&
                        !menu
                      ) {
                        const element = event.currentTarget;
                        const { text, start, end } = readNoteInput(element);
                        const lineStart =
                          start === 0
                            ? 0
                            : text.lastIndexOf("\n", start - 1) + 1;
                        const marker = text.slice(lineStart, start);

                        if (
                          start === end &&
                          block.listNumber === undefined &&
                          (marker === "*" || /^\d{1,9}\.$/.test(marker))
                        ) {
                          event.preventDefault();
                          selectNoteInput(element, lineStart, start);
                          if (marker === "*") {
                            insertNoteInputText(element, "• ");
                            onBlockChange(
                              editFormattedText(
                                block,
                                readNoteInput(element).text,
                              ),
                            );
                          } else {
                            insertNoteInputText(element, "");
                            onBlockChange({
                              ...editFormattedText(
                                block,
                                readNoteInput(element).text,
                              ),
                              listNumber: Number.parseInt(marker, 10),
                            });
                          }
                          setTextSelection(null);
                          return;
                        }
                      }
                      if (menu && !event.nativeEvent.isComposing) {
                        if (
                          event.key === "ArrowDown" ||
                          event.key === "ArrowUp"
                        ) {
                          event.preventDefault();
                          const step = event.key === "ArrowDown" ? 1 : -1;
                          setSlashOptionIndex(
                            (index) =>
                              (index + step + slashOptions.length) %
                              slashOptions.length,
                          );
                          return;
                        }
                        if (event.key === "Enter" && !event.shiftKey) {
                          event.preventDefault();
                          const option =
                            slashOptions[slashOptionIndex] ?? slashOptions[0];
                          selectOption(option.type, option.level);
                          return;
                        }
                      }
                      if (
                        event.key === "Enter" &&
                        event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        insertNoteInputText(event.currentTarget, "\n");
                        onBlockChange(
                          editFormattedText(
                            block,
                            readNoteInput(event.currentTarget).text,
                          ),
                        );
                        setSlashMenu(null);
                        setTextSelection(null);
                        return;
                      }
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing &&
                        !menu
                      ) {
                        event.preventDefault();
                        const {
                          text: value,
                          start: selectionStart,
                          end: selectionEnd,
                        } = readNoteInput(event.currentTarget);
                        if (block.listNumber !== undefined) {
                          setTextSelection(null);
                          const formatted = editFormattedText(block, value);
                          if (!value.trim()) {
                            onBlockChange({
                              ...formatted,
                              listNumber: undefined,
                            });
                          } else {
                            const id = crypto.randomUUID();
                            nextBlockFocusId.current = id;
                            onInsertBlocks(block.id, [
                              sliceTextBlock(formatted, 0, selectionStart),
                              {
                                ...sliceTextBlock(
                                  formatted,
                                  selectionEnd,
                                  value.length,
                                  id,
                                ),
                                listNumber: block.listNumber + 1,
                              },
                            ]);
                          }
                          return;
                        }
                        const marker = /^(•|(\d+)\.) /.exec(value);
                        if (marker && !value.slice(marker[0].length).trim()) {
                          setTextSelection(null);
                          onBlockChange(editFormattedText(block, ""));
                          return;
                        }
                        if (marker && selectionStart >= marker[0].length) {
                          const id = crypto.randomUUID();
                          const prefix = marker[2]
                            ? String(Number(marker[2]) + 1) + ". "
                            : "• ";
                          const formatted = editFormattedText(block, value);
                          const tail = sliceTextBlock(
                            formatted,
                            selectionEnd,
                            value.length,
                            id,
                          );
                          nextBlockFocusId.current = id;
                          nextBlockCaret.current = prefix.length;
                          setTextSelection(null);
                          onInsertBlocks(block.id, [
                            sliceTextBlock(formatted, 0, selectionStart),
                            editFormattedText(tail, prefix + tail.text),
                          ]);
                          return;
                        }
                        // 일반 Enter는 다음 블록으로 건너가지 않고 새 텍스트 블록을 만든다.
                        const formatted = editFormattedText(block, value);
                        const id = crypto.randomUUID();
                        nextBlockFocusId.current = id;
                        setTextSelection(null);
                        onInsertBlocks(block.id, [
                          sliceTextBlock(
                            formatted,
                            0,
                            selectionStart,
                          ),
                          sliceTextBlock(
                            formatted,
                            selectionEnd,
                            value.length,
                            id,
                          ),
                        ]);
                        return;
                      }
                      if (
                        event.key === "Escape" &&
                        textSelection &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        setTextSelection(null);
                        return;
                      }
                      if (
                        event.key !== "Escape" ||
                        event.nativeEvent.isComposing ||
                        !menu
                      )
                        return;
                      event.preventDefault();
                      setSlashMenu(null);
                      const line = menu.text
                        .slice(menu.lineStart, menu.lineEnd)
                        .replace("/", "");
                      const text =
                        menu.text.slice(0, menu.lineStart) +
                        line +
                        menu.text.slice(menu.lineEnd);
                      if (text !== block.text)
                        onBlockChange(editFormattedText(block, text));
                    }}
                  />
                )}

                {/* 슬래시를 입력한 블록에 메뉴를 띄운다. */}
                {menu && (
                  <div
                    className="note-slash-menu"
                    data-slash-menu
                    ref={slashMenuElement}
                    style={{
                      left: menu.left,
                      top: menu.top,
                      right: "auto",
                      transform: menu.above ? "translateY(-100%)" : undefined,
                    }}
                    role="group"
                    aria-label="블록 메뉴"
                  >
                    <strong>블록 추가</strong>
                    {slashOptions.map(({ type, label, icon, level }, index) => (
                      <button
                        key={label}
                        type="button"
                        data-active={index === slashOptionIndex || undefined}
                        onPointerEnter={() => setSlashOptionIndex(index)}
                        onClick={() => selectOption(type, level)}
                      >
                        <ActionIcon icon={icon} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {blocks.at(-1) && (
        <div
          ref={dropTail}
          className="note-editor-drop-tail"
          aria-hidden="true"
          onDragOver={(event) => {
            const lastId = blocks.findLast((block) => !draggedSelection.current.includes(block.id))?.id;
            if (
              !lastId ||
              (!isSplitDrop(event) &&
                (!draggedBlockId || draggedBlockId === lastId))
            )
              return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setDropTarget((current) =>
              current?.blockId === lastId && current.position === "after"
                ? current
                : { blockId: lastId, position: "after" },
            );
          }}
          onDragLeave={() => setDropTarget(null)}
          onDrop={(event) => {
            const lastId = blocks.findLast((block) => !draggedSelection.current.includes(block.id))?.id;
            if (!lastId) return;

            if (isSplitDrop(event)) {
              event.preventDefault();
              splitDrag?.drop(lastId, "after");
            } else if (draggedSelection.current.length) {
              event.preventDefault();
              onMoveSelectedBlocks?.(draggedSelection.current, lastId, "after");
            } else if (draggedBlockId && draggedBlockId !== lastId) {
              event.preventDefault();
              onMoveBlock(draggedBlockId, lastId, "after");
            }
            setDropTarget(null);
          }}
        />
      )}

      {textSelection &&
        createPortal(
          <div
            className="note-slash-menu note-selection-menu"
            role="group"
            aria-label="선택한 텍스트 서식과 블록 변환"
            ref={selectionMenu}
            onPointerDownCapture={(event) => closeOtherFormatLists(event.currentTarget, event.target)}
            onFocusCapture={(event) => closeOtherFormatLists(event.currentTarget, event.target)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setTextSelection(null);
            }}
          >
            <strong>선택한 텍스트</strong>
            <div className="note-selection-format">
              <div className="note-format-picker-field">
                <span className="note-selection-label">
                  <ActionIcon icon="textFont" />
                  글꼴
                </span>
                <details className="note-format-picker">
                  <summary aria-label="글꼴 선택">
                    <span style={{ fontFamily: textSelection.format.fontFamily ? noteTextFonts[textSelection.format.fontFamily].family : undefined }}>{textSelection.format.fontFamily ? noteTextFonts[textSelection.format.fontFamily].label : "기본"}</span>
                    <span aria-hidden="true">▾</span>
                  </summary>
                  <div className="note-format-options" role="group" aria-label="글꼴 목록">
                    {([{ value: undefined, label: "기본", family: undefined },
                      ...Object.entries(noteTextFonts).map(([value, font]) => ({
                        value: value as keyof typeof noteTextFonts,
                        ...font,
                      })),
                    ]).map(({ value, label, family }) => (
                      <button
                        key={value ?? "default"}
                        type="button"
                        aria-pressed={textSelection.format.fontFamily === value}
                        onClick={(event) => {
                          const picker = event.currentTarget.closest("details");
                          changeSelectionFormat({ fontFamily: value });
                          picker?.querySelector("summary")?.focus({ preventScroll: true });
                          if (picker) picker.open = false;
                        }}
                      >
                        <span style={{ fontFamily: family }}>{label}</span>
                        <span className="note-font-sample" aria-hidden="true" style={{ fontFamily: family }}>
                          가Aa
                        </span>
                      </button>
                    ))}
                  </div>
                </details>
              </div>
              <label>
                <span className="note-selection-label">
                  <ActionIcon icon="textSize" />
                  크기
                </span>
                <select
                  value={textSelection.format.fontSize ?? 16}
                  onChange={(event) => {
                    const fontSize = Number(
                      event.currentTarget.value,
                    ) as NoteTextFormat["fontSize"];
                    changeSelectionFormat({ fontSize });
                  }}
                >
                  {[14, 16, 20, 24, 32].map((size) => (
                    <option key={size} value={size}>
                      {size}px
                    </option>
                  ))}
                </select>
              </label>
              <div className="note-format-picker-field">
                <span className="note-selection-label">
                  <ActionIcon icon="textColor" />
                  색상
                </span>
                <details className="note-format-picker">
                  <summary aria-label="글자색 선택">
                    <span className="note-color-swatch" aria-hidden="true" style={{
                      backgroundColor: textSelection.format.color ? noteTextColors[textSelection.format.color] : "currentColor",
                    }} />
                    <span>{textSelection.format.color ? colorLabels[textSelection.format.color] : "기본"}</span>
                    <span aria-hidden="true">▾</span>
                  </summary>
                  <div className="note-format-options" role="group" aria-label="글자색 목록">
                    {([[undefined, "기본"], ...Object.entries(colorLabels)] as [NoteTextFormat["color"], string][]).map(([color, label]) => (
                      <button
                        key={color ?? "default"}
                        type="button"
                        aria-pressed={textSelection.format.color === color}
                        onClick={(event) => {
                          const picker = event.currentTarget.closest("details");
                          changeSelectionFormat({ color });
                          picker?.querySelector("summary")?.focus({ preventScroll: true });
                          if (picker) picker.open = false;
                        }}
                      >
                        <span>{label}</span>
                        <span className="note-color-swatch" aria-hidden="true" style={{
                          backgroundColor: color ? noteTextColors[color] : "currentColor",
                        }} />
                      </button>
                    ))}
                  </div>
                </details>
              </div>
              <label className="note-selection-bold">
                <input
                  type="checkbox"
                  checked={textSelection.format.bold ?? false}
                  onChange={(event) => {
                    const bold = event.currentTarget.checked;
                    changeSelectionFormat({ bold });
                  }}
                />
                <span className="note-selection-label">
                  <ActionIcon icon="textBold" />
                  굵게
                </span>
              </label>
            </div>
            <button type="button" onClick={() => convertSelection("HEADING")}>
              <ActionIcon icon="heading" />
              소제목
            </button>
            <button type="button" onClick={() => convertSelection("CODE")}>
              <ActionIcon icon="codeBlock" />
              코드 블록
            </button>
            <button
              type="button"
              aria-pressed={Boolean(textSelection.format.code)}
              onClick={() => changeSelectionFormat({ code: !textSelection.format.code })}
            >
              <ActionIcon icon="codeBlock" />
              인라인 코드
            </button>
            <button type="button" onClick={() => convertSelection("TABLE")}>
              <ActionIcon icon="table" />표
            </button>
            {stickyAction && (
              <>
                <button
                  type="button"
                  disabled={stickyAction.pending}
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={stickyAction.send}
                >
                  <ActionIcon icon="stickyNote" />
                  {stickyAction.pending ? "보내는 중…" : "포스트잇으로 보내기"}
                </button>
                {stickyAction.status && (
                  <p className="note-sticky-status" role="status">{stickyAction.status}</p>
                )}
              </>
            )}
          </div>,
          document.body,
        )}

      {currentNoteId !== undefined && (
        <dialog
          ref={pageLinkDialog}
          aria-label="기존 페이지 연결"
          onClose={() => setPageLinkSource(null)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              insertPageLink();
            }}
          >
            <h2>기존 페이지 연결</h2>
            {linkablePages.length ? (
              <label>
                연결할 내 자료{" "}
                <select
                  value={linkedPageId}
                  onChange={(event) =>
                    setLinkedPageId(event.currentTarget.value)
                  }
                >
                  <option value="">자료 선택</option>
                  {linkablePages.map((page) => (
                    <option key={page.id} value={page.id}>
                      {page.title.trim() || "제목 없음"}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p>연결할 다른 자료가 없습니다.</p>
            )}
            <button type="submit" disabled={!linkedPageId}>
              연결
            </button>
            <button
              type="button"
              onClick={() => pageLinkDialog.current?.close()}
            >
              취소
            </button>
          </form>
        </dialog>
      )}

      {dragRect &&
        createPortal(
          <div
            aria-hidden="true"
            style={{
              position: "fixed",
              zIndex: 1000,
              ...dragRect,
              pointerEvents: "none",
              border: "1px solid #2583ff",
              backgroundColor: "rgba(37,131,255,0.2)",
            }}
          />,
          document.body,
        )}
    </div>
  );
  //마우스 드레그 선택하기
}
