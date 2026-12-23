import "../../auth.css";
import AuthLogoTransition from "../../components/AuthLogoTransition";
import { isAxiosError } from "axios";
import AnimatedNoteLogo from "../../components/AnimatedNoteLogo";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { register } from "../../api/memberApi";

// 회원가입 입력을 받아 계정을 등록한다.
export default function Join() {
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");

  // 회원가입 양식을 검사하고 등록 결과를 화면에 표시한다.
  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const values = new FormData(event.currentTarget);
    const password = String(values.get("password"));
    if (new TextEncoder().encode(password).byteLength > 72) {
      setError("비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.");
      return;
    }
    setSubmitting(true);
    setError("");

    try {
      await register({
        loginId: String(values.get("loginId")).trim(),
        email: String(values.get("email")).trim(),
        password,
        nickname: String(values.get("nickname")).trim(),
      });
      setJoined(true);
    } catch (cause) {
      setError(isAxiosError(cause) && cause.response?.status === 409
        ? "이미 사용 중인 아이디 또는 이메일입니다."
        : "회원가입에 실패했습니다. 입력한 정보를 확인해 주세요.");
    } finally {
      setSubmitting(false);
    }
  }

  const transition = (submitting || joined) ? (
      <AuthLogoTransition
        label={joined ? "회원가입 완료" : "회원가입 중"}
        pending={!joined}
        onComplete={() => navigate("/login", { replace: true, state: { joined: true } })}
      />
  ) : null;

  return (
    <>
      {transition}
      <main className="login-screen" inert={Boolean(transition)}>
        <section className="login-card" aria-labelledby="join-heading">
          <p className="login-brand">AI Notes</p>
          <div className="login-brand"><AnimatedNoteLogo variant="pencil" /></div>
          <h1 id="join-heading">회원가입</h1>
          <form className="login-form" onSubmit={handleJoin}>
            <label htmlFor="join-id">아이디</label>
            <input id="join-id" name="loginId" autoComplete="username" maxLength={50} pattern=".*\S.*" required />
            <label htmlFor="join-email">이메일</label>
            <input id="join-email" name="email" type="email" autoComplete="email" maxLength={255} required />
            <label htmlFor="join-password">비밀번호</label>
            <input id="join-password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required />
            <label htmlFor="join-nickname">닉네임</label>
            <input id="join-nickname" name="nickname" autoComplete="nickname" maxLength={50} pattern=".*\S.*" required />
            {error && <p className="login-error" role="alert">{error}</p>}
            <button type="submit" className="auth-primary-submit" disabled={submitting}>
              {submitting ? "가입 중…" : "회원가입"}
            </button>
          </form>
          <nav className="login-links login-action-row auth-secondary-actions" aria-label="회원가입 화면 메뉴">
            <Link to="/login">로그인</Link>
            <Link to="/posts">게시글 목록</Link>
          </nav>
        </section>
      </main>
    </>
  );
}
