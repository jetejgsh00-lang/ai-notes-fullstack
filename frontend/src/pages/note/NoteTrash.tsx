import { useEffect, useState } from "react";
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
  const busy = deleting || restoring; // 복원 과 삭제가 동시에 안되도록 처리

  useEffect(() => {
    const controller = new AbortController();

    fetchTrashedNotes(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setNotes(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError("휴지통을 불러오지못했습니다.");
        }
      });

    return () => controller.abort();
  }, []);

  async function handlePermanentDelete(ids: number[]) {
    if (busy || ids.length === 0) return;
    if (
      !window.confirm(
        `자료 ${ids.length}개를 영구 삭제할까요? 삭제한 자료는 복원할 수 없습니다.`,
      )
    )
      return;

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
    if (
      !window.confirm("휴지통을 비울까요? [삭제한 자료는 복원할 수 없습니다.]")
    ) {
      return;
    }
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
    <main>
      <h1>휴지통</h1>

      {!!notes?.length && ( // 휴지통에 자료가 있을때만 나타남
        <>
          <button
            type="button"
            disabled={busy || selectedIds.length === 0}
            onClick={() => void handlePermanentDelete(selectedIds)}
          >
            {deleting ? "삭제 중…" : "선택 영구 삭제"}
          </button>

          <button type="button" disabled={busy} onClick={handleEmptyTrash}>
            휴지통 비우기
          </button>
        </>
      )}
      {deleteError && <p role="alert">{deleteError}</p>}

      {error ? (
        <p role="alert">{error}</p>
      ) : notes === null ? (
        <p role="status">불러오는 중...</p>
      ) : notes.length === 0 ? (
        <p>휴지통이 비어있어요.</p>
      ) : (
        <ul>
          {notes.map((note) => (
            <li key={note.id}>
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
              <Link to={`/mypage/trash/${note.id}`}>{note.title}</Link>
              <button
                type="button"
                aria-expanded={previewId === note.id}
                onClick={() =>
                  setPreviewId((current) =>
                    current === note.id ? null : note.id,
                  )
                }
              >
                {previewId === note.id ? "미리보기 닫기" : "미리보기"}
              </button>
              {note.deletedAt && ` . 삭제일 ${note.deletedAt.slice(0, 10)}`}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRestore(note.id)}
              >
                복원
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handlePermanentDelete([note.id])}
              >
                영구 삭제
              </button>
              {previewId === note.id && (
                <div aria-label="휴지통 자료 미리보기">
                  <ReadOnlyNoteBody content={note.content} noteId={note.id} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
