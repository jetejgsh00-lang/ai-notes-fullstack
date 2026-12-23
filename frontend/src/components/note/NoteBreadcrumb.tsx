import { useRef } from "react";
import type { MouseEvent } from "react";
import { Link } from "react-router-dom";
import NotePageIcon from "./NotePageIcon";
import type { Note } from "../../types/Note";

// 현재 노트까지의 상위 페이지 경로를 아이콘과 제목으로 표시한다.
export default function NoteBreadcrumb({
  ancestors,
  title,
  note,
  onOpenAncestor,
}: {
  ancestors: Note[];
  title: string;
  note: Pick<Note, "id" | "userId">;
  onOpenAncestor?: (id: number) => void;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const collapsed = ancestors.length >= 3;

  function handleAncestorClick(event: MouseEvent<HTMLAnchorElement>, id: number) {
    if (
      !onOpenAncestor || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
    ) return;

    event.preventDefault();
    if (menu.current) menu.current.open = false;
    onOpenAncestor(id);
  }

  return (
    <nav className="note-breadcrumb" aria-label="현재 자료 경로">
      <Link to="/mypage">내 자료</Link>
      {collapsed ? (
        <span className="note-breadcrumb-segment">
          <span aria-hidden="true">/</span>
          <details
            ref={menu}
            className="note-breadcrumb-overflow"
            onPointerEnter={(event) => {
              if (event.pointerType === "mouse") event.currentTarget.open = true;
            }}
            onPointerLeave={(event) => {
              if (event.pointerType === "mouse") event.currentTarget.open = false;
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape" && menu.current?.open) {
                menu.current.open = false;
                menu.current.querySelector("summary")?.focus();
              }
            }}
          >
            <summary aria-label="숨겨진 상위 경로">…</summary>
            <ol>
              {ancestors.map((parent) => (
                <li key={parent.id}>
                  <Link
                    to={`/mypage/${parent.id}`}
                    onClick={(event) => handleAncestorClick(event, parent.id)}
                  >
                    <NotePageIcon noteId={parent.id} userId={parent.userId} />
                    <span className="note-breadcrumb-title">{parent.title}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </details>
        </span>
      ) : (
        ancestors.map((parent) => (
          <span className="note-breadcrumb-segment" key={parent.id}>
            <span aria-hidden="true">/</span>
            <Link
              to={`/mypage/${parent.id}`}
              title={parent.title}
              onClick={(event) => handleAncestorClick(event, parent.id)}
            >
              <NotePageIcon noteId={parent.id} userId={parent.userId} />
              <span className="note-breadcrumb-title">{parent.title}</span>
            </Link>
          </span>
        ))
      )}
      <span className="note-breadcrumb-segment">
        <span aria-hidden="true">/</span>
        <span aria-current="page" title={title}>
          <NotePageIcon noteId={note.id} userId={note.userId} />
          <span className="note-breadcrumb-title">{title}</span>
        </span>
      </span>
    </nav>
  );
}
