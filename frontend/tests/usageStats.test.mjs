import test from "node:test";
import assert from "node:assert/strict";
import { chartPoints, formatUsage, limitKey, limitStatus, sumUsage } from "../src/utils/usageStats.ts";

const gemini = {
  provider: "Gemini", label: "12/31", requests: 2, inputTokens: 14, outputTokens: 3, totalTokens: 20,
};
const groq = {
  provider: "Groq", label: "12/31", requests: 1, inputTokens: 11, outputTokens: 5, totalTokens: 16,
};

test("제공사별 총 토큰을 합산하고 입력·출력 합계로 덮어쓰지 않는다", () => {
  assert.deepEqual(sumUsage([gemini, groq]), { requests: 3, inputTokens: 25, outputTokens: 8, totalTokens: 36 });
  assert.equal(sumUsage([]).requests, 0);
});

test("이전 기록에 빠진 값과 실제 0을 구분한다", () => {
  assert.deepEqual(sumUsage([gemini, { ...groq, outputTokens: null, totalTokens: null }]),
    { requests: 3, inputTokens: 25, outputTokens: null, totalTokens: null });
  assert.equal(formatUsage(null), "—");
  assert.equal(formatUsage(0), "0");
});

test("차트는 연말·연초 순서를 유지하고 제공사를 구분한다", () => {
  const rows = [groq, gemini, { ...gemini, label: "1/1", totalTokens: null }, { ...groq, label: "1/1", totalTokens: 0 }];
  assert.deepEqual(chartPoints(rows, "totalTokens"), [
    { label: "12/31", values: { Gemini: 20, Groq: 16 } },
    { label: "1/1", values: { Gemini: null, Groq: 0 } },
  ]);
  assert.equal(chartPoints(rows, "requests")[0].values.Gemini, 2);
});

test("한도 알림은 80%, 95%, 100% 경계에서 바뀌며 잔량은 음수가 되지 않는다", () => {
  assert.equal(limitStatus(1, 0), null);
  assert.equal(limitStatus(null, 500), null);
  assert.equal(limitStatus(799, 1000).label, "정상");
  assert.equal(limitStatus(800, 1000).label, "주의");
  assert.equal(limitStatus(949, 1000).label, "주의");
  assert.equal(limitStatus(950, 1000).label, "한도 임박");
  assert.equal(limitStatus(1000, 1000).label, "한도 도달");
  assert.equal(limitStatus(1200, 1000).remaining, 0);
});

test("모델·회원·제공사별 한도 분리와 기존 Gemini 설정 호환", () => {
  const model = { provider: "Gemini", model: "test-model" };
  const key = limitKey(7, model);
  assert.equal(key, "ai-notes:gemini-limits:7:test-model");
  assert.notEqual(key, limitKey(8, model));
  assert.notEqual(key, limitKey(7, { ...model, provider: "Groq" }));
  assert.notEqual(key, limitKey(7, { ...model, model: "new-model" }));
});
