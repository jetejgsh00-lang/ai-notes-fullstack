import { sliceTextBlock } from "../../utils/noteTextFormats";
import { isAxiosError } from "axios";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { Dispatch, SetStateAction } from "react";
import { createPortal } from "react-dom";
import {
  Link,
  useNavigate,
  useParams,
  useOutletContext,
} from "react-router-dom";
import { trashNote } from "../../api/noteApi";

import {
  createNote,
  fetchNote,
  fetchNotes,
  updateNote,
  uploadNoteImage,
  addFavoriteNote,
  removeFavoriteNote,
  moveNoteBlockBetweenNotes,
} from "../../api/noteApi";
import type { Note } from "../../types/Note";
import type { NoteBlock } from "../../types/NoteBlock";
import NoteBlockEditor from "../../components/note/NoteEditor";
import NoteOutline from "../../components/note/NoteOutline";
import NoteBreadcrumb from "../../components/note/NoteBreadcrumb";
import IconButton from "../../components/IconButton";
import NotePageIcon from "../../components/note/NotePageIcon";
import {
  ensureTextBlock,
  groupNoteRows,
  moveNoteBlock,
  readNoteBlocks,
} from "../../utils/noteBlocks";
import type { BlockDropPosition } from "../../utils/noteBlocks";

type DetailResult =
  | { noteId: string; note: Note }
  | { noteId: string; status?: number };

type SplitBlockDrag = {
  applyMovedNote: (note: Note) => void;
  noteId: string;
  block: NoteBlock;
  remove: () => void;
  isSaved: () => boolean;
  setMoveLock: (locked: boolean) => void;
};

const SplitBlockDragContext = createContext<{
  current: SplitBlockDrag | null;
} | null>(null);

