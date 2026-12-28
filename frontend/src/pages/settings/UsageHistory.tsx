import { useState } from "react";
import LoadingState from "../../components/LoadingState";
import { ActionIcon } from "../../components/IconButton";
import type { UsageCounts, UsagePeriod, UsageReport } from "../../api/noteApi";
import { chartPoints, formatUsage, providers, sumUsage } from "../../utils/usageStats";

const periods = {
  day: ["일별", "오늘까지 7일"],
  week: ["주별", "이번 주까지 8주 · 월요일 시작"],
  month: ["월별", "이번 달까지 6개월"],
} as const;
const metrics = {
  requests: "요청 수", inputTokens: "입력 토큰", outputTokens: "출력 토큰", totalTokens: "총 토큰",
} as const;
const featureNames: Record<string, string> = {
  SUMMARY: "요약", QUIZ: "퀴즈", EDIT: "편집", CHAT: "질문과 답변", PAGE: "페이지 생성",
  WIDGET: "포스트잇 정리", CAPTURE: "캡처 분석", BENCHMARK: "요약 토큰 비교",
  IMAGE: "이미지 생성", OTHER: "기타·이전 기록",
};

function UsageChart({ series, metric }: { series: UsageReport["series"]; metric: keyof UsageCounts }) {
  const [label, setLabel] = useState("");
  const points = chartPoints(series, metric);
  const active = points.find(point => point.label === label) ?? points.at(-1);
  if (!active) return <p>아직 집계된 기록이 없어요.</p>;

  // 두 제공사의 막대를 같은 눈금으로 비교한다. 현재 날짜는 기본 선택값이다.
  const max = Math.max(1, ...series.map(row => row[metric] ?? 0));
  return (
    <>
      <div className="usage-legend" aria-live="polite">
        <strong>{active.label}</strong>
        {providers.map(provider => (
          <span key={provider} data-provider={provider}>
            {provider} <b>{formatUsage(active.values[provider])}</b>
          </span>
        ))}
      </div>
      <div className="usage-chart" role="group" aria-label={metrics[metric] + " 추이"}>
        {points.map(({ label, values }) => {
          const text = label + " · " + providers.map(p => p + " " + formatUsage(values[p])).join(" · ");
          // 일·주는 MM/dd, 월은 yy.MM 형식이다. 좁은 그래프에서만 두 줄로 읽는다.
          const monthly = label.includes(".");
          const [first, second] = label.split(/[./]/);
          return (
            <button type="button" key={label} aria-label={text} title={text}
              aria-pressed={active.label === label} onClick={() => setLabel(label)}>
              <span className="usage-bars" aria-hidden="true">
                {providers.map(provider => {
                  const value = values[provider];
                  return value === null
                    ? <span key={provider}>—</span>
                    : <span key={provider} data-bar={provider}
                        style={{ height: (100 * value / max) + "%", minHeight: value > 0 ? 2 : 0 }} />;
                })}
              </span>
              <span className="usage-date-wide">{label}</span>
              <span className="usage-date-small" aria-hidden="true">
                {first}{monthly ? "년" : "월"}<br />{second}{monthly ? "월" : "일"}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

function Cells({ counts }: { counts: UsageCounts }) {
  return (
    <>
      <td>{formatUsage(counts.requests)}</td>
      <td>{formatUsage(counts.inputTokens)}</td>
      <td>{formatUsage(counts.outputTokens)}</td>
      <td>{formatUsage(counts.totalTokens)}</td>
    </>
  );
}

function TableHead({ heading }: { heading: string }) {
  return (
    <thead>
      <tr><th scope="col">{heading}</th><th scope="col">요청</th>
        <th scope="col">입력</th><th scope="col">출력</th><th scope="col">총 토큰</th></tr>
    </thead>
  );
}

export default function UsageHistory({ report, period, loading, onChange }: {
  report?: UsageReport;
  period: UsagePeriod;
  loading: boolean;
  onChange: (period: UsagePeriod) => void;
}) {
  const [metric, setMetric] = useState<keyof UsageCounts>("requests");
  const total = report && sumUsage(report.series);
  return (
    <section className="usage-panel" aria-labelledby="usage-history-title">
      <header>
        <h2 id="usage-history-title">기간별 사용량</h2>
        <div className="usage-periods" role="group" aria-label="집계 기간">
          {(["day", "week", "month"] as const).map(key => (
            <button key={key} type="button" aria-pressed={key === period}
              onClick={() => onChange(key)}>{periods[key][0]}</button>
          ))}
        </div>
      </header>
      <div className="usage-chart-options">
        <div>
          <span>{periods[period][1]} · 한국 시간</span>
          {total && (
            <p className="usage-total">
              {metrics[metric]} 합계 <strong>{formatUsage(total[metric])}</strong>
            </p>
          )}
        </div>
        <select aria-label="차트 지표" value={metric}
          onChange={event => setMetric(event.target.value as keyof UsageCounts)}>
          {Object.entries(metrics).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      {loading && <LoadingState label="사용량을 불러오는 중…" lines={5} />}
      {report && total && (
        <>
          {total.requests > 0 ? (
            <UsageChart key={period} series={report.series} metric={metric} />
          ) : (
            <div className="empty-state usage-empty">
              <ActionIcon icon="sparkles" />
              <strong>이 기간에 기록된 AI 요청이 없어요.</strong>
              <p>다른 기간을 선택하거나 노트에서 AI를 사용하면 여기에 표시돼요.</p>
            </div>
          )}
          <p className="usage-scroll-hint">표를 좌우로 밀어 전체 수치를 볼 수 있어요.</p>
          <div className="usage-table" role="region" aria-label="제공사별 사용량" tabIndex={0}>
            <table>
              <TableHead heading="제공사" />
              <tbody>
                {providers.map(provider => (
                  <tr key={provider}>
                    <th scope="row"><span data-provider={provider}>{provider}</span></th>
                    <Cells counts={sumUsage(report.series.filter(row => row.provider === provider))} />
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th scope="row">합계</th><Cells counts={total} /></tr></tfoot>
            </table>
          </div>
          {report.features.length > 0 && (
            <details className="usage-features" open>
              <summary>기능별 사용량</summary>
              <div className="usage-table" role="region" aria-label="기능별 사용량" tabIndex={0}>
                <table>
                  <TableHead heading="기능" />
                  <tbody>
                    {report.features.toSorted((a, b) => b.requests - a.requests).map(row => (
                      <tr key={row.provider + row.feature}>
                        <th scope="row">{featureNames[row.feature] ?? row.feature}
                          <small data-provider={row.provider}>{row.provider}</small>
                        </th>
                        <Cells counts={row} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
          <p className="usage-hint">AI Notes에서 기록한 API 호출 기준이에요. 요약 토큰 비교 실측은 최대 2회로 집계돼요.
            {" "}일부 기록에 측정값이 없으면 해당 합계에 — 를 표시해요.</p>
        </>
      )}
    </section>
  );
}
