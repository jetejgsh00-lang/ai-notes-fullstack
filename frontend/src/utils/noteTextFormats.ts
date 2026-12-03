import type { NoteBlock, NoteTextFormat, NoteTextRange } from "../types/NoteBlock";

type TextBlock = Extract<NoteBlock, { type: "TEXT" }>;

function ranges(block: TextBlock): NoteTextRange[] {
  if (Array.isArray(block.formats)) {
    return block.formats.filter((range) =>
      range && Number.isInteger(range.start) && Number.isInteger(range.end) &&
      range.start >= 0 && range.end > range.start && range.end <= block.text.length,
    );
  }
  return block.format && block.text ? [{ ...block.format, start: 0, end: block.text.length }] : [];
}

function sliceRanges(block: TextBlock, start: number, end: number): NoteTextRange[] {
  return ranges(block).flatMap((range) => {
    const left = Math.max(start, range.start);
    const right = Math.min(end, range.end);
    return left < right ? [{ ...range, start: left - start, end: right - start }] : [];
  });
}

export function sliceTextBlock(block: TextBlock, start: number, end: number, id = block.id): TextBlock {
  return { ...block, id, text: block.text.slice(start, end), format: undefined, formats: sliceRanges(block, start, end) };
}

export function applyTextFormat(block: TextBlock, start: number, end: number, change: Partial<NoteTextFormat>): TextBlock {
  if (start >= end) return block;
  const selected: NoteTextRange[] = [];
  const addRange = (left: number, right: number, current: NoteTextFormat = {}) => {
    const format = { ...current, ...change };
    if (left >= right || !(format.fontFamily || format.fontSize || format.color || format.bold)) return;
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

export function editFormattedText(block: TextBlock, text: string): TextBlock {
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

export function textFormatAt(block: TextBlock, index: number): NoteTextFormat {
  const range = ranges(block).find((item) => item.start <= index && index < item.end);
  return range ? { fontFamily: range.fontFamily, fontSize: range.fontSize, bold: range.bold, color: range.color } : {};
}

export function formattedTextRuns(block: TextBlock) {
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