export default function NoteDetail() {
  const { noteId } = useParams();
  const navigate = useNavigate();
  const { sidebarNotes } = useOutletContext<{ sidebarNotes: Note[] }>();
  const [secondNoteId, setSecondNoteId] = useState("");
  const [splitNavigationMessage, setSplitNavigationMessage] = useState("");
  const splitBlockDrag = useRef<SplitBlockDrag | null>(null);
  const [pathHost, setPathHost] = useState<HTMLDivElement | null>(null);
  const [shareHost, setShareHost] = useState<HTMLDivElement | null>(null);
  const [favoriteHost, setFavoriteHost] = useState<HTMLDivElement | null>(null);
  const [splitSide] = useState(() =>
    localStorage.getItem("ai-notes-split-side") === "left" ? "left" : "right",
  );
  const [pendingRoleSwap, setPendingRoleSwap] = useState<{
    previousPrimary: string;
    nextPrimary: string;
  } | null>(null);
  // 주소가 바뀌는 렌더에서 두 패널의 역할도 함께 전환한다.
  if (pendingRoleSwap && noteId === pendingRoleSwap.nextPrimary) {
    setSecondNoteId(pendingRoleSwap.previousPrimary);
    setPendingRoleSwap(null);
  }
  const splitPending = useRef(false);
  const primaryPending = useRef(false);
  const setPrimaryPending = useCallback((pending: boolean) => {
    primaryPending.current = pending;
  }, []);
  const setSplitPending = useCallback((pending: boolean) => {
    splitPending.current = pending;
  }, []);

  function changeSplitNote(nextId: string) {
    if (nextId === secondNoteId) return;
    if (
      splitPending.current &&
      !window.confirm(
        "분할로 연 자료에 저장되지 않은 변경 내용이 있습니다. 이 자료를 닫을까요?",
      )
    ) {
      return;
    }
    splitPending.current = false;
    setSplitNavigationMessage("");
    setSecondNoteId(nextId);
  }

  function openSplitAncestor(id: number, secondary: boolean) {
    const nextId = String(id);
    const otherNoteId = secondary ? noteId : secondNoteId;
    if (nextId === otherNoteId) {
      setSplitNavigationMessage("상위 페이지가 반대편에 이미 열려 있습니다.");
      return;
    }

    if (secondary) {
      changeSplitNote(nextId);
      return;
    }

    if (
      primaryPending.current &&
      !window.confirm(
        "저장되지 않은 변경 내용이 있습니다. 상위 페이지로 이동할까요?",
      )
    )
      return;

    primaryPending.current = false;
    setSplitNavigationMessage("");
    navigate(`/mypage/${nextId}`);
  }

  //자료 선택 메유, 두번째 편집화면울 붙이는단계(분할)
  const splitNoteId = secondNoteId === noteId ? "" : secondNoteId;
  function swapPrimaryNote() {
    if (!noteId || !splitNoteId || pendingRoleSwap) return;

    setSplitNavigationMessage("");
    setPendingRoleSwap({ previousPrimary: noteId, nextPrimary: splitNoteId });
    navigate(`/mypage/${splitNoteId}`, { replace: true });
  }

  const secondPane = splitNoteId ? (
    <NoteDetailPane
      key={splitNoteId}
      noteId={splitNoteId}
      scrollLabel="분할 자료"
      onPendingChange={setSplitPending}
      onOpenAncestor={(id) => openSplitAncestor(id, true)}
    />
  ) : null;
  const primaryPane = (
    <NoteDetailPane
      key={noteId}
      noteId={noteId}
      scrollLabel={splitNoteId ? "기본 자료" : undefined}
      pathHost={pathHost}
      shareHost={shareHost}
      favoriteHost={favoriteHost}
      onPendingChange={setPrimaryPending}
      onOpenAncestor={
        splitNoteId ? (id) => openSplitAncestor(id, false) : undefined
      }
    />
  );

  return (
    <main className="note-split-view" data-split={Boolean(splitNoteId)}>
      <header className="note-workspace-header">
        <div className="note-header-path" ref={setPathHost} />
        <div className="note-header-share" ref={setShareHost} />
        <div className="note-split-toolbar">
          <label>
            <select
              aria-label={
                splitSide === "left" ? "왼쪽 분할자료" : "오른쪽 분할자료"
              }
              value={splitNoteId}
              onChange={(event) => changeSplitNote(event.currentTarget.value)}
            >
              <option value="" disabled>
                분할자료
              </option>
              {sidebarNotes
                .filter((note) => String(note.id) !== noteId)
                .map((note) => (
                  <option key={note.id} value={note.id}>
                    {note.title.trim() || "제목 없음"}
                  </option>
                ))}
            </select>
          </label>
          {splitNoteId && (
            <>
              <IconButton
                icon="switchBase"
                label="기준 자료 바꾸기"
                disabled={pendingRoleSwap !== null}
                onClick={swapPrimaryNote}
              />
              <IconButton icon="closeSplit" label="분할 보기 닫기" onClick={() => changeSplitNote("")} />
            </>
          )}
        </div>
        <div className="note-header-favorite" ref={setFavoriteHost} />
      </header>
      {splitNoteId && splitNavigationMessage && (
        <p role="status">{splitNavigationMessage}</p>
      )}
      <SplitBlockDragContext.Provider
        value={splitNoteId ? splitBlockDrag : null}
      >
        <div className="note-split-panes" data-split={Boolean(splitNoteId)}>
          {splitSide === "left"
            ? [secondPane, primaryPane]
            : [primaryPane, secondPane]}
        </div>
      </SplitBlockDragContext.Provider>
    </main>
  );
}

