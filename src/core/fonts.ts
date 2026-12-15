import { fetchAsFontDataUrl, type FontCache } from './resources';

export interface UsedTextStyle {
  fontFamily: string;
  fontWeight: number;
  fontStyle: string;
}

interface FontSrc {
  url: string;
  format: string | null;
}

interface ParsedFontFace {
  family: string;
  src: FontSrc[];
  weightMin: number;
  weightMax: number;
  weightRaw: string;
  style: string;
  unicodeRangeRaw: string | null;
  unicodeRanges: Array<[number, number]>;
}

const FONT_FACE_BLOCK_RE = /@font-face\s*\{([^{}]*)\}/gi;
const SRC_URL_RE =
  /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)(?:\s*format\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\))?/gi;

const cssTextCache = new Map<string, Promise<string>>();
let fontFacesPromise: Promise<ParsedFontFace[]> | null = null;
let fontFacesSheetSignature = '';

function stripQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function splitTopLevel(value: string, separator: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quote: string | null = null;
  let depth = 0;
  for (let i = 0; i < value.length; i += 1) {
    const char = value[i] ?? '';
    if (quote) {
      current += char;
      if (char === quote && value[i - 1] !== '\\') quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      current += char;
      continue;
    }
    if (char === '(') depth += 1;
    if (char === ')') depth = Math.max(0, depth - 1);
    if (char === separator && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
}

function parseDeclarations(body: string): Map<string, string> {
  const declarations = new Map<string, string>();
  for (const part of splitTopLevel(body, ';')) {
    const colon = part.indexOf(':');
    if (colon < 0) continue;
    const name = part.slice(0, colon).trim().toLowerCase();
    const value = part.slice(colon + 1).trim();
    if (name && value) declarations.set(name, value);
  }
  return declarations;
}

function parseSrc(value: string): FontSrc[] {
  const srcs: FontSrc[] = [];
  SRC_URL_RE.lastIndex = 0;
  let match: RegExpExecArray | null = SRC_URL_RE.exec(value);
  while (match) {
    const url = (match[1] ?? match[2] ?? match[3] ?? '').trim();
    const format = (match[4] ?? match[5] ?? match[6] ?? '').trim().toLowerCase() || null;
    if (url) srcs.push({ url, format });
    match = SRC_URL_RE.exec(value);
  }
  return srcs;
}

function parseWeight(value: string): { min: number; max: number; raw: string } {
  const raw = value.trim() || '400';
  const lower = raw.toLowerCase();
  if (lower === 'normal') return { min: 400, max: 400, raw };
  if (lower === 'bold') return { min: 700, max: 700, raw };
  const numbers = raw
    .split(/\s+/)
    .map((token) => Number.parseFloat(token))
    .filter((num) => Number.isFinite(num));
  if (!numbers.length) return { min: 400, max: 400, raw };
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  return { min, max, raw };
}

export function parseUnicodeRanges(value: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  for (const part of value.split(',')) {
    const token = part.trim();
    const match = /^u\+([0-9a-f?]+)(?:-([0-9a-f]+))?$/i.exec(token);
    if (!match) continue;
    const startRaw = match[1] ?? '';
    if (startRaw.includes('?')) {
      const start = Number.parseInt(startRaw.replace(/\?/g, '0'), 16);
      const end = Number.parseInt(startRaw.replace(/\?/g, 'F'), 16);
      if (Number.isFinite(start) && Number.isFinite(end)) ranges.push([start, end]);
      continue;
    }
    const start = Number.parseInt(startRaw, 16);
    const end = match[2] ? Number.parseInt(match[2], 16) : start;
    if (Number.isFinite(start) && Number.isFinite(end)) ranges.push([start, end]);
  }
  return ranges;
}

function faceFromDeclarations(declarations: Map<string, string>): ParsedFontFace | null {
  const family = stripQuotes(declarations.get('font-family') ?? '');
  const src = parseSrc(declarations.get('src') ?? '');
  if (!family || !src.length) return null;
  const weight = parseWeight(declarations.get('font-weight') ?? '400');
  const style = (declarations.get('font-style') ?? 'normal').trim().toLowerCase();
  const unicodeRangeRaw = declarations.get('unicode-range')?.trim() || null;
  const unicodeRanges = unicodeRangeRaw ? parseUnicodeRanges(unicodeRangeRaw) : [];
  return {
    family,
    src,
    weightMin: weight.min,
    weightMax: weight.max,
    weightRaw: weight.raw,
    style,
    unicodeRangeRaw,
    unicodeRanges,
  };
}

export function parseFontFaceCss(cssText: string): ParsedFontFace[] {
  const faces: ParsedFontFace[] = [];
  FONT_FACE_BLOCK_RE.lastIndex = 0;
  let match = FONT_FACE_BLOCK_RE.exec(cssText);
  while (match) {
    const face = faceFromDeclarations(parseDeclarations(match[1] ?? ''));
    if (face) faces.push(face);
    match = FONT_FACE_BLOCK_RE.exec(cssText);
  }
  return faces;
}

function isFontFaceRule(rule: CSSRule): rule is CSSFontFaceRule {
  if (typeof CSSFontFaceRule !== 'undefined' && rule instanceof CSSFontFaceRule) return true;
  return rule.constructor?.name === 'CSSFontFaceRule';
}

function parseFontFaceRule(rule: CSSFontFaceRule): ParsedFontFace | null {
  const declarations = new Map<string, string>();
  for (const prop of ['font-family', 'src', 'font-weight', 'font-style', 'unicode-range']) {
    const value = rule.style.getPropertyValue(prop);
    if (value) declarations.set(prop, value);
  }
  return faceFromDeclarations(declarations);
}

function fetchCssText(url: string): Promise<string> {
  const cached = cssTextCache.get(url);
  if (cached) return cached;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 10000);
  const pending = fetch(url, { mode: 'cors', credentials: 'omit', signal: controller.signal })
    .finally(() => window.clearTimeout(timer))
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    })
    .catch(() => '');
  cssTextCache.set(url, pending);
  return pending;
}

