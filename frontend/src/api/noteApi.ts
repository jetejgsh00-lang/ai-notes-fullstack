import api from "./axios";

import type { AiKeyProvider } from "./aiKeyApi"; //ai선택값
import type { NoteCategory } from "../types/NoteCategory";
import type { BlockDropPosition } from "../utils/noteBlocks";
import type { Note } from "../types/Note";

export async function fetchNotes(): Promise<Note[]> {
  const response = await api.get<Note[]>("/notes");
  return response.data;
}
export async function createNote(
  title: string,
  content: string,
  parentNoteId: number | null = null,
): Promise<string> {
  const response = await api.post(
    "/notes",
    { title, content, parentNoteId },
    { headers: await noteCsrfHeaders() },
  );

  const location = response.headers.location;
  const match =
    typeof location === "string"
      ? location.match(/\/api\/notes\/(\d+)$/) //같은 주소에서 마지막 숫자 ID를 뽑는 정규식
      : null;

  if (!match) throw new Error("새 페이지 주소를 확인할 수 없습니다.");

  return match[1];
  // Location 헤더에서 추출한 새 페이지 ID를 반환한다.
}

export async function fetchNote(
  noteId: string,
  signal?: AbortSignal,
): Promise<Note> {
  const response = await api.get<Note>(`/notes/${noteId}`, { signal });
  return response.data;
}

// 상태 변경 요청에 사용할 CSRF 헤더를 서버에서 받아 구성한다.
async function noteCsrfHeaders(): Promise<Record<string, string>> {
  const { data } = await api.get<{ headerName: string; token: string }>(
    "/users/csrf",
  );
  return { [data.headerName]: data.token };
}
//사진을 서버로 보냄
// 원본 파일은 AI 요청과 별도로 현재 계정에 첨부한다.
export async function uploadNoteFile(
  noteId: string,
  file: File,
): Promise<{ fileId: string; name: string }> {
  const form = new FormData();
  form.append("file", file);
  const { data } = await api.post<{ fileId: string; name: string }>(
    `/notes/${noteId}/files`,
    form,
    { headers: await noteCsrfHeaders() },
  );
  return data;
}

export async function uploadNoteImage(
  noteId: string,
  image: File,
): Promise<string> {
  const formData = new FormData();
  formData.append("image", image);

  const { data } = await api.post<{ src: string }>(
    `/notes/${noteId}/images`,
    formData,
    { headers: await noteCsrfHeaders() },
  );
  return data.src;
}

export async function updateNote(
  noteId: string,
  title: string,
  content: string,
): Promise<void> {
  await api.patch(
    `/notes/${noteId}`,
    { title, content },
    {
      headers: await noteCsrfHeaders(),
    },
  );
}
export type AiContextScope =
  | {
      mode:
        | "NOTE"
        | "SELECTION"
        | "SELECTION_CONTEXT"
        | "PREVIOUS"
        | "EXTERNAL";
    }
  | { mode: "SECTION"; headingId: string }
  | { mode: "BLOCKS"; blockIds: string[] };

//ai 노트요약
export async function summarizeNote(
  noteId: string,
  prompt = "",
  previousAnswer?: string, //이어서 질문
  selectedText?: string,
  signal?: AbortSignal,
  task?: "edit" | "quiz",
  scope?: AiContextScope,
  provider?: AiKeyProvider,
): Promise<string> {
  const { data } = await api.post<{ summary: string }>(
    `/notes/${noteId}/ai-summary`,
    { prompt, previousAnswer, selectedText, task, scope, provider },
    { headers: await noteCsrfHeaders(), signal },
  );
  return data.summary;
}

export interface AiPromptHistoryItem {
  id: number;
  prompt: string;
  answer: string;
  createdAt: string;
}

export interface AiPromptHistoryPage {
  items: AiPromptHistoryItem[];
  nextBeforeId: number | null;
}

// 기록은 현재 자료에 연결된 로그인 회원의 질문과 답변만 읽는다.
export async function fetchAiPromptHistory(
  noteId: string,
  beforeId: number | null,
  signal: AbortSignal,
): Promise<AiPromptHistoryPage> {
  const { data } = await api.get<AiPromptHistoryPage>(
    `/notes/${noteId}/ai-prompt-history`,
    { params: { beforeId }, signal },
  );
  return data;
}