function NoteDetailPane({
  noteId,
  scrollLabel,
  pathHost,
  favoriteHost,
  shareHost,
  onPendingChange,
  onOpenAncestor,
}: {
  noteId?: string;
  scrollLabel?: string;
  pathHost?: HTMLDivElement | null;
  favoriteHost?: HTMLDivElement | null;
  shareHost?: HTMLDivElement | null;
  onPendingChange?: (pending: boolean) => void;
  onOpenAncestor?: (id: number) => void;
}) {
  const [result, setResult] = useState<DetailResult | null>(null);
  const [notes, setNotes] = useState<Note[]>([]); //조회용
  const [childNotesError, setChildNotesError] = useState("");

  useEffect(() => {
    if (!noteId) return;
    const controller = new AbortController();

    fetchNote(noteId, controller.signal)
      .then((note) => {
        if (!controller.signal.aborted) setResult({ noteId, note });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setResult({
          noteId,
          status: isAxiosError(cause) ? cause.response?.status : undefined,
        });
      });

    return () => controller.abort();
  }, [noteId]);

  useEffect(() => {
    let active = true;
    fetchNotes()
      .then((data) => {
        if (active) setNotes(data);
      })
      .catch(() => {
        if (active) setChildNotesError("하위 페이지를 불러오지 못했습니다.");
      });

    return () => {
      active = false;
    };
  }, [noteId]);
  const current = result && result.noteId === noteId ? result : null;
  //하위 페이지 골라내기
  const currentNote = current && "note" in current ? current.note : null;
  const childNotes = currentNote
    ? notes.filter((child) => child.parentNoteId === currentNote.id)
    : []; //각 현제 페이지 아이디 비교 후 하위페이지를 불러옴
  const ancestors: Note[] = [];
  const visited = new Set<number>();

  if (currentNote) visited.add(currentNote.id);
  let parentId = currentNote?.parentNoteId ?? null;

  while (parentId !== null && !visited.has(parentId)) {
    const parent = notes.find((note) => note.id === parentId);
    if (!parent) break;

    visited.add(parent.id);
    ancestors.unshift(parent);
    parentId = parent.parentNoteId;
  }

  const breadcrumbs = currentNote && (
    <NoteBreadcrumb
      ancestors={ancestors}
      title={currentNote.title}
      onOpenAncestor={onOpenAncestor}
    />
  );

  return (
    <section
      className="note-detail-page"
      aria-label={scrollLabel}
      tabIndex={scrollLabel ? 0 : undefined}
    >
      {!current ? (
        <p role="status">자료를 불러오는 중입니다.</p>
      ) : "note" in current ? (
        <>
          {pathHost ? createPortal(breadcrumbs, pathHost) : breadcrumbs}

          <NoteEditor
            key={current.noteId}
            noteId={current.noteId}
            note={current.note}
            onPendingChange={onPendingChange}
            childNotes={childNotes}
            pageNotes={notes}
            favoriteHost={favoriteHost}
            shareHost={shareHost}
          />

          {childNotesError && <p role="alert">{childNotesError}</p>}
        </>
      ) : current.status === 401 ? (
        <div className="note-login-notice">
          <h1>로그인이 필요해요</h1>
          <p>이 자료를 보려면 로그인해 주세요.</p>
          <div className="note-login-actions">
            <Link to="/login">로그인</Link>
            <Link to="/mypage">내 자료 목록</Link>
          </div>
        </div>
      ) : (
        <p role="alert">
          {current.status === 404
            ? "자료를 찾을 수 없습니다."
            : "자료를 불러오지 못했습니다."}
        </p>
      )}

      {(!current || (!("note" in current) && current.status !== 401)) && (
        <Link to="/mypage">내 자료 목록</Link>
      )}
    </section>
  );
}

//----------------------------------------------------------------------------

