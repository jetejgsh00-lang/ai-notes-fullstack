const http = require("node:http");

const port = 43927;
const allowedOrigins = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);
const maxBodyBytes = 256 * 1024;

function startMemoBridge(
  appendMemo,
  setMemoVisible,
  isMemoVisible,
  readAiPageDraft,
) {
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

    if (request.url !== "/memo" && request.url !== "/memo/visibility") {
      response.writeHead(404).end();
      return;
    }
    if (request.method === "OPTIONS") {
      response.setHeader("Access-Control-Allow-Methods", "POST");
      response.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, X-AI-Notes",
      );
      response.setHeader("Access-Control-Allow-Private-Network", "true");
      response.writeHead(204).end();
      return;
    }
    if (
      request.method !== "POST" ||
      request.headers["x-ai-notes"] !== "sticky-note" ||
      !/^application\/json(?:;|$)/i.test(request.headers["content-type"] ?? "")
    ) {
      response.writeHead(415).end();
      return;
    }

    let bytes = 0;
    const chunks = [];
    try {
      for await (const chunk of request) {
        bytes += chunk.length;
        if (bytes > maxBodyBytes) {
          response.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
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
  server.listen(port, "127.0.0.1");
  return server;
}

module.exports = { startMemoBridge };
