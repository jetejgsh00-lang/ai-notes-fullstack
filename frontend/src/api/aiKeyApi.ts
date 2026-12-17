// 서비스별 AI 키의 등록 상태를 조회하고 등록·삭제를 요청한다.
import api, { csrfHeaders } from "./axios";

//ai키 연결
export interface AiKeyStatus {
  provider: string;
  registered: boolean;
}

export type AiKeyProvider = "gemini" | "groq";

const aiKeyPath = (provider: AiKeyProvider) => `/ai-keys/${provider}`;

export async function fetchAiKeyStatus(
  provider: AiKeyProvider,
  signal?: AbortSignal,
): Promise<AiKeyStatus> {
  const { data } = await api.get<AiKeyStatus>(aiKeyPath(provider), { signal });
  return data;
}

export async function saveAiKey(provider: AiKeyProvider, apiKey: string): Promise<void> {
  await api.put(
    aiKeyPath(provider),
    { apiKey },
    {
      headers: await csrfHeaders(),
    },
  );
}

export async function deleteAiKey(provider: AiKeyProvider): Promise<void> {
  await api.delete(aiKeyPath(provider), {
    headers: await csrfHeaders(),
  });
}

// 기존 Gemini 호출부는 같은 API를 계속 사용한다.
export const fetchGeminiKeyStatus = (signal?: AbortSignal) => fetchAiKeyStatus("gemini", signal);
export const saveGeminiKey = (apiKey: string) => saveAiKey("gemini", apiKey);
export const deleteGeminiKey = () => deleteAiKey("gemini");
