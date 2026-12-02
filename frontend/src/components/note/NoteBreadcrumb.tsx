import { useRef } from "react";
import { Link } from "react-router-dom";
import type { Note } from "../../types/Note";

export default function NoteBreadcrumb({
  ancestors,
  title,
}: {
  ancestors: Note[];
  title: string;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const collapsed = ancestors.length >= 3;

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
                  <Link to={`/mypage/${parent.id}`}>{parent.title}</Link>
                </li>
              ))}
            </ol>
          </details>
        </span>
      ) : (
        ancestors.map((parent) => (
          <span className="note-breadcrumb-segment" key={parent.id}>
            <span aria-hidden="true">/</span>
            <Link to={`/mypage/${parent.id}`} title={parent.title}>{parent.title}</Link>
          </span>
        ))
      )}
      <span className="note-breadcrumb-segment">
        <span aria-hidden="true">/</span>
        <span aria-current="page" title={title}>{title}</span>
      </span>
    </nav>
  );
}
