import type { NoteSelectionRange } from "./noteInputSelection";

export type AiNoteEdit = {
  action: "insert" | "replace" | "page";
  title?: string;
  content: string;
};

export type AiNoteEditTarget = {
  content: string;
  range: NoteSelectionRange | null;
};

export type AiNoteClarification = { action: "clarify"; question: string; options: string[] };

export function readAiNoteEdit(text: string): AiNoteEdit | AiNoteClarification {
  const json = text.trim().replace(/^`{3}(?:json)?\s*/i, "").replace(/\s*`{3}$/, "");
  const value: unknown = JSON.parse(json);
  // 확인 질문은 질문 문장과 유효한 선택지가 있어야 표시한다.
  if (value && typeof value === "object" && "action" in value && value.action === "clarify" &&
      "question" in value && typeof value.question === "string" && value.question.trim() &&
      "options" in value && Array.isArray(value.options)) {
    const options = value.options.filter((option): option is string => typeof option === "string" && Boolean(option.trim()));
    if (options.length >= 2) return { action: "clarify", question: value.question.slice(0, 220), options: options.slice(0, 4).map((option) => option.trim().slice(0, 100)) };
  }
  // AI 응답에서 편집기가 지원하는 작업과 필드만 받는다.
  if (
    !value || typeof value !== "object" || !("action" in value) ||
    (value.action !== "insert" && value.action !== "replace" && value.action !== "page") ||
    !("content" in value) || typeof value.content !== "string" || !value.content.trim()
  ) {
    throw new Error("지원하는 편집 작업을 받지 못했어요. 삽입, 선택 영역 교체 또는 하위 페이지 생성을 요청해 주세요.");
  }
  return {
    action: value.action,
    content: value.content,
    title: "title" in value && typeof value.title === "string" ? value.title.trim().slice(0, 200) : undefined,
  };
}

export function getRequestedAiPageTitle(prompt: string): string {
  // 프롬프트에서 따옴표로 지정한 제목을 읽는다.
  const specified = prompt.match(/제목(?:은|을|이름)?\s*[:：]?\s*["“'‘]([^"”'’\r\n]+)["”'’]/)?.[1];
  return Array.from(specified?.trim() ?? "").slice(0, 200).join("");
}

export function getAiPageTitle(content: string, prompt = "", proposedTitle = ""): string {
  const lines = content.split(/\r?\n/).map((line) => line.trim());
  const heading = lines.find((line) => /^#{1,6}\s+/.test(line));
  const firstLine = lines.find((line) => line && !/^[|#`]/.test(line));
  const inferred = (heading ?? firstLine ?? "").replace(/^(?:#{1,6}|[-*+]|\d+\.)\s+/, "").replace(/\*\*/g, "").trim();
  const title = getRequestedAiPageTitle(prompt) || proposedTitle.trim() || Array.from(inferred).slice(0, 60).join("") || "AI 요약";
  return Array.from(title).slice(0, 200).join("");
}
