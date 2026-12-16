import type {
  CaptureOptions,
  CaptureResult,
  PostMeta,
  ResolvedTheme,
  SiteAdapter,
} from '../shared/types';
import { XLINK_NS, isElement, sleep } from '../shared/dom';
import { chooseImageUrl } from '../shared/url';
import {
  createFontCache,
  createResourceCache,
  fetchAsDataUrl,
  type ResourceCache,
} from './resources';
import { buildEmbeddedFontCss } from './fonts';
import {
  inlineReferencedDefs,
  rasterizeSvgToCanvas,
  resolveSvgReferences,
  stripInvalidXmlChars,
} from './svg';
import {
  applySnapshots,
  materializePseudoElements,
  snapshotComputedStyles,
} from './style';
import {
  applyMediaSelection,
  isMediaHidden,
  stripHiddenMedia,
} from './media-selection';
import { describeCaptureError, runFallbackCapture } from './fallback';
import {
  detectPageTheme,
  getThemeBackground,
  resolveOutputTheme,
} from './theme';

const fontCache = createFontCache();
const PLAY_ICON_DATA_URL =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="rgba(0,0,0,0.55)" stroke="rgba(255,255,255,0.85)" stroke-width="2"/><path d="M26 19l21 13-21 13z" fill="#ffffff"/></svg>',
  );

function waitForImageDecode(img: HTMLImageElement): Promise<void> {
  if (typeof img.decode !== 'function') {
    return new Promise((resolve) => {
      if (img.complete) resolve();
      else {
        img.onload = () => resolve();
        img.onerror = () => resolve();
      }
    });
  }
  return Promise.race([
    img.decode().catch(() => undefined),
    sleep(3000),
  ]).then(() => undefined);
}

async function prepareImages(
  clone: Element,
  widthPx: number,
  scale: number,
  cache: ResourceCache,
  warnings: string[],
): Promise<void> {
  const images = Array.from(clone.querySelectorAll<HTMLImageElement>('img')).filter(
    (img) => !isMediaHidden(img),
  );
  await Promise.all(
    images.map(async (img) => {
      const url = chooseImageUrl(img, widthPx, scale);
      if (url) {
        const dataUrl = await fetchAsDataUrl(url, cache, warnings);
        img.setAttribute('src', dataUrl);
      }
      for (const attr of [
        'srcset',
        'sizes',
        'crossorigin',
        'fetchpriority',
        'data-loading',
      ]) {
        img.removeAttribute(attr);
      }
      img.setAttribute('loading', 'eager');
      img.setAttribute('decoding', 'sync');

      const picture = img.closest('picture');
      if (picture) {
        for (const source of Array.from(picture.querySelectorAll('source'))) {
          source.remove();
        }
      }
    }),
  );

  const svgImages = Array.from(clone.querySelectorAll('image'));
  await Promise.all(
    svgImages.map(async (imageEl) => {
      if (isMediaHidden(imageEl)) return;
      const href =
        imageEl.getAttribute('href') ??
        imageEl.getAttribute('xlink:href') ??
        imageEl.getAttributeNS(XLINK_NS, 'href');
      if (!href || href.startsWith('#') || href.startsWith('data:')) return;
      const hadXlink =
        imageEl.hasAttribute('xlink:href') || imageEl.hasAttributeNS(XLINK_NS, 'href');
      const dataUrl = await fetchAsDataUrl(href, cache, warnings);
      imageEl.setAttribute('href', dataUrl);
      if (hadXlink) imageEl.setAttributeNS(XLINK_NS, 'xlink:href', dataUrl);
    }),
  );
}

function captureVideoFrame(video: HTMLVideoElement): string | null {
  try {
    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png');
    }
  } catch {
    return null;
  }
  return null;
}

function captureCanvasSnapshot(canvas: HTMLCanvasElement): string | null {
  try {
    const dataUrl = canvas.toDataURL('image/png');
    return dataUrl.startsWith('data:image/') ? dataUrl : null;
  } catch {
    return null;
  }
}

function replaceWithImage(el: Element, dataUrl: string): void {
  const img = document.createElement('img');
  img.setAttribute('alt', '');
  img.setAttribute('src', dataUrl);
  const style = el.getAttribute('style');
  if (style) img.setAttribute('style', style);
  if (!img.style.getPropertyValue('object-fit')) img.style.setProperty('object-fit', 'cover');
  el.replaceWith(img);
}

