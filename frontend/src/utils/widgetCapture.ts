// 원본 저장과 별개로 AI가 읽을 복사본에만 해상도 상한을 적용한다.
export const captureEdge = { economy: 1024, standard: 1600, detail: null } as const;
export type WidgetSummaryMode = keyof typeof captureEdge;

export class WidgetCaptureError extends Error {
  constructor() {
    super("캡처 크기를 조절하지 못해 AI에 보내지 않았어요. 캡처를 다시 선택하거나 상세 모드로 원본을 보내세요.");
  }
}

export function analysisSize(width: number, height: number, mode: WidgetSummaryMode) {
  if (!(width > 0 && height > 0)) throw new WidgetCaptureError();
  const limit = captureEdge[mode];
  const scale = limit === null ? 1 : Math.min(1, limit / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

// 분석용 복사본에서 균일한 여백만 잘라내고, 긴 변의 크기를 제한한다.
export async function prepareWidgetCapture(src: string, mode: WidgetSummaryMode): Promise<string | Blob> {
  if (mode === "detail") return src;

  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    const { width, height } = analysisSize(image.naturalWidth, image.naturalHeight, mode);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new WidgetCaptureError();
    context.drawImage(image, 0, 0, width, height);

    const { data } = context.getImageData(0, 0, width, height);
    const matches = (x: number, y: number, reference: number) => {
      const i = (y * width + x) * 4;
      return data[i + 3] === data[reference + 3] &&
        (data[i + 3] === 0 || (
          data[i] === data[reference] &&
          data[i + 1] === data[reference + 1] &&
          data[i + 2] === data[reference + 2]
        ));
    };
    function margin(distance: number, span: number, coordinate: (offset: number, item: number) => [number, number]) {
      const [x, y] = coordinate(0, 0);
      const reference = (y * width + x) * 4;
      const max = Math.floor(distance * 0.12);
      let amount = 0;
      while (amount < max) {
        let i = 0;
        for (; i < span; i++) {
          const [column, row] = coordinate(amount, i);
          if (!matches(column, row, reference)) break;
        }
        if (i < span) break;
        amount++;
      }
      // 화면 가장자리와 글씨 사이에 여백을 조금 남긴다.
      return Math.max(0, amount - 8);
    }

    const left = margin(width, height, (n, i) => [n, i]);
    const right = margin(width, height, (n, i) => [width - 1 - n, i]);
    const top = margin(height, width, (n, i) => [i, n]);
    const bottom = margin(height, width, (n, i) => [i, height - 1 - n]);
    if (width === image.naturalWidth && height === image.naturalHeight && left + right + top + bottom === 0) return src;

    const result = document.createElement("canvas");
    result.width = width - left - right;
    result.height = height - top - bottom;
    const output = result.getContext("2d");
    if (!output) throw new WidgetCaptureError();
    output.drawImage(canvas, left, top, result.width, result.height, 0, 0, result.width, result.height);
    const blob = await new Promise<Blob | null>((resolve) => result.toBlob(resolve, "image/png"));
    if (!blob) throw new WidgetCaptureError();
    return blob;
  } catch {
    // 크기를 줄이지 못했을 때 사용자 동의 없이 원본으로 대체하지 않는다.
    throw new WidgetCaptureError();
  }
}
