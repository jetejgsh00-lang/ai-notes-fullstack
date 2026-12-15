import type { AiTokenUsage } from "../api/noteApi";

type RecentAiUsage = { at: string; items: AiTokenUsage[] };

const key = (memberId: number) => "ai-notes:recent-widget-ai-usage:" + memberId;

// 이 브라우저에서 회원별로 최근 성공한 요청의 사용량만 보관한다.
export function saveAiUsage(memberId: number, items: AiTokenUsage[]) {
  try {
    localStorage.setItem(
      key(memberId),
      JSON.stringify({ at: new Date().toISOString(), items }),
    );
  } catch {
    // 사용량 기록 실패로 AI 정리 결과를 버리지 않는다.
  }
}

export function readAiUsage(memberId: number): RecentAiUsage | null {
  try {
    const raw = localStorage.getItem(key(memberId));
    if (!raw) return null;
    const data: RecentAiUsage = JSON.parse(raw);
    return Array.isArray(data?.items) ? data : null;
  } catch {
    return null;
  }
}
