import { useEffect, useRef, useState } from "react";
import { fetchAiPromptHistory, type AiPromptHistoryItem } from "../../api/noteApi";
import { ActionIcon } from "../IconButton";

// 자료별로 저장한 질문과 답변을 펼쳐 읽는다.
export default function AiSavedPromptHistory({ noteId }: { noteId: string }) {
  const [items, setItems] = useState<AiPromptHistoryItem[]>([]);
  const [nextBeforeId, setNextBeforeId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  // 이전 질문과 답변을 기록에서 읽어 같은 요청을 다시 보내지 않도록 한다.
  async function loadHistory(beforeId: number | null = null) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError("");
    try {
      const page = await fetchAiPromptHistory(noteId, beforeId, controller.signal);
      if (controller.signal.aborted) return;
      setItems((previous) => beforeId === null ? page.items : [...previous, ...page.items]);
      setNextBeforeId(page.nextBeforeId);
    } catch {
      if (!controller.signal.aborted) setError("프롬프트 기록을 불러오지 못했어요.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return (
    <details
      className="ai-saved-history"
      onToggle={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.currentTarget.open) void loadHistory();
        else request.current?.abort();
      }}
    >
      <summary><ActionIcon icon="notes" />프롬프트 기록</summary>
      <div className="ai-saved-history-content">
        {loading && <p role="status">기록을 불러오는 중…</p>}
        {error && (
          <div>
            <p role="alert">{error}</p>
            <button type="button" onClick={() => void loadHistory()}>다시 불러오기</button>
          </div>
        )}
        {!loading && !error && !items.length && <p>이 자료에 저장된 질문과 답변이 없어요.</p>}
        {items.length > 0 && (
          <ul>
            {items.map((item) => (
              <li key={item.id}>
                <details>
                  <summary>
                    <span>{item.prompt}</span>
                    <time dateTime={item.createdAt}>{item.createdAt.replace("T", " ").slice(0, 16)}</time>
                  </summary>
                  <dl className="ai-saved-history-exchange">
                    <dt>질문</dt>
                    <dd className="note-reading-surface">{item.prompt}</dd>
                    <dt>답변</dt>
                    <dd className="note-reading-surface">{item.answer}</dd>
                  </dl>
                </details>
              </li>
            ))}
          </ul>
        )}
        {nextBeforeId !== null && !error && (
          <button type="button" disabled={loading} onClick={() => void loadHistory(nextBeforeId)}>
            이전 기록 더 보기
          </button>
        )}
      </div>
    </details>
  );
}
