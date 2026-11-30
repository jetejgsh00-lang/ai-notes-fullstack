import { useState } from "react";
import { Link } from "react-router-dom";
import type { Note } from "../../types/Note";
import type { NoteBlock, SlashMenuOption } from "../../types/NoteBlock";
import type { KeyboardEvent, PointerEvent } from "react"; //마우스 선택 훅
//KeyboardEvent 브라우저에서 키를 누르는 이벤트
//PointerEvent 마우스, 터치, 팬입력 이벤트

// 부모에서 블록 목록과 변경 함수를 받는다.
interface NoteEditorProps {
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
  onUndo,
  childNotes,
}: NoteEditorProps) {
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);

  //dropTarget은 블록 위치를 옮길위치 표시,처음은 null
  const [dropTarget, setDropTarget] = useState<{
    blockId: string;
    position: "before" | "after";
  } | null>(null);
  // 옮길 블록을 표시
  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);

  const [slashMenu, setSlashMenu] = useState<{
    blockId: string;
    text: string;
    lineStart: number;
    lineEnd: number;
  } | null>(null);

  //+마우스 포인터+++++++++++++++++++++++++++++++++++++++++
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(
    null,
  );
  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    if (
      event.target.closest(
        "input, textarea, select, button, a, [contenteditable]",
      )
    ) {
      return;
    }
    event.preventDefault(); //preventDefault 초깃값주고
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragStart({ x: event.clientX, y: event.clientY });
    //clientX: 이건 마우스가 브라우저 화면의 왼쪽끝에서 얼마나 떨어져있는지 알려줌
  } //마우스 클릭 드레그 할때 처음 누른 위치를 저장(파란 사각형 크기를 계산)

  //움직이는 마우스가 값저장
  const [dragRect, setDragRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragStart) return;

    setDragRect({
      left: Math.min(dragStart.x, event.clientX),
      top: Math.min(dragStart.y, event.clientY),
      width: Math.abs(event.clientX - dragStart.x),
      height: Math.abs(event.clientY - dragStart.y),
    });
    //드래그해서 움직인 위치 x,y / 그리고 거기서 시작점에서 움직인위치를 빼서 자유롭게 움직이게함
    // 시작점과 현재 위치 중 작은 좌표를 사각형의 왼쪽 위로 잡는다.
    // 좌표 차이의 절댓값으로 너비와 높이를 구해 어느 방향으로든 그릴 수 있다.
  }
  //드레그 종료 함수
  function endDrag() {
    setDragStart(null);
    setDragRect(null);
  }

  //마우스 파란색 상자가 블록을 선택한 범위
  function handlePointerUp(event: PointerEvent<HTMLDivElement>) {
    if (!dragStart) return; //드레그 시작한좌표값없음 반환

    const left = Math.min(dragStart.x, event.clientX);
    const right = Math.max(dragStart.x, event.clientX);
    const top = Math.min(dragStart.y, event.clientY);
    const bottom = Math.max(dragStart.y, event.clientY);
    //드레그한 사각형 경계

    const ids: string[] = [];

    if (left < right && top < bottom) {
      //너비와 높이가 0보다 클떄만  블록 검사 //그냥 가로세로 1자로움직이기만하면 ids가 빈배열
      for (const element of event.currentTarget.querySelectorAll<HTMLElement>( //"[data-block-id]"로 편집기 안의 블록을 하나식가져옴
        "[data-block-id]",
      )) {
        const rect = element.getBoundingClientRect(); //getBoundingClientRect블록의 화면좌표
        const id = element.dataset.blockId;

        //rect는 블록 // 그리고 드레그 사각형 경계
        if (
          id &&
          rect.left < right &&
          rect.right > left &&
          rect.top < bottom &&
          rect.bottom > top
        ) {
          ids.push(id);
        }
      }
    }

    setSelectedBlockIds(ids);
    if (ids.length > 0) event.currentTarget.focus();
    endDrag();
  }

  //마우스 드레그로 블록 선택
  const [selectedBlockIds, setSelectedBlockIds] = useState<string[]>([]);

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
  //내 노트 자료를 게시판에가져옴

  return (
    <div
      style={{ paddingLeft: 28, position: "relative" }}
      tabIndex={-1}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={endDrag}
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
      {blocks.map((block) => {
        // 현재 블록에 메뉴를 표시할지 확인한다.
        const menu = slashMenu?.blockId === block.id ? slashMenu : null;
        return (
          //onDragOver 블록 이동추가
          <div
            key={block.id}
            data-block-id={block.id}
            onDragOver={(event) => {
              if (!draggedBlockId || draggedBlockId === block.id) return;
              event.preventDefault();

              const rect = event.currentTarget.getBoundingClientRect();
              const middleY = rect.top + rect.height / 2;
              const position = event.clientY < middleY ? "before" : "after";

              setDropTarget({ blockId: block.id, position });
            }}
            onDrop={(event) => {
              if (!draggedBlockId || dropTarget?.blockId !== block.id) return;

              event.preventDefault();
              onMoveBlock(draggedBlockId, block.id, dropTarget.position);
              setDraggedBlockId(null);
              setDropTarget(null);
            }}
            style={{
              marginBlock: 8,
              outline: selectedBlockIds.includes(block.id)
                ? "2px solid #2563eb"
                : undefined,
              boxShadow:
                dropTarget?.blockId === block.id
                  ? dropTarget.position === "before"
                    ? "inset 0 2px #2563eb" //블록 위쪽
                    : "inset 0 -2px #2563eb" //블록 아래쪽
                  : undefined,
            }}
          >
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
              aria-pressed={selectedBlockId === block.id}
              onClick={() =>
                setSelectedBlockId((selected) =>
                  selected === block.id ? null : block.id,
                )
              }
              onBlur={() => setSelectedBlockId(null)}
              onKeyDown={(event) => {
                if (
                  selectedBlockId !== block.id ||
                  event.nativeEvent.isComposing
                )
                  return;
                if (event.key === "Escape") {
                  event.preventDefault();
                  setSelectedBlockId(null);
                } else if (
                  event.key === "Backspace" ||
                  event.key === "Delete"
                ) {
                  event.preventDefault();
                  if (event.repeat) return;
                  setSelectedBlockId(null);
                  if (menu) setSlashMenu(null);
                  onDeleteBlocks([block.id]);
                }
              }}
            >
              {selectedBlockId === block.id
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
            ) : block.type === "IMAGE" ? (
              <img
                src={block.src}
                alt={block.alt}
                style={{ display: "block", maxWidth: "100%", maxHeight: 400 }}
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

      {dragRect && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            ...dragRect,
            pointerEvents: "none",
            border: "1px solid #2583ff",
            backgroundColor: "rgba(37,131,255,0.2)",
          }} //마우스 드레그 파란 사각형 구현
        />
      )}
    </div>
  );
  //마우스 드레그 선택하기
}
