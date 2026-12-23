import { useLayoutEffect, useRef, type ComponentProps } from "react";
import { noteTextColors, noteTextFonts } from "../../types/NoteBlock";
import { formattedTextRuns, type FormattableTextBlock } from "../../utils/noteTextFormats";

import { insertNoteInputText, readNoteInput, selectNoteInput } from "../../utils/noteInputSelection";

type Props = Omit<ComponentProps<"div">, "onInput"> & {
  block: FormattableTextBlock;
  focusOnMount?: boolean;
  text: string;
  onTextInput: (element: HTMLDivElement) => void;
};

// 글자별 서식을 편집 가능한 영역에 표시하고 입력 중인 선택 범위를 유지한다.
export default function RichNoteInput({ block, text, onTextInput, focusOnMount = false, className, ...props }: Props) {
  const input = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const previousRuns = useRef("");

  useLayoutEffect(() => {
    if (focusOnMount) input.current?.focus({ preventScroll: true });
  }, [focusOnMount]);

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
      if (format?.code) span.classList.add("note-inline-code");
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
      className={className ? "note-rich-input " + className : "note-rich-input"}
      role="textbox"
      aria-multiline="true"
      aria-placeholder={block.type === "CODE" ? "코드 입력" : "/를 눌러 블록을 삽입하세요"}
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
