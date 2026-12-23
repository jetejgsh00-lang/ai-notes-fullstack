import "./AnimatedNoteLogo.css";

// A/N 로고의 애니메이션을 여러 화면에서 같은 모양으로 표시한다.
export default function AnimatedNoteLogo({
  variant = "slash",
  relaxed = false,
}: {
  variant?: "slash" | "pencil";
  relaxed?: boolean;
}) {
  return (
    <span className="workspace-brand" data-variant={variant} data-relaxed={relaxed || undefined} role="img" aria-label="AI Notes">
      <svg className="workspace-brand-motion" viewBox="0 0 800 310" aria-hidden="true">
        <path
          transform={variant === "pencil" ? "translate(-44 0)" : undefined}
          fillRule="evenodd"
          d="M5 245 106 49Q130 2 176 2t70 47l105 196q18 38-21 56-37 18-59-28l-12-22q-4-8-13-8H111q-9 0-13 8l-14 26a44 44 0 0 1-58 23Q-10 283 5 245ZM130 174l35-68q10-18 20 0l35 68q10 20-11 20h-68q-21 0-11-20Z"
        />
        <path transform={variant === "pencil" ? "translate(16 0)" : undefined} d="M488 261V51q0-49 43-49 39 0 63 39l108 122V51a49 49 0 0 1 98 0v210q0 49-48 49-32 0-56-27L582 162v99a47 47 0 0 1-94 0Z" />
        {variant === "pencil" ? (
          <g className="workspace-brand-moving-mark">
            <path transform="translate(340 263) rotate(28) translate(0 -103) scale(1.25) translate(0 103)" fillRule="evenodd"
              d="M-29-211q0-21 21-21H8q21 0 21 21V-33L0 26-29-33ZM-20-198h40v10h-40ZM-16-41h32v9h-32Z" />
          </g>
        ) : (
          <path
            d="M344 263 460 47" fill="none" stroke="currentColor" strokeWidth="76" strokeLinecap="round" />
        )}
      </svg>
    </span>
  );
}
