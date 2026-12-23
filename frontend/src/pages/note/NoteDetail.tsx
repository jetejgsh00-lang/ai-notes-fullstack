import type { AiNoteEdit, AiNoteEditTarget } from "../../utils/aiNoteEdit";
import {
  sliceTextBlock,
  splitSelectedNoteBlocks,
} from "../../utils/noteTextFormats";
import { rememberRecentNote } from "../../utils/startScreen";
import AiNotePanel from "../../components/note/AiNotePanel";
import ReadOnlyNoteBody from "../../components/note/ReadOnlyNoteBody"; //pdf용

import { isAxiosError } from "axios";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Dispatch, SetStateAction } from "react";
import { createPortal } from "react-dom";
import {
  Link,
  useBlocker,
  useNavigate,
  useParams,
  useOutletContext,
  type BlockerFunction,
} from "react-router-dom";
import { trashNote } from "../../api/noteApi";

import {
  createNote,
  fetchNote,
  fetchNotes,
  updateNote,
  uploadNoteImage,
  uploadNoteFile,
  addFavoriteNote,
  removeFavoriteNote,
  moveNoteBlockBetweenNotes,
  saveAiPage,
} from "../../api/noteApi";
import type { Note } from "../../types/Note";
import type { NoteBlock } from "../../types/NoteBlock";
import NoteBlockEditor from "../../components/note/NoteEditor";
import NoteOutline from "../../components/note/NoteOutline";
import NoteBreadcrumb from "../../components/note/NoteBreadcrumb";
import IconButton, { ActionIcon } from "../../components/IconButton";
import NotePageIcon from "../../components/note/NotePageIcon";
import NoteCategoryButton from "../../components/note/NoteCategoryButton";
import {
  selectNoteInput,
  type NoteSelectionRange,
} from "../../utils/noteInputSelection";
import {
  ensureTrailingTextBlock,
  groupNoteRows,
  moveNoteBlock,
  moveSelectedNoteBlocks,
  readNoteBlocks,
  summaryBlocks,
  type BlockDropPosition,
} from "../../utils/noteBlocks";
import "./NoteNavigation.css";

type DetailResult =
  | { noteId: string; note: Note }
  | { noteId: string; status?: number };

type SaveStatus = "ready" | "pending" | "failed";

type SplitChange =
  | { type: "open"; from: string; next: string }
  | { type: "swap"; from: string; next: string };

type NavigationSave = {
  urgent: boolean;
  retry: number;
  onStatus: (status: SaveStatus) => void;
};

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

