import { noteTextColors, noteTextFonts } from "../../types/NoteBlock";
import { formattedTextRuns, type FormattableTextBlock } from "../../utils/noteTextFormats";

// 글자 서식이 달라지는 지점마다 구간을 나눠 읽기 화면에 표시한다.
export default function FormattedNoteText({ block }: { block: FormattableTextBlock }) {
  return formattedTextRuns(block).map(({ text, format }, index) => (
    <span
      key={index}
      className={format?.code ? "note-inline-code" : undefined}
      style={{
        fontFamily: format?.fontFamily ? noteTextFonts[format.fontFamily]?.family : undefined,
        fontSize: format?.fontSize,
        fontWeight: format?.bold ? 700 : undefined,
        color: format?.color ? noteTextColors[format.color] : undefined,
      }}
    >
      {text}
    </span>
  ));
}
