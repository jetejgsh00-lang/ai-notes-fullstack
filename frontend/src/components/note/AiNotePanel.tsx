import AnimatedNoteLogo from "../AnimatedNoteLogo";
import { isAxiosError } from "axios";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { summarizeNote } from "../../api/noteApi";
import { fetchGeminiKeyStatus } from "../../api/aiKeyApi";

const aiPanelOpenKey = "ai-notes-panel-open";

//퀴즈 상태를 배열로 바꾸기
type QuizQuestion = {
  question: string;
  choices: string[];
  answerIndex: number;
  explanation: string;
};
//ai응답 형식 검사
function isQuizQuestion(value: unknown): value is QuizQuestion {
  if (typeof value !== "object" || value === null) return false;

  const { question, choices, answerIndex, explanation } = value as Partial<QuizQuestion>;

  return (
    typeof question === "string" &&
    question.trim().length > 0 &&
    Array.isArray(choices) &&
    choices.length === 4 &&
    choices.every((choice) => typeof choice === "string" && choice.trim().length > 0) &&
    typeof answerIndex === "number" &&
    Number.isInteger(answerIndex) &&
    answerIndex >= 0 &&
    answerIndex < choices.length &&
    typeof explanation === "string" &&
    explanation.trim().length > 0
  );
}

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
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);//퀴즈
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});//보기 중 하나를 고르기
  const [quizGraded, setQuizGraded] = useState(false);//퀴즈정답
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

  const [keyStatus, setKeyStatus] = useState<"checking" | "registered" | "missing" | "failed">("checking");

  // 패널을 열 때 키 등록 여부만 조회한다.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetchGeminiKeyStatus(controller.signal)
      .then(({ registered }) => {
        if (!controller.signal.aborted) setKeyStatus(registered ? "registered" : "missing");
      })
      .catch(() => {
        if (!controller.signal.aborted) setKeyStatus("failed");
      });
    return () => controller.abort();
  }, [open]);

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
    if (nextOpen) setKeyStatus("checking");
    setOpen(nextOpen);
    setPreviewScrollEnabled(false);
    localStorage.setItem(aiPanelOpenKey, String(nextOpen));
  }

  async function handleSummarize() {
    if (keyStatus !== "registered" || blocked || summarizing || creatingPage) return;
    setSummarizing(true);
    setError("");

    try {
      const nextSummary = await summarizeNote(noteId, prompt.trim());

      setSummary(nextSummary);
      setPreviewScrollEnabled(false);
      setPageId("");
      setReplaced(false);
    } catch (cause) {
      if (isAxiosError(cause) && cause.response?.status === 409) {
        setKeyStatus("missing");
      } else {
        setError("노트를 요약하지 못했습니다.");
      }
    } finally {
      setSummarizing(false);
    }
  }
// 퀴즈만들기
async function handleCreateQuiz() {
  console.log("퀴즈 버튼 클릭");
  if (keyStatus !== "registered" || blocked || summarizing || creatingPage) return;

  setSummarizing(true);
  setError("");

  try {
    const response = await summarizeNote(
      noteId,
      `현재 노트로 객관식 문제 3개를 만들어 주세요.
보기는 문제마다 4개입니다. 마크다운 없이 아래 형식의 JSON 배열만 반환해 주세요.
[{"question":"문제","choices":["보기1","보기2","보기3","보기4"],"answerIndex":0,"explanation":"해설"}]
answerIndex는 첫 번째 보기부터 0, 1, 2, 3입니다.`,
    );
    const text = response.trim();
    const json = text.startsWith("```") && text.endsWith("```") ? text.split("\n").slice(1, -1).join("\n") : text;

    const data: unknown = JSON.parse(json);

    if (!Array.isArray(data) || data.length !== 3 || !data.every(isQuizQuestion)) {
      throw new Error("퀴즈 형식이 올바르지 않아요.");
    }
    setQuizQuestions(data);
    setQuizAnswers({});
    setQuizGraded(false);
  } catch {
    setError("퀴즈를 만들지 못했어요.");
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
        {open && keyStatus === "checking" && <p role="status">AI 연결 상태를 확인하는 중이에요.</p>}
        {open && keyStatus === "missing" && (
          <div className="ai-key-notice" role="status">
            <p>AI를 사용하려면 Gemini API 키를 먼저 연결해 주세요.</p>
            <Link to="/mypage/settings">환경설정에서 연결하기</Link>
          </div>
        )}
        {open && keyStatus === "failed" && (
          <p role="alert">AI 연결 상태를 확인하지 못했어요. 패널을 다시 열어 주세요.</p>
        )}
        {keyStatus === "registered" && blocked && <p>현재 노트가 저장되면 요약할 수 있어요.</p>}
        {error && open && <p role="alert">{error}</p>}
        {keyStatus === "registered" && (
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
            <button
              type="button"
              disabled={blocked || summarizing || creatingPage}
              onClick={() => void handleCreateQuiz()}>
              퀴즈 만들기
            </button>
          </form>
        )}
        {quizQuestions.length > 0 && (
          <section aria-label="생성된 퀴즈">
            <h3>생성된 퀴즈</h3>
            {quizQuestions.map((item, index) => (
              <div key={index}>
                <p>{index + 1}. {item.question}</p>
                <ol>
                  {item.choices.map((choice, choiceIndex) => (//item은 문제 객체,index는 0부터 시작하는 순서 번호
                    <li key={choiceIndex} className="quiz-choice"
                    data-result={
                      !quizGraded
                      ? undefined
                      : choiceIndex === item.answerIndex
                      ? "correct"
                      : quizAnswers[index] === choiceIndex
                      ? "incorrect"
                      : undefined
                        }
                      >
                      <label>
                        <input
                        type="radio"
                        name={`quiz-${noteId}-${index}`}
                        disabled={quizGraded}
                        checked={quizAnswers[index] === choiceIndex}
                        onChange={() =>
                          setQuizAnswers((previous) => ({
                            ...previous,
                            [index]: choiceIndex,
                          }))
                        }
                        />
                        {choice}
                      </label>
                    </li>
                  ))}
                </ol>
                {quizGraded && (
                  <p>
                    {quizAnswers[index] === item.answerIndex ? "정답입니다." : "틀렸습니다."}
                    {" "}정답: {item.choices[item.answerIndex]}
                    <br />
                    {item.explanation}
                  </p>
                )}
              </div>
            ))}
            <button type="button"
              disabled={
                quizGraded ||
                quizQuestions.some((_, index) => quizAnswers[index] === undefined)
              }
              onClick={() => setQuizGraded(true)}
              >
                채점하기
            </button>

            {quizGraded && (
              <>
              <p role="status">
                {quizQuestions.filter((item, index) =>
                  quizAnswers[index] === item.answerIndex
                ).length}
                /{quizQuestions.length}개 정답
              </p>

             <button type="button"
             onClick={() => {
              setQuizAnswers({});
              setQuizGraded(false);
             }}>
              같은 문제 다시풀기
             </button>
             </>
            )}
          </section>

        )}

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
