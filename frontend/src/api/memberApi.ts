// 회원가입, 로그인과 세션 관련 요청을 보낸다.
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
//웹로그인에 성공하면 그 계정을 위젯에 연결
async function sendWidgetAccountCode(
  action: "account-link" | "account-lock" | "snapshot/export" | "snapshot/import",
  snapshot?: Blob,
) {
  //현재 로그인 세션으로 일회용 전환 코드를 발급받음
  const { data } = await api.post<{ code: string }>(
    "/users/widget-link",
    undefined,
    { headers: await csrfHeaders() },
  );

  const response = await fetch(`http://127.0.0.1:43927/memo/${action}`, {
    method: "POST",
    headers: {
      "Content-Type": snapshot ? "application/octet-stream" : "application/json",
      "X-AI-Notes": "sticky-note",
      ...(snapshot ? { "X-AI-Notes-Link-Code": data.code } : {}),
    },
    body: snapshot ?? JSON.stringify({ code: data.code }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`포스트잇 요청 실패 (HTTP ${response.status})`);
  }
  return response;
}
export async function linkWidgetAccount() {
  await sendWidgetAccountCode("account-link");
} //연결

export async function lockWidgetAccount() {
  await sendWidgetAccountCode("account-lock");
} //잠금

export async function logout(): Promise<void> {
  await api.post("/users/logout", undefined, { headers: await csrfHeaders() });
}

// 로그인 세션으로 서버 메모와 버전을 읽고 저장한다.
const widgetSnapshotPath = "/widget-memos/snapshot";

// 내려받은 서버 메모를 현재 계정과 연결된 위젯에 복원한다.
export async function restoreLocalWidgetSnapshot(snapshot: Blob): Promise<void> {
  await sendWidgetAccountCode("snapshot/import", snapshot);
}

export async function readLocalWidgetSnapshot(): Promise<Blob> {
  const response = await sendWidgetAccountCode("snapshot/export");
  return response.blob();
}

export async function fetchWidgetSnapshot(
  signal?: AbortSignal,
): Promise<{ snapshot: Blob; version: number } | null> {
  const response = await api.get<Blob>(widgetSnapshotPath, {
    responseType: "blob",
    signal,
  });

  //서버에 처음 연결할 때 저장된 메모가 없을수있음
  if (response.status === 204) return null;

  const etag = response.headers.etag;
  const match = typeof etag === "string" ? /^"([1-9]\d*)"$/.exec(etag) : null;
  const version = match ? Number(match[1]) : NaN;

  if (!Number.isSafeInteger(version)) {
    throw new Error("서버 메모의 버전을 확인할 수 없어요.");
  }

  return { snapshot: response.data, version };
}

export async function saveWidgetSnapshot(
  snapshot: Blob,
  expectedVersion: number,
): Promise<number> {
  const { data } = await api.put<{ version: number }>(
    widgetSnapshotPath,
    snapshot,
    {
      params: { expectedVersion },
      headers: {
        ...(await csrfHeaders()),
        "Content-Type": "application/octet-stream",
      },
    },
  );

  return data.version;
}
