import type { NoteBlock } from "../types/NoteBlock";

//휴지통 상세읽기
function isNoteBlock(value: unknown): value is NoteBlock {
  if (typeof value !== "object" || value == null) return false;
  if (!("id" in value) || typeof value.id !== "string") return false;
  if (!("type" in value)) return false;

  switch (value.type) {
    case "TEXT":
      return "text" in value && typeof value.text === "string";

    case "HEADING":
      return (
        "text" in value &&
        typeof value.text === "string" &&
        "level" in value &&
        (value.level === 1 || value.level === 2 || value.level === 3)
      );

    case "TABLE":
      return (
        "cells" in value &&
        Array.isArray(value.cells) &&
        value.cells.every(
          (row) =>
            Array.isArray(row) && row.every((cell) => typeof cell === "string"),
        )
      );
      case "IMAGE" :
      return (
        "src" in value &&
        typeof value.src === "string" &&
        "alt" in value &&
        typeof value.alt === "string"
      );

    case "PAGE":
      return (
        "pageId" in value &&
        typeof value.pageId === "number" &&
        Number.isSafeInteger(value.pageId) &&
        value.pageId > 0
      );

    default:
      return false;
  }
}

export function ensureTextBlock(blocks: NoteBlock[]): NoteBlock[] {
  if (blocks.some((block) => block.type === "TEXT")) return blocks;

  let id = "body";
  while (blocks.some((block) => block.id === id)) id += "-text";
  return [...blocks, { id, type: "TEXT", text: "" }];
}

export function readNoteBlocks(content: string, noteId: string): NoteBlock[] {
  try {
    const parsed: unknown = JSON.parse(content);

    if (Array.isArray(parsed) && parsed.every(isNoteBlock)) {
      return ensureTextBlock(parsed);
    }
  } catch {
    //일반 텍스트로 저장한 노트는 JSON으로 못읽어서 밑에서 처리
  }
  return [{ id: `${noteId}-body`, type: "TEXT", text: content }];
}
