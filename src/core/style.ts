import type { UsedTextStyle } from './fonts';
import {
  HTML_NS,
  SVG_NS,
  walkElements,
  walkTextNodes,
} from '../shared/dom';
import {
  collectCssUrls,
  fetchAsDataUrl,
  replaceCssUrls,
  type ResourceCache,
} from './resources';
import { isMediaHidden } from './media-selection';

export interface StyleSnapshotEntry {
  el: HTMLElement | SVGElement;
  styles: Map<string, string>;
}

export interface StyleSnapshot {
  entries: StyleSnapshotEntry[];
  usedTextStyles: UsedTextStyle[];
  textCodePoints: Set<number>;
}

const HTML_PROPERTIES = [
  'display',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'inset',
  'inset-block',
  'inset-inline',
  'inset-block-start',
  'inset-block-end',
  'inset-inline-start',
  'inset-inline-end',
  'box-sizing',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'aspect-ratio',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'margin-block-start',
  'margin-block-end',
  'margin-inline-start',
  'margin-inline-end',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'padding-block-start',
  'padding-block-end',
  'padding-inline-start',
  'padding-inline-end',
  'overflow',
  'overflow-x',
  'overflow-y',
  'overflow-wrap',
  'word-break',
  'flex-direction',
  'flex-wrap',
  'flex-grow',
  'flex-shrink',
  'flex-basis',
  'flex',
  'order',
  'justify-content',
  'justify-items',
  'justify-self',
  'align-content',
  'align-items',
  'align-self',
  'place-content',
  'place-items',
  'place-self',
  'row-gap',
  'column-gap',
  'gap',
  'grid-template-columns',
  'grid-template-rows',
  'grid-template-areas',
  'grid-auto-columns',
  'grid-auto-rows',
  'grid-auto-flow',
  'grid-column-start',
  'grid-column-end',
  'grid-row-start',
  'grid-row-end',
  'grid-area',
  'float',
  'clear',
  'vertical-align',
  'z-index',
  'isolation',
  'columns',
  'column-count',
  'column-width',
  'break-inside',
  'table-layout',
  'border-collapse',
  'border-spacing',
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'font-variant-caps',
  'font-variant-ligatures',
  'font-variant-numeric',
  'font-feature-settings',
  'font-variation-settings',
  'font-stretch',
  'font-kerning',
  'font-optical-sizing',
  'font-synthesis',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-align',
  'text-align-last',
  'text-indent',
  'text-transform',
  'text-decoration',
  'text-decoration-line',
  'text-decoration-style',
  'text-decoration-color',
  'text-decoration-thickness',
  'text-underline-offset',
  'text-overflow',
  'text-shadow',
  'white-space',
  'white-space-collapse',
  'text-wrap',
  'text-wrap-mode',
  'text-wrap-style',
  'direction',
  'unicode-bidi',
  'writing-mode',
  'hyphens',
  'tab-size',
  '-webkit-line-clamp',
  '-webkit-text-fill-color',
  '-webkit-text-stroke-color',
  '-webkit-text-stroke-width',
  '-webkit-font-smoothing',
  '-webkit-box-orient',
  '-webkit-box-pack',
  '-webkit-box-align',
  '-webkit-box-flex',
  'background-color',
  'background-image',
  'background-position',
  'background-size',
  'background-repeat',
  'background-origin',
  'background-clip',
  'background-attachment',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'border-top-style',
  'border-right-style',
  'border-bottom-style',
  'border-left-style',
  'border-top-color',
  'border-right-color',
  'border-bottom-color',
  'border-left-color',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-left-radius',
  'border-bottom-right-radius',
  'border-image-source',
  'border-image-slice',
  'border-image-width',
  'border-image-outset',
  'border-image-repeat',
  'outline-width',
  'outline-style',
  'outline-color',
  'outline-offset',
  'box-shadow',
  'opacity',
  'visibility',
  'mix-blend-mode',
  'filter',
  'backdrop-filter',
  'clip-path',
  'clip',
  'mask-image',
  'mask-position',
  'mask-size',
  'mask-repeat',
  'mask-origin',
  'mask-clip',
  'mask-mode',
  'mask-composite',
  '-webkit-mask-image',
  '-webkit-mask-position',
  '-webkit-mask-size',
  '-webkit-mask-repeat',
  '-webkit-mask-origin',
  '-webkit-mask-clip',
  '-webkit-mask-composite',
  'transform',
  'transform-origin',
  'transform-style',
  'perspective',
  'perspective-origin',
  'translate',
  'rotate',
  'scale',
  'backface-visibility',
  'object-fit',
  'object-position',
  'image-rendering',
  'list-style-type',
  'list-style-position',
  'list-style-image',
] as const;

