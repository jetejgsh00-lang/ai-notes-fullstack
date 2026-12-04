// 서식이 들어간 편집기의 선택 범위를 본문 문자열 기준으로 계산한다.
export function readNoteInput(element: HTMLDivElement) {
  const text = element.textContent ?? "";
  const selection = window.getSelection();
  if (!selection?.rangeCount) return { text, start: text.length, end: text.length };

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

export function selectNoteInput(element: HTMLDivElement, start: number, end = start) {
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

  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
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
