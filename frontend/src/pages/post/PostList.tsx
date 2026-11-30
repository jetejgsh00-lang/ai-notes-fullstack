import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchPost } from "../../api/postApi";
import type { Post } from "../../api/postApi";
import { getCurrentMember } from "../../api/memberApi";
import "../../App.css";

export default function PostList() {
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
  return (
    <main className="login-screen">
      <section className="login-card post-list" aria-labelledby="posts-heading">
        <p className="login-brand">AI Notes</p>
        <h1 id="posts-heading">게시글 목록</h1>
        <Link to="/posts/write">글쓰기</Link>
        {failed ? (
          <p role="alert">게시글을 불러오지 못했습니다.</p>
        ) : posts === null ? (
          <p role="status">게시글을 불러오는 중입니다.</p>
        ) : posts.length === 0 ? (
          <p>등록된 게시글이 없습니다.</p>
        ) : (
          <ul className="post-titles">
            {posts.map((post) => (
              <li key={post.id}>
                <Link to={`/posts/${post.id}`}>{post.title}</Link>
                {myId !== null && myId === post.userId && <small>내 글</small>}
              </li>
            ))}
          </ul>
        )}
        <nav>
          <Link to="/mypage">내 자료</Link>
        </nav>
      </section>
    </main>
  );
}
