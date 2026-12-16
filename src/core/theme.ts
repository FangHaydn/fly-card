import type { ResolvedTheme, ThemePreference } from '../shared/types';

export const DEFAULT_THEME: ThemePreference = 'auto';

export const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: 'auto', label: '跟随网站' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
  { value: 'system', label: '跟随系统' },
];

export const THEME_LABELS: Record<ThemePreference, string> = {
  auto: '跟随网站',
  light: '浅色',
  dark: '深色',
  system: '跟随系统',
};

export const THEME_BACKGROUNDS: Record<ResolvedTheme, string> = {
  dark: '#000000',
  light: '#ffffff',
};

export interface ParsedColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

interface HslColor {
  h: number;
  s: number;
  l: number;
}

type ColorRole = 'foreground' | 'background' | 'border';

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

const DARK_TEXT_TO_LIGHT: Record<string, string> = {
  '231,233,234': '15,20,25',
  '255,255,255': '15,20,25',
  '139,152,165': '83,100,113',
  '138,180,248': '60,110,158',
  '113,118,123': '83,100,113',
  '207,217,222': '83,100,113',
};

const DARK_BG_TO_LIGHT: Record<string, string> = {
  '0,0,0': '255,255,255',
  '22,24,28': '239,243,244',
  '21,32,43': '239,243,244',
  '30,32,36': '239,243,244',
  '17,17,17': '239,243,244',
  '10,10,10': '247,249,249',
};

const DARK_BORDER_TO_LIGHT: Record<string, string> = {
  '47,51,54': '207,217,222',
  '62,65,68': '207,217,222',
  '35,39,42': '207,217,222',
};

const LIGHT_BORDER_TO_DARK: Record<string, string> = {
  '207,217,222': '255,255,255,0.15',
  '230,230,230': '255,255,255,0.15',
};

export function isValidThemePreference(value: unknown): value is ThemePreference {
  return value === 'auto' || value === 'light' || value === 'dark' || value === 'system';
}

export function getThemeBackground(theme: ResolvedTheme): string {
  return THEME_BACKGROUNDS[theme];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function parseColor(value: string): ParsedColor | null {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed === 'none' || trimmed === 'inherit' || trimmed === 'initial') {
    return null;
  }
  if (trimmed === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

  const rgbMatch = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/.exec(
    trimmed,
  );
  if (rgbMatch) {
    const alpha = rgbMatch[4]?.endsWith('%')
      ? Number.parseFloat(rgbMatch[4]) / 100
      : rgbMatch[4] !== undefined
        ? Number.parseFloat(rgbMatch[4])
        : 1;
    return {
      r: Math.round(clamp(Number.parseFloat(rgbMatch[1] ?? '0'), 0, 255)),
      g: Math.round(clamp(Number.parseFloat(rgbMatch[2] ?? '0'), 0, 255)),
      b: Math.round(clamp(Number.parseFloat(rgbMatch[3] ?? '0'), 0, 255)),
      a: clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1),
    };
  }

  const srgbMatch = /^color\(\s*srgb\s+([\d.]+%?)\s+([\d.]+%?)\s+([\d.]+%?)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(
    trimmed,
  );
  if (srgbMatch) {
    const channel = (raw: string | undefined): number => {
      if (!raw) return 0;
      if (raw.endsWith('%')) return Number.parseFloat(raw) * 2.55;
      return Number.parseFloat(raw) * 255;
    };
    const alphaRaw = srgbMatch[4];
    const alpha = alphaRaw?.endsWith('%')
      ? Number.parseFloat(alphaRaw) / 100
      : alphaRaw !== undefined
        ? Number.parseFloat(alphaRaw)
        : 1;
    return {
      r: Math.round(clamp(channel(srgbMatch[1]), 0, 255)),
      g: Math.round(clamp(channel(srgbMatch[2]), 0, 255)),
      b: Math.round(clamp(channel(srgbMatch[3]), 0, 255)),
      a: clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1),
    };
  }

  const hexMatch = /^#([0-9a-f]{3,8})$/i.exec(trimmed);
  if (hexMatch) {
    const hex = hexMatch[1] ?? '';
    if (hex.length === 3 || hex.length === 4) {
      return {
        r: Number.parseInt(hex[0]! + hex[0]!, 16),
        g: Number.parseInt(hex[1]! + hex[1]!, 16),
        b: Number.parseInt(hex[2]! + hex[2]!, 16),
        a: hex.length === 4 ? Number.parseInt(hex[3]! + hex[3]!, 16) / 255 : 1,
      };
    }
    if (hex.length === 6 || hex.length === 8) {
      return {
        r: Number.parseInt(hex.slice(0, 2), 16),
        g: Number.parseInt(hex.slice(2, 4), 16),
        b: Number.parseInt(hex.slice(4, 6), 16),
        a: hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1,
      };
    }
  }

  const oklab = parseOklabFamily(trimmed);
  if (oklab) return oklab;

  return null;
}

