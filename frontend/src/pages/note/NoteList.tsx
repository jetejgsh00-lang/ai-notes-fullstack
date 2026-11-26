import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { createNote, fetchNotes, trashNote } from "../../api/noteApi";
import type { Note } from "../../types/Note";

export default function NoteList() {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState(""); //초기값
  const [needsLogin, setNeedsLogin] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [trashing, setTrashing] = useState(false);
  const [trashError, setTrashError] = useState("");

  useEffect(() => {
    let active = true;

    fetchNotes()
      .then((data) => {
        if (active) setNotes(data);
      })
      .catch((cause: unknown) => {
        if (!active) return;

        if (isAxiosError(cause) && cause.response?.status === 401) {
          setNeedsLogin(true);
        } else {
          setError("자료를 불러오지 못했습니다.");
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const rootNotes = notes?.filter((note) => note.parentNoteId === null) ?? []; //부모없는 상위자료만 골라담음

  async function handleCreateNote() {
    if (creating) return;

    setCreating(true);
    setCreateError("");

    try {
      const noteId = await createNote("제목 없음", "");
      navigate(`/mypage/${noteId}`);
    } catch (cause) {
      if (isAxiosError(cause) && cause.response?.status === 401) {
        setNeedsLogin(true);
        setCreateError("자료를 만들려면 로그인해 주세요.");
      } else {
        setCreateError("새 자료를 만들지 못했습니다.");
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleTrashSelected() {
    if (trashing || selectedIds.length === 0) return;
    if (!window.confirm(`선택한 자료 ${selectedIds.length}개를 휴지통으로 보낼까요?`)) return;

    setTrashing(true);
    setTrashError("");

    try {
      const results = await Promise.allSettled(
        selectedIds.map((id) => trashNote(String(id))),
      );
      const moved = new Set(
        selectedIds.filter((_, index) => results[index].status === "fulfilled"),
      );

      setNotes((previous) => previous?.filter((note) => !moved.has(note.id)) ?? null);
      setSelectedIds((previous) => previous.filter((id) => !moved.has(id)));
      const failedCount = selectedIds.length - moved.size;
      if (failedCount > 0) {
        setTrashError(`자료 ${failedCount}개를 휴지통으로 보내지 못했습니다.`);
      }
    } finally {
      setTrashing(false);
    }
  }

  return (
    <main>
      <h1>내 자료</h1>
      {trashError && <p role="alert">{trashError}</p>}
      {rootNotes.length > 0 && !needsLogin && (
        <button
          type="button"
          onClick={handleTrashSelected}
          disabled={selectedIds.length === 0 || trashing || creating}
        >
          {trashing ? "휴지통으로 보내는 중…" : "선택 삭제"}
        </button>
      )}

      {needsLogin ? (
        <p>
          내 자료를 보려면 <Link to="/login">로그인 </Link> 해 주세요.{" "}
        </p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : notes === null ? (
        <p role="status">자료를 불러오는중...</p>
      ) : rootNotes.length === 0 ? (
        <p>저장된 자료가없습니다.</p>
      ) : (
        <ul>
          {rootNotes.map((note) => {
            return (
              //부모페이지
              <li key={note.id}>
                <input
                  type="checkbox"
                  aria-label={`${note.title} 선택`}
                  checked={selectedIds.includes(note.id)}
                  disabled={trashing}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setSelectedIds((previous) =>
                      checked ? [...previous, note.id] : previous.filter((id) => id !== note.id),
                    );
                  }}
                />
                <Link to={`/mypage/${note.id}`}>{note.title}</Link>
                {" • "}수정일 {note.updatedAt.slice(0, 10)}
              </li>
            );
          })}
        </ul>
      )}
      <Link to="/posts">공용 게시판</Link>
      <button type="button" onClick={handleCreateNote} disabled={creating || trashing}>
        {creating ? "자료 만드는 중…" : "새 자료 작성"}
      </button>
      {createError && <p role="alert">{createError}</p>}
    </main>
  );
}
