import AnimatedNoteLogo from "../../components/AnimatedNoteLogo";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { register } from "../../api/memberApi";
import "../../App.css";

export default function Join() {
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const values = new FormData(event.currentTarget);
    setSubmitting(true);
    setError("");

    try {
      await register({
        loginId: String(values.get("loginId")).trim(),
        email: String(values.get("email")).trim(),
        password: String(values.get("password")),
        nickname: String(values.get("nickname")).trim(),
      });
      navigate("/login", { replace: true, state: { joined: true } });
    } catch {
      setError("회원가입에 실패했습니다. 입력한 정보를 확인해 주세요.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="login-screen">
      <section className="login-card" aria-labelledby="join-heading">
        <p className="login-brand">AI Notes</p>
        <div className="login-brand"><AnimatedNoteLogo /></div>
        <h1 id="join-heading">회원가입</h1>
        <form className="login-form" onSubmit={handleJoin}>
          <label htmlFor="join-id">아이디</label>
          <input id="join-id" name="loginId" autoComplete="username" maxLength={50} pattern=".*\S.*" required />
          <label htmlFor="join-email">이메일</label>
          <input id="join-email" name="email" type="email" autoComplete="email" maxLength={255} required />
          <label htmlFor="join-password">비밀번호</label>
          <input id="join-password" name="password" type="password" autoComplete="new-password" required />
          <label htmlFor="join-nickname">닉네임</label>
          <input id="join-nickname" name="nickname" autoComplete="nickname" maxLength={50} pattern=".*\S.*" required />
          {error && <p className="login-error" role="alert">{error}</p>}
          <button type="submit" disabled={submitting}>{submitting ? "가입 중…" : "회원가입"}</button>
        </form>
        <nav className="login-links" aria-label="회원가입 화면 메뉴">
          <Link to="/login">로그인</Link>
          <Link to="/posts">게시글 목록</Link>
        </nav>
      </section>
    </main>
  );
}
