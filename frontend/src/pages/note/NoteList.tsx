import { isAxiosError } from "axios";
import { useCallback, useEffect, useRef, useState } from "react"; //useRef 렌더링이 일어나도 같은값을 보관하는훅
import type { Dispatch, FormEvent, SetStateAction } from "react";
import { Link, useLocation, useNavigate, useOutletContext } from "react-router-dom";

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
import ReadOnlyNoteBody from "../../components/note/ReadOnlyNoteBody";
import IconButton, { ActionIcon } from "../../components/IconButton";
import NotePageIcon from "../../components/note/NotePageIcon";
import { readNoteBlocks } from "../../utils/noteBlocks";
import {
  fetchSearchHistory,
  type SearchHistory,
  saveSearchHistory,
  deleteSearchHistory,
} from "../../api/searchHistoryApi";

const NOTES_PER_PAGE = 10;

export default function NoteList() {
  const { setSidebarNotes, pinnedCategory, pinCategory } = useOutletContext<{
    setSidebarNotes: Dispatch<SetStateAction<Note[]>>;
    pinnedCategory: NoteCategory | null;
    pinCategory: (category: NoteCategory | null) => void;
  }>();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [keyword, setKeyword] = useState(""); //자료 검색
  const [settledQuery, setSettledQuery] = useState("");
  const [recentSearches, setRecentSearches] = useState<SearchHistory[]>([]);
  const [searchScope, setSearchScope] = useState<"title" | "all">("title");
  const searchDialog = useRef<HTMLDialogElement>(null);
  const [previewNoteId, setPreviewNoteId] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(true);
  const [dateFilter, setDateFilter] = useState<"all" | "today" | "week" | "month" | "custom">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [linkMessage, setLinkMessage] = useState("");
  const [error, setError] = useState(""); //초기값
  const [needsLogin, setNeedsLogin] = useState(false);
  const [selectingForTrash, setSelectingForTrash] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [trashing, setTrashing] = useState(false);
  const [trashError, setTrashError] = useState("");
  const [searchSort, setSearchSort] = useState<"match" | "updated">("match");
  const [categories, setCategories] = useState<NoteCategory[]>([]);
  const categoryDialog = useRef<HTMLDialogElement>(null);
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [categoryCreateError, setCategoryCreateError] = useState("");
  const [movingNoteId, setMovingNoteId] = useState<number | null>(null);
  const [classifying, setClassifying] = useState(false);
  const [categoryMoveError, setCategoryMoveError] = useState("");
  //카테고리 이름 변경,삭제
  const [managingCategory, setManagingCategory] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<
    "all" | "uncategorized" | number
  >("all"); //초기화먼저시켜줘야함
  const [categoryError, setCategoryError] = useState("");
  const [page, setPage] = useState(1);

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

  const categoryGroups = [...categories, { id: "uncategorized" as const, name: "미분류" }]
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
    return { ...group, notes };
  }).filter((group) => group.notes.length > 0);
  const typedQuery = keyword.trim().toLowerCase();
  const query = typedQuery ? settledQuery : "";

  // 입력을 잠깐 멈췄을 때 검색 결과를 갱신한다.
  useEffect(() => {
    const timer = window.setTimeout(() => setSettledQuery(typedQuery), 220);
    return () => window.clearTimeout(timer);
  }, [typedQuery]);

  function matchesDate(updatedAt: string) {
    if (dateFilter === "all") return true;
    const updated = new Date(updatedAt).getTime();
    if (!Number.isFinite(updated)) return false;

    if (dateFilter === "custom") {
      const start = dateFrom ? new Date(dateFrom + "T00:00:00").getTime() : -Infinity;
      const end = dateTo ? new Date(dateTo + "T23:59:59.999").getTime() : Infinity;
      return updated >= start && updated <= end;
    }

    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (dateFilter === "week" ? 6 : dateFilter === "month" ? 29 : 0));
    return updated >= start.getTime();
  }

  const searchResult = (notes ?? []).filter((note) => {
    if (!matchesDate(note.updatedAt)) return false;
    if (!query || note.title.toLowerCase().includes(query)) return true;
    if (searchScope === "title") return false;

    return readNoteBlocks(note.content, String(note.id)).some((block) => {
      switch (block.type) {
        case "TEXT":
        case "HEADING":
        case "CODE":
          return block.text.toLowerCase().includes(query);
        case "TABLE":
          return block.cells.some((row) =>
            row.some((cell) => cell.toLowerCase().includes(query)),
          );
        case "IMAGE":
        case "PAGE":
          return false;
      }
    });
  }).sort((a, b) => {
    if (query && searchSort === "match") {
      const aMatchesTitle = a.title.toLowerCase().includes(query);
      const bMatchesTitle = b.title.toLowerCase().includes(query);
      if (aMatchesTitle !== bMatchesTitle) {
        return Number(bMatchesTitle) - Number(aMatchesTitle);
      }
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const previewNote = searchResult.find((note) => note.id === previewNoteId) ?? searchResult[0];

  async function copyNoteLink(note: Note) {
    const url = new URL(`/mypage/${note.id}`, window.location.origin);
    try {
      await navigator.clipboard.writeText(url.href);
      setLinkMessage("페이지 링크를 복사했습니다.");
    } catch {
      setLinkMessage("페이지 링크를 복사하지 못했습니다.");
    }
  }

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
  // 사이드바에서 자료 검색을 눌렀는지 확인한다.
  const { key: locationKey, state: locationState } = useLocation();
  const openNoteSearch = locationState?.openNoteSearch === true;

  const handleOpenSearch = useCallback(async () => {
    setLinkMessage("");
    searchDialog.current?.showModal();

    try {
      setRecentSearches(await fetchSearchHistory());
    } catch {
      setRecentSearches([]);
    }
  }, []);

  // 사이드바에서 들어와도 기존 자료 검색창을 그대로 연다.
  useEffect(() => {
    if (!openNoteSearch) return;
    const frame = requestAnimationFrame(() => void handleOpenSearch());
    return () => cancelAnimationFrame(frame);
  }, [locationKey, openNoteSearch, handleOpenSearch]);

  async function handleSaveSearch() {
    const term = keyword.trim();
    if (!term) return;

    try {
      await saveSearchHistory(term);
      setRecentSearches(await fetchSearchHistory());
    } catch {
      // 검색 기록 저장에 실패해도 검색 결과를 유지한다.
    }
  }

  async function handleDeleteSearch(id: number) {
    try {
      await deleteSearchHistory(id);
      setRecentSearches((previous) =>
        previous.filter((entry) => entry.id !== id),
      );
    } catch {
      window.alert("검색 기록을 삭제 하지못했습니다.");
    }
  }

  function localDateKey(date: Date) {
    const month = String(date.getDate() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
  }

  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  const todayKey = localDateKey(today);
  const yesterdayKey = localDateKey(yesterday);

  const groups: Record<"오늘" | "어제" | "이전", SearchHistory[]> = {
    오늘: [],
    어제: [],
    이전: [],
  };

  for (const entry of recentSearches) {
    const date = entry.createdAt.slice(0, 10);
    const group =
      date === todayKey ? "오늘" : date === yesterdayKey ? "어제" : "이전";
    groups[group].push(entry);
  }
  //상위 페이지 경로표시
  const notesById = new Map((notes ?? []).map((note) => [note.id, note]));

  function getParenPath(note: Note): string {
    const titles: string[] = [];
    const visited = new Set([note.id]);
    let parentId = note.parentNoteId;

    while (parentId !== null && !visited.has(parentId)) {
      const parent = notesById.get(parentId);
      if (!parent) break;

      visited.add(parentId);
      titles.unshift(parent.title);
      parentId = parent.parentNoteId;
    }
    return titles.length > 0 ? `내 자료 /${titles.join(" / ")}` : "내 자료";
  }

  function getSearchSnippet(note: Note, query: string): string | null {
    if (!query) return null;

    const lines = readNoteBlocks(note.content, String(note.id)).flatMap(
      (block) => {
        if (block.type === "TABLE") return block.cells.flat();
        if (block.type === "PAGE") return [];
        if (block.type === "IMAGE" || block.type === "DIVIDER") return [];
        return [block.text];
      },
    );

    for (const line of lines) {
      const index = line.toLowerCase().indexOf(query);
      if (index === -1) continue;

      const start = Math.max(0, index - 24);
      const end = Math.min(line.length, index + query.length + 48);

      return `${start > 0 ? "..." : ""}${line.slice(start, end)}${end < line.length ? "..." : ""}`;
    }
    return null;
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
    setClassifying(true);
    categoryDialog.current?.close();
  }

  async function handleChangeNoteCategory(
    noteId: number,
    categoryId: number | null,
  ) {
    if (movingNoteId !== null) return;

    setMovingNoteId(noteId);
    setCategoryMoveError("");

    try {
      await changeNoteCategory(noteId, categoryId);
      const updateCategory = (note: Note) =>
        note.id === noteId ? { ...note, categoryId } : note;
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
    <main>
      <h1 className="feature-page-title"><ActionIcon icon="notes" />내 자료</h1>
      <div className="note-list-actions">
        <IconButton
          icon="newNote"
          label={creating ? "자료 만드는 중…" : "새 자료 작성"}
          onClick={handleCreateNote}
          disabled={creating || trashing}
        />
        <IconButton icon="search" label="자료 검색" aria-haspopup="dialog" onClick={handleOpenSearch} />
        {!needsLogin && (
          <IconButton
            icon="folderAdd"
            label="카테고리 추가"
            aria-haspopup="dialog"
            onClick={() => {
              setCategoryCreateError("");
              setCategoryMoveError("");
              categoryDialog.current?.showModal();
            }}
          />
        )}
        {!classifying && !needsLogin && rootNotes.length > 0 && categories.length > 0 && (
          <button type="button" onClick={startClassifying} disabled={trashing}>
            자료 분류
          </button>
        )}
        {classifying && (
          <button
            type="button"
            disabled={movingNoteId !== null}
            onClick={() => setClassifying(false)}
          >
            분류 닫기
          </button>
        )}
        {!classifying && noteCount > 0 &&
          !needsLogin &&
          (selectingForTrash ? (
            <>
              <IconButton
                icon="trash"
                label={trashing ? "휴지통으로 보내는 중…" : "선택한 자료 삭제"}
                onClick={handleTrashSelected}
                disabled={selectedIds.length === 0 || trashing || creating}
              />
              <IconButton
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
      <label>
        카테고리 보기
        <select
          value={selectedCategory}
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
            {categories.map((category) => (
              <li key={category.id}>
                <span>{category.name}</span>
                <button
                  type="button"
                  disabled={creatingCategory || managingCategory}
                  aria-label={`${category.name} 메뉴 고정`}
                  aria-pressed={pinnedCategory?.id === category.id}
                  onClick={() => pinCategory(
                    pinnedCategory?.id === category.id ? null : category,
                  )}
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

      <dialog ref={searchDialog} className="note-search-dialog" aria-label="자료 검색" closedby="any">
        <label htmlFor="note-search" className="note-search-label">자료 제목 검색</label>
        <input
          id="note-search"
          type="search"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="자료 제목을 입력하세요"
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;

            event.preventDefault();
            if (!event.repeat) void handleSaveSearch();
          }}
        />
        <div className="note-search-filters">
          <label htmlFor="search-scope">검색 기준</label>
          <select
            id="search-scope"
            value={searchScope}
            onChange={(event) =>
              setSearchScope(
                event.currentTarget.value === "all" ? "all" : "title",
              )
            }
          >
            <option value="title">제목</option>
            <option value="all">제목 + 본문</option>
          </select>
          <label htmlFor="search-sort">결과 정렬</label>
          <select
            id="search-sort"
            value={searchSort}
            onChange={(event) =>
              setSearchSort(
                event.currentTarget.value === "updated" ? "updated" : "match",
              )
            }
          >
            <option value="match">제목 일치 우선</option>
            <option value="updated">최근 수정순</option>
          </select>
        </div>

        <div className="note-search-filters">
          <label>
            수정 날짜{" "}
            <select value={dateFilter} onChange={(event) =>
              setDateFilter(event.currentTarget.value as typeof dateFilter)
            }>
              <option value="all">전체</option>
              <option value="today">오늘</option>
              <option value="week">지난 7일</option>
              <option value="month">지난 30일</option>
              <option value="custom">기간 선택</option>
            </select>
          </label>
          {dateFilter === "custom" && (
            <>
              <label>시작일 <input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.currentTarget.value)} /></label>
              <label>종료일 <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.currentTarget.value)} /></label>
            </>
          )}
          <button type="button" aria-pressed={showPreview} onClick={() => setShowPreview((show) => !show)}>
            {showPreview ? "미리보기 접기" : "미리보기 펼치기"}
          </button>
        </div>

        {(!typedQuery || query) && (
          <div key={query} className="note-search-results" data-recent={!typedQuery}>
            <div className="note-search-columns" data-preview={Boolean(showPreview && previewNote && searchResult.length)}>
              <div className="note-search-list-pane">
                {!typedQuery && recentSearches.length > 0 && (
                  <section aria-label="최근 검색어">
                    <h2>최근 검색어</h2>
                    <ul>
                      {Object.entries(groups).map(([label, entries]) => {
                        if (entries.length === 0) return null;

                        return (
                          <li key={label}>
                            <h3>{label}</h3>
                            <ul>
                              {entries.map((entry) => (
                                <li key={entry.id}>
                                  <button
                                    type="button"
                                    onClick={() => setKeyword(entry.keyword)}
                                  >
                                    {entry.keyword}
                                  </button>
                                  {" · "}
                                  <time dateTime={entry.createdAt}>
                                    {entry.createdAt.slice(0, 10)}
                                  </time>
                                  <button
                                    type="button"
                                    aria-label={`${entry.keyword} 검색 기록 삭제`}
                                    onClick={() => void handleDeleteSearch(entry.id)}
                                  >
                                    삭제
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}
                {!typedQuery && <h2>최근 수정 자료</h2>}
                {searchResult.length > 0 ? (
                  <ul aria-label="검색 결과">
                    {searchResult.map((note) => (
                      <li
                        key={note.id}
                        onMouseEnter={() => setPreviewNoteId(note.id)}
                      >
                        <Link
                          to={`/mypage/${note.id}`}
                          className="note-search-result-title note-title-ellipsis"
                          title={note.title}
                          onFocus={() => setPreviewNoteId(note.id)}
                        >
                          {note.title}
                        </Link>
                        <small className="note-title-ellipsis" title={getParenPath(note)}>
                          {getParenPath(note)}
                        </small>
                        {searchScope === "all" && (
                          <small style={{ display: "block" }}>
                            {getSearchSnippet(note, query)}
                          </small>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>검색 결과가 없습니다.</p>
                )}
              </div>
              {showPreview && previewNote && searchResult.length > 0 && (
                <section aria-label="자료 미리보기" tabIndex={0}>
                  <div className="note-search-preview-actions">
                    <button type="button" onClick={() => void copyNoteLink(previewNote)}>링크 복사</button>
                    <Link to={`/mypage/${previewNote.id}`}>페이지 열기</Link>
                  </div>
                  <h2 className="note-search-preview-title note-title-ellipsis" title={previewNote.title}>
                    {previewNote.title}
                  </h2>
                  <small className="note-title-ellipsis" title={getParenPath(previewNote)}>
                    {getParenPath(previewNote)}
                  </small>
                  <ReadOnlyNoteBody
                    content={previewNote.content}
                    noteId={previewNote.id}
                    fitPreview
                    getPageHref={(id) => `/mypage/${id}`}
                  />
                </section>
              )}
            </div>
          </div>
        )}

        {linkMessage && <p role="status">{linkMessage}</p>}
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
            <Link className="access-action" to="/posts"><ActionIcon icon="board" />공용 게시판</Link>
          </div>
        </section>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : notes === null ? (
        <p role="status">자료를 불러오는중...</p>
      ) : noteCount === 0 ? (
        <p>{selectedCategory === "all" ? "저장된 자료가 없습니다." : "이 카테고리에 분류된 자료가 없습니다."}</p>
      ) : (
        <div className="note-category-groups">
          {pageGroups.map((group) => (
            <section className="note-category-group" key={group.id} aria-labelledby={`note-group-${group.id}`}>
              <h2 id={`note-group-${group.id}`}>{group.name}</h2>
              <ul>
                {group.notes.map((note) => (
                  <li key={note.id}>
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
                    <Link className="note-list-title" to={`/mypage/${note.id}`}>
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
          ))}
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
                onClick={() => setPage(pageNumber)}
              >
                {pageNumber}
              </button>
            ),
          )}
        </nav>
      )}
      {!needsLogin && <Link to="/posts">공용 게시판</Link>}
    </main>
  );
}
