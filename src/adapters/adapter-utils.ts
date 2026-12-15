import { isElement, normalizeWhitespace, parsePx, queryAll } from '../shared/dom';
import { chooseLargestImageUrl, toAbsoluteUrl } from '../shared/url';

const LAZY_IMAGE_ATTRS = [
  'data-original',
  'data-src',
  'data-lazy-src',
  'data-large',
  'data-url',
] as const;

const PLACEHOLDER_IMAGE_RE = /^data:image\/(?:gif|svg\+xml)/i;

export function getText(el: Element | null | undefined): string {
  return normalizeWhitespace(el?.textContent ?? '');
}

export function parseDimension(value: string | null | undefined): number | null {
  if (!value) return null;
  const px = parsePx(value);
  if (px !== null && px > 0) return px;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function normalizeUrl(value: string | null | undefined): string {
  if (!value) return '';
  const cleaned = value
    .replace(/\\\//g, '/')
    .replace(/&amp;/g, '&')
    .trim();
  if (!cleaned) return '';
  const embedded = /(?:https?:)?\/\/[^\s)"']+/i.exec(cleaned);
  const candidate = embedded ? embedded[0] : cleaned;
  if (!/^(?:https?:|data:|blob:|\/\/|\/)/i.test(candidate)) return '';
  return toAbsoluteUrl(candidate);
}

export function normalizeImageUrl(value: string | null | undefined): string {
  const url = normalizeUrl(value);
  if (!url || PLACEHOLDER_IMAGE_RE.test(url)) return '';
  return url;
}

export function readImageUrl(img: HTMLImageElement): string {
  for (const attr of LAZY_IMAGE_ATTRS) {
    const url = normalizeImageUrl(img.getAttribute(attr));
    if (url) return url;
  }
  const largest = normalizeImageUrl(chooseLargestImageUrl(img));
  if (largest) return largest;
  return normalizeImageUrl(img.currentSrc || img.getAttribute('src') || '');
}

export function readBackgroundImageUrl(el: Element): string {
  const style = el instanceof HTMLElement ? el.style.backgroundImage : '';
  const match = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/i.exec(style);
  return normalizeImageUrl(match?.[1] ?? match?.[2] ?? match?.[3] ?? '');
}

export function readVideoUrl(video: HTMLVideoElement): string {
  const sources = [
    video.currentSrc,
    video.getAttribute('src'),
    ...Array.from(video.querySelectorAll('source')).map((source) => source.getAttribute('src')),
  ];
  for (const raw of sources) {
    const url = normalizeUrl(raw);
    if (url && /^(?:https?:|blob:)/i.test(url)) return url;
  }
  return normalizeImageUrl(video.getAttribute('poster'));
}

export function isOwnedByRoot(
  el: Element,
  root: Element,
  isNestedRoot: (node: Element) => boolean,
): boolean {
  let node: Element | null = el;
  while (node) {
    if (node === root) return true;
    if (isNestedRoot(node)) return false;
    node = node.parentElement;
  }
  return false;
}

export function queryOwn<T extends Element = Element>(
  root: Element,
  selectors: readonly string[],
  isNestedRoot: (node: Element) => boolean,
  predicate?: (el: T) => boolean,
): T | null {
  for (const selector of selectors) {
    for (const el of root.querySelectorAll<T>(selector)) {
      if (!isOwnedByRoot(el, root, isNestedRoot)) continue;
      if (predicate && !predicate(el)) continue;
      return el;
    }
  }
  return null;
}

export function queryAllOwn<T extends Element = Element>(
  root: Element,
  selectors: readonly string[],
  isNestedRoot: (node: Element) => boolean,
  predicate?: (el: T) => boolean,
): T[] {
  return queryAll<T>(root, selectors).filter(
    (el) => isOwnedByRoot(el, root, isNestedRoot) && (!predicate || predicate(el)),
  );
}

export function closestAny(el: Element, selectors: readonly string[]): Element | null {
  for (const selector of selectors) {
    const found = el.closest(selector);
    if (found) return found;
  }
  return null;
}

export function hydrateLazyImages(clone: Element): void {
  for (const img of Array.from(clone.querySelectorAll<HTMLImageElement>('img'))) {
    const currentSrc = img.getAttribute('src') ?? '';
    if (!currentSrc || PLACEHOLDER_IMAGE_RE.test(currentSrc)) {
      for (const attr of LAZY_IMAGE_ATTRS) {
        const lazy = img.getAttribute(attr);
        if (lazy && !PLACEHOLDER_IMAGE_RE.test(lazy)) {
          img.setAttribute('src', lazy);
          break;
        }
      }
    }
    if (PLACEHOLDER_IMAGE_RE.test(img.getAttribute('src') ?? '')) {
      img.removeAttribute('src');
    }
    const lazySrcset =
      img.getAttribute('data-srcset') || img.getAttribute('data-lazy-srcset') || '';
    if (lazySrcset) img.setAttribute('srcset', lazySrcset);
    if (/data:image\//i.test(img.getAttribute('srcset') ?? '')) {
      img.removeAttribute('srcset');
    }
  }
}

const BASE_REMOVE_SELECTORS = [
  'script',
  'style',
  'link',
  'noscript',
  'template',
  '[role="tooltip"]',
  '[role="menu"]',
  '[role="listbox"]',
  '[aria-live]',
] as const;

export function sanitizeCommon(
  clone: Node,
  extraRemovalSelectors: readonly string[] = [],
): void {
  if (!isElement(clone)) return;
  const selector = [...BASE_REMOVE_SELECTORS, ...extraRemovalSelectors]
    .filter(Boolean)
    .join(',');
  if (selector) {
    for (const el of Array.from(clone.querySelectorAll(selector))) {
      el.remove();
    }
  }

  for (const el of [clone, ...Array.from(clone.querySelectorAll('*'))]) {
    for (const attr of ['contenteditable', 'tabindex', 'draggable', 'autofocus']) {
      if (el.hasAttribute(attr)) el.removeAttribute(attr);
    }
    for (const attr of Array.from(el.attributes)) {
      if (attr.name.toLowerCase().startsWith('on')) el.removeAttribute(attr.name);
    }
  }

  hydrateLazyImages(clone);
}
