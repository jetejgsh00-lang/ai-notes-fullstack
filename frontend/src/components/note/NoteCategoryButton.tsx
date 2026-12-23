import { useId, useRef, useState } from "react";
import {
  changeNoteCategory,
  fetchNoteCategories,
  moveChildNoteToCategory,
} from "../../api/noteApi";
import type { Note } from "../../types/Note";
import type { NoteCategory } from "../../types/NoteCategory";
import IconButton from "../IconButton";

export default function NoteCategoryButton({
  note,
  onChanged,
}: {
  note: Note;
  onChanged: (categoryId: number | null) => void;
}) {
  const isChild = note.parentNoteId !== null;
  const label = isChild ? "카테고리로 이동" : "카테고리 지정";
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [categories, setCategories] = useState<NoteCategory[] | null>(null);
  const [categoryId, setCategoryId] = useState(note.categoryId);
  const [draft, setDraft] = useState(note.categoryId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function open() {
    setDraft(categoryId);
    setCategories(null);
    setError("");
    dialog.current?.showModal();

    try {
      setCategories(await fetchNoteCategories());
    } catch {
      setError("카테고리를 불러오지 못했어요.");
    }
  }

  async function save() {
    if (!categories || saving || draft === categoryId) return;
    setSaving(true);
    setError("");

    try {
      // 하위 페이지는 부모에서 꺼내고 최상위 자료는 카테고리만 변경한다.
      if (isChild) {
        if (draft === null) return;
        await moveChildNoteToCategory(String(note.id), draft);
      } else {
        await changeNoteCategory(note.id, draft);
      }

      // 본문 저장과 별도로 현재 자료의 카테고리만 변경한다.
      setCategoryId(draft);
      onChanged(draft);
      dialog.current?.close();
    } catch {
      setError("카테고리를 변경하지 못했어요.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <IconButton
        icon="folderAdd"
        label={label}
        aria-haspopup="dialog"
        onClick={() => void open()}
      />
      <dialog
        ref={dialog}
        className="note-category-dialog note-category-picker"
        aria-labelledby={headingId}
        onCancel={(event) => {
          if (saving) event.preventDefault();
        }}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <h2 id={headingId}>{label}</h2>
          {isChild && (
            <p>이 페이지를 기존 상위 페이지에서 꺼내 내 자료로 옮겨요.</p>
          )}
          {categories === null ? (
            !error && <p role="status">카테고리를 불러오는 중…</p>
          ) : categories.length === 0 ? (
            <p>내 자료에서 카테고리를 추가한 뒤 지정할 수 있어요.</p>
          ) : (
            <label>
              카테고리
              <select
                value={draft ?? ""}
                disabled={saving}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  setDraft(value === "" ? null : Number(value));
                }}
              >
                <option value="" disabled={isChild}>
                  {isChild ? "카테고리를 선택하세요" : "미분류"}
                </option>
                {categories.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="note-category-fields">
            <button
              type="submit"
              disabled={!categories?.length || saving || draft === categoryId}
            >
              {saving ? "저장 중…" : "저장"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => dialog.current?.close()}
            >
              닫기
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
