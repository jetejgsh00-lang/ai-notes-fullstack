import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react"; //useRef 렌더링이 일어나도 같은값을 보관하는훅
import type { Dispatch, SetStateAction } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";

import {
  createNote,
  fetchNote,
  fetchNotes,
  trashNote,
} from "../../api/noteApi";
import type { Note } from "../../types/Note";
import ReadOnlyNoteBody from "../../components/note/ReadOnlyNoteBody";
import { readNoteBlocks } from "../../utils/noteBlocks";
import {
  fetchSearchHistory,
  type SearchHistory,
  saveSearchHistory,
  deleteSearchHistory,
} from "../../api/searchHistoryApi";

export default function NoteList() {
  const { setSidebarNotes } = useOutletContext<{
    setSidebarNotes: Dispatch<SetStateAction<Note[]>>;
  }>();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [keyword, setKeyword] = useState(""); //자료 검색
  const [recentSearches, setRecentSearches] = useState<SearchHistory[]>([]);
  const [searchScope, setSearchScope] = useState<"title" | "all">("title");
  const searchDialog = useRef<HTMLDialogElement>(null);
  const [previewNoteId, setPreviewNoteId] = useState<number | null>(null);
  const [error, setError] = useState(""); //초기값
  const [needsLogin, setNeedsLogin] = useState(false);
  const [selectingForTrash, setSelectingForTrash] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [trashing, setTrashing] = useState(false);
  const [trashError, setTrashError] = useState("");
  const [searchSort, setSearchSort] = useState<"match" | "updated">("match");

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

  const rootNotes = notes?.filter((note) => note.parentNoteId === null) ?? []; //부모없는 상위자료만 골라담음
  const query = keyword.trim().toLowerCase();

  const visibleNotes = query
    ? (notes ?? []).filter((note) => {
        if (note.title.toLowerCase().includes(query)) return true;
        if (searchScope === "title") return false;

        return readNoteBlocks(note.content, String(note.id)).some((block) => {
          switch (block.type) {
            case "TEXT":
            case "HEADING":
              return block.text.toLowerCase().includes(query);
            case "TABLE":
              return block.cells.some((row) =>
                row.some((cell) => cell.toLowerCase().includes(query)),
              );
            case "PAGE":
              return false;
          }
        });
      })
    : rootNotes;
  //검색 정렬
  const searchResult = [...visibleNotes].sort((a, b) => {
    if (searchSort === "match") {
      const aMatchesTitle = a.title.toLowerCase().includes(query);
      const bMatchesTitle = b.title.toLowerCase().includes(query);

      if (aMatchesTitle !== bMatchesTitle) {
        return Number(bMatchesTitle) - Number(aMatchesTitle);
      }
    }
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const previewNote = visibleNotes.find((note) => note.id === previewNoteId); //자료 미리보기 찾음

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
    if (!selectingForTrash || trashing || creating || selectedIds.length === 0) return;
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
  //검색창을 여는 함수
  async function handleOpenSearch() {
    searchDialog.current?.showModal();

    try {
      setRecentSearches(await fetchSearchHistory());
    } catch {
      setRecentSearches([]);
    }
  }

  async function handleSaveSearch() {
    const term = keyword.trim();
    if (!term) return;

    try {
      await saveSearchHistory(term);
      setRecentSearches(await fetchSearchHistory());
    } catch {}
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
        if (block.type === "IMAGE") return [];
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
    <main>
      <h1>내 자료</h1>
      <div className="note-list-actions">
        <button
          type="button"
          onClick={handleCreateNote}
          disabled={creating || trashing}
        >
          {creating ? "자료 만드는 중…" : "새 자료 작성"}
        </button>
        <button type="button" onClick={handleOpenSearch}>
          자료 검색
        </button>
        {rootNotes.length > 0 && !needsLogin && (
          selectingForTrash ? (
            <>
              <button
                type="button"
                onClick={handleTrashSelected}
                disabled={selectedIds.length === 0 || trashing || creating}
              >
                {trashing ? "휴지통으로 보내는 중…" : "선택한 자료 삭제"}
              </button>
              <button
                type="button"
                disabled={trashing}
                onClick={() => {
                  setSelectingForTrash(false);
                  setSelectedIds([]);
                  setTrashError("");
                }}
              >
                취소
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={creating}
              onClick={() => {
                setTrashError("");
                setSelectingForTrash(true);
              }}
            >
              선택 삭제
            </button>
          )
        )}
      </div>

      <dialog ref={searchDialog} aria-label="자료 검색">
        <label htmlFor="note-search">자료 제목 검색</label>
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

        {!query && recentSearches.length > 0 && (
          <section aria-label="최근 검색어">
            <h2>최근 검색어</h2>
            <ul>
              {Object.entries(groups).map(([label, entries]) => {
                if (entries.length === 0) return null;

                return (
                  <div key={label}>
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
                  </div>
                );
              })}
            </ul>
          </section>
        )}
        {query &&
          (visibleNotes.length > 0 ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 20,
              }}
            >
              <ul aria-label="검색 결과">
                {searchResult.map((note) => (
                  <li
                    key={note.id}
                    onMouseEnter={() => setPreviewNoteId(note.id)}
                  >
                    <Link
                      to={`/mypage/${note.id}`}
                      onFocus={() => setPreviewNoteId(note.id)}
                    >
                      {note.title}
                    </Link>
                    <small style={{ display: "block" }}>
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
              <section aria-label="자료 미리보기">
                {previewNote ? (
                  <>
                    <h2>{previewNote.title}</h2>
                    <ReadOnlyNoteBody
                      content={previewNote.content}
                      noteId={previewNote.id}
                    />
                  </>
                ) : (
                  <p>검색 결과에 마우스를 올리면 본문이 표시됩니다.</p>
                )}
              </section>
            </div>
          ) : (
            <p>검색 결과가 없습니다.</p>
          ))}

        <button type="button" onClick={() => searchDialog.current?.close()}>
          닫기
        </button>
      </dialog>

      {createError && <p role="alert">{createError}</p>}
      {trashError && <p role="alert">{trashError}</p>}


      {needsLogin ? (
        <p>
          내 자료를 보려면 <Link to="/login">로그인 </Link> 해 주세요.{" "}
        </p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : notes === null ? (
        <p role="status">자료를 불러오는중...</p>
      ) : rootNotes.length === 0 ? (
        <p>저장된 자료가 없습니다.</p>
      ) : (
        <ul>
          {rootNotes.map((note) => {
            return (
              //부모페이지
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
                <Link to={`/mypage/${note.id}`}>{note.title}</Link>
                {" • "}수정일 {note.updatedAt.slice(0, 10)}
              </li>
            );
          })}
        </ul>
      )}
      <Link to="/posts">공용 게시판</Link>


    </main>
  );
}
