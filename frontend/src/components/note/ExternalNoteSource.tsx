import { useId, useState } from "react";

export type ExternalReference = { label: string; text: string };
const MAX_EXCERPT = 10_000;
const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

function publicUrl(value: string) {
  const url = new URL(value.trim());
  if (url.protocol !== "https:" || url.username || url.password ||
      (url.port && url.port !== "443") || /^[\d.]+$/.test(url.hostname) ||
      url.hostname.includes(":") || !url.hostname.includes(".") ||
      /\.(?:localhost|local|internal|test|invalid|onion)\.?$/i.test(url.hostname)) {
    throw new Error("공개 HTTPS 주소를 입력해 주세요.");
  }
  return url;
}

// 브라우저의 교차 출처 규칙을 따르고, 용량을 넘기면 읽기를 중단한다.
async function readRemote(url: URL, limit: number) {
  let response: Response;
  try {
    response = await fetch(url, {
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new Error("사이트에서 직접 읽기를 허용하지 않아요. 원본을 열어 파일을 내려받은 뒤 올려 주세요.");
  }
  if (!response.ok || !response.body) throw new Error("외부 자료를 불러오지 못했어요.");
  const reader = response.body.getReader();
  const chunks: BlobPart[] = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new Error("파일 용량이 제한을 넘었어요.");
      chunks.push(value.slice().buffer);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return new Blob(chunks, { type: response.headers.get("content-type") ?? "" });
}

// HTML은 화면에 넣지 않고 본문 텍스트만 추출한다.
function excerpt(value: string, html: boolean) {
  if (html) {
    const template = document.createElement("template");
    template.innerHTML = value;
    const root = template.content.querySelector("main, article, [role=main]") ?? template.content;
    root.querySelectorAll("script,style,noscript,template,nav,header,footer,aside,form").forEach((node) => node.remove());
    root.querySelectorAll("p,li,h1,h2,h3,h4,h5,h6,pre,tr,br").forEach((node) => node.after("\n"));
    value = root.textContent ?? "";
  }
  const cleaned = value.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!cleaned || cleaned.includes("\0")) throw new Error("읽을 수 있는 텍스트가 없어요.");
  return { text: cleaned.slice(0, MAX_EXCERPT), truncated: cleaned.length > MAX_EXCERPT };
}

export default function ExternalNoteSource({ reference, onReferenceChange, onAttach, disabled }: {
  reference: ExternalReference | null;
  onReferenceChange: (value: ExternalReference | null) => void;
  onAttach: (file: File) => Promise<void>;
  disabled: boolean;
}) {
  const id = useId();
  const [address, setAddress] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [truncated, setTruncated] = useState(false);
  let url: URL | undefined;
  try { if (address.trim()) url = publicUrl(address); } catch { /* 클릭 시 주소 오류를 표시한다. */ }

  async function perform(action: () => Promise<void>) {
    if (busy || disabled) return;
    setBusy(true);
    setStatus("");
    try {
      await action();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "파일을 처리하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  // 외부 자료에서 가져온 발췌문을 AI 요청에 사용할 수 있도록 준비한다.
  async function loadExcerpt(input: Blob, label: string, html: boolean) {
    if (input.size > MAX_TEXT_BYTES) throw new Error("분석할 텍스트 파일은 2MB 이하로 올려 주세요.");
    const result = excerpt(await input.text(), html);
    setTruncated(result.truncated);
    onReferenceChange({ label, text: result.text });
  }

  return (
    <details className="ai-external-source" open={reference ? true : undefined}>
      <summary>참고 자료 · {reference ? "외부 자료" : "현재 노트"}</summary>
      <p className="ai-note-setting-help">웹페이지나 텍스트 파일을 읽어 AI 참고 자료로 쓸 수 있어요. 파일은 현재 노트에 첨부할 수도 있어요.</p>
      <label htmlFor={id + "-url"}>웹페이지 또는 파일 주소</label>
      <input id={id + "-url"} type="url" value={address} onChange={(event) => setAddress(event.currentTarget.value)}
        placeholder="https://…" disabled={disabled || busy} />
      <div className="ai-note-prompt-actions">
        <button type="button" disabled={disabled || busy || !address.trim()} onClick={() => void perform(async () => {
          const source = publicUrl(address);
          const data = await readRemote(source, MAX_TEXT_BYTES);
          if (!/^(?:text\/|application\/(?:json|xhtml\+xml))/i.test(data.type)) {
            throw new Error("HTML·텍스트 문서만 읽을 수 있어요. 다른 파일은 내려받거나 노트에 첨부할 수 있어요.");
          }
          await loadExcerpt(data, source.href, /(?:html|xhtml)/i.test(data.type));
        })}>본문 가져오기</button>
        <button type="button" disabled={disabled || busy || !address.trim()} onClick={() => void perform(async () => {
          const source = publicUrl(address);
          const data = await readRemote(source, MAX_FILE_BYTES);
          const href = URL.createObjectURL(data);
          const link = document.createElement("a");
          link.href = href;
          link.download = source.pathname.split("/").filter(Boolean).at(-1) ?? "download";
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(href), 1000);
        })}>파일 다운로드</button>
        {url && <a href={url.href} target="_blank" rel="noopener noreferrer">원본 열기</a>}
      </div>
      <label htmlFor={id + "-file"}>내 파일 선택</label>
      <input id={id + "-file"} type="file" disabled={disabled || busy} onChange={(event) => {
        setFile(event.currentTarget.files?.[0] ?? null);
        setStatus("");
      }} />
      {file && (
        <div className="ai-note-prompt-actions">
          {/\.(?:txt|md|csv|json|html?|log)$/i.test(file.name) && (
            <button type="button" disabled={disabled || busy}
              onClick={() => void perform(() => loadExcerpt(file, file.name, /\.html?$/i.test(file.name)))}>텍스트 읽기</button>
          )}
          <button type="button" disabled={disabled || busy} onClick={() => void perform(async () => {
            if (!file.size || file.size > MAX_FILE_BYTES) throw new Error("10MB 이하의 파일을 선택해 주세요.");
            await onAttach(file);
            setStatus("현재 노트에 파일 블록을 추가했어요.");
          })}>현재 노트에 첨부</button>
        </div>
      )}
      {reference && (
        <>
          <label htmlFor={id + "-excerpt"}>AI에 보낼 발췌문 · {reference.text.length.toLocaleString()}자</label>
          {truncated && <p>앞부분 10,000자만 불러왔어요. 필요한 문단만 남겨 보낼 수 있어요.</p>}
          <textarea id={id + "-excerpt"} rows={5} maxLength={MAX_EXCERPT} value={reference.text} disabled={disabled}
            onChange={(event) => onReferenceChange({ ...reference, text: event.currentTarget.value })} />
          <button type="button" disabled={disabled} onClick={() => onReferenceChange(null)}>외부 자료 해제</button>
        </>
      )}
      {(busy || status) && <p role="status">{busy ? "자료 처리 중…" : status}</p>}
    </details>
  );
}
