import { Link, useOutletContext } from "react-router-dom";
import { ActionIcon } from "../../components/IconButton";
import { readAiUsage } from "../../utils/aiUsage";

const number = new Intl.NumberFormat("ko-KR");

function tokens(value: number | null) {
  return value === null ? "—" : number.format(value);
}

export default function AiUsage() {
  const { memberId } = useOutletContext<{ memberId?: number | null }>();
  const usage = memberId == null ? null : readAiUsage(memberId);

  return (
    <main className="ai-usage-page">
      <h1><ActionIcon icon="sparkles" /> AI 사용량</h1>
      {memberId === null ? (
        <p><Link to="/login">로그인</Link>하면 사용량을 볼 수 있어요.</p>
      ) : memberId === undefined ? (
        <p role="status">계정 확인 중…</p>
      ) : (
        <>
          <h2>최근 포스트잇 AI 정리</h2>
          {usage ? (
            <>
              <time dateTime={usage.at}>{new Date(usage.at).toLocaleString("ko-KR")}</time>
              <ul>
                {usage.items.map((entry) => {
                  const used = entry.outputTokens;
                  const limit = entry.outputLimit;
                  const remaining = limit !== null && used !== null
                    ? Math.max(0, limit - used)
                    : null;

                  return (
                    <li key={entry.provider}>
                      <h3>{entry.provider}</h3>
                      <p>사용한 출력 토큰 <strong>{tokens(used)}</strong></p>
                      {entry.provider === "Gemini" && entry.inputTokens !== null && (
                        <p>
                          요청에 보낸 토큰 <strong>{tokens(entry.inputTokens)}</strong>
                          {entry.imageInputTokens != null && (
                            <> · 이미지 <strong>{tokens(entry.imageInputTokens)}</strong></>
                          )}
                        </p>
                      )}
                      <p>남은 출력 토큰 <strong>{remaining === null ? "확인 불가" : tokens(remaining)}</strong></p>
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
                    </li>
                  );
                })}
              </ul>
              <p>최근 성공 요청에서 답변을 생성하는 데 쓴 토큰이에요. 남은 토큰은 해당 요청의 한도에서 사용량을 뺀 값이에요.</p>
            </>
          ) : (
            <p>포스트잇에서 AI 정리를 완료하면 입력·출력 토큰이 여기에 표시돼요.</p>
          )}
        </>
      )}
    </main>
  );
}
