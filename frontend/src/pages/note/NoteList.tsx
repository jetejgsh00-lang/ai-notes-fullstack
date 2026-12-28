import "../../note-editor.css";
import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react"; //useRef 렌더링이 일어나도 같은값을 보관하는훅
import type { Dispatch, FormEvent, PointerEvent, SetStateAction } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";

import {
  createNote,
  fetchNote,
  fetchNotes,
  trashNote,
  fetchNoteCategories,
  createNoteCategory,
  changeNoteCategory,
  renameNoteCategory,
  deleteNoteCategory,
} from "../../api/noteApi";
import type { NoteCategory } from "../../types/NoteCategory";
import type { Note } from "../../types/Note";
import IconButton, { ActionIcon } from "../../components/IconButton";
import LoadingState from "../../components/LoadingState";
import NotePageIcon from "../../components/note/NotePageIcon";

const NOTES_PER_PAGE = 10;

// 자료 목록, 카테고리 분류와 휴지통 이동을 관리한다.
export default function NoteList() {
  const { setSidebarNotes, pinnedCategory, pinCategory, openSearch } = useOutletContext<{
    setSidebarNotes: Dispatch<SetStateAction<Note[]>>;
    pinnedCategory: NoteCategory | null;
    openSearch: () => void;
    pinCategory: (category: NoteCategory | null) => void;
  }>();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [error, setError] = useState(""); //초기값
  const [needsLogin, setNeedsLogin] = useState(false);
  const [selectingForTrash, setSelectingForTrash] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [trashing, setTrashing] = useState(false);
  const [trashError, setTrashError] = useState("");
  const [categories, setCategories] = useState<NoteCategory[]>([]);
  const categoryDialog = useRef<HTMLDialogElement>(null);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [categoryCreateError, setCategoryCreateError] = useState("");
  const [movingNoteId, setMovingNoteId] = useState<number | null>(null);
  const [classifying, setClassifying] = useState(false);
  const [classifiedSelection, setClassifiedSelection] = useState<number[]>([]);
  const [draggedNoteIds, setDraggedNoteIds] = useState<number[]>([]);
  const selectionStart = useRef<{ x: number; y: number } | null>(null);
  const [selectionBox, setSelectionBox] = useState<DOMRect | null>(null);
  const [dropCategory, setDropCategory] = useState<number | "uncategorized" | null>(null);
  const [categoryMoveError, setCategoryMoveError] = useState("");
  //카테고리 이름 변경,삭제
  const [managingCategory, setManagingCategory] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<
    "all" | "uncategorized" | number
  >("all"); //초기화먼저시켜줘야함
  const [categoryError, setCategoryError] = useState("");
  const [page, setPage] = useState(1);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<number | "uncategorized">>(() => new Set());

  useEffect(() => {
    let active = true;

    fetchNotes()
      .then((data) => {
        if (active) setNotes(data);
      })
      .catch((cause: unknown) => {
        if (!active) return;

        if (isAxiosError(cause) && cause.response?.status === 401) {
          setNeedsLogin(true);
        } else {
          setError("자료를 불러오지 못했습니다.");
        }
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    //카테고리목록가져오기
    const controller = new AbortController();

    fetchNoteCategories(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCategories(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCategoryError("카테고리 목록을 불러오지 못했습니다.");
        }
      });
    return () => controller.abort();
  }, []);
  //
  const rootNotes = notes?.filter((note) => note.parentNoteId === null) ?? []; //부모없는 상위자료만 골라담음
  // 카테고리별로 묶은 순서에서 한 페이지에 10개씩 보여준다.
  const notesByCategory = new Map<number | "uncategorized", Note[]>();
  for (const { id } of categories) notesByCategory.set(id, []);
  const uncategorized: Note[] = [];
  notesByCategory.set("uncategorized", uncategorized);
  for (const note of rootNotes) {
    const group = note.categoryId === null ? uncategorized : notesByCategory.get(note.categoryId) ?? uncategorized;
    group.push(note);
  }

  // 설정 창과 내 자료에서 고정 카테고리를 같은 순서로 표시한다.
  const orderedCategories = categories.toSorted((first, second) =>
    Number(second.id === pinnedCategory?.id) - Number(first.id === pinnedCategory?.id),
  );
  const categoryGroups = [...orderedCategories, { id: "uncategorized" as const, name: "미분류" }]
    .filter(({ id }) => selectedCategory === "all" || selectedCategory === id)
    .map(({ id, name }) => ({ id, name, notes: notesByCategory.get(id) ?? [] }));
  const noteCount = categoryGroups.reduce((count, group) => count + group.notes.length, 0);
  const pageCount = Math.max(1, Math.ceil(noteCount / NOTES_PER_PAGE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * NOTES_PER_PAGE;
  let groupStart = 0;
  const pageGroups = categoryGroups.map((group) => {
    const notes = group.notes.slice(
      Math.max(0, pageStart - groupStart),
      Math.max(0, pageStart + NOTES_PER_PAGE - groupStart),
    );
    groupStart += group.notes.length;
    return { ...group, notes, total: group.notes.length };
  }).filter((group) => classifying || group.notes.length > 0);
  async function handleCreateNote() {
    if (creating) return;

    setCreating(true);
    setCreateError("");

    try {
      const noteId = await createNote("제목 없음", "");
      //새 자료
      const newNote = await fetchNote(String(noteId)).catch(() => null);

      if (newNote) {
        setSidebarNotes((notes) =>
          notes.some((note) => note.id === newNote.id)
            ? notes
            : [newNote, ...notes],
        );
      }
      navigate(`/mypage/${noteId}`);
    } catch (cause) {
      if (isAxiosError(cause) && cause.response?.status === 401) {
        setNeedsLogin(true);
        setCreateError("자료를 만들려면 로그인해 주세요.");
      } else {
        setCreateError("새 자료를 만들지 못했습니다.");
      }
    } finally {
      setCreating(false);
    }
  }

  // 선택한 자료들을 휴지통으로 옮기고 목록에 결과를 반영한다.
  async function handleTrashSelected() {
    if (!selectingForTrash || trashing || creating || selectedIds.length === 0)
      return;
    if (
      !window.confirm(
        `선택한 자료 ${selectedIds.length}개를 휴지통으로 보낼까요?`,
      )
    )
      return;

    setTrashing(true);
    setTrashError("");

    try {
      const results = await Promise.allSettled(
        selectedIds.map((id) => trashNote(String(id))),
      );
      const moved = new Set(
        selectedIds.filter((_, index) => results[index].status === "fulfilled"),
      );

      setNotes(
        (previous) => previous?.filter((note) => !moved.has(note.id)) ?? null,
      );
      setSidebarNotes((previous) =>
        previous.filter((note) => !moved.has(note.id)),
      );

      setSelectedIds((previous) => previous.filter((id) => !moved.has(id)));
      const failedCount = selectedIds.length - moved.size;
      if (failedCount === 0) setSelectingForTrash(false);
      if (failedCount > 0) {
        setTrashError(`자료 ${failedCount}개를 휴지통으로 보내지 못했습니다.`);
      }
    } finally {
      setTrashing(false);
    }
  }
  //내 자료’ 화면에 카테고리 이름 입력칸과 추가 버튼을 연결
  async function handleCreateCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creatingCategory) return;

    const form = event.currentTarget;
    const name = String(new FormData(form).get("categoryName") ?? "").trim();
    if (!name) return;

    setCreatingCategory(true);
    setCategoryCreateError("");

    try {
      await createNoteCategory(name);
      form.reset();

      try {
        setCategories(await fetchNoteCategories());

        setCategoryError("");
      } catch {
        setCategoryError("카테고리는 추가되었지만 목록을 불러오지 못했습니다.");
      }
    } catch (cause) {
      setCategoryCreateError(
        isAxiosError(cause) && cause.response?.status === 409
          ? "이미 같은 이름의 카테고리가 있습니다."
          : "카테고리를 추가하지 못했습니다.",
      );
    } finally {
      setCreatingCategory(false);
    }
  }

  function startClassifying() {
    // 전체 목록에서 자료마다 이동할 카테고리를 고른다.
    setSelectedCategory("all");
    setPage(1);
    setSelectingForTrash(false);
    setSelectedIds([]);
    setCategoryMoveError("");
    setClassifiedSelection([]);
    setClassifying(true);
    categoryDialog.current?.close();
  }

  function startCategorySelection(event: PointerEvent<HTMLElement>) {
    if (!classifying || movingNoteId !== null || event.pointerType !== "mouse" || event.button !== 0 ||
        !(event.target instanceof Element) ||
        event.target.closest(".note-category-row, dialog, button, a, input, select, label")) return;

    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    selectionStart.current = { x: event.clientX, y: event.clientY };
    setClassifiedSelection([]);
  }

  // 드래그가 지나간 범위의 자료를 분류 대상으로 선택한다.
  function updateCategorySelection(event: PointerEvent<HTMLElement>) {
    const start = selectionStart.current;
    if (!start) return;
    const box = new DOMRect(
      Math.min(start.x, event.clientX),
      Math.min(start.y, event.clientY),
      Math.abs(start.x - event.clientX),
      Math.abs(start.y - event.clientY),
    );
    if (box.width < 4 && box.height < 4) {
      setSelectionBox(null);
      setClassifiedSelection([]);
      return;
    }
    setSelectionBox(box);
    const ids = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-category-note-id]"))
      .filter((row) => {
        const bounds = row.getBoundingClientRect();
        return bounds.right > box.left && bounds.left < box.right &&
          bounds.bottom > box.top && bounds.top < box.bottom;
      })
      .map((row) => Number(row.dataset.categoryNoteId));
    setClassifiedSelection(ids);
  }

  function finishCategorySelection() {
    selectionStart.current = null;
    setSelectionBox(null);
  }

  async function handleChangeNoteCategory(
    noteId: number | number[],
    categoryId: number | null,
  ) {
    const ids = Array.isArray(noteId) ? noteId : [noteId];
    const changes = ids.filter((id) => rootNotes.find((note) => note.id === id)?.categoryId !== categoryId);
    if (movingNoteId !== null || changes.length === 0) return;

    setMovingNoteId(changes[0]);
    setCategoryMoveError("");

    try {
      const results = await Promise.allSettled(changes.map((id) => changeNoteCategory(id, categoryId)));
      const moved = new Set(changes.filter((_, index) => results[index].status === "fulfilled"));
      const updateCategory = (note: Note) =>
        moved.has(note.id) ? { ...note, categoryId } : note;
      setClassifiedSelection((previous) => previous.filter((id) => !moved.has(id)));
      if (moved.size !== changes.length) {
        setCategoryMoveError(`자료 ${changes.length - moved.size}개의 카테고리를 변경하지 못했습니다.`);
      }
      setNotes(
        (previous) => previous?.map(updateCategory) ?? null,
      );
      setSidebarNotes((previous) => previous.map(updateCategory));
    } catch {
      setCategoryMoveError("자료의 카테고리를 변경하지 못했습니다.");
    } finally {
      setMovingNoteId(null);
    }
  }

  async function handleRenameCategory(category: NoteCategory) {
    if (managingCategory) return;

    const name = window
      .prompt("새 카테고리 이름을 입력해 주세요.", category.name)
      ?.trim();
    if (!name || name === category.name) return;

    setManagingCategory(true);
    setCategoryError("");

    try {
      await renameNoteCategory(category.id, name);
      if (pinnedCategory?.id === category.id) pinCategory({ ...category, name });
      setCategories((previous) =>
        previous.map((item) =>
          item.id === category.id ? { ...item, name } : item,
        ),
      );
    } catch (cause) {
      setCategoryError(
        isAxiosError(cause) && cause.response?.status === 409
          ? "이미 같은 이름의 카테고리가 있습니다."
          : "카테고리 이름을 변경하지 못했습니다.",
      );
    } finally {
      setManagingCategory(false);
    }
  }
  // 삭제한 카테고리에 속했던 자료는 미분류로 표시한다.
  async function handleDeleteCategory(category: NoteCategory) {
    if (managingCategory || movingNoteId !== null) return;
    if (
      !window.confirm(
        `'${category.name}'을 삭제할까요? 자료는 미분류로 이동합니다.`,
      )
    ) {
      return;
    }
    setManagingCategory(true);
    setCategoryError("");

    try {
      await deleteNoteCategory(category.id);
      if (pinnedCategory?.id === category.id) pinCategory(null);
      setCategories((previous) =>
        previous.filter((item) => item.id !== category.id),
      );

      const clearCategory = (note: Note) =>
        note.categoryId === category.id ? { ...note, categoryId: null } : note;

      setNotes((previous) => previous?.map(clearCategory) ?? null);
      setSidebarNotes((previous) => previous.map(clearCategory));
      if (selectedCategory === category.id) {
        setSelectedCategory("uncategorized");
        setPage(1);
        setSelectedIds([]);
      }
    } catch {
      setCategoryError("카테고리를 삭제하지 못했습니다.");
    } finally {
      setManagingCategory(false);
    }
  }

  return (
    <main className="note-list-page" data-classifying={classifying || undefined}
      tabIndex={classifying ? -1 : undefined}
      onPointerDown={startCategorySelection} onPointerMove={updateCategorySelection}
      onPointerUp={finishCategorySelection} onLostPointerCapture={finishCategorySelection}
      onKeyDown={(event) => {
        if (!classifying || event.key !== "Escape") return;
        setClassifiedSelection([]);
        finishCategorySelection();
      }}>
      <h1 className="feature-page-title"><ActionIcon icon="notes" />내 자료</h1>
      <div className="note-list-actions">
        <IconButton
          className="feature-action feature-action-primary"
          icon="newNote"
          label={creating ? "자료 만드는 중…" : "새 자료 작성"}
          onClick={handleCreateNote}
          disabled={creating || trashing}
        />
        <IconButton className="feature-action" icon="search" label="자료 검색" aria-haspopup="dialog" onClick={openSearch} />
        {!needsLogin && (
          <IconButton
            className="feature-action"
            icon="folderAdd"
            label="카테고리 추가 및 설정"
            aria-haspopup="dialog"
            onClick={() => {
              setCategoryCreateError("");
              setCategoryMoveError("");
              categoryDialog.current?.showModal();
            }}
          />
        )}
        {!classifying && !needsLogin && rootNotes.length > 0 && categories.length > 0 && (
          <button className="feature-action" type="button" onClick={startClassifying} disabled={trashing}>
            <ActionIcon icon="switchBase" />자료 분류
          </button>
        )}
        {classifying && (
          <button
            type="button"
            className="feature-action"
            disabled={movingNoteId !== null}
            onClick={() => {
              setClassifying(false);
              setClassifiedSelection([]);
              finishCategorySelection();
            }}
          >
            <ActionIcon icon="close" />분류 닫기
          </button>
        )}
        {!classifying && noteCount > 0 &&
          !needsLogin &&
          (selectingForTrash ? (
            <>
              <IconButton
                className="feature-action"
                icon="trash"
                label={trashing ? "휴지통으로 보내는 중…" : "선택한 자료 삭제"}
                onClick={handleTrashSelected}
                disabled={selectedIds.length === 0 || trashing || creating}
              />
              <IconButton
                className="feature-action"
                icon="close"
                label="삭제 선택 취소"
                disabled={trashing}
                onClick={() => {
                  setSelectingForTrash(false);
                  setSelectedIds([]);
                  setTrashError("");
                }}
              />
            </>
          ) : (
            <IconButton
              className="feature-action"
              icon="selectTrash"
              label="삭제할 자료 선택"
              disabled={creating}
              onClick={() => {
                setTrashError("");
                setSelectingForTrash(true);
              }}
            />
          ))}
      </div>
      <label className="note-category-filter">
        카테고리 보기
        <select
          value={selectedCategory}
          disabled={classifying}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setSelectedCategory(
              value === "all" || value === "uncategorized"
                ? value
                : Number(value),
            );
            setPage(1);
            setSelectedIds([]);
          }}
        >
          <option value="all">전체</option>
          <option value="uncategorized">미분류</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </label>
      {categoryError && <p role="alert">{categoryError}</p>}

      <dialog
        ref={categoryDialog}
        className="note-category-dialog"
        aria-labelledby="note-category-dialog-title"
      >
        <header>
          <h2 id="note-category-dialog-title">카테고리 설정</h2>
          <button type="button" onClick={() => categoryDialog.current?.close()}>
            닫기
          </button>
        </header>
        <form onSubmit={handleCreateCategory}>
          <label htmlFor="category-name">새 카테고리 이름</label>
          <div className="note-category-fields">
            <input id="category-name" name="categoryName" maxLength={80} required />
            <button type="submit" disabled={creatingCategory || managingCategory}>
              {creatingCategory ? "추가 중…" : "추가"}
            </button>
          </div>
          {categoryCreateError && <p role="alert">{categoryCreateError}</p>}
        </form>
        {categoryError && <p role="alert">{categoryError}</p>}
        <button
          type="button"
          disabled={rootNotes.length === 0 || trashing || movingNoteId !== null}
          onClick={startClassifying}
        >
          분류
        </button>
        {categories.length > 0 && (
          <ul className="note-category-items" aria-label="등록된 카테고리">
            {orderedCategories.map((category) => (
              <li key={category.id} data-pinned={pinnedCategory?.id === category.id || undefined}>
                <span>{category.name}</span>
                <button
                  type="button"
                  disabled={creatingCategory || managingCategory}
                  aria-label={`${category.name} 메뉴 고정`}
                  aria-pressed={pinnedCategory?.id === category.id}
                  onClick={() => {
                    pinCategory(pinnedCategory?.id === category.id ? null : category);
                    setPage(1);
                  }}
                >
                  {pinnedCategory?.id === category.id ? "고정 해제" : "메뉴 고정"}
                </button>
                <button
                  type="button"
                  disabled={creatingCategory || managingCategory}
                  aria-label={`${category.name} 이름 변경`}
                  onClick={() => void handleRenameCategory(category)}
                >
                  이름 변경
                </button>
                <button
                  type="button"
                  disabled={creatingCategory || managingCategory || movingNoteId !== null}
                  aria-label={`${category.name} 삭제`}
                  onClick={() => void handleDeleteCategory(category)}
                >
                  삭제
                </button>
              </li>
            ))}
          </ul>
        )}
      </dialog>

      {createError && <p role="alert">{createError}</p>}
      {trashError && <p role="alert">{trashError}</p>}
      {categoryMoveError && <p role="alert">{categoryMoveError}</p>}
      {movingNoteId !== null && <p role="status">분류 저장 중…</p>}

      {needsLogin ? (
        <section className="notes-login-card" aria-labelledby="notes-login-heading">
          <span className="access-icon"><ActionIcon icon="notes" /></span>
          <h2 id="notes-login-heading">로그인이 필요해요</h2>
          <p>저장한 자료를 보려면 로그인해 주세요.</p>
          <div className="access-actions">
            <Link className="access-action access-primary" to="/login"><ActionIcon icon="signIn" />로그인</Link>
          </div>
        </section>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : notes === null ? (
        <LoadingState label="자료를 불러오는 중…" />
      ) : noteCount === 0 ? (
        <div className="empty-state">
          <ActionIcon icon="notes" />
          {selectedCategory === "all" ? (
            <>
              <h2>아직 저장한 자료가 없어요</h2>
              <button className="feature-action feature-action-primary" type="button"
                disabled={creating || trashing} onClick={handleCreateNote}>
                <ActionIcon icon="newNote" />{creating ? "자료 만드는 중…" : "새 자료 작성"}
              </button>
            </>
          ) : (
            <>
              <h2>이 카테고리에 자료가 없어요</h2>
              <button className="feature-action" type="button"
                onClick={() => { setSelectedCategory("all"); setPage(1); setSelectedIds([]); }}>
                전체 자료 보기
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="note-category-groups">
          {classifying && <p className="note-category-drag-hint">
            빈 공간에서 드래그해 자료 여러 개를 선택하고, 선택한 자료를 다른 카테고리에 끌어 놓으세요.
          </p>}
          {classifiedSelection.length > 0 && <p role="status">{classifiedSelection.length}개 자료 선택됨</p>}
          {selectionBox && <div className="note-category-selection-box" aria-hidden="true"
            style={{ left: selectionBox.left, top: selectionBox.top, width: selectionBox.width, height: selectionBox.height }} />}
          {pageGroups.map((group) => {
            const managing = classifying || selectingForTrash;
            const expanded = managing || !collapsedGroups.has(group.id);
            const categoryId = group.id === "uncategorized" ? null : group.id;
            const currentIds = new Set((notesByCategory.get(group.id) ?? []).map((note) => note.id));
            const canDrop = classifying && movingNoteId === null &&
              draggedNoteIds.some((id) => !currentIds.has(id));
            return (
              <section className="note-category-group" key={group.id}
                aria-labelledby={`note-group-${group.id}`}
                data-pinned={pinnedCategory?.id === group.id || undefined}
                data-drop-target={canDrop && dropCategory === group.id || undefined}
                onDragOver={(event) => {
                  if (!canDrop || !event.dataTransfer.types.includes("application/x-ai-notes-category")) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  setDropCategory(group.id);
                }}
                onDragLeave={(event) => {
                  if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
                  setDropCategory((current) => current === group.id ? null : current);
                }}
                onDrop={(event) => {
                  if (!canDrop ||
                    event.dataTransfer.getData("application/x-ai-notes-category") !== draggedNoteIds.join(",")) return;
                  event.preventDefault();
                  setDraggedNoteIds([]);
                  setDropCategory(null);
                  void handleChangeNoteCategory(draggedNoteIds, categoryId);
                }}>
                <h2 id={`note-group-${group.id}`}>
                  <button type="button" className="note-category-toggle"
                    aria-expanded={expanded} aria-controls={`note-group-list-${group.id}`} disabled={managing}
                    onClick={() => setCollapsedGroups((previous) => {
                      const next = new Set(previous);
                      if (next.has(group.id)) next.delete(group.id);
                      else next.add(group.id);
                      return next;
                    })}>
                    <span className="note-category-chevron" aria-hidden="true" />
                    <span className="note-category-name">{group.name}</span>
                    <span className="note-category-count">{group.total}개</span>
                  </button>
                </h2>
                {classifying && group.total === 0 && <p className="note-category-drop-hint">여기에 자료를 놓으세요.</p>}
                <ul id={`note-group-list-${group.id}`} hidden={!expanded}>
                  {group.notes.map((note) => (
                    <li className="note-category-row" key={note.id}
                      draggable={classifying && movingNoteId === null}
                      data-category-note-id={note.id}
                      data-selected={classifying && classifiedSelection.includes(note.id) || undefined}
                      data-dragging={draggedNoteIds.includes(note.id) || undefined}
                      onDragStart={(event) => {
                        if (!classifying || movingNoteId !== null) {
                          event.preventDefault();
                          return;
                        }
                        const ids = classifiedSelection.includes(note.id) ? classifiedSelection : [note.id];
                        event.dataTransfer.setData("application/x-ai-notes-category", ids.join(","));
                        event.dataTransfer.effectAllowed = "move";
                        setClassifiedSelection(ids);
                        setDraggedNoteIds(ids);
                      }}
                      onDragEnd={() => {
                        setDraggedNoteIds([]);
                        setDropCategory(null);
                      }}>
                      {classifying && <span className="note-category-drag-grip" aria-hidden="true">⠿</span>}
                      {selectingForTrash && (
                        <input
                          type="checkbox"
                          aria-label={`${note.title} 선택`}
                          checked={selectedIds.includes(note.id)}
                          disabled={trashing}
                          onChange={(event) => {
                            const checked = event.currentTarget.checked;
                            setSelectedIds((previous) =>
                              checked
                                ? [...previous, note.id]
                                : previous.filter((id) => id !== note.id),
                            );
                          }}
                        />
                      )}
                      <Link className="note-list-title" to={`/mypage/${note.id}`} draggable={classifying ? false : undefined}>
                        <NotePageIcon noteId={note.id} userId={note.userId} />
                        <span className="note-title-ellipsis" title={note.title}>{note.title}</span>
                      </Link>
                      <time className="note-list-updated" dateTime={note.updatedAt}>
                        수정일 {note.updatedAt.slice(0, 10)}
                      </time>
                      {classifying && (
                        <select
                          aria-label={`${note.title} 카테고리 변경`}
                          value={note.categoryId ?? ""}
                          disabled={movingNoteId !== null}
                          onChange={(event) => {
                            const value = event.currentTarget.value;
                            void handleChangeNoteCategory(
                              note.id,
                              value === "" ? null : Number(value),
                            );
                          }}
                        >
                          <option value="">미분류</option>
                          {categories.map((category) => (
                            <option key={category.id} value={category.id}>
                              {category.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
      {!needsLogin && !error && pageCount > 1 && (
        <nav className="note-list-pagination" aria-label="내 자료 페이지">
          {Array.from({ length: pageCount }, (_, index) => index + 1).map(
            (pageNumber) => (
              <button
                key={pageNumber}
                type="button"
                aria-current={pageNumber === currentPage ? "page" : undefined}
                aria-label={`${pageNumber}페이지`}
                onClick={() => {
                  setClassifiedSelection([]);
                  setPage(pageNumber);
                }}
              >
                {pageNumber}
              </button>
            ),
          )}
        </nav>
      )}
    </main>
  );
}
