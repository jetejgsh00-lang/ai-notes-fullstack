import type { NoteBlock, NoteTextFormat, NoteTextRange } from "../types/NoteBlock";
import type { NoteSelectionRange } from "./noteInputSelection";

export type FormattableTextBlock = Extract<NoteBlock, { type: "TEXT" | "CODE" | "HEADING" }>;

function ranges(block: FormattableTextBlock): NoteTextRange[] {
  if (Array.isArray(block.formats)) {
    return block.formats.filter((range) =>
      range && Number.isInteger(range.start) && Number.isInteger(range.end) &&
      range.start >= 0 && range.end > range.start && range.end <= block.text.length,
    );
  }
  return block.format && block.text ? [{ ...block.format, start: 0, end: block.text.length }] : [];
}

// 잘라낸 구간에 포함된 서식만 남기고 시작 위치를 새 문자열에 맞춘다.
function sliceRanges(block: FormattableTextBlock, start: number, end: number): NoteTextRange[] {
  return ranges(block).flatMap((range) => {
    const left = Math.max(start, range.start);
    const right = Math.min(end, range.end);
    return left < right ? [{ ...range, start: left - start, end: right - start }] : [];
  });
}

export function sliceTextBlock<T extends FormattableTextBlock>(block: T, start: number, end: number, id = block.id): T {
  return { ...block, id, text: block.text.slice(start, end), format: undefined, formats: sliceRanges(block, start, end) };
}

function isFormattableBlock(block: NoteBlock | undefined): block is FormattableTextBlock {
  return block?.type === "TEXT" || block?.type === "CODE" || block?.type === "HEADING";
}

// 여러 블록에 걸친 선택 영역을 경계에서 나눠 선택한 부분만 편집할 수 있게 한다.
export function splitSelectedNoteBlocks(blocks: NoteBlock[], selection: NoteSelectionRange) {
  const first = blocks.findIndex((block) => block.id === selection.start.blockId);
  const last = blocks.findIndex((block) => block.id === selection.end.blockId);
  const start = selection.start.offset;
  const end = selection.end.offset;
  const firstBlock = blocks[first];
  const lastBlock = blocks[last];
  if (first < 0 || last < first || !isFormattableBlock(firstBlock) || !isFormattableBlock(lastBlock) ||
      start < 0 || start > firstBlock.text.length || end < 0 || end > lastBlock.text.length ||
      (first === last && start >= end)) return null;

  // 양 끝은 선택된 글자와 서식만 복사하고 사이에 있는 블록은 그대로 복사한다.
  const selected = first === last
    ? [sliceTextBlock(firstBlock, start, end)]
    : [
        ...(start < firstBlock.text.length ? [sliceTextBlock(firstBlock, start, firstBlock.text.length)] : []),
        ...blocks.slice(first + 1, last),
        ...(end > 0 ? [sliceTextBlock(lastBlock, 0, end)] : []),
      ];
  if (!selected.length) return null;

  const before = sliceTextBlock(firstBlock, 0, start);
  const after = sliceTextBlock(lastBlock, end, lastBlock.text.length);
  const replacement = [
    ...(before.text ? [before] : []),
    ...(after.text ? [{ ...after, id: first === last ? crypto.randomUUID() : after.id }] : []),
  ];
  // 한 블록 안에서 잘라낼 때는 양쪽 글자를 한 블록으로 다시 잇는다.
  const remainder = first === last
    ? [{
        ...before,
        text: before.text + after.text,
        formats: [
          ...ranges(before),
          ...ranges(after).map((range) => ({ ...range, start: range.start + before.text.length, end: range.end + before.text.length })),
        ],
      }]
    : replacement;

  return { first, last, selected, replacement, remainder };
}

export function applyTextFormat<T extends FormattableTextBlock>(block: T, start: number, end: number, change: Partial<NoteTextFormat>): T {
  if (start >= end) return block;
  const selected: NoteTextRange[] = [];
  const addRange = (left: number, right: number, current: NoteTextFormat = {}) => {
    const format = { ...current, ...change };
    if (left >= right || !(format.fontFamily || format.fontSize || format.color || format.bold || format.code)) return;
    selected.push({ ...format, start: left, end: right });
  };

  // 범위 안에 이미 적용된 서식은 유지하고 선택한 속성만 바꾼다.
  let cursor = start;
  for (const range of sliceRanges(block, start, end)) {
    const left = Math.max(cursor, range.start + start);
    const right = range.end + start;
    if (right <= left) continue;
    addRange(cursor, left);
    addRange(left, right, range);
    cursor = right;
  }
  addRange(cursor, end);

  return {
    ...block,
    format: undefined,
    formats: [
      ...sliceRanges(block, 0, start),
      ...selected,
      ...sliceRanges(block, end, block.text.length).map((range) => ({
        ...range, start: range.start + end, end: range.end + end,
      })),
    ],
  };
}

// 글자가 추가되거나 지워진 만큼 서식이 적용되는 범위를 조정한다.
export function editFormattedText<T extends FormattableTextBlock>(block: T, text: string): T {
  if (text === block.text) return block;
  if (!block.formats?.length) return { ...block, text };

  let start = 0;
  while (start < text.length && text[start] === block.text[start]) start++;
  let oldEnd = block.text.length;
  let end = text.length;
  while (oldEnd > start && end > start && block.text[oldEnd - 1] === text[end - 1]) {
    oldEnd--;
    end--;
  }

  const inherited = ranges(block).find((range) => range.start <= start && start < range.end);
  return {
    ...block,
    text,
    formats: [
      ...sliceRanges(block, 0, start),
      ...(inherited && start < end ? [{ ...inherited, start, end }] : []),
      ...sliceRanges(block, oldEnd, block.text.length).map((range) => ({
        ...range, start: range.start + end, end: range.end + end,
      })),
    ],
  };
}

export function textFormatAt(block: FormattableTextBlock, index: number): NoteTextFormat {
  const range = ranges(block).find((item) => item.start <= index && index < item.end);
  return range ? { fontFamily: range.fontFamily, fontSize: range.fontSize, bold: range.bold, color: range.color, code: range.code } : {};
}

// 서식이 달라지는 위치를 기준으로 화면에 표시할 글자 구간을 만든다.
export function formattedTextRuns(block: FormattableTextBlock) {
  const result: { text: string; format?: NoteTextFormat }[] = [];
  let start = 0;
  for (const range of ranges(block)) {
    if (range.start < start) continue;
    if (range.start > start) result.push({ text: block.text.slice(start, range.start) });
    result.push({ text: block.text.slice(range.start, range.end), format: range });
    start = range.end;
  }
  if (start < block.text.length) result.push({ text: block.text.slice(start) });
  return result;
}
