export const MAX_CANVAS_DIMENSION = 16384;
export const MAX_CANVAS_PIXELS = 32_000_000;

export interface CanvasSize {
  width: number;
  height: number;
  pixels: number;
}

export function getCanvasSize(width: number, height: number): CanvasSize {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  return {
    width: safeWidth,
    height: safeHeight,
    pixels: safeWidth * safeHeight,
  };
}

export function assertCanvasSizeSupported(
  width: number,
  height: number,
  subject = '画布',
): CanvasSize {
  const size = getCanvasSize(width, height);
  if (
    size.width > MAX_CANVAS_DIMENSION ||
    size.height > MAX_CANVAS_DIMENSION ||
    size.pixels > MAX_CANVAS_PIXELS
  ) {
    throw new Error(
      `${subject}尺寸 ${size.width}×${size.height}px 超过 Canvas 安全上限` +
        `（单边 ≤ ${MAX_CANVAS_DIMENSION}px，像素总数 ≤ 3200 万），` +
        '请减少帖子数量、降低宽度或倍率后重试',
    );
  }
  return size;
}
