import BoardTransitionLink from "../../components/BoardTransitionLink";
import AuthLogoTransition from "../../components/AuthLogoTransition";
import AnimatedNoteLogo from "../../components/AnimatedNoteLogo";
import { isAxiosError } from "axios";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  getCurrentMember,
  login,
  logout,
  linkWidgetAccount,
} from "../../api/memberApi";
import { lockWidgetAccount, type Member } from "../../api/memberApi";
import WidgetLogoutDialog from "../../components/WidgetLogoutDialog";
import { ActionIcon } from "../../components/IconButton";
import { fetchNote } from "../../api/noteApi";
import { readRecentNote, readStartScreen } from "../../utils/startScreen";
import "../../App.css";

async function resolveStartPath(memberId: number) {
  const screen = readStartScreen(memberId);
  if (screen === "welcome") return null;
  if (screen === "notes") return "/mypage";

  const noteId = readRecentNote(memberId);
  if (noteId) {
    try {
      await fetchNote(noteId, AbortSignal.timeout(3000));
      return `/mypage/${noteId}`;
    } catch {
      // 최근 노트를 열 수 없으면 내 자료로 이동한다.
    }
  }
  return "/mypage";
}

// 로그인과 로그인 완료 화면을 처리한다.
function Login() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const [member, setMember] = useState<Member | null>(null);
  const [signedInMember, setSignedInMember] = useState<Member | null>(null);
  const [startPath, setStartPath] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [showLogoutChoice, setShowLogoutChoice] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    getCurrentMember(controller.signal)
      .then(setMember)
      .catch((cause: unknown) => {
        if (
          !controller.signal.aborted &&
          !(isAxiosError(cause) && cause.response?.status === 401)
        ) {
          setError("로그인 상태를 확인할 수 없습니다.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setCheckingSession(false);
      });

    return () => controller.abort();
  }, []);

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const formElement = event.currentTarget;
    const values = new FormData(formElement);
    setSubmitting(true);
    setError("");

    try {
      await login(
        String(values.get("loginId")).trim(),
        String(values.get("password")),
      );
      try {
        //위젯이 실행 중일 때 다른 계정으로 로그인하면, 열린 메모의 저장을 마친 뒤 그 계정의 메모를 불러옴
        await linkWidgetAccount();
      } catch (error) {
        //위젯을 사용할수 없어도 웹로그인 진행
        console.warn("포스트잇 계정을 전환하지 못했어요.", error);
      }
      formElement.reset();
      const signedIn = await getCurrentMember();
      setStartPath(await resolveStartPath(signedIn.id));
      setSignedInMember(signedIn);
    } catch (cause) {
      setError(
        isAxiosError(cause) && cause.response?.status === 401
          ? "아이디 또는 비밀번호가 올바르지 않습니다."
          : "로그인 요청을 완료하지 못했습니다. 다시 시도해 주세요.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout(choice: "keep" | "hide") {
    if (submitting) return;

    setShowLogoutChoice(false);
    setSubmitting(true);
    setError("");

    try {
      //전환 코드를 받으려면 웹 로그인 세션이 살아있어야함
      if (choice === "hide") await lockWidgetAccount();
      await logout();
      setMember(null);
    } catch {
      setError("로그아웃하지 못했습니다. 메모장 상태를 확인해 주세요.");
    } finally {
      setSubmitting(false);
    }
  }

  const transition =
    checkingSession || (!member && submitting) || signedInMember ? (
      <AuthLogoTransition
        label={
          signedInMember
            ? "로그인 완료"
            : checkingSession
              ? "로그인 상태 확인 중"
              : "로그인 중"
        }
        pending={!signedInMember}
        onComplete={
          signedInMember
            ? () => {
                setMember(signedInMember);
                setSignedInMember(null);
                if (startPath) navigate(startPath, { replace: true });
              }
            : undefined
        }
      />
    ) : null;

  return (
    <>
      {transition}
      <main className="login-screen" inert={Boolean(transition)}>
        <section
          className={member ? "login-card login-welcome-card" : "login-card"}
          aria-labelledby="login-heading"
        >
          <p className="login-brand">AI Notes</p>
          <div className="login-brand">
            <AnimatedNoteLogo variant="pencil" relaxed={Boolean(member)} />
          </div>
          <h1 id="login-heading">
            {member ? `환영합니다, ${member.nickname}님!` : "로그인"}
          </h1>
          {checkingSession ? (
            <p role="status">로그인 상태를 확인하는 중입니다.</p>
          ) : member ? (
            <div className="login-welcome">
              <p className="login-intro">
                AI Notes는 공부한 내용과 자료를 한곳에 정리하는 노트 서비스예요.
              </p>
              <ul
                className="login-feature-list"
                aria-label="AI Notes에서 할 수 있는 일"
              >
                <li>
                  <span className="login-feature-icon">
                    <ActionIcon icon="newNote" />
                  </span>
                  <h2>자료 작성</h2>
                  <p>텍스트, 표, 이미지를 넣어 나만의 노트를 만들어요.</p>
                </li>
                <li>
                  <span className="login-feature-icon">
                    <ActionIcon icon="folderAdd" />
                  </span>
                  <h2>자료 정리</h2>
                  <p>카테고리로 분류하고 자주 보는 자료는 즐겨찾기에 담아요.</p>
                </li>
                <li>
                  <span className="login-feature-icon">
                    <ActionIcon icon="board" />
                  </span>
                  <h2>자료 공유</h2>
                  <p>
                    정리한 자료를 공용 게시판에 올리고 댓글로 이야기를 나눠요.
                  </p>
                </li>
                <li>
                  <span className="login-feature-icon">
                    <ActionIcon icon="notes" />
                  </span>
                  <h2>AI 요약</h2>
                  <p>
                    환경설정에서 Gemini API 키를 등록하면 노트의 핵심 내용을
                    요약할 수 있어요.
                  </p>
                </li>
                <li>
                  <span className="login-feature-icon">
                    <ActionIcon icon="publish" />
                  </span>
                  <h2>PDF 내보내기</h2>
                  <p>
                    자료 화면에서 ‘PDF 내보내기’를 눌러 노트를 PDF 파일로
                    저장해요.
                  </p>
                </li>
                <li>
                  <span className="login-feature-icon">
                    <ActionIcon icon="stickyNote" />
                  </span>
                  <h2>포스트잇 위젯</h2>
                  <p>
                    환경설정에서 ‘포스트잇 사용’을 켜면, 자료에서 선택한 글을
                    Windows 바탕화면 포스트잇으로 보낼 수 있어요.
                  </p>
                </li>
              </ul>
            </div>
          ) : (
            <form className="login-form" onSubmit={handleLogin}>
              {state?.joined && (
                <p role="status">가입이 완료되었습니다. 로그인해 주세요.</p>
              )}
              <label htmlFor="login-id">아이디</label>
              <input
                id="login-id"
                name="loginId"
                autoComplete="username"
                maxLength={50}
                required
              />
              <label htmlFor="password">비밀번호</label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
              {error && (
                <p className="login-error" role="alert">
                  {error}
                </p>
              )}
              <button
                type="submit"
                className="auth-primary-submit"
                disabled={submitting}
              >
                {submitting ? "로그인 중…" : "로그인"}
              </button>
            </form>
          )}
          {member && error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}
          {!checkingSession && (
            <nav
              className={
                member
                  ? "login-links login-action-row"
                  : "login-links login-action-row auth-secondary-actions"
              }
              aria-label="로그인 화면 메뉴"
            >
              {member && (
                <Link className="login-start-link" to="/mypage">
                  내 자료 열기
                </Link>
              )}
              {member ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowLogoutChoice(true)}
                >
                  {submitting ? "로그아웃 중…" : "로그아웃"}
                </button>
              ) : (
                <>
                  <button type="button" onClick={() => navigate("/join")}>
                    회원가입
                  </button>
                </>
              )}
              <BoardTransitionLink>게시글 목록</BoardTransitionLink>
            </nav>
          )}
        </section>
      </main>
      {/* return의 JSX */}
      {showLogoutChoice && (
        <WidgetLogoutDialog
          onChoose={(choice) => void handleLogout(choice)}
          onCancel={() => setShowLogoutChoice(false)}
        />
      )}
    </>
  );
}

export default Login;
