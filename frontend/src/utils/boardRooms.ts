// 게시판 목록과 글쓰기 화면에서 사용할 게시판별 이름과 아이콘을 관리한다.
export const boardRooms = [
  { id: "questions", icon: "help", name: "질문방", description: "공부나 프로젝트에서 막힌 부분을 물어보세요." },
  { id: "resources", icon: "notes", name: "자료 공유방", description: "정리한 노트와 참고 자료를 공유하세요." },
  { id: "free", icon: "chat", name: "자유게시판", description: "자유롭게 이야기를 나누세요." },
] as const;

export type BoardRoomId = (typeof boardRooms)[number]["id"];

export function findBoardRoom(id: string | null | undefined) {
  return boardRooms.find((room) => room.id === id);
}
