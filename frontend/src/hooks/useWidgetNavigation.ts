import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";

const navigationUrl = "http://127.0.0.1:43927/memo/navigation";
const draftIdPattern = /^[0-9a-f-]{36}$/i;

// 위젯의 페이지 열기 요청을 확인하고 처리할 브라우저 탭에서 수신을 알린다.
export default function useWidgetNavigation(memberId: number | null | undefined) {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  useEffect(() => { navigateRef.current = navigate; }, [navigate]);

  useEffect(() => {
    if (memberId == null) return;

    let activeAt = document.hasFocus() ? Date.now() : 0;
    let listening = true;
    let poll: AbortController | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;

    // 마지막으로 사용한 탭을 고를 수 있도록 포커스가 돌아오면 대기를 갱신한다.
    async function listen() {
      poll?.abort();
      clearTimeout(retry);
      const controller = new AbortController();
      poll = controller;
      let delay = 0;
      try {
        const params = new URLSearchParams({ memberId: String(memberId), activeAt: String(activeAt) });
        const response = await fetch(navigationUrl + "?" + params, { signal: controller.signal });
        if (!response.ok) { delay = 3000; return; }
        if (response.status === 204) return;
        const { draftId, token } = await response.json();
        if (typeof draftId !== "string" || !draftIdPattern.test(draftId) || typeof token !== "string") {
          delay = 3000;
          return;
        }
        const ack = await fetch(navigationUrl + "/ack", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-AI-Notes": "sticky-note" },
          body: JSON.stringify({ draftId, token }),
          signal: controller.signal,
        });
        if (ack.ok && !controller.signal.aborted) void navigateRef.current("/mypage/widget-import#" + draftId);
      } catch {
        delay = 3000; // 위젯을 나중에 켜도 다시 연결한다.
      } finally {
        if (listening && !controller.signal.aborted) retry = setTimeout(() => void listen(), delay);
      }
    }

    function rememberFocus() {
      activeAt = Date.now();
      void listen();
    }

    window.addEventListener("focus", rememberFocus);
    void listen();
    return () => {
      listening = false;
      clearTimeout(retry);
      poll?.abort();
      window.removeEventListener("focus", rememberFocus);
    };
  }, [memberId]);
}
