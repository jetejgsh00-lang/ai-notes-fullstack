// 상위 페이지, 카테고리와 휴지통 상태를 포함한 개인 자료 정보다.
export interface Note {
  id: number;
  userId: number;
  parentNoteId: number | null;
  title: string;
  content: string;
  aiContent: string | null;
  createAt: string;
  updatedAt: string;
  deletedAt: string | null;
  categoryId: number | null;
}
