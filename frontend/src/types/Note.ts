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
