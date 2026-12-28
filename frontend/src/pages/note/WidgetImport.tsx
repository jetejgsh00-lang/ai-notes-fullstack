import { isAxiosError } from "axios";
import { useOutletContext } from "react-router-dom";
import { saveAiUsage } from "../../utils/aiUsage";
import {
  captureEdge, prepareWidgetCapture, WidgetCaptureError, type WidgetSummaryMode,
} from "../../utils/widgetCapture";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  createNote,
  fetchNotes,
  summarizeWidgetDraft,
  updateNote,
  uploadNoteImage,
  type WidgetSummaryResult,
} from "../../api/noteApi";
import type { Note } from "../../types/Note";
import type { NoteBlock } from "../../types/NoteBlock";
import { ensureTrailingTextBlock, summaryBlocks } from "../../utils/noteBlocks";
import { Link, useLocation } from "react-router-dom";
import { ActionIcon } from "../../components/IconButton";
import ReadOnlyNoteBody from "../../components/note/ReadOnlyNoteBody";
import "./WidgetImport.css";
import LoadingState from "../../components/LoadingState";

type WidgetDraft = {
  text: string;
  images: string[];
  imageAfterParagraphs?: (number | null)[];
};

const modeLabels = {
  economy: "절약",
  standard: "표준",
  detail: "상세",
} satisfies Record<WidgetSummaryMode, string>;

const modeHelp = {
  economy: "핵심만 짧게 정리해요.",
  standard: "주요 내용과 맥락을 함께 정리해요.",
  detail: "세부 내용까지 자세히 정리해요. 토큰을 더 쓸 수 있어요.",
};

type PendingPage = {
  id: string;
  title: string;
  blocks: NoteBlock[];
  captures: Extract<NoteBlock, { type: "IMAGE" }>[];
};

// 원본 문단과 캡처 순서를 그대로 편집 가능한 노트 블록으로 옮긴다.
function originalParagraphs(text: string): NoteBlock[] {
  return text
    ? text
        .replace(/\r\n/g, "\n")
        .split(/\n[ \t]*\n/)
        .map((paragraph, index) => ({
          id: `widget-text-${index}`,
          type: "TEXT",
          text: paragraph,
        }))
    : [];
}

// 원본 메모에서 각 캡처가 놓였던 문단 뒤에 이미지 블록을 끼워 넣는다.
function withOriginalCaptures(
  paragraphs: NoteBlock[],
  captures: PendingPage["captures"],
  draft: WidgetDraft,
) {
  const groups: NoteBlock[][] = Array.from(
    { length: paragraphs.length + 1 },
    () => [],
  );
  captures.forEach((capture, index) => {
    const position = draft.imageAfterParagraphs?.[index];
    const after =
      typeof position === "number" &&
      Number.isSafeInteger(position) &&
      position >= 0
        ? Math.min(position, paragraphs.length)
        : paragraphs.length;
    groups[after].push(capture);
  });
  return ensureTrailingTextBlock(
    groups.flatMap((group, index) =>
      index === 0 ? group : [paragraphs[index - 1], ...group],
    ),
  );
}

// 위젯 메모를 AI로 정리하거나 원본 그대로 선택한 자료에 저장한다.
export default function WidgetImport() {
  const { hash } = useLocation();
  return <WidgetImportDraft key={hash} hash={hash} />;
}