export interface AiPageCandidate {
  id: number;
  title: string;
  path: string[];
  updatedAt: string;
}

export interface AiPageImage {
  mimeType: "image/png" | "image/jpeg";
  data: string;
}

// 생성 요청은 버튼을 눌렀을 때만 보낸다. 삽입할 때는 받은 파일을 재사용한다.
export async function generateNoteImage(
  noteId: string,
  request: { prompt: string; style: string; ratio: string },
  signal: AbortSignal,
): Promise<AiPageImage> {
  const { data } = await api.post<AiPageImage>(
    `/notes/${noteId}/ai-image`,
    request,
    { headers: await noteCsrfHeaders(), signal },
  );
  return data;
}

export function aiImageFile(image: AiPageImage): File {
  const bytes = Uint8Array.from(atob(image.data), (char) => char.charCodeAt(0));
  const name = image.mimeType === "image/png" ? "illustration.png" : "illustration.jpg";
  return new File([bytes], name, { type: image.mimeType });
}

export interface AiPageProposal {
  draft: { title: string; content: string; parentPath: string[] };
  candidates: AiPageCandidate[];
  image?: AiPageImage | null;
  imageError?: string | null;
}

// AI가 만든 초안과 저장 경로 후보를 받는다.
export async function proposeAiPage(
  noteId: string,
  prompt: string,
  selectedText: string,
  signal: AbortSignal,
  scope?: AiContextScope,
): Promise<AiPageProposal> {
  const { data } = await api.post<AiPageProposal>(
    `/notes/${noteId}/ai-page-draft`,
    { prompt, selectedText, scope },
    { headers: await noteCsrfHeaders(), signal },
  );
  return data;
}

export async function saveAiPage(
  parentId: string,
  title: string,
  content: string,
  image?: AiPageImage,
): Promise<string> {
  let body: { title: string; content: string } | FormData = { title, content };
  if (image) {
    // 미리보기와 같은 이미지 바이트를 본문과 함께 전송한다.
    const form = new FormData();
    form.append(
      "draft",
      new Blob([JSON.stringify(body)], { type: "application/json" }),
    );
    form.append("image", aiImageFile(image));
    body = form;
  }

  const { data } = await api.post<{ pageId: number }>(
    `/notes/${parentId}/ai-page`,
    body,
    { headers: await noteCsrfHeaders() },
  );
  return String(data.pageId);
}
//웹이 summary와 captures를 함께 받음
export type AiTokenUsage = {
  provider: string;
  inputTokens: number | null;
  outputTokens: number | null;
  outputLimit: number | null;
  imageInputTokens?: number | null;
  rateLimit?: {
    tokenLimit: number | null;
    remainingTokens: number | null;
    resetAfter: string | null;
  } | null; //토큰게이지
};

export type WidgetSummaryResult = {
  usage?: AiTokenUsage[];
  summary: string;
  captures: { captureIndex: number; description: string }[];
};

//메모, 캡처를 백엔드로 보냄
export async function summarizeWidgetDraft(
  text: string,
  images: (string | Blob)[],
  useBoth = false,
  prompt = "",
  captureFocus = "",
): Promise<WidgetSummaryResult> {
  const form = new FormData();
  form.append("text", text);
  form.append("useBoth", String(useBoth));
  form.append("captureFocus", captureFocus.trim());
  form.append("prompt", prompt.trim());

  for (const [index, image] of images.entries()) {
    // PNG 데이터 URL을 요청에 첨부할 Blob으로 읽는다.
    const blob =
      typeof image === "string" ? await (await fetch(image)).blob() : image;
    form.append("images", blob, `capture-${index + 1}.png`);
  }

  const { data } = await api.post<WidgetSummaryResult>( //정리결과를보냄
    "/notes/widget-summary",
    form,
    { headers: await noteCsrfHeaders() }, //토큰만 넣기
  );

  return data;
}

