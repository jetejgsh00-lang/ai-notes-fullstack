import "../../board.css";
import PostHashtags from "./PostHashtags";
import LoadingState from "../../components/LoadingState";
import { findBoardRoom } from "../../utils/boardRooms";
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
  deletePostComment,
  fetchPostComments,
  fetchPostDetail,
  type Post,
  type PostComment,
  updatePost,
  updatePostComment,
} from "../../api/postApi";

//게시글을 조회
// 게시글과 댓글을 표시하고 편집 작업을 처리한다.
export default function PostDetail() {
  const { postId } = useParams<{ postId: string }>();
  if (!postId) return <main><p role="alert">게시글을 찾을 수 없습니다.</p></main>;

  // 다른 게시글로 이동하면 작성 중인 댓글과 열린 답글 목록을 초기화한다.
  return <PostDetailContent key={postId} postId={postId} />;
}

function PostDetailContent({ postId }: { postId: string }) {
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
  const [replyTo, setReplyTo] = useState<number | null>(null);
  const [openThreads, setOpenThreads] = useState<Set<number>>(() => new Set());
  const [replyContent, setReplyContent] = useState("");
  const [replyError, setReplyError] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [commentSubmitError, setCommentSubmitError] = useState("");

  const [current, setResult] = useState<
    { post: Post } | { error: string } | null
  >(null);
  const [myId, setMyId] = useState<number | null>(null);

  //게시글조회
  useEffect(() => {
    const controller = new AbortController();

    fetchPostDetail(postId, controller.signal)
      .then((post) => {
        if (!controller.signal.aborted) setResult({ post });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;

        const notFound = isAxiosError(cause) && cause.response?.status === 404;
        setResult({
          error: notFound
            ? "게시글을 찾을 수 없습니다."
            : "게시글을 불러오지 못했습니다.",
        });
      });
    return () => controller.abort();
  }, [postId]);
  //댓글 조회
  useEffect(() => {
    //controller.signal.aborted 참거짓으로 취소가 켜진지 알려줌
    const controller = new AbortController();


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
    parentCommentId?: number,
  ) {
    event.preventDefault();
    if (postingComment || myId === null) return;

    const setSubmitError = parentCommentId === undefined ? setCommentSubmitError : setReplyError;
    const content = (parentCommentId === undefined ? commentContent : replyContent).trim();
    if (!content) {
      setSubmitError("내용을 입력해 주세요.");
      return;
    }
    setPostingComment(true);
    setSubmitError("");

    try {
      await createPostComment(postId, content, parentCommentId);
      if (parentCommentId === undefined) {
        setCommentContent("");
      } else {
        setReplyContent("");
        setReplyTo(null);
        // 방금 단 답글은 부모 댓글 아래에서 바로 보이게 한다.
        setOpenThreads((previous) => new Set(previous).add(parentCommentId));
      }

      try {
        setComments(await fetchPostComments(String(postId)));
        setCommentsError("");
      } catch {
        setCommentsError(
          "댓글은 등록되었지만, 목록을 다시 불러오지 못했습니다.",
        );
      }
    } catch {
      setSubmitError(parentCommentId === undefined ? "댓글을 등록하지 못했습니다." : "답글을 등록하지 못했습니다.");
    } finally {
      setPostingComment(false);
    }
  }

  function applyCommentEdit(id: number, content: string) {
    setComments((current) => current?.map((comment) =>
      comment.id === id ? { ...comment, content } : comment,
    ) ?? null);
  }

  function removeComment(id: number) {
    // DB에서 함께 삭제한 하위 답글도 화면에서 제거한다.
    setComments((current) => {
      if (!current) return null;
      const removed = new Set([id]);
      const pending = [id];
      const threads = groupComments(current);
      for (const parentId of pending) {
        for (const reply of threads.get(parentId) ?? []) {
          if (removed.has(reply.id)) continue;
          removed.add(reply.id);
          pending.push(reply.id);
        }
      }
      return current.filter((comment) => !removed.has(comment.id));
    });
    if (replyTo === id) {
      setReplyTo(null);
      setReplyContent("");
      setReplyError("");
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

  const threads = groupComments(comments ?? []);

  // 부모 댓글 아래에 답글을 연결해 대화 순서를 보여 준다.
  function renderComment(comment: PostComment, depth: number) {
    const replies = threads.get(comment.id) ?? [];
    const expanded = openThreads.has(comment.id);
    return (
      <li className={depth === 0 ? "post-comment-thread" : undefined} key={comment.id}>
        {depth > 0 && <span className="post-reply-arrow" aria-hidden="true">↳</span>}
        <CommentText comment={comment} isReply={depth > 0} canManage={myId === comment.userId}
          onUpdated={applyCommentEdit} onDeleted={removeComment} />
        {myId !== null && depth < MAX_REPLY_DEPTH && (
          <button type="button" className="post-reply-toggle" disabled={postingComment}
            aria-expanded={replyTo === comment.id}
            onClick={() => {
              setReplyTo(replyTo === comment.id ? null : comment.id);
              setReplyContent("");
              setReplyError("");
            }}>
            답글 달기
          </button>
        )}
        {replyTo === comment.id && myId !== null && (
          <form className="post-reply-form" onSubmit={(event) => void handleCreateComment(event, comment.postId, comment.id)}>
            <label htmlFor="reply-content">답글 내용</label>
            <textarea className="note-reading-surface" id="reply-content" value={replyContent}
              autoFocus
              onChange={(event) => setReplyContent(event.target.value)}
              maxLength={1000} disabled={postingComment} required />
            {replyError && <p role="alert">{replyError}</p>}
            <button type="submit" disabled={postingComment}>답글 등록</button>
          </form>
        )}
        {replies.length > 0 && (
          <>
            <button type="button" className="post-reply-toggle post-thread-toggle"
              aria-expanded={expanded} aria-controls={`post-replies-${comment.id}`}
              onClick={() => setOpenThreads((previous) => {
                const next = new Set(previous);
                if (next.has(comment.id)) next.delete(comment.id);
                else next.add(comment.id);
                return next;
              })}>
              {expanded ? "답글 숨기기" : `답글 ${replies.length}개 보기`}
            </button>
            <ul id={`post-replies-${comment.id}`} className="post-replies" aria-label="답글" hidden={!expanded}>
              {replies.map((reply) => renderComment(reply, depth + 1))}
            </ul>
          </>
        )}
      </li>
    );
  }

  return (
    <main>
      {!current ? (
        <LoadingState label="게시글을 불러오는 중…" />
      ) : "error" in current ? (
        <p role="alert">{current.error}</p>
      ) : (
        <article className="post-detail">
          <header className="post-detail-header">
            <h1>{current.post.title}</h1>
            {myId === current.post.userId && (
              <div className="post-detail-actions" role="group" aria-label="게시글 관리">
                <button
                  type="button"
                  className="post-action-button"
                  disabled={deleting || draft !== null}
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
                <button
                  type="button"
                  className="post-action-button post-delete"
                  disabled={deleting || draft !== null}
                  onClick={() => void handleDelete(current.post.id)}
                >
                  {deleting ? "삭제 중..." : "삭제"}
                </button>
              </div>
            )}
          </header>
          <p className="post-meta">
            {current.post.authorNickname && <span className="post-author">{current.post.authorNickname}</span>}
            {myId === current.post.userId && <small>내 글</small>}
            <PostHashtags category={current.post.category} />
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
            <p className="note-reading-surface" style={{ whiteSpace: "pre-wrap" }}> {current.post.content}</p>
          )}

          {myId === current.post.userId && draft && (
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
                    className="note-reading-surface"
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
          )}
          {deleteError && <p role="alert">{deleteError}</p>}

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
                  className="note-reading-surface"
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
              <LoadingState label="댓글을 불러오는 중…" lines={2} />
            ) : comments.length === 0 ? (
              <p className="empty-state">아직 댓글이 없어요.</p>
            ) : (
              <ul className="post-comment-list">
                {threads.get(null)?.map((comment) => renderComment(comment, 0))}
              </ul>
            )}
          </section>
        </article>
      )}
      <Link to={current && "post" in current && findBoardRoom(current.post.roomId)
        ? `/posts?room=${current.post.roomId}` : "/posts"}>게시글 목록</Link>
    </main>
  );
}

