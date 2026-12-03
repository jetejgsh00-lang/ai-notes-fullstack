import { noteTextColors, noteTextFonts, type NoteBlock } from "../../types/NoteBlock";
import { formattedTextRuns } from "../../utils/noteTextFormats";

export default function FormattedNoteText({ block }: { block: Extract<NoteBlock, { type: "TEXT" }> }) {
  return formattedTextRuns(block).map(({ text, format }, index) => (
    <span
      key={index}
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
