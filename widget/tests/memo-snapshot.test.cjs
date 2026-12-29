const test = require("node:test");
const assert = require("node:assert/strict");
const { validateWidgetSnapshot } = require("../memo-snapshot.cjs");

const memo = { id: "main", title: "메모", text: "테스트", images: [], layout: [] };
function validate(memos) {
  return validateWidgetSnapshot(Buffer.from(JSON.stringify({ format: 1, memos })));
}

test("메모 본문을 유지한다", () => {
  assert.deepEqual(validate([memo]).memos, [memo]);
});

test("중복 탭을 거부한다", () => {
  assert.throws(() => validate([memo, memo]), /탭/);
});

test("없는 캡처를 가리키는 배치를 거부한다", () => {
  const layout = [{ imageId: "missing.png", afterParagraph: 0 }];
  assert.throws(() => validate([{ ...memo, layout }]), /위치/);
});
