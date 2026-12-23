import "../../auth.css";
import useWidgetNavigation from "../../hooks/useWidgetNavigation";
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
import { fetchSettings, syncWidgetTheme } from "../../api/settingsApi";
import { readRecentNote, readStartScreen } from "../../utils/startScreen";

// 회원이 선택한 시작 화면에 따라 로그인 후 이동할 경로를 결정한다.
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
  useWidgetNavigation(member?.id);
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


  // 로그인 완료 화면에서도 회원의 저장된 테마를 복원한다.
  useEffect(() => {
    if (!member) return;
    let active = true;
    fetchSettings()
      .then(({ theme }) => {
        if (!active) return;
        document.documentElement.dataset.theme = theme;
        void syncWidgetTheme(theme);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [member]);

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
      <main
        className={member && !checkingSession ? "login-screen login-screen--welcome" : "login-screen"}
        inert={Boolean(transition)}
      >
        {member && !checkingSession && <div className="login-welcome-art" aria-hidden="true" />}
        <section
          className={member ? "login-card login-welcome-card" : "login-card"}
          aria-labelledby="login-heading"
        >
          <p className="login-brand">AI Notes</p>
          <div className="login-brand">
            <AnimatedNoteLogo variant="pencil" relaxed={Boolean(member)} />
          </div>
          <h1 id="login-heading" className={member ? "login-welcome-heading" : undefined}>
            {member ? <>환영합니다, <strong>{member.nickname}</strong>님!</> : "로그인"}
          </h1>
          {!checkingSession && member && (
            <nav className="login-links login-action-row login-welcome-actions" aria-label="환영 화면 메뉴">
              <Link className="login-start-link" to="/mypage"><ActionIcon icon="notes" />내 자료 열기</Link>
              <BoardTransitionLink><ActionIcon icon="board" />게시글 목록</BoardTransitionLink>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowLogoutChoice(true)}
              >
                <ActionIcon icon="signOut" />{submitting ? "로그아웃 중…" : "로그아웃"}
              </button>
            </nav>
          )}
          {checkingSession ? (
            <p role="status">로그인 상태를 확인하는 중입니다.</p>
          ) : member ? (
            <div className="login-welcome">
              <p className="login-intro">
                AI Notes는 공부한 내용을 정리하고 복습하는 노트 서비스예요. 내 자료에서 새 노트를 만들어 시작해 보세요.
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
                  <p>빈 줄에서 /를 입력하면 표, 코드, 하위 페이지를 추가할 수 있어요.</p>
                </li>
                <li>
                  <span className="login-feature-icon">
                    <ActionIcon icon="folderAdd" />
                  </span>
                  <h2>자료 정리</h2>
                  <p>카테고리와 즐겨찾기로 정리하고, 분할 보기로 두 자료를 나란히 열어요.</p>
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
                    <ActionIcon icon="sparkles" />
                  </span>
                  <h2>AI 노트</h2>
                  <p>
                    <Link to="/mypage/settings">환경설정</Link>에서 Gemini API 키를 등록하면 요약, 퀴즈, 삽화가 있는 하위 페이지를 만들 수 있어요.
                  </p>
                </li>
                <li>
                  <span className="login-feature-icon">
                    <ActionIcon icon="pdfExport" />
                  </span>
                  <h2>PDF 내보내기</h2>
                  <p>
                    자료의 ‘PDF 내보내기’를 누르고 인쇄 창에서 ‘PDF로 저장’을 선택해요.
                  </p>
                </li>
                <li>
                  <span className="login-feature-icon">
                    <ActionIcon icon="stickyNote" />
                  </span>
                  <h2>포스트잇 위젯</h2>
                  <p>
                    Windows 위젯에 메모와 캡처를 모으고, 나중에 AI로 정리해 페이지로 저장해요.
                  </p>
                </li>
              </ul>
              <p className="login-intro"><Link to="/help">기능별 사용법 보기</Link></p>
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
          {!checkingSession && !member && (
            <nav
              className="login-links login-action-row auth-secondary-actions"
              aria-label="로그인 화면 메뉴"
            >
              <button type="button" onClick={() => navigate("/join")}>
                회원가입
              </button>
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
