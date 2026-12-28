import "../../note-ai.css";
import {
  getAiPageTitle,
  getRequestedAiPageTitle,
  readAiNoteEdit,
  type AiNoteClarification,
  type AiNoteEdit,
  type AiNoteEditTarget,
} from "../../utils/aiNoteEdit";
import ReadOnlyNoteBody from "./ReadOnlyNoteBody";
import AiImageGenerator from "./AiImageGenerator";
import AiSavedPromptHistory from "./AiSavedPromptHistory";
import ExternalNoteSource, { type ExternalReference } from "./ExternalNoteSource";
import AnimatedNoteLogo from "../AnimatedNoteLogo";
import IconButton from "../IconButton";
import { isAxiosError } from "axios";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  fetchNotes,
  proposeAiPage,
  saveAiPage,
  summarizeNote,
  type AiContextScope,
  type AiPageCandidate,
  type AiPageImage,
  type AiPageProposal,
} from "../../api/noteApi";
import type { Note } from "../../types/Note";
import { fetchAiKeyStatus, type AiKeyProvider } from "../../api/aiKeyApi";
import { readEnterToSend } from "../../utils/aiPreferences";
import { readNoteBlocks, summaryBlocks } from "../../utils/noteBlocks";

const geminiUnavailableMessage =
  "Gemini가 일시적으로 응답하지 않아요. 잠시 뒤 다시 시도해 주세요.";

function aiErrorMessage(cause: unknown, fallback: string) {
  if (isAxiosError(cause) && cause.response?.status === 413) {
    return "보낼 내용이 너무 길어요. 소제목이나 선택 영역으로 범위를 줄이거나, 여러 구간을 나눠 요청해 주세요.";
  }
  return isAxiosError(cause) && cause.response?.status === 503
    ? geminiUnavailableMessage
    : fallback;
}

// 페이지를 넣는 요청은 일반 요약 대신 편집 흐름으로 보낸다.
function isPageRequest(text: string) {
  return /페이지/.test(text) && /삽입|넣|추가|연결|만들|생성|링크/.test(text);
}

// 입력한 문장에서 하위 페이지 저장 요청을 구분한다.
function isPageSaveRequest(text: string) {
  const request = text.trim().replace(/[.!。！]+$/u, "");
  return (
    /페이지|하위\s*자료/u.test(request) &&
    !/(?:지\s*마|말아\s*줘|하지\s*않아\s*줘)$/u.test(request) &&
    /(?:저장(?:해|하)|만들어|생성(?:해|하)|넣어|추가(?:해|하))(?:\s*(?:줘|주세요|주라|기|세요))?$/u.test(
      request,
    )
  );
}

// 수동 선택에서는 같은 제목도 전체 경로와 수정일로 구분한다.
function pageOptions(notes: Note[]): AiPageCandidate[] {
  const byId = new Map(notes.map((note) => [note.id, note]));
  return notes.map((note) => {
    const path = [note.title];
    const visited = new Set([note.id]);
    let parentId = note.parentNoteId;
    while (parentId !== null && !visited.has(parentId)) {
      const parent = byId.get(parentId);
      if (!parent) break;
      visited.add(parentId);
      path.unshift(parent.title);
      parentId = parent.parentNoteId;
    }
    return { id: note.id, title: note.title, path, updatedAt: note.updatedAt };
  });
}

// 요청을 보낸 시점부터 답변이 화면에 그려질 때까지의 시간을 잰다.
function startAnswerTimer(task: string, signal: AbortSignal) {
  const started = performance.now();
  return () => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (signal.aborted) return;
        const name = "AI Notes " + task + " first answer";
        performance.clearMeasures(name);
        performance.measure(name, { start: started });
      }),
    );
  };
}

const aiNoteModes = [
  { id: "question", label: "요약·질문" },
  { id: "edit", label: "노트 편집" },
  { id: "quiz", label: "퀴즈" },
  { id: "image", label: "이미지" },
] as const;

type AiNoteMode = (typeof aiNoteModes)[number]["id"];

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

  const { question, choices, answerIndex, explanation } =
    value as Partial<QuizQuestion>;

  return (
    typeof question === "string" &&
    question.trim().length > 0 &&
    Array.isArray(choices) &&
    choices.length === 4 &&
    choices.every(
      (choice) => typeof choice === "string" && choice.trim().length > 0,
    ) &&
    typeof answerIndex === "number" &&
    Number.isInteger(answerIndex) &&
    answerIndex >= 0 &&
    answerIndex < choices.length &&
    typeof explanation === "string" &&
    explanation.trim().length > 0
  );
}

type PromptHistoryEntry = {
  text: string;
  mode: "question" | "edit";
  date: string;
};

// 브라우저에 저장된 최근 요청 중 패널에서 읽을 수 있는 항목만 가져온다.
function readPromptHistory(key: string): PromptHistoryEntry[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(entries)) return [];
    return entries
      .filter(
        (entry): entry is PromptHistoryEntry =>
          entry != null &&
          typeof entry.text === "string" &&
          (entry.mode === "question" || entry.mode === "edit") &&
          typeof entry.date === "string" &&
          !Number.isNaN(Date.parse(entry.date)),
      )
      .slice(0, 10);
  } catch {
    return [];
  }
}

