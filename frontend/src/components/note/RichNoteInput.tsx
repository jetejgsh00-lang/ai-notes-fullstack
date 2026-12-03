import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { noteTextColors, noteTextFonts, type NoteBlock } from "../../types/NoteBlock";
import { formattedTextRuns } from "../../utils/noteTextFormats";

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

type Props = Omit<ComponentProps<"div">, "onInput"> & {
  block: Extract<NoteBlock, { type: "TEXT" }>;
  text: string;
  onTextInput: (element: HTMLDivElement) => void;
};

export default function RichNoteInput({ block, text, onTextInput, ...props }: Props) {
  const input = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const previousRuns = useRef("");

  useLayoutEffect(() => {
    const element = input.current;
    if (!element || composing.current) return;

    const runs = formattedTextRuns({ ...block, text });
    const signature = JSON.stringify(runs);
    if (signature === previousRuns.current && element.textContent === text) return;

    const selection = window.getSelection();
    const anchor = selection?.anchorNode;
    const restoreSelection = anchor != null && element.contains(anchor);
    const { start, end } = readNoteInput(element);
    const nodes = runs.map(({ text, format }) => {
      const span = document.createElement("span");
      span.textContent = text;
      if (format?.fontFamily) span.style.fontFamily = noteTextFonts[format.fontFamily]?.family ?? "";
      if (format?.fontSize) span.style.fontSize = `${format.fontSize}px`;
      if (format?.bold) span.style.fontWeight = "700";
      if (format?.color) span.style.color = noteTextColors[format.color];
      return span;
    });
    const current = Array.from(element.childNodes);
    const sameNodes = current.length === nodes.length &&
      nodes.every((node, index) => node.isEqualNode(current[index]));
    const plainInput = runs.every(({ format }) => !format) &&
      element.textContent === text &&
      current.every((node) => node.nodeType === Node.TEXT_NODE ||
        (node instanceof HTMLSpanElement && node.attributes.length === 0 &&
          Array.from(node.childNodes).every((child) => child.nodeType === Node.TEXT_NODE)));
    if (sameNodes || plainInput) {
      previousRuns.current = signature;
      return;
    }

    element.replaceChildren(...nodes);
    previousRuns.current = signature;
    if (restoreSelection) {
      selectNoteInput(element, Math.min(start, text.length), Math.min(end, text.length));
    }
  }, [block, text]);

  return (
    <div
      {...props}
      ref={input}
      className="note-rich-input"
      role="textbox"
      aria-multiline="true"
      aria-placeholder="/를 눌러 블록을 삽입하세요"
      data-empty={!text}
      contentEditable
      suppressContentEditableWarning
      onInput={(event) => {
        if (!composing.current) onTextInput(event.currentTarget);
      }}
      onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={(event) => {
        composing.current = false;
        onTextInput(event.currentTarget);
      }}
      onPaste={(event) => {
        if (Array.from(event.clipboardData.files).some((file) => file.type.startsWith("image/"))) return;
        event.preventDefault();
        insertNoteInputText(event.currentTarget, event.clipboardData.getData("text/plain"));
        onTextInput(event.currentTarget);
      }}
    />
  );
}
