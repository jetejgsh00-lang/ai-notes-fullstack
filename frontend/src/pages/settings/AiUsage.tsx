import "../../settings.css";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import SummaryComparison from "./SummaryComparison";
import { ActionIcon } from "../../components/IconButton";
import UsageDashboard from "./UsageDashboard";
import { formatUsage as tokens } from "../../utils/usageStats";
import { readAiUsage } from "../../utils/aiUsage";
import { useEffect, useState } from "react";

// Groq가 보낸 초기화 대기 시간을 밀리초로 환산한다.
function resetDelayMs(value: string | null) {
  const match = value?.match(
    /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?(?:(\d+)ms)?$/,
  );

  if (!match || !match.slice(1).some((part) => part !== undefined)) {
    return null;
  }

  const [, hours = "0", minutes = "0", seconds = "0", milliseconds = "0"] =
    match;
  return (
    Number(hours) * 3_600_000 +
    Number(minutes) * 60_000 +
    Number(seconds) * 1_000 +
    Number(milliseconds)
  );
}

export default function AiUsage() {
  const { memberId } = useOutletContext<{ memberId?: number | null }>();
  const [params] = useSearchParams();
  const comparing = params.get("view") === "summary";
  return (
    <main className="ai-usage-page">
      <h1 className="feature-page-title">
        <ActionIcon icon="sparkles" /> AI 사용량
      </h1>
      {memberId === null ? (
        <p>
          <Link to="/login">로그인</Link>하면 사용량을 볼 수 있어요.
        </p>
      ) : memberId === undefined ? (
        <p role="status">계정 확인 중…</p>
      ) : (
        <>
          <nav className="usage-views" aria-label="AI 사용량 보기">
            <Link to="/mypage/ai-usage" aria-current={!comparing ? "page" : undefined}>내 사용량</Link>
            <Link to="?view=summary" aria-current={comparing ? "page" : undefined}>요약 토큰 비교</Link>
          </nav>
          {/* 같은 계정에서 탭을 이동하면 실측 결과를 유지한다. */}
          <div hidden={!comparing}>
            <SummaryComparison key={memberId} active={comparing} />
          </div>
          {!comparing && (
            <>
              <UsageDashboard key={memberId} memberId={memberId} />
              <section className="usage-widget"><RecentWidgetUsage memberId={memberId} /></section>
            </>
          )}
        </>
      )}
    </main>
  );
}

function RecentWidgetUsage({ memberId }: { memberId: number }) {
  const usage = readAiUsage(memberId);

  // 토큰 갱신시간
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <>
      <h2>최근 포스트잇 AI 정리</h2>
      {usage ? (
        <>
          <time dateTime={usage.at}>
            {new Date(usage.at).toLocaleString("ko-KR")}
          </time>
          <ul>
            {usage.items.map((entry) => {
              const used = entry.outputTokens;
              const limit = entry.outputLimit;
              const remaining =
                limit !== null && used !== null
                  ? Math.max(0, limit - used)
                  : null;
              const quota =
                entry.provider === "Groq" ? entry.rateLimit : null;
              const quotaLimit = quota?.tokenLimit;
              const quotaRemaining = quota?.remainingTokens;
              const delay = resetDelayMs(quota?.resetAfter ?? null);
              const resetAt =
                delay === null ? null : Date.parse(usage.at) + delay;
              const secondLeft =
                resetAt === null
                  ? null
                  : Math.max(0, Math.ceil((resetAt - now) / 1000));

              return (
                <li key={entry.provider}>
                  <h3>{entry.provider}</h3>
                  <p>
                    사용한 출력 토큰 <strong>{tokens(used)}</strong>
                  </p>
                  {entry.inputTokens != null && (
                      <p>
                        요청에 보낸 토큰{" "}
                        <strong>{tokens(entry.inputTokens)}</strong>
                        {entry.imageInputTokens != null && (
                          <>
                            {" "}
                            · 이미지{" "}
                            <strong>
                              {tokens(entry.imageInputTokens)}
                            </strong>
                          </>
                        )}
                      </p>
                    )}
                  <p>
                    요청당 남은 출력 토큰{" "}
                    <strong>
                      {limit == null ? "한도 정보 없음" : tokens(remaining)}
                    </strong>
                  </p>
                  {limit !== null && limit > 0 && used !== null && (
                    <>
                      <progress
                        aria-label={entry.provider + " 요청당 토큰 사용률"}
                        max={limit}
                        value={Math.min(used, limit)}
                      />
                      <small>요청당 한도 {tokens(limit)}토큰</small>
                    </>
                  )}
                  {/* 토큰한도 */}
                  {quotaLimit != null &&
                    quotaLimit > 0 &&
                    quotaRemaining != null && (
                      <section aria-label="Groq 분당 토큰 한도">
                        <h4>Groq 분당 토큰 한도</h4>
                        {secondLeft === 0 ? (
                          <p>
                            갱신 시각이 지났습니다. 다음 Groq 요청에서
                            잔량을 확인하세요
                          </p>
                        ) : (
                          <>
                            <p>
                              남은 토큰{" "}
                              <strong>{tokens(quotaRemaining)}</strong> /{" "}
                              {tokens(quotaLimit)}
                            </p>
                            <progress
                              aria-label="Groq 분당 토큰 사용률"
                              max={quotaLimit}
                              value={Math.max(
                                0,
                                Math.min(
                                  quotaLimit,
                                  quotaLimit - quotaRemaining,
                                ),
                              )}
                            />
                            {secondLeft !== null && (
                              <small>갱신까지 {secondLeft}초</small>
                            )}
                          </>
                        )}
                      </section>
                    )}
                </li>
              );
            })}
          </ul>
          <p>
            위의 남은 출력 토큰은 최근 요청의 출력 한도를 기준으로 계산해요.
            Groq 분당 잔량은 Groq가 응답에서 알려준 값이에요.
          </p>
        </>
      ) : (
        <p className="empty-state">
          포스트잇에서 AI 정리를 완료하면 입력·출력 토큰이 여기에 표시돼요.
        </p>
      )}
    </>
  );
}
