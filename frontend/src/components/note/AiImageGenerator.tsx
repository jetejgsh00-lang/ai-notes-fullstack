import { isAxiosError } from "axios";
import { useEffect, useRef, useState } from "react";
import { aiImageFile, generateNoteImage, type AiPageImage } from "../../api/noteApi";

function imageError(cause: unknown) {
  const status = isAxiosError(cause) ? cause.response?.status : undefined;
  switch (status) {
    case 400: return "이미지 설명과 비율을 확인해 주세요.";
    case 401: return "다시 로그인해 주세요.";
    case 402: return "Gemini 키의 이미지 모델 접근 권한과 결제 설정을 확인해 주세요.";
    case 404: return "현재 노트를 찾을 수 없어요.";
    case 409: return "환경설정에서 Gemini API 키를 등록해 주세요.";
    case 429: return "Gemini 이미지 생성 한도를 확인한 뒤 다시 시도해 주세요.";
    case 503: return "Gemini가 혼잡해요. 잠시 후 다시 시도해 주세요.";
    default: return "이미지를 받지 못했어요. 설명이나 Gemini 연결 상태를 확인해 주세요.";
  }
}

export default function AiImageGenerator({
  noteId, active, blocked, onAttach, onBusyChange,
}: {
  noteId: string;
  active: boolean;
  blocked: boolean;
  onAttach: (file: File) => Promise<string | undefined>;
  onBusyChange: (busy: boolean) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [style, setStyle] = useState("");
  const [ratio, setRatio] = useState("1:1");
  const [preview, setPreview] = useState<{ image: AiPageImage; description: string } | null>(null);
  const [inserted, setInserted] = useState(false);
  const [pending, setPending] = useState<"generate" | "insert" | null>(null);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  // 다른 탭을 보거나 패널을 접어도 같은 노트의 미리보기는 유지한다.
  if (!active) return null;
  const busy = pending !== null;

  // 생성한 이미지는 바로 저장하지 않고 먼저 미리보기로 보여 준다.
  async function generate() {
    const description = prompt.trim();
    if (!description || busy || request.current || blocked) return;
    const controller = new AbortController();
    request.current = controller;
    setPending("generate");
    onBusyChange(true);
    setError("");
    try {
      const image = await generateNoteImage(
        noteId, { prompt: description, style, ratio }, controller.signal,
      );
      if (controller.signal.aborted) return;
      // 손상된 응답이면 기존 미리보기를 유지한다.
      const check = new Image();
      check.src = `data:${image.mimeType};base64,${image.data}`;
      await check.decode();
      if (controller.signal.aborted) return;
      setPreview({ image, description });
      setInserted(false);
    } catch (cause) {
      if (!controller.signal.aborted) setError(imageError(cause));
    } finally {
      request.current = null;
      setPending(null);
      onBusyChange(false);
    }
  }

  // 사용자가 선택한 이미지 결과를 현재 노트에 삽입한다.
  async function insert() {
    if (!preview || busy || blocked || inserted) return;
    setPending("insert");
    onBusyChange(true);
    setError("");
    try {
      // 기존 사진 업로드와 실행 취소 기록을 그대로 사용한다.
      const id = await onAttach(aiImageFile(preview.image));
      if (!id) throw new Error("upload");
      setInserted(true);
    } catch {
      setError("본문에 넣지 못했어요. 다시 생성하지 않고 넣기를 재시도할 수 있어요.");
    } finally {
      setPending(null);
      onBusyChange(false);
    }
  }

  return (
    <section className="ai-note-prompt ai-image-generator" aria-label="Gemini 이미지 생성">
      <label>
        어떤 이미지를 만들까요?
        <textarea
          rows={4}
          maxLength={1000}
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          disabled={busy}
          placeholder="예) 책상 위에 펼쳐진 노트와 파란색 만년필"
        />
      </label>
      <div className="ai-image-options">
        <label>
          그림 스타일
          <select value={style} disabled={busy} onChange={(event) => setStyle(event.target.value)}>
            <option value="">자동</option>
            <option>일러스트</option>
            <option>수채화</option>
            <option>사진</option>
            <option>도식</option>
          </select>
        </label>
        <label>
          화면 비율
          <select value={ratio} disabled={busy} onChange={(event) => setRatio(event.target.value)}>
            <option value="1:1">정사각형 1:1</option>
            <option value="16:9">가로 16:9</option>
            <option value="9:16">세로 9:16</option>
          </select>
        </label>
      </div>
      <p className="ai-image-cost">
        <strong>Gemini 유료 생성</strong> · 기본 모델 1K 한 장 약 $0.0336 (입력 비용 별도)
        <br />노트 본문은 보내지 않아요. 다시 생성할 때마다 비용이 들어요.
      </p>
      <div className="ai-note-prompt-actions">
        <button type="button" className="ai-note-primary-action"
          disabled={busy || blocked || !prompt.trim()} onClick={() => void generate()}>
          {pending === "generate" ? "생성 중…" : preview ? "다시 생성" : "이미지 생성"}
        </button>
        {pending === "generate" && (
          <button type="button" onClick={() => request.current?.abort()}>응답 대기 취소</button>
        )}
      </div>
      {pending === "generate" && <small role="status">대기를 취소해도 이미 보낸 요청은 과금될 수 있어요.</small>}
      {error && <p role="alert">{error}</p>}
      {preview && (
        <>
          <figure className="ai-page-draft-image">
            <img src={`data:${preview.image.mimeType};base64,${preview.image.data}`} alt={preview.description} />
            <figcaption>{preview.description}</figcaption>
          </figure>
          <div className="ai-note-prompt-actions">
            <button type="button" className="ai-note-primary-action"
              disabled={busy || blocked || inserted} onClick={() => void insert()}>
              {inserted ? "본문에 추가됨" : pending === "insert" ? "넣는 중…" : "본문 끝에 넣기"}
            </button>
            <button type="button" disabled={busy} onClick={() => {
              setPreview(null);
              setError("");
            }}>미리보기 지우기</button>
          </div>
        </>
      )}
    </section>
  );
}
