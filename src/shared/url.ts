export interface ImageCandidate {
  url: string;
  width: number | null;
  density: number | null;
}

const BASE_URL = 'https://x.com/';

function getBaseUrl(): string {
  return typeof location !== 'undefined' && location.href ? location.href : BASE_URL;
}

export function upgradeXImageUrl(url: string): string {
  if (!url) return url;
  try {
    const parsed = new URL(url, getBaseUrl());
    if (parsed.hostname === 'pbs.twimg.com' && parsed.searchParams.get('name') === 'small') {
      parsed.searchParams.set('name', 'large');
    }
    return parsed.href;
  } catch {
    return url;
  }
}

export function parseSrcset(srcset: string): ImageCandidate[] {
  const candidates: ImageCandidate[] = [];
  for (const raw of srcset.split(',')) {
    const entry = raw.trim();
    if (!entry) continue;
    const parts = entry.split(/\s+/);
    const url = parts[0];
    if (!url) continue;
    const descriptor = parts[1] ?? '';
    let width: number | null = null;
    let density: number | null = null;
    if (/^\d+(?:\.\d+)?w$/i.test(descriptor)) {
      width = Number.parseFloat(descriptor);
    } else if (/^\d+(?:\.\d+)?x$/i.test(descriptor)) {
      density = Number.parseFloat(descriptor);
    }
    candidates.push({ url, width, density });
  }
  return candidates;
}

function pickByWidth(candidates: ImageCandidate[], targetWidthPx: number): ImageCandidate | null {
  const withWidth = candidates.filter((candidate) => candidate.width !== null);
  if (!withWidth.length) return null;
  const sorted = [...withWidth].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  const enough = sorted.find((candidate) => (candidate.width ?? 0) >= targetWidthPx);
  return enough ?? sorted[sorted.length - 1] ?? null;
}

function pickByDensity(candidates: ImageCandidate[], scale: number): ImageCandidate | null {
  const withDensity = candidates.filter((candidate) => candidate.density !== null);
  if (!withDensity.length) return null;
  const sorted = [...withDensity].sort((a, b) => (a.density ?? 0) - (b.density ?? 0));
  const enough = sorted.find((candidate) => (candidate.density ?? 0) >= scale);
  return enough ?? sorted[sorted.length - 1] ?? null;
}

export function chooseImageUrl(
  img: HTMLImageElement,
  targetWidthPx: number,
  scale: number,
): string {
  const srcset = img.getAttribute('srcset') ?? '';
  const candidates = parseSrcset(srcset);
  if (candidates.length) {
    const byWidth = pickByWidth(candidates, targetWidthPx);
    if (byWidth) {
      // A width-aware srcset already picked the right size; only upgrade when it is still too small.
      return byWidth.width !== null && byWidth.width < targetWidthPx
        ? upgradeXImageUrl(byWidth.url)
        : byWidth.url;
    }
    const byDensity = pickByDensity(candidates, scale);
    if (byDensity) return upgradeXImageUrl(byDensity.url);
  }
  const src = img.getAttribute('src') ?? '';
  return upgradeXImageUrl(src);
}

export function chooseLargestImageUrl(img: HTMLImageElement): string {
  const srcset = img.getAttribute('srcset') ?? '';
  const candidates = parseSrcset(srcset);
  if (candidates.length) {
    const withWidth = candidates.filter((candidate) => candidate.width !== null);
    if (withWidth.length) {
      withWidth.sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
      return upgradeXImageUrl(withWidth[0]?.url ?? '');
    }
    const withDensity = candidates.filter((candidate) => candidate.density !== null);
    if (withDensity.length) {
      withDensity.sort((a, b) => (b.density ?? 0) - (a.density ?? 0));
      return upgradeXImageUrl(withDensity[0]?.url ?? '');
    }
    return upgradeXImageUrl(candidates[0]?.url ?? '');
  }
  return upgradeXImageUrl(img.getAttribute('src') ?? '');
}

export function extractStatusId(value: string | null): string | null {
  if (!value) return null;
  const match = /\/status(?:es)?\/(\d+)/i.exec(value);
  return match?.[1] ?? null;
}

export function toAbsoluteUrl(value: string): string {
  try {
    return new URL(value, getBaseUrl()).href;
  } catch {
    return value;
  }
}
