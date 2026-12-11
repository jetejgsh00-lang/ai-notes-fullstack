import type { NoteBlock } from "../../types/NoteBlock";
import { ActionIcon } from "../IconButton";

// 서버가 소유 계정을 확인하고 파일을 다운로드로 전달한다.
export default function NoteFileLink({ block }: { block: Extract<NoteBlock, { type: "FILE" }> }) {
  return (
    <a className="note-file-link" href={`/api/notes/files/${block.fileId}`}
      download={block.name} title={block.name} onClick={(event) => event.stopPropagation()}>
      <ActionIcon icon="pdfExport" />
      <span>{block.name}</span>
    </a>
  );
}
