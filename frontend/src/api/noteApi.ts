import api from "./axios";
import type { Note } from "../types/Note";

export async function fetchNotes(): Promise<Note[]> {
  const response = await api.get<Note[]>("/notes");
  return response.data;
}

export async function createNote(
  title: string,
  content: string,
  parentNoteId: number | null = null,
): Promise<void> {
  await api.post(
    "/notes",
    { title, content, parentNoteId },
    { headers: await noteCsrfHeaders() },
  );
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
