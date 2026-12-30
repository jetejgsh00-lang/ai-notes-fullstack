import type { AiKeyProvider } from "../api/aiKeyApi";

type ApiRow = {
  variant: "all" | "summary";
  input: number;
  output: number | null;
  total: number | null;
  ms: number;
  answer: string;
  finish?: string;
};

export type ApiReport = {
  provider: AiKeyProvider;
  copies: number;
  noteId?: number | null;
  noteTitle?: string | null;
  model: string;
  date: string;
  rows: ApiRow[];
};

const count = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
const text = (s: unknown): s is string => typeof s === "string" && !!s.trim();

// 선택한 서비스와 길이에 대한 두 측정값이 모두 있을 때만 절감률을 표시한다.
export function validateBenchmark(data: ApiReport, provider: AiKeyProvider, copies: number, noteId?: number): ApiReport {
  if (Array.isArray(data?.rows) && data.provider === provider && (data.noteId ?? undefined) === noteId && data.copies === copies && text(data.model)
    && text(data.date) && Number.isFinite(Date.parse(data.date))
    && data.rows.length === 2 && ["all", "summary"].every(variant =>
      data.rows.some((r: ApiRow) => r?.variant === variant &&
        count(r.input) && r.input > 0 && count(r.ms) && text(r.answer) &&
        (r.output === null || count(r.output)) && (r.total === null || count(r.total)) &&
        (r.finish == null || typeof r.finish === "string")))) {
    return data;
  }
  throw Error("Unsupported comparison");
}

// 로컬과 API 모두 같은 조건의 두 입력량으로 절감률을 계산한다.
export function tokenDifference(all: number, selected: number) {
  const saved = all - selected;
  const rate = Math.abs(saved) / all * 100;
  const percent = rate > 0 && rate < 0.1 ? "0.1% 미만" : Number(rate.toFixed(1)) + "%";
  return { saved, percent, direction: saved > 0 ? "감소" : saved < 0 ? "증가" : "변화 없음" };
}
