import { noteHeadingLevels, noteTextFonts } from "../../types/NoteBlock";
import { getTableColumnWidths, getTableRowHeight } from "../../utils/noteBlocks";
import FormattedNoteText from "./FormattedNoteText";
import { readNoteBlocks } from "../../utils/noteBlocks";
import { Link } from "react-router-dom";
// ReadOnlyNoteBody 함수 선언 (블록 클릭시 하위페이지열림)
export default function ReadOnlyNoteBody({
  content,
  noteId,
  getPageHref,
  fitPreview = false,
}: {
  content: string;
  noteId: number;
  getPageHref?: (pageId: number) => string;
  fitPreview?: boolean;
}) {
  return (
    <div>
      {readNoteBlocks(content, String(noteId)).map((block) => {
        switch (block.type) {
          case "DIVIDER":
            return <hr key={block.id} className="note-divider" />;
          case "TEXT":
            return block.text ? (
              <p key={block.id} style={{ whiteSpace: "pre-wrap" }}>
                {block.listNumber !== undefined && <span className="note-list-marker">{block.listNumber}. </span>}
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
            const tableWidth = widths.reduce((sum, width) => sum + width, 0);
            const rowHeight = getTableRowHeight(block);
            const header = block.headerRow === true ? block.cells[0] : undefined;
            const body = header ? block.cells.slice(1) : block.cells;
            return (
              <div className="note-table-scroll" key={block.id}>
                <table
                  className="note-sized-table"
                  style={{ width: fitPreview ? `min(100%, ${tableWidth}px)` : tableWidth }}
                >
                  <colgroup>
                    {widths.map((width, index) => (
                      <col key={index} style={{ width: fitPreview ? `${width / tableWidth * 100}%` : width }} />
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
              <img
                key={block.id}
                src={block.src}
                alt={block.alt}
                style={{
                  display: "block",
                  width: "auto",
                  height: "auto",
                  maxWidth: "100%",
                  maxHeight: fitPreview ? "min(400px, 42dvh)" : 400,
                  objectFit: "contain",
                }}
              />
            )

          case "CODE":
            // 코드의 줄바꿈과 들여쓰기를 그대로 표시한다.
            return (
              <pre
                key={block.id}
                style={{
                  padding: block.compact ? "0.35rem 0.55rem" : 16,
                  width: block.compact ? "fit-content" : undefined,
                  maxWidth: block.compact ? "100%" : undefined,
                  boxSizing: "border-box",
                  borderRadius: 8,
                  background: "var(--code-bg, #f5f5f5)",
                  overflowX: "auto",
                  fontFamily: (block.fontFamily && noteTextFonts[block.fontFamily]?.family) || "var(--note-code-font, monospace)",
                }}
              >
                <code style={{ fontFamily: "inherit" }}><FormattedNoteText block={block} /></code>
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
