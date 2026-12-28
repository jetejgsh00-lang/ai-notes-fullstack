import type { ModelUsage, UsageCounts, UsageProvider, UsageReport } from "../api/noteApi";

export const providers = ["Gemini", "Groq"] as const;
const number = new Intl.NumberFormat("ko-KR");
export const formatUsage = (value: number | null) => value == null ? "—" : number.format(value);

// 미수집 항목을 0으로 취급하면 실제보다 적은 합계를 보여줄 수 있다.
function sum(a: number | null, b: number | null) {
  return a == null || b == null ? null : a + b;
}

export function sumUsage(rows: UsageCounts[]): UsageCounts {
  return rows.reduce<UsageCounts>((total, row) => ({
    requests: total.requests + row.requests,
    inputTokens: sum(total.inputTokens, row.inputTokens),
    outputTokens: sum(total.outputTokens, row.outputTokens),
    // 제공사가 집계한 총 토큰은 입력과 출력의 합과 다를 수 있다.
    totalTokens: sum(total.totalTokens, row.totalTokens),
  }), { requests: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 });
}

// 날짜 순서는 서버가 정한다. 값이 없는 막대는 사용량 0과 구분한다.
export function chartPoints(series: UsageReport["series"], metric: keyof UsageCounts) {
  const byLabel = new Map<string, Record<UsageProvider, number | null>>();
  for (const row of series) {
    const point = byLabel.get(row.label) ?? { Gemini: null, Groq: null };
    point[row.provider] = row[metric];
    byLabel.set(row.label, point);
  }
  return Array.from(byLabel, ([label, values]) => ({ label, values }));
}

export function limitKey(memberId: number, { provider, model }: Pick<ModelUsage, "provider" | "model">) {
  // 기존 Gemini 한도를 그대로 읽고, 다른 회원이나 제공사의 한도와 분리한다.
  return "ai-notes:" + provider.toLowerCase() + "-limits:" + memberId + ":" + model;
}

export function limitStatus(used: number | null, limit: number) {
  if (used == null || !Number.isSafeInteger(limit) || limit <= 0) return null;
  const percent = Math.floor(used * 100 / limit);
  const label = percent >= 100 ? "한도 도달" : percent >= 95 ? "한도 임박" : percent >= 80 ? "주의" : "정상";
  return { percent, label, remaining: Math.max(0, limit - used) };
}
