import { useEffect, useRef } from "react";
import { ActionIcon } from "./IconButton";

// 로그아웃한 뒤 포스트잇을 유지하거나 숨길 수 있다.
type Props = {
  onChoose: (choice: "keep" | "hide") => void;
  onCancel: () => void;
};

export default function WidgetLogoutDialog({ onChoose, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="widget-logout-dialog"
      aria-describedby="widget-logout-description"
      aria-labelledby="widget-logout-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <div className="widget-logout-heading">
        <span className="widget-logout-icon"><ActionIcon icon="stickyNote" /></span>
        <div>
          <h2 id="widget-logout-title">로그아웃 후 포스트잇</h2>
          <p id="widget-logout-description">포스트잇을 유지하면 현재 계정의 메모가 계속 표시됩니다.</p>
        </div>
      </div>
      <div className="widget-logout-actions">
        <button type="button" onClick={onCancel} autoFocus>취소</button>
        <button type="button" onClick={() => onChoose("keep")}>메모장 유지</button>
        <button type="button" onClick={() => onChoose("hide")}>메모장 숨기기</button>
      </div>
    </dialog>
  );
}
