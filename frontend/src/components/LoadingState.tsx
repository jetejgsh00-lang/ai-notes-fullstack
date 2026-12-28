// 읽기 도구에는 상태 문구만 전달하고, 줄 모양은 화면에서만 표시한다.
export default function LoadingState({ label, lines = 3 }: { label: string; lines?: number }) {
  return (
    <div role="status" className="app-skeleton">
      <span>{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        <span className="app-skeleton-line" key={i} aria-hidden="true" />
      ))}
    </div>
  );
}
