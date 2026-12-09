import { ActionIcon } from "../../components/IconButton";
import { boardRooms, findBoardRoom } from "../../utils/boardRooms";
import { useEffect, useState } from "react";
import { Link, useLocation, useOutletContext, useSearchParams } from "react-router-dom";
import { fetchPost } from "../../api/postApi";
import type { Post } from "../../api/postApi";
import { getCurrentMember } from "../../api/memberApi";
import PostHashtags from "./PostHashtags";
import { getPostHashtags } from "../../utils/postHashtags";
import "../../App.css";

const POSTS_PER_PAGE = 10;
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

// 날짜는 작성일이 같은 글을 찾고, 다른 기준은 검색어가 포함된 글을 찾는다.
function matchesPost(post: Post, field: SearchField, query: string) {
  if (!query) return true;
  const values = {
    title: post.title,
    content: post.content,
    author: post.authorNickname ?? "",
    date: post.createdAt?.slice(0, 10) ?? "",
    hashtag: getPostHashtags(post.category).map((tag) => `#${tag}`).join(" "),
  };
  if (field === "date") return values.date === query;
  const candidates = field === "all" ? Object.values(values) : [values[field]];
  return candidates.some((value) => value.toLowerCase().includes(query)) ||
    ((field === "hashtag" || field === "all") &&
      values.hashtag.toLowerCase().includes(query.replace(/\s+/g, "_")));
}

// 게시판 글을 검색하고 페이지 단위로 보여준다.
export default function PostList() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { signedIn } = useOutletContext<{ signedIn: boolean | null }>();
  const { state } = useLocation();
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [myId, setMyId] = useState<number | null>(null); //내글 표기
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    fetchPost(controller.signal)
      .then(setPosts)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });

    return () => controller.abort();
  }, []);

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
  const searchField = getSearchField(searchParams.get("field"));
  const keyword = searchParams.get("q") ?? "";
  // URL의 room 값으로 현재 보고 있는 방을 정한다.
  const room = findBoardRoom(searchParams.get("room"));
  const query = keyword.trim().toLowerCase();
  const matchingPosts = (posts ?? []).filter((post) =>
    (!room || (post.roomId ?? "free") === room.id) &&
    matchesPost(post, searchField, query),
  );
  const pageCount = Math.max(1, Math.ceil(matchingPosts.length / POSTS_PER_PAGE));
  const requestedPage = Number(searchParams.get("page"));
  const page = Number.isSafeInteger(requestedPage)
    ? Math.min(Math.max(1, requestedPage), pageCount)
    : 1;
  const firstPage = Math.max(1, Math.min(page - 2, pageCount - PAGE_LINK_COUNT + 1));
  const pageNumbers = Array.from(
    { length: Math.min(PAGE_LINK_COUNT, pageCount) },
    (_, index) => firstPage + index,
  );
  // 방과 검색어로 거른 게시글을 한 페이지에 10개씩 보여준다.
  const pageStart = (page - 1) * POSTS_PER_PAGE;
  const visiblePosts = matchingPosts.slice(pageStart, pageStart + POSTS_PER_PAGE);

  // 방을 바꿀 때 검색 조건은 유지하고 페이지 번호만 초기화한다.
  function roomLink(roomId?: string) {
    const params = new URLSearchParams(searchParams);
    if (roomId) params.set("room", roomId);
    else params.delete("room");
    params.delete("page");
    return { pathname: "/posts", search: params.toString() };
  }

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
        {failed ? (
          <p role="alert">게시글을 불러오지 못했습니다.</p>
        ) : posts === null ? (
          <p role="status">게시글을 불러오는 중입니다.</p>
        ) : matchingPosts.length === 0 ? (
          <p>{query ? "검색 결과가 없습니다." : "등록된 게시글이 없습니다."}</p>
        ) : (
          <ul className="post-titles">
            {visiblePosts.map((post) => (
              <li key={post.id}>
                <Link to={`/posts/${post.id}`}>{post.title}</Link>
                <div className="post-meta">
                  {!room && <span className="board-room-label">{findBoardRoom(post.roomId ?? "free")?.name}</span>}
                  {post.authorNickname && <span>{post.authorNickname}</span>}
                  <PostHashtags category={post.category} />
                  {post.createdAt && (
                    <time dateTime={post.createdAt}>{post.createdAt.slice(0, 10)}</time>
                  )}
                  {myId !== null && myId === post.userId && <small>내 글</small>}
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
