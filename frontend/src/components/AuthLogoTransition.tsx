import { useEffect, useRef, useState } from "react";
import wordmark from "../assets/ai-note-wordmark-rounded.svg";
import "./AuthLogoTransition.css";

const strokes = [
  "M46 265 151 63Q165 38 177 48Q188 50 202 79L297 248C307 268 318 276 332 276C345 276 354 264 364 245L441 95C466 48 495 24 535 53Q548 58 562 74L735 260Q745 273 751 260V52",
  "M71 218H279",
  "M535 53V261",
];

const DRAW_DURATION = 1700;
const FADE_DURATION = 250;

export default function AuthLogoTransition({
  label,
  pending,
  onComplete,
}: {
  label: string;
  pending: boolean;
  onComplete?: () => void;
}) {
  const [cycle, setCycle] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const started = useRef<number | null>(null);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    started.current ??= performance.now();
    if (pending) {
      if (reducedMotion) return;
      const repeat = window.setInterval(() => {
        started.current = performance.now();
        setCycle((value) => value + 1);
      }, DRAW_DURATION + 150);
      return () => window.clearInterval(repeat);
    }

    if (!onComplete) return;
    if (reducedMotion) {
      const finish = window.setTimeout(onComplete, 100);
      return () => window.clearTimeout(finish);
    }

    // 성공 응답이 오면 진행 중인 획을 마저 그린 뒤 화면을 전환한다.
    const remaining = Math.max(0, DRAW_DURATION - (performance.now() - started.current));
    const fade = window.setTimeout(() => setLeaving(true), remaining);
    const finish = window.setTimeout(onComplete, remaining + FADE_DURATION);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(finish);
    };
  }, [pending, onComplete]);

  return (
    <div className="auth-logo-transition" data-leaving={leaving} role="status" aria-label={label}>
      <div className="auth-logo-transition-mark" aria-hidden="true">
        <img src={wordmark} alt="" />
        <svg key={cycle} viewBox="0 0 800 310" fill="none" strokeLinecap="round" strokeLinejoin="round">
          {["white", "black"].map((color) => (
            <g key={color} className={`auth-logo-trace auth-logo-trace-${color}`} stroke={color} strokeWidth={color === "white" ? 29 : 34}>
              {strokes.map((path, index) => (
                <path key={path} className={`auth-logo-stroke-${index}`} d={path} pathLength="1" />
              ))}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
