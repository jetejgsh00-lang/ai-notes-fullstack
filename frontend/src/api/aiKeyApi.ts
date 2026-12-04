import api from "./axios";

//ai키 연결
export interface AiKeyStatus {
  provider: string;
  registered: boolean;
}

const geminiKeyPath = "/ai-keys/gemini";

export async function fetchGeminiKeyStatus(
  signal?: AbortSignal,
): Promise<AiKeyStatus> {
  const { data } = await api.get<AiKeyStatus>(geminiKeyPath, { signal });
  return data;
}

async function aiKeyCsrfHeaders(): Promise<Record<string, string>> {
  const { data } = await api.get<{ headerName: string; token: string }>(
    "/users/csrf",
  );
  return { [data.headerName]: data.token };
}

export async function saveGeminiKey(apiKey: string): Promise<void> {
  await api.put(
    geminiKeyPath,
    { apiKey },
    {
      headers: await aiKeyCsrfHeaders(),
    },
  );
}

export async function deleteGeminiKey(): Promise<void> {
  await api.delete(geminiKeyPath, {
    headers: await aiKeyCsrfHeaders(),
  });
}