async function collectDocumentFontFaces(): Promise<ParsedFontFace[]> {
  const faces: ParsedFontFace[] = [];
  const processedSheets = new Set<string>();

  for (const styleEl of Array.from(document.querySelectorAll('style'))) {
    faces.push(...parseFontFaceCss(styleEl.textContent ?? ''));
  }

  const fetchAndParse = async (href: string): Promise<void> => {
    if (!href || processedSheets.has(href)) return;
    processedSheets.add(href);
    const text = await fetchCssText(href);
    if (text) faces.push(...parseFontFaceCss(text));
  };

  const pendingFetches: Array<Promise<void>> = [];
  for (const sheet of Array.from(document.styleSheets)) {
    const owner = sheet.ownerNode;
    if (owner && owner.nodeName.toLowerCase() === 'style') continue;
    const href = sheet.href ?? null;
    try {
      const rules = sheet.cssRules;
      if (href) processedSheets.add(href);
      for (const rule of Array.from(rules)) {
        if (isFontFaceRule(rule)) {
          const face = parseFontFaceRule(rule);
          if (face) faces.push(face);
        }
      }
    } catch {
      if (href) pendingFetches.push(fetchAndParse(href));
    }
  }

  for (const link of Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"][href]'))) {
    const href = link.href;
    if (href && !processedSheets.has(href)) {
      pendingFetches.push(fetchAndParse(href));
    }
  }

  await Promise.all(pendingFetches);

  const seen = new Set<string>();
  const unique: ParsedFontFace[] = [];
  for (const face of faces) {
    const key = `${face.family}|${face.weightRaw}|${face.style}|${face.unicodeRangeRaw ?? ''}|${face.src[0]?.url ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(face);
  }
  return unique;
}

export function loadDocumentFontFaces(): Promise<ParsedFontFace[]> {
  const links = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel~="stylesheet"][href]'))
    .map((link) => link.href)
    .join('|');
  const inlineCount = Array.from(document.querySelectorAll('style')).filter(
    (styleEl) => !styleEl.closest('[data-fly-card-staging]'),
  ).length;
  const signature = `${links}#${inlineCount}`;
  if (!fontFacesPromise || signature !== fontFacesSheetSignature) {
    fontFacesSheetSignature = signature;
    fontFacesPromise = collectDocumentFontFaces().then((faces) => {
      if (!faces.length) fontFacesPromise = null;
      return faces;
    });
  }
  return fontFacesPromise;
}

function parseFamilyList(value: string): string[] {
  return splitTopLevel(value, ',')
    .map((part) => stripQuotes(part))
    .filter(Boolean);
}

function fontContainsCodePoint(face: ParsedFontFace, codePoints: Set<number>): boolean {
  if (!face.unicodeRanges.length) return true;
  if (!codePoints.size) return false;
  for (const codePoint of codePoints) {
    for (const [start, end] of face.unicodeRanges) {
      if (codePoint >= start && codePoint <= end) return true;
    }
  }
  return false;
}

function quoteFontFamily(family: string): string {
  if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(family)) return family;
  return `"${family.replace(/"/g, '\\"')}"`;
}

