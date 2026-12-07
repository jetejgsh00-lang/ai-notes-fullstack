export type StartScreen = "welcome" | "notes" | "recent";

export function parseStartScreen(value: string | null): StartScreen {
  return value === "notes" || value === "recent" ? value : "welcome";
}

export function readStartScreen(memberId: number): StartScreen {
  return parseStartScreen(localStorage.getItem(`ai-notes-start-screen-${memberId}`));
}

export function saveStartScreen(memberId: number, screen: StartScreen) {
  localStorage.setItem(`ai-notes-start-screen-${memberId}`, screen);
}

export function rememberRecentNote(memberId: number, noteId: number) {
  localStorage.setItem(`ai-notes-recent-note-${memberId}`, String(noteId));
}

export function readRecentNote(memberId: number): string | null {
  const id = localStorage.getItem(`ai-notes-recent-note-${memberId}`);
  return id && /^[1-9]\d*$/.test(id) ? id : null;
}