function replaceWithPlaceholder(
  el: Element,
  kind: 'video' | 'embed',
  theme: ResolvedTheme,
): void {
  const div = document.createElement('div');
  div.setAttribute('data-fly-card-placeholder', kind);
  const style = el.getAttribute('style');
  if (style) div.setAttribute('style', style);
  div.style.setProperty('background-color', theme === 'dark' ? '#111111' : '#e7e9ea');
  if (!div.style.getPropertyValue('display')) div.style.setProperty('display', 'block');
  if (kind === 'video') {
    div.style.setProperty('background-image', `url("${PLAY_ICON_DATA_URL}")`);
    div.style.setProperty('background-repeat', 'no-repeat');
    div.style.setProperty('background-position', 'center');
    div.style.setProperty('background-size', '48px 48px');
  } else {
    div.style.setProperty('border', `1px solid ${theme === 'dark' ? '#2f3336' : '#cfd9de'}`);
  }
  el.replaceWith(div);
}

async function inlineOrNull(
  url: string,
  cache: ResourceCache,
  warnings: string[],
): Promise<string | null> {
  const dataUrl = await fetchAsDataUrl(url, cache, warnings);
  return dataUrl.startsWith('data:') ? dataUrl : null;
}

async function degradeMediaElements(
  clone: Element,
  originalByClone: Map<Element, Element>,
  cache: ResourceCache,
  warnings: string[],
  theme: ResolvedTheme,
): Promise<void> {
  for (const video of Array.from(clone.querySelectorAll<HTMLVideoElement>('video'))) {
    if (isMediaHidden(video)) continue;
    const original = originalByClone.get(video);
    let dataUrl: string | null = null;
    const poster = video.getAttribute('poster');
    if (poster) dataUrl = await inlineOrNull(poster, cache, warnings);
    if (!dataUrl) {
      if (original && original.tagName.toLowerCase() === 'video') {
        dataUrl = captureVideoFrame(original as HTMLVideoElement);
      }
    }
    if (dataUrl) replaceWithImage(video, dataUrl);
    else replaceWithPlaceholder(video, 'video', theme);
  }

  for (const canvas of Array.from(clone.querySelectorAll<HTMLCanvasElement>('canvas'))) {
    if (isMediaHidden(canvas)) continue;
    const original = originalByClone.get(canvas);
    let dataUrl: string | null = null;
    if (original && original.tagName.toLowerCase() === 'canvas') {
      dataUrl = captureCanvasSnapshot(original as HTMLCanvasElement);
    }
    if (dataUrl) replaceWithImage(canvas, dataUrl);
    else replaceWithPlaceholder(canvas, 'embed', theme);
  }

  for (const iframe of Array.from(clone.querySelectorAll('iframe, object, embed'))) {
    if (isMediaHidden(iframe)) continue;
    replaceWithPlaceholder(iframe, 'embed', theme);
  }
}

function createStaging(
  width: number,
  sourceTheme: ResolvedTheme,
): { staging: HTMLDivElement; frame: HTMLDivElement } {
  const background = getThemeBackground(sourceTheme);
  const foreground = sourceTheme === 'dark' ? '#ffffff' : '#000000';
  const staging = document.createElement('div');
  staging.setAttribute('data-fly-card-staging', '');
  staging.setAttribute('data-theme', sourceTheme);
  staging.classList.toggle('dark-theme', sourceTheme === 'dark');
  staging.classList.toggle('light-theme', sourceTheme === 'light');
  const style = staging.style;
  style.setProperty('position', 'fixed', 'important');
  style.setProperty('left', '-99999px', 'important');
  style.setProperty('top', '0', 'important');
  style.setProperty('width', `${width}px`, 'important');
  style.setProperty('max-width', 'none', 'important');
  style.setProperty('height', 'auto', 'important');
  style.setProperty('margin', '0', 'important');
  style.setProperty('padding', '0', 'important');
  style.setProperty('border', '0', 'important');
  style.setProperty('background', background, 'important');
  style.setProperty('color', foreground, 'important');
  style.setProperty('color-scheme', sourceTheme, 'important');
  style.setProperty('pointer-events', 'none', 'important');
  style.setProperty('z-index', '-2147483647', 'important');
  style.setProperty('overflow', 'visible', 'important');

  const frame = document.createElement('div');
  frame.setAttribute('data-fly-card-frame', '');
  frame.style.cssText =
    `width:${width}px;max-width:none;margin:0;padding:0;border:0;border-radius:0;` +
    `box-shadow:none;background:${background};color:${foreground};display:flow-root;box-sizing:border-box;`;

  const disableMotion = document.createElement('style');
  disableMotion.textContent =
    '[data-fly-card-staging] *, [data-fly-card-staging] *::before, [data-fly-card-staging] *::after { animation: none !important; transition: none !important; }';

  staging.appendChild(disableMotion);
  staging.appendChild(frame);
  document.body.appendChild(staging);
  return { staging, frame };
}