function inferFormat(url: string, format: string | null): string | null {
  if (format) {
    if (format.startsWith('woff2')) return 'woff2';
    if (format.startsWith('woff')) return 'woff';
    if (format.startsWith('truetype')) return 'truetype';
    if (format.startsWith('opentype')) return 'opentype';
    return format;
  }
  if (url.includes('.woff2')) return 'woff2';
  if (url.includes('.woff')) return 'woff';
  if (url.includes('.ttf')) return 'truetype';
  if (url.includes('.otf')) return 'opentype';
  return null;
}

function pickFontSrc(srcs: FontSrc[]): FontSrc | null {
  if (!srcs.length) return null;
  const woff2 = srcs.find(
    (src) => src.format?.startsWith('woff2') || src.url.includes('.woff2'),
  );
  return woff2 ?? srcs[0] ?? null;
}

export async function buildEmbeddedFontCss(
  usedTextStyles: UsedTextStyle[],
  textCodePoints: Set<number>,
  fontCache: FontCache,
  warnings: string[],
): Promise<string> {
  if (!usedTextStyles.length || !textCodePoints.size) return '';

  const usage = new Map<string, { weights: Set<number>; styles: Set<string> }>();
  for (const style of usedTextStyles) {
    for (const family of parseFamilyList(style.fontFamily)) {
      const key = family.toLowerCase();
      let entry = usage.get(key);
      if (!entry) {
        entry = { weights: new Set(), styles: new Set() };
        usage.set(key, entry);
      }
      entry.weights.add(style.fontWeight);
      entry.styles.add(style.fontStyle.toLowerCase());
    }
  }

  const faces = await loadDocumentFontFaces();
  const candidatesByFamily = new Map<string, ParsedFontFace[]>();
  for (const face of faces) {
    const key = face.family.toLowerCase();
    if (!usage.has(key)) continue;
    if (!fontContainsCodePoint(face, textCodePoints)) continue;
    const entry = usage.get(key);
    if (entry && !entry.styles.has(face.style) && face.style !== 'normal') continue;
    const list = candidatesByFamily.get(key) ?? [];
    list.push(face);
    candidatesByFamily.set(key, list);
  }

  const selected = new Set<ParsedFontFace>();
  for (const [familyKey, entry] of usage) {
    const candidates = candidatesByFamily.get(familyKey);
    if (!candidates?.length) continue;
    for (const weight of entry.weights) {
      let matches = candidates.filter(
        (face) => weight >= face.weightMin && weight <= face.weightMax,
      );
      if (!matches.length) {
        let bestDistance = Number.POSITIVE_INFINITY;
        for (const face of candidates) {
          const distance =
            weight < face.weightMin
              ? face.weightMin - weight
              : weight > face.weightMax
                ? weight - face.weightMax
                : 0;
          if (distance < bestDistance) bestDistance = distance;
        }
        matches = candidates.filter((face) => {
          const distance =
            weight < face.weightMin
              ? face.weightMin - weight
              : weight > face.weightMax
                ? weight - face.weightMax
                : 0;
          return distance === bestDistance;
        });
      }
      for (const face of matches) selected.add(face);
    }
  }

  const rules: string[] = [];
  const fetched = new Set<string>();
  for (const face of selected) {
    const src = pickFontSrc(face.src);
    if (!src) continue;
    const key = `${face.family}|${face.weightRaw}|${face.style}|${src.url}|${face.unicodeRangeRaw ?? ''}`;
    if (fetched.has(key)) continue;
    fetched.add(key);

    const dataUrl = await fetchAsFontDataUrl(src.url, src.format, fontCache, warnings);
    if (!dataUrl) continue;
    const format = inferFormat(src.url, src.format);
    const formatPart = format ? ` format("${format}")` : '';
    const unicodePart = face.unicodeRangeRaw ? `;unicode-range:${face.unicodeRangeRaw}` : '';
    rules.push(
      `@font-face{font-family:${quoteFontFamily(face.family)};src:url("${dataUrl}")${formatPart};font-weight:${face.weightRaw};font-style:${face.style};font-display:block${unicodePart}}`,
    );
  }
  return rules.join('\n');
}