// AI 답변을 표시하고 노트에 적용할 작업을 연결한다.
export default function AiNotePanel({
  noteId,
  memberId,
  summaryHost,
  selectedText,
  editTarget,
  onApplyEdit,
  onFindPage,
  linkablePages,
  onLinkPage,
  onClearSelectedText,
  onOpenSummary,
  onCloseSummary,
  blocked,
  onCreatePage,
  onReplaceBody,
  onAttachFile,
  onAttachImage,
}: {
  noteId: string;
  memberId: number;
  summaryHost?: HTMLDivElement | null;
  selectedText: string;
  editTarget: AiNoteEditTarget;
  onApplyEdit: (
    edit: AiNoteEdit,
    target: AiNoteEditTarget,
  ) => Promise<{ pageId: string; title: string } | undefined>;
  onFindPage: (pageId: string) => boolean;
  linkablePages: { pageId: string; title: string }[];
  onLinkPage: (
    pageId: string,
    target: AiNoteEditTarget,
  ) => { pageId: string; title: string };
  onClearSelectedText: () => void;
  onOpenSummary: () => void;
  onCloseSummary: () => void;
  blocked: boolean;
  onCreatePage: (
    summary: string,
    title: string,
    image?: AiPageImage,
  ) => Promise<string>;
  onReplaceBody: (summary: string) => boolean;
  onAttachFile: (file: File) => Promise<void>;
  onAttachImage: (file: File) => Promise<string | undefined>;
}) {
  // AI 응답을 받는 동안 본문이 바뀌면 최신 편집 함수가 적용을 막는다.
  const applyLatestEdit = useRef(onApplyEdit);
  useLayoutEffect(() => {
    applyLatestEdit.current = onApplyEdit;
  }, [onApplyEdit]);

  //prompt 사용자의 질문,summary AI답변
  const [proposal, setProposal] = useState<{
    edit: AiNoteEdit;
    target: AiNoteEditTarget;
    preview: string;
  } | null>(null);
  const [editStatus, setEditStatus] = useState("");
  const [pageChoice, setPageChoice] = useState<{
    prompt: string;
    target: AiNoteEditTarget;
    existing: boolean;
  }>();
  const [existingPageId, setExistingPageId] = useState("");
  const [clarification, setClarification] = useState<
    AiNoteClarification & { prompt: string; target: AiNoteEditTarget }
  >();
  const [insertedPage, setInsertedPage] = useState<{
    pageId: string;
    title: string;
  }>();
  const [summaryTitle, setSummaryTitle] = useState("");
  const [summary, setSummary] = useState(""); //새답변을 저장후 미리보기를 갱신
  const summaryContent = useMemo(
    () => JSON.stringify(summaryBlocks(summary)),
    [summary],
  );
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]); //퀴즈
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({}); //보기 중 하나를 고르기
  const [quizGraded, setQuizGraded] = useState(false); //퀴즈정답
  const [answeredPrompt, setAnsweredPrompt] = useState("");
  const answerPreview = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<AiNoteMode>("question");
  const [drafts, setDrafts] = useState<Record<"question" | "edit", string>>({
    question: "",
    edit: "",
  });
  const [imageBusy, setImageBusy] = useState(false);
  const prompt = mode === "quiz" || mode === "image" ? "" : drafts[mode];
  const [scopeChoice, setScopeChoice] = useState("auto");
  const [external, setExternal] = useState<(ExternalReference & { noteId: string }) | null>(null);
  const externalSource = mode === "question" && external?.noteId === noteId ? external : null;
  const sourceBlocks = useMemo(
    () => readNoteBlocks(editTarget.content, noteId),
    [editTarget.content, noteId],
  );
  const sections = useMemo(() => {
    const path: { level: number; title: string }[] = [];
    return sourceBlocks.flatMap((block) => {
      if (block.type !== "HEADING" || !block.text.trim()) return [];
      while (path.length && path.at(-1)!.level >= block.level) path.pop();
      path.push({ level: block.level, title: block.text.trim() });
      return [
        {
          id: block.id,
          title: block.text.trim(),
          path: path.map((item) => item.title).join(" / "),
        },
      ];
    });
  }, [sourceBlocks]);
  const sourceLength = useMemo(
    () =>
      sourceBlocks.reduce((length, block) => {
        if ("text" in block) return length + block.text.length;
        if (block.type === "TABLE")
          return length + block.cells.flat().join("").length;
        return length;
      }, 0),
    [sourceBlocks],
  );

  // 자동 추천도 화면에 표시한 범위를 명시적으로 보내 서버 추측과 달라지지 않게 한다.
  function chooseScope(
    requestText: string,
    allowPrevious: boolean,
  ): { scope?: AiContextScope; label: string; error?: string } {
    if (scopeChoice === "note")
      return { scope: { mode: "NOTE" }, label: "전체 노트" };
    if (scopeChoice === "previous" && allowPrevious && summary) {
      return { scope: { mode: "PREVIOUS" }, label: "직전 답변" };
    }
    if (scopeChoice === "selection" && selectedText.trim() && mode !== "quiz") {
      return { scope: { mode: "SELECTION" }, label: "선택 영역" };
    }
    const manualSection = sections.find(
      ({ id }) => scopeChoice === `section:${id}`,
    );
    if (manualSection)
      return {
        scope: { mode: "SECTION", headingId: manualSection.id },
        label: manualSection.path,
      };

    const query = requestText.toLowerCase();
    if (selectedText.trim() && mode !== "quiz") {
      return /문맥|맥락|앞뒤|전후|context|surrounding/.test(query)
        ? {
            scope: { mode: "SELECTION_CONTEXT" },
            label: "선택 영역과 주변 문단",
          }
        : { scope: { mode: "SELECTION" }, label: "선택 영역" };
    }
    const whole = /전체|전부|원본 형태|whole note|entire note|full note/.test(
      query,
    );
    if (!whole && query.trim()) {
      const matches = sections
        .filter(({ title }) => {
          const term = title.toLowerCase();
          if (term.length < 2) return false;
          if (!/^[a-z0-9 _-]+$/.test(term)) return query.includes(term);
          return new RegExp(`(?<![a-z0-9])${term}(?![a-z0-9])`).test(query);
        })
        .sort((a, b) => b.title.length - a.title.length);
      const [match, second] = matches;
      if (match && second?.title.length === match.title.length) {
        return {
          label: "범위 선택 필요",
          error: "일치하는 소제목이 여러 개예요. 목록에서 경로를 골라 주세요.",
        };
      }
      if (match)
        return {
          scope: { mode: "SECTION", headingId: match.id },
          label: match.path,
        };
      if (
        allowPrevious &&
        summary &&
        /짧게|간결하게|쉽게|간단하게|다시 써|shorter|simpler|rewrite|rephrase|concise/.test(
          query,
        ) &&
        !/원본|원문|본문|소제목|노트에서|선택|source|original|section|selection/.test(
          query,
        )
      ) {
        return { scope: { mode: "PREVIOUS" }, label: "직전 답변" };
      }
      if (allowPrevious && summary) {
        const ignored = new Set([
          "원본",
          "원문",
          "본문",
          "내용",
          "질문",
          "알려줘",
          "설명해",
          "에서",
          "무엇",
          "관련",
          "부분",
          "the",
          "what",
          "source",
        ]);
        const words = (query.match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter(
          (word) => !ignored.has(word),
        );
        const matches = sourceBlocks
          .filter((block) => {
            const value = (
              "text" in block
                ? block.text
                : block.type === "TABLE"
                  ? block.cells.flat().join(" ")
                  : ""
            ).toLowerCase();
            return words.some((word) => value.includes(word));
          })
          .slice(0, 4);
        if (matches.length)
          return {
            scope: { mode: "BLOCKS", blockIds: matches.map(({ id }) => id) },
            label: `관련 본문 ${matches.length}개 블록`,
          };
      }
      if (sourceLength > 12000) {
        return {
          label: "범위 선택 필요",
          error:
            "긴 노트에서 관련 범위를 찾지 못했어요. 소제목이나 전체 노트를 골라 주세요.",
        };
      }
    }
    return { scope: { mode: "NOTE" }, label: "전체 노트" };
  }

  const previousAvailable =
    mode === "question" && Boolean(summary) && !isPageSaveRequest(prompt);
  const scope = chooseScope(prompt, previousAvailable);
  const selectedScope =
    scope.scope?.mode === "SELECTION" ||
    scope.scope?.mode === "SELECTION_CONTEXT";
  const effectiveChoice =
    (scopeChoice === "previous" && !previousAvailable) ||
    (scopeChoice === "selection" &&
      (!selectedText.trim() || mode === "quiz")) ||
    (scopeChoice.startsWith("section:") &&
      !sections.some(({ id }) => scopeChoice === `section:${id}`))
      ? "auto"
      : scopeChoice;
  const historyKey = `ai-notes-prompts-${memberId}-${noteId}`;
  const [recentRequests, setRecentRequests] = useState(() =>
    readPromptHistory(historyKey),
  );

  // 같은 모드의 중복 질문을 정리하고 최근 요청을 최대 10개까지 보관한다.
  function rememberPrompt(
    text: string,
    requestMode: PromptHistoryEntry["mode"],
  ) {
    const trimmed = text.trim();
    if (!trimmed) return;
    const next = [
      { text: trimmed, mode: requestMode, date: new Date().toISOString() },
      ...recentRequests.filter(
        (entry) => entry.text !== trimmed || entry.mode !== requestMode,
      ),
    ].slice(0, 10);
    setRecentRequests(next);
    try {
      localStorage.setItem(historyKey, JSON.stringify(next));
    } catch {
      // 저장 공간을 사용할 수 없어도 현재 패널에서는 최근 요청을 보여준다.
    }
  }

  function setPrompt(value: string) {
    if (mode === "quiz" || mode === "image") return;
    setDrafts((previous) => ({ ...previous, [mode]: value }));
  }

  function changeMode(nextMode: AiNoteMode) {
    setMode(nextMode);
    setScopeChoice("auto");
    setError("");
    if (nextMode !== "question" && summaryHost) onCloseSummary();
  }

  const [pageDraft, setPageDraft] = useState<
    (AiPageProposal & { scopeLabel: string }) | null
  >(null);
  const [destination, setDestination] = useState("");
  const [manualPages, setManualPages] = useState<AiPageCandidate[] | null>(
    null,
  );
  const [destinationQuery, setDestinationQuery] = useState("");
  const [loadingPages, setLoadingPages] = useState(false);
  const [savedDraftPage, setSavedDraftPage] = useState("");
  const draftBlocks = useMemo(
    () =>
      pageDraft ? JSON.stringify(summaryBlocks(pageDraft.draft.content)) : "",
    [pageDraft],
  );
  const visibleDestinations = (
    manualPages ??
    pageDraft?.candidates ??
    []
  ).filter(
    (item) =>
      String(item.id) === destination ||
      item.path
        .join(" / ")
        .toLowerCase()
        .includes(destinationQuery.trim().toLowerCase()),
  );
  const [summarizing, setSummarizing] = useState(false);
  const activeRequest = useRef<AbortController | null>(null);
  const [creatingPage, setCreatingPage] = useState(false);
  const [pageId, setPageId] = useState("");
  const [replaced, setReplaced] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(
    () => localStorage.getItem(aiPanelOpenKey) === "true",
  );

  //AI 노트에서 사용할 텍스트 서비스를 선택
  const [provider, setProvider] = useState<AiKeyProvider>("gemini");

  type KeyStatus = "checking" | "registered" | "missing" | "failed";

  const [keyStatuses, setKeyStatuses] = useState<
    Record<AiKeyProvider, KeyStatus>
  >({ gemini: "checking", groq: "checking" });

  const activeProvider = mode === "question" ? provider : "gemini";
  const keyStatus = keyStatuses[activeProvider];
  const sendsPageDraft = mode === "question" && !externalSource && isPageSaveRequest(prompt);
  const sendProviderName = !sendsPageDraft && activeProvider === "groq" ? "Groq" : "Gemini";
  // 실제 요청에서 우선하는 외부 발췌문과 일반 노트 범위를 함께 안내한다.
  const sendScopeLabel = externalSource
    ? externalSource.text.trim() ? "외부 자료 발췌문 · " + externalSource.text.length.toLocaleString() + "자" : "외부 자료 발췌문을 입력해 주세요"
    : scope.scope ? scope.label : "범위를 골라 주세요";

  // 각 서비스의 키 등록 상태를 따로 확인한다.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const providers: AiKeyProvider[] = ["gemini", "groq"];

    for (const service of providers) {
      fetchAiKeyStatus(service, controller.signal)
        .then(({ registered }) => {
          if (controller.signal.aborted) return;
          setKeyStatuses((previous) => ({
            ...previous,
            [service]: registered ? "registered" : "missing",
          }));
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setKeyStatuses((previous) => ({ ...previous, [service]: "failed" }));
        });
    }

    return () => controller.abort();
  }, [open]);

  const [windowMode, setWindowMode] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = panel.current;
    const container = element?.parentElement;
    if (!element || !container) return;
    const syncHeight = () => {
      container.style.setProperty(
        "--ai-panel-height",
        element.offsetHeight + "px",
      );
    };
    syncHeight();
    const observer = new ResizeObserver(syncHeight);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function togglePanel() {
    const nextOpen = !open;
    if (nextOpen) setKeyStatuses({ gemini: "checking", groq: "checking" });
    setOpen(nextOpen);
    localStorage.setItem(aiPanelOpenKey, String(nextOpen));
  }

  useEffect(() => () => activeRequest.current?.abort(), []);

  function cancelRequest() {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setSummarizing(false);
  }

  function finishRequest(request: AbortController) {
    // 취소된 요청이 새 요청의 진행 상태를 바꾸지 않게 한다.
    if (activeRequest.current !== request) return;
    activeRequest.current = null;
    setSummarizing(false);
  }

  // 저장할 페이지의 내용과 상위 경로를 먼저 제안받는다.
  async function handlePageDraft() {
    if (blocked || activeRequest.current || creatingPage || !prompt.trim()) return;
    // 페이지 초안은 별도의 Gemini 기능이므로 Gemini 키를 확인한다.
    if (keyStatuses.gemini !== "registered") {
      setError(keyStatuses.gemini === "missing"
        ? "페이지 초안을 만들려면 Gemini API 키를 등록해 주세요."
        : "Gemini 키 상태를 확인한 뒤 페이지 초안을 다시 요청해 주세요.");
      return;
    }
    if (scope.scope?.mode === "PREVIOUS") {
      setError("페이지 초안을 만들려면 노트 범위를 골라 주세요.");
      return;
    }
    const requestScope = chooseScope(prompt, false);
    if (!requestScope.scope) {
      setError(requestScope.error ?? "범위를 골라 주세요.");
      return;
    }
    const selection = requestScope.scope.mode.startsWith("SELECTION")
      ? selectedText
      : "";
    if (selection.length > 12000) {
      setError("선택한 내용이 너무 길어요. 범위를 줄여 주세요.");
      return;
    }
    const request = new AbortController();
    activeRequest.current = request;
    setSummarizing(true);
    setError("");
    rememberPrompt(prompt, "question");

    try {
      const measureFirstAnswer = startAnswerTimer("page", request.signal);
      const next = await proposeAiPage(
        noteId,
        prompt.trim(),
        selection,
        request.signal,
        requestScope.scope,
      );
      if (request.signal.aborted) return;
      const title = getRequestedAiPageTitle(prompt);
      // 초안이 만들어진 시점의 범위를 저장 확인 화면에 보여준다.
      setPageDraft({
        ...next,
        scopeLabel: requestScope.label,
        draft: { ...next.draft, title: title || next.draft.title },
      });
      measureFirstAnswer();
      setSavedDraftPage("");
      setManualPages(null);
      setDestinationQuery("");
      setDestination(
        next.candidates.length === 1 ? String(next.candidates[0].id) : "",
      );
      setPrompt("");
    } catch (cause) {
      if (request.signal.aborted) return;
      if (isAxiosError(cause) && cause.response?.status === 409) {
        setKeyStatuses((previous) => ({ ...previous, gemini: "missing" }));
        setError("페이지 초안을 만들려면 Gemini API 키를 등록해 주세요.");
      } else if (isAxiosError(cause) && cause.response?.status === 422)
        setError(
          "저장된 범위가 바뀌었어요. 노트를 저장하고 범위를 다시 골라 주세요.",
        );
      else
        setError(
          aiErrorMessage(
            cause,
            "페이지 초안을 만들지 못했어요. 다시 요청해 주세요.",
          ),
        );
    } finally {
      finishRequest(request);
    }
  }

  // 상위 페이지를 직접 고를 수 있도록 내 자료 목록을 불러온다.
  async function handleLoadDestinations() {
    if (loadingPages || creatingPage) return;
    setLoadingPages(true);
    setError("");
    try {
      setManualPages(pageOptions(await fetchNotes()));
    } catch {
      setError("저장할 자료 목록을 불러오지 못했어요.");
    } finally {
      setLoadingPages(false);
    }
  }

  // 현재 노트는 열려 있는 편집기에 반영하고, 다른 부모는 서버에서 함께 저장한다.
  async function handleSaveDraft() {
    if (
      !pageDraft ||
      !destination ||
      blocked ||
      activeRequest.current ||
      creatingPage ||
      savedDraftPage
    )
      return;
    setCreatingPage(true);
    setError("");
    try {
      const { title, content } = pageDraft.draft;
      const image = pageDraft.image ?? undefined;
      const id =
        destination === noteId
          ? await onCreatePage(content, title, image)
          : await saveAiPage(destination, title, draftBlocks, image);
      setSavedDraftPage(id);
    } catch (cause) {
      setError(
        isAxiosError(cause) && cause.response?.status === 404
          ? "선택한 상위 페이지를 찾을 수 없어요. 다시 선택해 주세요."
          : "하위 페이지를 저장하지 못했어요.",
      );
    } finally {
      setCreatingPage(false);
    }
  }

  // 이어서 질문할 때만 이전 답변을 이번 요청에 포함한다.
  async function handleSummarize(continueFromAnswer = false) {
    if (blocked || activeRequest.current || creatingPage) return;
    if (!externalSource && !continueFromAnswer && isPageSaveRequest(prompt)) {
      await handlePageDraft();
      return;
    }
    if (keyStatus !== "registered") return;
    if (continueFromAnswer && (!summary || !prompt.trim())) return;
    // 외부 자료가 있으면 발췌문만 보내고 이어 묻기는 직전 답변을 사용한다.
    const requestScope: AiContextScope | undefined = externalSource
      ? { mode: continueFromAnswer ? "PREVIOUS" : "EXTERNAL" }
      : scope.scope;
    if (!requestScope) {
      setError(scope.error ?? "범위를 골라 주세요.");
      return;
    }
    if (
      (continueFromAnswer || requestScope.mode === "PREVIOUS") &&
      summary.length > 12000
    ) {
      setError(
        "직전 답변이 너무 길어요. 필요한 부분을 새 질문에 붙여넣어 주세요.",
      );
      return;
    }
    if (externalSource && !continueFromAnswer && !externalSource.text.trim()) {
      setError("AI에 보낼 발췌문을 입력해 주세요.");
      return;
    }
    if (!externalSource && selectedScope && selectedText.length > 12000) {
      setError("선택한 내용이 너무 길어요. 범위를 줄여 주세요.");
      return;
    }
    const request = new AbortController();
    activeRequest.current = request;
    setSummarizing(true);
    setError("");

    rememberPrompt(prompt, "question");
    try {
      const measureFirstAnswer = startAnswerTimer("summary", request.signal);
      const nextSummary = await summarizeNote(
        noteId,
        prompt.trim(),
        continueFromAnswer || requestScope.mode === "PREVIOUS" ? summary : undefined,
        requestScope.mode === "EXTERNAL" && externalSource
          ? externalSource.text
          : !externalSource && selectedScope ? selectedText : undefined,
        request.signal,
        undefined,
        requestScope,
        provider,
      );
      if (request.signal.aborted) return;

      setSummary(nextSummary);
      measureFirstAnswer();
      setSummaryTitle(getAiPageTitle(nextSummary, prompt));
      // 입력란을 비워도 방금 보낸 질문과 답변의 짝이 유지된다.
      setAnsweredPrompt(prompt.trim());
      setPrompt(""); //이어서 질문
      if (answerPreview.current) answerPreview.current.scrollTop = 0;
      setPageId("");
      setReplaced(false);
    } catch (cause) {
      if (request.signal.aborted) return;
      if (isAxiosError(cause) && cause.response?.status === 409) {
        setKeyStatuses((previous) => ({ ...previous, [provider]: "missing" }));
      } else if (isAxiosError(cause) && cause.response?.status === 422) {
        setError(
          "저장된 범위가 바뀌었어요. 노트를 저장하고 범위를 다시 골라 주세요.",
        );
      } else {
        setError(aiErrorMessage(cause, "노트를 요약하지 못했습니다."));
      }
    } finally {
      finishRequest(request);
    }
  }
  // 선택한 범위에 대한 편집안을 만들어 적용 전에 확인할 수 있게 한다.
  async function handleEditProposal(
    requestText = prompt.trim(),
    forcePage = false,
    target = editTarget,
  ) {
    if (
      keyStatus !== "registered" ||
      blocked ||
      activeRequest.current ||
      creatingPage ||
      !requestText.trim()
    )
      return;
    setClarification(undefined);
    setPageChoice(undefined);
    setProposal(null);
    setError("");

    // 새 페이지인지 기존 페이지인지 명확하지 않으면 먼저 사용자에게 묻는다.
    if (!forcePage && isPageRequest(requestText)) {
      const existing = /기존|이미/.test(requestText);
      if (existing || !/새|만들|생성/.test(requestText)) {
        setExistingPageId("");
        setPageChoice({ prompt: requestText, target, existing });
        return;
      }
      forcePage = true;
    }
    const instruction = [forcePage ? "Use action=page." : "", requestText]
      .filter(Boolean)
      .join("\n");
    const requestScope = chooseScope(requestText, false);
    if (!requestScope.scope) {
      setError(requestScope.error ?? "범위를 골라 주세요.");
      return;
    }
    const selection = requestScope.scope.mode.startsWith("SELECTION")
      ? selectedText
      : undefined;
    if (instruction.length > 1000 || (selection?.length ?? 0) > 12000) {
      setError(
        "요청이나 선택 내용이 너무 길어요. 범위를 줄인 뒤 다시 요청해 주세요.",
      );
      return;
    }
    const request = new AbortController();
    activeRequest.current = request;
    setSummarizing(true);
    setError("");
    setEditStatus("");
    setInsertedPage(undefined);
    setProposal(null);

    try {
      const answer = await summarizeNote(
        noteId,
        instruction,
        undefined,
        selection,
        request.signal,
        "edit",
        requestScope.scope,
      );
      if (request.signal.aborted) return;
      const result = readAiNoteEdit(answer);
      // 선택지를 누르면 원래 요청과 선택한 답을 함께 다시 보낸다.
      if (result.action === "clarify") {
        setClarification({ ...result, prompt: requestText, target });
        return;
      }
      const edit: AiNoteEdit =
        forcePage || result.action === "page"
          ? {
              ...result,
              action: "page",
              title: getAiPageTitle(result.content, requestText, result.title),
            }
          : result;
      if (edit.action === "replace" && !target.range) {
        setError("교체할 글자를 먼저 선택해 주세요.");
        return;
      }
      // 새 블록은 즉시 추가하고, 기존 글 교체와 하위 페이지 생성은 확인을 받는다.
      if (edit.action === "insert") {
        try {
          await applyLatestEdit.current(edit, target);
          setEditStatus("본문에 블록을 추가했어요. Ctrl+Z로 되돌릴 수 있어요.");
          return;
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : "블록을 추가하지 못했어요.");
        }
      }
      setProposal({
        edit,
        target,
        preview: JSON.stringify(summaryBlocks(edit.content)),
      });
    } catch (cause) {
      if (!request.signal.aborted)
        setError(
          aiErrorMessage(
            cause,
            "편집 제안을 만들지 못했어요. 어떤 블록을 어디에 넣을지 적어 주세요.",
          ),
        );
    } finally {
      finishRequest(request);
    }
  }

  // 사용자가 확인한 편집안을 노트 편집기에 전달한다.
  async function applyProposal() {
    if (!proposal || blocked || creatingPage || activeRequest.current) return;
    setCreatingPage(true);
    setError("");
    try {
      const page = await onApplyEdit(proposal.edit, proposal.target);
      setInsertedPage(page);
      setProposal(null);
      setEditStatus(
        page
          ? `“${page.title}” 페이지를 본문에 추가했어요.`
          : "편집 제안을 노트에 적용했어요.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error && !isAxiosError(cause)
          ? cause.message
          : "편집 제안을 적용하지 못했어요.",
      );
    } finally {
      setCreatingPage(false);
    }
  }

  // 퀴즈만들기
  async function handleCreateQuiz() {
    if (
      keyStatus !== "registered" ||
      blocked ||
      activeRequest.current ||
      creatingPage
    )
      return;

    const request = new AbortController();
    activeRequest.current = request;
    setSummarizing(true);
    setError("");

    try {
      const response = await summarizeNote(
        noteId,
        "",
        undefined,
        undefined,
        request.signal,
        "quiz",
        scope.scope,
      );
      if (request.signal.aborted) return;
      const text = response.trim();
      const json =
        text.startsWith("```") && text.endsWith("```")
          ? text.split("\n").slice(1, -1).join("\n")
          : text;

      const data: unknown = JSON.parse(json);

      if (
        !Array.isArray(data) ||
        data.length !== 3 ||
        !data.every(isQuizQuestion)
      ) {
        throw new Error("퀴즈 형식이 올바르지 않아요.");
      }
      setQuizQuestions(data);
      setQuizAnswers({});
      setQuizGraded(false);
    } catch (cause) {
      if (!request.signal.aborted)
        setError(aiErrorMessage(cause, "퀴즈를 만들지 못했어요."));
    } finally {
      finishRequest(request);
    }
  }

  // 현재 답변을 새 하위 페이지로 저장한다.
  async function handleCreatePage() {
    if (creatingPage || activeRequest.current || pageId || !summary) return;
    const request = new AbortController();
    activeRequest.current = request;
    setCreatingPage(true);
    setError("");
    try {
      // 답변의 제목을 재사용해 페이지 저장 시 AI를 다시 호출하지 않는다.
      const title = getAiPageTitle(summary, "", summaryTitle);
      setPageId(await onCreatePage(summary, title));
      setSummaryTitle(title);
      onCloseSummary();
    } catch {
      if (!request.signal.aborted)
        setError("요약을 하위 페이지로 저장하지 못했습니다.");
    } finally {
      finishRequest(request);
      setCreatingPage(false);
    }
  }

  function resetAnswer() {
    setSummary("");
    setSummaryTitle("");
    setPageId("");
    setReplaced(false);
    setAnsweredPrompt("");
    setError("");
    if (summaryHost) onCloseSummary();
  }

  // 현재 노트의 본문을 AI 답변으로 교체한다.
  function handleReplaceBody() {
    if (blocked || replaced || !summary) return;
    if (!window.confirm("현재 본문을 AI 요약으로 바꿀까요?")) return;
    setError("");
    setReplaced(onReplaceBody(summary));
  }

  const summaryTitleField = (
    <label className="ai-summary-title-field">
      하위 페이지 제목
      <input
        value={summaryTitle}
        placeholder={getAiPageTitle(summary)}
        maxLength={200}
        disabled={creatingPage}
        onChange={(event) => setSummaryTitle(event.currentTarget.value)}
      />
    </label>
  );

  return (
    <aside
      className="ai-note-panel"
      data-open={open}
      data-mode={windowMode ? "window" : "console"}
      aria-label="AI 노트"
    >
      <button
        type="button"
        className="ai-note-toggle"
        aria-label={open ? "AI 노트 접기" : "AI 노트 열기"}
        aria-expanded={open}
        aria-controls="ai-note-panel-content"
        onClick={togglePanel}
      >
        <span className="ai-note-badge" aria-hidden="true">
          <AnimatedNoteLogo variant="pencil" />
        </span>
      </button>

      <div id="ai-note-panel-content" ref={panel} inert={!open}>
        <header className="ai-note-panel-header">
          <IconButton
            className="ai-note-mode-toggle"
            icon={windowMode ? "collapseWindow" : "expandWindow"}
            label={windowMode ? "콘솔 모드로 전환" : "창 모드로 전환"}
            onClick={() => setWindowMode((value) => !value)}
          />
          <h2 className="ai-note-panel-heading">AI 노트</h2>
          <Link className="ai-note-help-link" to="/help#help-ai-note">
            사용법
          </Link>
        </header>
        <div
          className="ai-note-mode-picker"
          role="group"
          aria-label="AI 노트 기능"
        >
          {aiNoteModes.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              disabled={summarizing || creatingPage || imageBusy}
              onClick={() => changeMode(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {open && mode !== "image" && <AiSavedPromptHistory key={`history-${noteId}`} noteId={noteId} />}
        {mode === "question" && summary && (
          <details className="ai-note-preview" open>
            <summary>AI 답변 미리보기</summary>
            {answeredPrompt && (
              <details className="ai-answered-prompt">
                <summary><strong>내 질문</strong><span>{answeredPrompt}</span></summary>
                <p>{answeredPrompt}</p>
              </details>
            )}
            <div ref={answerPreview} className="ai-note-preview-text"
              role="region" tabIndex={0} aria-label="AI 답변">
              <ReadOnlyNoteBody
                content={summaryContent}
                noteId={Number(noteId)}
                fitPreview
              />
            </div>
          </details>
        )}
        {mode === "question" && summary && (
          <section className="ai-note-response-actions" aria-label="답변 활용">
            <div className="ai-note-answer-heading">
              <h3>답변 활용</h3>
              <button
                type="button"
                disabled={summarizing || creatingPage}
                onClick={resetAnswer}
              >
                답변 초기화
              </button>
            </div>
            {summary && !pageId && summaryTitleField}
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
                    {summaryHost
                      ? "요약 분할 보기 닫기"
                      : "요약 분할 보기 열기"}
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
          </section>
        )}
        {pageId && <p role="status">요약을 하위 페이지로 저장했어요.</p>}

        {mode === "question" && pageDraft && (
          <section
            className="ai-page-draft"
            aria-label="페이지 초안과 저장 위치"
          >
            <header>
              <span>페이지 초안</span>
              <h3>{pageDraft.draft.title}</h3>
              <p>보낸 범위 · {pageDraft.scopeLabel}</p>
              <p>저장 형식 · 편집 가능한 노트 블록</p>
            </header>
            <details>
              <summary>본문 미리보기</summary>
              <div className="ai-page-draft-preview">
                <ReadOnlyNoteBody
                  content={draftBlocks}
                  noteId={Number(noteId)}
                />
              </div>
            </details>

            {pageDraft.image && (
              <figure className="ai-page-draft-image">
                <img
                  src={`data:${pageDraft.image.mimeType};base64,${pageDraft.image.data}`}
                  alt={`${pageDraft.draft.title} 삽화`}
                />
                <figcaption>AI가 생성한 삽화</figcaption>
              </figure>
            )}
            {pageDraft.imageError && (
              <p role="status">{pageDraft.imageError}</p>
            )}
            {savedDraftPage ? (
              <p role="status">
                하위 페이지를 저장했어요.{" "}
                <Link to={`/mypage/${savedDraftPage}`}>저장한 페이지 열기</Link>
              </p>
            ) : (
              <>
                <fieldset disabled={creatingPage}>
                  <legend>저장할 상위 페이지</legend>
                  {pageDraft.draft.parentPath.length > 0 && (
                    <p>
                      요청한 경로 · 내 자료 /{" "}
                      {pageDraft.draft.parentPath.join(" / ")}
                    </p>
                  )}
                  {pageDraft.candidates.length > 1 && !manualPages && (
                    <p>
                      같은 경로의 페이지가 여러 개 있어요. 수정일을 보고 선택해
                      주세요.
                    </p>
                  )}
                  {!pageDraft.candidates.length && !manualPages && (
                    <p>저장할 상위 페이지를 골라 주세요.</p>
                  )}

                  {manualPages && (
                    <>
                      <label htmlFor="ai-page-parent-search">
                        상위 페이지 검색
                      </label>
                      <input
                        id="ai-page-parent-search"
                        type="search"
                        value={destinationQuery}
                        onChange={(event) =>
                          setDestinationQuery(event.currentTarget.value)
                        }
                        placeholder="페이지 제목 또는 경로"
                      />
                      {!visibleDestinations.length && (
                        <p role="status">일치하는 페이지가 없어요.</p>
                      )}
                    </>
                  )}
                  <select
                    aria-label="저장할 상위 페이지"
                    value={destination}
                    onChange={(event) =>
                      setDestination(event.currentTarget.value)
                    }
                  >
                    <option value="">상위 페이지 선택</option>
                    {visibleDestinations.map((item) => (
                      <option key={item.id} value={item.id}>
                        내 자료 / {item.path.join(" / ")} ·{" "}
                        {item.updatedAt?.replace("T", " ").slice(0, 16)} · #
                        {item.id}
                      </option>
                    ))}
                  </select>
                  {destination && (
                    <Link
                      to={"/mypage/" + destination}
                      target="_blank"
                      rel="noopener"
                    >
                      선택한 상위 페이지 확인
                    </Link>
                  )}
                  {!manualPages && (
                    <button
                      type="button"
                      disabled={loadingPages}
                      onClick={() => void handleLoadDestinations()}
                    >
                      {loadingPages ? "불러오는 중…" : "내 자료에서 찾기"}
                    </button>
                  )}
                </fieldset>
                <div className="ai-note-prompt-actions">
                  <button
                    type="button"
                    onClick={() => setPageDraft(null)}
                    disabled={creatingPage}
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    className="ai-note-primary-action"
                    disabled={
                      !destination || blocked || summarizing || creatingPage
                    }
                    onClick={() => void handleSaveDraft()}
                  >
                    {creatingPage
                      ? "저장 중…"
                      : pageDraft.imageError
                        ? "텍스트만 저장"
                        : "하위 페이지로 저장"}
                  </button>
                </div>
              </>
            )}
          </section>
        )}
        {open && mode === "question" && (
          <div className="ai-note-setting ai-note-scope">
            <label htmlFor="ai-provider">사용할 AI</label>
            <select
              id="ai-provider"
              aria-describedby="ai-provider-help"
              value={provider}
              disabled={summarizing || creatingPage}
              onChange={(event) => {
                setProvider(
                  event.currentTarget.value === "groq" ? "groq" : "gemini",
                );
              }}
            >
              <option value="gemini">Gemini</option>
              <option value="groq">Groq</option>
            </select>
            <p id="ai-provider-help" className="ai-note-setting-help">질문·요약에 사용할 AI를 골라요. 페이지 초안은 Gemini로 만들어요.</p>
          </div>
        )}

        {open && keyStatus === "checking" && (
          <p role="status">AI 연결 상태를 확인하는 중이에요.</p>
        )}
        {open && keyStatus === "missing" && (
          <div className="ai-key-notice" role="status">
            <p>AI를 사용하려면 {activeProvider === "groq" ? "Groq" : "Gemini"} API 키를 먼저 연결해 주세요.</p>
            <Link to="/mypage/settings">키 설정하기</Link>
          </div>
        )}
        {open && keyStatus === "failed" && (
          <p role="alert">
            AI 연결 상태를 확인하지 못했어요. 패널을 다시 열어 주세요.
          </p>
        )}
        {keyStatus === "registered" && blocked && (
          <p>현재 노트가 저장되면 요청할 수 있어요.</p>
        )}
        {mode === "edit" && pageChoice && (
          <section className="ai-note-preview" aria-label="페이지 삽입 방식">
            <h3>
              {pageChoice.existing
                ? "연결할 페이지 선택"
                : "어떤 페이지를 넣을까요?"}
            </h3>
            {!pageChoice.existing ? (
              <div className="ai-note-prompt-actions">
                <button
                  type="button"
                  disabled={blocked}
                  onClick={() =>
                    void handleEditProposal(
                      pageChoice.prompt,
                      true,
                      pageChoice.target,
                    )
                  }
                >
                  새 하위 페이지 만들기
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPageChoice({ ...pageChoice, existing: true })
                  }
                >
                  기존 페이지 연결
                </button>
              </div>
            ) : (
              <div className="ai-note-prompt-actions">
                <select
                  aria-label="기존 페이지"
                  value={existingPageId}
                  onChange={(event) =>
                    setExistingPageId(event.currentTarget.value)
                  }
                >
                  <option value="">페이지 선택</option>
                  {linkablePages.map((page) => (
                    <option key={page.pageId} value={page.pageId}>
                      {page.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!existingPageId || blocked}
                  onClick={() => {
                    try {
                      const page = onLinkPage(
                        existingPageId,
                        pageChoice.target,
                      );
                      setInsertedPage(page);
                      setEditStatus(
                        page.title + " 페이지를 본문에 연결했어요.",
                      );
                      setPageChoice(undefined);
                      setError("");
                    } catch (cause) {
                      setError(
                        cause instanceof Error
                          ? cause.message
                          : "페이지를 연결하지 못했어요.",
                      );
                    }
                  }}
                >
                  본문에 연결
                </button>
              </div>
            )}
            <button type="button" onClick={() => setPageChoice(undefined)}>
              닫기
            </button>
          </section>
        )}
        {mode === "edit" && clarification && (
          <section className="ai-note-preview" aria-label="AI 확인 질문">
            <h3>{clarification.question}</h3>
            <div className="ai-note-prompt-actions">
              {clarification.options.map((option, index) => (
                <button
                  key={index}
                  type="button"
                  disabled={blocked || summarizing}
                  onClick={() =>
                    void handleEditProposal(
                      clarification.prompt + "\n사용자 선택: " + option,
                      false,
                      clarification.target,
                    )
                  }
                >
                  {option}
                </button>
              ))}
              <button type="button" onClick={() => setClarification(undefined)}>
                닫기
              </button>
            </div>
          </section>
        )}
        {mode === "edit" && proposal && (
          <section className="ai-note-preview" aria-label="AI 편집 제안">
            <h3>
              {proposal.edit.action === "page"
                ? proposal.edit.title || "AI 하위 페이지"
                : proposal.edit.action === "replace"
                  ? "선택 영역 교체"
                  : "블록 추가"}
            </h3>
            <ReadOnlyNoteBody
              content={proposal.preview}
              noteId={Number(noteId)}
              fitPreview
            />
            <div className="ai-note-prompt-actions">
              <button
                type="button"
                disabled={blocked || creatingPage || summarizing}
                onClick={() => void applyProposal()}
              >
                {creatingPage
                  ? "적용 중…"
                  : proposal.edit.action === "page"
                    ? "하위 페이지로 저장"
                    : proposal.edit.action === "replace"
                      ? "선택한 글 교체"
                      : "본문에 블록 추가"}
              </button>
              <button
                type="button"
                disabled={creatingPage}
                onClick={() => setProposal(null)}
              >
                제안 닫기
              </button>
            </div>
          </section>
        )}
        {mode === "edit" && editStatus && <p role="status">{editStatus}</p>}
        {mode === "edit" && insertedPage && (
          <div className="ai-note-prompt-actions">
            <button
              type="button"
              onClick={() => {
                if (!onFindPage(insertedPage.pageId))
                  setError("본문에서 페이지 블록을 찾지 못했어요.");
              }}
            >
              삽입 위치로 이동
            </button>
            <Link to={`/mypage/${insertedPage.pageId}`}>새 페이지 열기</Link>
          </div>
        )}
        {error && open && <p role="alert">{error}</p>}
        {mode === "quiz" && quizQuestions.length > 0 && (
          <section className="ai-note-quiz" aria-label="생성된 퀴즈">
            <h3>생성된 퀴즈</h3>
            {quizQuestions.map((item, index) => (
              <div key={index}>
                <p>
                  {index + 1}. {item.question}
                </p>
                <ol>
                  {item.choices.map(
                    (
                      choice,
                      choiceIndex, //item은 문제 객체,index는 0부터 시작하는 순서 번호
                    ) => (
                      <li
                        key={choiceIndex}
                        className="quiz-choice"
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
                    ),
                  )}
                </ol>
                {quizGraded && (
                  <p>
                    {quizAnswers[index] === item.answerIndex
                      ? "정답입니다."
                      : "틀렸습니다."}{" "}
                    정답: {item.choices[item.answerIndex]}
                    <br />
                    {item.explanation}
                  </p>
                )}
              </div>
            ))}
            <button
              type="button"
              disabled={
                quizGraded ||
                quizQuestions.some(
                  (_, index) => quizAnswers[index] === undefined,
                )
              }
              onClick={() => setQuizGraded(true)}
            >
              채점하기
            </button>

            {quizGraded && (
              <>
                <p role="status">
                  {
                    quizQuestions.filter(
                      (item, index) => quizAnswers[index] === item.answerIndex,
                    ).length
                  }
                  /{quizQuestions.length}개 정답
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setQuizAnswers({});
                    setQuizGraded(false);
                  }}
                >
                  같은 문제 다시풀기
                </button>
              </>
            )}
          </section>
        )}
        {open && mode === "question" && (
          <ExternalNoteSource
            key={`external-${noteId}`}
            reference={externalSource}
            onReferenceChange={(value) => setExternal(value ? { ...value, noteId } : null)}
            onAttach={onAttachFile}
            disabled={blocked || summarizing || creatingPage}
          />
        )}
        <AiImageGenerator
          key={`image-${noteId}`}
          noteId={noteId}
          active={mode === "image" && keyStatus === "registered"}
          blocked={blocked}
          onAttach={onAttachImage}
          onBusyChange={setImageBusy}
        />
        {keyStatus === "registered" && mode !== "image" && (
          <form
            className="ai-note-prompt"
            onSubmit={(event) => {
              event.preventDefault();
              if (mode === "edit") {
                if (!blocked && !activeRequest.current && !creatingPage)
                  rememberPrompt(prompt, "edit");
                void handleEditProposal();
              } else if (mode === "quiz") void handleCreateQuiz();
              else void handleSummarize();
            }}
          >
            {!externalSource && <div className="ai-note-setting ai-note-scope">
              <label htmlFor="ai-note-scope">보낼 범위</label>
              <select
                id="ai-note-scope"
                value={effectiveChoice}
                disabled={summarizing || creatingPage}
                aria-describedby={scope.error ? "ai-scope-help ai-scope-warning" : "ai-scope-help"}
                onChange={(event) => {
                  setScopeChoice(event.currentTarget.value);
                  setError("");
                }}
              >
                <option value="auto">
                  자동 ·{" "}
                  {scopeChoice === "auto" || effectiveChoice === "auto"
                    ? scope.label
                    : "요청에 맞춰 선택"}
                </option>
                <option value="note">전체 노트</option>
                {mode !== "quiz" && selectedText.trim() && (
                  <option value="selection">선택 영역</option>
                )}
                {previousAvailable && (
                  <option value="previous">직전 답변</option>
                )}
                {sections.map((section, index) => (
                  <option key={section.id} value={`section:${section.id}`}>
                    {section.path}
                    {sections.some(
                      (item, i) => i !== index && item.path === section.path,
                    )
                      ? ` (${index + 1})`
                      : ""}
                  </option>
                ))}
              </select>
              <p id="ai-scope-help" className="ai-note-setting-help">자동은 질문과 선택 영역을 보고 읽을 범위를 골라요.</p>
              {scope.error && (
                <p id="ai-scope-warning" role="status">
                  {scope.error}
                </p>
              )}
            </div>}
            {!externalSource && mode !== "quiz" && selectedText && (
              <div className="ai-note-selection">
                <span role="status">선택한 내용 · {selectedText.length}자</span>
                <button
                  type="button"
                  disabled={summarizing}
                  onClick={onClearSelectedText}
                >
                  선택 해제
                </button>
              </div>
            )}
            {mode !== "quiz" && (
              <>
                <details className="ai-prompt-history">
                  <summary>최근 요청</summary>
                  {recentRequests.length === 0 ? (
                    <p>이 노트에 아직 요청 기록이 없어요.</p>
                  ) : (
                    <ul>
                      {recentRequests.map((entry) => (
                        <li key={`${entry.mode}:${entry.text}`}>
                          <button
                            type="button"
                            disabled={summarizing}
                            onClick={(event) => {
                              changeMode(entry.mode);
                              setDrafts((previous) => ({
                                ...previous,
                                [entry.mode]: entry.text,
                              }));
                              const details =
                                event.currentTarget.closest("details");
                              if (details) details.open = false;
                              event.currentTarget.form
                                ?.querySelector("textarea")
                                ?.focus();
                            }}
                          >
                            <span>{entry.text}</span>
                            <time dateTime={entry.date}>
                              {new Date(entry.date).toLocaleDateString("ko-KR")}
                            </time>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
                {mode === "edit" && (
                  <div className="ai-note-prompt-actions" role="group" aria-label="편집 예시">
                    <button type="button" disabled={summarizing || creatingPage}
                      onClick={() => { setScopeChoice(editTarget.range ? "selection" : "auto"); setPrompt(editTarget.range
                        ? "선택한 글의 내용만 읽고, 내용에 맞는 열 제목을 붙인 마크다운 표를 만들어 선택한 글 바로 아래에 추가해 줘. 선택한 글은 그대로 남겨 줘."
                        : "현재 노트의 핵심 내용을 내용에 맞는 열 제목을 붙인 마크다운 표로 정리해서 본문 끝에 추가해 줘."); }}>
                      표로 정리
                    </button>
                    <button type="button" disabled={!editTarget.range || summarizing || creatingPage}
                      onClick={() => setPrompt("선택한 글을 더 쉽게 읽히도록 다듬어서 교체해 줘.")}>
                      선택한 글 다듬기
                    </button>
                    <button type="button" disabled={summarizing || creatingPage}
                      onClick={() => setPrompt("핵심 내용을 정리해서 새 하위 페이지로 만들어 줘.")}>
                      하위 페이지 초안
                    </button>
                    {!editTarget.range && <small>글을 드래그하면 선택한 부분만 다듬을 수 있어요.</small>}
                  </div>
                )}
                <label htmlFor="ai-note-prompt">
                  {mode === "edit"
                    ? "노트에 반영할 변경"
                    : "질문 또는 요약 요청"}
                </label>
                <textarea
                  id="ai-note-prompt"
                  className="note-reading-surface"
                  value={prompt}
                  onChange={(event) => setPrompt(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key !== "Enter" ||
                      event.shiftKey ||
                      event.altKey ||
                      event.ctrlKey ||
                      event.metaKey ||
                      event.nativeEvent.isComposing ||
                      !readEnterToSend(memberId)
                    )
                      return;

                    event.preventDefault();
                    if (
                      !event.repeat &&
                      prompt.trim() &&
                      !blocked &&
                      !activeRequest.current &&
                      !creatingPage
                    ) {
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder={
                    mode === "edit"
                      ? "예: 선택한 문장 아래에 비교 표를 추가해 줘."
                      : "예: 핵심 개념 세 가지를 설명해 줘."
                  }
                  rows={3}
                  maxLength={1000}
                  disabled={summarizing}
                />
              </>
            )}
            {mode === "quiz" && !quizQuestions.length && (
              <p>현재 노트에서 객관식 문제 3개를 만들어요.</p>
            )}
            <p className="ai-note-send-preview" aria-live="polite">
              <strong>{sendProviderName}에 보낼 내용</strong>
              <span>{sendScopeLabel}</span>
            </p>
            <div className="ai-note-prompt-actions">
              <button
                type="submit"
                className="ai-note-primary-action"
                disabled={
                  blocked ||
                  summarizing ||
                  creatingPage ||
                  (!externalSource && !scope.scope) ||
                  (mode === "edit" && !prompt.trim())
                }
              >
                {summarizing
                  ? "AI 응답 생성 중…"
                  : mode === "edit"
                    ? "편집 요청 보내기"
                    : mode === "quiz"
                      ? quizQuestions.length
                        ? "새 퀴즈 만들기"
                        : "퀴즈 만들기"
                      : externalSource
                        ? "외부 자료로 질문·요약"
                        : prompt.trim()
                        ? isPageSaveRequest(prompt)
                          ? "페이지 초안 만들기"
                          : "질문 보내기"
                        : selectedScope
                          ? "선택한 부분 요약"
                          : scope.scope?.mode === "NOTE"
                            ? "노트 전체 요약"
                            : "요약하기"}
              </button>
              {mode === "question" && !externalSource &&
                prompt.trim() &&
                !isPageSaveRequest(prompt) && (
                  <button
                    type="button"
                    disabled={
                      blocked ||
                      summarizing ||
                      creatingPage ||
                      !scope.scope ||
                      scope.scope.mode === "PREVIOUS"
                    }
                    onClick={() => void handlePageDraft()}
                  >
                    페이지 초안 만들기
                  </button>
                )}
              {summarizing && (
                <button type="button" onClick={cancelRequest}>
                  요청 취소
                </button>
              )}
              {mode === "question" && summary && (
                <button
                  type="button"
                  disabled={
                    blocked ||
                    summarizing ||
                    creatingPage ||
                    (!externalSource && !scope.scope) ||
                    !prompt.trim()
                  }
                  onClick={() => void handleSummarize(true)}
                >
                  이어서 질문
                </button>
              )}
            </div>
          </form>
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
            {!pageId && summaryTitleField}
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
            <div className="note-summary-text">
              <ReadOnlyNoteBody
                content={summaryContent}
                noteId={Number(noteId)}
                fitPreview
              />
            </div>
          </section>,
          summaryHost,
        )}
    </aside>
  );
}
