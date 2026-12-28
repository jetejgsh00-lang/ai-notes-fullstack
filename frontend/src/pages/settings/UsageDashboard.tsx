import { useEffect, useState } from "react";
import { fetchAiUsage, type ModelUsage, type UsagePeriod, type UsageReport } from "../../api/noteApi";
import { formatUsage, limitKey, limitStatus } from "../../utils/usageStats";
import UsageHistory from "./UsageHistory";
import "./UsageDashboard.css";

const koreanTime = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit",
});

function ModelLimits({ memberId, usage }: { memberId: number; usage: ModelUsage }) {
  const key = limitKey(memberId, usage);
  const [limits, setLimits] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
      return { tokens: String(saved.tokens ?? ""), requests: String(saved.requests ?? "") };
    } catch {
      return { tokens: "", requests: "" };
    }
  });
  const [message, setMessage] = useState("");
  const meters = [
    { label: "최근 60초 입력 토큰", used: usage.inputTokens, limit: Number(limits.tokens) },
    { label: "오늘 사용한 요청", used: usage.requests, limit: Number(limits.requests) },
  ];

  return (
    <section className="usage-model" aria-label={usage.provider + " " + usage.model}>
      <h3><span data-provider={usage.provider}>{usage.provider}</span> {usage.model}</h3>
      {meters.map(({ label, used, limit }) => {
        const status = limitStatus(used, limit);
        return (
          <div key={label} className="usage-meter" data-status={status?.label}>
            <p>{label} <strong>{formatUsage(used)}{status && " / " + formatUsage(limit)}</strong></p>
            {status && used !== null && (
              <>
                <progress aria-label={label} max={limit} value={Math.min(used, limit)} />
                <p aria-live="polite"><b>{status.label} · {status.percent}%</b> 추정 잔량 {formatUsage(status.remaining)}</p>
              </>
            )}
          </div>
        );
      })}
      <p className="usage-hint">일일 갱신 <time dateTime={new Date(usage.resetAt).toISOString()}>
        {koreanTime.format(usage.resetAt)}</time> (한국 시간)</p>
      <details>
        <summary>한도 설정</summary>
        <form onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          const next = { tokens: String(form.get("tokens") ?? ""), requests: String(form.get("requests") ?? "") };
          setLimits(next);
          try {
            localStorage.setItem(key, JSON.stringify(next));
            setMessage("이 브라우저에 한도를 저장했어요.");
          } catch {
            setMessage("현재 화면에만 적용했어요. 브라우저에 저장하지 못했어요.");
          }
        }} onChange={() => setMessage("")}>
          <label>분당 입력 토큰 한도
            <input name="tokens" type="number" min={1} max={Number.MAX_SAFE_INTEGER} step={1}
              placeholder="미설정" defaultValue={limits.tokens} />
          </label>
          <label>일일 요청 한도
            <input name="requests" type="number" min={1} max={Number.MAX_SAFE_INTEGER} step={1}
              placeholder="미설정" defaultValue={limits.requests} />
          </label>
          <p className="usage-hint">한도를 지우려면 입력란을 비우고 저장하세요.</p>
          {usage.provider === "Gemini" && (
            <a href="https://aistudio.google.com/rate-limit" target="_blank" rel="noreferrer">
              Google AI Studio에서 한도 확인
            </a>
          )}
          <button type="submit">한도 저장</button>
          {message && <p role="status">{message}</p>}
        </form>
      </details>
    </section>
  );
}

export default function UsageDashboard({ memberId }: { memberId: number }) {
  const [period, setPeriod] = useState<UsagePeriod>("day");
  const [report, setReport] = useState<UsageReport>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active: AbortController | undefined;
    let timer: number | undefined;
    // 다른 계정·기간으로 이동하면 이전 응답을 폐기하고, 숨긴 탭은 폴링하지 않는다.
    function stop() {
      window.clearTimeout(timer);
      active?.abort();
    }

    async function refresh() {
      stop();
      if (document.hidden) return;
      const controller = new AbortController();
      active = controller;
      try {
        const data = await fetchAiUsage(period, controller.signal);
        if (controller.signal.aborted) return;
        setReport(data);
        setFailed(false);
        timer = window.setTimeout(refresh, 10_000);
      } catch {
        if (controller.signal.aborted) return;
        setFailed(true);
        timer = window.setTimeout(refresh, 30_000);
      }
    }

    void refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [period, retry]);

  const current = report?.period === period ? report : undefined;
  return (
    <div className="usage-dashboard">
      {failed && (
        <div className="usage-retry" role="alert">사용량을 갱신하지 못했어요. {current && "이전 조회 결과를 표시하고 있어요."}{" "}
          <button type="button" onClick={() => { setFailed(false); setRetry(retry + 1); }}>다시 시도</button>
        </div>
      )}
      {report && report.pending > 0 && (
        <p className="usage-pending" role="status">기록 {formatUsage(report.pending)}건을 다시 저장하고 있어요. 집계 반영이 늦어질 수 있어요.</p>
      )}
      <UsageHistory report={current} period={period} loading={!current && !failed} onChange={next => {
        if (next !== period) { setFailed(false); setPeriod(next); }
      }} />
      {report && (
        <section className="usage-limits" aria-labelledby="usage-limits-title">
          <header>
            <h2 id="usage-limits-title">모델별 한도</h2>
            <time dateTime={new Date(report.asOf).toISOString()}>{koreanTime.format(report.asOf)} 조회</time>
          </header>
          <p className="usage-hint">Gemini는 미국 태평양 시간, Groq는 한국 시간 자정부터 요청을 세요.
            {" "}이 브라우저에서 설정한 한도의 80%부터 주의, 95%부터 한도 임박으로 표시해요. 실제 잔량과 다를 수 있어요.</p>
          <div className="usage-models">
            {report.models.map(usage => (
              <ModelLimits key={limitKey(memberId, usage)} memberId={memberId} usage={usage} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
