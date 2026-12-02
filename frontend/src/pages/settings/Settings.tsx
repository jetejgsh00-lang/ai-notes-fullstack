import { fetchSettings, saveSettings } from "../../api/settingsApi";
import type { UserSettings } from "../../types/UserSettings";
import { useEffect, useState } from "react";

export default function Settings() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [theme, setTheme] = useState<UserSettings["theme"]>("light");
  const [imageSize, setImageSize] = useState<"small" | "wide">(() =>
  localStorage.getItem("ai-notes-image-size") === "wide" ? "wide" : "small");//사용자 설정에서 이미지 크기 가져오기
  const [splitSide, setSplitSide] = useState<"left" | "right">(() =>
    localStorage.getItem("ai-notes-split-side") === "left" ? "left" : "right",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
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
      localStorage.setItem("ai-notes-image-size", imageSize);
      localStorage.setItem("ai-notes-split-side", splitSide);
      document.documentElement.dataset.theme = theme;
      setMessage("설정을 저장했습니다.");
    } catch {
      setError("설정을 저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <main>
      <h1>환경설정</h1>
      <section aria-labelledby="editor-help">
        <h2 id="editor-help">편집기 사용법</h2>
        <ul>
          <li><kbd>Ctrl</kbd> + <kbd>V</kbd>로 복사한 사진을 본문에 붙여넣기</li>
          <li>빈 줄에서 <kbd>/</kbd>를 입력해 블록 메뉴 열기</li>
          <li>바탕화면의 사진을 노트 본문으로 끌어다 놓기</li>
        </ul>

      </section>

      {settings ? (
        <>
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

          <div>
            <label htmlFor="image-size">노트 이미지 크기</label>
            <select
              name="image-size"
              id="image-size"
              value={imageSize}
              disabled={saving}
              onChange={(event) => {
                setImageSize(event.target.value === "wide" ? "wide" : "small");
                setMessage("");
              }}
            >
              <option value="small">작은 이미지</option>
              <option value="wide">넓은 이미지</option>
            </select>
          </div>


          <div>
            <label htmlFor="split-side">분할 화면 위치</label>
            <select
              id="split-side"
              value={splitSide}
              disabled={saving}
              onChange={(event) => {
                setSplitSide(event.currentTarget.value === "left" ? "left" : "right");
                setMessage("");
              }}
            >
              <option value="left">두 번째 자료를 왼쪽에 열기</option>
              <option value="right">두 번째 자료를 오른쪽에 열기</option>
            </select>
          </div>

          <button type="button" onClick={handleSave} disabled={saving}>
            {saving ? "저장 중..." : "저장"}
          </button>
        </>
      ) : !error ? (
        <p role="status">설정을 불러오는중...</p>
      ) : null}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </main>
  );
}
