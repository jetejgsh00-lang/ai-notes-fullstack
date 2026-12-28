import "../../settings.css";
import { isAxiosError } from "axios";
import { fetchSettings, saveSettings, syncWidgetTheme } from "../../api/settingsApi";
import {
  fetchWidgetSnapshot,
  getCurrentMember,
  linkWidgetAccount,
  readLocalWidgetSnapshot,
  restoreLocalWidgetSnapshot,
  saveWidgetSnapshot,
} from "../../api/memberApi";
import { ActionIcon } from "../../components/IconButton";
import AnimatedNoteLogo from "../../components/AnimatedNoteLogo";
import GroqKeySettings from "../../components/GroqKeySettings";
import SettingsChoicePicker, { type SettingsChoice } from "../../components/SettingsChoicePicker";
import type { UserSettings } from "../../types/UserSettings";
import { useEffect, useState } from "react";
import {
  fetchGeminiKeyStatus,
  saveGeminiKey,
  deleteGeminiKey,
} from "../../api/aiKeyApi"; //ai키설정
import type { FormEvent } from "react";
import { useLocation, useOutletContext } from "react-router-dom";
import { readEnterToSend, saveEnterToSend } from "../../utils/aiPreferences";
import {
  readStartScreen,
  saveStartScreen,
  type StartScreen,
} from "../../utils/startScreen";

const themeOptions: readonly SettingsChoice<UserSettings["theme"]>[] = [
  { value: "light", label: "밝은 화면", indicator: <span className="settings-theme-swatch" style={{ backgroundColor: "#ffffff" }} /> },
  { value: "dark", label: "어두운 화면", indicator: <span className="settings-theme-swatch" style={{ backgroundColor: "#262b33" }} /> },
  { value: "paper", label: "종이 노트", indicator: <span className="settings-theme-swatch" style={{ backgroundColor: "#d8bc8e" }} /> },
  { value: "gray", label: "회색 화면", indicator: <span className="settings-theme-swatch" style={{ backgroundColor: "#ebeff2" }} /> },
];

const splitOptions: readonly SettingsChoice<"left" | "right">[] = [
  { value: "left", label: "두 번째 자료를 왼쪽에 열기", indicator: <ActionIcon icon="splitLeft" /> },
  { value: "right", label: "두 번째 자료를 오른쪽에 열기", indicator: <ActionIcon icon="splitRight" /> },
];

const startOptions: readonly SettingsChoice<StartScreen>[] = [
  { value: "welcome", label: "환영 화면", indicator: <ActionIcon icon="home" /> },
  { value: "notes", label: "내 자료", indicator: <ActionIcon icon="notes" /> },
  { value: "recent", label: "최근에 열었던 노트", indicator: <ActionIcon icon="history" /> },
];

const stickyVisibilityUrl = "http://127.0.0.1:43927/memo/visibility";

async function waitForStickyWidget() {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(stickyVisibilityUrl, {
        signal: AbortSignal.timeout(700),
      });
      if (response.ok) return;
    } catch {
      // 브라우저에서 앱 열기를 승인하면 다음 조회부터 연결된다.
    }
    await new Promise((resolve) => window.setTimeout(resolve, 300));
  }
  throw new Error("위젯 실행 시간 초과");
}