const SVG_PROPERTIES = [
  'display',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'inset',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'overflow',
  'overflow-x',
  'overflow-y',
  'box-sizing',
  'vertical-align',
  'z-index',
  'color',
  'opacity',
  'visibility',
  'transform',
  'transform-origin',
  'transform-box',
  'transform-style',
  'filter',
  'clip-path',
  'clip',
  'mask',
  'mask-image',
  'mask-position',
  'mask-size',
  'mask-repeat',
  'mix-blend-mode',
  'isolation',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'paint-order',
  'stop-color',
  'stop-opacity',
  'vector-effect',
  'shape-rendering',
  'text-rendering',
  'image-rendering',
  'color-interpolation',
  'color-interpolation-filters',
  'clip-rule',
  'marker-start',
  'marker-mid',
  'marker-end',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'font-feature-settings',
  'font-variation-settings',
  'font-stretch',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'baseline-shift',
  'text-decoration',
  'text-decoration-line',
  'text-decoration-style',
  'text-decoration-color',
  'white-space',
  'direction',
  'writing-mode',
] as const;

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const SHIMMER_RE = /shimmer|skeleton/i;
const PSEUDO_SUPPRESS_STYLE_ATTR = 'data-fly-card-pseudo-suppress';

interface ParsedColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

const LIGHT_TEXT_TO_DARK: Record<string, string> = {
  '15,20,25': '231,233,234',
  '83,100,113': '139,152,165',
  '207,217,222': '255,255,255',
  '239,243,244': '231,233,234',
  '40,47,60': '231,233,234',
  '51,51,51': '231,233,234',
  '60,110,158': '138,180,248',
  '80,125,175': '138,180,248',
  '135,144,154': '139,152,165',
  '147,147,147': '139,152,165',
  '153,153,153': '139,152,165',
};

const LIGHT_BG_TO_DARK: Record<string, string> = {
  '255,255,255': '0,0,0',
  '239,243,244': '22,24,28',
  '230,230,230': '22,24,28',
  '247,247,247': '22,24,28',
  '247,249,249': '22,24,28',
};

function parseColor(value: string): ParsedColor | null {
  const trimmed = value.trim();
  const rgbMatch = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(
    trimmed,
  );
  if (rgbMatch) {
    return {
      r: Math.round(Number.parseFloat(rgbMatch[1] ?? '0')),
      g: Math.round(Number.parseFloat(rgbMatch[2] ?? '0')),
      b: Math.round(Number.parseFloat(rgbMatch[3] ?? '0')),
      a: rgbMatch[4] !== undefined ? Number.parseFloat(rgbMatch[4]) : 1,
    };
  }
  const srgbMatch = /^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)$/i.exec(
    trimmed,
  );
  if (srgbMatch) {
    return {
      r: Math.round(Number.parseFloat(srgbMatch[1] ?? '0') * 255),
      g: Math.round(Number.parseFloat(srgbMatch[2] ?? '0') * 255),
      b: Math.round(Number.parseFloat(srgbMatch[3] ?? '0') * 255),
      a: srgbMatch[4] !== undefined ? Number.parseFloat(srgbMatch[4]) : 1,
    };
  }
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(trimmed);
  if (hexMatch) {
    const hex = hexMatch[1] ?? '';
    if (hex.length === 3) {
      return {
        r: Number.parseInt(hex[0]! + hex[0]!, 16),
        g: Number.parseInt(hex[1]! + hex[1]!, 16),
        b: Number.parseInt(hex[2]! + hex[2]!, 16),
        a: 1,
      };
    }
    return {
      r: Number.parseInt(hex.slice(0, 2), 16),
      g: Number.parseInt(hex.slice(2, 4), 16),
      b: Number.parseInt(hex.slice(4, 6), 16),
      a: 1,
    };
  }
  return null;
}

function luminance(color: ParsedColor): number {
  return (0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b) / 255;
}

