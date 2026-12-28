import "../../note-editor.css";
import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import { Link, useOutletContext } from "react-router-dom";
import {
  fetchTrashedNotes,
  permanentlyDeleteNote,
  restoreNote,
  emptyTrash,
  fetchNotes,
} from "../../api/noteApi";
import type { Note } from "../../types/Note";
import ReadOnlyNoteBody from "../../components/note/ReadOnlyNoteBody";
import NotePageIcon from "../../components/note/NotePageIcon";
import { ActionIcon } from "../../components/IconButton";
import LoadingState from "../../components/LoadingState";
import ConfirmActionDialog from "../../components/ConfirmActionDialog";

type TrashConfirmation =
  | { kind: "delete"; ids: number[]; trigger: HTMLButtonElement }
  | { kind: "empty"; trigger: HTMLButtonElement };

// 휴지통 자료를 선택해 복원하거나 영구 삭제한다.
export default function NoteTrash() {
  const { setSidebarNotes } = useOutletContext<{
    setSidebarNotes: Dispatch<SetStateAction<Note[]>>;
  }>();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false); //휴지통에서 상세보기
  const [restoring, setRestoring] = useState(false);
  const [confirmation, setConfirmation] = useState<TrashConfirmation | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const busy = deleting || restoring; // 복원 과 삭제가 동시에 안되도록 처리
  const noteCount = notes?.length ?? 0;
  const allSelected = noteCount > 0 && selectedIds.length === noteCount;

  useEffect(() => {
    const controller = new AbortController();

    fetchTrashedNotes(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setNotes(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError("휴지통을 불러오지 못했습니다.");
        }
      });

    return () => controller.abort();
  }, []);

  // 선택한 자료를 복구할 수 없게 삭제하기 전에 확인한다.
  async function handlePermanentDelete(ids: number[]) {
    if (busy || ids.length === 0) return;

    setDeleting(true);
    setDeleteError("");
    try {
      const results = await Promise.allSettled(ids.map(permanentlyDeleteNote));
      const deletedIds = new Set(
        ids.filter((_, index) => results[index].status === "fulfilled"),
      );

      setNotes(
        (previous) =>
          previous?.filter((note) => !deletedIds.has(note.id)) ?? null,
      );
      setSelectedIds((previous) =>
        previous.filter((id) => !deletedIds.has(id)),
      );

      const failedCount = ids.length - deletedIds.size;
      if (failedCount > 0) {
        setDeleteError(`자료 ${failedCount}개를 영구 삭제하지 못했습니다.`);
      }
    } finally {
      setDeleting(false);
    }
  }
  //휴지통 비우기
  async function handleEmptyTrash() {
    if (busy || !notes?.length) return;

    setDeleting(true);
    setDeleteError("");

    try {
      await emptyTrash();
      setNotes([]);
      setSelectedIds([]);
    } catch {
      setDeleteError("휴지통을 비우지 못했습니다.");
    } finally {
      setDeleting(false);
    }
  }

  // 휴지통에서 선택한 자료를 내 자료로 되돌린다.
  async function handleRestore(noteId: number) {
    if (busy) return;

    setRestoring(true);
    setDeleteError("");

    try {
      await restoreNote(noteId);

      void fetchNotes()
        .then(setSidebarNotes)
        .catch(() => {
          setDeleteError("자료는 복원되었지만 왼쪽 목록을 갱신하지못했습니다.");
        });
      setNotes(
        (previous) => previous?.filter((note) => note.id !== noteId) ?? null,
      );
      setSelectedIds((previous) => previous.filter((id) => id !== noteId));
    } catch {
      setDeleteError("페이지를 복원하지 못했습니다.");
    } finally {
      setRestoring(false);
    }
  }
  return (
    <main className="trash-page">
      <h1 ref={heading} tabIndex={-1} className="feature-page-title"><ActionIcon icon="trash" />휴지통</h1>

      {noteCount > 0 && (
        <div className="trash-toolbar">
          <label className="trash-select-all">
            <input
              type="checkbox"
              ref={(input) => {
                if (input) input.indeterminate = selectedIds.length > 0 && !allSelected;
              }}
              checked={allSelected}
              disabled={busy}
              onChange={(event) =>
                setSelectedIds(event.currentTarget.checked ? notes?.map((note) => note.id) ?? [] : [])
              }
            />
            전체 선택
          </label>
          <span role="status" className="trash-selection-count">
            {noteCount}개 중 {selectedIds.length}개 선택
          </span>
          <button
            type="button"
            className="feature-action trash-action-danger"
            disabled={busy || selectedIds.length === 0}
            onClick={(event) => setConfirmation({
              kind: "delete",
              ids: selectedIds,
              trigger: event.currentTarget,
            })}
          >
            <ActionIcon icon="selectTrash" />
            {deleting ? "삭제 중…" : "선택 영구 삭제"}
          </button>

          <button
            type="button"
            className="feature-action trash-action-danger"
            disabled={busy}
            onClick={(event) => setConfirmation({ kind: "empty", trigger: event.currentTarget })}
          >
            <ActionIcon icon="trash" />
            휴지통 비우기
          </button>
        </div>
      )}
      {deleteError && <p role="alert">{deleteError}</p>}

      {error ? (
        <p role="alert">{error}</p>
      ) : notes === null ? (
        <LoadingState label="휴지통을 불러오는 중…" />
      ) : notes.length === 0 ? (
        <div className="empty-state">
          <ActionIcon icon="trash" />
          <h2>휴지통이 비어 있어요</h2>
          <Link className="feature-action" to="/mypage"><ActionIcon icon="notes" />내 자료로 이동</Link>
        </div>
      ) : (
        <ul className="trash-list">
          {notes.map((note) => (
            <li key={note.id} data-selected={selectedIds.includes(note.id) || undefined}>
              <div className="trash-row">
                <input
                  type="checkbox"
                  aria-label={`${note.title} 선택`}
                  checked={selectedIds.includes(note.id)}
                  disabled={busy}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setSelectedIds((previous) =>
                      checked
                        ? [...previous, note.id]
                        : previous.filter((id) => id !== note.id),
                    );
                  }}
                />
                <div className="trash-row-details">
                  <Link to={`/mypage/trash/${note.id}`}>
                    <NotePageIcon noteId={note.id} userId={note.userId} />
                    {note.title}
                  </Link>
                  {note.deletedAt && (
                    <time dateTime={note.deletedAt}>삭제일 {note.deletedAt.slice(0, 10)}</time>
                  )}
                </div>
                <div className="trash-row-actions">
                  <button
                    type="button"
                    className="feature-action"
                    aria-expanded={previewId === note.id}
                    onClick={() =>
                      setPreviewId((current) =>
                        current === note.id ? null : note.id,
                      )
                    }
                  >
                    <ActionIcon icon="search" />
                    {previewId === note.id ? "미리보기 닫기" : "미리보기"}
                  </button>

                  <button
                    type="button"
                    className="feature-action feature-action-primary"
                    disabled={busy}
                    onClick={() => void handleRestore(note.id)}
                  >
                    <ActionIcon icon="restore" />
                    복원
                  </button>
                  <button
                    type="button"
                    className="feature-action trash-action-danger"
                    disabled={busy}
                    onClick={(event) => setConfirmation({
                      kind: "delete",
                      ids: [note.id],
                      trigger: event.currentTarget,
                    })}
                  >
                    <ActionIcon icon="trash" />
                    영구 삭제
                  </button>
                </div>
              </div>
              {previewId === note.id && (
                <div className="trash-preview" aria-label="휴지통 자료 미리보기">
                  <ReadOnlyNoteBody content={note.content} noteId={note.id} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {confirmation && (
        <ConfirmActionDialog
          title={confirmation.kind === "empty"
            ? "휴지통을 비울까요?"
            : `자료 ${confirmation.ids.length}개를 영구 삭제할까요?`}
          description="삭제한 자료는 복원할 수 없습니다."
          confirmLabel={confirmation.kind === "empty" ? "휴지통 비우기" : "영구 삭제"}
          pendingLabel="삭제 중…"
          trigger={confirmation.trigger}
          getFallbackFocus={() => heading.current}
          onConfirm={() => confirmation.kind === "empty"
            ? handleEmptyTrash()
            : handlePermanentDelete(confirmation.ids)}
          onDismiss={() => setConfirmation(null)}
        />
      )}
    </main>
  );
}
