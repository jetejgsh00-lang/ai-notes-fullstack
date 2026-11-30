import api from "./axios";

export interface Member {
  id: number;
  loginId: string;
  nickname: string;
}

interface CsrfResponse {
  headerName: string;
  token: string;
}

export async function getCurrentMember(signal?: AbortSignal): Promise<Member> {
  const response = await api.get<Member>("/users/me", { signal });
  return response.data;
}

async function csrfHeaders(): Promise<Record<string, string>> {
  const { data } = await api.get<CsrfResponse>("/users/csrf");
  return { [data.headerName]: data.token };
}

export async function register(details: {
  loginId: string;
  email: string;
  password: string;
  nickname: string;
}): Promise<void> {
  await api.post("/users/join", details, { headers: await csrfHeaders() });
}

export async function login(loginId: string, password: string): Promise<void> {
  const form = new URLSearchParams({ loginId, password });
  await api.post("/users/login", form, {
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      ...(await csrfHeaders()),
    },
  });
}

export async function logout(): Promise<void> {
  await api.post("/users/logout", undefined, { headers: await csrfHeaders() });
}