export function detectLightPageTheme(): boolean {
  const root = document.documentElement;
  const body = document.body;
  const attr = root.getAttribute('data-theme') ?? body?.getAttribute('data-theme') ?? '';
  if (attr === 'dark') return false;
  if (attr === 'light') return true;
  if (
    root.classList.contains('dark') ||
    root.classList.contains('dark-theme') ||
    body?.classList.contains('dark') ||
    body?.classList.contains('dark-theme')
  ) {
    return false;
  }
  for (const el of [body, root]) {
    if (!el) continue;
    const parsed = parseColor(getComputedStyle(el).backgroundColor);
    if (parsed && parsed.a > 0.1) return luminance(parsed) > 0.5;
  }
  return !window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function mapColorForDarkTheme(prop: string, value: string): string {
  const parsed = parseColor(value);
  if (!parsed) return value;
  const key = `${parsed.r},${parsed.g},${parsed.b}`;
  const isBackground = prop.startsWith('background');
  const isBorder = prop.startsWith('border') || prop === 'outline-color';
  if (isBackground) {
    const mapped = LIGHT_BG_TO_DARK[key];
    if (!mapped) return value;
    const [r, g, b] = mapped.split(',').map(Number);
    return parsed.a < 1
      ? `rgba(${r}, ${g}, ${b}, ${parsed.a})`
      : `rgb(${r}, ${g}, ${b})`;
  }
  if (isBorder && (key === '207,217,222' || key === '230,230,230')) {
    return `rgba(255, 255, 255, ${parsed.a < 1 ? parsed.a : 0.15})`;
  }
  const mapped = LIGHT_TEXT_TO_DARK[key];
  if (!mapped) return value;
  const [r, g, b] = mapped.split(',').map(Number);
  return parsed.a < 1
    ? `rgba(${r}, ${g}, ${b}, ${parsed.a})`
    : `rgb(${r}, ${g}, ${b})`;
}

function isColorProperty(prop: string): boolean {
  return (
    prop === 'color' ||
    prop === 'fill' ||
    prop === 'stroke' ||
    prop === 'stop-color' ||
    prop === 'background-color' ||
    prop === 'outline-color' ||
    prop === 'text-decoration-color' ||
    prop === '-webkit-text-fill-color' ||
    prop === '-webkit-text-stroke-color' ||
    prop.startsWith('border-')
  );
}

function unescapeCssString(value: string): string {
  return value
    .replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, hex: string) => {
      const codePoint = Number.parseInt(hex, 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : '';
    })
    .replace(/\\(.)/g, '$1');
}

