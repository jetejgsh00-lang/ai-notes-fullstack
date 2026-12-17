import { useEffect, useId, useRef, useState } from "react";
import "./ConfirmActionDialog.css";

type Props = {
  title: string;
  description: string;
  confirmLabel: string;
  pendingLabel: string;
  trigger: HTMLElement;
  getFallbackFocus: () => HTMLElement | null;
  onConfirm: () => Promise<void>;
  onDismiss: () => void;
};

export default function ConfirmActionDialog({
  title,
  description,
  confirmLabel,
  pendingLabel,
  trigger,
  getFallbackFocus,
  onConfirm,
  onDismiss,
}: Props) {
  const titleId = useId();
  const descriptionId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      cancelButton.current?.focus();
    }
  }, []);

  function cancel() {
    if (!submitting.current) dialog.current?.close();
  }

  async function confirm() {
    // 빠른 연속 클릭이나 Enter 입력에도 삭제 요청은 한 번만 보낸다.
    if (submitting.current) return;
    submitting.current = true;
    setPending(true);
    try {
      await onConfirm();
    } finally {
      dialog.current?.close();
    }
  }

  function handleClose() {
    onDismiss();
    // 삭제 후 원래 버튼이 사라졌다면 휴지통 제목으로 포커스를 돌린다.
    requestAnimationFrame(() => {
      if (document.activeElement !== document.body && document.activeElement !== trigger) return;
      if (trigger.isConnected && !trigger.matches(":disabled")) {
        trigger.focus({ preventScroll: true });
      } else {
        getFallbackFocus()?.focus({ preventScroll: true });
      }
    });
  }

  return (
    <dialog
      ref={dialog}
      className="confirm-action-dialog"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
      onClose={handleClose}
    >
      <h2 id={titleId}>{title}</h2>
      <p id={descriptionId}>{description}</p>
      <div className="confirm-action-buttons">
        <button
          ref={cancelButton}
          type="button"
          className="feature-action"
          aria-disabled={pending}
          onClick={cancel}
        >
          취소
        </button>
        <button
          type="button"
          className="feature-action trash-action-danger"
          aria-disabled={pending}
          onClick={() => void confirm()}
        >
          {confirmLabel}
        </button>
      </div>
      {pending && <p role="status">{pendingLabel}</p>}
    </dialog>
  );
}
