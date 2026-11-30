import { isAxiosError } from "axios";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getCurrentMember } from "../../api/memberApi";
import ReadOnlyNoteBody from "../../components/note/ReadOnlyNoteBody";
import type { NoteBlock } from "../../types/NoteBlock";
import { readNoteBlocks } from "../../utils/noteBlocks";
import NoteEditor from "../../components/note/NoteEditor";

import {
  deletePost,
  fetchPostDetail,
  type Post,
  updatePost,
} from "../../api/postApi";

//게시글을 조회
export default function PostDetail() {
  const [draft, setDraft] = useState<{
    title: string;
    content: string;
    blocks: NoteBlock[] | null;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const { postId } = useParams<{ postId: string }>();
  const [result, setResult] = useState<
    { id: string; post: Post } | { id: string; error: string } | null
  >(null);
  const [myId, setMyId] = useState<number | null>(null);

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
    const content = draft.blocks === null
      ? draft.content
      : draft.blocks
          .flatMap((block) => {
            switch (block.type) {
              case "TEXT":
              case "HEADING":
                return [block.text];
              case "TABLE":
                return block.cells.map((row) => row.join(" | "));
              case "IMAGE":
                return [block.alt.trim() || "첨부 사진"];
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
      await updatePost(post.id, title, content, contentBlocks);
      setResult({
        id: String(post.id),
        post: { ...post, title, content, contentBlocks: contentBlocks ?? post.contentBlocks },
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

                  {draft.blocks !== null ? (
                    <NoteEditor
                      blocks={draft.blocks}
                      childNotes={[]}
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
        </article>
      )}
      <Link to="/posts">게시글 목록</Link>
    </main>
  );
}
