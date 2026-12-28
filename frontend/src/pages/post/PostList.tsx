import "../../board.css";
import { ActionIcon } from "../../components/IconButton";
import { boardRooms, findBoardRoom } from "../../utils/boardRooms";
import { useEffect, useState } from "react";
import { Link, useLocation, useOutletContext, useSearchParams } from "react-router-dom";
import { fetchPost } from "../../api/postApi";
import type { PostPage } from "../../api/postApi";
import { getCurrentMember } from "../../api/memberApi";
import PostHashtags from "./PostHashtags";
import LoadingState from "../../components/LoadingState";

const PAGE_LINK_COUNT = 5;

const SEARCH_FIELDS = {
  all: { label: "전체", placeholder: "제목, 본문, 작성자, 날짜, 해시태그" },
  title: { label: "제목", placeholder: "제목을 입력하세요" },
  content: { label: "본문", placeholder: "본문 내용을 입력하세요" },
  author: { label: "작성자", placeholder: "작성자 이름을 입력하세요" },
  date: { label: "날짜", placeholder: "" },
  hashtag: { label: "해시태그", placeholder: "예: #공부" },
} as const;
type SearchField = keyof typeof SEARCH_FIELDS;

function getSearchField(value: string | null): SearchField {
  return value && Object.hasOwn(SEARCH_FIELDS, value) ? value as SearchField : "all";
}

