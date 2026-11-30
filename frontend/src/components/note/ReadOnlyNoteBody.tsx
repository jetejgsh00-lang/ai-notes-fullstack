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
                {block.text}
              </p>
            ) : null;
          case "HEADING": {
            const Heading =
              block.level === 1 ? "h3" : block.level === 2 ? "h4" : "h5";
            return <Heading key={block.id}>{block.text}</Heading>;
          }
          case "TABLE":
            return (
              <table key={block.id}>
                <tbody>
                  {block.cells.map((row, rowIndex) => (
                    <tr key={rowIndex}>
                      {row.map((cell, columnIndex) => (
                        <td key={columnIndex}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
            case "IMAGE":
            return (
              <img key={block.id} src={block.src} alt={block.alt} style={{display:"block", maxWidth:"100%", maxHeight:400}} />
            )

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
