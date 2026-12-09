import { useSyncExternalStore } from "react";

const pageIcons = [
  { value: "", glyph: "📄", label: "기본 문서" },
  { value: "folder", glyph: "📁", label: "폴더" },
  { value: "book", glyph: "📚", label: "책" },
  { value: "pencil", glyph: "✏️", label: "연필" },
  { value: "code", glyph: "💻", label: "코드" },
  { value: "tag", glyph: "🏷️", label: "태그" },
  { value: "idea", glyph: "💡", label: "아이디어" },
  { value: "star", glyph: "⭐", label: "별" },
] as const;

const iconChangeEvent = "ai-notes-page-icon-change";

function subscribe(onChange: () => void) {
  window.addEventListener(iconChangeEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(iconChangeEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

// 자료 아이콘을 표시하고 선택값을 브라우저에 저장한다.
export default function NotePageIcon({
  noteId,
  userId,
  editable = false,
  hasContent = false,
}: {
  noteId: number;
  userId?: number;
  editable?: boolean;
  hasContent?: boolean;
}) {
  const storageKey = userId === undefined ? null : `ai-notes-page-icon-${userId}-${noteId}`;
  const value = useSyncExternalStore(
    subscribe,
    () => (storageKey ? localStorage.getItem(storageKey) ?? "" : ""),
  );
  const icon = pageIcons.find((option) => option.value === value) ?? pageIcons[0];

  if (editable && storageKey) {
    return (
      <select
        className="note-page-icon-picker"
        data-default={icon.value === ""}
        aria-label="자료 아이콘 변경"
        title="자료 아이콘 변경"
        value={icon.value}
        onChange={(event) => {
          const next = event.currentTarget.value;
          if (next) localStorage.setItem(storageKey, next);
          else localStorage.removeItem(storageKey);
          window.dispatchEvent(new Event(iconChangeEvent));
        }}
      >
        {pageIcons.map((option) => (
          <option key={option.value} value={option.value} label={option.glyph} aria-label={option.label}>
            {option.glyph} {option.label}
          </option>
        ))}
      </select>
    );
  }

  return icon.value ? (
    <span className="note-page-emoji" aria-hidden="true">{icon.glyph}</span>
  ) : (
    <span className="note-page-block-icon" data-has-content={hasContent} aria-hidden="true" />
  );
}
