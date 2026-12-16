import type { ExportFormat, ResolvedTheme } from '../shared/types';
import { assertCanvasSizeSupported } from './canvas-limits';
import { getThemeBackground } from './theme';

export interface ComposeOptions {
  width: number;
  scale: number;
  theme?: ResolvedTheme;
}

export const DEFAULT_POST_GAP = 16;
export const DEFAULT_DIVIDER_WIDTH = 2;
export const DEFAULT_DIVIDER_COLOR = '#808080';

export interface ComposePostsOptions extends ComposeOptions {
  gap?: number;
  dividerWidth?: number;
  dividerColor?: string;
}

interface SizedCapture {
  canvas: HTMLCanvasElement;
  height: number;
}

export function composePosts(
  captures: readonly HTMLCanvasElement[],
  options: ComposePostsOptions,
): HTMLCanvasElement {
  if (!captures.length) throw new Error('没有可拼接的帖子');

  const targetWidth = Math.max(1, Math.round(options.width * options.scale));
  const gapPx = Math.max(0, Math.round((options.gap ?? DEFAULT_POST_GAP) * options.scale));
  const dividerWidthPx = Math.max(
    0,
    Math.round((options.dividerWidth ?? DEFAULT_DIVIDER_WIDTH) * options.scale),
  );
  const dividerColor = options.dividerColor ?? DEFAULT_DIVIDER_COLOR;
  const backgroundColor = getThemeBackground(options.theme ?? 'dark');

  const items: SizedCapture[] = captures.map((capture) => {
    const sourceWidth = Math.max(1, capture.width);
    const sourceHeight = Math.max(1, capture.height);
    // Stale canvases must be recaptured by the store; never stretch a different width into the output.
    if (Math.abs(sourceWidth - targetWidth) > 1) {
      throw new Error(`帖子渲染宽度不一致（${sourceWidth}px ≠ ${targetWidth}px）`);
    }
    const height =
      sourceWidth === targetWidth
        ? sourceHeight
        : Math.max(1, Math.round(sourceHeight * (targetWidth / sourceWidth)));
    return { canvas: capture, height };
  });

  const totalHeight =
    items.reduce((sum, item) => sum + item.height, 0) + gapPx * (items.length - 1);
  const outputHeight = Math.max(1, totalHeight);
  assertCanvasSizeSupported(targetWidth, outputHeight, '合成长图');

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = outputHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法获取 2D 画布上下文');

  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  let offsetY = 0;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]!;
    ctx.drawImage(item.canvas, 0, offsetY, targetWidth, item.height);
    offsetY += item.height;
    if (index < items.length - 1) {
      if (gapPx > 0 && dividerWidthPx > 0) {
        const lineHeight = Math.min(dividerWidthPx, gapPx);
        const lineTop = offsetY + Math.floor((gapPx - lineHeight) / 2);
        ctx.fillStyle = dividerColor;
        ctx.fillRect(0, lineTop, targetWidth, lineHeight);
      }
      offsetY += gapPx;
    }
  }
  return canvas;
}

export function composeSinglePost(
  capture: HTMLCanvasElement,
  options: ComposeOptions,
): HTMLCanvasElement {
  return composePosts([capture], options);
}

export function sanitizeExportFilename(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'fly-card';
}

export interface ExportCanvasResult {
  blob: Blob;
  filename: string;
  downloadInitiated: boolean;
}

export function canUseDownloadAttribute(): boolean {
  if (typeof HTMLAnchorElement === 'undefined') return false;
  const anchor = document.createElement('a');
  return 'download' in anchor && typeof anchor.download === 'string';
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function openUrlInNewTab(url: string): boolean {
  const opened = window.open(url, '_blank');
  if (!opened) return false;
  try {
    opened.opener = null;
  } catch {
    // Some mobile browsers expose a restricted WindowProxy; opening still succeeded.
  }
  return true;
}

export async function exportCanvas(
  canvas: HTMLCanvasElement,
  filename: string,
  format: ExportFormat = 'png',
): Promise<ExportCanvasResult> {
  assertCanvasSizeSupported(canvas.width, canvas.height, '导出图片');
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(resolve, mime, format === 'jpeg' ? 0.92 : undefined);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'SecurityError') {
        throw new Error('画布被跨域资源污染（Canvas taint），无法导出');
      }
      throw error;
    }
  });
  if (!blob) {
    throw new Error(format === 'jpeg' ? 'JPEG 编码失败' : 'PNG 编码失败');
  }

  const extension = format === 'jpeg' ? '.jpg' : '.png';
  const base = filename.replace(/\.(png|jpe?g)$/i, '');
  const safeName = sanitizeExportFilename(`${base}${extension}`);
  if (canUseDownloadAttribute()) {
    triggerDownload(blob, safeName);
    return { blob, filename: safeName, downloadInitiated: true };
  }
  return { blob, filename: safeName, downloadInitiated: false };
}

export async function exportCanvasToPng(
  canvas: HTMLCanvasElement,
  filename: string,
): Promise<ExportCanvasResult> {
  return exportCanvas(canvas, filename, 'png');
}
