import { noteHeadingLevels } from "../types/NoteBlock";
import type { NoteBlock, NoteTextRange } from "../types/NoteBlock";

// 공백이 섞인 주소나 HTTP와 HTTPS 이외의 링크는 허용하지 않는다.
export function readSiteUrl(value: string): string | undefined {
  const text = value.trim();
  if (!/^https?:\/\//i.test(text) || /\s/.test(text)) return;
  // URL 파서가 일부 제어 문자를 제거하기 전에 입력 자체를 검사한다.
  for (let index = 0; index < text.length; index++) {
    const character = text.charCodeAt(index);
    if (character <= 0x1f || character === 0x7f) return;
  }
  const url = URL.canParse(text) ? new URL(text) : null;
  if (url?.hostname && !url.username && !url.password) return url.href;
}

//휴지통 상세읽기
function isNoteBlock(value: unknown): value is NoteBlock {
  if (typeof value !== "object" || value == null) return false;
  if (!("id" in value) || typeof value.id !== "string") return false;
  if (!("type" in value)) return false;
  if ("rowId" in value && typeof value.rowId !== "string") return false;

  switch (value.type) {
    case "SITE_LINK":
      return "url" in value && typeof value.url === "string" && Boolean(readSiteUrl(value.url));
    case "FILE":
      return "fileId" in value && typeof value.fileId === "string" &&
        /^[0-9a-f-]{36}$/i.test(value.fileId) && "name" in value && typeof value.name === "string";
    case "DIVIDER":
      return true;
    case "TEXT":
      return "text" in value && typeof value.text === "string";

    case "HEADING":
      return (
        "text" in value &&
        typeof value.text === "string" &&
        "level" in value &&
        noteHeadingLevels.some(({ level }) => level === value.level)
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
    case "CODE":
      return (
        "text" in value &&
        typeof value.text === "string" &&
        "language" in value &&
        typeof value.language === "string"
      );
    case "IMAGE":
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
        value.pageId > 0 &&
        (!("reference" in value) || typeof value.reference === "boolean") &&
        (!("referenceTitle" in value) ||
          typeof value.referenceTitle === "string")
      );

    default:
      return false;
  }
}

export function ensureTextBlock(blocks: NoteBlock[]): NoteBlock[] {
  if (blocks.some((block) => block.type === "TEXT")) return blocks;
  return ensureTrailingTextBlock(blocks);
}

// 마지막 블록이 이미지나 표여도 바로 아래에서 글을 이어 쓸 수 있게 한다.
export function ensureTrailingTextBlock(blocks: NoteBlock[]): NoteBlock[] {
  if (blocks.at(-1)?.type === "TEXT") return blocks;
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

export type BlockDropPosition = "before" | "after" | "left" | "right";

// 같은 rowId를 가진 연속된 블록 두 개를 한 줄로 묶는다.
export function groupNoteRows(blocks: NoteBlock[]): NoteBlock[][] {
  const rows: NoteBlock[][] = [];
  for (const block of blocks) {
    const row = rows.at(-1);
    const first = row?.[0];
    if (row?.length === 1 && first?.rowId && first.rowId === block.rowId) {
      row.push(block);
    } else {
      rows.push([block]);
    }
  }
  return rows;
}

function detachBlock(block: NoteBlock): NoteBlock {
  return block.rowId === undefined ? block : { ...block, rowId: undefined };
}

// 여러 블록을 옮길 때 선택된 블록끼리의 순서를 유지한다.
export function moveSelectedNoteBlocks(
  blocks: NoteBlock[],
  ids: string[],
  targetId: string,
  position: "before" | "after",
): NoteBlock[] {
  const selected = new Set(ids);
  if (selected.has(targetId)) return blocks;

  const moving: NoteBlock[] = [];
  const remaining: NoteBlock[][] = [];
  for (const row of groupNoteRows(blocks)) {
    const picked = row.filter((block) => selected.has(block.id));
    const kept = row.filter((block) => !selected.has(block.id));
    // 나란히 놓인 한 쌍에서 일부만 옮기면 두 블록을 독립된 줄로 남긴다.
    moving.push(...(kept.length ? picked.map(detachBlock) : picked));
    if (kept.length) remaining.push(picked.length ? kept.map(detachBlock) : kept);
  }

  const targetRow = remaining.findIndex((row) => row.some((block) => block.id === targetId));
  if (targetRow < 0 || moving.length === 0) return blocks;
  const index = targetRow + (position === "after" ? 1 : 0);
  return [...remaining.slice(0, index).flat(), ...moving, ...remaining.slice(index).flat()];
}

export function moveNoteBlock(
  blocks: NoteBlock[],
  draggedId: string,
  targetId: string,
  position: BlockDropPosition,
  newRowId: string,
): NoteBlock[] {
  if (draggedId === targetId) return blocks;

  const rows = groupNoteRows(blocks);
  const sourceRow = rows.find((row) =>
    row.some((block) => block.id === draggedId),
  );
  const targetRow = rows.find((row) =>
    row.some((block) => block.id === targetId),
  );
  const dragged = sourceRow?.find((block) => block.id === draggedId);
  const target = targetRow?.find((block) => block.id === targetId);
  if (!sourceRow || !targetRow || !dragged || !target) return blocks;

  const beside = position === "left" || position === "right";

  return rows.flatMap((row) => {
    const remaining = row.filter((block) => block.id !== draggedId);
    if (row === targetRow) {
      if (beside) {
        const moved = { ...dragged, rowId: newRowId };
        const anchor = { ...target, rowId: newRowId };
        const pair = position === "left" ? [moved, anchor] : [anchor, moved];
        return remaining.flatMap((block) =>
          block.id === targetId ? pair : [detachBlock(block)],
        );
      }

      // 같은 줄에서 블록을 빼면 남은 블록도 독립된 줄로 되돌린다.
      const targetBlocks =
        row === sourceRow ? remaining.map(detachBlock) : remaining;
      const moved = detachBlock(dragged);
      return position === "before"
        ? [moved, ...targetBlocks]
        : [...targetBlocks, moved];
    }
    return row === sourceRow ? remaining.map(detachBlock) : remaining;
  });
}

export function getTableRowHeight(
  block: Extract<NoteBlock, { type: "TABLE" }>,
) {
  const height = block.rowHeight;
  return typeof height === "number" && Number.isFinite(height)
    ? Math.min(240, Math.max(28, height))
    : undefined;
}

export function getTableColumnWidths(
  block: Extract<NoteBlock, { type: "TABLE" }>,
) {
  const count = block.cells.reduce((max, row) => Math.max(max, row.length), 0);
  return Array.from({ length: count }, (_, index) => {
    const width = block.columnWidths?.[index];
    //자동 열 너비 맞춤
    if (typeof width === "number" && Number.isFinite(width)) {
      return Math.min(640, Math.max(72, width));
    }

    const longest = block.cells.reduce((max, row) => {
      const length = Array.from(row[index] ?? "").reduce(
        (total, char) => total + (char.charCodeAt(0) > 127 ? 2 : 1),
        0,
      );

      return Math.max(max, length);
    }, 0);

    return longest === 0 ? 144 : Math.min(320, Math.max(88, longest * 7 + 28));
  }); //한글 글자 폭을 더 넓게 잡아 계산하고, 자동 너비는 최대 320px로 제한
}

// 붙여넣기 전에 클립보드 데이터를 노트 블록으로 읽을 수 있는지 확인한다.
export function readCopiedNoteBlocks(data: string): NoteBlock[] {
  try {
    const parsed: unknown = JSON.parse(data);
    if (!Array.isArray(parsed) || !parsed.every(isNoteBlock)) return [];

    // 원본 ID를 재사용하면 편집과 이동 시 같은 블록으로 인식된다.
    return groupNoteRows(parsed).flatMap((row) => {
      const rowId = row.length > 1 ? crypto.randomUUID() : undefined;
      return row.map((block) => ({
        ...block,
        id: crypto.randomUUID(),
        rowId,
        // 복사한 페이지 블록은 원본 하위 페이지를 가리키는 링크다.
        ...(block.type === "PAGE" ? { reference: true } : {}),
      }));
    });
  } catch {
    return [];
  }
}
export function noteHasBodyContent(content: string, noteId: number): boolean {
  return readNoteBlocks(content, String(noteId)).some((block) => {
    switch (block.type) {
      case "TEXT":
      case "HEADING":
      case "CODE":
        return Boolean(block.text.trim());
      case "TABLE":
        return block.cells.some((row) =>
          row.some((cell) => Boolean(cell.trim())),
        );
      case "IMAGE":
      case "SITE_LINK":
      case "FILE":
      case "PAGE":
      case "DIVIDER":
        return true;
    }
  });
}

// 미리보기와 실제 저장 모두 같은 본문/굵은 범위를 사용한다.
function readMarkdownEmphasis(value: string) {
  let text = "";
  let cursor = 0;
  const formats: NoteTextRange[] = [];
  for (const match of value.matchAll(/(?<!\\)\*\*([^*\n]+)\*\*/g)) {
    text += value.slice(cursor, match.index);
    const start = text.length;
    text += match[1];
    formats.push({ start, end: text.length, bold: true });
    cursor = match.index + match[0].length;
  }
  text += value.slice(cursor);
  return formats.length ? { text, formats } : { text };
}

// AI 답변의 마크다운을 편집 가능한 노트 블록으로 나눈다.
export function summaryBlocks(summary: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  let code: { fenceLength: number; language: string; lines: string[] } | null = null;

  // CR(\r)은 있어도 되고 LF(\n)는 반드시 있는 줄바꿈에서 나눈다.
  const lines = summary.split(/\r?\n/);
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const text = line.trim();

    if (code) {
      // 줄 전체가 백틱 3개 이상이면 코드 블록을 닫는다.
      if (/^\x60+$/.test(text) && text.length >= code.fenceLength) {
        blocks.push({
          id: crypto.randomUUID(),
          type: "CODE",
          language: code.language,
          text: code.lines.join("\n"),
        });
        code = null;
      } else {
        code.lines.push(line);
      }
      continue;
    }
    // 줄 시작의 백틱 3개 이상으로 코드를 열고, 바로 뒤의 언어 이름을 그룹 1에 담는다.
    const fence = text.match(/^(\x60{3,})([\w+-]*)$/);
    if (fence) {
      code = { fenceLength: fence[1].length, language: fence[2], lines: [] };
      continue;
    }
    if (!text) continue;
    // 마크다운 구분선을 편집 가능한 구분선 블록으로 만든다.
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(text)) {
      blocks.push({ id: crypto.randomUUID(), type: "DIVIDER" });
      continue;
    }
    //표처리if // 다음 줄이 | --- | --- | 형태면 현재 줄을 표의 제목 행으로 읽는다.
    const separator = lines[index + 1]?.trim();

    if (
      text.includes("|") &&
      separator &&
      /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?$/.test(separator)
    ) {
      const readCells = (row: string) =>
        row
          .trim()
          .replace(/^\||\|$/g, "")
          .split(/(?<!\\)\|/)
          .map((cell) => cell.trim().replaceAll("\\|", "|"));

      const cells = [readCells(text)];
      index++; //마크다운 표 구분선 건너뛰기

      while (lines[index + 1]?.trim().includes("|")) {
        const row = readCells(lines[index + 1]);
        if (row.length !== cells[0].length) break;

        cells.push(row);
        index++;
      }

      blocks.push({
        id: crypto.randomUUID(),
        type: "TABLE",
        cells,
        headerRow: true,
      });
      continue;
    }

    // 줄 시작의 # 1~6개를 그룹 1에, 공백 뒤 제목을 그룹 2에 담는다.
    const heading = text.match(/^(#{1,6})\s+(.+)$/);
    // 줄 시작의 번호와 점 뒤에 공백이 있으면 번호와 본문을 분리한다.
    const numberedItem = text.match(/^(\d{1,9})\.\s+(.+)$/);
    const id = crypto.randomUUID();

    if (heading) {
      const level =
        noteHeadingLevels[
          Math.min(heading[1].length, noteHeadingLevels.length) - 1
        ].level;
      blocks.push({ id, type: "HEADING", level, ...readMarkdownEmphasis(heading[2]) });
    } else if (numberedItem) {
      blocks.push({
        id,
        type: "TEXT",
        listNumber: Number(numberedItem[1]),
        ...readMarkdownEmphasis(numberedItem[2]),
      });
    } else {
      // 줄 시작의 -, *, +와 뒤따르는 공백을 글머리표로 바꾼다.
      blocks.push({ id, type: "TEXT", ...readMarkdownEmphasis(text.replace(/^[-*+]\s+/, "• ")) });
    }
  }

  if (code) {
    blocks.push({
      id: crypto.randomUUID(),
      type: "CODE",
      language: code.language,
      text: code.lines.join("\n"),
    });
  }

  return ensureTrailingTextBlock(blocks);
}
