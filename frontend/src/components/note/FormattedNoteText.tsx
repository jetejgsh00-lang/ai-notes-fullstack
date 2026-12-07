import { noteTextColors, noteTextFonts } from "../../types/NoteBlock";
import { formattedTextRuns, type FormattableTextBlock } from "../../utils/noteTextFormats";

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
