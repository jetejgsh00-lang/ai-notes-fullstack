import "../../board.css";
import { boardRooms, findBoardRoom, type BoardRoomId } from "../../utils/boardRooms";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate, useOutletContext } from "react-router-dom";
import { createPost } from "../../api/postApi";
import ReadOnlyNoteBody from "../../components/note/ReadOnlyNoteBody";
import type { NoteBlock } from "../../types/NoteBlock";

// 새 게시글을 작성하고 공유할 노트 블록을 미리 보여준다.
export default function PostWrite() {
  const { signedIn } = useOutletContext<{ signedIn: boolean | null }>();
  const { search } = useLocation();
  const room = findBoardRoom(new URLSearchParams(search).get("room"));

  // 작성 주소로 직접 접근해도 로그인 상태를 확인한다.
  if (signedIn === null) return <p role="status">로그인 상태 확인 중…</p>;
  if (!signedIn) {
    return <Navigate to={room ? `/posts?room=${room.id}` : "/posts"} replace state={{ postLoginRequired: true }} />;
  }
  return <PostWriteForm />;
}

function PostWriteForm() {
  const navigate = useNavigate();
  const { state, search } = useLocation();
  // 방에서 글쓰기를 열면 그 방을 기본 선택으로 사용한다.
  const startRoom = findBoardRoom(new URLSearchParams(search).get("room"));
  const [roomId, setRoomId] = useState<BoardRoomId>(startRoom?.id ?? "free");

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

  // 작성한 글과 함께 공유할 노트 블록을 게시판에 등록한다.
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
        roomId,
      );
      navigate(`/posts?room=${roomId}`, { replace: true });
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
        <div className="board-room-field">
          <label htmlFor="post-room">게시판 방</label>
          <select id="post-room" value={roomId} disabled={submitting} onChange={(event) => {
            const room = findBoardRoom(event.currentTarget.value);
            if (room) setRoomId(room.id);
          }}>
            {boardRooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="post-category">카테고리 (선택)</label>
          <input id="post-category" placeholder="예: #공부 #프로젝트" value={category} maxLength={50} disabled={submitting}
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
            className="note-reading-surface"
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
        <Link to={startRoom ? `/posts?room=${startRoom.id}` : "/posts"}>취소</Link>
      </div>
    </main>
  );
}
