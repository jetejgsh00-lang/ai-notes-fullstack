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
