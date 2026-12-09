import { useEffect, useRef } from "react";
//로그아웃 할때 메모장을 유지할지 선택하는 공통창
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
      aria-labelledby="widget-logout-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id="widget-logout-title">로그아웃 후 메모장을 어떻게 할까요</h2>
      <p>메모장을 유지하면 현재 계정의 메모가 계속 표시됩니다.</p>

      <button type="button" onClick={() => onChoose("keep")}>
        메모장 유지
      </button>
      <button type="button" onClick={() => onChoose("hide")}>
        메모장 숨기기
      </button>
      <button type="button" onClick={onCancel}>
        취소
      </button>
    </dialog>
  );
}
