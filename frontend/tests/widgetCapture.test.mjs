import test from "node:test";
import assert from "node:assert/strict";
import { analysisSize, prepareWidgetCapture, WidgetCaptureError } from "../src/utils/widgetCapture.ts";

test("절약·표준은 긴 변만 제한하고 상세는 원본 해상도를 유지한다", () => {
  assert.deepEqual(analysisSize(2560, 1440, "economy"), { width: 1024, height: 576 });
  assert.deepEqual(analysisSize(1440, 2560, "standard"), { width: 900, height: 1600 });
  assert.deepEqual(analysisSize(2560, 1440, "detail"), { width: 2560, height: 1440 });
});

test("작은 캡처는 확대하지 않고 매우 긴 캡처도 1픽셀 이상 남긴다", () => {
  assert.deepEqual(analysisSize(256, 384, "economy"), { width: 256, height: 384 });
  assert.deepEqual(analysisSize(1, 4096, "economy"), { width: 1, height: 1024 });
  assert.throws(() => analysisSize(0, 480, "standard"), WidgetCaptureError);
});

test("상세만 변환 없이 원본을 사용하며 변환 실패 시 큰 원본으로 대체하지 않는다", async () => {
  // 브라우저의 Image와 canvas가 없는 환경에서 이미지 처리 실패를 재현한다.
  const src = "data:image/png;base64,invalid";
  assert.equal(await prepareWidgetCapture(src, "detail"), src);
  await assert.rejects(prepareWidgetCapture(src, "economy"), WidgetCaptureError);
  await assert.rejects(prepareWidgetCapture(src, "standard"), WidgetCaptureError);
});
