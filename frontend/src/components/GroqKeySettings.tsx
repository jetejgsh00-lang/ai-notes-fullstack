import { useEffect, useState, type FormEvent } from "react";
import { deleteAiKey, fetchAiKeyStatus, saveAiKey } from "../api/aiKeyApi";
import { ActionIcon } from "./IconButton";

export default function GroqKeySettings() {
  const [registered, setRegistered] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetchAiKeyStatus("groq", controller.signal)
      .then(({ registered }) => setRegistered(registered))
      .catch(() => {
        if (!controller.signal.aborted) setError("Groq 키 등록 상태를 확인하지 못했어요.");
      });
    return () => controller.abort();
  }, []);

  // 입력값은 등록 요청에만 사용하고 저장이 끝나면 지운다.
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const key = String(new FormData(form).get("apiKey") ?? "").trim();
    if (!key) {
      setError("Groq API 키를 입력해 주세요.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await saveAiKey("groq", key);
      setRegistered(true);
      form.reset();
    } catch {
      setError("Groq API 키를 저장하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (busy || !registered || !window.confirm("Groq API 키를 삭제할까요?") ||
        !window.confirm("등록된 키를 정말 삭제할까요?")) return;
    setBusy(true);
    setError("");
    try {
      await deleteAiKey("groq");
      setRegistered(false);
    } catch {
      setError("Groq API 키를 삭제하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <header className="settings-card-header">
        <h3>Groq API 키</h3>
        {registered !== null && <span className="settings-status" data-connected={registered} role="status">{registered ? "등록됨" : "미등록"}</span>}
      </header>
      <div className="gemini-key-guide">
        <a
          className="gemini-key-guide-link"
          href="https://console.groq.com/keys"
          target="_blank"
          rel="noopener noreferrer"
        >
          <ActionIcon icon="signIn" />
          Groq Console에서 키 가져오기 (새 탭)
        </a>
        <details>
          <summary>등록 방법</summary>
          <ol>
            <li>위 링크를 열고 본인의 Groq 계정으로 로그인해 주세요.</li>
            <li>
              프로젝트 선택 화면이 나오면 키를 만들 프로젝트를 선택하고,
              <strong> API Keys</strong>에서 <strong>Create API Key</strong>를 누르세요.
            </li>
            <li>키 이름을 입력하고 생성한 뒤 화면에 표시된 키를 복사하세요.</li>
            <li>
              이 화면의 <strong>Groq API 키 입력</strong>에 붙여넣고
              <strong> 키 등록</strong>을 누르세요. 등록이 끝나면 <strong>등록됨</strong>으로 표시돼요.
            </li>
          </ol>
        </details>
      </div>
      <form className="settings-key-form" onSubmit={save}>
        <label htmlFor="groq-api-key">Groq API 키 입력</label>
        <input id="groq-api-key" name="apiKey" type="password" maxLength={512} autoComplete="off" required disabled={busy} />
        <button className="feature-action feature-action-primary" type="submit" disabled={busy}>
          {registered ? "키 교체" : "키 등록"}
        </button>
        {registered && <button type="button" disabled={busy} onClick={() => void remove()}>키 삭제</button>}
        {error && <p role="alert">{error}</p>}
      </form>
    </div>
  );
}
