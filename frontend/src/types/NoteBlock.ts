export interface NoteTextFormat {
  fontSize?: 14 | 16 | 20 | 24 | 32;
  bold?: boolean;
  color?: "red" | "blue" | "green" | "purple";
}

export interface NoteTextRange extends NoteTextFormat {
  start: number;
  end: number;
}

export const noteTextColors = {
  red: "light-dark(#a32238, #ffa2ad)",
  blue: "light-dark(#194e9c, #9ec5ff)",
  green: "light-dark(#176349, #86e0bd)",
  purple: "light-dark(#6937a6, #d4b2ff)",
} as const;
export const noteHeadingLevels = [
  { level: 1, label: "큰 제목", size: "1.6rem", tag: "h2" },
  { level: 2, label: "중간 제목", size: "1.3rem", tag: "h3" },
  { level: 3, label: "작은 제목", size: "1.1rem", tag: "h4" },
  { level: 4, label: "더 작은 제목", size: "1rem", tag: "h5" },
  { level: 5, label: "가장 작은 제목", size: "0.9rem", tag: "h6" },
] as const;

export type NoteHeadingLevel = (typeof noteHeadingLevels)[number]["level"];

export type NoteBlock = { id: string; rowId?: string } & (
  | { type: "TEXT"; text: string; format?: NoteTextFormat; formats?: NoteTextRange[] }
  | { type: "HEADING"; text: string; level: NoteHeadingLevel }
  | { type: "TABLE"; cells: string[][]; columnWidths?: number[]; rowHeight?: number; headerRow?: boolean; headerColumn?: boolean }
  | { type: "PAGE"; pageId: number; reference?: boolean; referenceTitle?: string }
  | { type: "IMAGE"; src: string; alt: string }
  | { type: "CODE"; text: string; language: string }
);
export type SlashMenuOption =
  | Exclude<NoteBlock["type"], "IMAGE">
  | "SUBPAGE";