async function capturePrimary(
  root: Element,
  adapter: SiteAdapter,
  options: CaptureOptions,
): Promise<CaptureResult> {
  const width = Math.max(1, Math.round(options.width));
  const scale = Math.min(Math.max(options.scale || 1, 1), 4);
  const warnings: string[] = [];
  const cache = createResourceCache();
  const pageTheme = detectPageTheme();
  const targetTheme = resolveOutputTheme(options.theme ?? 'auto', pageTheme);
  const targetBackground = getThemeBackground(targetTheme);

  // Capture metadata and DOM before the first await so X's virtual list cannot recycle them.
  const meta: PostMeta = adapter.collectMeta(root);
  const originalElements: Element[] = [root, ...Array.from(root.querySelectorAll('*'))];
  const clone = root.cloneNode(true) as Element;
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

  let defsContainer = resolveSvgReferences(clone, document);
  const { staging, frame } = createStaging(width, pageTheme);

  try {
    frame.appendChild(clone);

    try {
      await Promise.race([document.fonts.ready, sleep(3000)]);
    } catch {
      // Continue with whatever fonts are available; embedded @font-face is authoritative.
    }

    await prepareImages(clone, width * scale, scale, cache, warnings);
    void frame.offsetHeight;

    const stagedImages = Array.from(staging.querySelectorAll<HTMLImageElement>('img')).filter(
      (img) => !isMediaHidden(img),
    );
    await Promise.all(stagedImages.map((img) => waitForImageDecode(img)));
    void frame.offsetHeight;

    materializePseudoElements(clone, staging);

    const snapshot = snapshotComputedStyles(clone, pageTheme, targetTheme);
    await applySnapshots(snapshot, cache, warnings);
    defsContainer = inlineReferencedDefs(clone, document, defsContainer);

    await degradeMediaElements(clone, originalByClone, cache, warnings, targetTheme);

    void frame.offsetHeight;
    const frameRect = frame.getBoundingClientRect();
    const cloneRect = clone.getBoundingClientRect();
    let finalHeight = frameRect.height;
    if (!Number.isFinite(finalHeight) || finalHeight <= 0) finalHeight = cloneRect.height;
    if (!Number.isFinite(finalHeight) || finalHeight <= 0) finalHeight = 1;

    const fontCss = await buildEmbeddedFontCss(
      snapshot.usedTextStyles,
      snapshot.textCodePoints,
      fontCache,
      warnings,
    );

    frame.removeChild(clone);
    const wrapper = document.createElement('div');
    wrapper.setAttribute('data-fly-card-root', '');
    wrapper.style.cssText =
      `width:${width}px;height:${finalHeight}px;margin:0;padding:0;border:0;border-radius:0;` +
      `box-shadow:none;background-color:${targetBackground};` +
      `color:${targetTheme === 'dark' ? '#ffffff' : '#000000'};overflow:hidden;` +
      'position:relative;display:flow-root;box-sizing:border-box;';
    if (fontCss) {
      const styleEl = document.createElement('style');
      styleEl.textContent = fontCss;
      wrapper.appendChild(styleEl);
    }
    if (defsContainer) wrapper.appendChild(defsContainer);
    wrapper.appendChild(clone);

    stripInvalidXmlChars(wrapper);
    const xhtml = new XMLSerializer().serializeToString(wrapper);
    const pixelWidth = Math.max(1, Math.round(width * scale));
    const pixelHeight = Math.max(1, Math.ceil(finalHeight * scale));
    const svgMarkup =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${pixelWidth}" height="${pixelHeight}" ` +
      `viewBox="0 0 ${width} ${finalHeight}" style="background:${targetBackground}">` +
      `<foreignObject x="0" y="0" width="${width}" height="${finalHeight}">${xhtml}</foreignObject>` +
      '</svg>';

    const canvas = await rasterizeSvgToCanvas(
      svgMarkup,
      pixelWidth,
      pixelHeight,
      targetBackground,
    );
    return {
      canvas,
      width,
      height: finalHeight,
      scale,
      theme: targetTheme,
      meta,
      warnings,
    };
  } finally {
    staging.remove();
  }
}

export async function capturePost(
  root: Element,
  adapter: SiteAdapter,
  options: CaptureOptions,
): Promise<CaptureResult> {
  try {
    return await capturePrimary(root, adapter, options);
  } catch (error) {
    const primaryMessage = describeCaptureError(error);
    if (options.fallbackEnabled === false) {
      throw new Error(primaryMessage);
    }
    try {
      const result = await runFallbackCapture(root, adapter, options);
      result.warnings.push(`主路线失败，已降级渲染：${primaryMessage}`);
      return result;
    } catch (fallbackError) {
      const fallbackMessage = describeCaptureError(fallbackError);
      throw new Error(`${primaryMessage}；降级渲染不可用：${fallbackMessage}`);
    }
  }
}
