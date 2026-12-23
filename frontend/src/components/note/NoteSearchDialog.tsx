import "../../note-editor.css";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { fetchNotes } from "../../api/noteApi";
import { deleteSearchHistory, fetchSearchHistory, saveSearchHistory, type SearchHistory } from "../../api/searchHistoryApi";
import type { Note } from "../../types/Note";
import { readNoteBlocks } from "../../utils/noteBlocks";
import ReadOnlyNoteBody from "./ReadOnlyNoteBody";

// 자료를 검색하고 결과와 하위 페이지를 같은 창에서 미리 본다.
export default function NoteSearchDialog({ onClose }: { onClose: () => void }) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [keyword, setKeyword] = useState(""); //자료 검색
  const [settledQuery, setSettledQuery] = useState("");
  const [recentSearches, setRecentSearches] = useState<SearchHistory[]>([]);
  const [searchScope, setSearchScope] = useState<"title" | "all">("title");
  const searchDialog = useRef<HTMLDialogElement>(null);
  const [showRecentSearches, setShowRecentSearches] = useState(false);
  const [showRecentNotes, setShowRecentNotes] = useState(true);
  const [previewNoteId, setPreviewNoteId] = useState<number | null>(null);
  const [previewTrail, setPreviewTrail] = useState<{ rootId: number; query: string; ids: number[] } | null>(null);
  const [previewPageError, setPreviewPageError] = useState("");
  const [showPreview, setShowPreview] = useState(true);
  const [dateFilter, setDateFilter] = useState<"all" | "today" | "week" | "month" | "custom">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [linkMessage, setLinkMessage] = useState("");

  const [searchSort, setSearchSort] = useState<"match" | "updated">("match");

  useEffect(() => {
    let active = true;
    const dialog = searchDialog.current;
    if (dialog && !dialog.open) dialog.showModal();

    fetchNotes()
      .then((items) => { if (active) setNotes(items); })
      .catch(() => { if (active) setLoadError("자료를 불러오지 못했습니다."); });
    fetchSearchHistory()
      .then((items) => { if (active) setRecentSearches(items); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  function closeOnNavigation(event: MouseEvent<HTMLAnchorElement>) {
    if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      searchDialog.current?.close();
    }
  }

  const typedQuery = keyword.trim().toLowerCase();
  const query = typedQuery ? settledQuery : "";

  // 입력을 잠깐 멈췄을 때 검색 결과를 갱신한다.
  useEffect(() => {
    const timer = window.setTimeout(() => setSettledQuery(typedQuery), 220);
    return () => window.clearTimeout(timer);
  }, [typedQuery]);

  // 수정 날짜가 사용자가 지정한 검색 기간에 들어오는지 확인한다.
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
        case "SITE_LINK":
          return block.url.toLowerCase().includes(query);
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

  const notesById = new Map((notes ?? []).map((note) => [note.id, note]));
  const previewRoot = searchResult.find((note) => note.id === previewNoteId) ?? searchResult[0];
  // 하위 페이지는 현재 검색 결과에 없어도 전체 자료에서 찾는다.
  const trail = previewTrail && previewTrail.rootId === previewRoot?.id && previewTrail.query === query
    ? previewTrail.ids
    : [];
  const previewNote = notesById.get(trail[trail.length - 1]) ?? previewRoot;

  function selectPreview(id: number) {
    setPreviewNoteId(id);
    setPreviewTrail(null);
    setPreviewPageError("");
  }

  function openPreviewPage(id: number) {
    if (!previewRoot || id === previewNote?.id) return;
    if (!notesById.has(id)) {
      setPreviewPageError("이 페이지를 미리 볼 수 없어요.");
      return;
    }
    setPreviewPageError("");
    setPreviewTrail({ rootId: previewRoot.id, query, ids: [...trail, id] });
  }

  async function copyNoteLink(note: Note) {
    const url = new URL(`/mypage/${note.id}`, window.location.origin);
    try {
      await navigator.clipboard.writeText(url.href);
      setLinkMessage("페이지 링크를 복사했습니다.");
    } catch {
      setLinkMessage("페이지 링크를 복사하지 못했습니다.");
    }
  }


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
    const month = String(date.getMonth() + 1).padStart(2, "0");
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

  // 목록에서 일치하는 부분을 바로 볼 수 있도록 검색어 주변을 발췌한다.
  function getSearchSnippet(note: Note, query: string): string | null {
    if (!query) return null;

    const lines = readNoteBlocks(note.content, String(note.id)).flatMap(
      (block) => {
        if (block.type === "TABLE") return block.cells.flat();
        if (block.type === "PAGE") return [];
        if (block.type === "IMAGE" || block.type === "DIVIDER") return [];
        if (block.type === "SITE_LINK") return [block.url];
        if (block.type === "FILE") return [block.name];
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

  return (
    <dialog ref={searchDialog} onClose={onClose} className="note-search-dialog" aria-label="자료 검색" closedby="any">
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

      {loadError && <p role="alert">{loadError}</p>}
    {!notes && !loadError && <p role="status">자료를 불러오는 중이에요.</p>}
    {notes && (!typedQuery || query) && (
        <div key={query} className="note-search-results" data-recent={!typedQuery}>
          <div className="note-search-columns" data-preview={Boolean((typedQuery || showRecentNotes) && showPreview && previewNote && searchResult.length)}>
            <div className="note-search-list-pane">
              {!typedQuery && recentSearches.length > 0 && (
                <section aria-label="최근 검색어">
                  <h2 className="note-search-fold-heading">
                    <button type="button" aria-expanded={showRecentSearches} aria-controls="recent-search-terms"
                      onClick={() => setShowRecentSearches((visible) => !visible)}>
                      <span className="note-category-chevron" aria-hidden="true" />최근 검색어
                    </button>
                  </h2>
                  <ul id="recent-search-terms" hidden={!showRecentSearches}>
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
              {!typedQuery && (
                <h2 className="note-search-fold-heading">
                  <button type="button" aria-expanded={showRecentNotes} aria-controls="note-search-result-items"
                    onClick={() => setShowRecentNotes((visible) => !visible)}>
                    <span className="note-category-chevron" aria-hidden="true" />최근 수정 자료
                  </button>
                </h2>
              )}
              <div id="note-search-result-items" className="note-search-items" hidden={!typedQuery && !showRecentNotes}>
                {searchResult.length > 0 ? (
                  <ul role="list" aria-label="검색 결과">
                    {searchResult.map((note) => (
                      <li
                        key={note.id}
                        onMouseEnter={() => selectPreview(note.id)}
                      >
                        <Link
                          to={`/mypage/${note.id}`} onClick={closeOnNavigation}
                          className="note-search-result-title note-title-ellipsis"
                          title={note.title}
                          onFocus={() => selectPreview(note.id)}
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
            </div>
            {(typedQuery || showRecentNotes) && showPreview && previewNote && searchResult.length > 0 && (
              <section key={previewNote.id} aria-label="자료 미리보기" tabIndex={0}>
                <div className="note-search-preview-actions">
                  {trail.length > 0 && (
                    <button type="button" onClick={() => {
                      setPreviewPageError("");
                      setPreviewTrail((previous) => previous && { ...previous, ids: previous.ids.slice(0, -1) });
                    }}>뒤로</button>
                  )}
                  <button type="button" onClick={() => void copyNoteLink(previewNote)}>링크 복사</button>
                  <Link to={`/mypage/${previewNote.id}`} onClick={closeOnNavigation}>페이지 열기</Link>
                </div>
                <h2 className="note-search-preview-title note-title-ellipsis" title={previewNote.title}>
                  {previewNote.title}
                </h2>
                <small className="note-title-ellipsis" title={getParenPath(previewNote)}>
                  {getParenPath(previewNote)}
                </small>
                {previewPageError && <p role="alert">{previewPageError}</p>}
                <ReadOnlyNoteBody
                  content={previewNote.content}
                  noteId={previewNote.id}
                  fitPreview
                  onOpenPage={openPreviewPage}
                  getPageTitle={(id) => notesById.get(id)?.title}
                />
              </section>
            )}
          </div>
        </div>
      )}

      <form method="dialog"><button type="submit">닫기</button></form>
    {linkMessage && <p role="status">{linkMessage}</p>}
    </dialog>
  );
}
