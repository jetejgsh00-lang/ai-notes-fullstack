import { ActionIcon } from "../../components/IconButton";
import LoadingState from "../../components/LoadingState";
import ConfirmActionDialog from "../../components/ConfirmActionDialog";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  fetchNotes,
  fetchTrashDetail,
  permanentlyDeleteNote,
  restoreNote,
} from "../../api/noteApi";
import type { Note } from "../../types/Note";
import ReadOnlyNoteBody from "../../components/note/ReadOnlyNoteBody";
import { Link, useNavigate, useOutletContext, useParams } from "react-router-dom";

// 휴지통 안에서도 하위 페이지를 읽기 전용으로 열어 볼 수 있다.
export default function NoteTrashDetail() {
  const { noteId } = useParams<{ noteId: string }>();

  const navigate = useNavigate();
  const { setSidebarNotes } = useOutletContext<{
    setSidebarNotes: Dispatch<SetStateAction<Note[]>>;
  }>();

  //자료찾기

  const [action, setAction] = useState<"restore" | "delete" | null>(null);
  const [actionError, setActionError] = useState("");
  const [confirmation, setConfirmation] = useState<{
    noteId: number;
    trigger: HTMLButtonElement;
  } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [result, setResult] = useState<{
    noteId: string;
    note: Note | null;
    error?: string;
  } | null>(null);

  useEffect(() => {
    if (!noteId) return;
    const controller = new AbortController();

    fetchTrashDetail(noteId, controller.signal)
      .then((note) => {
        if (!controller.signal.aborted) setResult({ noteId, note });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setResult({
            noteId,
            note: null,
            error: "휴지통 자료를 불러오지 못했습니다.",
          });
        }
      });

    return () => controller.abort();
  }, [noteId]);

  const current = result?.noteId === noteId ? result : null;
  const note = current?.note;

  async function handleAction(nextAction: "restore" | "delete") {
    if (!note?.deletedAt || action) return;

    const deleting = nextAction === "delete";
    setAction(nextAction);
    setActionError("");
    try {
      if (deleting) {
        await permanentlyDeleteNote(note.id);
        navigate("/mypage/trash", { replace: true });
      } else {
        await restoreNote(note.id);
        void fetchNotes()
          .then(setSidebarNotes)
          .catch(() => {
            // 목록 조회가 실패해도 복원된 자료는 열 수 있다.
          });
        navigate(`/mypage/${note.id}`, { replace: true });
      }
    } catch {
      setActionError(
        deleting
          ? "자료를 영구 삭제하지 못했습니다."
          : "자료를 복원하지 못했습니다.",
      );
    } finally {
      setAction(null);
    }
  }

  return (
    <main className="trash-page trash-detail">
      <h1 ref={heading} tabIndex={-1} className="feature-page-title"><ActionIcon icon="trash" />휴지통 자료 상세</h1>
      {current?.error ? (
        <p role="alert">{current.error}</p>
      ) : !current ? (
        <LoadingState label="삭제한 자료를 불러오는 중…" />
      ) : note ? (
        <article>
          <h2>{note.title}</h2>
          <ReadOnlyNoteBody
            content={note.content}
            noteId={note.id}
            getPageHref={(pageId) => `/mypage/trash/${pageId}`}
          />
          {note.deletedAt && (
            <div className="trash-row-actions">
              <button
                type="button"
                className="feature-action feature-action-primary"
                disabled={action !== null}
                onClick={() => void handleAction("restore")}
              >
                <ActionIcon icon="restore" />
                {action === "restore" ? "복원 중…" : "복원"}
              </button>
              <button
                type="button"
                className="feature-action trash-action-danger"
                disabled={action !== null}
                onClick={(event) => setConfirmation({ noteId: note.id, trigger: event.currentTarget })}
              >
                <ActionIcon icon="trash" />
                {action === "delete" ? "삭제 중…" : "영구 삭제"}
              </button>
            </div>
          )}
          {actionError && <p role="alert">{actionError}</p>}
        </article>
      ) : (
        <p>휴지통에서 해당 자료를 찾을 수 없습니다.</p>
      )}
      <Link to="/mypage/trash">휴지통으로 돌아가기</Link>
      {confirmation && note?.id === confirmation.noteId && (
        <ConfirmActionDialog
          title="이 자료를 영구 삭제할까요?"
          description="삭제한 자료는 복원할 수 없습니다."
          confirmLabel="영구 삭제"
          pendingLabel="삭제 중…"
          trigger={confirmation.trigger}
          getFallbackFocus={() => heading.current}
          onConfirm={() => handleAction("delete")}
          onDismiss={() => setConfirmation(null)}
        />
      )}
    </main>
  );
}
