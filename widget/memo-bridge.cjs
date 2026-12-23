const http = require("node:http");
const { randomUUID } = require("node:crypto");

const port = 43927;
const allowedOrigins = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);
const maxBodyBytes = 256 * 1024;
const maxSnapshotBytes = 16 * 1024 * 1024;

function startMemoBridge(
  appendMemo,
  setMemoVisible,
  isMemoVisible,
  readAiPageDraft,
  redeemWidgetAccountLink,
  lockMemoAccount,
  exportMemoSnapshot,
  importMemoSnapshot,
  setMemoTheme,
) {
  const waitingTabs = new Set();
  const navigationAcks = new Map();
  // 열려 있는 탭이 대기하면 마지막으로 사용한 탭 한 곳에만 초안을 제안한다.
  async function offerMemoNavigation(draftId, memberId) {
    const tab = [...waitingTabs].filter((item) => !item.response.destroyed &&
      (memberId === null || item.memberId === memberId))
      .sort((a, b) => b.activeAt - a.activeAt)[0];
    if (!tab) return false;
    const token = randomUUID();
    return new Promise((resolve) => {
      const timer = setTimeout(() => finish(false), 1800);
      function finish(accepted) {
        clearTimeout(timer);
        navigationAcks.delete(token);
        resolve(accepted);
      }
      navigationAcks.set(token, { draftId, finish });
      waitingTabs.delete(tab);
      tab.response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      tab.response.end(JSON.stringify({ draftId, token }));
    });
  }

  //환경설정에서 켜져있는지 확인가능
  const server = http.createServer(async (request, response) => {
    const origin = request.headers.origin;
    // 이 PC에서 실행되는 AI Notes 페이지의 요청만 허용한다.
    if (
      request.headers.host !== "127.0.0.1:" + port ||
      !allowedOrigins.has(origin)
    ) {
      response.writeHead(403).end();
      return;
    }

    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Access-Control-Allow-Private-Network", "true");
    if (request.url?.startsWith("/memo/navigation?") && request.method === "OPTIONS") {
      response.setHeader("Access-Control-Allow-Methods", "GET");
      response.writeHead(204).end();
      return;
    }

    // 웹 탭이 위젯에서 열어 달라고 한 메모가 있는지 확인하는 요청이다.
    if (request.method === "GET" && request.url?.startsWith("/memo/navigation?")) {
      const url = new URL(request.url, "http://127.0.0.1");
      const memberId = Number(url.searchParams.get("memberId"));
      const activeAt = Number(url.searchParams.get("activeAt"));
      if (!Number.isSafeInteger(memberId) || memberId < 1 || !Number.isSafeInteger(activeAt) || activeAt < 0) {
        response.writeHead(400).end();
        return;
      }
      const tab = { memberId, activeAt: Math.min(activeAt, Date.now()), response };
      waitingTabs.add(tab);
      const timer = setTimeout(() => response.writeHead(204, { "Cache-Control": "no-store" }).end(), 12000);
      response.once("close", () => { clearTimeout(timer); waitingTabs.delete(tab); });
      return;
    }
    //임시데이터 조회경로
    const draftMatch = /^\/memo\/draft\/([0-9a-f-]{36})$/i.exec(
      request.url ?? "",
    );

    if (request.method === "GET" && draftMatch) {
      response.setHeader("Cache-Control", "no-store");

      try {
        const draft = await readAiPageDraft(draftMatch[1]); //주소끝에 임시번호
        if (!draft) {
          response.writeHead(404).end(); //없으면 404
          return;
        }
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(JSON.stringify(draft));
      } catch {
        response.writeHead(500).end();
      }
      return;
    }

    if (request.method === "GET" && request.url === "/memo/visibility") {
      //포스트잇이 켜진지 바로확인(경로)로확인
      response.setHeader("Cache-Control", "no-store");
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ visible: isMemoVisible() }));
      return;
    }

    if (
      request.url !== "/memo" &&
      request.url !== "/memo/visibility" &&
      request.url !== "/memo/theme" &&
      request.url !== "/memo/navigation/ack" &&
      request.url !== "/memo/account-link" &&
      request.url !== "/memo/account-lock" &&
      request.url !== "/memo/snapshot/export" &&
      request.url !== "/memo/snapshot/import"
    ) {
      response.writeHead(404).end();
      return;
    }
    if (request.method === "OPTIONS") {
      response.setHeader("Access-Control-Allow-Methods", "POST");
      response.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, X-AI-Notes, X-AI-Notes-Link-Code",
      );
      response.setHeader("Access-Control-Allow-Private-Network", "true");
      response.writeHead(204).end();
      return;
    }
    const importingSnapshot = request.url === "/memo/snapshot/import";
    const expectedType = importingSnapshot
      ? /^application\/octet-stream(?:;|$)/i
      : /^application\/json(?:;|$)/i;
    if (
      request.method !== "POST" ||
      request.headers["x-ai-notes"] !== "sticky-note" ||
      !expectedType.test(request.headers["content-type"] ?? "")
    ) {
      response.writeHead(415).end();
      return;
    }

    // 복원 요청은 일회용 코드와 메모 데이터 본문을 따로 받는다.
    const linkCode = request.headers["x-ai-notes-link-code"];
    if (importingSnapshot &&
        (typeof linkCode !== "string" || !/^[0-9a-f-]{36}$/i.test(linkCode))) {
      response.writeHead(400).end();
      return;
    }

    const limit = importingSnapshot ? maxSnapshotBytes : maxBodyBytes;
    if (Number(request.headers["content-length"]) > limit) {
      response.writeHead(413).end();
      return;
    }

    let bytes = 0;
    const chunks = [];
    try {
      for await (const chunk of request) {
        bytes += chunk.length;
        if (bytes > limit) {
          response.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const payload = Buffer.concat(chunks);
      if (importingSnapshot) {
        if (payload.length === 0) {
          response.writeHead(400).end();
          return;
        }
        await importMemoSnapshot(linkCode, payload);
        response.writeHead(204).end();
        return;
      }

      const body = JSON.parse(payload.toString("utf8"));
      // 초안을 받은 탭의 확인 응답을 대기 중인 요청과 연결한다.
      if (request.url === "/memo/navigation/ack") {
        const ack = navigationAcks.get(body?.token);
        if (!ack || ack.draftId !== body?.draftId) {
          response.writeHead(404).end();
          return;
        }
        ack.finish(true);
        response.writeHead(204).end();
        return;
      }

      if (
        request.url === "/memo/account-link" ||
        request.url === "/memo/account-lock" ||
        request.url === "/memo/snapshot/export"
      ) {
        if (
          typeof body?.code !== "string" ||
          !/^[0-9a-f-]{36}$/i.test(body.code)
        ) {
          response.writeHead(400).end();
          return;
        }

        if (request.url === "/memo/snapshot/export") {
          const snapshot = await exportMemoSnapshot(body.code);
          response.writeHead(200, {
            "Content-Type": "application/octet-stream",
            "Cache-Control": "no-store",
          });
          response.end(snapshot);
          return;
        }

        if (request.url === "/memo/account-lock") {
          await lockMemoAccount(body.code);
        } else {
          //계정 번호는 서버가 전환 코드를 확인한 결과로 받음
          await redeemWidgetAccountLink(body.code);
        }

        response.writeHead(204).end();
        return;
      }

      // 웹에서 선택한 테마만 받아 메모 창에 전달한다.
      if (request.url === "/memo/theme") {
        if (!["light", "dark", "paper", "gray"].includes(body?.theme)) {
          response.writeHead(400).end();
          return;
        }
        await setMemoTheme(body.theme);
        response.writeHead(204).end();
        return;
      }

      //창표시
      if (request.url === "/memo/visibility") {
        if (typeof body?.visible !== "boolean") {
          response.writeHead(400).end();
          return;
        }

        await setMemoVisible(body.visible);
        response.writeHead(204).end();
        return;
      }

      if (typeof body?.text !== "string" || !body.text.trim()) {
        response.writeHead(400).end();
        return;
      }
      await appendMemo(body.text.trim());
      response.writeHead(204).end();
    } catch (error) {
      response.writeHead(error instanceof SyntaxError ? 400 : 503).end();
    }
  });
  server.on("error", (error) =>
    console.error("포스트잇 연결을 시작하지 못했어요.", error.message),
  );
  server.offerMemoNavigation = offerMemoNavigation;
  server.listen(port, "127.0.0.1");
  return server;
}

module.exports = { startMemoBridge };
