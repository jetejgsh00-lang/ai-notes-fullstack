import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateBenchmark, tokenDifference } from "../src/utils/summaryBenchmark.ts";

const sample = readFileSync(new URL("../src/pages/settings/summary-sample.json", import.meta.url), "utf8");

test("기본 예시의 감소율은 전체 입력을 기준으로 계산한다", () => {
  const report = JSON.parse(sample);
  for (const row of report.rows) {
    const { saved, percent } = tokenDifference(row.all, row.selected);
    assert.equal(saved, row.saved);
    assert.equal(percent, row.percent + "%");
  }
});

test("증가와 변화 없음도 구분한다", () => {
  assert.deepEqual(tokenDifference(80, 100), { saved: -20, percent: "25%", direction: "증가" });
  assert.equal(tokenDifference(50, 50).direction, "변화 없음");
});

for (const provider of ["groq", "gemini"]) {
  test(provider + " 실측 결과의 순서와 누락된 선택 통계를 처리한다", () => {
    const row = { variant: "all", input: 100, output: null, total: null, ms: 205, answer: "요약" };
    const report = { provider, copies: 10, date: "2026-12-01T10:00:00Z", model: "fixture",
      rows: [{ ...row, variant: "summary", input: 20 }, row] };
    assert.deepEqual(validateBenchmark(report, provider, 10), report);
    assert.throws(() => validateBenchmark(report, provider, 1));
    assert.throws(() => validateBenchmark(report, provider === "groq" ? "gemini" : "groq", 10));
    for (const invalid of [{ input: 0 }, { input: -1 }, { ms: "1" }, { variant: "summary" }, { answer: "" }]) {
      assert.throws(() => validateBenchmark({ ...report, rows: [report.rows[0], { ...row, ...invalid }] }, provider, 10));
    }
  });
}

test("기본 비교에 필요한 규칙 전용과 노트 길이 3종이 있다", () => {
  assert.deepEqual(JSON.parse(sample).rows.map(row => row.copies), [0, 1, 10, 50]);
});

test("실제 노트 실측 결과를 다른 노트나 예시와 섞지 않는다", () => {
  const row = { input: 100, output: 10, total: 110, ms: 200, answer: "요약" };
  const report = { provider: "gemini", copies: 1, noteId: 42, date: "2026-12-01T10:00:00Z", model: "fixture",
    rows: [{ ...row, variant: "all" }, { ...row, variant: "summary" }] };
  assert.equal(validateBenchmark(report, "gemini", 1, 42), report);
  assert.throws(() => validateBenchmark(report, "gemini", 1, 43));
  assert.throws(() => validateBenchmark(report, "gemini", 1));
});
