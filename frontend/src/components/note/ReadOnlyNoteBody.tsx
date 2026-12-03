import { noteHeadingLevels } from "../../types/NoteBlock";
import { getTableColumnWidths, getTableRowHeight } from "../../utils/noteBlocks";
import FormattedNoteText from "./FormattedNoteText";
import { readNoteBlocks } from "../../utils/noteBlocks";
import { Link } from "react-router-dom";
// ReadOnlyNoteBody 함수 선언 (블록 클릭시 하위페이지열림)
export default function ReadOnlyNoteBody({
  content,
  noteId,
  getPageHref,
}: {
  content: string;
  noteId: number;
  getPageHref?: (pageId: number) => string;
}) {
  return (
    <div>
      {readNoteBlocks(content, String(noteId)).map((block) => {
        switch (block.type) {
          case "TEXT":
            return block.text ? (
              <p key={block.id} style={{ whiteSpace: "pre-wrap" }}>
                <FormattedNoteText block={block} />
              </p>
            ) : null;
          case "HEADING": {
            const heading = noteHeadingLevels[block.level - 1];
            const Heading = heading.tag;
            return (
              <Heading key={block.id} className="note-block-heading" style={{ fontSize: heading.size }}>
                {block.text}
              </Heading>
            );
          }
          case "TABLE": {
            const widths = getTableColumnWidths(block);
            const rowHeight = getTableRowHeight(block);
            const header = block.headerRow === true ? block.cells[0] : undefined;
            const body = header ? block.cells.slice(1) : block.cells;
            return (
              <div className="note-table-scroll" key={block.id}>
                <table
                  className="note-sized-table"
                  style={{ width: widths.reduce((sum, width) => sum + width, 0) }}
                >
                  <colgroup>
                    {widths.map((width, index) => (
                      <col key={index} style={{ width }} />
                    ))}
                  </colgroup>
                  {header && (
                    <thead>
                      <tr style={{ height: rowHeight }}>{widths.map((_, index) => (
                        <th key={index} scope="col">{header[index]}</th>
                      ))}</tr>
                    </thead>
                  )}
                  <tbody>
                    {body.map((row, rowIndex) => (
                      <tr key={rowIndex} style={{ height: rowHeight }}>{widths.map((_, index) => (
                        block.headerColumn === true && index === 0 ? (
                          <th key={index} scope="row">{row[index]}</th>
                        ) : (
                          <td key={index}>{row[index]}</td>
                        )
                      ))}</tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
            case "IMAGE":
            return (
              <img key={block.id} src={block.src} alt={block.alt} style={{display:"block", maxWidth:"100%", maxHeight:400}} />
            )

          case "CODE":
            // 코드의 줄바꿈과 들여쓰기를 그대로 표시한다.
            return (
              <pre
                key={block.id}
                style={{
                  padding: 16,
                  borderRadius: 8,
                  background: "var(--code-bg, #f5f5f5)",
                  overflowX: "auto",
                  fontFamily: "var(--note-code-font, monospace)",
                }}
              >
                <code>{block.text}</code>
              </pre>
            );
          case "PAGE":
            return (
              <p key={block.id}>
                {getPageHref ? (
                  <Link to={getPageHref(block.pageId)}>
                    하위 페이지 · {block.pageId}
                  </Link>
                ) : (
                  `하위 페이지 · ${block.pageId}`
                )}
              </p>
            );
        }
      })}
    </div>
  );
}
