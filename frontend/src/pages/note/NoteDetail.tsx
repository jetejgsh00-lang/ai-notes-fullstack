import { isAxiosError } from "axios";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import { fetchNote, updateNote } from "../../api/noteApi";
import type { Note } from "../../types/Note";
import type { NoteBlock } from "../../types/NoteBlock";
import NoteBlockEditor from "../../components/note/NoteEditor";

type DetailResult =
  | { noteId: string; note: Note }
  | { noteId: string; status?: number };

export default function NoteDetail() {
  const { noteId } = useParams();
  const [result, setResult] = useState<DetailResult | null>(null);

  useEffect(() => {
    if (!noteId) return;
    const controller = new AbortController();

    fetchNote(noteId, controller.signal)
      .then((note) => {
        if (!controller.signal.aborted) setResult({ noteId, note });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setResult({
          noteId,
          status: isAxiosError(cause) ? cause.response?.status : undefined,
        });
      });

    return () => controller.abort();
  }, [noteId]);

  const current = result && result.noteId === noteId ? result : null;

  return (
    <main>
      {!current ? (
        <p role="status">자료를 불러오는 중입니다.</p>
      ) : "note" in current ? (
        <NoteEditor
          key={current.noteId}
          noteId={current.noteId}
          note={current.note}
        />
      ) : current.status === 401 ? (
        <p>
          자료를 보려면 <Link to="/login">로그인</Link>해 주세요.
        </p>
      ) : (
        <p role="alert">
          {current.status === 404
            ? "자료를 찾을 수 없습니다."
            : "자료를 불러오지 못했습니다."}
        </p>
      )}

      {(!current || !("note" in current)) && (
        <Link to="/mypage">내 자료 목록</Link>
      )}
    </main>
  );
}
function isNoteBlock(value: unknown): value is NoteBlock {
  if (typeof value !== "object" || value == null) return false;
  if (!("id" in value) || typeof value.id !== "string") return false;
  if (!("type" in value)) return false;

  switch (value.type) {
    case "TEXT":
      return "text" in value && typeof value.text === "string";

    case "HEADING":
      return (
        "text" in value &&
        typeof value.text === "string" &&
        "level" in value &&
        (value.level === 1 || value.level === 2 || value.level === 3)
      );

    case "TABLE":
      return (
        "cells" in value &&
        Array.isArray(value.cells) &&
        value.cells.every(
          (row) =>
            Array.isArray(row) && row.every((cell) => typeof cell === "string"),
        )
      );

    default:
      return false;
  }
}

function readNoteBlocks(content: string, noteId: string): NoteBlock[] {
  try {
    const parsed: unknown = JSON.parse(content);

    if (Array.isArray(parsed) && parsed.every(isNoteBlock)) {
      if (parsed.length > 0) return parsed;
      return [{ id: `${noteId}-body`, type: "TEXT", text: "" }];
    }
  } catch {
    //일반 텍스트로 저장한 노트는 JSON으로 못읽어서 밑에서 처리
  }
  return [{ id: `${noteId}-body`, type: "TEXT", text: content }];
}

//----------------------------------------------------------------------------

function NoteEditor({ noteId, note }: { noteId: string; note: Note }) {
  const navigate = useNavigate();
  const [title, setTitle] = useState(note.title);
  const [initialBlocks] = useState<NoteBlock[]>(() =>
    readNoteBlocks(note.content, noteId),
  );
  const [blocks, setBlocks] = useState(initialBlocks);
  const content =
    blocks === initialBlocks ? note.content : JSON.stringify(blocks);

  const [saved, setSaved] = useState({
    title: note.title,
    content: note.content,
  });
  const [failed, setFailed] = useState<{
    title: string;
    content: string;
    message: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [composing, setComposing] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  const dirty = title !== saved.title || content !== saved.content;
  const invalidTitle = !title.trim();
  const failedDraft = failed?.title === title && failed.content === content;

  //블록 추가함수
  function handleBlockChange(nextBlock: NoteBlock) {
    setBlocks((previous) =>
      previous.map((block) => (block.id === nextBlock.id ? nextBlock : block)),
    );
  }
  //블록추가
  function handleInsertBlocks(id: string, replacement: NoteBlock[]) {
    setBlocks((previous) =>
      previous.flatMap((block) => (block.id === id ? replacement : [block])),
    );
  }
  //서브페이지 추가 블록
  function handleCreateSubpage() {
    navigate(`/mypage/write?parentNoteId=${encodeURIComponent(noteId)}`);
  }

  //블록 삭제
  function handleDeleteBlocks(ids: string[]) {
    const selectedIds = new Set(ids);
    const emptyBlock: NoteBlock = {
      id: crypto.randomUUID(),
      type: "TEXT",
      text: "",
    };

    setBlocks((previous) => {
      const remaining = previous.filter((block) => !selectedIds.has(block.id));
      return remaining.length > 0 ? remaining : [emptyBlock];
    });
  }

  const save = useCallback(async () => {
    if (!dirty || invalidTitle || inFlight.current) return;

    inFlight.current = true;
    setSaving(true);
    setFailed(null);
    try {
      await updateNote(noteId, title, content);
      setSaved({ title, content });
    } catch (cause) {
      const status = isAxiosError(cause) ? cause.response?.status : undefined;
      setFailed({
        title,
        content,
        message:
          status === 401
            ? "로그인이 만료되어 저장하지 못했습니다."
            : "저장하지 못했습니다. 제목에서 Enter를 눌러 다시 시도해 주세요.",
      });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }, [noteId, title, content, dirty, invalidTitle]);

  useEffect(() => {
    if (!dirty || invalidTitle || saving || composing || failedDraft) return;
    const timeout = window.setTimeout(() => void save(), 700);
    return () => window.clearTimeout(timeout);
  }, [dirty, invalidTitle, saving, composing, failedDraft, save]);

  useEffect(() => {
    if (!dirty && !saving) return;

    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, saving]);

  return (
    <>
      <article>
        <h1>자료 편집</h1>
        <div>
          <label htmlFor="detail-title">제목</label>
          <input
            id="detail-title"
            value={title}
            maxLength={200}
            onChange={(event) => setTitle(event.target.value)}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={() => setComposing(false)}
            onKeyDown={(event) => {
              if (
                event.key !== "Enter" ||
                event.nativeEvent.isComposing ||
                composing
              )
                return;
              event.preventDefault();
              void save();
              if (!invalidTitle)
                body.current
                  ?.querySelector<HTMLElement>("input, textarea")
                  ?.focus();
            }}
          />
        </div>
        <div
          ref={body}
          role="group"
          aria-label="본문"
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
        >
          <NoteBlockEditor
            blocks={blocks}
            onBlockChange={handleBlockChange}
            onInsertBlocks={handleInsertBlocks}
            onDeleteBlocks={handleDeleteBlocks}
            onCreateSubpage={handleCreateSubpage}
          />
        </div>
        {saving ? (
          <p role="status">저장 중…</p>
        ) : invalidTitle ? (
          <p role="alert">제목을 입력해 주세요.</p>
        ) : failedDraft ? (
          <p role="alert">{failed.message}</p>
        ) : (
          <p role="status">{dirty ? "저장 대기 중…" : "저장됨"}</p>
        )}
      </article>
      <Link
        to="/mypage"
        onClick={(event) => {
          if (
            (dirty || saving) &&
            !window.confirm(
              "저장되지 않은 변경 내용이 있습니다. 목록으로 돌아갈까요?",
            )
          ) {
            event.preventDefault();
          }
        }}
      >
        내 자료 목록
      </Link>
    </>
  );
}