function NoteEditor({
  noteId,
  note,
  childNotes,
  pageNotes,
  favoriteHost,
  shareHost,
  onPendingChange,
}: {
  noteId: string;
  note: Note;
  childNotes: Note[];
  pageNotes: Note[];
  favoriteHost?: HTMLDivElement | null;
  shareHost?: HTMLDivElement | null;
  onPendingChange?: (pending: boolean) => void;
}) {
  const navigate = useNavigate();
  const splitBlockDrag = useContext(SplitBlockDragContext);
  const pendingBlockMoves = useRef(new Map<string, () => void>());
  const [blockMoveError, setBlockMoveError] = useState("");

  const { setSidebarNotes, favoriteNotes, setFavoriteNotes } =
    useOutletContext<{
      favoriteNotes: Note[];
      setFavoriteNotes: Dispatch<SetStateAction<Note[]>>;
      setSidebarNotes: Dispatch<SetStateAction<Note[]>>;
    }>();

  const [title, setTitle] = useState(
    note.title === "제목 없음" ? "" : note.title,
  );
  const [favoritePending, setFavoritePending] = useState(false);
  const [favoriteError, setFavoriteError] = useState("");
  const isFavorite = favoriteNotes.some((item) => item.id === note.id);

  async function handleToggleFavorite() {
    if (favoritePending) return;

    setFavoritePending(true);
    setFavoriteError("");
    try {
      if (isFavorite) {
        await removeFavoriteNote(note.id);
        setFavoriteNotes((previous) =>
          previous.filter((item) => item.id !== note.id),
        );
      } else {
        await addFavoriteNote(note.id);
        setFavoriteNotes((previous) =>
          previous.some((item) => item.id === note.id)
            ? previous
            : [note, ...previous],
        );
      }
    } catch {
      setFavoriteError("즐겨찾기를 변경하지 못했습니다.");
    } finally {
      setFavoritePending(false);
    }
  }

  const [initialBlocks] = useState<NoteBlock[]>(() =>
    readNoteBlocks(note.content, noteId),
  );
  //삭제 이동
  const [{ blocks }, setBlockState] = useState<{
    blocks: NoteBlock[];
    undoStack: NoteBlock[][];
  }>({
    blocks: initialBlocks, //화면에 표시할블록
    undoStack: [], //삭제 이전 블록저장
  });
  function setBlocks(
    update: NoteBlock[] | ((previous: NoteBlock[]) => NoteBlock[]),
  ) {
    setBlockState((previous) => ({
      ...previous,
      blocks: typeof update === "function" ? update(previous.blocks) : update,
    })); //블록 수정
  }

  const [trashedPageIds, setTrashedPageIds] = useState<Set<number>>(
    () => new Set(),
  );
  //같은 페이지 중복 방지
  const linkedPageIds = new Set(
    blocks.flatMap((block) => (block.type === "PAGE" ? [block.pageId] : [])),
  );
  const unlinkedChildNotes = childNotes.filter(
    (child) => !linkedPageIds.has(child.id) && !trashedPageIds.has(child.id),
  );

  const content =
    blocks === initialBlocks ? note.content : JSON.stringify(blocks);

  const [saved, setSaved] = useState({
    title: note.title,
    content: note.content,
  });
  const [failed, setFailed] = useState<{
    title: string;
    content: string;
    message: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [composing, setComposing] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);
  //블록을 옮길동안 자동저장잠금
  const moveLocked = useRef(false);
  const [movingBlock, setMovingBlock] = useState(false);
  function setBlockMoveLock(locked: boolean) {
    moveLocked.current = locked;
    setMovingBlock(locked);
  }
  //블록 옮기고 자료를 편집화면에적용
  function applyMovedNote(updatedNote: Note) {
    const nextBlocks = readNoteBlocks(updatedNote.content, noteId);

    setBlockState({ blocks: nextBlocks, undoStack: [] });
    setTitle(updatedNote.title === "제목 없음" ? "" : updatedNote.title);
    setSaved({
      title: updatedNote.title,
      content: JSON.stringify(nextBlocks),
    });
    setFailed(null);
  }

  const creatingSubpage = useRef(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");

  //휴지통
  const [trashing, setTrashing] = useState(false);
  const [trashError, setTrashError] = useState("");

  const persistedTitle = title.trim() ? title : "제목 없음";
  const dirty = persistedTitle !== saved.title || content !== saved.content;

  //블록옮기기전에 저장된상태인지확인
  const hasUnsavedChanges = useRef(true);

  useEffect(() => {
    hasUnsavedChanges.current = dirty || saving || composing;
  }, [dirty, saving, composing]);

  useEffect(() => {
    onPendingChange?.(dirty || saving);
  }, [dirty, saving, onPendingChange]);
  const failedDraft =
    failed?.title === persistedTitle && failed.content === content;

  //블록 추가함수
  function handleBlockChange(nextBlock: NoteBlock) {
    setBlocks((previous) =>
      previous.map((block) => (block.id === nextBlock.id ? nextBlock : block)),
    );
  }
  const [imageUploadError, setImageUploadError] = useState("");

  async function attachImage(file: File) {
    setImageUploadError("");

    try {
      const src = await uploadNoteImage(noteId, file);
      const imageBlock: NoteBlock = {
        id: crypto.randomUUID(),
        type: "IMAGE",
        src,
        alt: file.name || "첨부 사진",
      };
      commitBlockChange((previous) => [...previous, imageBlock]);
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      setImageUploadError(
        status === 413
          ? "10MB 이하의 이미지를 첨부해 주세요."
          : status === 415
            ? "JPEG, PNG, GIF 이미지를 첨부해 주세요."
            : "사진을 업로드하지 못했습니다.",
      );
    }
  }

  //블록추가
  function handleInsertBlocks(id: string, replacement: NoteBlock[]) {
    setBlocks((previous) =>
      ensureTextBlock(
        previous.flatMap((block) => (block.id === id ? replacement : [block])),
      ),
    );
  }
  //삭제 직전 블록 기록
  function commitBlockChange(change: (blocks: NoteBlock[]) => NoteBlock[]) {
    setBlockState((previous) => {
      const nextBlocks = change(previous.blocks);
      if (nextBlocks === previous.blocks) return previous;

      return {
        blocks: nextBlocks,
        undoStack: [...previous.undoStack, previous.blocks],
      };
    });
  }
  //마지막 실행 취소기록 을 꺼내고 되돌리기
  function handleUndo() {
    setBlockState((previous) => {
      const lastBlocks = previous.undoStack.at(-1);
      if (!lastBlocks) return previous;

      return {
        blocks: lastBlocks,
        undoStack: previous.undoStack.slice(0, -1),
      };
    });
  }

  function handleMoveBlock(
    draggedId: string,
    targetId: string,
    position: BlockDropPosition,
  ) {
    const rowId = crypto.randomUUID();
    commitBlockChange((previous) =>
      moveNoteBlock(previous, draggedId, targetId, position, rowId),
    );
  }

  const [endDropActive, setEndDropActive] = useState(false);

  function startSplitBlockDrag(id: string) {
    if (!splitBlockDrag) return false;
    const block = blocks.find((item) => item.id === id);
    if (!block || (block.type === "PAGE" && !block.reference)) return false;

    splitBlockDrag.current = {
      noteId,
      block,
      applyMovedNote,
      setMoveLock: setBlockMoveLock,
      isSaved: () =>
        !hasUnsavedChanges.current && !inFlight.current && !moveLocked.current,
      remove: () => {
        commitBlockChange((previous) =>
          previous.includes(block)
            ? ensureTextBlock(previous.filter((item) => item !== block))
            : previous,
        );
      },
    };
    return true;
  }

  async function receiveSplitBlock(
    targetId: string | null,
    position: BlockDropPosition | "end",
  ) {
    const drag = splitBlockDrag?.current;
    if (!drag || drag.noteId === noteId) return;

    setBlockMoveError("");
    //자료저장상태
    if (
      !drag.isSaved() ||
      hasUnsavedChanges.current ||
      inFlight.current ||
      moveLocked.current
    ) {
      setBlockMoveError("양쪽 자료의 저장이 끝난 뒤 블록을 다시 옮겨주세요.");
      return;
    }
    //블록을 서버이동 API연동//조건

    if (
      drag.block.type === "TEXT" ||
      drag.block.type === "HEADING" ||
      drag.block.type === "TABLE" ||
      drag.block.type === "CODE" ||
      drag.block.type === "IMAGE"
    ) {
      drag.setMoveLock(true);
      setBlockMoveLock(true);

      let needsRefresh = false;

      try {
        await moveNoteBlockBetweenNotes(
          drag.noteId,
          noteId,
          drag.block.id,
          targetId,
          position,
        );

        needsRefresh = true;
        const [source, target] = await Promise.all([
          fetchNote(drag.noteId),
          fetchNote(noteId),
        ]);

        drag.applyMovedNote(source);
        applyMovedNote(target);
        needsRefresh = false;
      } catch {
        setBlockMoveError(
          needsRefresh
            ? "블록은 이동했지만 화면을 갱신하지 못했습니다. 새로고침해 주세요."
            : "블록을 옮기지 못했습니다.",
        );
      } finally {
        if (!needsRefresh) {
          drag.setMoveLock(false);
          setBlockMoveLock(false);
        }
      }
      return;
    }

    const moved = { ...drag.block, id: crypto.randomUUID(), rowId: undefined };
    const rowId = crypto.randomUUID();
    pendingBlockMoves.current.set(moved.id, drag.remove);
    commitBlockChange((previous) => {
      const next = [...previous, moved];
      return position === "end" || !targetId ? next : moveNoteBlock(next, moved.id, targetId, position, rowId);
    });
  }

  //서브페이지 추가 블록
  async function handleCreateSubpage(sourceBlockId: string) {
    if (creatingSubpage.current) return;
    if (dirty || inFlight.current) {
      setCreateError("현재 페이지가 저장된 뒤 다시 시도해 주세요.");
      return;
    }

    creatingSubpage.current = true;
    setCreating(true);
    setCreateError("");
    try {
      const newNoteId = await createNote("제목 없음", "", note.id); //하위 새페이지(id 받음)

      const pageBlock: NoteBlock = {
        // 새 페이지로 연결(링크 블록)
        id: crypto.randomUUID(),
        type: "PAGE",
        pageId: Number(newNoteId),
      };

      //flatMap()으로 /를 입력한 블록은 그대로 두고, 그 바로 아래에 링크 블록을 끼워 넣어
      const nextBlocks = blocks.flatMap((block) =>
        block.id === sourceBlockId ? [block, pageBlock] : [block],
      );
      //JSON으로 위치정보보냄
      const nextContent = JSON.stringify(nextBlocks);
      //JSON.stringify()로 블록 배열을 문자열로 바꾸고, updateNote()로 부모 페이지 본문에 저장
      setBlocks(nextBlocks);
      await updateNote(noteId, persistedTitle, nextContent);
      setSaved({ title: persistedTitle, content: nextContent });
      navigate(`/mypage/${newNoteId}`); //중복저장 방지
    } catch {
      setCreateError("하위 페이지를 만들지 못했습니다.");
    } finally {
      creatingSubpage.current = false;
      setCreating(false);
    }
  }
  function handlePasteBlocks(
    pasted: NoteBlock[],
    targetId?: string,
    range?: { start: number; end: number },
  ) {
    commitBlockChange((previous) => {
      const row = groupNoteRows(previous).find((items) =>
        items.some((block) => block.id === targetId),
      );
      const last = row?.at(-1);
      const index = last ? previous.indexOf(last) + 1 : previous.length;

      if (range && row?.length === 1 && last?.type === "TEXT") {
        // 커서 앞뒤의 텍스트와 서식을 유지하면서 그 사이에 블록을 넣는다.
        const before = sliceTextBlock(last, 0, range.start);
        const after = sliceTextBlock(
          last,
          range.end,
          last.text.length,
          crypto.randomUUID(),
        );
        return ensureTextBlock([
          ...previous.slice(0, index - 1),
          ...(before.text ? [before] : []),
          ...pasted,
          ...(after.text ? [after] : []),
          ...previous.slice(index),
        ]);
      }

      return [...previous.slice(0, index), ...pasted, ...previous.slice(index)];
    });
  }

  async function handleDeleteBlocks(ids: string[]) {
    if (trashing || creatingSubpage.current) return;

    const selectedIds = new Set(ids);
    const pageIds = [
      ...new Set(
        blocks.flatMap((block) =>
          block.type === "PAGE" && !block.reference && selectedIds.has(block.id)
            ? [block.pageId]
            : [],
        ),
      ),
    ];
    const removeSelected = (items: NoteBlock[]) =>
      ensureTextBlock(
        items.filter(
          (block) =>
            (block.type === "PAGE" && !block.reference) ||
            !selectedIds.has(block.id),
        ),
      );

    if (pageIds.length === 0) {
      commitBlockChange(removeSelected);
      return;
    }

    if (
      !window.confirm(
        `선택한 하위 페이지 ${pageIds.length}개를 휴지통으로 보낼까요?`,
      )
    )
      return;

    setTrashing(true);
    setTrashError("");
    try {
      const results = await Promise.allSettled(
        pageIds.map((id) => trashNote(String(id))),
      );
      const moved = new Set(
        pageIds.filter((_, index) => results[index].status === "fulfilled"),
      );
      if (moved.size > 0) {
        setSidebarNotes((previous) =>
          previous.filter((item) => !moved.has(item.id)),
        ); //휴지통에넣으면 사이드바 제목도같이사라짐

        setTrashedPageIds((previous) => new Set([...previous, ...moved]));
        const removeTrashedLinks = (items: NoteBlock[]) =>
          ensureTextBlock(
            items.filter(
              (block) => block.type !== "PAGE" || !moved.has(block.pageId),
            ),
          );

        setBlockState((previous) => {
          const remaining = removeTrashedLinks(previous.blocks);
          const hasSelectedContentBlocks = remaining.some(
            (block) =>
              (block.type !== "PAGE" || block.reference) &&
              selectedIds.has(block.id),
          );
          const undoStack = previous.undoStack.map(removeTrashedLinks);

          return {
            blocks: hasSelectedContentBlocks
              ? removeSelected(remaining)
              : remaining,
            undoStack: hasSelectedContentBlocks
              ? [...undoStack, remaining]
              : undoStack,
          };
        });
      }
      if (moved.size < pageIds.length) {
        setTrashError(
          `하위 페이지 ${pageIds.length - moved.size}개를 휴지통으로 보내지 못했습니다.`,
        );
      }
    } finally {
      setTrashing(false);
    }
  }

  const save = useCallback(async () => {
    if (!dirty || inFlight.current || moveLocked.current) return;

    inFlight.current = true;
    setSaving(true);
    setFailed(null);
    try {
      await updateNote(noteId, persistedTitle, content);
      setSaved({ title: persistedTitle, content });
      // 대상 자료 저장이 끝난 뒤에만 원본 블록을 제거한다.
      for (const block of blocks) {
        const remove = pendingBlockMoves.current.get(block.id);
        if (!remove) continue;
        pendingBlockMoves.current.delete(block.id);
        remove();
      }
    } catch (cause) {
      const status = isAxiosError(cause) ? cause.response?.status : undefined;
      setFailed({
        title: persistedTitle,
        content,
        message:
          status === 401
            ? "로그인이 만료되어 저장하지 못했습니다."
            : "저장하지 못했습니다. 제목에서 Enter를 눌러 다시 시도해 주세요.",
      });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }, [noteId, persistedTitle, content, dirty, blocks]);

  useEffect(() => {
    if (!dirty || saving || composing || failedDraft || movingBlock) return;
    const timeout = window.setTimeout(() => void save(), 700);
    return () => window.clearTimeout(timeout);
  }, [dirty, saving, composing, failedDraft, movingBlock, save]);

  useEffect(() => {
    if (!dirty && !saving && !movingBlock) return;

    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, saving, movingBlock]);

  //
  function handleShareToBoard() {
    const sharedBlocks = blocks.filter((block) => block.type !== "PAGE");

    const content = sharedBlocks
      .flatMap((block) => {
        switch (block.type) {
          case "TEXT":
          case "HEADING":
          case "CODE":
            // 코드만 있는 노트도 게시글 본문에 포함한다.
            return [block.text];
          case "TABLE":
            return [block.cells.map((row) => row.join(" | ")).join("\n")];
          default:
            return [];
        }
      })
      .filter((text) => text.trim())
      .join("\n\n");
    navigate("/posts/write", {
      state: { title: title.trim() || "제목 없음", content, sharedBlocks },
    });
  }
  const shareButton = (
    <IconButton icon="publish" label="게시판에 올리기" onClick={handleShareToBoard} />
  );

  const favoriteButton = (
    <IconButton
      icon="star"
      filled={isFavorite}
      className="note-favorite-toggle"
      label={isFavorite ? "즐겨찾기 해제" : "즐겨찾기 등록"}
      aria-pressed={isFavorite}
      disabled={favoritePending || creating}
      onClick={() => void handleToggleFavorite()}
    />
  );

  return (
    <>
      {creating && <p role="status">하위 페이지를 만드는 중…</p>}
      {createError && <p role="alert">{createError}</p>}
      {favoriteHost && createPortal(favoriteButton, favoriteHost)}
      {shareHost && createPortal(shareButton, shareHost)}
      {trashing && <p role="status">휴지통으로 보내는 중…</p>}
      {trashError && <p role="alert">{trashError}</p>}
      {blockMoveError && <p role="alert">{blockMoveError}</p>}
      {movingBlock && !blockMoveError && <p role="status">블록을 옮기는 중…</p>}
      <article inert={creating || movingBlock}>
        <div className="note-title-row">
          <NotePageIcon noteId={note.id} userId={note.userId} editable />
          <h1 className="note-title-heading">
            <input
              id={`detail-title-${noteId}`}
              className="note-title-input"
              aria-label="자료 제목"
              placeholder="제목 없음"
              value={title}
              maxLength={200}
              onChange={(event) => {
                const nextTitle = event.currentTarget.value;
                setTitle(nextTitle);

                setSidebarNotes((notes) =>
                  notes.map((item) =>
                    item.id === note.id ? { ...item, title: nextTitle } : item,
                  ),
                );
              }}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              onKeyDown={(event) => {
                if (
                  event.key !== "Enter" ||
                  event.nativeEvent.isComposing ||
                  composing
                )
                  return;
                event.preventDefault();
                void save();
                body.current
                  ?.querySelector<HTMLElement>("input, textarea")
                  ?.focus();
              }}
            />
          </h1>
          {!shareHost && shareButton}
        </div>
        {favoriteError && <p role="alert">{favoriteError}</p>}
        <div className="note-outline-layout">
          <div
            ref={body}
            role="group"
            aria-label="본문"
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={() => setComposing(false)}
            onPaste={(event) => {
              const image = Array.from(event.clipboardData.files).find((file) =>
                file.type.startsWith("image/"),
              );
              if (!image) return;

              event.preventDefault();
              void attachImage(image);
            }}
            onDragOverCapture={(event) => {
              if (event.dataTransfer.types.includes("Files")) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
            onDropCapture={(event) => {
              if (!event.dataTransfer.types.includes("Files")) return;

              event.preventDefault();
              event.stopPropagation();
              const image = Array.from(event.dataTransfer.files).find((file) =>
                file.type.startsWith("image/"),
              );
              if (image) void attachImage(image);
            }}
          >
            <NoteBlockEditor
              blocks={blocks}
              onBlockChange={handleBlockChange}
              onInsertBlocks={handleInsertBlocks}
              onDeleteBlocks={handleDeleteBlocks}
              onPasteBlocks={handlePasteBlocks}
              onCreateSubpage={handleCreateSubpage}
              onMoveBlock={handleMoveBlock}
              onMoveBlockBeside={handleMoveBlock}
              splitDrag={
                splitBlockDrag
                  ? {
                      start: startSplitBlockDrag,
                      end: () => {
                        splitBlockDrag.current = null;
                      },
                      canDrop: () =>
                        Boolean(
                          splitBlockDrag.current &&
                          splitBlockDrag.current.noteId !== noteId,
                        ),
                      drop: (targetId, position) =>
                        void receiveSplitBlock(targetId, position),
                    }
                  : undefined
              }
              pageNotes={pageNotes}
              currentNoteId={note.id}
              onUndo={handleUndo}
            />
            {imageUploadError && <p role="alert">{imageUploadError}</p>}
          </div>
          <div className="note-side-tools">
            {!favoriteHost && favoriteButton}
            <NoteOutline blocks={blocks} bodyRef={body} />
          </div>
        </div>
        {unlinkedChildNotes.length > 0 && (
          <ul aria-label="하위 페이지">
            {unlinkedChildNotes.map((child) => (
              <li key={child.id}>
                <Link to={`/mypage/${child.id}`}>{child.title}</Link>
              </li>
            ))}
          </ul>
        )}
        {saving ? (
          <p role="status">저장 중…</p>
        ) : failedDraft ? (
          <p role="alert">{failed.message}</p>
        ) : (
          <p role="status">{dirty ? "저장 대기 중…" : "저장됨"}</p>
        )}
      </article>
      {splitBlockDrag && (
        <div
          className="note-end-drop"
          data-active={endDropActive}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("application/x-ai-notes-split-block") ||
                !splitBlockDrag.current || splitBlockDrag.current.noteId === noteId) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setEndDropActive(true);
          }}
          onDragLeave={() => setEndDropActive(false)}
          onDrop={(event) => {
            if (!event.dataTransfer.types.includes("application/x-ai-notes-split-block") ||
                !splitBlockDrag.current || splitBlockDrag.current.noteId === noteId) return;
            event.preventDefault();
            setEndDropActive(false);
            // 아래 빈 공간에 놓은 블록은 대상 자료의 맨 뒤에 넣는다.
            void receiveSplitBlock(null, "end");
          }}
        >
          {endDropActive && <span>맨 아래에 이동</span>}
        </div>
      )}
    </>
  );
}
