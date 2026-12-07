import { fetchSettings, saveSettings } from "../../api/settingsApi";
import { ActionIcon } from "../../components/IconButton";
import AnimatedNoteLogo from "../../components/AnimatedNoteLogo";
import type { UserSettings } from "../../types/UserSettings";
import { useEffect, useState } from "react";
import {
  fetchGeminiKeyStatus,
  saveGeminiKey,
  deleteGeminiKey,
} from "../../api/aiKeyApi"; //ai키설정
import type { FormEvent } from "react";
import { useOutletContext } from "react-router-dom";
import { readEnterToSend, saveEnterToSend } from "../../utils/aiPreferences";
import { parseStartScreen, readStartScreen, saveStartScreen, type StartScreen } from "../../utils/startScreen";

export default function Settings() {
  const { memberId } = useOutletContext<{ memberId?: number | null }>();
  const [shortcutError, setShortcutError] = useState("");
  const [savedEnterToSend, setSavedEnterToSend] = useState<boolean | null>(null);
  const enterToSend = savedEnterToSend ?? (memberId != null && readEnterToSend(memberId));
  const [draftStartScreen, setDraftStartScreen] = useState<StartScreen | null>(null);
  const startScreen = draftStartScreen ?? (memberId == null ? "welcome" : readStartScreen(memberId));
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [theme, setTheme] = useState<UserSettings["theme"]>("light");
  const [splitSide, setSplitSide] = useState<"left" | "right">(() =>
    localStorage.getItem("ai-notes-split-side") === "left" ? "left" : "right",
  );
  //포스트잇 사용
  const [stickyNoteEnabled, setStickyNoteEnabled] = useState(
    () => localStorage.getItem("ai-notes-sticky-enabled") !== "false",
  );
  //환경설정중 포스트잇 체크못하게, 실패면 이유설명
  const [stickyBusy, setStickyBusy] = useState(false);
  const [stickyError, setStickyError] = useState("");
  const [stickyOffline, setStickyOffline] = useState(false);

  useEffect(() => {
    if (stickyBusy) return;
    const controller = new AbortController();

    // 트레이에서 창을 열거나 숨긴 상태를 설정에 반영한다.
    async function refreshStickyVisibility() {
      try {
        const response = await fetch("http://127.0.0.1:43927/memo/visibility", {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(2000)]),
        });
        if (!response.ok) return;
        const { visible } = await response.json();
        if (!controller.signal.aborted && typeof visible === "boolean") {
          setStickyNoteEnabled(visible);
          setStickyOffline(false);
          if (visible) setStickyError("");
        }
      } catch {
        if (!controller.signal.aborted) {
          setStickyOffline(true);
          setStickyNoteEnabled(false);
        }
      }
    }

    function refreshWhileVisible() {
      if (document.visibilityState === "visible") void refreshStickyVisibility();
    }

    refreshWhileVisible();
    const interval = window.setInterval(refreshWhileVisible, 3000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [stickyBusy]);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  //ai 키설정
  const [geminiRegistered, setGeminiRegistered] = useState<boolean | null>(
    null,
  );
  const [geminiStatusError, setGeminiStatusError] = useState("");
  //ai키 등록폼
  const [savingGeminiKey, setSavingGeminiKey] = useState(false);
  const [geminiSaveError, setGeminiSaveError] = useState("");
  //ai키 삭제
  const [deletingGeminiKey, setDeletingGeminiKey] = useState(false);
  const geminiKeyBusy = savingGeminiKey || deletingGeminiKey;

  useEffect(() => {
    //ai
    const controller = new AbortController();

    fetchGeminiKeyStatus(controller.signal)
      .then(({ registered }) => {
        if (!controller.signal.aborted) setGeminiRegistered(registered);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setGeminiStatusError("Gemini 키 등록 상태를 불러오지 못했습니다.");
        }
      });
    //--------------------------------------------
    let active = true;

    fetchSettings()
      .then((data) => {
        if (!active) return;
        setSettings(data);
        setTheme(data.theme);
      })
      .catch(() => {
        if (active) setError("설정을 불러오지 못했습니다.");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  async function handleSave() {
    if (!settings || saving) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      await saveSettings(theme, settings.shortcuts);
      // 이미지 크기는 현재 브라우저에 저장한다.
      //분할 화면 위치를 현재 브라우저에 저장한다
      localStorage.setItem("ai-notes-split-side", splitSide);
      if (memberId != null) {
        if (draftStartScreen !== null) saveStartScreen(memberId, draftStartScreen);
      }
      document.documentElement.dataset.theme = theme;
      setMessage("설정을 저장했습니다.");
    } catch {
      setError("설정을 저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  //ai키등록폼
  async function handleSaveGeminiKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (geminiKeyBusy) return;

    const form = event.currentTarget;
    const apiKey = String(new FormData(form).get("apiKey") ?? "").trim();

    if (!apiKey) {
      setGeminiSaveError("Gemini API 키를 입력해 주세요.");
      return;
    }

    setSavingGeminiKey(true);
    setGeminiSaveError("");

    try {
      await saveGeminiKey(apiKey);
      setGeminiRegistered(true);
      setGeminiStatusError("");
      form.reset();
    } catch {
      setGeminiSaveError("Gemini API 키를 저장하지 못했습니다.");
    } finally {
      setSavingGeminiKey(false);
    }
  }
  //ai키 삭제
  async function handleDeleteGeminiKey() {
    if (!geminiRegistered || geminiKeyBusy) return;
    if (!window.confirm("등록된 Gemini API 키를 삭제할까요?")) return;
    if (
      !window.confirm(
        "키를 삭제하면 다시 등록할 때까지 AI 기능을 사용할 수 없어요. 삭제를 진행할까요?",
      )
    )
      return;

    setDeletingGeminiKey(true);
    setGeminiSaveError("");

    try {
      await deleteGeminiKey();
      setGeminiRegistered(false);
      setGeminiStatusError("");
    } catch {
      setGeminiSaveError("Gemini API 키를 삭제하지 못했습니다.");
    } finally {
      setDeletingGeminiKey(false);
    }
  }

  return (
    <main className="settings-page">
      <h1 className="feature-page-title">
        <ActionIcon icon="settings" />
        환경설정
      </h1>
      <section
        className="settings-section"
        aria-labelledby="display-settings-heading"
      >
        <h2 id="display-settings-heading">
          <ActionIcon icon="settings" />
          화면과 시작
        </h2>
        {settings ? (
          <>
            <div className="settings-field">
              <label htmlFor="theme">화면 테마</label>
              <select
                id="theme"
                value={theme}
                disabled={saving}
                onChange={(event) => {
                  setTheme(event.target.value === "dark" ? "dark" : "light");
                  setMessage("");
                }}
              >
                <option value="light">밝은 화면</option>
                <option value="dark">어두운 화면</option>
              </select>
            </div>

            <div className="settings-field">
              <label htmlFor="split-side">분할 화면 위치</label>
              <select
                id="split-side"
                value={splitSide}
                disabled={saving}
                onChange={(event) => {
                  setSplitSide(
                    event.currentTarget.value === "left" ? "left" : "right",
                  );
                  setMessage("");
                }}
              >
                <option value="left">두 번째 자료를 왼쪽에 열기</option>
                <option value="right">두 번째 자료를 오른쪽에 열기</option>
              </select>
            </div>
            <div className="settings-field">
              <label htmlFor="start-screen">로그인 후 시작 화면</label>
              <select id="start-screen" value={startScreen} disabled={saving || memberId == null}
                onChange={(event) => {
                  setDraftStartScreen(parseStartScreen(event.currentTarget.value));
                  setMessage("");
                }}>
                <option value="welcome">환영 화면</option>
                <option value="notes">내 자료</option>
                <option value="recent">최근에 열었던 노트</option>
              </select>
            </div>
            <p className="settings-note">화면과 시작 설정은 저장을 누르면 적용돼요.</p>
            <button type="button" onClick={handleSave} disabled={saving}>
              {saving ? "저장 중..." : "저장"}
            </button>
          </>
        ) : !error ? (
          <p role="status">설정을 불러오는중...</p>
        ) : null}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
      </section>

      <section
        className="settings-section gemini-key-settings"
        aria-labelledby="gemini-key-heading"
      >
        <header className="settings-card-header">
          <h2 id="gemini-key-heading">
            <span className="settings-ai-mark" aria-hidden="true"><AnimatedNoteLogo /></span>
            AI 노트
          </h2>
          <span className="settings-status" data-connected={geminiRegistered === true} role="status">
            {geminiStatusError ? "상태 확인 실패" : geminiRegistered === null
              ? "연결 확인 중…" : geminiRegistered ? "Gemini 연결됨" : "Gemini 미연결"}
          </span>
        </header>
        <div className="settings-field settings-toggle-row">
          <div>
            <label htmlFor="ai-enter-to-send">Enter로 AI 요청 전송</label>
            <p className="settings-note">켜면 Enter로 보내고 Shift+Enter로 줄바꿈해요.</p>
          </div>
          <input id="ai-enter-to-send" type="checkbox" role="switch" className="settings-switch"
            checked={enterToSend} disabled={memberId == null}
            onChange={(event) => {
              if (memberId == null) return;
              const enabled = event.currentTarget.checked;
              try {
                saveEnterToSend(memberId, enabled);
                setSavedEnterToSend(enabled);
                setShortcutError("");
              } catch {
                setShortcutError("AI 전송 설정을 저장하지 못했어요.");
              }
            }} />
        </div>
        {shortcutError && <p role="alert">{shortcutError}</p>}
        <div className="gemini-key-guide">
          <a
            className="gemini-key-guide-link"
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
          >
            <ActionIcon icon="signIn" />
            Google AI Studio에서 키 가져오기 (새 탭)
          </a>
          <details>
            <summary>등록 방법</summary>
            <ol>
              <li>위 링크를 열고 본인의 Google 계정으로 로그인해 주세요.</li>
              <li>
                API 키 목록에 사용할 키가 있으면 복사해 주세요. 새 키가 필요하면{" "}
                <strong>Create API key</strong>를 누르세요.
              </li>
              <li>
                프로젝트를 선택하라는 창이 뜨면 기존 프로젝트를 선택하거나 화면
                안내에 따라 새 프로젝트를 만든 뒤 키를 생성해 주세요.
              </li>
              <li>
                키를 복사해 이 화면의 <strong>Gemini API 키 입력</strong>에
                붙여넣고 <strong>키 등록</strong>을 누르세요. 등록에 성공하면
                상태가 <strong>등록됨</strong>으로 바뀌어요.
              </li>
            </ol>
          </details>
        </div>

        {geminiStatusError && <p role="alert">{geminiStatusError}</p>}

        <form className="settings-key-form" onSubmit={handleSaveGeminiKey}>
          <label htmlFor="gemini-api-key">Gemini API 키 입력</label>
          <input
            id="gemini-api-key"
            name="apiKey"
            type="password"
            autoComplete="off"
            maxLength={512}
            disabled={geminiKeyBusy}
            required
          />
          <button type="submit" disabled={geminiKeyBusy}>
            {savingGeminiKey
              ? "저장 중..."
              : geminiRegistered
                ? "키 교체"
                : "키 등록"}
          </button>
          {geminiRegistered && (
            <button
              type="button"
              disabled={geminiKeyBusy}
              onClick={() => void handleDeleteGeminiKey()}
            >
              {deletingGeminiKey ? "삭제 중..." : "키 삭제"}
            </button>
          )}
          {geminiSaveError && <p role="alert">{geminiSaveError}</p>}
        </form>
      </section>
      <section className="settings-section" aria-labelledby="sticky-settings-heading">
        <h2 id="sticky-settings-heading"><ActionIcon icon="stickyNote" />포스트잇</h2>
        <div className="settings-field settings-toggle-row">
          <div>
            <label htmlFor="sticky-note-enabled">포스트잇 사용</label>
            <p className="settings-note">
              {stickyOffline ? "위젯이 꺼져 있어요. 스위치를 켜서 위젯을 열 수 있어요." : "Windows 바탕화면 위젯을 바로 표시하거나 숨겨요."}
            </p>
          </div>
          <input
            id="sticky-note-enabled" type="checkbox" role="switch" className="settings-switch"
            checked={stickyNoteEnabled}
            disabled={stickyBusy}
            onChange={async (event) => {
              if (stickyBusy) return;
              const enabled = event.currentTarget.checked;
              if (enabled && stickyOffline) {
                setStickyError("브라우저에서 포스트잇 앱 열기를 허용해 주세요.");
                localStorage.setItem("ai-notes-sticky-enabled", "true");
                window.location.href = "ai-notes-widget://open";
                return;
              }
              setStickyBusy(true);
              setStickyError("");

              try {
                const response = await fetch(
                  "http://127.0.0.1:43927/memo/visibility",
                  {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                      "X-AI-Notes": "sticky-note",
                    },
                    body: JSON.stringify({ visible: enabled }),
                  },
                );
                if (!response.ok) throw new Error("창 표시 변경 실패");
                localStorage.setItem(
                  "ai-notes-sticky-enabled",
                  String(enabled),
                );
                setStickyNoteEnabled(enabled);
              } catch {
                setStickyOffline(true);
                setStickyNoteEnabled(false);
                setStickyError("포스트잇에 연결하지 못했어요. 다시 체크하면 앱을 열 수 있어요.");
              } finally {
                setStickyBusy(false);
              }
            }}
          />
        </div>
        {stickyError && <p role="alert">{stickyError}</p>}

      </section>
    </main>
  );
}
