import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import type { Note } from "../../types/Note";
import { groupNoteRows, type BlockDropPosition } from "../../utils/noteBlocks";
import type { NoteBlock, SlashMenuOption } from "../../types/NoteBlock";
import type { DragEvent, KeyboardEvent } from "react";
//KeyboardEvent 브라우저에서 키를 누르는 이벤트

// 부모에서 블록 목록과 변경 함수를 받는다.
interface NoteEditorProps {
  onMoveBlockBeside?: (draggedId: string, targetId: string, position: "left" | "right") => void;
  childNotes: Note[];
  blocks: NoteBlock[];
  onUndo?: () => void;
  onBlockChange: (nextBlock: NoteBlock) => void;
  onInsertBlocks: (id: string, replacement: NoteBlock[]) => void;
  onCreateSubpage?: (sourceBlockId: string) => void;
  onDeleteBlocks: (ids: string[]) => void;
  onMoveBlock: (
    draggedId: string,
    targetId: string,
    position: "before" | "after",
  ) => void;
}

// 제목 단계별 글자 크기를 정한다.
const headingSizes = { 1: "1.6rem", 2: "1.3rem", 3: "1.1rem" };
//매개변수 꺼내기
export default function NoteEditor({
  blocks,
  onBlockChange,
  onInsertBlocks,
  onDeleteBlocks,
  onCreateSubpage,
  onMoveBlock,
  onMoveBlockBeside,
  onUndo,
  childNotes,
}: NoteEditorProps) {
  //저장한 노트 크기 저장
  const wideImages = localStorage.getItem("ai-notes-image-size") === "wide";
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [editingCodeId, setEditingCodeId] = useState<string | null>(null);

  //dropTarget은 블록 위치를 옮길위치 표시,처음은 null
  const [dropTarget, setDropTarget] = useState<{
    blockId: string;
    position: BlockDropPosition;
  } | null>(null);
  // 옮길 블록을 표시
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);

  const [slashMenu, setSlashMenu] = useState<{
    blockId: string;
    text: string;
    lineStart: number;
    lineEnd: number;
  } | null>(null);

  const editor = useRef<HTMLDivElement>(null);
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([]);
  const [dragRect, setDragRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  // 편집기 바깥에서 시작한 드래그도 노트 블록 선택에 사용한다.
  useEffect(() => {
    let start: { x: number; y: number; pointerId: number } | null = null;

    function pointerDown(event: PointerEvent) {
      if (event.pointerType !== "mouse" || event.button !== 0 || event.defaultPrevented) return;
      if (!(event.target instanceof Element)) return;
      if (
        event.target.closest(
          "input, textarea, select, button, a, label, [contenteditable], [data-code-drag], [role='button'], dialog, [role='dialog']",
        )
      ) return;
      if (event.clientX >= document.documentElement.clientWidth ||
          event.clientY >= document.documentElement.clientHeight) return;

      event.preventDefault();
      start = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    }

    function pointerMove(event: PointerEvent) {
      if (!start || event.pointerId !== start.pointerId) return;

      setDragRect({
        left: Math.min(start.x, event.clientX),
        top: Math.min(start.y, event.clientY),
        width: Math.abs(event.clientX - start.x),
        height: Math.abs(event.clientY - start.y),
      });
    }

    function endDrag() {
      if (!start) return;
      start = null;
      setDragRect(null);
    }

    function pointerUp(event: PointerEvent) {
      if (!start || event.pointerId !== start.pointerId || event.button !== 0) return;

      const left = Math.min(start.x, event.clientX);
      const right = Math.max(start.x, event.clientX);
      const top = Math.min(start.y, event.clientY);
      const bottom = Math.max(start.y, event.clientY);
      const ids: string[] = [];
      const root = editor.current;

      if (root && right - left >= 4 && bottom - top >= 4) {
        for (const element of root.querySelectorAll<HTMLElement>("[data-block-id]")) {
          const rect = element.getBoundingClientRect();
          const id = element.dataset.blockId;
          if (id && rect.left < right && rect.right > left && rect.top < bottom && rect.bottom > top) {
            ids.push(id);
          }
        }
      }

      setSelectedBlockIds(ids);
      setSelectedBlockId(null);
      if (ids.length > 0) {
        setEditingCodeId(null);
        root?.focus({ preventScroll: true });
      }
      endDrag();
    }

    window.addEventListener("pointerdown", pointerDown);
    window.addEventListener("pointermove", pointerMove);
    window.addEventListener("pointerup", pointerUp);
    window.addEventListener("pointercancel", endDrag);
    window.addEventListener("blur", endDrag);
    return () => {
      window.removeEventListener("pointerdown", pointerDown);
      window.removeEventListener("pointermove", pointerMove);
      window.removeEventListener("pointerup", pointerUp);
      window.removeEventListener("pointercancel", endDrag);
      window.removeEventListener("blur", endDrag);
    };
  }, []);

  function selectOption(option: SlashMenuOption) {
    if (!slashMenu) return;
    setSlashMenu(null);

    if (option === "SUBPAGE") {
      onCreateSubpage?.(slashMenu.blockId);
      return;
    }

    const { blockId, text, lineStart, lineEnd } = slashMenu;
    const before = text.slice(0, Math.max(0, lineStart - 1));
    const after = text.slice(lineEnd + 1);
    const id = crypto.randomUUID();
    const replacement: NoteBlock[] = [
      { id: blockId, type: "TEXT", text: before },
    ];

    switch (option) {
      case "TEXT":
        replacement.push({ id, type: "TEXT", text: "" });
        break;
      case "HEADING":
        replacement.push({ id, type: "HEADING", text: "", level: 2 });
        break;
      case "CODE":
        replacement.push({id, type: "CODE", text: "", language: "plain"});
        break;

      case "TABLE":
        replacement.push({
          id,
          type: "TABLE",
          cells: [
            ["", ""],
            ["", ""],
          ],
        });
        break;
    }

    // 표나 소제목 다음에도 본문을 이어 쓸 수 있게 한다.
    if (lineEnd < text.length || option !== "TEXT") {
      replacement.push({ id: crypto.randomUUID(), type: "TEXT", text: after });
    }

    onInsertBlocks(blockId, replacement);
  }

  function handleEditorKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    //컨트롤 z감지
    if (
      (event.ctrlKey || event.metaKey) && //윈도우에서 컨트롤 감지
      !event.shiftKey &&
      !event.altKey && //시프트, 알트 제외
      event.key.toLowerCase() === "z" && //z를 대소문자 없이 구분
      !event.nativeEvent.isComposing && // 한글 조합중에는 실행 x
      event.target instanceof Element && //키 입력 받은 대상에 closest(부모찾는 메서드) 호출할지 확인
      !event.target.closest("input, textarea, select, [contenteditable]") //검색이나 편집 이면 실행 취소
      //
    ) {
      event.preventDefault();
      if (!event.repeat) onUndo?.(); //?는 실행 취소 함수를 선택사항으로 함
      return;
    }

    if (event.target !== event.currentTarget || event.nativeEvent.isComposing) {
      return;
    }
    if (selectedBlockIds.length === 0) return;

    if (event.key === "Escape") {
      setSelectedBlockIds([]);
    }

    if (event.key === "Backspace" || event.key === "Delete") {
      event.preventDefault();
      if (event.repeat) return;

      onDeleteBlocks(selectedBlockIds);
      setSelectedBlockIds([]);
    }
  }

  // 블록 좌우 가장자리는 나란히 배치하고, 가운데는 위아래로 배치한다.
  function getDropPosition(event: DragEvent<HTMLDivElement>): BlockDropPosition {
    const rect = event.currentTarget.getBoundingClientRect();
    if (onMoveBlockBeside) {
      const x = event.clientX - rect.left;
      if (x < rect.width * 0.25) return "left";
      if (x > rect.width * 0.75) return "right";
    }
    return event.clientY < rect.top + rect.height / 2 ? "before" : "after";
  }

  const dropShadows: Record<BlockDropPosition, string> = {
    before: "inset 0 3px #2563eb",
    after: "inset 0 -3px #2563eb",
    left: "inset 3px 0 #2563eb",
    right: "inset -3px 0 #2563eb",
  };

  return (
    <div
      style={{ paddingLeft: 28, position: "relative" }}
      ref={editor}
      tabIndex={-1}
      onKeyDown={handleEditorKeyDown}
    >
      <div
        aria-hidden="true"
        title="이 영역에서 드래그하여 블록 선택"
        style={{
          position: "absolute",
          inset: "0 auto 0 0",
          width: 20,
          backgroundColor: "rgba(37, 99, 235, 0.12)",
          borderRadius: 4,
          cursor: "crosshair",
        }}
      />
      {groupNoteRows(blocks).map((row) => (
        <div
          key={row[0].id}
          style={{
            display: "grid",
            gridTemplateColumns: row.length === 2 ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)",
            gap: 12,
          }}
        >
          {row.map((block) => {
            // 현재 블록에 메뉴를 표시할지 확인한다.
            const menu = slashMenu?.blockId === block.id ? slashMenu : null;
            const selectedByBox = selectedBlockIds.includes(block.id);
            // 박스로 선택한 코드 블록도 몸통에서 이동할 수 있다.
            const selectedForMove = selectedBlockId === block.id ||
              (block.type === "CODE" && selectedByBox);
            return (
              //onDragOver 블록 이동추가
              <div
                key={block.id}
                data-block-id={block.id}
                onDragOver={(event) => {
                  if (!draggedBlockId || draggedBlockId === block.id) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  const position = getDropPosition(event);
                  setDropTarget((previous) =>
                    previous?.blockId === block.id && previous.position === position
                      ? previous
                      : { blockId: block.id, position },
                  );
                }}
                onDragLeave={(event) => {
                  if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
                  setDropTarget((previous) => previous?.blockId === block.id ? null : previous);
                }}
                onDrop={(event) => {
                  if (!draggedBlockId || draggedBlockId === block.id) return;
                  event.preventDefault();
                  const position = getDropPosition(event);
                  if (position === "left" || position === "right") {
                    onMoveBlockBeside?.(draggedBlockId, block.id, position);
                  } else {
                    onMoveBlock(draggedBlockId, block.id, position);
                  }
                  setDraggedBlockId(null);
                  setDropTarget(null);
                }}
                style={{
                  minWidth: 0,
                  marginBlock: 8,
                  outline: selectedByBox
                    ? "2px solid #2563eb"
                    : undefined,
                  position: "relative",
                }}
              >
                {dropTarget?.blockId === block.id && (
                  <div
                    aria-hidden="true"
                    style={{
                      position: "absolute",
                      inset: 0,
                      zIndex: 1,
                      pointerEvents: "none",
                      boxShadow: dropShadows[dropTarget.position],
                    }}
                  />
                )}
                <button
                  type="button"
                  draggable
                  aria-label="블록 이동 손잡이"
                  style={{ cursor: "grab" }}
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", block.id);
                    setDraggedBlockId(block.id);
                  }}
                  onDragEnd={() => {
                    setDraggedBlockId(null);
                    setDropTarget(null);
                  }}
                >
                  ⁝⁝
                </button>

                <button
                  type="button"
                  aria-pressed={selectedForMove}
                  onClick={() => {
                    if (block.type === "CODE" && selectedByBox) {
                      setSelectedBlockIds((ids) => ids.filter((id) => id !== block.id));
                    }
                    if (block.type === "CODE") setEditingCodeId(null);
                    setSelectedBlockId(selectedForMove ? null : block.id);
                  }}
                  onBlur={() =>{
                    if (block.type !== "CODE") setSelectedBlockId(null);
                  }}
                  onKeyDown={(event) => {
                    if (
                      !selectedForMove ||
                      event.nativeEvent.isComposing
                    )
                      return;
                    if (event.key === "Escape") {
                      event.preventDefault();
                      setSelectedBlockId(null);
                      setSelectedBlockIds((ids) => ids.filter((id) => id !== block.id));
                    } else if (
                      event.key === "Backspace" ||
                      event.key === "Delete"
                    ) {
                      event.preventDefault();
                      if (event.repeat) return;
                      setSelectedBlockId(null);
                      setSelectedBlockIds((ids) => ids.filter((id) => id !== block.id));
                      if (menu) setSlashMenu(null);
                      onDeleteBlocks([block.id]);
                    }
                  }}
                >
                  {selectedForMove
                    ? "블록 선택됨 · Backspace로 삭제"
                    : "블록 선택"}
                </button>
                {block.type === "TABLE" ? (
                  <>
                    {/* 바깥 배열은 행, 안쪽 배열은 셀로 그린다. */}
                    <table aria-label="표">
                      <tbody>
                        {block.cells.map((row, rowIndex) => (
                          <tr key={rowIndex}>
                            {row.map((cell, columnIdex) => (
                              <td key={columnIdex}>
                                <input
                                  aria-label={`${rowIndex + 1}행 ${columnIdex + 1}열`}
                                  value={cell}
                                  onChange={(event) => {
                                    const text = event.target.value;
                                    // 선택한 행과 열의 셀만 바꾼 새 배열을 만든다.
                                    const cells = block.cells.map(
                                      (currentRow, r) =>
                                        r === rowIndex
                                          ? currentRow.map((value, c) =>
                                              c === columnIdex ? text : value,
                                            )
                                          : currentRow,
                                    );
                                    onBlockChange({ ...block, cells });
                                  }}
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    <button
                      type="button"
                      onClick={() => {
                        //기존 열 수만큼 빈 칸을 만들어 새 행을 붙인다.
                        const columnCount = block.cells[0]?.length ?? 2;
                        const newRow = Array.from(
                          { length: columnCount },
                          () => "",
                        );

                        onBlockChange({
                          ...block,
                          cells: [...block.cells, newRow],
                        });
                      }}
                    >
                      행 추가
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onBlockChange({
                          ...block,
                          //모든 행에 (...row) 빈칸 하나를 붙여 새 열을 만든다.
                          cells: block.cells.map((row) => [...row, ""]),
                        })
                      }
                    >
                      열 추가
                    </button>
                  </>
                ) : block.type === "HEADING" ? (
                  <>
                    <input
                      aria-label="소제목"
                      value={block.text}
                      style={{ fontSize: headingSizes[block.level] }}
                      onChange={(event) =>
                        onBlockChange({ ...block, text: event.target.value })
                      }
                    />
                    {/* 제목 크기를 선택하면 부모에 새 level을 전달한다. */}
                    <select
                      aria-label="소제목 크기"
                      value={block.level}
                      onChange={(event) => {
                        const value = event.target.value;
                        //선택값은 문자열이므로 1,2,3 으로 변환한다.
                        const level = value === "1" ? 1 : value === "3" ? 3 : 2;
                        onBlockChange({ ...block, level });
                      }}
                    >
                      <option value={1}>큰 제목</option>
                      <option value={2}>중간 제목</option>
                      <option value={3}>작은 제목</option>
                    </select>
                  </>
                ) : block.type === "PAGE" ? (
                  <Link to={`/mypage/${block.pageId}`}>
                    {childNotes.find((child) => child.id === block.pageId)?.title ??
                      `페이지 ${block.pageId}`}
                  </Link>
                ) : block.type === "CODE" ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBlockId(null);
                        setSelectedBlockIds([]);
                        setEditingCodeId(editingCodeId === block.id ? null : block.id);
                      }}
                    >
                      {editingCodeId === block.id ? "편집 완료" : "코드 편집"}
                    </button>
                    {editingCodeId === block.id ? (
                      <textarea
                        aria-label="코드 블록"
                        value={block.text}
                        autoFocus
                        onChange={(event) =>
                          onBlockChange({ ...block, text: event.currentTarget.value })
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Escape" && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            setEditingCodeId(null);
                          }
                        }}
                        rows={4}
                        style={{
                          display: "block",
                          width: "100%",
                          boxSizing: "border-box",
                          padding: 16,
                          border: 0,
                          borderRadius: 8,
                          backgroundColor: "#f5f5f5",
                          color: "#222",
                          fontFamily: "monospace",
                          resize: "vertical",
                        }}
                      />
                    ) : (
                      <pre
                        draggable={selectedForMove}
                        data-code-drag={selectedForMove ? "" : undefined}
                        onDragStart={(event) => {
                          if (!selectedForMove) return;
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", block.id);
                          setDraggedBlockId(block.id);
                        }}
                        onDragEnd={() => {
                          setDraggedBlockId(null);
                          setDropTarget(null);
                        }}
                        style={{
                          margin: 0,
                          minHeight: 84,
                          boxSizing: "border-box",
                          padding: 16,
                          borderRadius: 8,
                          backgroundColor: selectedForMove ? "#dbeafe" : "#f5f5f5",
                          color: "#222",
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                          cursor: selectedForMove ? "grab" : "crosshair",
                        }}
                      >
                        {block.text || "빈 코드 블록"}
                      </pre>
                    )}
                  </>
                ) : block.type === "IMAGE" ? (
                  <img
                    src={block.src}
                    alt={block.alt}
                    style={{ display: "block", width: wideImages ? "100%" : "auto", maxWidth: wideImages ? "100%" : "400px", height: "auto" }}
                  />
                ) : (
                  <textarea
                    aria-label="본문"
                    rows={4}
                    style={{
                      display: "block",
                      width: "100%",
                      boxSizing: "border-box",
                      padding: 10,
                      font: "inherit",
                      resize: "vertical",
                    }}
                    placeholder="본문을 입력하거나 새 줄에 / 를 입력해 블록을 추가하세요."
                    value={menu?.text ?? block.text}
                    onChange={(event) => {
                      const { value: text, selectionStart } = event.currentTarget;
                      const lineStart =
                        selectionStart === 0
                          ? 0
                          : text.lastIndexOf("\n", selectionStart - 1) + 1;
                      const nextBreak = text.indexOf("\n", selectionStart);
                      const lineEnd = nextBreak === -1 ? text.length : nextBreak;

                      // 현재 줄에 슬래시만 있을 때 본문에 저장하지 않고 메뉴를 연다.
                      if (text.slice(lineStart, lineEnd).trim() === "/") {
                        setSlashMenu({
                          blockId: block.id,
                          text,
                          lineStart,
                          lineEnd,
                        });
                        return;
                      }

                      setSlashMenu(null);
                      onBlockChange({ ...block, text });
                    }}
                    onKeyDown={(event) => {
                      if (
                        event.key !== "Escape" ||
                        event.nativeEvent.isComposing ||
                        !menu
                      )
                        return;
                      event.preventDefault();
                      setSlashMenu(null);
                      const line = menu.text
                        .slice(menu.lineStart, menu.lineEnd)
                        .replace("/", "");
                      const text =
                        menu.text.slice(0, menu.lineStart) +
                        line +
                        menu.text.slice(menu.lineEnd);
                      if (text !== block.text) onBlockChange({ ...block, text });
                    }}
                  />
                )}

                {/* 슬래시를 입력한 블록 아래에만 메뉴를 보여준다.*/}
                {menu && (
                  <div role="group" aria-label="블록 메뉴">
                    <button type="button" onClick={() => selectOption("TEXT")}>
                      텍스트
                    </button>
                    <button type="button" onClick={() => selectOption("HEADING")}>
                      소제목
                    </button>
                    <button type="button" onClick={() => selectOption("TABLE")}>
                      표
                    </button>
                    <button type="button" onClick={() => selectOption("CODE")}>
                      코드 블록
                    </button>
                    {onCreateSubpage && (
                      <button type="button" onClick={() => selectOption("SUBPAGE")}>
                        페이지 생성
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}

      {dragRect && createPortal(
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            zIndex: 1000,
            ...dragRect,
            pointerEvents: "none",
            border: "1px solid #2583ff",
            backgroundColor: "rgba(37,131,255,0.2)",
          }}
        />,
        document.body,
      )}
    </div>
  );
  //마우스 드레그 선택하기
}
