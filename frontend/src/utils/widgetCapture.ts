const MAX_CAPTURE_EDGE = 1600;

// 분석용 복사본에서 균일한 여백만 잘라내고, 긴 변의 크기를 제한한다.
export async function prepareWidgetCapture(src: string, originalResolution: boolean): Promise<string | Blob> {
  if (originalResolution) return src;

  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    const scale = Math.min(1, MAX_CAPTURE_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return src;
    const { width, height } = canvas;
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
    if (scale === 1 && left + right + top + bottom === 0) return src;

    const result = document.createElement("canvas");
    result.width = width - left - right;
    result.height = height - top - bottom;
    const output = result.getContext("2d");
    if (!output) return src;
    output.drawImage(canvas, left, top, result.width, result.height, 0, 0, result.width, result.height);
    return (await new Promise<Blob | null>((resolve) => result.toBlob(resolve, "image/png"))) ?? src;
  } catch {
    return src;
  }
}
