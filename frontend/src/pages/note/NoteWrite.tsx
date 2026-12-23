import { isAxiosError } from "axios";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { createNote } from "../../api/noteApi";

export default function NoteWrite() {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawParentNoteId = searchParams.get("parentNoteId");

  // 제목과 상위 페이지 번호를 확인한 뒤 새 자료를 등록한다.
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("제목을 입력해 주세요.");
      return;
    }

    const parentNoteId =
      rawParentNoteId === null ? null : Number(rawParentNoteId);
    if (
      parentNoteId !== null &&
      (!Number.isSafeInteger(parentNoteId) || parentNoteId <= 0)
    ) {
      setError("부모 자료 번호가 맞지않습니다.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const newNoteId = await createNote(trimmedTitle, content, parentNoteId);
      navigate(`/mypage/${newNoteId}`, { replace: true });
    } catch (cause) {
      setError(
        isAxiosError(cause) && cause.response?.status === 401
          ? "자료를 저장하려면 로그인해 주세요."
          : "자료를 저장하지 못했습니다.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <main>
      <h1>새 자료 작성</h1>

      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor="note-title">제목</label>
          <input
            id="note-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            required
          />
        </div>

        <div>
          <label htmlFor="note-content">본문</label>
          <textarea
            id="note-content"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            rows={10}
          />
        </div>

        {error && <p role="alert">{error}</p>}

        <button type="submit" disabled={saving}>
          {saving ? "저장 중…" : "저장"}
        </button>
        <Link to="/mypage">취소</Link>
      </form>
    </main>
  );
}
