import AnimatedNoteLogo from "../AnimatedNoteLogo";
import { isAxiosError } from "axios";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { summarizeNote } from "../../api/noteApi";

const aiPanelOpenKey = "ai-notes-panel-open";

export default function AiNotePanel({
  noteId,
  summaryHost,
  onOpenSummary,
  onCloseSummary,
  blocked,
  onCreatePage,
  onReplaceBody,
}: {
  noteId: string;
  summaryHost?: HTMLDivElement | null;
  onOpenSummary: () => void;
  onCloseSummary: () => void;
  blocked: boolean;
  onCreatePage: (summary: string) => Promise<string>;
  onReplaceBody: (summary: string) => boolean;
}) {
  const [summary, setSummary] = useState("");
  const [previewScrollEnabled, setPreviewScrollEnabled] = useState(false);
  const [prompt, setPrompt] = useState(""); //프롬포트입력
  const [summarizing, setSummarizing] = useState(false);
  const [creatingPage, setCreatingPage] = useState(false);
  const [pageId, setPageId] = useState("");
  const [replaced, setReplaced] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(
    () => localStorage.getItem(aiPanelOpenKey) === "true",
  );

  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = panel.current;
    const container = element?.parentElement;
    if (!element || !container) return;
    const syncHeight = () => {
      container.style.setProperty("--ai-panel-height", element.offsetHeight + "px");
    };
    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function togglePanel() {
    const nextOpen = !open;
    setOpen(nextOpen);
    setPreviewScrollEnabled(false);
    localStorage.setItem(aiPanelOpenKey, String(nextOpen));
  }

  async function handleSummarize() {
    if (blocked || summarizing || creatingPage) return;
    setSummarizing(true);
    setError("");

    try {
      const nextSummary = await summarizeNote(noteId, prompt.trim());

      setSummary(nextSummary);
      setPreviewScrollEnabled(false);
      setPageId("");
      setReplaced(false);
    } catch (cause) {
      setError(
        isAxiosError(cause) && cause.response?.status === 409
          ? "환경설정에서 Gemini API 키를 먼저 등록해 주세요."
          : "노트를 요약하지 못했습니다.",
      );
    } finally {
      setSummarizing(false);
    }
  }

  async function handleCreatePage() {
    if (creatingPage || pageId || !summary) return;
    setCreatingPage(true);
    setError("");
    try {
      setPageId(await onCreatePage(summary));
      onCloseSummary();
    } catch {
      setError("요약을 하위 페이지로 저장하지 못했습니다.");
    } finally {
      setCreatingPage(false);
    }
  }

  function handleReplaceBody() {
    if (blocked || replaced || !summary) return;
    if (!window.confirm("현재 본문을 AI 요약으로 바꿀까요?")) return;
    setError("");
    setReplaced(onReplaceBody(summary));
  }

  return (
    <aside className="ai-note-panel" data-open={open} aria-label="AI 노트">
      <button
        type="button"
        className="ai-note-toggle"
        aria-label={open ? "AI 노트 접기" : "AI 노트 열기"}
        aria-expanded={open}
        aria-controls="ai-note-panel-content"
        onClick={togglePanel}
      >
        <span className="ai-note-badge" aria-hidden="true">
          <AnimatedNoteLogo />
        </span>
      </button>

      <div id="ai-note-panel-content" ref={panel} inert={!open}>
        <ul className="ai-note-functions" aria-label="AI 노트 기능">
          {summary && (
            <li>
              <button
                type="button"
                onClick={() => {
                  if (summaryHost) onCloseSummary();
                  else onOpenSummary();
                }}
              >
                {summaryHost ? "요약 분할 보기 닫기" : "요약 분할 보기 열기"}
              </button>
            </li>
          )}
          {summary && (
            <>
              <li>
                <button
                  type="button"
                  disabled={creatingPage || Boolean(pageId)}
                  onClick={() => void handleCreatePage()}
                >
                  {creatingPage ? "저장 중…" : "새 하위 페이지로 저장"}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  disabled={blocked || replaced}
                  onClick={handleReplaceBody}
                >
                  {replaced ? "본문에 적용됨" : "현재 본문 바꾸기"}
                </button>
              </li>
            </>
          )}
          {pageId && (
            <li>
              <Link to={"/mypage/" + pageId}>저장한 요약 페이지 열기</Link>
            </li>
          )}
        </ul>
        {summary && (
          <details className="ai-note-preview" open>
            <summary>요약 미리보기</summary>
            <div
              className="ai-note-preview-text"
              data-scroll-enabled={previewScrollEnabled}
              onClick={(event) => {
                event.currentTarget.focus({ preventScroll: true });
                setPreviewScrollEnabled(true);
              }}
              onFocus={() => setPreviewScrollEnabled(true)}
              onBlur={() => setPreviewScrollEnabled(false)}
              tabIndex={0}
              aria-label="요약 내용"
            >
              {summary}
            </div>
          </details>
        )}
        {pageId && <p role="status">요약을 하위 페이지로 저장했어요.</p>}
        {blocked && <p>현재 노트가 저장되면 요약할 수 있어요.</p>}
        {error && open && <p role="alert">{error}</p>}
        <form
          className="ai-note-prompt"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSummarize();
          }}
        >
          <label htmlFor="ai-note-prompt">AI에게 요청할 내용</label>
          <textarea
            id="ai-note-prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.currentTarget.value)}
            placeholder="AI에게 요청할 내용을 입력하세요"
            rows={3}
            maxLength={1000}
            disabled={summarizing}
          />
          <button type="submit" disabled={blocked || summarizing || creatingPage}>
            {summarizing ? "AI 응답 생성 중…" : prompt.trim() ? "AI에게 요청하기" : "현재 노트 요약"}
          </button>
        </form>
      </div>

      {summaryHost &&
        summary &&
        createPortal(
          <section aria-labelledby="note-summary-heading">
            <header className="note-summary-header">
              <h2 id="note-summary-heading">AI 요약</h2>
              <button type="button" onClick={onCloseSummary}>
                닫기
              </button>
            </header>
            <div className="note-summary-actions">
              <button
                type="button"
                disabled={creatingPage || Boolean(pageId)}
                onClick={() => void handleCreatePage()}
              >
                {creatingPage ? "저장 중…" : "새 하위 페이지로 저장"}
              </button>
              <button
                type="button"
                disabled={blocked || replaced}
                onClick={handleReplaceBody}
              >
                {replaced ? "본문에 적용됨" : "현재 본문 바꾸기"}
              </button>
            </div>
            {error && !open && <p role="alert">{error}</p>}
            <div className="note-summary-text">{summary}</div>
          </section>,
          summaryHost,
        )}
    </aside>
  );
}