// 노트 편집과 분할 보기의 상태를 관리한다.
export default function NoteDetail() {
  const { noteId } = useParams();
  const navigate = useNavigate();
  const { sidebarNotes } = useOutletContext<{ sidebarNotes: Note[] }>();
  const [summaryNoteId, setSummaryNoteId] = useState<string>();
  const [summaryHost, setSummaryHost] = useState<HTMLDivElement | null>(null);
  const summaryOpen = Boolean(noteId && noteId === summaryNoteId);
  const [secondNoteId, setSecondNoteId] = useState("");
  const splitPickerId = useId();
  const splitPicker = useRef<HTMLDivElement>(null);
  const [splitNavigationMessage, setSplitNavigationMessage] = useState("");
  const splitBlockDragRef = useRef<SplitBlockDrag | null>(null);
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
  const [primarySave, setPrimarySave] = useState<SaveStatus>("ready");
  const [splitSave, setSplitSave] = useState<SaveStatus>("ready");
  const [queuedSplitChange, setQueuedSplitChange] = useState<SplitChange | null>(null);
  const [retrySave, setRetrySave] = useState({ primary: 0, split: 0 });
  const splitNoteId = secondNoteId === noteId ? "" : secondNoteId;
  const splitChange = queuedSplitChange?.from === noteId ? queuedSplitChange : null;
  const primaryReady = primarySave === "ready";
  const splitReady = !splitNoteId || splitSave === "ready";
  const blockNavigation = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) =>
      currentLocation.pathname !== nextLocation.pathname && (!primaryReady || !splitReady),
    [primaryReady, splitReady],
  );
  const blocker = useBlocker(blockNavigation);
  const routeWaiting = blocker.state === "blocked";
  const savePrimary = routeWaiting || splitChange?.type === "swap";
  const saveSplit = routeWaiting || splitChange !== null;
  const saveFailed = (savePrimary && primarySave === "failed") ||
    (saveSplit && Boolean(splitNoteId) && splitSave === "failed");

  const showSplitNote = useCallback((nextId: string) => {
    setSplitSave("ready");
    setSplitNavigationMessage("");
    setSecondNoteId(nextId);
  }, []);

  const swapPanes = useCallback((previousPrimary: string, nextPrimary: string) => {
    setSplitNavigationMessage("");
    setPendingRoleSwap({ previousPrimary, nextPrimary });
    void navigate(`/mypage/${nextPrimary}`, { replace: true });
  }, [navigate]);

  useEffect(() => {
    if (blocker.state === "proceeding" || !splitReady) return;
    if (blocker.state === "blocked" ? !primaryReady
      : !splitChange || (splitChange.type === "swap" && !primaryReady)) return;

    // 저장된 상태가 반영된 뒤 이동한다. 그 사이 새 입력이 생기면 다시 기다린다.
    const frame = window.requestAnimationFrame(() => {
      setQueuedSplitChange(null);
      if (blocker.state === "blocked") blocker.proceed();
      else if (splitChange?.type === "swap") swapPanes(splitChange.from, splitChange.next);
      else if (splitChange) showSplitNote(splitChange.next);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [blocker, primaryReady, splitReady, splitChange, showSplitNote, swapPanes]);

  function changeSplitNote(nextId: string) {
    if (!noteId || nextId === splitNoteId || routeWaiting) return;
    if (splitReady) showSplitNote(nextId);
    else setQueuedSplitChange({ type: "open", from: noteId, next: nextId });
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

    setSplitNavigationMessage("");
    void navigate(`/mypage/${nextId}`);
  }

  // 분할 보기에서 주 화면과 보조 화면의 역할을 맞바꾼다.
  function swapPrimaryNote() {
    if (!noteId || !splitNoteId || pendingRoleSwap || routeWaiting) return;
    if (primaryReady && splitReady) swapPanes(noteId, splitNoteId);
    else setQueuedSplitChange({ type: "swap", from: noteId, next: splitNoteId });
  }

  const secondPane = splitNoteId ? (
    <NoteDetailPane
      key={splitNoteId}
      noteId={splitNoteId}
      hidden={summaryOpen}
      scrollLabel="분할 자료"
      navigationSave={{ urgent: saveSplit, retry: retrySave.split, onStatus: setSplitSave }}
      onOpenAncestor={(id) => openSplitAncestor(id, true)}
    />
  ) : null;
  const primaryPane = (
    <NoteDetailPane
      key={noteId}
      noteId={noteId}
      scrollLabel={splitNoteId ? "기본 자료" : undefined}
      rememberVisit
      summaryHost={summaryHost}
      onOpenSummary={setSummaryNoteId}
      onCloseSummary={() =>
        setSummaryNoteId((current) =>
          current === noteId ? undefined : current,
        )
      }
      pathHost={pathHost}
      shareHost={shareHost}
      favoriteHost={favoriteHost}
      navigationSave={{ urgent: savePrimary, retry: retrySave.primary, onStatus: setPrimarySave }}
      onOpenAncestor={
        splitNoteId ? (id) => openSplitAncestor(id, false) : undefined
      }
    />
  );

  return (
    <main
      className="note-split-view"
      data-split={Boolean(splitNoteId || summaryOpen)}
    >
      <header className="note-workspace-header">
        <div className="note-header-path" ref={setPathHost} />
        <div className="note-header-share" ref={setShareHost} />
        <div className="note-split-toolbar">
          <button
            type="button"
            className="note-split-trigger"
            popoverTarget={splitPickerId}
            aria-label={
              splitSide === "left" ? "왼쪽 분할자료" : "오른쪽 분할자료"
            }
          >
            <span>
              {sidebarNotes
                .find((note) => String(note.id) === splitNoteId)
                ?.title.trim() || (splitNoteId ? "제목 없음" : "분할자료")}
            </span>
            <span className="note-split-chevron" aria-hidden="true" />
          </button>
          <div
            id={splitPickerId}
            ref={splitPicker}
            popover="auto"
            className="note-split-picker"
            role="group"
            aria-label="분할자료 선택"
          >
            {sidebarNotes
              .filter((note) => String(note.id) !== noteId)
              .map((note) => {
                const title = note.title.trim() || "제목 없음";
                return (
                  <button
                    key={note.id}
                    type="button"
                    title={title}
                    aria-pressed={String(note.id) === splitNoteId}
                    onClick={() => {
                      changeSplitNote(String(note.id));
                      splitPicker.current?.hidePopover();
                    }}
                  >
                    {title}
                  </button>
                );
              })}
            {!sidebarNotes.some((note) => String(note.id) !== noteId) && (
              <p>분할 보기로 열 자료가 없어요.</p>
            )}
          </div>
          {splitNoteId && (
            <>
              <IconButton
                icon="switchBase"
                label="기준 자료 바꾸기"
                disabled={pendingRoleSwap !== null || routeWaiting || splitChange !== null}
                onClick={swapPrimaryNote}
              />
              <IconButton
                icon="closeSplit"
                label="분할 보기 닫기"
                disabled={routeWaiting || splitChange !== null}
                onClick={() => changeSplitNote("")}
              />
            </>
          )}
        </div>
        <div className="note-header-favorite" ref={setFavoriteHost} />
      </header>
      {(routeWaiting || splitChange) && (
        <div className="note-navigation-status">
          {saveFailed ? (
            <>
              <p role="alert">자료를 저장하지 못했어요. 저장을 다시 시도하거나 이동을 취소할 수 있어요.</p>
              <button type="button" onClick={() => setRetrySave((previous) => ({
                primary: previous.primary + Number(savePrimary && primarySave === "failed"),
                split: previous.split + Number(saveSplit && splitSave === "failed"),
              }))}>다시 저장</button>
            </>
          ) : (
            <p role="status">변경 내용을 저장한 뒤 이동합니다.</p>
          )}
          <button type="button" onClick={() => {
            setQueuedSplitChange(null);
            if (blocker.state === "blocked") blocker.reset();
          }}>이동 취소</button>
        </div>
      )}
      {splitNoteId && splitNavigationMessage && (
        <p role="status">{splitNavigationMessage}</p>
      )}
      <SplitBlockDragContext.Provider
        value={splitNoteId && !summaryOpen ? splitBlockDragRef : null}
      >
        <div
          className="note-split-panes"
          data-split={Boolean(splitNoteId || summaryOpen)}
        >
          {splitSide === "right" && primaryPane}
          {secondPane}
          {summaryOpen && (
            <div
              className="note-detail-page note-summary-pane"
              ref={setSummaryHost}
            />
          )}
          {splitSide === "left" && primaryPane}
        </div>
      </SplitBlockDragContext.Provider>
    </main>
  );
}

function NoteDetailPane({
  rememberVisit = false,
  summaryHost,
  onOpenSummary,
  onCloseSummary,
  hidden,
  noteId,
  scrollLabel,
  pathHost,
  favoriteHost,
  shareHost,
  navigationSave,
  onOpenAncestor,
}: {
  rememberVisit?: boolean;
  summaryHost?: HTMLDivElement | null;
  onOpenSummary?: (noteId: string) => void;
  onCloseSummary?: () => void;
  hidden?: boolean;
  noteId?: string;
  scrollLabel?: string;
  pathHost?: HTMLDivElement | null;
  favoriteHost?: HTMLDivElement | null;
  shareHost?: HTMLDivElement | null;
  navigationSave: NavigationSave;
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
        if (controller.signal.aborted) return;
        setResult({ noteId, note });
        if (rememberVisit) rememberRecentNote(note.userId, note.id);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setResult({
          noteId,
          status: isAxiosError(cause) ? cause.response?.status : undefined,
        });
      });

    return () => controller.abort();
  }, [noteId, rememberVisit]);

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
    : []; // 현재 노트를 부모로 가진 하위 페이지만 남긴다.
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

  return (
    <section
      className="note-detail-page"
      hidden={hidden}
      aria-label={scrollLabel}
      tabIndex={scrollLabel ? 0 : undefined}
    >
      {!current ? (
        <p role="status">자료를 불러오는 중입니다.</p>
      ) : "note" in current ? (
        <>
          <NoteEditor
            key={current.noteId}
            noteId={current.noteId}
            note={current.note}
            navigationSave={navigationSave}
            childNotes={childNotes}
            pageNotes={notes}
            ancestors={ancestors}
            onOpenAncestor={onOpenAncestor}
            summaryHost={summaryHost}
            onOpenSummary={onOpenSummary}
            onCloseSummary={onCloseSummary}
            onMovedToCategory={(categoryId) => {
              // 현재 자료가 최상위로 이동했으므로 상단 경로도 다시 계산한다.
              setResult((previous) =>
                previous && previous.noteId === noteId && "note" in previous
                  ? {
                      ...previous,
                      note: {
                        ...previous.note,
                        parentNoteId: null,
                        categoryId,
                      },
                    }
                  : previous,
              );
              setNotes((previous) =>
                previous.map((item) =>
                  item.id === current.note.id
                    ? { ...item, parentNoteId: null, categoryId }
                    : item,
                ),
              );
            }}
            onSummaryPageCreated={(child) =>
              setNotes((previous) =>
                previous.some((item) => item.id === child.id)
                  ? previous
                  : [...previous, child],
              )
            }
            pathHost={pathHost}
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
  summaryHost,
  onOpenSummary,
  onCloseSummary,
  onSummaryPageCreated,
  onMovedToCategory,
  noteId,
  note,
  childNotes,
  pageNotes,
  ancestors,
  onOpenAncestor,
  pathHost,
  favoriteHost,
  shareHost,
  navigationSave: { urgent: saveBeforeLeaving, retry: retryNavigationSave, onStatus: reportSaveStatus },
}: {
  summaryHost?: HTMLDivElement | null;
  onOpenSummary?: (noteId: string) => void;
  onCloseSummary?: () => void;
  onSummaryPageCreated: (child: Note) => void;
  onMovedToCategory: (categoryId: number) => void;
  noteId: string;
  note: Note;
  childNotes: Note[];
  pageNotes: Note[];
  ancestors: Note[];
  onOpenAncestor?: (id: number) => void;
  pathHost?: HTMLDivElement | null;
  favoriteHost?: HTMLDivElement | null;
  shareHost?: HTMLDivElement | null;
  navigationSave: NavigationSave;
}) {
  const navigate = useNavigate();
  const splitBlockDragRef = useContext(SplitBlockDragContext);
  const paneActions = useRef<HTMLDetailsElement>(null);
  // AI 입력칸으로 이동해도 마지막으로 드래그한 범위를 보관한다.
  const [selectedTextRange, setSelectedTextRange] =
    useState<NoteSelectionRange | null>(null);

  useEffect(() => {
    if (!splitBlockDragRef) return;

    function closeOutside(event: PointerEvent) {
      const menu = paneActions.current;
      if (menu?.open && !event.composedPath().includes(menu)) {
        menu.open = false;
      }
    }

    document.addEventListener("pointerdown", closeOutside, true);
    return () =>
      document.removeEventListener("pointerdown", closeOutside, true);
  }, [splitBlockDragRef]);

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
    ensureTrailingTextBlock(readNoteBlocks(note.content, noteId)),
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
      blocks: ensureTrailingTextBlock(
        typeof update === "function" ? update(previous.blocks) : update,
      ),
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
    serverContent: note.content,
  });
  const [showSavedNotice, setShowSavedNotice] = useState(false);

  useEffect(() => {
    if (!showSavedNotice) return;
    const timer = window.setTimeout(() => setShowSavedNotice(false), 1000);
    return () => window.clearTimeout(timer);
  }, [saved, showSavedNotice]);
  const [failed, setFailed] = useState<{
    title: string;
    content: string;
    message: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [composing, setComposing] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const editScroll = useRef<{ element: Element; top: number }[]>([]);

  // 분할 화면의 스크롤과 페이지 스크롤을 각각 보존한다.
  function rememberEditScroll() {
    const pane = body.current?.closest(".note-detail-page");
    editScroll.current = [document.scrollingElement, pane].flatMap((element) =>
      element ? [{ element, top: element.scrollTop }] : [],
    );
  }

  useLayoutEffect(() => {
    for (const { element, top } of editScroll.current) element.scrollTop = top;
    editScroll.current = [];
  }, [blocks]);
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
    const nextBlocks = ensureTrailingTextBlock(
      readNoteBlocks(updatedNote.content, noteId),
    );

    setBlockState({ blocks: nextBlocks, undoStack: [] });
    setTitle(updatedNote.title === "제목 없음" ? "" : updatedNote.title);
    setSaved({
      title: updatedNote.title,
      content: JSON.stringify(nextBlocks),
      serverContent: updatedNote.content,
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

  const failedDraft =
    failed?.title === persistedTitle && failed.content === content;
  const saveBusy = saving || composing || movingBlock || creating || trashing;
  const saveStatus: SaveStatus = saveBusy ? "pending"
    : failedDraft ? "failed" : dirty ? "pending" : "ready";
  const handledRetry = useRef(retryNavigationSave);

  useLayoutEffect(() => {
    reportSaveStatus(saveStatus);
  }, [reportSaveStatus, saveStatus]);

  //블록 추가함수
  function handleBlockChange(nextBlock: NoteBlock) {
    const currentBlock = blocks.find((block) => block.id === nextBlock.id);
    if (!currentBlock || currentBlock === nextBlock) return;
    const typing =
      "text" in currentBlock &&
      "text" in nextBlock &&
      currentBlock.type === nextBlock.type &&
      currentBlock.text !== nextBlock.text;
    commitBlockChange(
      (previous) =>
        previous.map((block) =>
          block.id === nextBlock.id ? nextBlock : block,
        ),
      typing ? nextBlock.id : undefined,
    );
  }
  const [imageUploadError, setImageUploadError] = useState("");
  const [fileUploadError, setFileUploadError] = useState("");
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const filePicker = useRef<HTMLInputElement>(null);
  const fileBatchPending = useRef(false);

  // 선택한 파일을 업로드한 뒤 기존 블록 기록과 자동 저장에 연결한다.
  async function attachFile(file: File) {
    if (!file.size || file.size > 10 * 1024 * 1024) {
      throw new Error("10MB 이하의 비어 있지 않은 파일을 선택해 주세요.");
    }
    const attachment = await uploadNoteFile(noteId, file);
    commitBlockChange((previous) => [
      ...previous,
      {
        id: crypto.randomUUID(),
        type: "FILE",
        ...attachment,
      },
    ]);
  }

  // 파일 여러 개를 선택한 경우 선택 순서대로 삽입한다.
  async function attachPageFiles(files: File[], renderImages = false, imageTarget?: { id: string; after: boolean }) {
    if (!files.length || fileBatchPending.current) return;
    fileBatchPending.current = true;
    setUploadingFiles(true);
    setFileUploadError("");
    const failed: string[] = [];
    try {
      for (const file of files) {
        if (
          renderImages &&
          ["image/jpeg", "image/png", "image/gif"].includes(file.type)
        ) {
          const imageId = await attachImage(file, imageTarget);
          if (imageId) imageTarget = { id: imageId, after: true };
          continue;
        }
        try {
          await attachFile(file);
        } catch (error) {
          const invalidSize = !file.size || file.size > 10 * 1024 * 1024;
          const message =
            invalidSize ||
            (isAxiosError(error) && error.response?.status === 413)
              ? "비어 있거나 10MB를 초과한 파일"
              : "업로드 실패";
          failed.push(`${file.name || "첨부 파일"} (${message})`);
        }
      }
      if (failed.length) setFileUploadError(failed.join(", "));
    } finally {
      fileBatchPending.current = false;
      setUploadingFiles(false);
    }
  }

  async function attachImage(file: File, target?: { id: string; after: boolean } | "end") {
    setImageUploadError("");

    try {
      const src = await uploadNoteImage(noteId, file);
      const imageBlock: NoteBlock = {
        id: crypto.randomUUID(),
        type: "IMAGE",
        src,
        alt: file.name || "첨부 사진",
      };
      // 나란히 놓인 블록은 한 줄로 유지하고 이미지가 그 줄 앞이나 뒤에 오게 한다.
      commitBlockChange((previous) => {
        // 생성 중 글을 더 썼어도 최신 본문의 마지막 빈 입력칸 앞에 삽입한다.
        if (target === "end") {
          const last = previous.at(-1);
          return last?.type === "TEXT" && !last.text && !last.rowId
            ? [...previous.slice(0, -1), imageBlock, last]
            : [...previous, imageBlock];
        }
        const index = target ? previous.findIndex((block) => block.id === target.id) : -1;
        if (index < 0 || !target) return [...previous, imageBlock];
        const rowId = previous[index].rowId;
        let boundary = index;
        if (rowId) {
          const step = target.after ? 1 : -1;
          while (previous[boundary + step]?.rowId === rowId) boundary += step;
        }
        const insertion = boundary + Number(target.after);
        return [...previous.slice(0, insertion), imageBlock, ...previous.slice(insertion)];
      });
      return imageBlock.id;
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
    commitBlockChange((previous) =>
      previous.flatMap((block) => (block.id === id ? replacement : [block])),
    );
  }
  function insertChildPageBlock(
    pageId: number,
    title: string,
    afterBlockId?: string,
    reference = false,
  ) {
    const pageBlock: NoteBlock = {
      id: crypto.randomUUID(),
      type: "PAGE",
      pageId,
      referenceTitle: title,
      reference,
    };
    commitBlockChange((previous) => {
      if (
        previous.some(
          (block) => block.type === "PAGE" && block.pageId === pageId,
        )
      ) {
        return previous;
      }
      const anchor = previous.findIndex((block) => block.id === afterBlockId);
      if (anchor >= 0) {
        const rowId = previous[anchor].rowId;
        const end = rowId
          ? previous.findLastIndex((block) => block.rowId === rowId) + 1
          : anchor + 1;
        return [...previous.slice(0, end), pageBlock, ...previous.slice(end)];
      }
      const last = previous.at(-1);
      return last?.type === "TEXT" && !last.text.trim()
        ? [...previous.slice(0, -1), pageBlock, last]
        : [...previous, pageBlock];
    });
  }

  const lastTyping = useRef<{ blockId: string; time: number } | null>(null);

  // 편집 전 상태를 기록하고 변경된 블록 목록을 저장 대상으로 반영한다.
  function commitBlockChange(
    change: (blocks: NoteBlock[]) => NoteBlock[],
    typingBlockId?: string,
  ) {
    const time = window.performance.now();
    const previousTyping = lastTyping.current;
    // 같은 블록에 이어서 입력한 글자는 한 번의 실행 취소로 묶는다.
    const grouped =
      typingBlockId !== undefined &&
      previousTyping?.blockId === typingBlockId &&
      time - previousTyping.time < 650;
    lastTyping.current = typingBlockId
      ? { blockId: typingBlockId, time }
      : null;
    setBlockState((previous) => {
      const nextBlocks = change(previous.blocks);
      if (nextBlocks === previous.blocks) return previous;

      return {
        blocks: ensureTrailingTextBlock(nextBlocks),
        undoStack:
          grouped && previous.undoStack.length
            ? previous.undoStack
            : [...previous.undoStack.slice(-99), previous.blocks],
      };
    });
  }
  //마지막 실행 취소기록 을 꺼내고 되돌리기
  function handleUndo() {
    if (moveLocked.current) return;
    lastTyping.current = null;
    setSelectedTextRange(null);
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
    if (!splitBlockDragRef) return false;
    const block = blocks.find((item) => item.id === id);
    if (!block || (block.type === "PAGE" && !block.reference)) return false;

    splitBlockDragRef.current = {
      noteId,
      block,
      applyMovedNote,
      setMoveLock: setBlockMoveLock,
      isSaved: () =>
        !hasUnsavedChanges.current && !inFlight.current && !moveLocked.current,
      remove: () => {
        commitBlockChange((previous) =>
          previous.includes(block)
            ? previous.filter((item) => item !== block)
            : previous,
        );
      },
    };
    return true;
  }

  // 다른 분할 화면에서 끌어온 블록의 이동을 서버에 요청한다.
  async function receiveSplitBlock(
    targetId: string | null,
    position: BlockDropPosition | "end",
  ) {
    const drag = splitBlockDragRef?.current;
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
      drag.block.type === "DIVIDER" ||
      drag.block.type === "SITE_LINK" ||
      drag.block.type === "FILE" ||
      drag.block.type === "IMAGE"
    ) {
      drag.setMoveLock(true);
      setBlockMoveLock(true);

      let needsRefresh = false;

      try {
        const lastBlock = blocks.at(-1);
        let trailingTextOnlyInEditor = false;
        if (
          lastBlock?.type === "TEXT" &&
          lastBlock.text === "" &&
          lastBlock.id === targetId
        ) {
          try {
            const serverBlocks: unknown = JSON.parse(saved.serverContent);
            trailingTextOnlyInEditor =
              Array.isArray(serverBlocks) &&
              !serverBlocks.some((block) => block?.id === targetId);
          } catch {
            // 기존 일반 텍스트 자료에는 기존 이동 요청 방식을 사용한다.
          }
        }
        await moveNoteBlockBetweenNotes(
          drag.noteId,
          noteId,
          drag.block.id,
          trailingTextOnlyInEditor ? null : targetId,
          trailingTextOnlyInEditor ? "end" : position,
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
      return position === "end" || !targetId
        ? next
        : moveNoteBlock(next, moved.id, targetId, position, rowId);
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

      // 슬래시를 입력한 본문 위에 새 페이지 링크를 넣는다.
      const nextBlocks = blocks.flatMap((block) =>
        block.id === sourceBlockId ? [pageBlock, block] : [block],
      );
      //JSON으로 위치정보보냄
      const nextContent = JSON.stringify(nextBlocks);
      //JSON.stringify()로 블록 배열을 문자열로 바꾸고, updateNote()로 부모 페이지 본문에 저장
      setBlocks(nextBlocks);
      await updateNote(noteId, persistedTitle, nextContent);
      setSaved({
        title: persistedTitle,
        content: nextContent,
        serverContent: nextContent,
      });
      navigate(`/mypage/${newNoteId}`); //중복저장 방지
    } catch {
      setCreateError("하위 페이지를 만들지 못했습니다.");
    } finally {
      creatingSubpage.current = false;
      setCreating(false);
    }
  }
  // 클립보드의 블록을 현재 노트에 삽입할 수 있도록 준비한다.
  function handlePasteBlocks(
    pasted: NoteBlock[],
    targetId?: string,
    range?: { start: number; end: number },
    textSelectionRange?: NoteSelectionRange,
  ) {
    commitBlockChange((previous) => {
      if (textSelectionRange) {
        const selection = splitSelectedNoteBlocks(previous, textSelectionRange);
        if (selection) {
          const before =
            textSelectionRange.start.offset > 0
              ? selection.replacement.slice(0, 1)
              : [];
          const after = selection.replacement.slice(before.length);
          return [
            ...previous.slice(0, selection.first),
            ...before,
            ...pasted,
            ...after,
            ...previous.slice(selection.last + 1),
          ];
        }
      }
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
        return [
          ...previous.slice(0, index - 1),
          ...(before.text ? [before] : []),
          ...pasted,
          ...(after.text ? [after] : []),
          ...previous.slice(index),
        ];
      }

      return [...previous.slice(0, index), ...pasted, ...previous.slice(index)];
    });
  }

  function handleCutTextRange(range: NoteSelectionRange) {
    // 본문에서 선택 범위만 제거하고, 하위 페이지 자체는 보존한다.
    commitBlockChange((previous) => {
      const selection = splitSelectedNoteBlocks(previous, range);
      return selection
        ? [
            ...previous.slice(0, selection.first),
            ...selection.remainder,
            ...previous.slice(selection.last + 1),
          ]
        : previous;
    });
    setSelectedTextRange(null);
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
      ensureTrailingTextBlock(
        items.filter(
          (block) =>
            (block.type === "PAGE" && !block.reference) ||
            !selectedIds.has(block.id),
        ),
      );

    if (pageIds.length === 0) {
      rememberEditScroll();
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
          ensureTrailingTextBlock(
            items.filter(
              (block) => block.type !== "PAGE" || !moved.has(block.pageId),
            ),
          );

        rememberEditScroll();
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
      setSaved({ title: persistedTitle, content, serverContent: content });
      setShowSavedNotice(true);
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
    if (!dirty || saveBusy) return;
    const retry = handledRetry.current !== retryNavigationSave;
    if (failedDraft && (!saveBeforeLeaving || !retry)) return;
    // 이동 요청이 있으면 평소의 700ms 입력 대기를 건너뛴다.
    const timeout = window.setTimeout(() => {
      handledRetry.current = retryNavigationSave;
      void save();
    }, saveBeforeLeaving ? 0 : 700);
    return () => window.clearTimeout(timeout);
  }, [dirty, saveBusy, failedDraft, saveBeforeLeaving, retryNavigationSave, save]);

  useEffect(() => {
    if (!dirty && !saveBusy) return;

    // 저장이 끝나기 전에 창을 닫거나 새로고침할 때 경고한다.
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, saveBusy]);

  //
  function handleShareToBoard() {
    // 회원 전용 다운로드는 공용 게시글에서 제외한다.
    const sharedBlocks: NoteBlock[] = blocks
      .filter((block) => block.type !== "PAGE" && block.type !== "FILE")
      .map((block) =>
        block.type === "SITE_LINK"
          ? { id: block.id, rowId: block.rowId, type: "TEXT", text: block.url }
          : block,
      );

    const content = sharedBlocks
      .flatMap((block) => {
        switch (block.type) {
          case "DIVIDER":
            return ["---"];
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
  function handleCategoryChanged(categoryId: number | null) {
    const moved = note.parentNoteId !== null && categoryId !== null;

    const updateCategory = (item: Note) =>
      item.id === note.id
        ? {
            ...item,
            categoryId,
            parentNoteId: moved ? null : item.parentNoteId,
          }
        : item;
    setSidebarNotes((previous) => previous.map(updateCategory));
    setFavoriteNotes((previous) => previous.map(updateCategory));

    if (moved) onMovedToCategory(categoryId);
  }

  const shareButton = (
    <>
      <IconButton
        icon="publish"
        label="게시판에 올리기"
        onClick={handleShareToBoard}
      />

      <NoteCategoryButton note={note} onChanged={handleCategoryChanged} />

      <IconButton
        icon="pdfExport"
        label="PDF 내보내기"
        onClick={() => window.print()}
      />
    </>
  );

  // 첫 블록과 마지막 블록은 드래그한 글자만 사용한다.
  const selectionStart = blocks.findIndex(
    (block) => block.id === selectedTextRange?.start.blockId,
  );
  const selectionEnd = blocks.findIndex(
    (block) => block.id === selectedTextRange?.end.blockId,
  );
  const selectedText =
    selectedTextRange && selectionStart >= 0 && selectionEnd >= selectionStart
      ? blocks
          .slice(selectionStart, selectionEnd + 1)
          .map((block, index) => {
            if (block.type === "TABLE")
              return block.cells.map((row) => row.join(" | ")).join("\n");
            if (
              block.type !== "TEXT" &&
              block.type !== "HEADING" &&
              block.type !== "CODE"
            )
              return "";
            return block.text.slice(
              index === 0 ? selectedTextRange.start.offset : 0,
              selectionStart + index === selectionEnd
                ? selectedTextRange.end.offset
                : undefined,
            );
          })
          .join("\n\n")
          .trim()
      : "";
  const stickyNoteEnabled =
    localStorage.getItem("ai-notes-sticky-enabled") !== "false"; //포스트잇 숨기
  const [stickyStatus, setStickyStatus] = useState("");
  const [sendingSticky, setSendingSticky] = useState(false);

  // 선택한 글을 이 PC에서 실행 중인 포스트잇으로 보낸다.
  async function sendToStickyNote() {
    if (!selectedText || sendingSticky) return;
    setSendingSticky(true);
    setStickyStatus("");
    try {
      const response = await fetch("http://127.0.0.1:43927/memo", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-AI-Notes": "sticky-note",
        },
        body: JSON.stringify({ text: selectedText }),
      });
      if (!response.ok) throw new Error("포스트잇 전송에 실패했어요.");
      setStickyStatus("포스트잇에 보냈어요.");
    } catch {
      setStickyStatus(
        "보내지 못했어요. 포스트잇 앱을 실행한 뒤 다시 눌러 주세요.",
      );
    } finally {
      setSendingSticky(false);
    }
  }

  // AI가 응답하는 동안 원본이 바뀌었다면 이전 내용 기준의 편집을 막는다.
  async function applyAiEdit(edit: AiNoteEdit, target: AiNoteEditTarget) {
    // 제안을 만든 뒤 본문이 달라졌으면 이전 위치에 적용하지 않는다.
    if (target.content !== content)
      throw new Error(
        "노트 내용이 바뀌었어요. 편집 제안을 다시 만들어 주세요.",
      );
    if (hasUnsavedChanges.current || inFlight.current || moveLocked.current) {
      throw new Error("노트 저장이 끝난 뒤 적용해 주세요.");
    }

    const proposed = summaryBlocks(edit.content).filter(
      (block) => block.type !== "TEXT" || block.text.trim(),
    );
    if (proposed.length === 0) throw new Error("적용할 블록이 없어요.");
    const range = target.range;
    const start = blocks.findIndex(
      (block) => block.id === range?.start.blockId,
    );
    const end = blocks.findIndex((block) => block.id === range?.end.blockId);

    if (edit.action === "page") {
      const title = edit.title || "AI 하위 페이지";
      const pageId = await createNote(
        title,
        JSON.stringify(ensureTrailingTextBlock(proposed)),
        note.id,
      );
      insertChildPageBlock(Number(pageId), title, range?.end.blockId);
      const child = await fetchNote(pageId).catch(() => null);
      if (child) onSummaryPageCreated(child);
      return { pageId, title };
    }

    if (edit.action === "replace") {
      const first = blocks[start];
      const last = blocks[end];
      if (
        !range ||
        start < 0 ||
        end < start ||
        first?.type !== "TEXT" ||
        last?.type !== "TEXT" ||
        blocks
          .slice(start, end + 1)
          .some((block) => block.type !== "TEXT" || block.rowId)
      ) {
        throw new Error("교체하려면 일반 텍스트 블록의 글자만 선택해 주세요.");
      }
      const before = sliceTextBlock(first, 0, range.start.offset);
      const after = sliceTextBlock(
        last,
        range.end.offset,
        last.text.length,
        crypto.randomUUID(),
      );
      rememberEditScroll();
      commitBlockChange((previous) => [
        ...previous.slice(0, start),
        ...(before.text ? [before] : []),
        ...proposed,
        ...(after.text ? [after] : []),
        ...previous.slice(end + 1),
      ]);
    } else {
      const last = blocks.at(-1);
      const endOfNote =
        last?.type === "TEXT" && !last.text ? blocks.length - 1 : blocks.length;
      const rowId = blocks[end]?.rowId;
      const insertion = rowId
        ? blocks.findLastIndex((block) => block.rowId === rowId) + 1
        : end >= 0
          ? end + 1
          : endOfNote;
      rememberEditScroll();
      commitBlockChange((previous) => [
        ...previous.slice(0, insertion),
        ...proposed,
        ...previous.slice(insertion),
      ]);
    }
    setSelectedTextRange(null);
  }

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

  const notePath = (
    <div className="note-path-with-status">
      <div className="note-save-status">
        {failedDraft && !saving ? (
          <span role="alert">{failed.message}</span>
        ) : (
          <span role="status">
            {saving
              ? "저장 중…"
              : dirty
                ? "저장 대기 중…"
                : showSavedNotice
                  ? "저장됨"
                  : ""}
          </span>
        )}
      </div>
      <NoteBreadcrumb
        ancestors={ancestors}
        note={note}
        title={saved.title}
        onOpenAncestor={onOpenAncestor}
      />
    </div>
  );

  return (
    <>
      {pathHost ? createPortal(notePath, pathHost) : notePath}
      {creating && <p role="status">하위 페이지를 만드는 중…</p>}
      {createError && <p role="alert">{createError}</p>}
      {favoriteHost &&
        !splitBlockDragRef &&
        createPortal(favoriteButton, favoriteHost)}
      {shareHost && !splitBlockDragRef && createPortal(shareButton, shareHost)}
      {trashing && <p role="status">휴지통으로 보내는 중…</p>}
      {trashError && <p role="alert">{trashError}</p>}
      {blockMoveError && <p role="alert">{blockMoveError}</p>}
      {movingBlock && !blockMoveError && <p role="status">블록을 옮기는 중…</p>}
      <article inert={creating || movingBlock}>
        <div className="note-title-row">
          <NotePageIcon noteId={note.id} userId={note.userId} editable />
          <h1 className="note-title-heading">
            <textarea
              id={`detail-title-${noteId}`}
              rows={1}
              className="note-title-input"
              aria-label="자료 제목"
              placeholder="제목 없음"
              value={title}
              maxLength={200}
              onChange={(event) => {
                const nextTitle = event.currentTarget.value.replace(
                  /[\r\n]+/g,
                  " ",
                );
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
                const firstInput = body.current?.querySelector<HTMLElement>(
                  ".note-rich-input, .note-block-heading, .note-table-editor input, textarea.note-code-body",
                );
                firstInput?.focus();
                if (
                  firstInput instanceof HTMLDivElement &&
                  firstInput.matches(".note-rich-input")
                ) {
                  selectNoteInput(firstInput, 0);
                }
              }}
            />
          </h1>

          <input
            ref={filePicker}
            type="file"
            multiple
            hidden
            onChange={(event) => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = "";
              void attachPageFiles(files);
            }}
          />
          <IconButton
            icon="attachFile"
            label="파일 첨부"
            disabled={uploadingFiles}
            onClick={() => filePicker.current?.click()}
          />
          {!splitBlockDragRef && !shareHost && shareButton}
        </div>
        {favoriteError && <p role="alert">{favoriteError}</p>}
        {uploadingFiles && <p role="status">파일을 첨부하는 중…</p>}
        {fileUploadError && (
          <p role="alert">첨부하지 못한 파일 · {fileUploadError}</p>
        )}
        <div className="note-outline-layout">
          <div
            ref={body}
            role="group"
            aria-label="본문"
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={() => setComposing(false)}
            onPaste={(event) => {
              const files = Array.from(event.clipboardData.files);
              if (!files.length) return;

              event.preventDefault();
              void attachPageFiles(files, true);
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
              const block = event.target instanceof Element
                ? event.target.closest<HTMLElement>("[data-block-id]")
                : null;
              const bounds = block?.getBoundingClientRect();
              const id = block?.dataset.blockId;
              const target = id && bounds
                ? { id, after: event.clientY >= bounds.top + bounds.height / 2 }
                : undefined;
              void attachPageFiles(Array.from(event.dataTransfer.files), true, target);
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
              onMoveSelectedBlocks={(ids, targetId, position) =>
                commitBlockChange((previous) =>
                  moveSelectedNoteBlocks(previous, ids, targetId, position),
                )
              }
              onMoveBlockBeside={handleMoveBlock}
              splitDrag={
                splitBlockDragRef
                  ? {
                      start: startSplitBlockDrag,
                      end: () => {
                        splitBlockDragRef.current = null;
                      },
                      canDrop: () =>
                        Boolean(
                          splitBlockDragRef.current &&
                          splitBlockDragRef.current.noteId !== noteId,
                        ),
                      drop: (targetId, position) =>
                        void receiveSplitBlock(targetId, position),
                    }
                  : undefined
              }
              pageNotes={pageNotes}
              currentNoteId={note.id}
              onUndo={handleUndo}
              stickyAction={
                stickyNoteEnabled && selectedText
                  ? {
                      send: () => void sendToStickyNote(),
                      pending: sendingSticky,
                      status: stickyStatus,
                    }
                  : undefined
              }
              onTextRangeChange={(range) => {
                setSelectedTextRange(range);
                setStickyStatus("");
              }}
              onCutTextRange={handleCutTextRange}
              onCutBlocks={(ids) => {
                // 잘라내기는 본문 블록만 제거하고 실제 하위 페이지는 보존한다.
                const cut = new Set(ids);
                rememberEditScroll();
                commitBlockChange((previous) => previous.filter((block) => !cut.has(block.id)));
              }}
            />
            {imageUploadError && <p role="alert">{imageUploadError}</p>}
          </div>
          <div className="note-side-tools">
            {splitBlockDragRef && (
              <details className="note-pane-actions" ref={paneActions}>
                <summary aria-label="자료 작업" title="자료 작업">
                  <ActionIcon icon="menu" />
                </summary>
                <div className="note-pane-actions-list">
                  {shareButton}
                  {favoriteButton}
                </div>
              </details>
            )}
            {!favoriteHost && !splitBlockDragRef && favoriteButton}
            <NoteOutline blocks={blocks} bodyRef={body} />
          </div>
        </div>
        {unlinkedChildNotes.length > 0 && (
          <ul aria-label="하위 페이지">
            {unlinkedChildNotes.map((child) => (
              <li key={child.id}>
                <Link to={`/mypage/${child.id}`}>{child.title}</Link>{" "}
                <button
                  type="button"
                  disabled={movingBlock}
                  onClick={() => insertChildPageBlock(child.id, child.title)}
                >
                  본문에 페이지 블록 추가
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>
      {/* PDF 내보내기 */}
      {pathHost &&
        createPortal(
          <section className="note-print-sheet">
            <h1>{title.trim() || "제목 없음"}</h1>
            <ReadOnlyNoteBody
              content={JSON.stringify(blocks)}
              noteId={note.id}
            />
          </section>,
          document.body,
        )}

      {/* ai 노트 페널 */}
      {onOpenSummary && onCloseSummary && (
        <AiNotePanel
          onAttachFile={attachFile}
          onAttachImage={(file) => attachImage(file, "end")}
          memberId={note.userId}
          noteId={noteId}
          summaryHost={summaryHost}
          selectedText={selectedText}
          editTarget={{ content, range: selectedTextRange }}
          onApplyEdit={applyAiEdit}
          linkablePages={pageNotes
            .filter((page) => page.id !== note.id)
            .map((page) => ({
              pageId: String(page.id),
              title: page.title.trim() || "제목 없음",
            }))}
          // 기존 페이지는 복제하지 않고 본문에 참조 블록을 넣는다.
          onLinkPage={(pageId, target) => {
            if (
              target.content !== content ||
              hasUnsavedChanges.current ||
              inFlight.current ||
              moveLocked.current
            ) {
              throw new Error("노트가 변경됐어요. 다시 요청해 주세요.");
            }
            const page = pageNotes.find(
              (item) => String(item.id) === pageId && item.id !== note.id,
            );
            if (!page) throw new Error("연결할 페이지를 찾지 못했어요.");
            const title = page.title.trim() || "제목 없음";
            insertChildPageBlock(
              page.id,
              title,
              target.range?.end.blockId,
              true,
            );
            return { pageId, title };
          }}
          onFindPage={(pageId) => {
            const block = blocks.find(
              (item) => item.type === "PAGE" && String(item.pageId) === pageId,
            );
            if (!block) return false;
            const element = body.current?.querySelector<HTMLElement>(
              `[data-block-id="${CSS.escape(block.id)}"]`,
            );
            if (!element) return false;
            element.scrollIntoView({
              block: "center",
              behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
                .matches
                ? "auto"
                : "smooth",
            });
            element
              .querySelector<HTMLElement>("a")
              ?.focus({ preventScroll: true });
            return true;
          }}
          onClearSelectedText={() => setSelectedTextRange(null)}
          onOpenSummary={() => onOpenSummary(noteId)}
          onCloseSummary={onCloseSummary}
          blocked={dirty || saving || composing || movingBlock || creating}
          onCreatePage={async (summary, summaryTitle, image) => {
            if (image) {
              // 서버에 저장된 페이지 블록을 열려 있는 부모 편집기에도 반영한다.
              setBlockMoveLock(true);
              try {
                const pageId = await saveAiPage(
                  noteId,
                  summaryTitle,
                  JSON.stringify(summaryBlocks(summary)),
                  image,
                );
                const parent = await fetchNote(noteId).catch(() => null);
                if (parent) applyMovedNote(parent);
                else insertChildPageBlock(Number(pageId), summaryTitle);
                const child = await fetchNote(pageId).catch(() => null);
                if (child) onSummaryPageCreated(child);
                return pageId;
              } finally {
                setBlockMoveLock(false);
              }
            }

            const pageId = await createNote(
              summaryTitle,
              JSON.stringify(summaryBlocks(summary)),
              note.id,
            );
            insertChildPageBlock(Number(pageId), summaryTitle);
            const child = await fetchNote(pageId).catch(() => null);
            if (child) onSummaryPageCreated(child);
            return pageId;
          }}
          onReplaceBody={(summary) => {
            if (
              hasUnsavedChanges.current ||
              inFlight.current ||
              moveLocked.current
            )
              return false;
            rememberEditScroll();
            commitBlockChange((previous) => [
              ...summaryBlocks(summary),
              ...previous.filter((block) => block.type === "PAGE"),
            ]);
            return true;
          }}
        />
      )}
      {splitBlockDragRef && (
        <div
          className="note-end-drop"
          data-active={endDropActive}
          onDragOver={(event) => {
            if (
              !event.dataTransfer.types.includes(
                "application/x-ai-notes-split-block",
              ) ||
              !splitBlockDragRef.current ||
              splitBlockDragRef.current.noteId === noteId
            )
              return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            setEndDropActive(true);
          }}
          onDragLeave={() => setEndDropActive(false)}
          onDrop={(event) => {
            if (
              !event.dataTransfer.types.includes(
                "application/x-ai-notes-split-block",
              ) ||
              !splitBlockDragRef.current ||
              splitBlockDragRef.current.noteId === noteId
            )
              return;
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
