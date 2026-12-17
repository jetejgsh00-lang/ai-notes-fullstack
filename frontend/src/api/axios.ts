import axios from "axios";

const api = axios.create({
  baseURL: "/api",
});

export async function csrfHeaders(): Promise<Record<string, string>> {
  // 변경 요청을 보내기 직전에 현재 세션의 CSRF 토큰을 가져온다.
  // 로그인·로그아웃으로 세션이 바뀌면 다음 요청에서 새 토큰을 받는다.
  const { data } = await api.get<{ headerName: string; token: string }>(
    "/users/csrf",
  );
  return { [data.headerName]: data.token };
}

export default api;
