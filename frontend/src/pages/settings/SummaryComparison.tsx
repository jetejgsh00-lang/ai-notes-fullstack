import { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { Link } from "react-router-dom";
import { fetchAiKeyStatus, type AiKeyProvider } from "../../api/aiKeyApi";
import { fetchBenchmarkNotes, measureSummaryTokens, type BenchmarkNote } from "../../api/noteApi";
import { tokenDifference, type ApiReport } from "../../utils/summaryBenchmark";
import sample from "./summary-sample.json";
import "./SummaryComparison.css";

const format = new Intl.NumberFormat("ko-KR");
const number = (value: number | null) => value === null ? "—" : format.format(value);

// 같은 축 위에서 두 입력량을 비교한다. 실제 결과는 오히려 늘어날 수도 있다.
function TokenBars({ all, selected }: { all: number; selected: number }) {
  const { saved, percent, direction } = tokenDifference(all, selected);
  return (
    <div className="token-bars" aria-live="polite" aria-atomic="true">
      <p className="token-delta" data-increase={saved < 0}>
        입력 토큰 <strong>{number(Math.abs(saved))}개 {direction}</strong>
        {saved !== 0 && <span>{saved > 0 ? "↓" : "↑"} {percent}</span>}
      </p>
      {[all, selected].map((value, i) => (
        <div className="token-bar" key={i}>
          <span>{i === 0 ? "전체 규칙" : "요약 규칙"}</span>
          <div aria-hidden="true">
            <div style={{ width: (100 * value / Math.max(all, selected)) + "%" }} />
          </div>
          <strong>{number(value)}</strong>
        </div>
      ))}
    </div>
  );
}

function LocalComparison({ copies, setCopies, busy }: {
  copies: number; setCopies: (n: number) => void; busy: boolean;
}) {
  const report = sample;
  const rules = report.rows.find(row => row.copies === 0)!;
  const selected = report.rows.find(row => row.copies === copies)!;
  const ruleChange = tokenDifference(rules.all, rules.selected);
  const sameSavings = ruleChange.saved > 0 &&
    report.rows.every(row => row.all - row.selected === ruleChange.saved);

  return (
    <section className="comparison-panel" aria-labelledby="input-comparison">
      <header>
        <h2 id="input-comparison">노트 길이별 입력 토큰</h2>
        <span className="comparison-source">로컬 계산 · 기본 예시</span>
      </header>
      <p>같은 노트를 요약할 때 spec.md의 규칙 {report.sections}개를 모두 보내는 경우와 요약 규칙만 보내는 경우를 비교했어요.</p>
      <div className="sample-sizes" role="group" aria-label="예시 노트 길이 선택">
        {[1, 10, 50].map((n, i) => {
          const row = report.rows.find(item => item.copies === n)!;
          const delta = tokenDifference(row.all, row.selected);
          return (
            <button key={n} type="button" disabled={busy} aria-pressed={n === copies} onClick={() => setCopies(n)}>
              <span>{["짧은 노트", "중간 노트", "긴 노트"][i]}</span>
              <strong>{delta.percent} <small>{delta.direction}</small></strong>
              <small>예시 {n}문단</small>
            </button>
          );
        })}
      </div>
      <TokenBars all={selected.all} selected={selected.selected} />
      {sameSavings && (
        <p>세 예시 모두 {number(ruleChange.saved)}토큰씩 줄었어요. 노트가 길수록 전체 입력에서 규칙이 차지하는 비율은 작아져요.</p>
      )}
      <details>
        <summary>계산 기준과 예시 보기</summary>
        <p>제목과 요청은 고정하고 아래 문단을 {copies}번 사용했어요. 입력량은 {report.encoding} 기준이며 회원의 실제 사용량과 별개예요.</p>
        <p>섹션 제목과 주석은 양쪽 모두 제외했어요. 규칙 본문만 비교한 결과는 {number(rules.all)} → {number(rules.selected)}토큰이에요. ({ruleChange.percent} {ruleChange.direction})</p>
        {report.request && <p><b>요청</b> {report.request}</p>}
        <blockquote>{report.title && <strong>{report.title}</strong>}{report.note}</blockquote>
      </details>
    </section>
  );
}

function ApiComparison({ report }: { report: ApiReport }) {
  const all = report.rows.find(row => row.variant === "all")!;
  const selected = report.rows.find(row => row.variant === "summary")!;
  return (
    <>
      <p><strong>{report.provider === "groq" ? "Groq" : "Gemini"} · {report.model} · {report.noteId ? (report.noteTitle || "제목 없음") : "예시 " + report.copies + "문단"}</strong>
        {" · "}<time dateTime={report.date}>{new Date(report.date).toLocaleString("ko-KR")}</time>
      </p>
      <TokenBars all={all.input} selected={selected.input} />
      <table aria-label="API 응답별 측정값">
        <thead>
          <tr><th scope="col">측정 항목</th><th scope="col">전체 규칙</th><th scope="col">요약 규칙</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">입력 토큰</th><td>{number(all.input)}</td><td>{number(selected.input)}</td></tr>
          <tr><th scope="row">출력 토큰</th><td>{number(all.output)}</td><td>{number(selected.output)}</td></tr>
          <tr><th scope="row">총 토큰</th><td>{number(all.total)}</td><td>{number(selected.total)}</td></tr>
          <tr><th scope="row">응답 시간</th><td>{number(all.ms)} ms</td><td>{number(selected.ms)} ms</td></tr>
        </tbody>
      </table>
      <p>각 조건을 1회씩 측정했어요. 총 토큰은 제공사 집계 기준이고, 제공하지 않은 값은 — 로 표시해요.</p>
      {[all, selected].some(row => ["MAX_TOKENS", "length"].includes(row.finish ?? "")) &&
        <p role="alert">출력 한도에 도달한 답변이 있어요. 답변이 중간에 끝났는지 확인해 주세요.</p>}
      <details>
        <summary>두 답변 비교하기</summary>
        {[all, selected].map(row => (
          <blockquote key={row.variant}>
            <strong>{row.variant === "all" ? "전체 규칙" : "요약 규칙"}{row.finish && " · " + row.finish}</strong>
            {row.answer}
          </blockquote>
        ))}
      </details>
    </>
  );
}

const providers = ["gemini", "groq"] as const;
const labels = { gemini: "Gemini", groq: "Groq" };
type KeyState = "checking" | "connected" | "missing" | "failed";

function measurementError(error: unknown) {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  switch (status) {
    case 401: case 403: return "로그인 상태를 확인하고 다시 시도해 주세요.";
    case 404: return "노트를 찾을 수 없어요. 목록을 새로고침해 주세요.";
    case 413: return "입력 한도를 넘었어요. 더 짧은 노트를 선택해 주세요.";
    case 422: return "측정할 본문이 없어요. 글이나 표가 있는 노트를 선택해 주세요.";
    case 409: return "환경설정에서 선택한 서비스의 API 키와 모델 사용 권한을 확인해 주세요.";
    case 423: return "다른 실측이 진행 중이에요. 완료 후 다시 시도해 주세요.";
    case 429: return "AI 사용 한도에 도달했어요. 잠시 후 다시 시도해 주세요.";
    case 503: return "AI 서비스가 일시적으로 응답하지 않아요.";
    default: return "두 요청의 결과를 모두 받지 못했어요. 이미 보낸 요청에는 토큰이 소모될 수 있어요.";
  }
}

export default function SummaryComparison({ active }: { active: boolean }) {
  const [personal, setPersonal] = useState(true);
  const [notes, setNotes] = useState<BenchmarkNote[] | null>(null);
  const [noteId, setNoteId] = useState<number>();
  const [listError, setListError] = useState(false);
  const [copies, setCopies] = useState(1);
  const [choice, setChoice] = useState<AiKeyProvider | null>(null);
  const [keys, setKeys] = useState<Record<AiKeyProvider, KeyState>>({ gemini: "checking", groq: "checking" });
  const [reload, setReload] = useState(0);
  const [reports, setReports] = useState<Record<string, ApiReport>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  // 실측 전에는 제목과 번호만 조회한다. 본문은 브라우저에서 전달하지 않는다.
  useEffect(() => {
    if (!active || !personal) return;
    const controller = new AbortController();
    const { signal } = controller;
    fetchBenchmarkNotes(signal).then(items => {
      if (signal.aborted) return;
      setNotes(items);
      setNoteId(id => items.some(item => item.id === id) ? id : undefined);
      setListError(false);
    }).catch(() => {
      if (!signal.aborted) { setListError(true); setNotes(null); setNoteId(undefined); }
    });
    return () => controller.abort();
  }, [active, personal, reload]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const { signal } = controller;
    for (const name of providers) {
      fetchAiKeyStatus(name, signal)
        .then(({ registered }) => {
          if (!signal.aborted) setKeys(prev => ({ ...prev, [name]: registered ? "connected" : "missing" }));
        })
        .catch(() => {
          if (!signal.aborted) setKeys(prev => ({ ...prev, [name]: "failed" }));
        });
    }
    return () => controller.abort();
  }, [active, reload]);

  const provider = choice ?? (keys.gemini !== "connected" && keys.groq === "connected" ? "groq" : "gemini");
  const key = provider + (personal ? "-note-" + noteId : "-sample-" + copies);
  const ready = !personal || !!notes?.some(note => note.id === noteId);
  const report = reports[key];
  const state = keys[provider];

  async function measure() {
    if (!ready || running.current || state !== "connected") return;
    running.current = true;
    setChoice(provider);
    setBusy(true);
    setError("");
    try {
      const result = await measureSummaryTokens(provider, personal ? 1 : copies, personal ? noteId : undefined);
      // 길이와 서비스가 바뀌면 해당 조건에서 측정한 결과만 표시한다.
      setReports(prev => ({ ...prev, [key]: result }));
    } catch (cause) {
      setError(measurementError(cause));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="summary-comparison">
      <section className="comparison-panel">
        <h2>요약할 자료</h2>
        <div className="benchmark-source" role="group" aria-label="측정 대상">
          <button type="button" disabled={busy} aria-pressed={personal}
            onClick={() => { setPersonal(true); setError(""); }}>내 노트</button>
          <button type="button" disabled={busy} aria-pressed={!personal}
            onClick={() => { setPersonal(false); setError(""); }}>기본 예시</button>
        </div>
        {personal && <>
          <div className="benchmark-source">
            <select aria-label="측정할 노트" disabled={busy || !notes?.length}
              value={noteId ?? ""} onChange={e => {
                setNoteId(Number(e.target.value) || undefined);
                setError("");
              }}>
              <option value="">{listError ? "목록 조회 실패" : !notes ? "불러오는 중…" :
                notes.length ? "노트 선택 (최근 수정순)" : "저장된 노트가 없어요"}</option>
              {notes?.map(note => (
                <option key={note.id} value={note.id}>{note.title || "제목 없음"} · #{note.id}</option>
              ))}
            </select>
            <button type="button" disabled={busy} onClick={() => {
              setListError(false); setNotes(null); setReload(n => n + 1); setError("");
            }}>새로고침</button>
          </div>
          <p>저장된 노트 한 건을 “핵심 내용을 세 줄로 요약해 줘.”라는 같은 요청으로 비교해요.
            전체 규칙과 요약 규칙만 사용했을 때의 입력 토큰 차이를 보여 줘요.</p>
        </>}
      </section>
      {!personal && <LocalComparison copies={copies} busy={busy} setCopies={n => { setCopies(n); setError(""); }} />}
      <section className="comparison-panel" aria-labelledby="api-comparison">
        <header>
          <h2 id="api-comparison">API 실측</h2>
          <Link to={`/mypage/settings#${provider}-api-key`}>API 키 설정</Link>
        </header>
        <div className="benchmark-actions">
          <div role="group" aria-label="실측에 사용할 AI">
            {providers.map(name => (
              <button key={name} type="button" disabled={busy} aria-pressed={provider === name}
                onClick={() => { setChoice(name); setError(""); }}>
                {labels[name]}
                <small>{{ checking: "확인 중", connected: "등록됨", missing: "미등록", failed: "조회 실패" }[keys[name]]}</small>
              </button>
            ))}
          </div>
          <button type="button" disabled={busy || !ready || state !== "connected"} onClick={measure}
            aria-describedby="benchmark-cost">
            {busy ? "실측 중…" : report ? "다시 실측" : "실측 시작"}
          </button>
        </div>
        <p id="benchmark-cost">실측을 누르면 {personal ? "선택한 노트의 제목과 본문(글·코드·표, 이미지 제외)" : "예시 " + copies + "문단"}을
          {" "}{labels[provider]}에 최대 2회 보내요. 토큰이 소모되며 요금이 발생할 수 있어요.</p>
        {state === "missing" && <p role="status">환경설정에서 {labels[provider]} API 키를 먼저 등록해 주세요.</p>}
        {state === "failed" && <p role="alert">키 등록 여부를 확인하지 못했어요.{" "}
          <button type="button" onClick={() => setReload(n => n + 1)}>다시 확인</button>
        </p>}
        {busy && <p role="status">전체 규칙과 요약 규칙을 차례로 측정하고 있어요.</p>}
        {error && <p role="alert">{error}</p>}
        {report && (
          <div className="benchmark-result">
            <h3>최근 실측 결과</h3>
            <ApiComparison report={report} />
          </div>
        )}
      </section>
    </div>
  );
}