function parsePseudoContent(
  content: string,
  el: Element,
): { text: string; url: string | null } {
  let text = '';
  let url: string | null = null;
  const stringRe = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g;
  let match: RegExpExecArray | null = stringRe.exec(content);
  while (match) {
    const raw = match[1] ?? match[2] ?? '';
    text += unescapeCssString(raw);
    match = stringRe.exec(content);
  }
  const urlMatch = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/i.exec(content);
  if (urlMatch) {
    url = (urlMatch[1] ?? urlMatch[2] ?? urlMatch[3] ?? '').trim() || null;
  }
  if (!text) {
    const attrRe = /attr\(\s*([A-Za-z0-9_:-]+)/g;
    let attrMatch: RegExpExecArray | null = attrRe.exec(content);
    while (attrMatch) {
      const name = attrMatch[1];
      if (name) text += el.getAttribute(name) ?? '';
      attrMatch = attrRe.exec(content);
    }
  }
  return { text, url };
}

function hasPseudoVisual(
  cs: CSSStyleDeclaration,
  parsed: { text: string; url: string | null },
): boolean {
  if (parsed.text.trim().length > 0 || parsed.url) return true;
  if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
  if (
    cs.backgroundColor &&
    cs.backgroundColor !== 'transparent' &&
    cs.backgroundColor !== 'rgba(0, 0, 0, 0)'
  ) {
    return true;
  }
  if (cs.maskImage && cs.maskImage !== 'none') return true;
  const webkitMask = cs.getPropertyValue('-webkit-mask-image');
  if (webkitMask && webkitMask !== 'none') return true;
  if (cs.boxShadow && cs.boxShadow !== 'none') return true;
  for (const side of ['border-top', 'border-right', 'border-bottom', 'border-left']) {
    const width = Number.parseFloat(cs.getPropertyValue(`${side}-width`));
    const style = cs.getPropertyValue(`${side}-style`);
    if (Number.isFinite(width) && width > 0 && style !== 'none') return true;
  }
  return false;
}

function copyComputedStyleToElement(
  cs: CSSStyleDeclaration,
  target: HTMLElement,
  properties: readonly string[],
): void {
  for (const prop of properties) {
    const value = cs.getPropertyValue(prop);
    if (value) target.style.setProperty(prop, value);
  }
}

export function materializePseudoElements(root: Element, staging: HTMLElement): void {
  for (const el of walkElements(root)) {
    if (el.namespaceURI !== HTML_NS) continue;
    if (isMediaHidden(el)) continue;
    if (el.hasAttribute('data-fly-card-pseudo')) continue;
    if (VOID_TAGS.has(el.tagName.toLowerCase())) continue;
    const className =
      typeof el.className === 'string' ? el.className : (el.getAttribute('class') ?? '');

    for (const pseudo of ['::before', '::after'] as const) {
      const cs = getComputedStyle(el, pseudo);
      if (!cs) continue;
      const content = cs.content;
      if (!content || content === 'none' || content === 'normal') continue;
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const opacity = Number.parseFloat(cs.opacity);
      if (Number.isFinite(opacity) && opacity <= 0.01) continue;
      if (SHIMMER_RE.test(className) || SHIMMER_RE.test(cs.animationName)) continue;

      const parsed = parsePseudoContent(content, el);
      if (!hasPseudoVisual(cs, parsed)) continue;

      const span = document.createElement('span');
      span.setAttribute('data-fly-card-pseudo', pseudo.slice(2));
      if (parsed.text) span.textContent = parsed.text;
      copyComputedStyleToElement(cs, span, HTML_PROPERTIES);
      span.style.setProperty('pointer-events', 'none');
      if (parsed.url) span.style.setProperty('background-image', `url("${parsed.url}")`);
      if (pseudo === '::before') el.insertBefore(span, el.firstChild);
      else el.appendChild(span);
    }
  }

  const suppress = document.createElement('style');
  suppress.setAttribute(PSEUDO_SUPPRESS_STYLE_ATTR, '');
  suppress.textContent = `[data-fly-card-staging] *::before, [data-fly-card-staging] *::after { content: none !important; display: none !important; }`;
  staging.appendChild(suppress);
  void staging.offsetHeight;
}

function parseFontWeight(value: string): number {
  const trimmed = value.trim().toLowerCase();
  if (trimmed === 'normal') return 400;
  if (trimmed === 'bold') return 700;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? parsed : 400;
}

export function snapshotComputedStyles(
  root: Element,
  isLightPage: boolean,
): StyleSnapshot {
  const entries: StyleSnapshotEntry[] = [];
  const usedTextStyles: UsedTextStyle[] = [];

  for (const el of walkElements(root)) {
    if (isMediaHidden(el)) continue;
    const styledEl = el as HTMLElement | SVGElement;
    const cs = getComputedStyle(el);
    const properties = el.namespaceURI === SVG_NS ? SVG_PROPERTIES : HTML_PROPERTIES;
    const styles = new Map<string, string>();
    for (const prop of properties) {
      let value = cs.getPropertyValue(prop);
      if (!value) continue;
      if (isLightPage && isColorProperty(prop)) {
        value = mapColorForDarkTheme(prop, value);
      }
      styles.set(prop, value);
    }
    entries.push({ el: styledEl, styles });

    const hasDirectText = Array.from(el.childNodes).some(
      (node) => node.nodeType === Node.TEXT_NODE && (node.nodeValue ?? '').trim().length > 0,
    );
    if (hasDirectText) {
      const fontFamily = styles.get('font-family') ?? cs.fontFamily;
      if (fontFamily) {
        usedTextStyles.push({
          fontFamily,
          fontWeight: parseFontWeight(styles.get('font-weight') ?? cs.fontWeight),
          fontStyle: styles.get('font-style') ?? cs.fontStyle ?? 'normal',
        });
      }
    }
  }

  const textCodePoints = new Set<number>();
  for (const textNode of walkTextNodes(root)) {
    const parent = textNode.parentElement;
    if (parent && isMediaHidden(parent)) continue;
    const text = textNode.nodeValue ?? '';
    for (const char of text) {
      const codePoint = char.codePointAt(0);
      if (codePoint !== undefined) textCodePoints.add(codePoint);
    }
  }

  return { entries, usedTextStyles, textCodePoints };
}

export async function applySnapshots(
  snapshot: StyleSnapshot,
  cache: ResourceCache,
  warnings: string[],
): Promise<void> {
  const urls = new Set<string>();
  for (const entry of snapshot.entries) {
    for (const value of entry.styles.values()) {
      if (!value.includes('url(')) continue;
      for (const url of collectCssUrls(value)) urls.add(url);
    }
  }
  await Promise.all(Array.from(urls, (url) => fetchAsDataUrl(url, cache, warnings)));

  for (const entry of snapshot.entries) {
    for (const [prop, rawValue] of entry.styles) {
      const value = rawValue.includes('url(')
        ? await replaceCssUrls(rawValue, cache, warnings)
        : rawValue;
      entry.el.style.setProperty(prop, value);
    }
    entry.el.style.setProperty('animation', 'none');
    entry.el.style.setProperty('transition', 'none');
    if (entry.el.hasAttribute('data-fly-card-pseudo')) {
      entry.el.style.setProperty('pointer-events', 'none');
    }
  }
}