function WidgetImportDraft({ hash }: { hash: string }) {
  const { memberId } = useOutletContext<{ memberId?: number | null }>();
  const [draft, setDraft] = useState<WidgetDraft | null>(null);
  const [draftId] = useState(() => {
    const id = hash.slice(1);
    return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
  });
  const [loadError, setLoadError] = useState("");
  const error = draftId
    ? loadError
    : "포스트잇에서 ‘AI로 페이지 만들기’를 눌러 열어 주세요.";
  //블록형태로 저장
  const [savingPage, setSavingPage] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedPageId, setSavedPageId] = useState("");
  const [pendingPage, setPendingPage] = useState<PendingPage | null>(null);
  //AI 정리
  const [excludedCaptures, setExcludedCaptures] = useState<Set<number>>(() => new Set());
  const [captureFocus, setCaptureFocus] = useState("");
  const [mode, setMode] = useState<WidgetSummaryMode>("standard");
  // 새 모드를 선택해도 이미 받은 답변은 다시 정리할 때까지 기존 모드로 표시한다.
  const [resultMode, setResultMode] = useState<WidgetSummaryMode | null>(null);
  const selectedCaptureCount = (draft?.images.length ?? 0) - excludedCaptures.size;
  const [useBoth, setUseBoth] = useState(false); //ai 2개 쓸건지
  const [prompt, setPrompt] = useState(""); //포스트잇 요청 입력칸
  const [summary, setSummary] = useState(""); //요약
  const [captureDescriptions, setCaptureDescriptions] = useState<
    WidgetSummaryResult["captures"]
  >([]); //사진별 설명
  const [keepOriginal, setKeepOriginal] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const optionsDisabled = summarizing || savingPage || Boolean(pendingPage);
  //정리 후 저장할곳을 정함
  const [notes, setNotes] = useState<Note[]>([]);
  const [search, setSearch] = useState("");
  const [parentNoteId, setParentNoteId] = useState<number | null>(null);
  const [notesError, setNotesError] = useState("");

  const hasResult =
    keepOriginal || Boolean(summary) || captureDescriptions.length > 0; //정리결과가있는지 확인
  const summaryPreview = useMemo(() => {
    if (keepOriginal && draft) {
      const captures = draft.images.map(
        (src, index): PendingPage["captures"][number] => ({
          id: `widget-preview-${index}`,
          type: "IMAGE",
          src,
          alt: `원본 캡처 ${index + 1}`,
        }),
      );
      return JSON.stringify(
        withOriginalCaptures(originalParagraphs(draft.text), captures, draft),
      );
    }
    // 전체 요약 뒤에 원본 사진과 해당설명을 순서대로 넣음
    const blocks: NoteBlock[] = summary ? summaryBlocks(summary) : [];

    draft?.images.forEach((src, index) => {
      const captureIndex = index + 1;
      const caption = captureDescriptions.find(
        (item) => item.captureIndex === captureIndex,
      );
      blocks.push({
        id: `widget-summary-capture-${captureIndex}`,
        type: "IMAGE",
        src,
        alt: `캡처 ${captureIndex}`,
      });
      if (caption) blocks.push(...summaryBlocks(caption.description));
    });
    return blocks.length ? JSON.stringify(blocks) : "";
  }, [draft, keepOriginal, summary, captureDescriptions]);
  const query = search.trim().toLowerCase();
  const matchingNotes = notes.filter((note) =>
    note.title.toLowerCase().includes(query),
  );
  useEffect(() => {
    // 결과가 준비되면 저장할 상위 페이지 목록을 불러온다.
    if (!hasResult) return;
    let active = true;

    fetchNotes()
      .then((items) => {
        if (active) {
          setNotes(items);
          setNotesError("");
        }
      })
      .catch(() => {
        if (active) setNotesError("자료 목록을 불러오지 못했습니다.");
      });

    return () => {
      active = false;
    };
  }, [hasResult]);

  const summaryView = useRef<HTMLDivElement>(null);
  const resultScroll = useRef<{ page: number; preview: number } | null>(null);

  // 정리 결과를 갱신할 때 페이지와 결과 미리보기의 위치를 보존한다.
  function rememberResultScroll() {
    resultScroll.current = {
      page: document.scrollingElement?.scrollTop ?? 0,
      preview: summaryView.current?.scrollTop ?? 0,
    };
  }

  useLayoutEffect(() => {
    const scroll = resultScroll.current;
    if (!scroll) return;
    resultScroll.current = null;
    if (summaryView.current) summaryView.current.scrollTop = scroll.preview;
    if (document.scrollingElement) document.scrollingElement.scrollTop = scroll.page;
  });

  // 분석 대상으로 선택한 캡처만 AI에 보내고 원래 첨부 번호를 유지한다.
  async function handleSummarize() {
    if (!draft || summarizing || savingPage || pendingPage) return;
    const selected = draft.images.flatMap((src, index) =>
      excludedCaptures.has(index) ? [] : [{ src, index }],
    );
    if (!draft.text.trim() && !selected.length) {
      setSummaryError("분석할 캡처를 한 장 이상 선택해 주세요.");
      return;
    }

    setSummarizing(true);
    setSummaryError("");

    try {
      // 분석용 복사본만 전송하고 미리보기와 저장에는 원본을 쓴다.
      const images = await Promise.all(selected.map(({ src }) => prepareWidgetCapture(src, mode)));
      const result = await summarizeWidgetDraft(draft.text, images, useBoth, prompt, captureFocus, mode);
      if (memberId != null && result.usage?.length) saveAiUsage(memberId, result.usage);
      rememberResultScroll();
      setSummary(result.summary); //전체요약
      setResultMode(mode);
      // 선택한 캡처의 서버 번호를 원본 첨부 번호로 되돌린다.
      setCaptureDescriptions((result.captures ?? []).flatMap((capture) => {
        const original = selected[capture.captureIndex - 1];
        return original ? [{ ...capture, captureIndex: original.index + 1 }] : [];
      }));
      setKeepOriginal(false);
      setSavedPageId("");
      setSaveError("");
    } catch (error) {
      if (error instanceof WidgetCaptureError) {
        setSummaryError(error.message);
        return;
      }
      const status = isAxiosError(error) ? error.response?.status : undefined;
      const messages: Record<number, string> = {
        401: "로그인한 뒤 다시 정리해 주세요.",
        403: "요청이 거부됐어요. 로그인 화면에서 다시 로그인해 주세요.",
        404: "포스트잇 정리 API를 찾을 수 없어요. Eclipse에서 최신 코드로 서버를 다시 실행해 주세요.",
        409: useBoth
          ? selected.length > 0
            ? "환경설정에서 Gemini와 Groq API 키가 모두 등록됐는지 확인해 주세요."
            : //409는 지금 응답 코드만으로 둘 중 어느 키가 빠졌는지 확인할 수 없어서, 두 키를 모두 확인
              "환경설정에서 Groq API 키를 등록해 주세요."
          : "환경설정에서 Gemini API 키를 등록해 주세요.",
        413: "메모가 너무 길거나 첨부 용량이 커요. 메모나 캡처를 줄여 다시 시도해 주세요.",
        429: "AI 사용 한도에 도달했어요. 잠시 뒤 다시 시도해 주세요.",
        502: "선택한 AI가 정리 결과를 반환하지 못했어요. Eclipse 콘솔에서 서버 로그를 확인해 주세요.",
        503: "AI 서비스가 일시적으로 응답하지 않아요. 잠시 뒤 다시 시도해 주세요.",
      };
      setSummaryError(
        status
          ? (messages[status] ?? "서버가 정리 요청을 처리하지 못했어요.") +
              " (HTTP " +
              status +
              ")"
          : "정리 요청을 보내지 못했어요. 서버 연결과 캡처를 확인해 주세요.",
      );
    } finally {
      setSummarizing(false);
    }
  }
  // 캡처 업로드가 중단되면 이미 생성한 페이지에서 이어서 저장한다.
  async function handleSavePage() {
    if (
      !draft ||
      !hasResult ||
      parentNoteId === null ||
      savingPage ||
      summarizing ||
      savedPageId
    )
      return;

    setSavingPage(true);
    setSaveError("");
    let page = pendingPage;

    try {
      if (!page) {
        const blocks = keepOriginal
          ? originalParagraphs(draft.text)
          : summaryBlocks(summary);
        const heading = blocks.find((block) => block.type === "HEADING");
        const title = keepOriginal
          ? draft.text
              .split(/\r?\n/)
              .find((line) => line.trim())
              ?.trim()
              .slice(0, 200) || "포스트잇 메모"
          : heading?.text.trim().slice(0, 200) || "포스트잇 AI 정리";
        const id = await createNote(
          title,
          JSON.stringify(ensureTrailingTextBlock(blocks)),
          parentNoteId,
        );
        page = { id, title, blocks, captures: [] };
        if (draft.images.length) setPendingPage(page);
      }

      // 저장이 중단되면 이미 올린 캡처는 다음 시도에서 재사용한다.
      for (
        let index = page.captures.length;
        index < draft.images.length;
        index++
      ) {
        const response = await fetch(draft.images[index]);
        if (!response.ok) throw new Error("캡처를 읽지 못했어요.");
        const blob = await response.blob();
        const file = new File([blob], `capture-${index + 1}.png`, {
          type: "image/png",
        });
        const src = await uploadNoteImage(page.id, file);
        page = {
          ...page,
          captures: [
            ...page.captures,
            {
              id: crypto.randomUUID(),
              type: "IMAGE",
              src,
              alt: `원본 캡처 ${index + 1}`,
            },
          ],
        };
        setPendingPage(page);
      }

      if (page.captures.length) {
        const lastBlock = page.blocks.at(-1);
        const summaryContent =
          lastBlock?.type === "TEXT" && !lastBlock.text
            ? page.blocks.slice(0, -1)
            : page.blocks;
        // 업로드한 사진 바로 아래에 같은 번호의 설명을 붙인다.
        const capturesWithDescriptions = page.captures.flatMap(
          (capture, index) => {
            const caption = captureDescriptions.find(
              (item) => item.captureIndex === index + 1,
            );
            if (!caption) return [capture];

            const descriptionBlocks = summaryBlocks(caption.description).filter(
              (block) => block.type !== "TEXT" || block.text.trim() !== "",
            );
            return [capture, ...descriptionBlocks];
          },
        );

        const content = keepOriginal
          ? withOriginalCaptures(page.blocks, page.captures, draft)
          : ensureTrailingTextBlock([
              ...summaryContent,
              ...capturesWithDescriptions,
            ]);

        await updateNote(page.id, page.title, JSON.stringify(content));
      }

      setSavedPageId(page.id);
      setPendingPage(null);
    } catch {
      setSaveError(
        page
          ? "하위 페이지는 만들어졌지만 캡처 저장을 마치지 못했어요. 같은 페이지에 이어서 저장할 수 있어요."
          : "하위 페이지를 저장하지 못했어요.",
      );
    } finally {
      setSavingPage(false);
    }
  }

  useEffect(() => {
    if (!draftId) return;

    const controller = new AbortController();

    // 주소에 있는 임시 번호로 이 PC의 위젯에서 메모와 캡처를 가져온다.
    async function loadDraft() {
      try {
        const response = await fetch(
          `http://127.0.0.1:43927/memo/draft/${draftId}`, //Electron 위젯의 로컬 서버 주소(가져온 임시주소)
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error("메모 조회 실패");

        const data: WidgetDraft = await response.json();
        if (!controller.signal.aborted) setDraft(data);
      } catch {
        if (!controller.signal.aborted) {
          setLoadError(
            "메모를 불러오지 못했어요. 포스트잇에서 다시 열어 주세요.",
          );
        }
      }
    }

    void loadDraft();
    return () => controller.abort();
  }, [draftId]);

  return (
    <main className="widget-import">
      <header className="widget-import-heading">
        <span className="widget-import-mark">
          <ActionIcon icon="stickyNote" />
        </span>
        <h1>포스트잇으로 페이지 만들기</h1>
      </header>

      {error && (
        <p className="widget-import-error" role="alert">
          {error}
        </p>
      )}
      {!draft && !error && <LoadingState label="메모를 불러오는 중…" />}

      {draft && (
        <div className="widget-import-grid" data-has-summary={hasResult}>
          <section
            className="widget-import-card widget-import-source"
            aria-labelledby="widget-source-heading"
          >
            <h2 id="widget-source-heading">
              <ActionIcon icon="stickyNote" /> 원본 메모
            </h2>
            {draft.text && (
              <p className="widget-import-note note-reading-surface">
                {draft.text}
              </p>
            )}
            {draft.images.length > 0 && (
              <fieldset className="widget-capture-selection" disabled={optionsDisabled}>
                <legend>분석할 캡처</legend>
                <div className="widget-capture-selection-actions">
                  <span role="status">{selectedCaptureCount} / {draft.images.length}장 선택</span>
                  <button type="button" onClick={() => setExcludedCaptures(new Set())}>전체 선택</button>
                  <button type="button" onClick={() => setExcludedCaptures(new Set(draft.images.map((_, i) => i)))}>전체 해제</button>
                </div>
                <ul className="widget-import-images" aria-label="첨부 캡처">
                {draft.images.map((image, index) => (
                  <li key={index} data-selected={!excludedCaptures.has(index)}>
                    <label>
                      <input type="checkbox" checked={!excludedCaptures.has(index)} onChange={(event) => {
                        const checked = event.currentTarget.checked;
                        setExcludedCaptures((previous) => {
                          const next = new Set(previous);
                          if (checked) next.delete(index);
                          else next.add(index);
                          return next;
                        });
                      }} />
                      캡처 {index + 1}
                    </label>
                    <img
                      src={image}
                      alt={`첨부 캡처 ${index + 1}`}
                      loading="lazy"
                    />
                  </li>
                ))}
                </ul>
                <small>선택한 캡처만 분석하고, 저장할 때는 모든 원본을 유지해요.</small>
              </fieldset>
            )}
            <div className="widget-import-ai-options">
              <fieldset className="widget-summary-mode" disabled={optionsDisabled} aria-describedby="widget-mode-help">
                <legend>AI 정리 모드</legend>
                <div>
                  {(["economy", "standard", "detail"] as const).map((value) => (
                    <label key={value}>
                      <input
                        type="radio"
                        name="widget-summary-mode"
                        value={value}
                        checked={mode === value}
                        onChange={() => {
                          setMode(value);
                          setSummaryError("");
                        }}
                      />
                      {modeLabels[value]}
                    </label>
                  ))}
                </div>
                <p id="widget-mode-help" aria-live="polite">
                  {modeHelp[mode]}
                  {selectedCaptureCount > 0 && (mode === "detail"
                    ? " 캡처는 원본 해상도로 분석해요."
                    : ` 캡처는 긴 변을 최대 ${captureEdge[mode]}px로 맞춰 분석해요.`)}
                </p>
              </fieldset>
              <label className="widget-import-ai-toggle">
                <input
                  type="checkbox"
                  checked={useBoth}
                  onChange={(event) => setUseBoth(event.currentTarget.checked)}
                  disabled={optionsDisabled}
                />
                {selectedCaptureCount > 0
                  ? "Gemini와 Groq 함께 사용"
                  : "Groq으로 텍스트 정리"}
              </label>
              {useBoth && selectedCaptureCount > 0 && (
                <label className="widget-import-ai-prompt">
                  캡처에서 확인할 내용 (선택)
                  <input value={captureFocus} maxLength={500} placeholder="예: 오류 코드와 메시지" onChange={(event) => setCaptureFocus(event.currentTarget.value)} disabled={optionsDisabled} />
                </label>
              )}
              {useBoth && (
                <label className="widget-import-ai-prompt">
                  최종 정리 요청
                  <textarea
                    rows={3}
                    value={prompt}
                    maxLength={1000}
                    placeholder="예: 캡처에서 설치 오류만 찾아 해결 순서로 정리해 줘"
                    onChange={(event) => setPrompt(event.currentTarget.value)}
                    disabled={optionsDisabled}
                  />
                </label>
              )}
            </div>

            <div className="widget-import-actions">
              <button
                className="widget-import-primary"
                type="button"
                disabled={optionsDisabled}
                onClick={() => void handleSummarize()}
              >
                <ActionIcon icon="sparkles" />
                {summarizing ? `${modeLabels[mode]} 모드로 정리 중…` : resultMode ? "다시 정리" : "AI로 정리"}
              </button>
              <button
                type="button"
                disabled={optionsDisabled}
                onClick={() => {
                  rememberResultScroll();
                  setKeepOriginal(true);
                  setResultMode(null);
                  setSummary("");
                  setCaptureDescriptions([]); //미리보기
                  setSummaryError("");
                  setSaveError("");
                  setSavedPageId("");
                }}
              >
                <ActionIcon icon="notes" /> 원본 그대로 가져오기
              </button>
            </div>
            {summaryError && (
              <p className="widget-import-error" role="alert">
                {summaryError}
              </p>
            )}
          </section>

          {hasResult && (
            <div className="widget-import-result">
              <section
                className="widget-import-card"
                aria-labelledby="widget-summary-heading"
              >
                <h2 id="widget-summary-heading">
                  <ActionIcon icon={keepOriginal ? "notes" : "sparkles"} />{" "}
                  {keepOriginal ? "원본 미리보기" : "AI 정리 결과"}
                  {resultMode && <span className="widget-result-mode">{modeLabels[resultMode]} 모드</span>}
                </h2>
                {resultMode && mode !== resultMode && !optionsDisabled && (
                  <p className="widget-mode-change" role="status">
                    ‘다시 정리’를 누르면 {modeLabels[mode]} 모드가 적용돼요.
                  </p>
                )}
                <div className="widget-import-summary" ref={summaryView}>
                  <ReadOnlyNoteBody
                    content={summaryPreview}
                    noteId={0}
                    fitPreview
                  />
                </div>
              </section>

              <section
                className="widget-import-card"
                aria-labelledby="widget-save-heading"
              >
                <h2 id="widget-save-heading">
                  <ActionIcon icon="notes" /> 저장 위치
                </h2>
                <div className="widget-import-fields">
                  <label htmlFor="widget-parent-search">
                    자료 제목 검색
                    <span className="widget-import-search">
                      <ActionIcon icon="search" />
                      <input
                        id="widget-parent-search"
                        type="search"
                        value={search}
                        disabled={savingPage || Boolean(pendingPage)}
                        onChange={(event) => {
                          setSearch(event.currentTarget.value);
                          setParentNoteId(null);
                        }}
                        placeholder="자료 제목 입력"
                      />
                    </span>
                  </label>
                  <label htmlFor="widget-parent-note">
                    상위 페이지 선택
                    <select
                      id="widget-parent-note"
                      value={parentNoteId ?? ""}
                      disabled={savingPage || Boolean(pendingPage)}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        setParentNoteId(value === "" ? null : Number(value));
                      }}
                    >
                      <option value="">
                        {query && matchingNotes.length === 0
                          ? "검색 결과 없음"
                          : "자료를 선택하세요"}
                      </option>
                      {matchingNotes.map((note) => (
                        <option key={note.id} value={note.id}>
                          {note.title}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <button
                  className="widget-import-primary"
                  type="button"
                  disabled={
                    parentNoteId === null ||
                    savingPage ||
                    summarizing ||
                    Boolean(savedPageId)
                  }
                  onClick={() => void handleSavePage()}
                >
                  <ActionIcon icon="folderAdd" />
                  {savingPage
                    ? "저장 중…"
                    : pendingPage
                      ? "캡처 이어서 저장"
                      : "하위 페이지로 저장"}
                </button>
                {notesError && (
                  <p className="widget-import-error" role="alert">
                    {notesError}
                  </p>
                )}
                {saveError && (
                  <p className="widget-import-error" role="alert">
                    {saveError}
                  </p>
                )}
                {savedPageId && (
                  <p className="widget-import-saved" role="status">
                    저장했어요.{" "}
                    <Link to={`/mypage/${savedPageId}`}>
                      저장한 페이지 열기
                    </Link>
                  </p>
                )}
              </section>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