//블록이동 타입
export async function moveNoteBlockBetweenNotes(
  sourceNoteId: string,
  targetNoteId: string,
  blockId: string,
  targetBlockId: string | null,
  position: BlockDropPosition | "end",
): Promise<void> {
  await api.post(
    `/notes/${sourceNoteId}/blocks/move`,
    { targetNoteId: Number(targetNoteId), blockId, targetBlockId, position },
    { headers: await noteCsrfHeaders() },
  );
}

export async function trashNote(noteId: string): Promise<void> {
  //휴지통
  await api.delete(`/notes/${noteId}`, {
    headers: await noteCsrfHeaders(),
  });
}

export async function fetchTrashedNotes(signal?: AbortSignal): Promise<Note[]> {
  //AbortSignal :요청을 취소하라는 신호를 전달하는 타입
  const { data } = await api.get<Note[]>("/notes/trash", { signal });
  return data;
}

export async function permanentlyDeleteNote(noteId: number): Promise<void> {
  await api.delete(`/notes/trash/${noteId}`, {
    headers: await noteCsrfHeaders(),
  });
}

export async function restoreNote(noteId: number): Promise<void> {
  await api.patch(`/notes/trash/${noteId}/restore`, null, {
    headers: await noteCsrfHeaders(),
  }); //복원할 노트 번호를 url로 전달
}

//휴지통 전체 비우기
export async function emptyTrash(): Promise<void> {
  await api.delete("/notes/trash", {
    headers: await noteCsrfHeaders(),
  });
}

//휴지통 상세화면-> 한건만조회
export async function fetchTrashDetail(
  noteId: string,
  signal?: AbortSignal,
): Promise<Note> {
  const { data } = await api.get<Note>(`/notes/trash/${noteId}`, { signal });
  return data;
}
//즐겨찾기
export async function fetchFavoriteNotes(
  signal?: AbortSignal,
): Promise<Note[]> {
  const { data } = await api.get<Note[]>("/notes/favorites", { signal });
  return data;
}

export async function addFavoriteNote(noteId: number): Promise<void> {
  await api.put(`/notes/${noteId}/favorite`, undefined, {
    headers: await noteCsrfHeaders(),
  });
}

export async function removeFavoriteNote(noteId: number): Promise<void> {
  await api.delete(`/notes/${noteId}/favorite`, {
    headers: await noteCsrfHeaders(),
  });
}
//카테고리 조회
export async function fetchNoteCategories(
  signal?: AbortSignal,
): Promise<NoteCategory[]> {
  const { data } = await api.get<NoteCategory[]>("/notes/categories", {
    signal,
  }); //로그인한 회원의 카테고리 배열을 가져옴
  return data;
}
//(내자료)새카테고리를 만듬
export async function createNoteCategory(name: string): Promise<number> {
  const { data } = await api.post<number>(
    "/notes/categories",
    { name },
    { headers: await noteCsrfHeaders() },
  );
  return data;
}

//기본 자료를 카테고리로 옮기는 함수

export async function changeNoteCategory(
  noteId: number,
  categoryId: number | null,
): Promise<void> {
  await api.patch(
    `/notes/${noteId}/category`,
    { categoryId },
    { headers: await noteCsrfHeaders() },
  );
}
// 하위 페이지를 내 자료의 카테고리로 옮긴다.
export async function moveChildNoteToCategory(
  noteId: string,
  categoryId: number,
): Promise<void> {
  await api.patch(
    `/notes/${noteId}/move-to-category`,
    { categoryId },
    { headers: await noteCsrfHeaders() },
  );
}

//카테고리 이름 변경 삭제
export async function renameNoteCategory(
  categoryId: number,
  name: string,
): Promise<void> {
  await api.patch(
    `/notes/categories/${categoryId}`,
    { name },
    { headers: await noteCsrfHeaders() },
  );
}

export async function deleteNoteCategory(categoryId: number): Promise<void> {
  await api.delete(`/notes/categories/${categoryId}`, {
    headers: await noteCsrfHeaders(),
  });
}

export type GeminiModelUsage = {
  model: string;
  requests: number;
  inputTokens: number;
  resetAt: number;
};

export async function fetchGeminiUsage(signal: AbortSignal) {
  const { data } = await api.get<GeminiModelUsage[]>("/notes/ai-usage/gemini", { signal });
  return data;
}
