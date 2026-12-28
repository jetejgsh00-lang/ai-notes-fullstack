import "../../settings.css";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import SummaryComparison from "./SummaryComparison";
import { ActionIcon } from "../../components/IconButton";
import { fetchGeminiUsage, type GeminiModelUsage } from "../../api/noteApi";
import { readAiUsage } from "../../utils/aiUsage";
import { useEffect, useState } from "react";

const number = new Intl.NumberFormat("ko-KR");

function tokens(value: number | null) {
  return value === null ? "—" : number.format(value);
}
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

// 사용자가 설정한 한도와 모델별 사용량으로 게이지를 표시한다.
function GeminiUsageMeters({ memberId, usage }: { memberId: number; usage: GeminiModelUsage }) {
  const key = "ai-notes:gemini-limits:" + memberId + ":" + usage.model;
  const [limits, setLimits] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
      return { tokens: String(saved.tokens ?? ""), requests: String(saved.requests ?? "") };
    } catch {
      return { tokens: "", requests: "" };
    }
  });
  const [saveMessage, setSaveMessage] = useState("");
  const meters = [
    { label: "최근 60초 입력 토큰", used: usage.inputTokens, limit: Number(limits.tokens) },
    { label: "오늘 사용한 요청", used: usage.requests, limit: Number(limits.requests) },
  ];

  return (
    <section aria-label={usage.model}>
      <h3>{usage.model}</h3>
      <p>다음 일일 갱신 <time dateTime={new Date(usage.resetAt).toISOString()}>{new Date(usage.resetAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} (한국 시간)</time></p>
      <p><a href="https://aistudio.google.com/rate-limit" target="_blank" rel="noreferrer">Google AI Studio에서 모델 한도 확인</a></p>
      <form onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const next = {
          tokens: String(form.get("tokens") ?? ""),
          requests: String(form.get("requests") ?? ""),
        };
        setLimits(next);
        try {
          localStorage.setItem(key, JSON.stringify(next));
          setSaveMessage("한도를 저장했어요.");
        } catch {
          setSaveMessage("한도를 현재 화면에 적용했어요. 브라우저에 저장하지 못했어요.");
        }
      }}>
        <label>분당 입력 토큰 한도 <input name="tokens" type="number" min={1} step={1} defaultValue={limits.tokens} /></label>{" "}
        <label>일일 요청 한도 <input name="requests" type="number" min={1} step={1} defaultValue={limits.requests} /></label>{" "}
        <button type="submit">한도 저장</button>
        {saveMessage && <p role="status">{saveMessage}</p>}
      </form>
      {meters.map(({ label, used, limit }) => (
        <div key={label}>
          <p>{label} <strong>{tokens(used)}</strong>{limit > 0 && (
            <> / {tokens(limit)} · 추정 잔량 <strong>{tokens(Math.max(0, limit - used))}</strong></>
          )}</p>
          {limit > 0 && <progress aria-label={label} max={limit} value={Math.min(used, limit)} />}
        </div>
      ))}
    </section>
  );
}

function GeminiUsageGauge({ memberId }: { memberId: number }) {
  const [models, setModels] = useState<GeminiModelUsage[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;

    // 서버에서 최신 사용량을 다시 받아 모델별 표시를 갱신한다.
    async function refresh() {
      try {
        const result = await fetchGeminiUsage(controller.signal);
        if (controller.signal.aborted) return;
        resultResetTimes = result.map(({ resetAt }) => resetAt);
        setModels(result);
        setFailed(false);
      } catch {
        if (controller.signal.aborted) return;
        setFailed(true);
      }

      const nextReset = Math.min(...(resultResetTimes ?? []));
      timer = window.setTimeout(refresh, Math.min(10_000, Math.max(200, nextReset - Date.now() + 100)));
    }

    let resultResetTimes: number[] | undefined;
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [memberId]);

  return (
    <section aria-labelledby="gemini-usage-heading">
      <h2 id="gemini-usage-heading">Gemini 사용량</h2>
      <p>A/N에서 성공한 Gemini API 호출을 모델별로 집계해요. 최근 60초 입력량과 일일 잔량은 추정치예요.</p>
      {failed ? <p role="alert">Gemini 사용량을 불러오지 못했어요.</p> : (
        models ? models.map((usage) => (
          <GeminiUsageMeters key={usage.model} memberId={memberId} usage={usage} />
        )) : <p role="status">Gemini 사용량을 불러오는 중…</p>
      )}
    </section>
  );
}

export default function AiUsage() {
  const { memberId } = useOutletContext<{ memberId?: number | null }>();
  const [params] = useSearchParams();
  const comparing = params.get("view") === "summary";
  return (
    <main className="ai-usage-page">
      <h1>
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
              <GeminiUsageGauge key={memberId} memberId={memberId} />
              <RecentWidgetUsage memberId={memberId} />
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
              const reseAt =
                delay === null ? null : Date.parse(usage.at) + delay;
              const secondLeft =
                reseAt === null
                  ? null
                  : Math.max(0, Math.ceil((reseAt - now) / 1000));

              return (
                <li key={entry.provider}>
                  <h3>{entry.provider}</h3>
                  <p>
                    사용한 출력 토큰 <strong>{tokens(used)}</strong>
                  </p>
                  {entry.provider === "Gemini" &&
                    entry.inputTokens !== null && (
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
                    남은 출력 토큰{" "}
                    <strong>
                      {remaining === null ? "확인 불가" : tokens(remaining)}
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
        <p>
          포스트잇에서 AI 정리를 완료하면 입력·출력 토큰이 여기에 표시돼요.
        </p>
      )}
    </>
  );
}
