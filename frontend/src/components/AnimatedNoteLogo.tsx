import "./AnimatedNoteLogo.css";

export default function AnimatedNoteLogo() {
  return (
    <div className="workspace-brand" role="img" aria-label="AI Notes">
      <span className="workspace-brand-mark" aria-hidden="true" />
      <svg className="workspace-brand-motion" viewBox="0 0 800 310" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M5 245 106 49Q130 2 176 2t70 47l105 196q18 38-21 56-37 18-59-28l-12-22q-4-8-13-8H111q-9 0-13 8l-14 26a44 44 0 0 1-58 23Q-10 283 5 245ZM130 174l35-68q10-18 20 0l35 68q10 20-11 20h-68q-21 0-11-20Z"
        />
        <path d="M488 261V51q0-49 43-49 39 0 63 39l108 122V51a49 49 0 0 1 98 0v210q0 49-48 49-32 0-56-27L582 162v99a47 47 0 0 1-94 0Z" />
        <path
          className="workspace-brand-slash"
          d="M344 263 460 47"
          fill="none"
          stroke="currentColor"
          strokeWidth="76"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
