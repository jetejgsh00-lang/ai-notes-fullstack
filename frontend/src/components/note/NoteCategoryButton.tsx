import { useId, useRef, useState } from "react";
import { changeNoteCategory, fetchNoteCategories } from "../../api/noteApi";
import type { Note } from "../../types/Note";
import type { NoteCategory } from "../../types/NoteCategory";
import IconButton from "../IconButton";

export default function NoteCategoryButton({ note, onChanged }: {
  note: Note;
  onChanged: (categoryId: number | null) => void;
}) {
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
      // 본문 저장과 별도로 현재 자료의 카테고리만 변경한다.
      await changeNoteCategory(note.id, draft);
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
      <IconButton icon="folderAdd" label="카테고리 지정" aria-haspopup="dialog" onClick={() => void open()} />
      <dialog ref={dialog} className="note-category-dialog note-category-picker" aria-labelledby={headingId}
        onCancel={(event) => { if (saving) event.preventDefault(); }}>
        <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <h2 id={headingId}>카테고리 지정</h2>
          {categories === null ? (
            !error && <p role="status">카테고리를 불러오는 중…</p>
          ) : categories.length === 0 ? (
            <p>내 자료에서 카테고리를 추가한 뒤 지정할 수 있어요.</p>
          ) : (
            <label>
              카테고리
              <select value={draft ?? ""} disabled={saving} onChange={(event) => {
                const value = event.currentTarget.value;
                setDraft(value === "" ? null : Number(value));
              }}>
                <option value="">미분류</option>
                {categories.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="note-category-fields">
            <button type="submit" disabled={!categories?.length || saving || draft === categoryId}>
              {saving ? "저장 중…" : "저장"}
            </button>
            <button type="button" disabled={saving} onClick={() => dialog.current?.close()}>닫기</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