// 테마, 분할 보기, 포스트잇과 AI 키를 설정한다.
export default function Settings() {
  const { hash } = useLocation();
  // 실측 화면에서 이동하면 선택했던 서비스의 키 등록 칸을 바로 보여 준다.
  useEffect(() => {
    if (hash !== "#gemini-api-key" && hash !== "#groq-api-key") return;
    const input = document.getElementById(hash.slice(1));
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: "center" });
  }, [hash]);

  const { memberId } = useOutletContext<{ memberId?: number | null }>();
  const [shortcutError, setShortcutError] = useState("");
  const [savedEnterToSend, setSavedEnterToSend] = useState<boolean | null>(
    null,
  );
  const enterToSend =
    savedEnterToSend ?? (memberId != null && readEnterToSend(memberId));
  const [draftStartScreen, setDraftStartScreen] = useState<StartScreen | null>(
    null,
  );
  const startScreen =
    draftStartScreen ??
    (memberId == null ? "welcome" : readStartScreen(memberId));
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
  //메모장내용을 서버에 저장할지
  const [savingWidget, setSavingWidget] = useState(false);
  const [widgetSyncMessage, setWidgetSyncMessage] = useState("");
  const [loadingWidget, setLoadingWidget] = useState(false);
  const [restoringWidget, setRestoringWidget] = useState(false);
  const [widgetRestore, setWidgetRestore] = useState<{
    userId: number;
    snapshot: Blob;
    version: number;
  } | null>(null);
  const widgetSyncBusy = stickyBusy || savingWidget || loadingWidget || restoringWidget;

  // 위젯의 현재 메모 묶음을 로그인 계정의 서버 백업으로 저장한다.
  async function handleSaveWidgetToServer() {
    if (memberId == null || widgetSyncBusy || widgetRestore) return;

    setSavingWidget(true);
    setWidgetSyncMessage("");

    const versionKey = `ai-notes-widget-server-version-${memberId}`;

    try {
      //마지막으로 직접 저장한 버전으로만 갱신을 요청
      const expectedVersion = Number(localStorage.getItem(versionKey) ?? "0");
      const snapshot = await readLocalWidgetSnapshot();
      const version = await saveWidgetSnapshot(snapshot, expectedVersion);

      localStorage.setItem(versionKey, String(version));
      setWidgetSyncMessage("메모와 캡처를 서버에 저장했습니다.");
    } catch (error) {
      setWidgetSyncMessage(
        isAxiosError(error) && error.response?.status === 409
          ? "서버에 다른 버전의 메모가있습니다. 이번 저장은 적용되지 않았습니다."
          : "서버에 저장하지 못했습니다. 위젯 실행 상태와 연결 계정을 확인해 주세요.",
      );
    } finally {
      setSavingWidget(false);
    }
  }

  // 복원 전에 서버 백업 정보를 확인하고 사용자에게 보여 준다.
  async function prepareWidgetRestore() {
    if (memberId == null || widgetSyncBusy || widgetRestore) return;

    setLoadingWidget(true);
    setWidgetSyncMessage("");
    try {
      const saved = await fetchWidgetSnapshot();
      if (!saved) {
        setWidgetSyncMessage("서버에 저장된 메모가 없어요.");
        return;
      }
      setWidgetRestore({ ...saved, userId: memberId });
    } catch {
      setWidgetSyncMessage("서버 메모를 확인하지 못했어요.");
    } finally {
      setLoadingWidget(false);
    }
  }

  // 확인한 서버 백업을 로컬 위젯으로 보내 메모를 복원한다.
  async function applyWidgetRestore() {
    if (!widgetRestore || widgetSyncBusy || widgetRestore.userId !== memberId) return;

    setRestoringWidget(true);
    setWidgetSyncMessage("");
    try {
      const member = await getCurrentMember();
      if (member.id !== widgetRestore.userId) {
        setWidgetRestore(null);
        setWidgetSyncMessage("로그인 계정이 바뀌었어요. 서버 메모를 다시 불러와 주세요.");
        return;
      }

      // 위젯에서 백업과 복원을 마친 뒤에만 서버 버전을 기록한다.
      await restoreLocalWidgetSnapshot(widgetRestore.snapshot);
      localStorage.setItem(
        `ai-notes-widget-server-version-${widgetRestore.userId}`,
        String(widgetRestore.version),
      );
      setWidgetRestore(null);
      setWidgetSyncMessage("이전 메모를 백업하고 서버 메모를 불러왔어요.");
    } catch {
      setWidgetSyncMessage("서버 메모를 복원하지 못했어요. 위젯 실행 상태와 연결 계정을 확인해 주세요.");
    } finally {
      setRestoringWidget(false);
    }
  }

  useEffect(() => {
    if (stickyBusy) return;
    const controller = new AbortController();

    // 트레이에서 창을 열거나 숨긴 상태를 설정에 반영한다.
    async function refreshStickyVisibility() {
      try {
        const response = await fetch("http://127.0.0.1:43927/memo/visibility", {
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(2000),
          ]),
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
      if (document.visibilityState === "visible")
        void refreshStickyVisibility();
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
      // 분할 보기 위치는 이 브라우저에 저장한다.
      localStorage.setItem("ai-notes-split-side", splitSide);
      if (memberId != null) {
        if (draftStartScreen !== null)
          saveStartScreen(memberId, draftStartScreen);
      }
      document.documentElement.dataset.theme = theme;
      setSettings({ ...settings, theme });
      void syncWidgetTheme(theme);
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
              <SettingsChoicePicker
                id="theme"
                label="화면 테마"
                choices={themeOptions}
                value={theme}
                disabled={saving}
                onChange={(next) => {
                  setTheme(next);
                  setMessage("");
                }}
              />
            </div>
            <div className="settings-field">
              <SettingsChoicePicker
                id="split-side"
                label="분할 화면 위치"
                choices={splitOptions}
                value={splitSide}
                disabled={saving}
                onChange={(next) => {
                  setSplitSide(next);
                  setMessage("");
                }}
              />
            </div>
            <div className="settings-field">
              <SettingsChoicePicker
                id="start-screen"
                label="로그인 후 시작 화면"
                choices={startOptions}
                value={startScreen}
                disabled={saving || memberId == null}
                onChange={(next) => {
                  setDraftStartScreen(next);
                  setMessage("");
                }}
              />
            </div>
            <p className="settings-note">
              화면과 시작 설정은 저장을 누르면 적용돼요.
            </p>
            <button className="feature-action feature-action-primary" type="button" onClick={handleSave} disabled={saving}>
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
            <span className="settings-ai-mark" aria-hidden="true">
              <AnimatedNoteLogo />
            </span>
            AI 노트
          </h2>
          <span
            className="settings-status"
            data-connected={geminiRegistered === true}
            role="status"
          >
            {geminiStatusError
              ? "상태 확인 실패"
              : geminiRegistered === null
                ? "연결 확인 중…"
                : geminiRegistered
                  ? "Gemini 연결됨"
                  : "Gemini 미연결"}
          </span>
        </header>
        <div className="settings-field settings-toggle-row">
          <div>
            <label htmlFor="ai-enter-to-send">Enter로 AI 요청 전송</label>
            <p className="settings-note">
              켜면 Enter로 보내고 Shift+Enter로 줄바꿈해요.
            </p>
          </div>
          <input
            id="ai-enter-to-send"
            type="checkbox"
            role="switch"
            className="settings-switch"
            checked={enterToSend}
            disabled={memberId == null}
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
            }}
          />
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
          <button className="feature-action feature-action-primary" type="submit" disabled={geminiKeyBusy}>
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
        <GroqKeySettings />
      </section>
      <section
        className="settings-section"
        aria-labelledby="sticky-settings-heading"
      >
        <h2 id="sticky-settings-heading">
          <ActionIcon icon="stickyNote" />
          포스트잇
        </h2>
        <div className="settings-field settings-toggle-row">
          <div>
            <label htmlFor="sticky-note-enabled">포스트잇 사용</label>
            <p className="settings-note">
              {stickyOffline
                ? "위젯이 꺼져 있어요. 스위치를 켜서 위젯을 열 수 있어요."
                : "Windows 바탕화면 위젯을 바로 표시하거나 숨겨요."}
            </p>
          </div>
          <input
            id="sticky-note-enabled"
            type="checkbox"
            role="switch"
            className="settings-switch"
            checked={stickyNoteEnabled}
            disabled={widgetSyncBusy || Boolean(widgetRestore)}
            onChange={async (event) => {
              if (stickyBusy) return;
              const enabled = event.currentTarget.checked;
              const launching = enabled && stickyOffline;
              setStickyBusy(true);
              setStickyError("");

              try {
                if (launching) {
                  // 앱을 숨긴 채 시작하고 현재 웹 계정을 연결한 뒤 창을 연다.
                  setStickyError(
                    "브라우저에서 포스트잇 앱 열기를 허용해 주세요.",
                  );
                  window.location.href = "ai-notes-widget://start";
                  await waitForStickyWidget();
                  setStickyOffline(false);
                }

                if (enabled) {
                  setStickyError("");
                  await linkWidgetAccount();
                  await syncWidgetTheme(settings?.theme ?? "light");
                }
                const response = await fetch(stickyVisibilityUrl, {
                  signal: AbortSignal.timeout(3000),
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    "X-AI-Notes": "sticky-note",
                  },
                  body: JSON.stringify({ visible: enabled }),
                });
                if (!response.ok) throw new Error("창 표시 변경 실패");
                localStorage.setItem(
                  "ai-notes-sticky-enabled",
                  String(enabled),
                );
                setStickyNoteEnabled(enabled);
              } catch {
                setStickyError(
                  launching
                    ? "포스트잇 앱을 열지 못했어요. 앱 설치와 브라우저 열기 허용을 확인해 주세요."
                    : "포스트잇 계정을 확인하거나 창을 전환하지 못했어요. 로그인 상태를 확인하고 다시 시도해 주세요.",
                );
              } finally {
                setStickyBusy(false);
              }
            }}
          />
        </div>
        {stickyError && <p className="settings-note" role="alert">{stickyError}</p>}

        <div className="widget-sync-actions">
          <button
            type="button"
            className="feature-action feature-action-primary"
            disabled={widgetSyncBusy || memberId == null || Boolean(widgetRestore)}
            onClick={() => void handleSaveWidgetToServer()}
          >
            <ActionIcon icon="publish" />
            {savingWidget ? "서버에 저장 중…" : "서버에 지금 저장"}
          </button>
          <button
            type="button"
            className="feature-action"
            disabled={widgetSyncBusy || memberId == null || Boolean(widgetRestore)}
            onClick={() => void prepareWidgetRestore()}
          >
            <ActionIcon icon="restore" />
            {loadingWidget ? "확인 중…" : "서버에서 불러오기"}
          </button>
        </div>

        {widgetRestore && (
          <div className="widget-sync-confirm" role="group" aria-label="서버 메모 복원 확인">
            <p>현재 PC의 메모를 백업한 뒤 서버 메모로 바꿔요.</p>
            <div className="widget-sync-actions">
              <button
                type="button"
                className="feature-action feature-action-primary"
                disabled={restoringWidget}
                onClick={() => void applyWidgetRestore()}
              >
                <ActionIcon icon="restore" />
                {restoringWidget ? "복원 중…" : "복원하기"}
              </button>
              <button
                type="button"
                className="feature-action"
                disabled={restoringWidget}
                onClick={() => setWidgetRestore(null)}
              >
                취소
              </button>
            </div>
          </div>
        )}
        {widgetSyncMessage && <p className="settings-note" role="status">{widgetSyncMessage}</p>}
      </section>
    </main>
  );
}