// 게시판 글을 검색하고 페이지 단위로 보여준다.
export default function PostList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { signedIn } = useOutletContext<{ signedIn: boolean | null }>();
  const { state } = useLocation();
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [myId, setMyId] = useState<number | null>(null); //내글 표기
  const [result, setResult] = useState<{ key: string; data: PostPage | null }>();
  const searchField = getSearchField(searchParams.get("field"));
  const keyword = searchParams.get("q") ?? "";
  const room = findBoardRoom(searchParams.get("room"));
  const roomId = room?.id;
  const query = keyword.trim();
  const pageParam = Number(searchParams.get("page"));
  const requestedPage = Number.isSafeInteger(pageParam)
    ? Math.min(Math.max(1, pageParam), 2_147_483_647)
    : 1;
  const requestKey = JSON.stringify([requestedPage, roomId, searchField, query]);

  useEffect(() => {
    const controller = new AbortController();

    // 입력 중 연속 요청을 줄이고, 조건이 바뀌면 이전 응답을 버린다.
    const timer = window.setTimeout(() => {
      fetchPost({ page: requestedPage, room: roomId, field: searchField, q: query }, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setResult({ key: requestKey, data });
        })
        .catch(() => {
          if (!controller.signal.aborted) setResult({ key: requestKey, data: null });
        });
    }, query ? 250 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [requestedPage, roomId, searchField, query, requestKey]);

  useEffect(() => {
    const controller = new AbortController();

    getCurrentMember(controller.signal)
      .then((member) => {
        if (!controller.signal.aborted) setMyId(member.id);
      })
      .catch(() => {
        if (!controller.signal.aborted) setMyId(null);
      });
    return () => controller.abort();
  }, []);
  const currentResult = result?.key === requestKey ? result : undefined;
  const page = currentResult?.data?.page ?? 1;
  const pageCount = currentResult?.data?.totalPages ?? 1;
  const visiblePosts = currentResult?.data?.items ?? [];
  const firstPage = Math.max(1, Math.min(page - 2, pageCount - PAGE_LINK_COUNT + 1));
  const pageNumbers = Array.from(
    { length: Math.min(PAGE_LINK_COUNT, pageCount) },
    (_, index) => firstPage + index,
  );
  // 방을 바꿀 때 검색 조건은 유지하고 페이지 번호만 초기화한다.
  function roomLink(roomId?: string) {
    const params = new URLSearchParams(searchParams);
    if (roomId) params.set("room", roomId);
    else params.delete("room");
    params.delete("page");
    return { pathname: "/posts", search: params.toString() };
  }

  // 검색 조건을 유지한 채 다른 결과 페이지로 이동할 주소를 만든다.
  function pageLink(pageNumber: number) {
    const params = new URLSearchParams(searchParams);
    params.set("page", String(pageNumber));
    return { search: `?${params.toString()}` };
  }

  return (
    <main className="login-screen">
      <section className="login-card post-list" aria-labelledby="posts-heading">
        <h1 id="posts-heading" className="feature-page-title"><ActionIcon icon={room?.icon ?? "board"} />{room?.name ?? "게시글 목록"}</h1>
        <nav className="board-room-tabs" aria-label="게시판 방">
          <Link to={roomLink()} aria-current={!room ? "page" : undefined}>전체</Link>
          {boardRooms.map((boardRoom) => (
            <Link key={boardRoom.id} to={roomLink(boardRoom.id)}
              aria-current={room?.id === boardRoom.id ? "page" : undefined}>
              {boardRoom.name}
            </Link>
          ))}
        </nav>
        {room && <p className="board-room-description">{room.description}</p>}
        <div className="post-list-toolbar">
          <div className="post-search">
            <label htmlFor="post-search">게시글 검색</label>
            <select aria-label="게시글 검색 기준" value={searchField} onChange={(event) => {
              const field = getSearchField(event.currentTarget.value);
              const params = new URLSearchParams(searchParams);
              if (field === "all") params.delete("field");
              else params.set("field", field);
              if (field === "date" || searchField === "date") params.delete("q");
              params.delete("page");
              setSearchParams(params, { replace: true });
            }}>
              {Object.entries(SEARCH_FIELDS).map(([field, option]) => (
                <option key={field} value={field}>{option.label}</option>
              ))}
            </select>
            <input
              id="post-search"
              type={searchField === "date" ? "date" : "search"}
              value={keyword}
              placeholder={SEARCH_FIELDS[searchField].placeholder}
              onChange={(event) => {
                const params = new URLSearchParams(searchParams);
                const value = event.currentTarget.value;
                if (value) params.set("q", value);
                else params.delete("q");
                params.delete("page");
                setSearchParams(params, { replace: true });
              }}
            />
          </div>
          {signedIn ? (
            <Link className="feature-action feature-action-primary" to={room ? `/posts/write?room=${room.id}` : "/posts/write"}><ActionIcon icon="newNote" />글쓰기</Link>
          ) : (
            <button className="feature-action feature-action-primary" type="button" disabled={signedIn === null}
              onClick={() => setShowLoginPrompt(true)}>
              <ActionIcon icon="newNote" />글쓰기
            </button>
          )}
        </div>
        {signedIn === false && (showLoginPrompt || state?.postLoginRequired) && (
          <div className="board-login-notice">
            <p role="status">게시글을 작성하려면 먼저 로그인해 주세요.</p>
            <Link className="access-action access-primary" to="/login">로그인</Link>
          </div>
        )}
        {!currentResult ? (
          <LoadingState label="게시글을 불러오는 중…" />
        ) : currentResult.data === null ? (
          <p role="alert">게시글을 불러오지 못했습니다.</p>
        ) : visiblePosts.length === 0 ? (
          <div className="empty-state">
            <ActionIcon icon={query ? "search" : room?.icon ?? "board"} />
            <p role="status">{query ? "검색 결과가 없어요." : "아직 등록된 게시글이 없어요."}</p>
            {query ? (
              <Link to={room ? `/posts?room=${room.id}` : "/posts"}>검색 조건 지우기</Link>
            ) : signedIn ? (
              <Link to={room ? `/posts/write?room=${room.id}` : "/posts/write"}>첫 글 작성하기</Link>
            ) : signedIn === false && (
              <Link to="/login">로그인</Link>
            )}
          </div>
        ) : (
          <ul className="post-titles">
            {visiblePosts.map((post) => (
              <li key={post.id}>
                <Link to={`/posts/${post.id}`}>{post.title}</Link>
                <div className="post-meta">
                  {!room && <span className="board-room-label">{findBoardRoom(post.roomId ?? "free")?.name}</span>}
                  {post.authorNickname && <span className="post-author">{post.authorNickname}</span>}
                  {myId !== null && myId === post.userId && <small>내 글</small>}
                  <PostHashtags category={post.category} />
                  {post.createdAt && (
                    <time dateTime={post.createdAt}>{post.createdAt.slice(0, 10)}</time>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {pageCount > 1 && (
          <nav className="post-pagination" aria-label="게시판 페이지">
            {page > 1 && <Link to={pageLink(page - 1)}>이전</Link>}
            {pageNumbers.map((number) => (
              <Link
                key={number}
                to={pageLink(number)}
                aria-current={number === page ? "page" : undefined}
              >
                {number}
              </Link>
            ))}
            {page < pageCount && <Link to={pageLink(page + 1)}>다음</Link>}
          </nav>
        )}
      </section>
    </main>
  );
}
