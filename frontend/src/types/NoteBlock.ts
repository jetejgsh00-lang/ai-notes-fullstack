// Text타입으로하면 오타를 잡아준다.
export type NoteBlock =
  | { id: string; type: "TEXT"; text: string }
  | { id: string; type: "HEADING"; text: string; level: 1 | 2 | 3 }
  | { id: string; type: "TABLE"; cells: string[][] }
  | { id: string; type: "PAGE"; pageId: number }
//cells 표
  | {id: string; type: "IMAGE"; src: string; alt: string};
export type SlashMenuOption =
  | Exclude<NoteBlock["type"], "IMAGE">
  | "SUBPAGE";
