import { useRef, useState } from "react";
import type { NoteBlock } from "../../types/NoteBlock";
import {
  getTableColumnWidths,
  getTableRowHeight,
} from "../../utils/noteBlocks";

type TableBlock = Extract<NoteBlock, { type: "TABLE" }>;

// 표의 셀을 편집하고 행·열과 크기를 조절한다.
export default function NoteTableEditor({
  block,
  onChange,
}: {
  block: TableBlock;
  onChange: (block: TableBlock) => void;
}) {
  const widths = getTableColumnWidths(block);
  const rowHeight = getTableRowHeight(block);
  const table = useRef<HTMLTableElement>(null);
  const tableResize = useRef<{
    pointerId: number;
    x: number;
    y: number;
    rowHeight: number;
  } | null>(null);
  const [tablePreview, setTablePreview] = useState<{
    columnWidths: number[];
    rowHeight?: number;
  } | null>(null);
  const [draggedColumn, setDraggedColumn] = useState<number | null>(null);
  const [dropColumn, setDropColumn] = useState<number | null>(null);
  const [preview, setPreview] = useState<{
    column: number;
    width: number;
  } | null>(null);
  const resize = useRef<{
    column: number;
    pointerId: number;
    x: number;
    width: number;
  } | null>(null);
  const displayedWidths =
    tablePreview?.columnWidths ??
    widths.map((width, index) =>
      preview?.column === index ? preview.width : width,
    );

  // 열을 옮길 때 모든 행의 셀과 열 너비를 같은 순서로 바꾼다.
  function moveColumn(from: number, to: number) {
    if (from === to || to < 0 || to >= widths.length) return;

    function move<T>(items: T[]) {
      return items.toSpliced(from, 1).toSpliced(to, 0, items[from]);
    }

    onChange({
      ...block,
      cells: block.cells.map((row) =>
        move(widths.map((_, index) => row[index] ?? "")),
      ),
      columnWidths: move(widths),
    });
  }

  function resizedWidth(width: number) {
    return Math.min(640, Math.max(72, Math.round(width)));
  }

  // 표 전체를 드래그한 거리로 열 너비와 행 높이를 조절한다.
  function resizeWholeTable(dx: number, dy: number, startRowHeight: number) {
    const totalWidth = widths.reduce((sum, width) => sum + width, 0);
    const scale = (totalWidth + dx) / totalWidth;
    const nextRowHeight = Math.round(
      startRowHeight + dy / Math.max(1, block.cells.length),
    );
    return {
      columnWidths: widths.map((width) => resizedWidth(width * scale)),
      rowHeight:
        dy === 0 ? rowHeight : Math.min(240, Math.max(28, nextRowHeight)),
    };
  }

  function currentRowHeight() {
    return (
      rowHeight ?? table.current?.rows[0]?.getBoundingClientRect().height ?? 36
    );
  }

  return (
    <div className="note-table-editor">
      <div className="note-table-scroll">
        <table
          ref={table}
          className="note-sized-table"
          aria-label="표"
          style={{
            width: displayedWidths.reduce((sum, width) => sum + width, 0),
          }}
        >
          <colgroup>
            {displayedWidths.map((width, column) => (
              <col key={column} style={{ width }} />
            ))}
          </colgroup>
          <tbody>
            {block.cells.map((row, rowIndex) => {
              const header = block.headerRow === true && rowIndex === 0;

              return (
                <tr
                  key={rowIndex}
                  style={{
                    height: tablePreview ? tablePreview.rowHeight : rowHeight,
                  }}
                >
                  {widths.map((width, column) => {
                    const rowHeader =
                      block.headerColumn === true && column === 0;
                    const Cell = header || rowHeader ? "th" : "td";

                    return (
                      <Cell
                        key={column}
                        scope={header ? "col" : rowHeader ? "row" : undefined}
                        data-column-target={dropColumn === column || undefined}
                        onDragOver={(event) => {
                          if (draggedColumn === null) return;
                          event.preventDefault();
                          event.stopPropagation();
                          event.dataTransfer.dropEffect = "move";
                          setDropColumn(column);
                        }}
                        onDrop={(event) => {
                          if (draggedColumn === null) return;
                          event.preventDefault();
                          event.stopPropagation();
                          moveColumn(draggedColumn, column);
                          setDraggedColumn(null);
                          setDropColumn(null);
                        }}
                      >
                        <textarea
                          rows={1}
                          aria-label={`${rowIndex + 1}행 ${column + 1}열`}
                          value={row[column] ?? ""}
                          onChange={(event) => {
                            const text = event.currentTarget.value;
                            onChange({
                              ...block,
                              cells: block.cells.map((cells, index) =>
                                index === rowIndex
                                  ? widths.map((_, col) =>
                                      col === column
                                        ? text
                                        : (cells[col] ?? ""),
                                    )
                                  : cells,
                              ),
                            });
                          }}
                        />
                        {rowIndex === 0 && (
                          <button
                            type="button"
                            className="note-table-column-move"
                            aria-label={`${column + 1}열 이동`}
                            title="드래그하거나 좌우 화살표로 열 이동"
                            draggable
                            onDragStart={(event) => {
                              event.stopPropagation();
                              event.dataTransfer.effectAllowed = "move";
                              event.dataTransfer.setData(
                                "text/plain",
                                String(column),
                              );
                              setDraggedColumn(column);
                            }}
                            onDragEnd={() => {
                              setDraggedColumn(null);
                              setDropColumn(null);
                            }}
                            onKeyDown={(event) => {
                              if (
                                event.key !== "ArrowLeft" &&
                                event.key !== "ArrowRight"
                              )
                                return;
                              event.preventDefault();
                              moveColumn(
                                column,
                                column + (event.key === "ArrowLeft" ? -1 : 1),
                              );
                            }}
                          >
                            ⋮⋮
                          </button>
                        )}
                        <button
                          type="button"
                          className="note-table-column-resize"
                          aria-label={`${rowIndex + 1}행 ${column + 1}열 너비 조절`}
                          title="드래그하거나 좌우 화살표로 너비 조절"
                          onPointerDown={(event) => {
                            // 여러 손가락이 닿더라도 처음 누른 손잡이의 이동을 추적한다.
                            if (event.button !== 0 || resize.current || tableResize.current) return;
                            event.currentTarget.setPointerCapture(
                              event.pointerId,
                            );
                            resize.current = {
                              column,
                              pointerId: event.pointerId,
                              x: event.clientX,
                              width,
                            };
                          }}
                          onPointerMove={(event) => {
                            const start = resize.current;
                            if (start?.pointerId !== event.pointerId) return;
                            setPreview({
                              column: start.column,
                              width: resizedWidth(
                                start.width + event.clientX - start.x,
                              ),
                            });
                          }}
                          onPointerUp={(event) => {
                            const start = resize.current;
                            if (start?.pointerId !== event.pointerId) return;
                            resize.current = null;
                            setPreview(null);
                            const next = resizedWidth(
                              start.width + event.clientX - start.x,
                            );
                            if (next !== width) {
                              onChange({
                                ...block,
                                columnWidths: widths.with(column, next),
                              });
                            }
                          }}
                          onLostPointerCapture={(event) => {
                            if (resize.current?.pointerId !== event.pointerId) return;
                            resize.current = null;
                            setPreview(null);
                          }}
                          onKeyDown={(event) => {
                            if (
                              event.key !== "ArrowLeft" &&
                              event.key !== "ArrowRight"
                            )
                              return;
                            event.preventDefault();
                            const next = resizedWidth(
                              width + (event.key === "ArrowLeft" ? -12 : 12),
                            );
                            onChange({
                              ...block,
                              columnWidths: widths.with(column, next),
                            });
                          }}
                        />
                      </Cell>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="note-table-row-actions">
        <button
          type="button"
          className="note-table-add-row"
          aria-label="행 추가"
          title="행 추가"
          onClick={() =>
            onChange({
              ...block,
              cells: [
                ...block.cells,
                Array.from({ length: widths.length || 2 }, () => ""),
              ],
            })
          }
        >
          +
        </button>
        {widths.length > 0 && (
          <button
            type="button"
            className="note-table-resize"
            aria-label="표 전체 크기 조절"
            title="드래그하거나 화살표로 표 전체 크기 조절"
            onPointerDown={(event) => {
              if (event.button !== 0 || tableResize.current || resize.current) return;
              event.currentTarget.focus();
              event.currentTarget.setPointerCapture(event.pointerId);
              tableResize.current = {
                pointerId: event.pointerId,
                x: event.clientX,
                y: event.clientY,
                rowHeight: currentRowHeight(),
              };
            }}
            onPointerMove={(event) => {
              const start = tableResize.current;
              if (start?.pointerId !== event.pointerId) return;
              setTablePreview(
                resizeWholeTable(
                  event.clientX - start.x,
                  event.clientY - start.y,
                  start.rowHeight,
                ),
              );
            }}
            onPointerUp={(event) => {
              const start = tableResize.current;
              if (start?.pointerId !== event.pointerId) return;
              tableResize.current = null;
              setTablePreview(null);
              const dx = event.clientX - start.x;
              const dy = event.clientY - start.y;
              if (dx || dy)
                onChange({
                  ...block,
                  ...resizeWholeTable(dx, dy, start.rowHeight),
                });
            }}
            onLostPointerCapture={() => {
              tableResize.current = null;
              setTablePreview(null);
            }}
            onKeyDown={(event) => {
              const dx =
                event.key === "ArrowLeft"
                  ? -16
                  : event.key === "ArrowRight"
                    ? 16
                    : 0;
              const dy =
                event.key === "ArrowUp"
                  ? -4
                  : event.key === "ArrowDown"
                    ? 4
                    : 0;
              if (!dx && !dy) return;
              event.preventDefault();
              onChange({
                ...block,
                ...resizeWholeTable(
                  dx,
                  dy * block.cells.length,
                  currentRowHeight(),
                ),
              });
            }}
          >
            ↘
          </button>
        )}
      </div>
      <button
        className="note-table-add-column"
        type="button"
        aria-label="열 추가"
        title="열 추가"
        onClick={() =>
          onChange({
            ...block,
            cells: block.cells.map((row) => [
              ...widths.map((_, index) => row[index] ?? ""),
              "",
            ]),
          })
        }
      >
        +
      </button>
    </div>
  );
}
