// AI 질문을 Enter로 보낼지 회원별로 브라우저에 기억한다.
function enterToSendKey(memberId: number) {
  return `ai-notes-enter-to-send-${memberId}`;
}

export function readEnterToSend(memberId: number): boolean {
  return localStorage.getItem(enterToSendKey(memberId)) === "true";
}

export function saveEnterToSend(memberId: number, enabled: boolean) {
  localStorage.setItem(enterToSendKey(memberId), String(enabled));
}
