import { isAxiosError } from "axios";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getCurrentMember } from "../../api/memberApi";
import ReadOnlyNoteBody from "../../components/note/ReadOnlyNoteBody";
import type { NoteBlock } from "../../types/NoteBlock";
import { readNoteBlocks } from "../../utils/noteBlocks";
import NoteEditor from "../../components/note/NoteEditor";

import {
  createPostComment,
  deletePost,
  fetchPostComments,
  fetchPostDetail,
  type Post,
  type PostComment,
  updatePost,
} from "../../api/postApi";

//게시글을 조회
export default function PostDetail() {
  const [draft, setDraft] = useState<{
    title: string;
    category: string;
    content: string;
    blocks: NoteBlock[] | null;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [comments, setComments] = useState<PostComment[] | null>(null);
  const [commentsError, setCommentsError] = useState("");
  //댓글입력상태
  const [commentContent, setCommentContent] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [commentSubmitError, setCommentSubmitError] = useState("");

  const { postId } = useParams<{ postId: string }>();
  const [result, setResult] = useState<
    { id: string; post: Post } | { id: string; error: string } | null
  >(null);
  const [myId, setMyId] = useState<number | null>(null);

  //게시글조회
  useEffect(() => {
    if (!postId) return;
    const controller = new AbortController();

    fetchPostDetail(postId, controller.signal)
      .then((post) => {
        if (!controller.signal.aborted) setResult({ id: postId, post });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;

        const notFound = isAxiosError(cause) && cause.response?.status === 404;
        setResult({
          id: postId,
          error: notFound
            ? "게시글을 찾을 수 없습니다."
            : "게시글을 불러오지 못했습니다.",
        });
      });
    return () => controller.abort();
  }, [postId]);
  //댓글 조회
  useEffect(() => {
    if (!postId) return;
    //controller.signal.aborted 참거짓으로 취소가 켜진지 알려줌
    const controller = new AbortController();
    setComments(null);
    setCommentsError("");

    fetchPostComments(postId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setComments(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCommentsError("댓글을 불러오지 못했습니다.");
        }
      });
    return () => controller.abort();
  }, [postId]);

  //게시글삭제
  const current = result?.id === postId ? result : null;

  useEffect(() => {
    const controller = new AbortController();

    getCurrentMember(controller.signal)
      .then((member) => {
        if (!controller.signal.aborted) setMyId(member.id);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMyId(null);
      });
    return () => controller.abort();
  }, []);
  //댓글등록함수
  async function handleCreateComment(
    event: FormEvent<HTMLFormElement>,
    postId: number,
  ) {
    event.preventDefault();
    if (postingComment || myId === null) return;

    const content = commentContent.trim();
    if (!content) {
      setCommentSubmitError("댓글 내용을 입력해주세요.");
      return;
    }
    setPostingComment(true);
    setCommentSubmitError("");

    try {
      await createPostComment(postId, content);
      setCommentContent("");

      try {
        setComments(await fetchPostComments(String(postId)));
        setCommentsError("");
      } catch {
        setCommentsError(
          "댓글은 등록되었지만, 목록을 다시 불러오지 못했습니다.",
        );
      }
    } catch {
      setCommentSubmitError("댓글을 등록 하지못했습니다.");
    } finally {
      setPostingComment(false);
    }
  }

  //삭제
  async function handleDelete(id: number) {
    if (deleting || !window.confirm("이 게시글을 삭제할까요?")) return;

    setDeleting(true);
    setDeleteError("");

    try {
      await deletePost(id);
      navigate("/posts", { replace: true });
    } catch {
      setDeleteError("게시글을 삭제하지 못했습니다.");
    } finally {
      setDeleting(false);
    }
  }
  //수정함수
  async function handleUpdate(event: FormEvent<HTMLFormElement>, post: Post) {
    event.preventDefault();
    if (!draft || saving || deleting || myId !== post.userId) return;

    const title = draft.title.trim();
    const content =
      draft.blocks === null
        ? draft.content
        : draft.blocks
            .flatMap((block) => {
              switch (block.type) {
                case "TEXT":
                case "HEADING":
                case "CODE":
                  return [block.text];
                case "TABLE":
                  return block.cells.map((row) => row.join(" | "));
                case "IMAGE":
                  return [block.alt.trim() || "첨부 사진"];
                case "DIVIDER":
                  return ["---"];
                default:
                  return [];
              }
            })
            .filter((text) => text.trim())
            .join("\n\n");

    if (!title || !content.trim()) {
      setEditError("제목과 본문을 입력해주세요.");
      return;
    }
    setSaving(true);
    setEditError("");

    try {
      const contentBlocks =
        draft.blocks === null ? undefined : JSON.stringify(draft.blocks);
      const category = draft.category.trim();
      await updatePost(post.id, title, content, contentBlocks, category);
      setResult({
        id: String(post.id),
        post: {
          ...post,
          title,
          category: category || null,
          content,
          contentBlocks: contentBlocks ?? post.contentBlocks,
        },
      });
      setDraft(null);
    } catch {
      setEditError("게시글을 수정하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }
  //블록 편집(ID가 같은 블록만 교체)
  function handleBlockChange(nextBlock: NoteBlock) {
    setDraft((previous) => {
      if (!previous?.blocks) return previous;

      return {
        ...previous,
        blocks: previous.blocks.map((block) =>
          block.id === nextBlock.id ? nextBlock : block,
        ),
      };
    });
  }
  //블록 추가
  function handleInsertBlocks(id: string, replacement: NoteBlock[]) {
    setDraft((previous) => {
      if (!previous?.blocks) return previous;

      return {
        ...previous,
        blocks: previous.blocks.flatMap((block) =>
          block.id === id ? replacement : [block],
        ),
      };
    });
  }
  //블록 추가 삭제
  function handleDeleteBlocks(ids: string[]) {
    const selectedIds = new Set(ids);
    const emptyBlock: NoteBlock = {
      id: crypto.randomUUID(),
      type: "TEXT",
      text: "",
    };
    setDraft((previous) => {
      if (!previous?.blocks) return previous;

      const remaining = previous.blocks.filter(
        (block) => !selectedIds.has(block.id),
      );

      return {
        ...previous,
        blocks: remaining.length > 0 ? remaining : [emptyBlock],
      };
    });
  }
  //블록을 위아래로 옮김
  function handleMoveBlock(
    draggedId: string,
    targetId: string,
    position: "before" | "after",
  ) {
    if (draggedId === targetId) return;

    setDraft((previous) => {
      if (!previous?.blocks) return previous;

      const draggedBlock = previous.blocks.find(
        (block) => block.id === draggedId,
      );
      if (!draggedBlock) return previous;

      const blocks = previous.blocks.filter((block) => block.id !== draggedId);
      const targetIndex = blocks.findIndex((block) => block.id === targetId);
      if (targetIndex === -1) return previous;
      blocks.splice(
        position === "before" ? targetIndex : targetIndex + 1,
        0,
        draggedBlock,
      );

      return { ...previous, blocks };
    }); //블록 옮길때 옮길꺼 빼고 나머지는 배열로 유지filter
  }

  return (
    <main>
      {!current ? (
        <p role="status">게시글을 불러오는 중입니다.</p>
      ) : "error" in current ? (
        <p role="alert">{current.error}</p>
      ) : (
        <article className="post-detail">
          <h1>{current.post.title}</h1>
          <p className="post-meta">
            {current.post.authorNickname && <span>{current.post.authorNickname}</span>}
            {current.post.createdAt && (
              <time dateTime={current.post.createdAt}>
                {current.post.createdAt.slice(0, 10)}
              </time>
            )}
          </p>
          {current.post.contentBlocks ? (
            <div className="post-blocks">
              <ReadOnlyNoteBody
                content={current.post.contentBlocks}
                noteId={current.post.id}
              />
            </div>
          ) : (
            <p style={{ whiteSpace: "pre-wrap" }}> {current.post.content}</p>
          )}

          {myId !== null && myId === current.post.userId && (
            <>
              <small>내 글</small>
              {draft ? (
                <form
                  className="post-edit-form"
                  onSubmit={(event) => void handleUpdate(event, current.post)}
                >
                  <label htmlFor="edit-title">제목</label>
                  <input
                    id="edit-title"
                    value={draft.title}
                    onChange={(event) =>
                      setDraft({ ...draft, title: event.target.value })
                    }
                    maxLength={200}
                    disabled={saving}
                    required
                  />

                  <label htmlFor="edit-post-category">카테고리 (선택)</label>
                  <input id="edit-post-category" value={draft.category} maxLength={50} disabled={saving}
                    onChange={(event) => setDraft({ ...draft, category: event.currentTarget.value })} />

                  {draft.blocks !== null ? (
                    <NoteEditor
                      blocks={draft.blocks}
                      onBlockChange={handleBlockChange}
                      onInsertBlocks={handleInsertBlocks}
                      onDeleteBlocks={handleDeleteBlocks}
                      onMoveBlock={handleMoveBlock}
                    />
                  ) : (
                    <>
                      <label htmlFor="edit-content">본문</label>
                      <textarea
                        id="edit-content"
                        value={draft.content}
                        onChange={(event) =>
                          setDraft({ ...draft, content: event.target.value })
                        }
                        disabled={saving}
                        required
                      />
                    </>
                  )}

                  {editError && <p role="alert">{editError}</p>}
                  <button type="submit" disabled={saving}>
                    {saving ? "저장 중..." : "저장"}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setDraft(null)}
                  >
                    취소
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => {
                    setEditError("");
                    setDraft({
                      title: current.post.title,
                      category: current.post.category ?? "",
                      content: current.post.content,
                      blocks: current.post.contentBlocks
                        ? readNoteBlocks(
                            current.post.contentBlocks,
                            String(current.post.id),
                          )
                        : null,
                    });
                  }}
                >
                  수정
                </button>
              )}

              <button
                type="button"
                disabled={deleting || draft !== null}
                onClick={() => void handleDelete(current.post.id)}
              >
                {deleting ? "삭제 중..." : "삭제"}
              </button>
              {deleteError && <p role="alert">{deleteError}</p>}
            </>
          )}

          <section className="post-comments" aria-labelledby="comments-heading">
            <h2 id="comments-heading">댓글</h2>
            {myId !== null ? (
              <form
                onSubmit={(event) =>
                  void handleCreateComment(event, current.post.id)
                }
              >
                <label htmlFor="comment-content">댓글 내용</label>
                <textarea
                  id="comment-content"
                  value={commentContent}
                  onChange={(event) => setCommentContent(event.target.value)}
                  maxLength={1000}
                  disabled={postingComment}
                  required
                />
                {commentSubmitError && <p role="alert">{commentSubmitError}</p>}
                <button type="submit" disabled={postingComment}>
                  {postingComment ? "등록 중..." : "댓글 등록"}
                </button>
              </form>
            ) : (
              <p>
                댓글을 쓰려면 <Link to="/login">로그인</Link>해 주세요.
              </p>
            )}

            {commentsError ? (
              <p role="alert">{commentsError}</p>
            ) : comments === null ? (
              <p role="status">댓글을 불러오는중입니다.</p>
            ) : comments.length === 0 ? (
              <p>댓글이 없습니다.</p>
            ) : (
              <ul>
                {comments.map((comment) => (
                  <li key={comment.id}>
                    <strong>{comment.authorNickname}</strong>
                    <p style={{ whiteSpace: "pre-wrap" }}>{comment.content}</p>
                    <time dateTime={comment.createdAt}>
                      {comment.createdAt.slice(0, 10)}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </article>
      )}
      <Link to="/posts">게시글 목록</Link>
    </main>
  );
}
