import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { NoteBlock } from "../../types/NoteBlock";

export default function NoteOutline({
  blocks,
  bodyRef,
}: {
  blocks: NoteBlock[];
  bodyRef: RefObject<HTMLDivElement | null>;
}) {
  const headings = useMemo(
    () => blocks.filter((block) => block.type === "HEADING").filter((block) => block.text.trim()),
    [blocks],
  );
  const menu = useRef<HTMLDetailsElement>(null);
  const [activeId, setActiveId] = useState<string>();

  useEffect(() => {
    if (!headings.length) return;
    let frame = 0;
    let previousVisible: Set<string> | undefined;
    let enteredId: string | undefined;
    let previousScrollY = window.scrollY;

    // 스크롤 위치를 기준으로 현재 읽는 제목을 목차에서 강조한다.
    function updateActiveHeading() {
      frame = 0;
      let current = headings[0].id;
      const visible = new Set<string>();
      // 두 노트를 함께 열었을 때도 현재 본문 안에서만 제목을 찾는다.
      for (const heading of headings) {
        const element = bodyRef.current?.querySelector(
          `[data-block-id="${CSS.escape(heading.id)}"]`,
        );
        if (!element) continue;
        const rect = element.getBoundingClientRect();
        if (rect.top <= 120) current = heading.id;
        if (rect.top < window.innerHeight && rect.bottom > 0) visible.add(heading.id);
      }

      // 새로 화면에 들어온 제목을 먼저 강조하고, 화면 밖으로 나가면 상단 기준으로 돌아간다.
      if (enteredId && !visible.has(enteredId)) enteredId = undefined;
      const scrollY = window.scrollY;
      if (previousVisible && scrollY !== previousScrollY) {
        const entered = [...visible].filter((id) => !previousVisible?.has(id));
        enteredId = (scrollY > previousScrollY ? entered.at(-1) : entered[0]) ?? enteredId;
      }
      previousVisible = visible;
      previousScrollY = scrollY;
      setActiveId(enteredId ?? current);
    }

    function scheduleUpdate() {
      if (!frame) frame = window.requestAnimationFrame(updateActiveHeading);
    }

    scheduleUpdate();
    window.addEventListener("scroll", scheduleUpdate, true);
    window.addEventListener("resize", scheduleUpdate);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scheduleUpdate, true);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [bodyRef, headings]);

  if (!headings.length) return null;

  function jumpToHeading(id: string) {
    const target = bodyRef.current?.querySelector<HTMLElement>(
      `[data-block-id="${CSS.escape(id)}"]`,
    );
    if (!target) return;

    if (menu.current) menu.current.open = false;
    menu.current?.querySelector("summary")?.focus({ preventScroll: true });
    target.scrollIntoView({
      block: "start",
      inline: "nearest",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    setActiveId(id);
  }

  return (
    <aside className="note-outline">
      <details
        ref={menu}
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") event.currentTarget.open = true;
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === "mouse") event.currentTarget.open = false;
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && menu.current?.open) {
            menu.current.open = false;
            menu.current.querySelector("summary")?.focus();
          }
        }}
      >
        <summary aria-label="노트 목차">
          {headings.map((heading) => (
            <span
              key={heading.id}
              aria-hidden="true"
              data-active={activeId === heading.id}
            />
          ))}
        </summary>
        <nav aria-label="노트 목차">
          <ul>
            {headings.map((heading) => (
              <li key={heading.id} data-level={heading.level}>
                <button
                  type="button"
                  aria-current={activeId === heading.id ? "location" : undefined}
                  title={heading.text.trim()}
                  onClick={() => jumpToHeading(heading.id)}
                >
                  {heading.text.trim()}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </details>
    </aside>
  );
}
