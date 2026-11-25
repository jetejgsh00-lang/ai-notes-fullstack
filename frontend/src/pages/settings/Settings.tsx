import { fetchSettings, saveSettings } from "../../api/settingsApi";
import type { UserSettings } from "../../types/UserSettings";
import { useEffect, useState } from "react";

export default function Settings() {
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [theme, setTheme] = useState<UserSettings["theme"]>("light");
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
