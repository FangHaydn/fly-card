import { sleep } from '../shared/dom';
import type { CaptureOptions, CaptureResult, SiteAdapter } from '../shared/types';
import { applyMediaSelection, stripHiddenMedia } from './media-selection';

export type FallbackRenderer = (
  root: Element,
  adapter: SiteAdapter,
  options: CaptureOptions,
) => Promise<CaptureResult>;

interface Html2CanvasOptions {
  backgroundColor?: string;
  scale?: number;
  width?: number;
  windowWidth?: number;
  useCORS?: boolean;
  logging?: boolean;
  imageTimeout?: number;
}

type Html2CanvasFn = (
  element: HTMLElement,
  options?: Html2CanvasOptions,
) => Promise<HTMLCanvasElement>;

interface Html2CanvasWindow {
  html2canvas?: Html2CanvasFn;
}

let registeredRenderer: FallbackRenderer | null = null;

export function registerFallbackRenderer(renderer: FallbackRenderer | null): void {
  registeredRenderer = renderer;
}

export function getGlobalHtml2Canvas(): Html2CanvasFn | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as Html2CanvasWindow).html2canvas;
  return typeof candidate === 'function' ? candidate : null;
}

export function describeCaptureError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  if (error instanceof DOMException && error.name === 'SecurityError') {
    return '画布被跨域资源污染（Canvas taint）';
  }
  if (/taint|SecurityError/i.test(raw)) return '画布被跨域资源污染（Canvas taint）';
  if (/timeout|超时/i.test(raw)) return raw.includes('超时') ? raw : `资源加载超时：${raw}`;
  return raw || '未知渲染错误';
}

export async function runFallbackCapture(
  root: Element,
  adapter: SiteAdapter,
  options: CaptureOptions,
): Promise<CaptureResult> {
  if (registeredRenderer) return registeredRenderer(root, adapter, options);
  const html2canvas = getGlobalHtml2Canvas();
  if (!html2canvas) {
    throw new Error('未加载 html2canvas 降级模块');
  }

  const width = Math.max(1, Math.round(options.width));
  const scale = Math.min(Math.max(options.scale || 1, 1), 4);
  const meta = adapter.collectMeta(root);
  const clone = root.cloneNode(true) as HTMLElement;
  const originalElements: Element[] = [root, ...Array.from(root.querySelectorAll('*'))];
  const cloneElements: Element[] = [clone, ...Array.from(clone.querySelectorAll('*'))];
  const originalByClone = new Map<Element, Element>();
  for (let i = 0; i < Math.min(originalElements.length, cloneElements.length); i += 1) {
    const originalEl = originalElements[i];
    const cloneEl = cloneElements[i];
    if (originalEl && cloneEl) originalByClone.set(cloneEl, originalEl);
  }
  adapter.sanitizeClone(clone);
  if (applyMediaSelection(clone, adapter, root, originalByClone, options.mediaSelection)) {
    stripHiddenMedia(clone);
  }

  const staging = document.createElement('div');
  staging.setAttribute('data-fly-card-staging', '');
  staging.setAttribute('data-theme', 'dark');
  staging.style.cssText =
    `position:fixed;left:-99999px;top:0;width:${width}px;margin:0;padding:0;border:0;` +
    'background:#000000;color:#ffffff;pointer-events:none;z-index:-2147483647;';
  const frame = document.createElement('div');
  frame.style.cssText =
    `width:${width}px;max-width:none;margin:0;padding:0;border:0;border-radius:0;` +
    'box-shadow:none;background:#000000;color:#ffffff;box-sizing:border-box;';
  frame.appendChild(clone);
  staging.appendChild(frame);
  document.body.appendChild(staging);

  try {
    await Promise.race([document.fonts.ready, sleep(3000)]).catch(() => undefined);
    const canvas = await html2canvas(frame, {
      backgroundColor: '#000000',
      scale,
      width,
      windowWidth: width,
      useCORS: true,
      logging: false,
      imageTimeout: 15000,
    });
    return {
      canvas,
      width,
      height: Math.max(1, canvas.height / scale),
      scale,
      meta,
      warnings: ['已使用 html2canvas 降级渲染'],
    };
  } finally {
    staging.remove();
  }
}
