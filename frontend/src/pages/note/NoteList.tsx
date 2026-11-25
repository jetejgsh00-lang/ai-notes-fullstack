import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { fetchNotes } from "../../api/noteApi";
import type { Note } from "../../types/Note";

export default function NoteList() {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState(""); //초기값
  const [needsLogin, setNeedsLogin] = useState(false);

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

  const rootNotes = notes?.filter((note) => note.parentNoteId === null) ?? []; //부모없는 자료만 골라담음

  return (
    <main>
      <h1>내 자료</h1>

      {needsLogin ? (
        <p>
          내 자료를 보려면 <Link to="/login">로그인 </Link> 해 주세요.{" "}
        </p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : notes === null ? (
        <p role="status">자료를 불러오는중...</p>
      ) : notes.length === 0 ? (
        <p>저장된 자료가없습니다.</p>
      ) : (
        <ul>
          {notes.map((note) => (
            <li key={note.id}>
              <Link to={`/mypage/${note.id}`}>{note.title}</Link>
              {" · "}수정일 {note.updatedAt.slice(0, 10)}
            </li>
          ))}
        </ul>
      )}
      <Link to="/posts">공용 게시판</Link>
      <Link to="/mypage/write">새 자료 작성</Link>
    </main>
  );
}
