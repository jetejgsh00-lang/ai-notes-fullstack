export type NoteSelectionRange = {
  start: { blockId: string; offset: number };
  end: { blockId: string; offset: number };
};
// 서식이 들어간 편집기의 선택 범위를 본문 문자열 기준으로 계산한다.
export function readNoteInput(element: HTMLDivElement) {
  const text = element.textContent ?? "";
  const selection = window.getSelection();
  if (!selection?.rangeCount)
    return { text, start: text.length, end: text.length };

  const range = selection.getRangeAt(0);
  if (!element.contains(range.commonAncestorContainer)) {
    return { text, start: text.length, end: text.length };
  }
  const prefix = document.createRange();
  prefix.selectNodeContents(element);
  prefix.setEnd(range.startContainer, range.startOffset);
  const start = prefix.toString().length;
  return { text, start, end: start + range.toString().length };
}

// 입력 요소에서 선택한 시작점과 끝점을 글자 위치로 읽는다.
export function getNoteInputRange(
  element: HTMLElement,
  start: number,
  end = start,
) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  let offset = 0;
  let foundStart = false;

  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.textContent?.length ?? 0;
    if (!foundStart && start <= offset + length) {
      range.setStart(node, start - offset);
      foundStart = true;
    }
    if (foundStart && end <= offset + length) {
      range.setEnd(node, end - offset);
      break;
    }
    offset += length;
  }

  return range;
}

export function selectNoteInput(element: HTMLDivElement, start: number, end = start) {
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(getNoteInputRange(element, start, end));
}

export function insertNoteInputText(element: HTMLDivElement, value: string) {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return;
  const range = selection.getRangeAt(0);
  if (!element.contains(range.commonAncestorContainer)) return;
  range.deleteContents();
  const node = document.createTextNode(value);
  range.insertNode(node);
  range.setStartAfter(node);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

//드래그의 시작과 끝을 블록 ID와 글자 위치로 읽음
export function readNoteSelectionRange( //실제로 잡은 선택 범위
  editor: HTMLElement,
  explicitRange?: Range,
): NoteSelectionRange | null {
  const selection = window.getSelection();
  const range = explicitRange ?? (selection?.rangeCount ? selection.getRangeAt(0) : null);
  if (!range || range.collapsed) return null;

  function readPoint(node: Node, offset: number) {
    const element = node instanceof Element ? node : node.parentElement;
    const input = element?.closest(".note-rich-input");
    const blockId =
      input?.closest<HTMLElement>("[data-block-id]")?.dataset.blockId;

    if (!input || !blockId || !editor.contains(input)) return null;

    const prefix = document.createRange(); //블록의 맨 앞부터 마우스로 선택을 시작한 위치(text 선택)
    prefix.selectNodeContents(input);
    prefix.setEnd(node, offset);

    return { blockId, offset: prefix.toString().length };
  }

  const start = readPoint(range.startContainer, range.startOffset);
  const end = readPoint(range.endContainer, range.endOffset);

  return start && end ? { start, end } : null;
}