// MySQL 외래 키의 연쇄 삭제 제한에 맞춘 답글 깊이.
const MAX_REPLY_DEPTH = 14;

// 부모 댓글 ID별로 묶는다. 부모가 없으면 원댓글이다.
function groupComments(comments: PostComment[]) {
  const threads = new Map<number | null, PostComment[]>();
  for (const comment of comments) {
    const parentId = comment.parentCommentId ?? null;
    const replies = threads.get(parentId);
    if (replies) replies.push(comment);
    else threads.set(parentId, [comment]);
  }
  return threads;
}

function CommentText({ comment, isReply = false, canManage, onUpdated, onDeleted }: {
  comment: PostComment;
  isReply?: boolean;
  canManage: boolean;
  onUpdated: (id: number, content: string) => void;
  onDeleted: (id: number) => void;
}) {
  const [editContent, setEditContent] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || working || editContent === null) return;
    const content = editContent.trim();
    if (!content) {
      setError("내용을 입력해 주세요.");
      return;
    }

    setWorking(true);
    setError("");
    try {
      await updatePostComment(comment, content);
      onUpdated(comment.id, content);
      setEditContent(null);
    } catch {
      setError("댓글을 수정하지 못했어요.");
    } finally {
      setWorking(false);
    }
  }

  async function remove() {
    if (!canManage || working) return;
    const message = isReply ? "대댓글을 삭제할까요? 여기에 달린 답글도 함께 삭제돼요." : "댓글을 삭제할까요? 달린 대댓글도 함께 삭제돼요.";
    if (!window.confirm(message)) return;

    setWorking(true);
    setError("");
    try {
      await deletePostComment(comment);
      onDeleted(comment.id);
    } catch {
      setError("댓글을 삭제하지 못했어요.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <>
      <div className="post-comment-header">
        <div>
          {isReply && <span className="post-reply-label">대댓글</span>}
          <strong>{comment.authorNickname}</strong>
        </div>
        {canManage && editContent === null && (
          <div className="post-comment-actions">
            <button type="button" className="post-reply-toggle" disabled={working} onClick={() => {
              setError("");
              setEditContent(comment.content);
            }}>수정</button>
            <button type="button" className="post-reply-toggle post-delete" disabled={working}
              onClick={() => void remove()}>삭제</button>
          </div>
        )}
      </div>
      {canManage && editContent !== null ? (
        <form className="post-reply-form" onSubmit={(event) => void save(event)}>
          <label>
            {isReply ? "대댓글 수정" : "댓글 수정"}
            <textarea className="note-reading-surface" value={editContent} onChange={(event) => setEditContent(event.target.value)}
              disabled={working} maxLength={1000} required />
          </label>
          <div>
            <button type="submit" className="post-reply-toggle" disabled={working}>저장</button>
            <button type="button" className="post-reply-toggle" disabled={working} onClick={() => {
              setEditContent(null);
              setError("");
            }}>취소</button>
          </div>
        </form>
      ) : (
        <>
          <p className="post-comment-text note-reading-surface">{comment.content}</p>
          <time dateTime={comment.createdAt}>{comment.createdAt.slice(0, 10)}</time>

        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
