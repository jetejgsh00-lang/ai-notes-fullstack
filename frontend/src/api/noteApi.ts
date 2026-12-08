import api from "./axios";

import type { NoteCategory } from "../types/NoteCategory";
import type { BlockDropPosition } from "../utils/noteBlocks";
import type { Note } from "../types/Note";

export async function fetchNotes(): Promise<Note[]> {
  const response = await api.get<Note[]>("/notes");
  return response.data;
}
//noteCsrfHeaders 서버에서 CSRF 토큰을 받아 요청해더로 만듬
//CSRF 토큰: 외부에서 접촉을 막기위한 확인값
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

async function noteCsrfHeaders(): Promise<Record<string, string>> {
  const { data } = await api.get<{ headerName: string; token: string }>(
    "/users/csrf",
  );
  return { [data.headerName]: data.token };
}
//사진을 서버로 보냄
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
//ai 노트요약
export async function summarizeNote(
  noteId: string,
  prompt = "",
  previousAnswer?: string, //이어서 질문
  selectedText?: string,
  signal?: AbortSignal,
): Promise<string> {
  const { data } = await api.post<{ summary: string }>(
    `/notes/${noteId}/ai-summary`,
    { prompt, previousAnswer, selectedText },
    { headers: await noteCsrfHeaders(), signal },
  );
  return data.summary;
}
//메모, 캡처를 백엔드로 보냄
export async function summarizeWidgetDraft(
  text: string,
  images: string[],
): Promise<string> {
  const form = new FormData();
  form.append("text", text);

  for (const [index, image] of images.entries()) {
    //미리보기data url를 PNG로 변환
    const response = await fetch(image);
    const blob = await response.blob();
    form.append("images", blob, `capture-${index + 1}.png`);
  }

  const { data } = await api.post<{ summary: string }>( //정리결과를보냄
    "/notes/widget-summary",
    form,
    { headers: await noteCsrfHeaders() }, //토큰만 넣기
  );

  return data.summary;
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
