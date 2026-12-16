import { toAbsoluteUrl } from '../shared/url';

export type ResourceCache = Map<string, Promise<string>>;
export type FontCache = Map<string, Promise<string | null>>;

const CSS_URL_RE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi;
const RESOURCE_TIMEOUT_MS = 10000;

async function fetchWithTimeout(url: string, timeoutMs = RESOURCE_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      mode: 'cors',
      credentials: 'omit',
      // <img> loads can populate a CORS-less cache entry that a later cors fetch reuses.
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
  }
}

export function createResourceCache(): ResourceCache {
  return new Map();
}

export function createFontCache(): FontCache {
  return new Map();
}

export function isInlinableUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:') || trimmed.startsWith('#')) return false;
  return true;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
    let part = '';
    for (let i = 0; i < chunk.length; i += 1) {
      part += String.fromCharCode(chunk[i] ?? 0);
    }
    binary += part;
  }
  return btoa(binary);
}

function inferMimeFromUrl(url: string, fallback: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.toLowerCase();
    if (path.endsWith('.woff2')) return 'font/woff2';
    if (path.endsWith('.woff')) return 'font/woff';
    if (path.endsWith('.ttf')) return 'font/ttf';
    if (path.endsWith('.otf')) return 'font/otf';
    if (path.endsWith('.png')) return 'image/png';
    if (path.endsWith('.jpg') || path.endsWith('.jpeg')) return 'image/jpeg';
    if (path.endsWith('.webp')) return 'image/webp';
    if (path.endsWith('.gif')) return 'image/gif';
    if (path.endsWith('.svg')) return 'image/svg+xml';
    const format = parsed.searchParams.get('format')?.toLowerCase();
    if (format === 'jpg' || format === 'jpeg') return 'image/jpeg';
    if (format === 'png') return 'image/png';
    if (format === 'webp') return 'image/webp';
    if (format === 'gif') return 'image/gif';
    if (format === 'svg') return 'image/svg+xml';
  } catch {
    return fallback;
  }
  return fallback;
}

async function blobToDataUrl(blob: Blob, urlHint: string): Promise<string> {
  let typedBlob = blob;
  if (!blob.type || blob.type === 'application/octet-stream') {
    const inferred = inferMimeFromUrl(urlHint, 'application/octet-stream');
    typedBlob = new Blob([blob], { type: inferred });
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(`FileReader failed for ${urlHint}`));
    reader.readAsDataURL(typedBlob);
  });
}

async function imageUrlToDataUrl(url: string): Promise<string> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(`Image load timeout: ${url}`)), RESOURCE_TIMEOUT_MS);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve();
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error(`Image load failed: ${url}`));
    };
    img.src = url;
  });
  if (!img.naturalWidth || !img.naturalHeight) {
    throw new Error(`Image has no intrinsic size: ${url}`);
  }
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.drawImage(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export async function fetchAsDataUrl(
  rawUrl: string,
  cache: ResourceCache,
  warnings: string[],
): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) return rawUrl;
  if (trimmed.startsWith('data:')) return trimmed;

  const absolute = toAbsoluteUrl(trimmed);
  const cached = cache.get(absolute);
  if (cached) return cached;

  const pending = (async (): Promise<string> => {
    try {
      const response = await fetchWithTimeout(absolute);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      return await blobToDataUrl(blob, absolute);
    } catch {
      try {
        return await imageUrlToDataUrl(absolute);
      } catch {
        warnings.push(`资源加载失败：${absolute}`);
        return absolute;
      }
    }
  })();

  cache.set(absolute, pending);
  return pending;
}

export async function fetchAsFontDataUrl(
  rawUrl: string,
  formatHint: string | null,
  cache: FontCache,
  warnings: string[],
): Promise<string | null> {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:')) return trimmed;

  const absolute = toAbsoluteUrl(trimmed);
  const cached = cache.get(absolute);
  if (cached) return cached;

  const pending = (async (): Promise<string | null> => {
    try {
      const response = await fetchWithTimeout(absolute);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = await response.arrayBuffer();
      const normalizedFormat = (formatHint ?? '').toLowerCase();
      const mime =
        normalizedFormat.startsWith('woff2') || absolute.includes('.woff2')
          ? 'font/woff2'
          : normalizedFormat.startsWith('woff') || absolute.includes('.woff')
            ? 'font/woff'
            : normalizedFormat.startsWith('ttf') || absolute.includes('.ttf')
              ? 'font/ttf'
              : normalizedFormat.startsWith('otf') || absolute.includes('.otf')
                ? 'font/otf'
                : 'font/woff2';
      return `data:${mime};base64,${bytesToBase64(new Uint8Array(buffer))}`;
    } catch {
      warnings.push(`字体加载失败：${absolute}`);
      return null;
    }
  })();

  cache.set(absolute, pending);
  return pending;
}

export function collectCssUrls(value: string): string[] {
  if (!value || !value.includes('url(')) return [];
  const urls = new Set<string>();
  CSS_URL_RE.lastIndex = 0;
  let match: RegExpExecArray | null = CSS_URL_RE.exec(value);
  while (match) {
    const raw = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (isInlinableUrl(raw)) urls.add(raw);
    match = CSS_URL_RE.exec(value);
  }
  return Array.from(urls);
}

export async function replaceCssUrls(
  value: string,
  cache: ResourceCache,
  warnings: string[],
): Promise<string> {
  if (!value || !value.includes('url(')) return value;
  CSS_URL_RE.lastIndex = 0;
  const matches = Array.from(value.matchAll(CSS_URL_RE));
  if (!matches.length) return value;

  let output = '';
  let lastIndex = 0;
  for (const match of matches) {
    const index = match.index ?? 0;
    output += value.slice(lastIndex, index);
    const raw = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (isInlinableUrl(raw)) {
      const dataUrl = await fetchAsDataUrl(raw, cache, warnings);
      output += `url("${dataUrl.replace(/"/g, '%22')}")`;
    } else {
      output += match[0];
    }
    lastIndex = index + match[0].length;
  }
  output += value.slice(lastIndex);
  return output;
}
