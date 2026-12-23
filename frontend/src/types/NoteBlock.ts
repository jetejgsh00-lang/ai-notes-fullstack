export interface NoteTextFormat {
  fontFamily?: keyof typeof noteTextFonts;
  fontSize?: 14 | 16 | 20 | 24 | 32;
  bold?: boolean;
  code?: boolean;
  color?: "red" | "blue" | "green" | "purple";
}

// 한 블록 안에서 글자 서식이 적용되는 시작점과 끝점을 기록한다.
export interface NoteTextRange extends NoteTextFormat {
  start: number;
  end: number;
}

export const noteTextFonts = {
  serif: {
    label: "명조",
    family: '"Noto Serif KR", "바탕", Batang, Georgia, serif',
  },
  mono: {
    label: "고정폭",
    family: 'D2Coding, Consolas, "Malgun Gothic", monospace',
  },
  malgun: {
    label: "맑은 고딕",
    family: '"맑은 고딕", "Malgun Gothic", sans-serif',
  },
  gulim: { label: "굴림", family: '"굴림", Gulim, sans-serif' },
  dotum: { label: "돋움", family: '"돋움", Dotum, sans-serif' },
  gungsuh: { label: "궁서", family: '"궁서", Gungsuh, serif' },
} as const;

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

// 같은 행에 놓인 블록은 rowId를 공유하고 실제 내용은 종류별로 구분한다.
export type NoteBlock = { id: string; rowId?: string } & (
  | {
      type: "TEXT";
      text: string;
      listNumber?: number;
      format?: NoteTextFormat;
      formats?: NoteTextRange[];
    }
  | { type: "HEADING"; text: string; level: NoteHeadingLevel; format?: NoteTextFormat; formats?: NoteTextRange[] }
  | {
      type: "TABLE";
      cells: string[][];
      columnWidths?: number[];
      rowHeight?: number;
      headerRow?: boolean;
      headerColumn?: boolean;
    }
  | {
      type: "PAGE";
      pageId: number;
      reference?: boolean;
      referenceTitle?: string;
    }
  | { type: "IMAGE"; src: string; alt: string }
  | { type: "CODE"; text: string; language: string; compact?: boolean; fontFamily?: NoteTextFormat["fontFamily"]; format?: NoteTextFormat; formats?: NoteTextRange[] }
  | { type: "DIVIDER" }
  | { type: "SITE_LINK"; url: string }
  | { type: "FILE"; fileId: string; name: string }
);
export type SlashMenuOption =
  | Exclude<NoteBlock["type"], "IMAGE" | "DIVIDER" | "SITE_LINK" | "FILE">
  | "COMPACT_CODE"
  | "SUBPAGE"
  | "LINKPAGE";
