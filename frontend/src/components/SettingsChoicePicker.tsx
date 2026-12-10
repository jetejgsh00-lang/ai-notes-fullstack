import { useRef } from "react";
import type { ReactNode } from "react";

export interface SettingsChoice<T extends string> {
  value: T;
  label: string;
  indicator: ReactNode;
}

// 색 견본과 기능 아이콘을 같은 선택 목록에 표시한다.
export default function SettingsChoicePicker<T extends string>({
  id, label, choices, value, disabled, onChange,
}: {
  id: string;
  label: string;
  choices: readonly SettingsChoice<T>[];
  value: T;
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  const picker = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const selected = choices.find((item) => item.value === value) ?? choices[0];

  function closePicker(returnFocus = false) {
    if (picker.current) picker.current.open = false;
    if (returnFocus) trigger.current?.focus();
  }

  return (
    <>
      <span className="settings-choice-label" id={id + "-label"}>{label}</span>
      <details
        className="settings-choice-picker"
        ref={picker}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) closePicker();
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && event.currentTarget.open) {
            event.preventDefault();
            closePicker(true);
            return;
          }
          const direction = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
          if (disabled || !direction) return;
          event.preventDefault();
          event.currentTarget.open = true;
          const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
          const index = buttons.findIndex((button) => button === document.activeElement);
          const selectedIndex = buttons.findIndex((button) => button.getAttribute("aria-pressed") === "true");
          const next = index === -1 ? selectedIndex : (index + direction + buttons.length) % buttons.length;
          buttons[next]?.focus();
        }}
      >
        <summary
          id={id}
          ref={trigger}
          aria-labelledby={id + "-label " + id + "-value"}
          aria-disabled={disabled}
          onClick={(event) => { if (disabled) event.preventDefault(); }}
        >
          <span className="settings-choice-indicator" aria-hidden="true">{selected.indicator}</span>
          <span id={id + "-value"}>{selected.label}</span>
        </summary>
        <div className="settings-choice-options" role="group" aria-label={label}>
          {choices.map((item) => (
            <button
              type="button"
              key={item.value}
              disabled={disabled}
              aria-pressed={item.value === selected.value}
              onClick={() => {
                onChange(item.value);
                closePicker(true);
              }}
            >
              <span className="settings-choice-indicator" aria-hidden="true">{item.indicator}</span>
              {item.label}
            </button>
          ))}
        </div>
      </details>
    </>
  );
}
