import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { fetchPost } from "../../api/postApi";
import type { Post } from "../../api/postApi";
import { getCurrentMember } from "../../api/memberApi";
import "../../App.css";

const POSTS_PER_PAGE = 10;
const PAGE_LINK_COUNT = 5;

export default function PostList() {
  const [searchParams, setSearchParams] = useSearchParams();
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
  const keyword = searchParams.get("q") ?? "";
  const category = searchParams.get("category");
  const categories = [...new Set(
    (posts ?? []).flatMap((post) => post.category ? [post.category] : []),
  )].sort((a, b) => a.localeCompare(b));
  const query = keyword.trim().toLowerCase();
  const matchingPosts = (posts ?? []).filter((post) =>
    (category === null || (post.category ?? "") === category) &&
    [post.title, post.content, post.authorNickname ?? ""].some((value) =>
      value.toLowerCase().includes(query),
    ),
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
  const pageStart = (page - 1) * POSTS_PER_PAGE;
  const visiblePosts = matchingPosts.slice(pageStart, pageStart + POSTS_PER_PAGE);

  function pageLink(pageNumber: number) {
    const params = new URLSearchParams(searchParams);
    params.set("page", String(pageNumber));
    return { search: `?${params.toString()}` };
  }

  return (
    <main className="login-screen">
      <section className="login-card post-list" aria-labelledby="posts-heading">
        <p className="login-brand">AI Notes</p>
        <h1 id="posts-heading">게시글 목록</h1>
        <Link to="/posts/write">글쓰기</Link>
        <div className="post-search">
          <label htmlFor="post-search">게시글 검색</label>
          <input
            id="post-search"
            type="search"
            value={keyword}
            placeholder="제목, 본문, 작성자"
            onChange={(event) => {
              const params = new URLSearchParams(searchParams);
              const value = event.currentTarget.value;
              if (value) params.set("q", value);
              else params.delete("q");
              params.delete("page");
              setSearchParams(params, { replace: true });
            }}
          />
          <label htmlFor="post-category-filter">카테고리</label>
          <select
            id="post-category-filter"
            value={category === null ? "all" : category === "" ? "none" : `name:${category}`}
            onChange={(event) => {
              const params = new URLSearchParams(searchParams);
              const value = event.currentTarget.value;
              if (value === "all") params.delete("category");
              else params.set("category", value === "none" ? "" : value.slice(5));
              params.delete("page");
              setSearchParams(params);
            }}
          >
            <option value="all">전체</option>
            <option value="none">미분류</option>
            {categories.map((name) => <option key={name} value={`name:${name}`}>{name}</option>)}
            {category && !categories.includes(category) && (
              <option value={`name:${category}`}>{category}</option>
            )}
          </select>
        </div>
        {failed ? (
          <p role="alert">게시글을 불러오지 못했습니다.</p>
        ) : posts === null ? (
          <p role="status">게시글을 불러오는 중입니다.</p>
        ) : matchingPosts.length === 0 ? (
          <p>{query || category !== null ? "검색 결과가 없습니다." : "등록된 게시글이 없습니다."}</p>
        ) : (
          <ul className="post-titles">
            {visiblePosts.map((post) => (
              <li key={post.id}>
                <Link to={`/posts/${post.id}`}>{post.title}</Link>
                <div className="post-meta">
                  {post.category && <span>{post.category}</span>}
                  {post.authorNickname && <span>{post.authorNickname}</span>}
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
        <nav>
          <Link to="/mypage">내 자료</Link>
        </nav>
      </section>
    </main>
  );
}