function linearSrgbToByte(value: number): number {
  const encoded =
    value <= 0.0031308 ? 12.92 * value : 1.055 * Math.pow(Math.max(value, 0), 1 / 2.4) - 0.055;
  return Math.round(clamp(encoded, 0, 1) * 255);
}

function parseOklabFamily(value: string): ParsedColor | null {
  const labMatch = /^oklab\(\s*([\d.]+%?)\s+(-?[\d.]+%?)\s+(-?[\d.]+%?)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(
    value,
  );
  const lchMatch = /^oklch\(\s*([\d.]+%?)\s+([\d.]+%?)\s+(-?[\d.]+)(?:deg|rad)?(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(
    value,
  );
  if (!labMatch && !lchMatch) return null;

  const parsePercentOrNumber = (raw: string | undefined, percentScale = 1): number => {
    if (!raw) return 0;
    return raw.endsWith('%') ? (Number.parseFloat(raw) / 100) * percentScale : Number.parseFloat(raw);
  };

  let lightness: number;
  let a: number;
  let b: number;
  let alphaRaw: string | undefined;
  if (labMatch) {
    lightness = parsePercentOrNumber(labMatch[1]);
    a = parsePercentOrNumber(labMatch[2], 0.4);
    b = parsePercentOrNumber(labMatch[3], 0.4);
    alphaRaw = labMatch[4];
  } else if (lchMatch) {
    lightness = parsePercentOrNumber(lchMatch[1]);
    const chroma = parsePercentOrNumber(lchMatch[2], 0.4);
    const hue = (Number.parseFloat(lchMatch[3] ?? '0') * Math.PI) / 180;
    a = chroma * Math.cos(hue);
    b = chroma * Math.sin(hue);
    alphaRaw = lchMatch[4];
  } else {
    return null;
  }

  const l_ = lightness + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = lightness - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = lightness - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const rLinear = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLinear = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLinear = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const alpha =
    alphaRaw === undefined
      ? 1
      : alphaRaw.endsWith('%')
        ? Number.parseFloat(alphaRaw) / 100
        : Number.parseFloat(alphaRaw);
  return {
    r: linearSrgbToByte(rLinear),
    g: linearSrgbToByte(gLinear),
    b: linearSrgbToByte(bLinear),
    a: clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1),
  };
}

export function colorLuminance(color: ParsedColor): number {
  return (0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b) / 255;
}

function rgbToHsl(color: ParsedColor): HslColor {
  const r = color.r / 255;
  const g = color.g / 255;
  const b = color.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const delta = max - min;
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h: number;
  if (max === r) h = (g - b) / delta + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  return { h: h * 60, s, l };
}

function hslToRgb(hsl: HslColor): { r: number; g: number; b: number } {
  const h = ((hsl.h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * hsl.l - 1)) * hsl.s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = hsl.l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return {
    r: Math.round(clamp(r + m, 0, 1) * 255),
    g: Math.round(clamp(g + m, 0, 1) * 255),
    b: Math.round(clamp(b + m, 0, 1) * 255),
  };
}

function formatColor(rgb: { r: number; g: number; b: number }, alpha: number): string {
  if (alpha < 0.999) {
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.round(clamp(alpha, 0, 1) * 1000) / 1000})`;
  }
  return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
}

function formatMappedKey(mapped: string): { rgb: { r: number; g: number; b: number }; alpha: number | null } {
  const parts = mapped.split(',').map(Number);
  return {
    rgb: {
      r: clamp(parts[0] ?? 0, 0, 255),
      g: clamp(parts[1] ?? 0, 0, 255),
      b: clamp(parts[2] ?? 0, 0, 255),
    },
    alpha: parts.length > 3 ? clamp(parts[3] ?? 1, 0, 1) : null,
  };
}

function mapBackgroundColor(color: ParsedColor, target: ResolvedTheme): ParsedColor {
  const hsl = rgbToHsl(color);
  if (target === 'dark') {
    if (hsl.l < 0.55) return color;
    if (hsl.s < 0.2) {
      return {
        ...color,
        a: color.a,
        ...hslToRgb({ h: hsl.h, s: hsl.s * 0.7, l: clamp((1 - hsl.l) * 1.8, 0, 0.16) }),
      };
    }
    return {
      ...color,
      ...hslToRgb({
        h: hsl.h,
        s: clamp(hsl.s * 0.8, 0, 1),
        l: clamp(0.32 - (hsl.l - 0.55) * 0.25, 0.1, 0.3),
      }),
    };
  }
  if (hsl.l > 0.45) return color;
  if (hsl.s < 0.2) {
    return {
      ...color,
      ...hslToRgb({ h: hsl.h, s: hsl.s * 0.7, l: clamp(0.97 - hsl.l * 0.22, 0.82, 0.98) }),
    };
  }
  return {
    ...color,
    ...hslToRgb({
      h: hsl.h,
      s: clamp(hsl.s * 0.75, 0, 1),
      l: clamp(0.9 - hsl.l * 0.25, 0.7, 0.94),
    }),
  };
}

function mapForegroundColor(color: ParsedColor, target: ResolvedTheme): ParsedColor {
  const hsl = rgbToHsl(color);
  if (target === 'dark') {
    if (hsl.l > 0.55) return color;
    if (hsl.s < 0.15) {
      return {
        ...color,
        ...hslToRgb({ h: hsl.h, s: hsl.s, l: clamp(0.9 - 0.65 * hsl.l, 0.6, 0.92) }),
      };
    }
    return {
      ...color,
      ...hslToRgb({
        h: hsl.h,
        s: clamp(hsl.s, 0, 1),
        l: clamp(0.86 - 0.5 * hsl.l, 0.58, 0.9),
      }),
    };
  }
  if (hsl.l < 0.45) return color;
  if (hsl.s < 0.15) {
    return {
      ...color,
      ...hslToRgb({ h: hsl.h, s: hsl.s, l: clamp(0.9 - 0.85 * hsl.l, 0.06, 0.48) }),
    };
  }
  return {
    ...color,
    ...hslToRgb({
      h: hsl.h,
      s: clamp(hsl.s, 0, 1),
      l: clamp(0.8 - 0.7 * hsl.l, 0.16, 0.48),
    }),
  };
}

function mapBorderColor(color: ParsedColor, target: ResolvedTheme): ParsedColor {
  const hsl = rgbToHsl(color);
  if (hsl.s < 0.2) {
    if (target === 'dark') {
      const alpha = color.a < 0.999 ? clamp(color.a * 1.2, 0.08, 0.5) : 0.15;
      return { r: 255, g: 255, b: 255, a: alpha };
    }
    const alpha = color.a < 0.999 ? clamp(color.a, 0.08, 0.5) : 0.16;
    return { r: 0, g: 0, b: 0, a: alpha };
  }
  return mapForegroundColor(color, target);
}

function applyKnownMap(
  role: ColorRole,
  source: ResolvedTheme,
  target: ResolvedTheme,
  color: ParsedColor,
): string | null {
  const key = `${color.r},${color.g},${color.b}`;
  const map =
    target === 'dark'
      ? role === 'background'
        ? LIGHT_BG_TO_DARK
        : role === 'border'
          ? LIGHT_BORDER_TO_DARK
          : LIGHT_TEXT_TO_DARK
      : role === 'background'
        ? DARK_BG_TO_LIGHT
        : role === 'border'
          ? DARK_BORDER_TO_LIGHT
          : DARK_TEXT_TO_LIGHT;
  void source;
  const mapped = map[key];
  if (!mapped) return null;
  const parsed = formatMappedKey(mapped);
  const alpha = parsed.alpha ?? (color.a < 0.999 ? color.a : 1);
  return formatColor(parsed.rgb, alpha);
}

function mapColorRole(
  role: ColorRole,
  value: string,
  source: ResolvedTheme,
  target: ResolvedTheme,
): string {
  const parsed = parseColor(value);
  if (!parsed || parsed.a <= 0) return value;
  const known = applyKnownMap(role, source, target, parsed);
  if (known) return known;
  const mapped =
    role === 'background'
      ? mapBackgroundColor(parsed, target)
      : role === 'border'
        ? mapBorderColor(parsed, target)
        : mapForegroundColor(parsed, target);
  return formatColor(mapped, mapped.a);
}

const PROTECTED_URL_RE = /url\((?:[^"')]|"[^"]*"|'[^']*')+\)/gi;
const CSS_COLOR_TOKEN_RE =
  /(?:rgba?|color|oklab|oklch)\([^()]*(?:\([^()]*\)[^()]*)*\)|#[0-9a-fA-F]{3,8}\b/g;

function mapColorTokensInValue(
  value: string,
  role: ColorRole,
  source: ResolvedTheme,
  target: ResolvedTheme,
): string {
  const urls: string[] = [];
  const encoded = value.replace(PROTECTED_URL_RE, (match) => {
    const index = urls.push(match) - 1;
    return `__fc_url_${index}__`;
  });
  const mapped = encoded.replace(CSS_COLOR_TOKEN_RE, (token) =>
    mapColorRole(role, token, source, target),
  );
  return mapped.replace(/__fc_url_(\d+)__/g, (_, index: string) => urls[Number(index)] ?? '');
}

export function mapStyleValueForTheme(
  prop: string,
  value: string,
  source: ResolvedTheme,
  target: ResolvedTheme,
): string {
  if (source === target || !value) return value;
  if (prop === 'background-image' || prop === 'border-image-source') {
    return value.includes('gradient(')
      ? mapColorTokensInValue(value, 'background', source, target)
      : value;
  }
  if (
    prop === 'background-color' ||
    prop === 'background'
  ) {
    return mapColorRole('background', value, source, target);
  }
  if (prop === 'color' || prop === 'fill' || prop === 'stroke' || prop === 'stop-color') {
    return mapColorRole('foreground', value, source, target);
  }
  if (
    prop === 'text-decoration-color' ||
    prop === '-webkit-text-fill-color' ||
    prop === '-webkit-text-stroke-color'
  ) {
    return mapColorRole('foreground', value, source, target);
  }
  if (
    prop === 'border-top-color' ||
    prop === 'border-right-color' ||
    prop === 'border-bottom-color' ||
    prop === 'border-left-color' ||
    prop === 'outline-color'
  ) {
    return mapColorRole('border', value, source, target);
  }
  return value;
}

export function shouldMapStyleProperty(prop: string): boolean {
  return (
    prop === 'background-color' ||
    prop === 'background-image' ||
    prop === 'border-image-source' ||
    prop === 'color' ||
    prop === 'fill' ||
    prop === 'stroke' ||
    prop === 'stop-color' ||
    prop === 'text-decoration-color' ||
    prop === '-webkit-text-fill-color' ||
    prop === '-webkit-text-stroke-color' ||
    prop === 'border-top-color' ||
    prop === 'border-right-color' ||
    prop === 'border-bottom-color' ||
    prop === 'border-left-color' ||
    prop === 'outline-color'
  );
}

export function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function detectPageTheme(): ResolvedTheme {
  if (typeof document === 'undefined') return getSystemTheme();
  const root = document.documentElement;
  const body = document.body;
  for (const el of [root, body]) {
    if (!el) continue;
    for (const attr of ['data-theme', 'data-color-scheme', 'data-mode']) {
      const value = (el.getAttribute(attr) ?? '').trim().toLowerCase();
      if (value === 'dark' || value === 'night') return 'dark';
      if (value === 'light' || value === 'day') return 'light';
    }
    const tokens = new Set(
      (typeof el.className === 'string' ? el.className : '')
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    );
    for (const token of ['dark', 'dark-theme', 'dark-mode', 'theme-dark', 'night']) {
      if (tokens.has(token)) return 'dark';
    }
    for (const token of ['light', 'light-theme', 'light-mode', 'theme-light']) {
      if (tokens.has(token)) return 'light';
    }
  }
  for (const el of [body, root]) {
    if (!el) continue;
    const parsed = parseColor(getComputedStyle(el).backgroundColor);
    if (parsed && parsed.a > 0.1) return colorLuminance(parsed) > 0.5 ? 'light' : 'dark';
  }
  for (const el of [root, body]) {
    if (!el) continue;
    const scheme = getComputedStyle(el).colorScheme?.trim().toLowerCase() ?? '';
    if (scheme === 'dark' || scheme === 'only dark') return 'dark';
    if (scheme === 'light' || scheme === 'only light') return 'light';
  }
  return getSystemTheme();
}

export function resolveOutputTheme(
  preference: ThemePreference,
  pageTheme: ResolvedTheme = detectPageTheme(),
  systemTheme: ResolvedTheme = getSystemTheme(),
): ResolvedTheme {
  switch (preference) {
    case 'light':
      return 'light';
    case 'dark':
      return 'dark';
    case 'system':
      return systemTheme;
    default:
      return pageTheme;
  }
}
