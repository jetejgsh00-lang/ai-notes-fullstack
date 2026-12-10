// 회원별 환경설정을 조회하고 저장한다.
import api from "./axios";

import type { UserSettings } from "../types/UserSettings";
//환경설정 조회
export async function fetchSettings(): Promise<UserSettings> {
  const { data } = await api.get<UserSettings>("/settings");
  return data;
}

//CSRF 토큰을 받아 테마와 단축키를 저장
export async function saveSettings(
  theme: UserSettings["theme"],
  shortcuts: UserSettings["shortcuts"],
): Promise<void> {
  const { data: csrf } = await api.get<{ headerName: string; token: string }>(
    "/users/csrf",
  );
  await api.put(
    "/settings",
    { theme, shortcuts },
    { headers: { [csrf.headerName]: csrf.token } },
  );
}

// 위젯이 실행 중이면 웹에서 선택한 테마를 로컬 앱에 전달한다.
export async function syncWidgetTheme(theme: UserSettings["theme"]): Promise<void> {
  try {
    await fetch("http://127.0.0.1:43927/memo/theme", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-AI-Notes": "sticky-note" },
      body: JSON.stringify({ theme }),
      signal: AbortSignal.timeout(1500),
    });
  } catch {
    // 앱이 꺼져 있어도 웹 테마 저장은 계속 진행한다.
  }
}
