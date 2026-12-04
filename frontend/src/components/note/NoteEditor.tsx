import { ActionIcon } from "../IconButton";
import {
  noteHeadingLevels,
  noteTextFonts,
  type NoteHeadingLevel,
} from "../../types/NoteBlock";
import RichNoteInput from "./RichNoteInput";
import {
  insertNoteInputText,
  readNoteInput,
  selectNoteInput,
} from "../../utils/noteInputSelection";
import {
  applyTextFormat,
  editFormattedText,
  sliceTextBlock,
  textFormatAt,
} from "../../utils/noteTextFormats";
import NoteTableEditor from "./NoteTableEditor";
import NotePageIcon from "./NotePageIcon";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import type { Note } from "../../types/Note";
import { groupNoteRows, noteHasBodyContent, readCopiedNoteBlocks, type BlockDropPosition } from "../../utils/noteBlocks";
import type {
  NoteBlock,
  NoteTextFormat,
  SlashMenuOption,
} from "../../types/NoteBlock";
import type { ClipboardEvent, DragEvent, KeyboardEvent } from "react";

function focusNoteBlock(root: HTMLDivElement | null, id: string, caret: number | "end" = 0) {
  const block = root?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`);
  if (!block) return;

  const input = block.querySelector<HTMLElement>(
    ".note-rich-input, .note-block-heading, .note-table-editor input, .note-code-body",
  ) ?? block;
  input.focus();
  if (input instanceof HTMLDivElement && input.matches(".note-rich-input")) {
    selectNoteInput(input, caret === "end" ? readNoteInput(input).text.length : caret);
  }
}

function removeSlashLine(
  block: Extract<NoteBlock, { type: "TEXT" }>,
  text: string,
  lineStart: number,
  lineEnd: number,
) {
  const start = lineEnd === text.length ? Math.max(0, lineStart - 1) : lineStart;
  const end = Math.min(text.length, lineEnd + 1);
  return editFormattedText(editFormattedText(block, text), text.slice(0, start) + text.slice(end));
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
  onPasteBlocks?: (
    blocks: NoteBlock[],
    targetId?: string,
    range?: { start: number; end: number },
  ) => void;
  onBlockChange: (nextBlock: NoteBlock) => void;
  onInsertBlocks: (id: string, replacement: NoteBlock[]) => void;
  onCreateSubpage?: (sourceBlockId: string) => void;
  onDeleteBlocks: (ids: string[]) => void;
  onMoveBlock: (
    draggedId: string,
    targetId: string,
    position: "before" | "after",
  ) => void;
}

//매개변수 꺼내기
export default function NoteEditor({
  blocks,
  onBlockChange,
  onInsertBlocks,
  onDeleteBlocks,
  onCreateSubpage,
  onMoveBlock,
  onMoveBlockBeside,
  onUndo,
  onPasteBlocks,
  splitDrag,
  pageNotes = [],
  currentNoteId,
}: NoteEditorProps) {
  const [editingCodeId, setEditingCodeId] = useState<string | null>(null);
  const [tableMenuId, setTableMenuId] = useState<string | null>(null);
  const tableMenu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!tableMenuId) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      const menu = tableMenu.current;
      if (event.target instanceof Node &&
          (menu?.contains(event.target) ||
            menu?.parentElement?.querySelector(".note-block-handle")?.contains(event.target))) return;
      setTableMenuId(null);
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [tableMenuId]);

  //dropTarget은 블록 위치를 옮길위치 표시,처음은 null
  const [dropTarget, setDropTarget] = useState<{
    blockId: string;
    position: BlockDropPosition;
  } | null>(null);
  // 옮길 블록을 표시
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);

  const [slashOptionIndex, setSlashOptionIndex] = useState(0);
  const slashMenuElement = useRef<HTMLDivElement>(null);
  const slashOptions: {
    type: SlashMenuOption;
    label: string;
    level?: NoteHeadingLevel;
  }[] = [
    { type: "TEXT", label: "텍스트" },
    ...noteHeadingLevels.map(({ level, label }) => ({
      type: "HEADING" as const,
      label,
      level,
    })),
    { type: "TABLE", label: "표" },
    { type: "CODE", label: "코드 블록" },
  ];
  if (onCreateSubpage)
    slashOptions.push({ type: "SUBPAGE", label: "페이지 생성" });
  if (currentNoteId !== undefined)
    slashOptions.push({ type: "LINKPAGE", label: "기존 페이지 연결" });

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
  const [pageLinkSource, setPageLinkSource] = useState<NonNullable<typeof slashMenu> | null>(null);
  const [linkedPageId, setLinkedPageId] = useState("");
  const linkablePages = pageNotes.filter((page) => page.id !== currentNoteId);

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
    onInsertBlocks(blockId, [link, removeSlashLine(block, text, lineStart, lineEnd)]);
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
    left: number;
    top: number;
    above: boolean;
    format: NoteTextFormat;
  } | null>(null);

  const selectionMenu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!textSelection) return;

    function closeSelectionMenu() {
      setTextSelection(null);
    }

    function closeOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !selectionMenu.current?.contains(event.target)
      ) {
        closeSelectionMenu();
      }
    }

    window.addEventListener("pointerdown", closeOutside);
    window.addEventListener("resize", closeSelectionMenu);
    window.addEventListener("scroll", closeSelectionMenu, true);
    return () => {
      window.removeEventListener("pointerdown", closeOutside);
      window.removeEventListener("resize", closeSelectionMenu);
      window.removeEventListener("scroll", closeSelectionMenu, true);
    };
  }, [textSelection]);

  const editor = useRef<HTMLDivElement>(null);
  const dropTail = useRef<HTMLDivElement>(null);
  const hasBlocks = blocks.length > 0;
  const isSplitEditor = splitDrag !== undefined;

  useLayoutEffect(() => {
    const root = editor.current;
    const tail = dropTail.current;
    if (!root || !tail) return;

    const pane = isSplitEditor
      ? root.closest<HTMLElement>(".note-split-panes[data-split='true'] > .note-detail-page")
      : null;
    let frame = 0;

    function fitDropTail() {
      if (!tail) return;
      const viewportBottom = document.documentElement.clientHeight;
      const bottom = Math.min(viewportBottom, pane?.getBoundingClientRect().bottom ?? viewportBottom);
      // 스크롤할 때마다 문서가 길어지지 않도록 기준 위치를 고정한다.
      const top = tail.getBoundingClientRect().top + (pane?.scrollTop ?? window.scrollY);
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

  function deleteEmptyBlock(event: KeyboardEvent<HTMLElement>, block: Extract<NoteBlock, { text: string }>, value: string) {
    if (event.key !== "Backspace" || event.nativeEvent.isComposing || value !== "") return false;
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
      start = {
        x: event.clientX,
        y: event.clientY,
        pointerId: event.pointerId,
      };
    }

    function pointerMove(event: PointerEvent) {
      if (!start || event.pointerId !== start.pointerId) return;

      setDragRect({
        left: Math.min(start.x, event.clientX),
        top: Math.min(start.y, event.clientY),
        width: Math.abs(event.clientX - start.x),
        height: Math.abs(event.clientY - start.y),
      });
    }

    function endDrag() {
      if (!start) return;
      start = null;
      setDragRect(null);
    }

    function pointerUp(event: PointerEvent) {
      if (!start || event.pointerId !== start.pointerId || event.button !== 0)
        return;

      const left = Math.min(start.x, event.clientX);
      const right = Math.max(start.x, event.clientX);
      const top = Math.min(start.y, event.clientY);
      const bottom = Math.max(start.y, event.clientY);
      const ids: string[] = [];
      const root = editor.current;

      skipCodeClick.current = Math.hypot(right - left, bottom - top) >= 4;
      if (root && skipCodeClick.current) {
        for (const element of root.querySelectorAll<HTMLElement>(
          "[data-block-id]",
        )) {
          const rect = element.getBoundingClientRect();
          const id = element.dataset.blockId;
          if (
            id &&
            rect.left <= right &&
            rect.right >= left &&
            rect.top <= bottom &&
            rect.bottom >= top
          ) {
            ids.push(id);
          }
        }
      }

      setSelectedBlockIds(ids);
      if (ids.length > 0) {
        setEditingCodeId(null);
        root?.focus({ preventScroll: true });
      }
      endDrag();
    }

    window.addEventListener("pointerdown", pointerDown);
    window.addEventListener("pointermove", pointerMove);
    window.addEventListener("pointerup", pointerUp);
    window.addEventListener("pointercancel", endDrag);
    window.addEventListener("blur", endDrag);
    return () => {
      window.removeEventListener("pointerdown", pointerDown);
      window.removeEventListener("pointermove", pointerMove);
      window.removeEventListener("pointerup", pointerUp);
      window.removeEventListener("pointercancel", endDrag);
      window.removeEventListener("blur", endDrag);
    };
  }, []);

  function changeSelectionFormat(change: Partial<NoteTextFormat>) {
    if (!textSelection) return;
    const { blockId, start, end } = textSelection;
    const block = blocks.find((item) => item.id === blockId);
    if (block?.type !== "TEXT") return;

    const format = { ...textSelection.format, ...change };
    setTextSelection({ ...textSelection, format });
    onBlockChange(applyTextFormat(block, start, end, change));
  }

  function convertSelection(type: "HEADING" | "CODE" | "TABLE") {
    if (!textSelection) return;
    setTextSelection(null);

    const { blockId, start, end } = textSelection;
    const block = blocks.find((item) => item.id === blockId);
    if (block?.type !== "TEXT") return;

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
      TABLE: { id, type: "TABLE", cells: [["", ""], ["", ""]] },
    } satisfies Record<typeof option, NoteBlock>;

    nextBlockFocusId.current = id;
    onInsertBlocks(blockId, [
      newBlocks[option],
      removeSlashLine(original, text, lineStart, lineEnd),
    ]);
  }

  const blockClipboardType = "application/x-ai-notes-blocks";

  function handleCopyBlocks(event: ClipboardEvent<HTMLDivElement>) {
    if (!onPasteBlocks || event.target !== event.currentTarget) return;
    const selected = new Set(selectedBlockIds);
    const copied = blocks.filter((block) => selected.has(block.id)).map((block) => {
      if (block.type !== "PAGE") return block;
      return {
        ...block,
        referenceTitle: pageNotes.find((note) => note.id === block.pageId)?.title ??
          block.referenceTitle ?? `페이지 ${block.pageId}`,
      };
    });
    if (!copied.length) return;

    const plainText = copied.map((block) => {
      switch (block.type) {
        case "PAGE": return block.referenceTitle ?? `페이지 ${block.pageId}`;
        case "TABLE": return block.cells.map((row) => row.join("\t")).join("\n");
        case "IMAGE": return block.alt;
        case "DIVIDER": return "---";
        default: return block.text;
      }
    }).join("\n\n");

    event.preventDefault();
    // 외부 입력칸에는 텍스트를, 노트 편집기에는 블록 구조를 전달한다.
    event.clipboardData.setData("text/plain", plainText);
    event.clipboardData.setData(blockClipboardType, JSON.stringify(copied));
  }

  function handlePasteBlocks(event: ClipboardEvent<HTMLDivElement>) {
    if (!onPasteBlocks) return;
    const targetElement = event.target instanceof Element ? event.target : null;
    const data = event.clipboardData.getData(blockClipboardType);
    if (!data) return; // 일반 텍스트나 이미지는 기존 붙여넣기에서 처리한다.
    const pasted = readCopiedNoteBlocks(data);
    if (!pasted.length) return;

    const target = targetElement?.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
    const lastSelected = blocks.findLast((block) => selectedBlockIds.includes(block.id))?.id;
    event.preventDefault();
    event.stopPropagation();
    const textInput = targetElement?.closest<HTMLDivElement>(".note-rich-input");
    onPasteBlocks(pasted, target ?? lastSelected, textInput ? readNoteInput(textInput) : undefined);
    setSelectedBlockIds(pasted.map((block) => block.id));
    editor.current?.focus({ preventScroll: true });
  }

  function handleEditorKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    //컨트롤 z감지
    if (
      (event.ctrlKey || event.metaKey) && //윈도우에서 컨트롤 감지
      !event.shiftKey &&
      !event.altKey && //시프트, 알트 제외
      event.key.toLowerCase() === "z" && //z를 대소문자 없이 구분
      !event.nativeEvent.isComposing && // 한글 조합중에는 실행 x
      event.target instanceof Element && //키 입력 받은 대상에 closest(부모찾는 메서드) 호출할지 확인
      !event.target.closest("input, textarea, select, [contenteditable]") //검색이나 편집 이면 실행 취소
      //
    ) {
      event.preventDefault();
      if (!event.repeat) onUndo?.(); //?는 실행 취소 함수를 선택사항으로 함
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
    setTableMenuId(null);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", blockId);
    if (splitDrag?.start(blockId)) {
      event.dataTransfer.setData("application/x-ai-notes-split-block", "move");
    }
    setDraggedBlockId(blockId);
  }

  function finishBlockDrag() {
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

  function getDropPosition(
    event: DragEvent<HTMLDivElement>,
  ): BlockDropPosition {
    const rect = event.currentTarget.getBoundingClientRect();
    if (onMoveBlockBeside) {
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

  return (
    <div
      style={{ paddingLeft: 28, position: "relative" }}
      ref={editor}
      data-note-editor
      tabIndex={-1}
      onKeyDown={handleEditorKeyDown}
      onClickCapture={(event) => {
        if (!selectedBlockIds.length || !(event.target instanceof Element)) return;
        const clickedBlockId = event.target.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;
        if (clickedBlockId && !selectedBlockIds.includes(clickedBlockId)) {
          setSelectedBlockIds([]);
        }
      }}
      onCopy={handleCopyBlocks}
      onClick={(event) => {
        if (
          event.defaultPrevented || skipCodeClick.current ||
          !(event.target instanceof Element) ||
          event.target.closest(
            "input, textarea, select, button, a, label, [contenteditable], [data-block-drag], dialog, .note-code-body, .note-image-resize, .note-table-editor",
          )
        ) return;

        const lastText = blocks.findLast((block) => block.type === "TEXT");
        if (lastText) focusNoteBlock(editor.current, lastText.id, "end");
      }}
      onPasteCapture={handlePasteBlocks}
    >
      {groupNoteRows(blocks).map((row) => (
        <div
          key={row[0].id}
          data-text-row={row.every((block) => block.type === "TEXT") || undefined}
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
            const tableMenuOpen = block.type === "TABLE" && tableMenuId === block.id;
            // 박스로 선택한 코드 블록도 몸통에서 이동할 수 있다.
            const selectedForMove = block.type === "CODE" && selectedByBox;
            const linkedPage = block.type === "PAGE"
              ? pageNotes.find((page) => page.id === block.pageId)
              : undefined;
            const linkedTitle = block.type === "PAGE"
              ? linkedPage?.title ?? block.referenceTitle ?? `페이지 ${block.pageId}`
              : "";
            return (
              //onDragOver 블록 이동추가
              <div
                key={block.id}
                data-block-id={block.id}
                data-list-number={block.type === "TEXT" ? block.listNumber : undefined}
                data-list-item={block.type === "TEXT" && (block.listNumber !== undefined || /^(•|\d+\.) /.test(block.text)) || undefined}
                tabIndex={block.type === "IMAGE" || block.type === "DIVIDER" ? 0 : -1}
                data-block-selected={selectedByBox || undefined}
                onKeyDown={(event) => {
                  if (
                    !event.defaultPrevented && event.key === "Enter" &&
                    !event.shiftKey && !event.nativeEvent.isComposing &&
                    (event.target === event.currentTarget ||
                      ((block.type === "TABLE" || block.type === "CODE") &&
                        event.target instanceof Element &&
                        event.target.matches("input, .note-code-body")))
                  ) {
                    event.preventDefault();
                    advanceFromBlock(block);
                    return;
                  }
                  if (!tableMenuOpen || event.key !== "Escape") return;
                  event.stopPropagation();
                  setTableMenuId(null);
                  event.currentTarget.querySelector<HTMLButtonElement>(".note-block-handle")?.focus();
                }}
                onDragOver={(event) => {
                  if (!isSplitDrop(event) && (!draggedBlockId || draggedBlockId === block.id)) return;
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
                  if (!draggedBlockId || draggedBlockId === block.id) return;
                  event.preventDefault();
                  const position = getDropPosition(event);
                  if (position === "left" || position === "right") {
                    onMoveBlockBeside?.(draggedBlockId, block.id, position);
                  } else {
                    onMoveBlock(draggedBlockId, block.id, position);
                  }
                  setDraggedBlockId(null);
                  setDropTarget(null);
                }}
                style={{
                  minWidth: 0,
                  marginBlock: "var(--note-block-margin-start, 8px) var(--note-block-margin-end, 8px)",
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
                  aria-label={block.type === "TABLE" ? "표 옵션 및 이동 손잡이" : "블록 이동 손잡이"}
                  aria-expanded={block.type === "TABLE" ? tableMenuOpen : undefined}
                  onClick={block.type === "TABLE" ? () =>
                    setTableMenuId((previous) => previous === block.id ? null : block.id)
                    : undefined}
                  style={{ cursor: "grab" }}
                  onDragStart={(event) => startBlockDrag(event, block.id)}
                  onDragEnd={finishBlockDrag}
                >
                  ⁝⁝
                </button>
                {tableMenuOpen && (
                  <div
                    ref={tableMenu}
                    className="note-slash-menu note-table-options"
                    role="group"
                    aria-label="표 옵션"
                  >
                    <button
                      type="button"
                      aria-pressed={block.headerRow === true}
                      onClick={() => onBlockChange({ ...block, headerRow: block.headerRow !== true })}
                    >
                      제목 행
                      {block.headerRow && <span aria-hidden="true">✓</span>}
                    </button>
                    <button
                      type="button"
                      aria-pressed={block.headerColumn === true}
                      onClick={() => onBlockChange({ ...block, headerColumn: block.headerColumn !== true })}
                    >
                      제목 열
                      {block.headerColumn && <span aria-hidden="true">✓</span>}
                    </button>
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
                      setSelectedBlockIds((ids) => ids.filter((id) => id !== block.id))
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

                {block.type === "TABLE" ? (
                  <NoteTableEditor block={block} onChange={onBlockChange} />
                ) : block.type === "HEADING" ? (
                  <input
                    className="note-block-heading"
                    aria-label={noteHeadingLevels[block.level - 1].label}
                    placeholder={noteHeadingLevels[block.level - 1].label}
                    value={block.text}
                    onKeyDown={(event) => {
                      if (deleteEmptyBlock(event, block, event.currentTarget.value)) return;
                      if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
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
                ) : block.type === "PAGE" ? (
                  <Link className="note-page-block-link" to={`/mypage/${block.pageId}`}>
                    <NotePageIcon
                      noteId={block.pageId}
                      userId={linkedPage?.userId}
                      hasContent={Boolean(linkedPage && noteHasBodyContent(linkedPage.content, linkedPage.id))}
                    />
                    <span className="note-title-ellipsis" title={linkedTitle}>{linkedTitle}</span>
                  </Link>
                ) : block.type === "CODE" ? (
                  <>
                    {editingCodeId === block.id ? (
                      <textarea
                        className="note-code-body"
                        aria-label="코드 블록"
                        onBlur={() => setEditingCodeId(null)}
                        value={block.text}
                        autoFocus
                        onChange={(event) =>
                          onBlockChange({
                            ...block,
                            text: event.currentTarget.value,
                          })
                        }
                        onKeyDown={(event) => {
                          if (deleteEmptyBlock(event, block, event.currentTarget.value)) return;
                          if (
                            event.key === "Escape" &&
                            !event.nativeEvent.isComposing
                          ) {
                            event.preventDefault();
                            setEditingCodeId(null);
                          }
                        }}
                      />
                    ) : (
                      <pre
                        tabIndex={0}
                        className="note-code-body"
                        aria-label="코드 블록 편집"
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
                        {block.text}
                      </pre>
                    )}
                  </>
                ) : block.type === "DIVIDER" ? (
                  <hr className="note-divider" />
                ) : block.type === "IMAGE" ? (
                  <div className="note-image-resize">
                    <img src={block.src} alt={block.alt} />
                  </div>
                ) : (
                  <RichNoteInput
                    block={block}
                    aria-label="본문"
                    text={menu?.text ?? block.text}
                    onPointerDown={() => setTextSelection(null)}
                    onPointerUp={(event) => {
                      if (event.button !== 0 || menu) return;
                      const {
                        start,
                        end,
                        text: value,
                      } = readNoteInput(event.currentTarget);
                      if (!value.slice(start, end).trim()) return;

                      const { clientWidth, clientHeight } =
                        document.documentElement;
                      const above = event.clientY > clientHeight / 2;
                      setTextSelection({
                        blockId: block.id,
                        start,
                        end,
                        left: Math.max(
                          8,
                          Math.min(event.clientX, clientWidth - 264),
                        ),
                        top: event.clientY + (above ? -8 : 8),
                        above,
                        format: textFormatAt(block, start),
                      });
                    }}
                    onBlur={(event) => {
                      if (
                        !selectionMenu.current?.contains(event.relatedTarget)
                      ) {
                        setTextSelection(null);
                      }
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
                      if (event.key === "Backspace" && !event.nativeEvent.isComposing && !menu) {
                        const { text, start, end } = readNoteInput(event.currentTarget);
                        if (block.listNumber !== undefined && start === 0 && end === 0) {
                          event.preventDefault();
                          if (!event.repeat) onBlockChange({ ...block, listNumber: undefined });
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
                        const lineStart = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
                        const marker = text.slice(lineStart, start);

                        if (start === end && block.listNumber === undefined && (marker === "*" || /^\d{1,9}\.$/.test(marker))) {
                          event.preventDefault();
                          selectNoteInput(element, lineStart, start);
                          if (marker === "*") {
                            insertNoteInputText(element, "• ");
                            onBlockChange(editFormattedText(block, readNoteInput(element).text));
                          } else {
                            insertNoteInputText(element, "");
                            onBlockChange({
                              ...editFormattedText(block, readNoteInput(element).text),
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
                            onBlockChange({ ...formatted, listNumber: undefined });
                          } else {
                            const id = crypto.randomUUID();
                            nextBlockFocusId.current = id;
                            onInsertBlocks(block.id, [
                              sliceTextBlock(formatted, 0, selectionStart),
                              {
                                ...sliceTextBlock(formatted, selectionEnd, value.length, id),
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
                          const prefix = marker[2] ? String(Number(marker[2]) + 1) + ". " : "• ";
                          const formatted = editFormattedText(block, value);
                          const tail = sliceTextBlock(formatted, selectionEnd, value.length, id);
                          nextBlockFocusId.current = id;
                          nextBlockCaret.current = prefix.length;
                          setTextSelection(null);
                          onInsertBlocks(block.id, [
                            sliceTextBlock(formatted, 0, selectionStart),
                            editFormattedText(tail, prefix + tail.text),
                          ]);
                          return;
                        }
                        const nextBlock = blocks[blocks.findIndex((item) => item.id === block.id) + 1];
                        if (nextBlock && selectionStart === value.length && selectionEnd === value.length) {
                          setTextSelection(null);
                          advanceFromBlock(block);
                          return;
                        }
                        const id = crypto.randomUUID();
                        nextBlockFocusId.current = id;
                        setTextSelection(null);
                        onInsertBlocks(block.id, [
                          sliceTextBlock(
                            editFormattedText(block, value),
                            0,
                            selectionStart,
                          ),
                          sliceTextBlock(
                            editFormattedText(block, value),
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
                    {slashOptions.map(({ type, label, level }, index) => (
                      <button
                        key={label}
                        type="button"
                        data-active={index === slashOptionIndex || undefined}
                        onPointerEnter={() => setSlashOptionIndex(index)}
                        onClick={() => selectOption(type, level)}
                      >
                        {label}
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
            const lastId = blocks.at(-1)?.id;
            if (!lastId || (!isSplitDrop(event) && (!draggedBlockId || draggedBlockId === lastId))) return;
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
            const lastId = blocks.at(-1)?.id;
            if (!lastId) return;

            if (isSplitDrop(event)) {
              event.preventDefault();
              splitDrag?.drop(lastId, "after");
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
            style={{ left: textSelection.left, top: textSelection.top }}
            data-above={textSelection.above}
            role="group"
            aria-label="선택한 텍스트 서식과 블록 변환"
            ref={selectionMenu}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setTextSelection(null);
              }
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") setTextSelection(null);
            }}
          >
            <strong>선택한 텍스트</strong>
            <div className="note-selection-format">
              <label>
                <span className="note-selection-label"><ActionIcon icon="textFont" />글꼴</span>
                <select
                  value={textSelection.format.fontFamily ?? ""}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    const fontFamily = Object.hasOwn(noteTextFonts, value)
                      ? value as keyof typeof noteTextFonts
                      : undefined;
                    changeSelectionFormat({ fontFamily });
                  }}
                >
                  <option value="">기본</option>
                  {Object.entries(noteTextFonts).map(([value, font]) => (
                    <option key={value} value={value} style={{ fontFamily: font.family }}>
                      {font.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="note-selection-label"><ActionIcon icon="textSize" />크기</span>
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
              <label>
                <span className="note-selection-label"><ActionIcon icon="textColor" />색상</span>
                <select
                  value={textSelection.format.color ?? ""}
                  onChange={(event) => {
                    const color = (event.currentTarget.value ||
                      undefined) as NoteTextFormat["color"];
                    changeSelectionFormat({ color });
                  }}
                >
                  <option value="">기본</option>
                  <option value="red">빨강</option>
                  <option value="blue">파랑</option>
                  <option value="green">초록</option>
                  <option value="purple">보라</option>
                </select>
              </label>
              <label className="note-selection-bold">
                <input
                  type="checkbox"
                  checked={textSelection.format.bold ?? false}
                  onChange={(event) => {
                    const bold = event.currentTarget.checked;
                    changeSelectionFormat({ bold });
                  }}
                />
                <span className="note-selection-label"><ActionIcon icon="textBold" />굵게</span>
              </label>
            </div>
            <button type="button" onClick={() => convertSelection("HEADING")}>
              <ActionIcon icon="heading" />소제목
            </button>
            <button type="button" onClick={() => convertSelection("CODE")}>
              <ActionIcon icon="codeBlock" />코드 블록
            </button>
            <button type="button" onClick={() => convertSelection("TABLE")}>
              <ActionIcon icon="table" />표
            </button>
          </div>,
          document.body,
        )}

      {currentNoteId !== undefined && (
        <dialog
          ref={pageLinkDialog}
          aria-label="기존 페이지 연결"
          onClose={() => setPageLinkSource(null)}
        >
          <form onSubmit={(event) => { event.preventDefault(); insertPageLink(); }}>
            <h2>기존 페이지 연결</h2>
            {linkablePages.length ? (
              <label>
                연결할 내 자료{" "}
                <select value={linkedPageId} onChange={(event) => setLinkedPageId(event.currentTarget.value)}>
                  <option value="">자료 선택</option>
                  {linkablePages.map((page) => (
                    <option key={page.id} value={page.id}>{page.title.trim() || "제목 없음"}</option>
                  ))}
                </select>
              </label>
            ) : <p>연결할 다른 자료가 없습니다.</p>}
            <button type="submit" disabled={!linkedPageId}>연결</button>
            <button type="button" onClick={() => pageLinkDialog.current?.close()}>취소</button>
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
