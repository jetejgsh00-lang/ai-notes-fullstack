import { useEffect, useState } from "react";
import { fetchTrashedNotes, permanentlyDeleteNote } from "../../api/noteApi";
import type { Note } from "../../types/Note";

export default function NoteTrash() {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [deleting, setDeleting] = useState(false);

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
    if (deleting || ids.length === 0) return;
    if (!window.confirm(`자료 ${ids.length}개를 영구 삭제할까요? 삭제한 자료는 복원할 수 없습니다.`)) return;

    setDeleting(true);
    setDeleteError("");
    try {
      const results = await Promise.allSettled(ids.map(permanentlyDeleteNote));
      const deletedIds = new Set(
        ids.filter((_, index) => results[index].status === "fulfilled"),
      );

      setNotes((previous) =>
        previous?.filter((note) => !deletedIds.has(note.id)) ?? null,
      );
      setSelectedIds((previous) => previous.filter((id) => !deletedIds.has(id)));

      const failedCount = ids.length - deletedIds.size;
      if (failedCount > 0) {
        setDeleteError(`자료 ${failedCount}개를 영구 삭제하지 못했습니다.`);
      }
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main>
      <h1>휴지통</h1>
      {!!notes?.length && (
        <button
          type="button"
          disabled={deleting || selectedIds.length === 0}
          onClick={() => void handlePermanentDelete(selectedIds)}
        >
          {deleting ? "삭제 중…" : "선택 영구 삭제"}
        </button>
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
                disabled={deleting}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setSelectedIds((previous) =>
                    checked ? [...previous, note.id] : previous.filter((id) => id !== note.id),
                  );
                }}
              />
              {note.title}
              {note.deletedAt && ` . 삭제일 ${note.deletedAt.slice(0, 10)}`}

              <button
                type="button"
                disabled={deleting}
                onClick={() => void handlePermanentDelete([note.id])}
              >
                영구 삭제
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
