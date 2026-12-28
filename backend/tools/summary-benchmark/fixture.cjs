// 로컬 계산과 API 비교에서 요청 문구, 노트, 규칙 분리 방식을 동일하게 유지한다.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const spec = fs.readFileSync(__dirname + "/../../src/main/resources/ai/spec.md", "utf8")
  .replaceAll("\r\n", "\n");
const sections = spec.split(/^## /m).slice(1);
const bodies = sections.map(section => section.slice(section.indexOf("\n") + 1).trim());
const index = sections.findIndex(section => section.startsWith("summary\n"));
assert.equal(sections.filter(section => section.startsWith("summary\n")).length, 1);
assert.ok(bodies[index]);

const sample = {
  sections: sections.length,
  ...require("../../src/main/resources/ai/summary-example.json")
};

function messages(copies) {
  const tail = copies
    ? "\n[Request] " + sample.request + "\n[Title] " + sample.title +
      "\n[Source]\n" + Array(copies).fill(sample.note).join("\n")
    : "";
  // 기본 비교에서는 두 쪽 모두 spec.md의 목차, 제목, 주석을 제외한다.
  return {full: spec + tail, all: bodies.join("\n") + tail, summary: bodies[index] + tail};
}

module.exports = {sample, messages};
