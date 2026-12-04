import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { createPost } from "../../api/postApi";
import ReadOnlyNoteBody from "../../components/note/ReadOnlyNoteBody";
import type { NoteBlock } from "../../types/NoteBlock";

export default function PostWrite() {
  const navigate = useNavigate();
  const { state } = useLocation();

  const sharedBlocks: NoteBlock[] | null = Array.isArray(state?.sharedBlocks)
    ? state.sharedBlocks
    : null;
  const [title, setTitle] = useState(
    typeof state?.title === "string" ? state.title : "",
  );
  const [content, setContent] = useState(
    typeof state?.content === "string" ? state.content : "",
  );

  const [submitting, setSubmitting] = useState(false);
  const [category, setCategory] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    if (!title.trim() || !content.trim()) {
      setError("제목과 본문을 입력해주세요");
      return;
    }

    setSubmitting(true);
    setError("");

    try {
      const publishableBlocks = sharedBlocks?.filter(
        (block) =>
          block.type === "TEXT" ||
          block.type === "HEADING" ||
          block.type === "TABLE" ||
          block.type === "IMAGE" ||
          block.type === "CODE" ||
          block.type === "DIVIDER",
      );
      await createPost(
        title.trim(),
        content,
        publishableBlocks?.length
          ? JSON.stringify(publishableBlocks)
          : undefined,
        category.trim(),
      );
      navigate("/posts", { replace: true });
    } catch {
      setError("게시글을 등록 하지못했습니다.");
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <main>
      <h1>게시글 작성</h1>

      {sharedBlocks && (
        <section aria-labelledby="shared-note-preview">
          <h2 id="shared-note-preview">원본 자료 미리보기</h2>
          <ReadOnlyNoteBody content={JSON.stringify(sharedBlocks)} noteId={0} />
          <p>현재 등록되는 게시글에는 아래 본문 텍스트가 들어갑니다.</p>
        </section>
      )}

      <form id="post-write-form" onSubmit={handleSubmit}>
        <div>
          <label htmlFor="post-category">카테고리 (선택)</label>
          <input id="post-category" value={category} maxLength={50} disabled={submitting}
            onChange={(event) => setCategory(event.currentTarget.value)} />
        </div>
        <div>
          <label htmlFor="post-title">제목</label>
          <input
            id="post-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={200}
            required
          />
        </div>

        <div>
          <label htmlFor="post-content">본문</label>
          <textarea
            id="post-content"
            value={content}
            onChange={(event) => setContent(event.target.value)}
            rows={10}
            required
          />
        </div>

        {error && <p role="alert">{error}</p>}
      </form>
      <div className="post-write-actions">
        <button type="submit" form="post-write-form" disabled={submitting}>
          {submitting ? "등록 중..." : "등록"}
        </button>
        <Link to="/posts">취소</Link>
      </div>
    </main>
  );
}
