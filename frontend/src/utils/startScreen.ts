export type StartScreen = "welcome" | "notes" | "recent";

// 저장한 설정이 없거나 지원하지 않는 값이면 환영 화면을 연다.
export function parseStartScreen(value: string | null): StartScreen {
  return value === "notes" || value === "recent" ? value : "welcome";
}

export function readStartScreen(memberId: number): StartScreen {
  return parseStartScreen(localStorage.getItem(`ai-notes-start-screen-${memberId}`));
}

export function saveStartScreen(memberId: number, screen: StartScreen) {
  localStorage.setItem(`ai-notes-start-screen-${memberId}`, screen);
}

// 최근 노트로 시작할 수 있도록 마지막으로 연 자료 번호를 회원별로 기억한다.
export function rememberRecentNote(memberId: number, noteId: number) {
  localStorage.setItem(`ai-notes-recent-note-${memberId}`, String(noteId));
}

export function readRecentNote(memberId: number): string | null {
  const id = localStorage.getItem(`ai-notes-recent-note-${memberId}`);
  return id && /^[1-9]\d*$/.test(id) ? id : null;
}
