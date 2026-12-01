// Text타입으로하면 오타를 잡아준다.
export type NoteBlock = { id: string; rowId?: string } & (
  | { type: "TEXT"; text: string }
  | { type: "HEADING"; text: string; level: 1 | 2 | 3 }
  | { type: "TABLE"; cells: string[][] }
  | { type: "PAGE"; pageId: number }
  | { type: "IMAGE"; src: string; alt: string }
  | { type: "CODE"; text: string; language: string }
);
export type SlashMenuOption =
  | Exclude<NoteBlock["type"], "IMAGE">
  | "SUBPAGE";
