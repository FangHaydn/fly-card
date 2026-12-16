// ==UserScript==
// @name         fly-card
// @namespace    https://github.com/fly-card
// @version      0.1.4
// @license      MIT
// @description  Render posts from X, Weibo, Xiaohongshu and Instagram as images while preserving their original DOM appearance.
// @match        https://x.com/*
// @match        https://twitter.com/*
// @match        https://mobile.x.com/*
// @match        https://mobile.twitter.com/*
// @match        https://weibo.com/*
// @match        https://www.weibo.com/*
// @match        https://m.weibo.com/*
// @match        https://weibo.cn/*
// @match        https://www.weibo.cn/*
// @match        https://m.weibo.cn/*
// @match        https://xiaohongshu.com/*
// @match        https://www.xiaohongshu.com/*
// @match        https://m.xiaohongshu.com/*
// @match        https://instagram.com/*
// @match        https://www.instagram.com/*
// @match        https://m.instagram.com/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

"use strict";
(() => {
  // src/core/canvas-limits.ts
  var MAX_CANVAS_DIMENSION = 16384;
  var MAX_CANVAS_PIXELS = 32e6;
  function getCanvasSize(width, height) {
    const safeWidth = Math.max(1, Math.round(width));
    const safeHeight = Math.max(1, Math.round(height));
    return {
      width: safeWidth,
      height: safeHeight,
      pixels: safeWidth * safeHeight
    };
  }
  function assertCanvasSizeSupported(width, height, subject = "画布") {
    const size = getCanvasSize(width, height);
    if (size.width > MAX_CANVAS_DIMENSION || size.height > MAX_CANVAS_DIMENSION || size.pixels > MAX_CANVAS_PIXELS) {
      throw new Error(
        `${subject}尺寸 ${size.width}×${size.height}px 超过 Canvas 安全上限（单边 ≤ ${MAX_CANVAS_DIMENSION}px，像素总数 ≤ 3200 万），请减少帖子数量、降低宽度或倍率后重试`
      );
    }
    return size;
  }

  // src/core/theme.ts
  var DEFAULT_THEME = "auto";
  var THEME_OPTIONS = [
    { value: "auto", label: "跟随网站" },
    { value: "light", label: "浅色" },
    { value: "dark", label: "深色" },
    { value: "system", label: "跟随系统" }
  ];
  var THEME_LABELS = {
    auto: "跟随网站",
    light: "浅色",
    dark: "深色",
    system: "跟随系统"
  };
  var THEME_BACKGROUNDS = {
    dark: "#000000",
    light: "#ffffff"
  };
  var LIGHT_TEXT_TO_DARK = {
    "15,20,25": "231,233,234",
    "83,100,113": "139,152,165",
    "207,217,222": "255,255,255",
    "239,243,244": "231,233,234",
    "40,47,60": "231,233,234",
    "51,51,51": "231,233,234",
    "60,110,158": "138,180,248",
    "80,125,175": "138,180,248",
    "135,144,154": "139,152,165",
    "147,147,147": "139,152,165",
    "153,153,153": "139,152,165"
  };
  var LIGHT_BG_TO_DARK = {
    "255,255,255": "0,0,0",
    "239,243,244": "22,24,28",
    "230,230,230": "22,24,28",
    "247,247,247": "22,24,28",
    "247,249,249": "22,24,28"
  };
  var DARK_TEXT_TO_LIGHT = {
    "231,233,234": "15,20,25",
    "255,255,255": "15,20,25",
    "139,152,165": "83,100,113",
    "138,180,248": "60,110,158",
    "113,118,123": "83,100,113",
    "207,217,222": "83,100,113"
  };
  var DARK_BG_TO_LIGHT = {
    "0,0,0": "255,255,255",
    "22,24,28": "239,243,244",
    "21,32,43": "239,243,244",
    "30,32,36": "239,243,244",
    "17,17,17": "239,243,244",
    "10,10,10": "247,249,249"
  };
  var DARK_BORDER_TO_LIGHT = {
    "47,51,54": "207,217,222",
    "62,65,68": "207,217,222",
    "35,39,42": "207,217,222"
  };
  var LIGHT_BORDER_TO_DARK = {
    "207,217,222": "255,255,255,0.15",
    "230,230,230": "255,255,255,0.15"
  };
  function isValidThemePreference(value) {
    return value === "auto" || value === "light" || value === "dark" || value === "system";
  }
  function getThemeBackground(theme) {
    return THEME_BACKGROUNDS[theme];
  }
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }
  function parseColor(value) {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed || trimmed === "none" || trimmed === "inherit" || trimmed === "initial") {
      return null;
    }
    if (trimmed === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    const rgbMatch = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/.exec(
      trimmed
    );
    if (rgbMatch) {
      const alpha = rgbMatch[4]?.endsWith("%") ? Number.parseFloat(rgbMatch[4]) / 100 : rgbMatch[4] !== void 0 ? Number.parseFloat(rgbMatch[4]) : 1;
      return {
        r: Math.round(clamp(Number.parseFloat(rgbMatch[1] ?? "0"), 0, 255)),
        g: Math.round(clamp(Number.parseFloat(rgbMatch[2] ?? "0"), 0, 255)),
        b: Math.round(clamp(Number.parseFloat(rgbMatch[3] ?? "0"), 0, 255)),
        a: clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1)
      };
    }
    const srgbMatch = /^color\(\s*srgb\s+([\d.]+%?)\s+([\d.]+%?)\s+([\d.]+%?)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(
      trimmed
    );
    if (srgbMatch) {
      const channel = (raw) => {
        if (!raw) return 0;
        if (raw.endsWith("%")) return Number.parseFloat(raw) * 2.55;
        return Number.parseFloat(raw) * 255;
      };
      const alphaRaw = srgbMatch[4];
      const alpha = alphaRaw?.endsWith("%") ? Number.parseFloat(alphaRaw) / 100 : alphaRaw !== void 0 ? Number.parseFloat(alphaRaw) : 1;
      return {
        r: Math.round(clamp(channel(srgbMatch[1]), 0, 255)),
        g: Math.round(clamp(channel(srgbMatch[2]), 0, 255)),
        b: Math.round(clamp(channel(srgbMatch[3]), 0, 255)),
        a: clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1)
      };
    }
    const hexMatch = /^#([0-9a-f]{3,8})$/i.exec(trimmed);
    if (hexMatch) {
      const hex = hexMatch[1] ?? "";
      if (hex.length === 3 || hex.length === 4) {
        return {
          r: Number.parseInt(hex[0] + hex[0], 16),
          g: Number.parseInt(hex[1] + hex[1], 16),
          b: Number.parseInt(hex[2] + hex[2], 16),
          a: hex.length === 4 ? Number.parseInt(hex[3] + hex[3], 16) / 255 : 1
        };
      }
      if (hex.length === 6 || hex.length === 8) {
        return {
          r: Number.parseInt(hex.slice(0, 2), 16),
          g: Number.parseInt(hex.slice(2, 4), 16),
          b: Number.parseInt(hex.slice(4, 6), 16),
          a: hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1
        };
      }
    }
    const oklab = parseOklabFamily(trimmed);
    if (oklab) return oklab;
    return null;
  }
  function linearSrgbToByte(value) {
    const encoded = value <= 31308e-7 ? 12.92 * value : 1.055 * Math.pow(Math.max(value, 0), 1 / 2.4) - 0.055;
    return Math.round(clamp(encoded, 0, 1) * 255);
  }
  function parseOklabFamily(value) {
    const labMatch = /^oklab\(\s*([\d.]+%?)\s+(-?[\d.]+%?)\s+(-?[\d.]+%?)(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(
      value
    );
    const lchMatch = /^oklch\(\s*([\d.]+%?)\s+([\d.]+%?)\s+(-?[\d.]+)(?:deg|rad)?(?:\s*\/\s*([\d.]+%?))?\s*\)$/.exec(
      value
    );
    if (!labMatch && !lchMatch) return null;
    const parsePercentOrNumber = (raw, percentScale = 1) => {
      if (!raw) return 0;
      return raw.endsWith("%") ? Number.parseFloat(raw) / 100 * percentScale : Number.parseFloat(raw);
    };
    let lightness;
    let a;
    let b;
    let alphaRaw;
    if (labMatch) {
      lightness = parsePercentOrNumber(labMatch[1]);
      a = parsePercentOrNumber(labMatch[2], 0.4);
      b = parsePercentOrNumber(labMatch[3], 0.4);
      alphaRaw = labMatch[4];
    } else if (lchMatch) {
      lightness = parsePercentOrNumber(lchMatch[1]);
      const chroma = parsePercentOrNumber(lchMatch[2], 0.4);
      const hue = Number.parseFloat(lchMatch[3] ?? "0") * Math.PI / 180;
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
    const alpha = alphaRaw === void 0 ? 1 : alphaRaw.endsWith("%") ? Number.parseFloat(alphaRaw) / 100 : Number.parseFloat(alphaRaw);
    return {
      r: linearSrgbToByte(rLinear),
      g: linearSrgbToByte(gLinear),
      b: linearSrgbToByte(bLinear),
      a: clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1)
    };
  }
  function colorLuminance(color) {
    return (0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b) / 255;
  }
  function rgbToHsl(color) {
    const r = color.r / 255;
    const g = color.g / 255;
    const b = color.b / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const delta = max - min;
    const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    let h;
    if (max === r) h = (g - b) / delta + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    return { h: h * 60, s, l };
  }
  function hslToRgb(hsl) {
    const h = (hsl.h % 360 + 360) % 360;
    const c = (1 - Math.abs(2 * hsl.l - 1)) * hsl.s;
    const x = c * (1 - Math.abs(h / 60 % 2 - 1));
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
      b: Math.round(clamp(b + m, 0, 1) * 255)
    };
  }
  function formatColor(rgb, alpha) {
    if (alpha < 0.999) {
      return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.round(clamp(alpha, 0, 1) * 1e3) / 1e3})`;
    }
    return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
  }
  function formatMappedKey(mapped) {
    const parts = mapped.split(",").map(Number);
    return {
      rgb: {
        r: clamp(parts[0] ?? 0, 0, 255),
        g: clamp(parts[1] ?? 0, 0, 255),
        b: clamp(parts[2] ?? 0, 0, 255)
      },
      alpha: parts.length > 3 ? clamp(parts[3] ?? 1, 0, 1) : null
    };
  }
  function mapBackgroundColor(color, target) {
    const hsl = rgbToHsl(color);
    if (target === "dark") {
      if (hsl.l < 0.55) return color;
      if (hsl.s < 0.2) {
        return {
          ...color,
          a: color.a,
          ...hslToRgb({ h: hsl.h, s: hsl.s * 0.7, l: clamp((1 - hsl.l) * 1.8, 0, 0.16) })
        };
      }
      return {
        ...color,
        ...hslToRgb({
          h: hsl.h,
          s: clamp(hsl.s * 0.8, 0, 1),
          l: clamp(0.32 - (hsl.l - 0.55) * 0.25, 0.1, 0.3)
        })
      };
    }
    if (hsl.l > 0.45) return color;
    if (hsl.s < 0.2) {
      return {
        ...color,
        ...hslToRgb({ h: hsl.h, s: hsl.s * 0.7, l: clamp(0.97 - hsl.l * 0.22, 0.82, 0.98) })
      };
    }
    return {
      ...color,
      ...hslToRgb({
        h: hsl.h,
        s: clamp(hsl.s * 0.75, 0, 1),
        l: clamp(0.9 - hsl.l * 0.25, 0.7, 0.94)
      })
    };
  }
  function mapForegroundColor(color, target) {
    const hsl = rgbToHsl(color);
    if (target === "dark") {
      if (hsl.l > 0.55) return color;
      if (hsl.s < 0.15) {
        return {
          ...color,
          ...hslToRgb({ h: hsl.h, s: hsl.s, l: clamp(0.9 - 0.65 * hsl.l, 0.6, 0.92) })
        };
      }
      return {
        ...color,
        ...hslToRgb({
          h: hsl.h,
          s: clamp(hsl.s, 0, 1),
          l: clamp(0.86 - 0.5 * hsl.l, 0.58, 0.9)
        })
      };
    }
    if (hsl.l < 0.45) return color;
    if (hsl.s < 0.15) {
      return {
        ...color,
        ...hslToRgb({ h: hsl.h, s: hsl.s, l: clamp(0.9 - 0.85 * hsl.l, 0.06, 0.48) })
      };
    }
    return {
      ...color,
      ...hslToRgb({
        h: hsl.h,
        s: clamp(hsl.s, 0, 1),
        l: clamp(0.8 - 0.7 * hsl.l, 0.16, 0.48)
      })
    };
  }
  function mapBorderColor(color, target) {
    const hsl = rgbToHsl(color);
    if (hsl.s < 0.2) {
      if (target === "dark") {
        const alpha2 = color.a < 0.999 ? clamp(color.a * 1.2, 0.08, 0.5) : 0.15;
        return { r: 255, g: 255, b: 255, a: alpha2 };
      }
      const alpha = color.a < 0.999 ? clamp(color.a, 0.08, 0.5) : 0.16;
      return { r: 0, g: 0, b: 0, a: alpha };
    }
    return mapForegroundColor(color, target);
  }
  function applyKnownMap(role, source, target, color) {
    const key = `${color.r},${color.g},${color.b}`;
    const map = target === "dark" ? role === "background" ? LIGHT_BG_TO_DARK : role === "border" ? LIGHT_BORDER_TO_DARK : LIGHT_TEXT_TO_DARK : role === "background" ? DARK_BG_TO_LIGHT : role === "border" ? DARK_BORDER_TO_LIGHT : DARK_TEXT_TO_LIGHT;
    void source;
    const mapped = map[key];
    if (!mapped) return null;
    const parsed = formatMappedKey(mapped);
    const alpha = parsed.alpha ?? (color.a < 0.999 ? color.a : 1);
    return formatColor(parsed.rgb, alpha);
  }
  function mapColorRole(role, value, source, target) {
    const parsed = parseColor(value);
    if (!parsed || parsed.a <= 0) return value;
    const known = applyKnownMap(role, source, target, parsed);
    if (known) return known;
    const mapped = role === "background" ? mapBackgroundColor(parsed, target) : role === "border" ? mapBorderColor(parsed, target) : mapForegroundColor(parsed, target);
    return formatColor(mapped, mapped.a);
  }
  var PROTECTED_URL_RE = /url\((?:[^"')]|"[^"]*"|'[^']*')+\)/gi;
  var CSS_COLOR_TOKEN_RE = /(?:rgba?|color|oklab|oklch)\([^()]*(?:\([^()]*\)[^()]*)*\)|#[0-9a-fA-F]{3,8}\b/g;
  function mapColorTokensInValue(value, role, source, target) {
    const urls = [];
    const encoded = value.replace(PROTECTED_URL_RE, (match) => {
      const index = urls.push(match) - 1;
      return `__fc_url_${index}__`;
    });
    const mapped = encoded.replace(
      CSS_COLOR_TOKEN_RE,
      (token) => mapColorRole(role, token, source, target)
    );
    return mapped.replace(/__fc_url_(\d+)__/g, (_, index) => urls[Number(index)] ?? "");
  }
  function mapStyleValueForTheme(prop, value, source, target) {
    if (source === target || !value) return value;
    if (prop === "background-image" || prop === "border-image-source") {
      return value.includes("gradient(") ? mapColorTokensInValue(value, "background", source, target) : value;
    }
    if (prop === "background-color" || prop === "background") {
      return mapColorRole("background", value, source, target);
    }
    if (prop === "color" || prop === "fill" || prop === "stroke" || prop === "stop-color") {
      return mapColorRole("foreground", value, source, target);
    }
    if (prop === "text-decoration-color" || prop === "-webkit-text-fill-color" || prop === "-webkit-text-stroke-color") {
      return mapColorRole("foreground", value, source, target);
    }
    if (prop === "border-top-color" || prop === "border-right-color" || prop === "border-bottom-color" || prop === "border-left-color" || prop === "outline-color") {
      return mapColorRole("border", value, source, target);
    }
    return value;
  }
  function shouldMapStyleProperty(prop) {
    return prop === "background-color" || prop === "background-image" || prop === "border-image-source" || prop === "color" || prop === "fill" || prop === "stroke" || prop === "stop-color" || prop === "text-decoration-color" || prop === "-webkit-text-fill-color" || prop === "-webkit-text-stroke-color" || prop === "border-top-color" || prop === "border-right-color" || prop === "border-bottom-color" || prop === "border-left-color" || prop === "outline-color";
  }
  function getSystemTheme() {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return "light";
    }
    try {
      return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    } catch {
      return "light";
    }
  }
  function detectPageTheme() {
    if (typeof document === "undefined") return getSystemTheme();
    const root = document.documentElement;
    const body = document.body;
    for (const el of [root, body]) {
      if (!el) continue;
      for (const attr of ["data-theme", "data-color-scheme", "data-mode"]) {
        const value = (el.getAttribute(attr) ?? "").trim().toLowerCase();
        if (value === "dark" || value === "night") return "dark";
        if (value === "light" || value === "day") return "light";
      }
      const tokens = new Set(
        (typeof el.className === "string" ? el.className : "").toLowerCase().split(/\s+/).filter(Boolean)
      );
      for (const token of ["dark", "dark-theme", "dark-mode", "theme-dark", "night"]) {
        if (tokens.has(token)) return "dark";
      }
      for (const token of ["light", "light-theme", "light-mode", "theme-light"]) {
        if (tokens.has(token)) return "light";
      }
    }
    for (const el of [body, root]) {
      if (!el) continue;
      const parsed = parseColor(getComputedStyle(el).backgroundColor);
      if (parsed && parsed.a > 0.1) return colorLuminance(parsed) > 0.5 ? "light" : "dark";
    }
    for (const el of [root, body]) {
      if (!el) continue;
      const scheme = getComputedStyle(el).colorScheme?.trim().toLowerCase() ?? "";
      if (scheme === "dark" || scheme === "only dark") return "dark";
      if (scheme === "light" || scheme === "only light") return "light";
    }
    return getSystemTheme();
  }
  function resolveOutputTheme(preference, pageTheme = detectPageTheme(), systemTheme = getSystemTheme()) {
    switch (preference) {
      case "light":
        return "light";
      case "dark":
        return "dark";
      case "system":
        return systemTheme;
      default:
        return pageTheme;
    }
  }

  // src/core/compositor.ts
  var DEFAULT_POST_GAP = 16;
  var DEFAULT_DIVIDER_WIDTH = 2;
  var DEFAULT_DIVIDER_COLOR = "#808080";
  function composePosts(captures, options) {
    if (!captures.length) throw new Error("没有可拼接的帖子");
    const targetWidth = Math.max(1, Math.round(options.width * options.scale));
    const gapPx = Math.max(0, Math.round((options.gap ?? DEFAULT_POST_GAP) * options.scale));
    const dividerWidthPx = Math.max(
      0,
      Math.round((options.dividerWidth ?? DEFAULT_DIVIDER_WIDTH) * options.scale)
    );
    const dividerColor = options.dividerColor ?? DEFAULT_DIVIDER_COLOR;
    const backgroundColor = getThemeBackground(options.theme ?? "dark");
    const items = captures.map((capture) => {
      const sourceWidth = Math.max(1, capture.width);
      const sourceHeight = Math.max(1, capture.height);
      if (Math.abs(sourceWidth - targetWidth) > 1) {
        throw new Error(`帖子渲染宽度不一致（${sourceWidth}px ≠ ${targetWidth}px）`);
      }
      const height = sourceWidth === targetWidth ? sourceHeight : Math.max(1, Math.round(sourceHeight * (targetWidth / sourceWidth)));
      return { canvas: capture, height };
    });
    const totalHeight = items.reduce((sum, item) => sum + item.height, 0) + gapPx * (items.length - 1);
    const outputHeight = Math.max(1, totalHeight);
    assertCanvasSizeSupported(targetWidth, outputHeight, "合成长图");
    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = outputHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法获取 2D 画布上下文");
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    let offsetY = 0;
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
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
  function sanitizeExportFilename(name) {
    const cleaned = name.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
    return cleaned || "fly-card";
  }
  function canUseDownloadAttribute() {
    if (typeof HTMLAnchorElement === "undefined") return false;
    const anchor = document.createElement("a");
    return "download" in anchor && typeof anchor.download === "string";
  }
  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    try {
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(url), 1e3);
    }
  }
  function openUrlInNewTab(url) {
    const opened = window.open(url, "_blank");
    if (!opened) return false;
    try {
      opened.opener = null;
    } catch {
    }
    return true;
  }
  async function exportCanvas(canvas, filename, format = "png") {
    assertCanvasSizeSupported(canvas.width, canvas.height, "导出图片");
    const mime = format === "jpeg" ? "image/jpeg" : "image/png";
    const blob = await new Promise((resolve) => {
      try {
        canvas.toBlob(resolve, mime, format === "jpeg" ? 0.92 : void 0);
      } catch (error) {
        if (error instanceof DOMException && error.name === "SecurityError") {
          throw new Error("画布被跨域资源污染（Canvas taint），无法导出");
        }
        throw error;
      }
    });
    if (!blob) {
      throw new Error(format === "jpeg" ? "JPEG 编码失败" : "PNG 编码失败");
    }
    const extension = format === "jpeg" ? ".jpg" : ".png";
    const base = filename.replace(/\.(png|jpe?g)$/i, "");
    const safeName = sanitizeExportFilename(`${base}${extension}`);
    if (canUseDownloadAttribute()) {
      triggerDownload(blob, safeName);
      return { blob, filename: safeName, downloadInitiated: true };
    }
    return { blob, filename: safeName, downloadInitiated: false };
  }

  // src/shared/dom.ts
  var HTML_NS = "http://www.w3.org/1999/xhtml";
  var SVG_NS = "http://www.w3.org/2000/svg";
  var XLINK_NS = "http://www.w3.org/1999/xlink";
  function isElement(node) {
    return node !== null && node.nodeType === Node.ELEMENT_NODE;
  }
  function queryAll(root, selectors) {
    const seen = /* @__PURE__ */ new Set();
    const found = [];
    for (const selector of selectors) {
      for (const el of root.querySelectorAll(selector)) {
        if (!seen.has(el)) {
          seen.add(el);
          found.push(el);
        }
      }
    }
    found.sort((a, b) => {
      if (a === b) return 0;
      const position = a.compareDocumentPosition(b);
      if (position & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
      if (position & Node.DOCUMENT_POSITION_PRECEDING) return 1;
      return 0;
    });
    return found;
  }
  function normalizeWhitespace(text) {
    return text.replace(/\s+/g, " ").trim();
  }
  function parsePx(value) {
    const match = /^(-?\d+(?:\.\d+)?)px$/i.exec(value.trim());
    return match ? Number.parseFloat(match[1] ?? "") : null;
  }
  function sleep(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }
  function nextFrame() {
    return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
  }
  function safeDecodeUriComponent(value) {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  function walkElements(root) {
    const elements = [root];
    for (const el of root.querySelectorAll("*")) {
      elements.push(el);
    }
    return elements;
  }
  function walkTextNodes(root) {
    const nodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let current = walker.nextNode();
    while (current) {
      nodes.push(current);
      current = walker.nextNode();
    }
    return nodes;
  }

  // src/shared/environment.ts
  var MOBILE_VIEWPORT_MAX_WIDTH = 768;
  var MIN_MOBILE_DEFAULT_WIDTH = 320;
  var MAX_MOBILE_DEFAULT_WIDTH = 600;
  function isTouchPrimary() {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return false;
    }
    try {
      return window.matchMedia("(pointer: coarse)").matches;
    } catch {
      return false;
    }
  }
  function isMobileViewport() {
    if (typeof window === "undefined") return false;
    return window.innerWidth <= MOBILE_VIEWPORT_MAX_WIDTH;
  }
  function isMobileRuntime() {
    return isTouchPrimary() || isMobileViewport();
  }
  function getRuntimeEnvironment() {
    const viewportWidth = typeof window === "undefined" ? 1024 : window.innerWidth;
    const viewportHeight = typeof window === "undefined" ? 768 : window.innerHeight;
    const touchPrimary = isTouchPrimary();
    return {
      viewportWidth,
      viewportHeight,
      touchPrimary,
      mobile: touchPrimary || viewportWidth <= MOBILE_VIEWPORT_MAX_WIDTH
    };
  }
  function watchRuntimeEnvironment(listener) {
    if (typeof window === "undefined") return () => void 0;
    let last = getRuntimeEnvironment();
    const emit = () => {
      const next = getRuntimeEnvironment();
      if (next.mobile === last.mobile && next.touchPrimary === last.touchPrimary && next.viewportWidth === last.viewportWidth && next.viewportHeight === last.viewportHeight) {
        return;
      }
      last = next;
      listener(next);
    };
    window.addEventListener("resize", emit, { passive: true });
    window.addEventListener("orientationchange", emit, { passive: true });
    const media = typeof window.matchMedia === "function" ? window.matchMedia("(pointer: coarse)") : null;
    media?.addEventListener?.("change", emit);
    return () => {
      window.removeEventListener("resize", emit);
      window.removeEventListener("orientationchange", emit);
      media?.removeEventListener?.("change", emit);
    };
  }
  function resolveAdapterDefaultWidth(environment, desktopWidth, mobileFallbackWidth, mobileInset = 0) {
    if (!environment.mobile) return desktopWidth;
    const viewportWidth = Math.round(environment.viewportWidth - mobileInset);
    if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return mobileFallbackWidth;
    return Math.min(
      MAX_MOBILE_DEFAULT_WIDTH,
      Math.max(MIN_MOBILE_DEFAULT_WIDTH, viewportWidth)
    );
  }

  // src/shared/url.ts
  var BASE_URL = "https://x.com/";
  function getBaseUrl() {
    return typeof location !== "undefined" && location.href ? location.href : BASE_URL;
  }
  function upgradeXImageUrl(url) {
    if (!url) return url;
    try {
      const parsed = new URL(url, getBaseUrl());
      if (parsed.hostname === "pbs.twimg.com" && parsed.searchParams.get("name") === "small") {
        parsed.searchParams.set("name", "large");
      }
      return parsed.href;
    } catch {
      return url;
    }
  }
  function parseSrcset(srcset) {
    const candidates = [];
    for (const raw of srcset.split(",")) {
      const entry = raw.trim();
      if (!entry) continue;
      const parts = entry.split(/\s+/);
      const url = parts[0];
      if (!url) continue;
      const descriptor = parts[1] ?? "";
      let width = null;
      let density = null;
      if (/^\d+(?:\.\d+)?w$/i.test(descriptor)) {
        width = Number.parseFloat(descriptor);
      } else if (/^\d+(?:\.\d+)?x$/i.test(descriptor)) {
        density = Number.parseFloat(descriptor);
      }
      candidates.push({ url, width, density });
    }
    return candidates;
  }
  function pickByWidth(candidates, targetWidthPx) {
    const withWidth = candidates.filter((candidate) => candidate.width !== null);
    if (!withWidth.length) return null;
    const sorted = [...withWidth].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
    const enough = sorted.find((candidate) => (candidate.width ?? 0) >= targetWidthPx);
    return enough ?? sorted[sorted.length - 1] ?? null;
  }
  function pickByDensity(candidates, scale) {
    const withDensity = candidates.filter((candidate) => candidate.density !== null);
    if (!withDensity.length) return null;
    const sorted = [...withDensity].sort((a, b) => (a.density ?? 0) - (b.density ?? 0));
    const enough = sorted.find((candidate) => (candidate.density ?? 0) >= scale);
    return enough ?? sorted[sorted.length - 1] ?? null;
  }
  function chooseImageUrl(img, targetWidthPx, scale) {
    const srcset = img.getAttribute("srcset") ?? "";
    const candidates = parseSrcset(srcset);
    if (candidates.length) {
      const byWidth = pickByWidth(candidates, targetWidthPx);
      if (byWidth) {
        return byWidth.width !== null && byWidth.width < targetWidthPx ? upgradeXImageUrl(byWidth.url) : byWidth.url;
      }
      const byDensity = pickByDensity(candidates, scale);
      if (byDensity) return upgradeXImageUrl(byDensity.url);
    }
    const src = img.getAttribute("src") ?? "";
    return upgradeXImageUrl(src);
  }
  function chooseLargestImageUrl(img) {
    const srcset = img.getAttribute("srcset") ?? "";
    const candidates = parseSrcset(srcset);
    if (candidates.length) {
      const withWidth = candidates.filter((candidate) => candidate.width !== null);
      if (withWidth.length) {
        withWidth.sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
        return upgradeXImageUrl(withWidth[0]?.url ?? "");
      }
      const withDensity = candidates.filter((candidate) => candidate.density !== null);
      if (withDensity.length) {
        withDensity.sort((a, b) => (b.density ?? 0) - (a.density ?? 0));
        return upgradeXImageUrl(withDensity[0]?.url ?? "");
      }
      return upgradeXImageUrl(candidates[0]?.url ?? "");
    }
    return upgradeXImageUrl(img.getAttribute("src") ?? "");
  }
  function extractStatusId(value) {
    if (!value) return null;
    const match = /\/status(?:es)?\/(\d+)/i.exec(value);
    return match?.[1] ?? null;
  }
  function toAbsoluteUrl(value) {
    try {
      return new URL(value, getBaseUrl()).href;
    } catch {
      return value;
    }
  }

  // src/adapters/adapter-utils.ts
  var LAZY_IMAGE_ATTRS = [
    "data-original",
    "data-src",
    "data-lazy-src",
    "data-large",
    "data-url"
  ];
  var PLACEHOLDER_IMAGE_RE = /^data:image\/(?:gif|svg\+xml)/i;
  function getText(el) {
    return normalizeWhitespace(el?.textContent ?? "");
  }
  function parseDimension(value) {
    if (!value) return null;
    const px = parsePx(value);
    if (px !== null && px > 0) return px;
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  function normalizeUrl(value) {
    if (!value) return "";
    const cleaned = value.replace(/\\\//g, "/").replace(/&amp;/g, "&").trim();
    if (!cleaned) return "";
    const embedded = /(?:https?:)?\/\/[^\s)"']+/i.exec(cleaned);
    const candidate = embedded ? embedded[0] : cleaned;
    if (!/^(?:https?:|data:|blob:|\/\/|\/)/i.test(candidate)) return "";
    return toAbsoluteUrl(candidate);
  }
  function normalizeImageUrl(value) {
    const url = normalizeUrl(value);
    if (!url || PLACEHOLDER_IMAGE_RE.test(url)) return "";
    return url;
  }
  function readImageUrl(img) {
    for (const attr of LAZY_IMAGE_ATTRS) {
      const url = normalizeImageUrl(img.getAttribute(attr));
      if (url) return url;
    }
    const largest = normalizeImageUrl(chooseLargestImageUrl(img));
    if (largest) return largest;
    return normalizeImageUrl(img.currentSrc || img.getAttribute("src") || "");
  }
  function readBackgroundImageUrl(el) {
    const style = el instanceof HTMLElement ? el.style.backgroundImage : "";
    const match = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/i.exec(style);
    return normalizeImageUrl(match?.[1] ?? match?.[2] ?? match?.[3] ?? "");
  }
  function readVideoUrl(video) {
    const sources = [
      video.currentSrc,
      video.getAttribute("src"),
      ...Array.from(video.querySelectorAll("source")).map((source) => source.getAttribute("src"))
    ];
    for (const raw of sources) {
      const url = normalizeUrl(raw);
      if (url && /^(?:https?:|blob:)/i.test(url)) return url;
    }
    return normalizeImageUrl(video.getAttribute("poster"));
  }
  function isOwnedByRoot(el, root, isNestedRoot) {
    let node = el;
    while (node) {
      if (node === root) return true;
      if (isNestedRoot(node)) return false;
      node = node.parentElement;
    }
    return false;
  }
  function queryOwn(root, selectors, isNestedRoot, predicate) {
    for (const selector of selectors) {
      for (const el of root.querySelectorAll(selector)) {
        if (!isOwnedByRoot(el, root, isNestedRoot)) continue;
        if (predicate && !predicate(el)) continue;
        return el;
      }
    }
    return null;
  }
  function queryAllOwn(root, selectors, isNestedRoot, predicate) {
    return queryAll(root, selectors).filter(
      (el) => isOwnedByRoot(el, root, isNestedRoot) && (!predicate || predicate(el))
    );
  }
  function closestAny(el, selectors) {
    for (const selector of selectors) {
      const found = el.closest(selector);
      if (found) return found;
    }
    return null;
  }
  function hydrateLazyImages(clone) {
    for (const img of Array.from(clone.querySelectorAll("img"))) {
      const currentSrc = img.getAttribute("src") ?? "";
      if (!currentSrc || PLACEHOLDER_IMAGE_RE.test(currentSrc)) {
        for (const attr of LAZY_IMAGE_ATTRS) {
          const lazy = img.getAttribute(attr);
          if (lazy && !PLACEHOLDER_IMAGE_RE.test(lazy)) {
            img.setAttribute("src", lazy);
            break;
          }
        }
      }
      if (PLACEHOLDER_IMAGE_RE.test(img.getAttribute("src") ?? "")) {
        img.removeAttribute("src");
      }
      const lazySrcset = img.getAttribute("data-srcset") || img.getAttribute("data-lazy-srcset") || "";
      if (lazySrcset) img.setAttribute("srcset", lazySrcset);
      if (/data:image\//i.test(img.getAttribute("srcset") ?? "")) {
        img.removeAttribute("srcset");
      }
    }
  }
  var BASE_REMOVE_SELECTORS = [
    "script",
    "style",
    "link",
    "noscript",
    "template",
    '[role="tooltip"]',
    '[role="menu"]',
    '[role="listbox"]',
    "[aria-live]"
  ];
  function sanitizeCommon(clone, extraRemovalSelectors = []) {
    if (!isElement(clone)) return;
    const selector = [...BASE_REMOVE_SELECTORS, ...extraRemovalSelectors].filter(Boolean).join(",");
    if (selector) {
      for (const el of Array.from(clone.querySelectorAll(selector))) {
        el.remove();
      }
    }
    for (const el of [clone, ...Array.from(clone.querySelectorAll("*"))]) {
      for (const attr of ["contenteditable", "tabindex", "draggable", "autofocus"]) {
        if (el.hasAttribute(attr)) el.removeAttribute(attr);
      }
      for (const attr of Array.from(el.attributes)) {
        if (attr.name.toLowerCase().startsWith("on")) el.removeAttribute(attr.name);
      }
    }
    hydrateLazyImages(clone);
  }

  // src/adapters/instagram.ts
  var HOST_ID = "fly-card-host";
  var STAGING_SELECTOR = "[data-fly-card-staging]";
  var ROOT_SELECTORS = [
    'article[role="presentation"]',
    'div[role="dialog"] article',
    "main section article",
    'div[role="dialog"] > div article',
    "article._aapl",
    "main article",
    "article"
  ];
  var ROOT_SELECTOR = ROOT_SELECTORS.join(",");
  var MEDIA_IMAGE_SELECTORS = [
    'div[role="presentation"] img',
    'div[role="dialog"] img',
    "article img",
    "ul img",
    "video[poster] ~ img",
    'img[src*="cdninstagram.com"]',
    'img[srcset*="cdninstagram.com"]',
    'img[src*="fbcdn.net"]',
    'img[src*="scontent"]',
    'img[srcset*="scontent"]'
  ];
  var VIDEO_SELECTORS = [
    'div[role="presentation"] video',
    "video"
  ];
  var IG_UI_EXCLUDE_SELECTORS = [
    "header",
    "nav",
    '[role="navigation"]',
    '[class*="comment" i]'
  ];
  var IG_MEDIA_HOST_RE = /(?:cdninstagram\.com|fbcdn\.net|scontent)/i;
  var IG_STATIC_HOST_RE = /(?:static\.cdninstagram\.com|rsrc\.php|sprite)/i;
  function isInstagramPostRoot(el) {
    if (el.id === HOST_ID || el.closest(STAGING_SELECTOR)) return false;
    if (el.matches(ROOT_SELECTOR)) return true;
    if (el.matches('div[role="dialog"]')) {
      if (el.querySelector("article")) return false;
      return el.querySelectorAll("video").length === 1 && Boolean(el.querySelector('a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"]'));
    }
    return false;
  }
  function normalizePostRoot(root) {
    let node = root;
    let found = root;
    while (node) {
      if (isInstagramPostRoot(node)) found = node;
      node = node.parentElement;
    }
    return found;
  }
  function findOwn(root, selectors, predicate) {
    return queryOwn(root, selectors, () => false, predicate);
  }
  function findOwnAll(root, selectors, predicate) {
    return queryAllOwn(root, selectors, () => false, predicate);
  }
  var RESERVED_PROFILE_SEGMENTS = /* @__PURE__ */ new Set([
    "accounts",
    "about",
    "developer",
    "direct",
    "explore",
    "legal",
    "p",
    "reel",
    "reels",
    "stories",
    "tv",
    "your_activity"
  ]);
  function extractShortcodeFromPath(pathname) {
    const match = /^\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i.exec(pathname);
    return match?.[1] ?? null;
  }
  function extractShortcodeFromUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(value, location.href);
      return extractShortcodeFromPath(url.pathname);
    } catch {
      return null;
    }
  }
  function isProfileHref(href) {
    try {
      const url = new URL(href, location.origin);
      const segments = url.pathname.split("/").filter(Boolean);
      if (segments.length !== 1) return false;
      const segment = segments[0] ?? "";
      return !RESERVED_PROFILE_SEGMENTS.has(segment.toLowerCase());
    } catch {
      return false;
    }
  }
  function profileUsernameFromHref(href) {
    try {
      const url = new URL(href, location.origin);
      const segments = url.pathname.split("/").filter(Boolean);
      if (segments.length === 1) return segments[0] ?? "";
    } catch {
      return "";
    }
    return "";
  }
  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }
  function stripLeadingAuthor(text, username) {
    const trimmed = text.trim();
    if (!username) return trimmed;
    const pattern = new RegExp(`^@?${escapeRegExp(username)}[\\s:：-]*`, "i");
    return trimmed.replace(pattern, "").trim();
  }
  function extractAuthor(root) {
    const header = findOwn(root, ["header"]) ?? root;
    let username = "";
    let name = "";
    let profileAnchors = findOwnAll(
      header,
      ["a[href]"],
      (el) => isProfileHref(el.getAttribute("href") ?? "")
    );
    if (!profileAnchors.length) {
      profileAnchors = findOwnAll(
        root,
        ["a[href]"],
        (el) => isProfileHref(el.getAttribute("href") ?? "")
      );
    }
    for (const anchor of profileAnchors) {
      const text = getText(anchor);
      const fromHref = profileUsernameFromHref(anchor.getAttribute("href") ?? "");
      if (text) {
        username = fromHref || text.replace(/^@/, "");
        name = text.replace(/^@/, "");
        break;
      }
      if (fromHref) {
        username = fromHref;
        name = fromHref;
        break;
      }
    }
    if (!username) {
      const heading = findOwn(root, ["h2[dir]", "h2"]);
      const headingText = getText(heading).replace(/^@/, "");
      if (headingText) {
        username = headingText;
        name = headingText;
      }
    }
    if (!username) {
      const altImg = findOwn(
        header,
        ["img"],
        (el) => /profile picture/i.test(el.getAttribute("alt") ?? "")
      );
      const alt = altImg?.getAttribute("alt") ?? "";
      const match = /^(.+?)(?:'s|’s)\s+profile picture/i.exec(alt);
      if (match?.[1]) {
        username = match[1];
        name = match[1];
      }
    }
    let avatarEl = findOwn(
      header,
      ['img[alt*="profile picture" i]', "img"],
      (el) => {
        const src = readImageUrl(el);
        return Boolean(src) && !IG_STATIC_HOST_RE.test(src);
      }
    );
    if (!avatarEl) {
      avatarEl = findOwn(root, ['img[alt*="profile picture" i]'], (el) => {
        const src = readImageUrl(el);
        return Boolean(src) && !IG_STATIC_HOST_RE.test(src);
      });
    }
    const avatar = avatarEl ? readImageUrl(avatarEl) || null : null;
    return {
      name: name || username,
      handle: username ? `@${username}` : "",
      avatar
    };
  }
  function extractText(root, author) {
    const username = author.handle.replace(/^@/, "") || author.name;
    const captionEl = findOwn(
      root,
      [
        "h1._aaco",
        "h1",
        "span._aacl",
        "div._aacl",
        '[class*="Caption" i]',
        '[class*="caption" i]',
        '[data-testid="caption"]'
      ],
      (el) => {
        if (closestAny(el, IG_UI_EXCLUDE_SELECTORS)) return false;
        const raw = getText(el);
        if (!raw) return false;
        return stripLeadingAuthor(raw, username).length > 0 || raw.length > username.length + 1;
      }
    );
    if (!captionEl) return "";
    return stripLeadingAuthor(captionEl.textContent?.trim() ?? "", username);
  }
  function extractTimestamp(root) {
    const timeEl = findOwn(root, ["time[datetime]", "header time", "time"]);
    if (!timeEl) return null;
    const datetime = timeEl.getAttribute("datetime");
    if (datetime) return datetime;
    const title = timeEl.getAttribute("title");
    if (title) return title.trim();
    const text = getText(timeEl);
    return text || null;
  }
  function extractPostUrl(root, id) {
    const anchor = findOwn(root, [
      'a[href*="/p/"]',
      'a[href*="/reel/"]',
      'a[href*="/reels/"]',
      'a[href*="/tv/"]'
    ]);
    const href = anchor?.getAttribute("href");
    if (href) return toAbsoluteUrl(href);
    if (id && (location.pathname.startsWith(`/p/${id}`) || location.pathname.startsWith(`/reel/${id}`) || location.pathname.startsWith(`/reels/${id}`))) {
      return location.href;
    }
    if (id) return `https://www.instagram.com/p/${id}/`;
    return null;
  }
  function isAllowedMediaImage(img) {
    if (closestAny(img, IG_UI_EXCLUDE_SELECTORS)) return false;
    const alt = img.getAttribute("alt") ?? "";
    if (/profile picture/i.test(alt)) return false;
    const profileAnchor = closestAny(img, ["a[href]"]);
    if (profileAnchor && isProfileHref(profileAnchor.getAttribute("href") ?? "")) return false;
    const src = readImageUrl(img);
    if (!src || IG_STATIC_HOST_RE.test(src)) return false;
    if (!IG_MEDIA_HOST_RE.test(src) && !src.startsWith("data:image/") && !src.startsWith("blob:")) {
      return false;
    }
    const width = img.naturalWidth || parseDimension(img.getAttribute("width")) || 0;
    const height = img.naturalHeight || parseDimension(img.getAttribute("height")) || 0;
    if (width > 0 && height > 0 && width <= 40 && height <= 40) return false;
    return true;
  }
  function isAllowedVideo(video) {
    if (closestAny(video, IG_UI_EXCLUDE_SELECTORS)) return false;
    return Boolean(readVideoUrl(video));
  }
  function createMediaItem(type, url, thumbnail, alt, width, height) {
    return { type, url, thumbnail, alt, width, height };
  }
  function addVideoEntry(entries, seenUrls, video) {
    const url = readVideoUrl(video);
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    const poster = normalizeImageUrl(video.getAttribute("poster")) || null;
    entries.push({
      el: video,
      item: {
        ...createMediaItem(
          "video",
          url,
          poster,
          video.getAttribute("aria-label") ?? "",
          parseDimension(video.getAttribute("width")) ?? (video.videoWidth || null),
          parseDimension(video.getAttribute("height")) ?? (video.videoHeight || null)
        ),
        index: entries.length
      }
    });
  }
  function addImageEntry(entries, seenUrls, img) {
    const url = readImageUrl(img);
    if (!url || seenUrls.has(url)) return;
    seenUrls.add(url);
    entries.push({
      el: img,
      item: {
        ...createMediaItem(
          "image",
          url,
          null,
          img.getAttribute("alt") ?? "",
          img.naturalWidth || parseDimension(img.getAttribute("width")) || null,
          img.naturalHeight || parseDimension(img.getAttribute("height")) || null
        ),
        index: entries.length
      }
    });
  }
  function collectFromContainer(container, entries, seenUrls) {
    if (closestAny(container, IG_UI_EXCLUDE_SELECTORS)) return;
    const slides = Array.from(container.querySelectorAll("ul > li")).filter(
      (li) => li.querySelector("img, video") !== null
    );
    if (slides.length > 1) {
      for (const slide of slides) {
        const video = findOwnAll(slide, VIDEO_SELECTORS, isAllowedVideo)[0];
        if (video) {
          addVideoEntry(entries, seenUrls, video);
          continue;
        }
        const img = findOwnAll(
          slide,
          MEDIA_IMAGE_SELECTORS,
          (el) => isAllowedMediaImage(el)
        )[0];
        if (img) addImageEntry(entries, seenUrls, img);
      }
      return;
    }
    const videos = findOwnAll(container, VIDEO_SELECTORS, isAllowedVideo);
    if (videos.length > 0) {
      for (const video of videos) addVideoEntry(entries, seenUrls, video);
      return;
    }
    const images = findOwnAll(
      container,
      MEDIA_IMAGE_SELECTORS,
      (el) => isAllowedMediaImage(el)
    );
    for (const img of images) addImageEntry(entries, seenUrls, img);
  }
  function collectMediaEntries(root) {
    const postRoot = normalizePostRoot(root);
    const entries = [];
    const seenUrls = /* @__PURE__ */ new Set();
    const mediaRoots = findOwnAll(postRoot, ['div[role="presentation"]']).filter(
      (el) => el.querySelector("img, video") !== null
    );
    if (mediaRoots.length > 0) {
      for (const mediaRoot of mediaRoots) {
        collectFromContainer(mediaRoot, entries, seenUrls);
      }
      return entries;
    }
    collectFromContainer(postRoot, entries, seenUrls);
    return entries;
  }
  var instagramAdapter = {
    id: "instagram",
    defaultWidth: 600,
    defaultWidthFor(environment) {
      return resolveAdapterDefaultWidth(environment, 600, 390);
    },
    match(url) {
      if (url.protocol !== "https:") return false;
      const host = url.hostname.toLowerCase();
      return host === "instagram.com" || host === "www.instagram.com" || host === "m.instagram.com";
    },
    isPostRoot(el) {
      return isInstagramPostRoot(el);
    },
    getPostId(root) {
      const postRoot = normalizePostRoot(root);
      const attrId = postRoot.getAttribute("data-shortcode") ?? postRoot.getAttribute("data-post-shortcode") ?? postRoot.getAttribute("data-media-id");
      if (attrId) return attrId;
      for (const anchor of findOwnAll(postRoot, [
        'a[href*="/p/"]',
        'a[href*="/reel/"]',
        'a[href*="/reels/"]',
        'a[href*="/tv/"]'
      ])) {
        const id = extractShortcodeFromUrl(anchor.getAttribute("href"));
        if (id) return id;
      }
      const fromLocation = extractShortcodeFromPath(location.pathname);
      if (fromLocation) return fromLocation;
      return null;
    },
    collectMeta(root) {
      const postRoot = normalizePostRoot(root);
      const author = extractAuthor(postRoot);
      const id = this.getPostId(postRoot);
      return {
        id,
        site: "instagram",
        url: extractPostUrl(postRoot, id),
        authorName: author.name,
        authorHandle: author.handle,
        authorAvatar: author.avatar,
        text: extractText(postRoot, author),
        timestamp: extractTimestamp(postRoot)
      };
    },
    getMedia(root) {
      return collectMediaEntries(root).map((entry) => entry.item);
    },
    getMediaElements(root) {
      return collectMediaEntries(root).map((entry) => entry.el);
    },
    sanitizeClone(clone) {
      if (!isElement(clone)) return;
      sanitizeCommon(clone, [
        "textarea",
        "input",
        "select",
        "[contenteditable]",
        '[data-testid*="login" i]',
        '[data-testid*="signup" i]',
        '[class*="LoginDialog" i]',
        '[class*="LoginPrompt" i]',
        '[class*="login-prompt" i]',
        '[class*="SignUp" i]',
        '[class*="signup" i]',
        '[aria-label*="Log in" i]',
        '[aria-label*="Sign up" i]',
        '[data-testid*="hover" i]',
        '[class*="hover-overlay" i]',
        '[class*="hoverOverlay" i]',
        '[class*="tooltip" i]',
        '[class*="popover" i]',
        'button[aria-label="Next" i]',
        'button[aria-label="Go back" i]',
        'button[aria-label="Previous" i]',
        'div[role="button"][aria-label="Next" i]',
        'div[role="button"][aria-label="Go back" i]',
        'div[role="button"][aria-label="Previous" i]'
      ]);
    }
  };

  // src/adapters/weibo.ts
  var HOST_ID2 = "fly-card-host";
  var STAGING_SELECTOR2 = "[data-fly-card-staging]";
  var CARD_ROOT_SELECTORS = [
    '[action-type="feed_list_item"]',
    'div[mid][class*="Feed"]',
    'div[data-mid][class*="Feed"]',
    'div[mid][class*="_body_"]',
    'div[data-mid][class*="_body_"]',
    "div.vue-feed-item",
    "article[mid]",
    "article[data-mid]",
    ".card.m-panel.card9",
    ".card.m-avatar-box.lite-page-list",
    ".m-feed-item",
    "div.m-card[mid]",
    "div.m-card[data-mid]",
    "div.card-wrap[mid]"
  ];
  var WRAPPER_ROOT_SELECTORS = ['div[class*="Feed_wrap"]', 'div[class*="Feed_item"]'];
  var CARD_ROOT_SELECTOR = CARD_ROOT_SELECTORS.join(",");
  var WRAPPER_ROOT_SELECTOR = WRAPPER_ROOT_SELECTORS.join(",");
  var NON_CARD_FEED_CLASS_RE = /(?:content|text|header|media|action|tool|footer|info|list|detail|avatar|nick|time|icon)/i;
  var AUTHOR_NAME_SELECTORS = [
    'header a[class*="_name_"] span[title]',
    "header a[usercard] span[title]",
    'header [class*="_name_"] span[title]',
    "header .woo-nickname",
    "header.weibo-top .m-text-box h3.m-text-cut",
    'header a[href*="/u/"]',
    'header a[href*="/n/"]',
    "header a[usercard]",
    ".woo-nickname",
    ".m-text-box .m-text-cut",
    ".m-text-box h3.m-text-cut",
    ".m-detail-header .m-text-cut",
    ".card9 .m-text-cut",
    'a[class*="_name_"] span[title]',
    ".WB_info a",
    '[class*="author"] [class*="name"]'
  ];
  var AVATAR_SELECTORS = [
    ".woo-avatar-main img",
    '[class*="avatar"] img',
    "header img",
    'img[src*="tvax"]',
    'img[src*="sinaimg.cn/crop."]'
  ];
  var TEXT_SELECTORS = [
    '[class*="detail_wbtext"]',
    '[class*="wbtext"]',
    '[class*="Feed_text"]',
    '[node-type="feed_list_content"]',
    '[node-type="feed_list_content_full"]',
    ".weibo-text",
    ".m-detail-text",
    ".m-post-text",
    ".WB_text",
    ".wbpro-feed-content",
    ".m-text-box"
  ];
  var TIME_SELECTORS = [
    'a[class*="_time_"]',
    "header a[title]",
    ".from a[title]",
    '[node-type="feed_list_item_date"]',
    "time[datetime]",
    "header time",
    'a[href*="/status/"][title]',
    'a[href*="/detail/"][title]',
    'a[href*="/detail/"]',
    'a[href*="/status/"]'
  ];
  var VIDEO_CONTAINER_SELECTORS = [
    '[class*="video" i]',
    '[class*="Video"]',
    '[class*="m-video" i]',
    '[class*="mVideo"]',
    ".woo-picture-main"
  ];
  var VIDEO_PLAY_SELECTORS = [
    '[class*="play" i]',
    ".woo-font--play",
    '[class*="videotime"]',
    '[class*="videobox"]'
  ];
  var UI_EXCLUDE_SELECTORS = [
    "header",
    ".woo-avatar-main",
    '[class*="avatar" i]',
    '[class*="_icon_" i]',
    '[class*="vip" i]',
    '[class*="emoticon" i]',
    '[class*="emoji" i]',
    '[class*="face" i]',
    '[class*="action" i]',
    '[class*="tool" i]'
  ];
  var WEIBO_IMAGE_HOST_RE = /\/\/(?:wx|ww|wxt|wwt|large|small|thumbnail)\d*\.sinaimg\.cn\//i;
  var WEIBO_IMAGE_ANY_RE = /\/\/(?:[\w-]+\.)*(?:sinaimg\.cn|sina\.cn)\//i;
  var WEIBO_LOW_RES_PATH_RE = /\/(?:orj360|orj480|orj960|orj1080|mw690|mw1024|mw2000|bmiddle|thumb150|thumbnail|small|square|wap180|wap360)\//i;
  var WEIBO_AVATAR_URL_RE = /(?:\/\/tva[x0-9]*\.sinaimg\.cn\/|\/h5\.sinaimg\.cn\/|default_avatar|\/face\/)/i;
  function isWeiboPostRoot(el) {
    if (el.id === HOST_ID2 || el.closest(STAGING_SELECTOR2)) return false;
    if (el.matches(".card-wrap")) {
      return el.querySelector(".card.m-panel.card9") === null;
    }
    if (el.matches(CARD_ROOT_SELECTOR)) {
      return true;
    }
    if (el.matches(WRAPPER_ROOT_SELECTOR)) {
      if (el.querySelector(CARD_ROOT_SELECTOR)) return false;
      if (el.querySelectorAll("header").length > 2) return false;
      return Boolean(
        el.querySelector(
          '.wbpro-feed-content, [class*="Feed_text"], [class*="Feed_content"], [node-type="feed_list_content"]'
        )
      );
    }
    if (el.matches('div[class*="Feed"]')) {
      const feedClass = Array.from(el.classList).find((name) => /feed/i.test(name)) ?? "";
      if (feedClass && NON_CARD_FEED_CLASS_RE.test(feedClass)) return false;
      if (el.querySelector(`${CARD_ROOT_SELECTOR}, ${WRAPPER_ROOT_SELECTOR}`)) return false;
      if (el.querySelectorAll("header").length > 2) return false;
      if (!el.querySelector('header, [class*="Feed_header"], [class*="author"], a[href*="/u/"]')) {
        return false;
      }
      if (!el.querySelector(
        '.wbpro-feed-content, [class*="Feed_text"], [class*="Feed_content"], [node-type="feed_list_content"]'
      )) {
        return false;
      }
      return true;
    }
    if (el.matches("article")) {
      if (el.querySelector(
        `${CARD_ROOT_SELECTOR}, ${WRAPPER_ROOT_SELECTOR}`
      )) {
        return false;
      }
      return Boolean(
        el.querySelector(
          '.wbpro-feed-content, [class*="Feed_text"], [node-type="feed_list_content"], header'
        )
      );
    }
    return false;
  }
  function normalizePostRoot2(root) {
    let node = root;
    let found = root;
    while (node) {
      if (isWeiboPostRoot(node)) found = node;
      node = node.parentElement;
    }
    return found;
  }
  function extractWeiboIdFromHref(value) {
    if (!value) return null;
    try {
      const url = new URL(value, location.href);
      const path = url.pathname;
      const direct = /\/(?:status|detail)\/([A-Za-z0-9]+)/i.exec(path);
      if (direct?.[1]) return direct[1];
      const legacy = /^\/(?:u\/)?\d+\/([A-Za-z0-9]{4,})\/?$/.exec(path);
      if (legacy?.[1]) return legacy[1];
    } catch {
      return null;
    }
    return null;
  }
  function extractActionDataId(value) {
    if (!value) return null;
    const match = /(?:^|[&?;])mid=([^&;]+)/i.exec(value);
    if (!match?.[1]) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }
  function findOwn2(root, selectors, predicate) {
    return queryOwn(root, selectors, () => false, predicate);
  }
  function findOwnAll2(root, selectors, predicate) {
    return queryAllOwn(root, selectors, () => false, predicate);
  }
  function isVideoThumbnailContainer(el) {
    const container = closestAny(el, VIDEO_CONTAINER_SELECTORS);
    if (!container) return false;
    if (container.querySelector("video")) return true;
    return Boolean(container.querySelector(VIDEO_PLAY_SELECTORS.join(",")));
  }
  function isUiMediaElement(el) {
    return closestAny(el, UI_EXCLUDE_SELECTORS) !== null;
  }
  function isMediaUrl(url, insideMediaContainer) {
    if (!url || WEIBO_AVATAR_URL_RE.test(url)) return false;
    if (WEIBO_IMAGE_HOST_RE.test(url)) return true;
    return insideMediaContainer && WEIBO_IMAGE_ANY_RE.test(url);
  }
  function upgradeWeiboImageUrl(url) {
    if (!url || !WEIBO_IMAGE_HOST_RE.test(url)) return url;
    return url.replace(WEIBO_LOW_RES_PATH_RE, "/large/");
  }
  function collectMediaEntries2(root) {
    const postRoot = normalizePostRoot2(root);
    const entries = [];
    const seenUrls = /* @__PURE__ */ new Set();
    const usedElements = /* @__PURE__ */ new Set();
    const videoPosterUrls = /* @__PURE__ */ new Set();
    const handledVideoContainers = /* @__PURE__ */ new Set();
    const addEntry = (el, item) => {
      if (!item.url || seenUrls.has(item.url) || usedElements.has(el)) return;
      seenUrls.add(item.url);
      usedElements.add(el);
      entries.push({ el, item: { ...item, index: entries.length } });
    };
    for (const video of findOwnAll2(postRoot, ["video"])) {
      const poster = normalizeImageUrl(video.getAttribute("poster"));
      const url = readVideoUrl(video);
      if (!url) continue;
      if (poster) videoPosterUrls.add(poster);
      const container = closestAny(video, VIDEO_CONTAINER_SELECTORS);
      if (container) handledVideoContainers.add(container);
      addEntry(video, {
        type: video.hasAttribute("loop") && !video.hasAttribute("controls") ? "gif" : "video",
        url,
        thumbnail: poster || null,
        alt: video.getAttribute("aria-label") ?? "",
        width: parseDimension(video.getAttribute("width")) ?? (video.videoWidth || null),
        height: parseDimension(video.getAttribute("height")) ?? (video.videoHeight || null)
      });
    }
    const mediaImageSelectors = [
      "img.woo-picture-img",
      ".m-img-box img",
      ".m-nine-grid img",
      ".m-picture img",
      ".m-media img",
      'img[class*="picture_focusImg"]',
      'img[class*="focusImg"]',
      '[class*="woo-picture"] img',
      '[class*="Media"] img',
      '[class*="media"] img',
      '[class*="picture"] img',
      'img[src*="sinaimg.cn"]',
      'img[data-src*="sinaimg.cn"]',
      'img[src*="sina.cn"]',
      'img[data-src*="sina.cn"]'
    ];
    const candidateImages = /* @__PURE__ */ new Set();
    for (const img of findOwnAll2(postRoot, mediaImageSelectors)) {
      candidateImages.add(img);
    }
    for (const el of findOwnAll2(postRoot, ['[style*="sinaimg.cn"]', '[style*="sina.cn"]'])) {
      if (el instanceof HTMLImageElement || el.querySelector("img")) continue;
      if (isMediaUrl(readBackgroundImageUrl(el), true)) candidateImages.add(el);
    }
    for (const el of Array.from(candidateImages)) {
      if (isUiMediaElement(el) || usedElements.has(el)) continue;
      const img = el instanceof HTMLImageElement ? el : null;
      const insideMediaContainer = closestAny(el, [
        '[class*="woo-picture"]',
        '[class*="picture"]',
        '[class*="Media"]',
        '[class*="media"]',
        '[class*="feed_list_media"]',
        ".m-img-box",
        ".m-nine-grid"
      ]) !== null;
      const rawUrl = img ? readImageUrl(img) : readBackgroundImageUrl(el);
      const url = upgradeWeiboImageUrl(rawUrl);
      if (!isMediaUrl(url, insideMediaContainer)) continue;
      if (videoPosterUrls.has(rawUrl) || videoPosterUrls.has(url)) continue;
      const videoContainer = closestAny(el, VIDEO_CONTAINER_SELECTORS);
      if (videoContainer && handledVideoContainers.has(videoContainer)) continue;
      if (videoContainer && isVideoThumbnailContainer(el)) {
        addEntry(el, {
          type: "video",
          url,
          thumbnail: url,
          alt: img?.getAttribute("alt") ?? "",
          width: img?.naturalWidth || parseDimension(img?.getAttribute("width")) || null,
          height: img?.naturalHeight || parseDimension(img?.getAttribute("height")) || null
        });
        continue;
      }
      addEntry(el, {
        type: "image",
        url,
        thumbnail: null,
        alt: img?.getAttribute("alt") ?? "",
        width: img?.naturalWidth || parseDimension(img?.getAttribute("width")) || null,
        height: img?.naturalHeight || parseDimension(img?.getAttribute("height")) || null
      });
    }
    return entries;
  }
  function extractAuthor2(root) {
    const header = findOwn2(root, ["header", '[class*="Feed_header"]']) ?? root;
    const nameEl = findOwn2(header, AUTHOR_NAME_SELECTORS) ?? findOwn2(root, AUTHOR_NAME_SELECTORS);
    let name = getText(nameEl);
    const title = nameEl?.getAttribute("title");
    if (title) name = normalizeWhitespace(title);
    const profileAnchors = findOwnAll2(root, [
      'a[href*="weibo.com/u/"]',
      'a[href*="weibo.cn/u/"]',
      'a[href*="/profile/"]',
      'a[href*="weibo.com/n/"]',
      "a[usercard]"
    ]);
    let handle = "";
    for (const anchor of profileAnchors) {
      const href = anchor.getAttribute("href") ?? "";
      const uid = /\/u\/(\d+)/.exec(href)?.[1] ?? /\/profile\/(\d+)/.exec(href)?.[1];
      if (uid) {
        handle = `@${uid}`;
        break;
      }
      const usercard = anchor.getAttribute("usercard") ?? "";
      const cardUid = /(?:^|[?&;])id=(\d+)/i.exec(usercard)?.[1];
      if (cardUid) {
        handle = `@${cardUid}`;
        break;
      }
      const screenName = /\/n\/([^/?#]+)/.exec(href)?.[1];
      if (screenName) {
        handle = `@${screenName}`;
        break;
      }
    }
    if (!handle) {
      const attrUid = root.getAttribute("data-uid") ?? root.getAttribute("uid") ?? findOwn2(root, ["[data-uid]", "[uid]"])?.getAttribute("data-uid") ?? findOwn2(root, ["[data-uid]", "[uid]"])?.getAttribute("uid");
      if (attrUid) handle = `@${attrUid}`;
    }
    if (!name && handle) name = handle.replace(/^@/, "");
    const avatarEl = findOwn2(root, AVATAR_SELECTORS);
    const avatar = avatarEl ? readImageUrl(avatarEl) || null : null;
    return { name, handle, avatar };
  }
  function extractText2(root) {
    const textEl = findOwn2(root, TEXT_SELECTORS, (el) => {
      if (el.matches(".m-text-box")) {
        if (el.closest("header")) return false;
        const heading = el.querySelector("h3.m-text-cut");
        if (heading && heading.textContent === el.textContent) return false;
      }
      return getText(el).length > 0;
    }) ?? null;
    return textEl?.textContent?.trim() ?? "";
  }
  function isDateLike(value) {
    return /\d{4}[-年/]\d{1,2}[-月/]\d{1,2}/.test(value) || /\d{1,2}[-/月]\d{1,2}/.test(value) || /\d{1,2}:\d{2}/.test(value) || /(?:刚刚|分钟前|小时前|今天|昨天)/.test(value);
  }
  function extractTimestamp2(root) {
    const timeEl = findOwn2(root, TIME_SELECTORS);
    if (!timeEl) return null;
    if (timeEl.tagName.toLowerCase() === "time") {
      const datetime = timeEl.getAttribute("datetime");
      if (datetime) return datetime;
    }
    const title = timeEl.getAttribute("title");
    if (title && isDateLike(title)) return title.trim();
    const text = getText(timeEl);
    if (text && isDateLike(text)) return text;
    return null;
  }
  function extractPostUrl2(root, id) {
    const anchors = findOwnAll2(root, [
      'a[href*="/status/"]',
      'a[href*="/detail/"]',
      'a[action-type="feed_list_item_date"]',
      'a[href*="weibo.com"]',
      'a[href*="weibo.cn"]'
    ]);
    for (const anchor of anchors) {
      const href = anchor.getAttribute("href");
      if (href && extractWeiboIdFromHref(href)) return toAbsoluteUrl(href);
    }
    if (id) {
      if (location.hostname.includes("m.weibo")) return `https://m.weibo.cn/detail/${id}`;
      return `https://weibo.com/detail/${id}`;
    }
    return null;
  }
  function removeHoverActionBars(root) {
    const iconSelector = [
      '[class*="woo-font--retweet"]',
      '[class*="woo-font--comment"]',
      '[class*="woo-font--like"]',
      '[class*="woo-font--share"]',
      '[class*="woo-font--turn"]',
      '[class*="woo-font--chat"]',
      '[class*="woo-font--good"]'
    ].join(",");
    const bars = /* @__PURE__ */ new Set();
    for (const icon of Array.from(root.querySelectorAll(iconSelector))) {
      let node = icon.parentElement;
      while (node && node !== root) {
        const iconCount = node.querySelectorAll(iconSelector).length;
        const text = getText(node);
        const actionWords = ["转发", "评论", "赞"].filter((word) => text.includes(word)).length;
        if (iconCount >= 2 || actionWords >= 2) {
          bars.add(node);
          break;
        }
        node = node.parentElement;
      }
    }
    for (const bar of bars) {
      if (bar !== root) bar.remove();
    }
  }
  var weiboAdapter = {
    id: "weibo",
    defaultWidth: 600,
    defaultWidthFor(environment) {
      return resolveAdapterDefaultWidth(environment, 600, 375, 20);
    },
    match(url) {
      if (url.protocol !== "https:") return false;
      const host = url.hostname.toLowerCase();
      return host === "weibo.com" || host === "www.weibo.com" || host === "m.weibo.com" || host === "weibo.cn" || host === "www.weibo.cn" || host === "m.weibo.cn";
    },
    isPostRoot(el) {
      return isWeiboPostRoot(el);
    },
    getPostId(root) {
      const postRoot = normalizePostRoot2(root);
      const direct = postRoot.getAttribute("mid") ?? postRoot.getAttribute("data-mid") ?? postRoot.getAttribute("data-oid") ?? extractActionDataId(postRoot.getAttribute("action-data")) ?? extractActionDataId(postRoot.getAttribute("data-action-data"));
      if (direct) return direct;
      const nested = findOwn2(postRoot, ["[mid]", "[data-mid]", '[action-type="feed_list_item"]']);
      if (nested) {
        const nestedId = nested.getAttribute("mid") ?? nested.getAttribute("data-mid") ?? extractActionDataId(nested.getAttribute("action-data"));
        if (nestedId) return nestedId;
      }
      const idAttr = postRoot.getAttribute("id") ?? "";
      const idMatch = /^(?:M_|m_)([A-Za-z0-9]+)$/.exec(idAttr);
      if (idMatch?.[1]) return idMatch[1];
      for (const anchor of findOwnAll2(postRoot, [
        'a[href*="/status/"]',
        'a[href*="/detail/"]',
        'a[action-type="feed_list_item_date"]',
        "a[action-data]"
      ])) {
        const fromHref = extractWeiboIdFromHref(anchor.getAttribute("href"));
        if (fromHref) return fromHref;
        const fromAction = extractActionDataId(anchor.getAttribute("action-data"));
        if (fromAction) return fromAction;
      }
      return null;
    },
    collectMeta(root) {
      const postRoot = normalizePostRoot2(root);
      const author = extractAuthor2(postRoot);
      const id = this.getPostId(postRoot);
      return {
        id,
        site: "weibo",
        url: extractPostUrl2(postRoot, id),
        authorName: author.name,
        authorHandle: author.handle,
        authorAvatar: author.avatar,
        text: extractText2(postRoot),
        timestamp: extractTimestamp2(postRoot)
      };
    },
    getMedia(root) {
      return collectMediaEntries2(root).map((entry) => entry.item);
    },
    getMediaElements(root) {
      return collectMediaEntries2(root).map((entry) => entry.el);
    },
    sanitizeClone(clone) {
      if (!isElement(clone)) return;
      sanitizeCommon(clone, [
        "textarea",
        "input",
        "select",
        "[contenteditable]",
        '[class*="comment-input" i]',
        '[class*="commentInput" i]',
        '[class*="reply-box" i]',
        '[class*="Feed_action" i]',
        '[class*="Feed_tool" i]',
        '[class*="feed-action" i]',
        '[class*="feed-tool" i]',
        '[class*="hover-action" i]',
        '[class*="hoverAction" i]',
        '[class*="hover-tool" i]',
        '[class*="hoverTool" i]',
        '[class*="hover-card" i]',
        '[class*="hoverCard" i]',
        '[class*="hover-pop" i]',
        '[class*="hoverPop" i]',
        '[class*="m-hover" i]',
        '[class*="m-mask" i]',
        '[class*="tooltip" i]',
        '[class*="popover" i]',
        '[class*="dropdown" i]',
        '[class*="qrcode" i]',
        '[class*="qr-code" i]'
      ]);
      removeHoverActionBars(clone);
    }
  };

  // src/adapters/x-com.ts
  var DESKTOP_POST_ROOT_SELECTORS = [
    'article[data-testid="tweet"]',
    'div[role="article"][data-href]',
    'div[role="article"]',
    'article[role="none"]',
    'article[role="article"]'
  ];
  var MOBILE_POST_ROOT_SELECTORS = [
    'div[data-testid="cellInnerDiv"] div[role="article"][data-href]',
    'div[data-testid="cellInnerDiv"] article[data-testid="tweet"]',
    'div[data-testid="tweet"][role="article"]',
    'div[data-testid="tweet"]',
    '[data-testid="primaryColumn"] div[role="article"]'
  ];
  var DETAIL_POST_ROOT_SELECTORS = [
    "div[data-navigation-stop]:not([role]) > article:not([role]):not([data-testid])"
  ];
  var POST_ROOT_SELECTORS = [
    ...MOBILE_POST_ROOT_SELECTORS,
    ...DESKTOP_POST_ROOT_SELECTORS,
    ...DETAIL_POST_ROOT_SELECTORS
  ];
  var NESTED_POST_SELECTORS = [
    'article[data-testid="tweet"]',
    'div[data-testid="tweet"][role="article"]',
    'div[data-testid="tweet"]',
    'div[data-testid="cellInnerDiv"] div[role="article"][data-href]',
    'div[role="article"][data-href]',
    'div[role="article"]',
    'article[role="article"]'
  ];
  var POST_ROOT_SELECTOR = POST_ROOT_SELECTORS.join(",");
  var NESTED_POST_SELECTOR = NESTED_POST_SELECTORS.join(",");
  var STAGING_SELECTOR3 = "[data-fly-card-staging]";
  var HOST_ID3 = "fly-card-host";
  var AUTHOR_SELECTORS = ['[data-testid="User-Name"]', '[id$="-author"]'];
  var TEXT_SELECTORS2 = [
    '[data-testid="tweetText"]',
    '[id$="-text"]',
    ".whitespace-pre-wrap"
  ];
  var TIME_SELECTORS2 = [
    "time[datetime]",
    '[id$="-time"]',
    'a[href*="/status/"] time'
  ];
  var AVATAR_SELECTORS2 = [
    '[data-testid="Tweet-User-Avatar"] img',
    "[data-post-avatar] img",
    'img[src*="profile_images"]'
  ];
  var MEDIA_IMAGE_SELECTORS2 = [
    '[data-testid="tweetPhoto"] img',
    '[id$="-attachments"] img',
    'a[href*="/photo/"] img',
    'img[src*="pbs.twimg.com/media/"]',
    'img[src*="pbs.twimg.com/ext_tw_video_thumb/"]',
    'img[src*="pbs.twimg.com/amplify_video_thumb/"]',
    'img[src*="pbs.twimg.com/tweet_video_thumb/"]',
    'img[src*="pbs.twimg.com/card_img/"]'
  ];
  var MEDIA_URL_PATTERNS = [
    "pbs.twimg.com/media/",
    "pbs.twimg.com/ext_tw_video_thumb/",
    "pbs.twimg.com/amplify_video_thumb/",
    "pbs.twimg.com/tweet_video_thumb/",
    "pbs.twimg.com/card_img/"
  ];
  var VIDEO_CONTAINER_SELECTORS2 = [
    '[data-testid="videoPlayer"]',
    '[data-testid="videoComponent"]',
    '[aria-label="Video"]',
    '[aria-label*="Video" i]'
  ];
  var DESKTOP_DEFAULT_WIDTH = 600;
  var MOBILE_DEFAULT_WIDTH = 390;
  function normalizePostRoot3(root) {
    let node = root;
    let outermost = root;
    while (node) {
      if (node.matches(POST_ROOT_SELECTOR)) outermost = node;
      node = node.parentElement;
    }
    return outermost;
  }
  function isOwnedByPost(el, postRoot) {
    let node = el;
    while (node) {
      if (node === postRoot) return true;
      if (node.matches(NESTED_POST_SELECTOR)) return false;
      node = node.parentElement;
    }
    return false;
  }
  function queryOwn2(root, selectors) {
    for (const selector of selectors) {
      for (const el of root.querySelectorAll(selector)) {
        if (isOwnedByPost(el, root)) return el;
      }
    }
    return null;
  }
  function queryAllOwn2(root, selectors) {
    return queryAll(root, selectors).filter((el) => isOwnedByPost(el, root));
  }
  function getText2(el) {
    return normalizeWhitespace(el?.textContent ?? "");
  }
  function extractAuthor3(root) {
    const authorArea = queryOwn2(root, AUTHOR_SELECTORS) ?? root;
    const anchor = queryOwn2(authorArea, ['a[href^="/"]']);
    const anchorText = getText2(anchor);
    const handleMatch = /^@([A-Za-z0-9_]{1,15})$/.exec(anchorText);
    const handleFromText = queryAllOwn2(authorArea, ["span", "div", "a"]).map((el) => getText2(el)).find((text) => /^@[A-Za-z0-9_]{1,15}$/.test(text));
    let handle = handleFromText ?? (handleMatch ? anchorText : "");
    if (!handle) {
      const profileAnchor = queryAllOwn2(authorArea, ['a[href^="/"]']).find(
        (el) => /^\/[A-Za-z0-9_]{1,15}$/.test(el.getAttribute("href") ?? "")
      );
      const hrefHandle = profileAnchor?.getAttribute("href")?.slice(1);
      if (hrefHandle) handle = `@${hrefHandle}`;
    }
    const nameCandidates = queryAllOwn2(authorArea, [
      'a[href^="/"]',
      'div[dir="auto"]',
      "span"
    ]);
    let name = "";
    for (const candidate of nameCandidates) {
      if (candidate.getAttribute("aria-label")?.toLowerCase().includes("verified")) continue;
      const text = getText2(candidate);
      if (!text || text.startsWith("@")) continue;
      name = text;
      break;
    }
    if (!name && anchorText && !anchorText.startsWith("@")) name = anchorText;
    if (!name) name = handle.replace(/^@/, "");
    const avatarImg = queryOwn2(root, AVATAR_SELECTORS2);
    const avatarSrc = avatarImg?.getAttribute("src") ?? avatarImg?.currentSrc ?? null;
    const avatar = avatarSrc ? upgradeXImageUrl(avatarSrc) : null;
    return { name, handle, avatar };
  }
  function extractText3(root) {
    const textEl = queryOwn2(root, TEXT_SELECTORS2);
    return textEl?.textContent?.trim() ?? "";
  }
  function extractTimestamp3(root) {
    const timeEl = queryOwn2(root, TIME_SELECTORS2);
    if (timeEl) {
      const datetime = timeEl.getAttribute("datetime");
      if (datetime) return datetime;
      const text = getText2(timeEl);
      if (text) return text;
    }
    const timeLink = queryAllOwn2(root, ['a[href*="/status/"]']).find(
      (anchor) => getText2(anchor).length > 0
    );
    return timeLink ? getText2(timeLink) : null;
  }
  function extractPostUrl3(root) {
    const dataHref = root.getAttribute("data-href");
    if (dataHref) return toAbsoluteUrl(dataHref);
    const anchor = queryOwn2(root, ['a[href*="/status/"]']);
    const href = anchor?.getAttribute("href");
    return href ? toAbsoluteUrl(href) : null;
  }
  function isMediaUrl2(url) {
    return MEDIA_URL_PATTERNS.some((pattern) => url.includes(pattern));
  }
  function parseDimension2(value) {
    if (!value) return null;
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  function collectMediaEntries3(root) {
    const postRoot = normalizePostRoot3(root);
    const entries = [];
    const seenUrls = /* @__PURE__ */ new Set();
    const addEntry = (el, item) => {
      if (!item.url || seenUrls.has(item.url)) return;
      seenUrls.add(item.url);
      entries.push({ el, item: { ...item, index: entries.length } });
    };
    for (const video of queryAllOwn2(postRoot, ["video"])) {
      const poster = video.getAttribute("poster");
      const source = video.currentSrc || video.getAttribute("src") || video.querySelector("source")?.getAttribute("src") || null;
      const url = source ?? poster;
      if (!url) continue;
      addEntry(video, {
        type: video.hasAttribute("loop") && !video.hasAttribute("controls") ? "gif" : "video",
        url: upgradeXImageUrl(url),
        thumbnail: poster ? upgradeXImageUrl(poster) : null,
        alt: video.getAttribute("aria-label") ?? "",
        width: parseDimension2(video.getAttribute("width")) ?? (video.videoWidth || null),
        height: parseDimension2(video.getAttribute("height")) ?? (video.videoHeight || null)
      });
    }
    for (const img of queryAllOwn2(postRoot, MEDIA_IMAGE_SELECTORS2)) {
      if (img.closest('[data-testid="Tweet-User-Avatar"], [data-post-avatar], [id$="-author"]')) {
        continue;
      }
      if (img.closest(VIDEO_CONTAINER_SELECTORS2.join(","))) continue;
      const rawUrl = chooseLargestImageUrl(img);
      if (!rawUrl || rawUrl.includes("profile_images")) continue;
      const url = upgradeXImageUrl(rawUrl);
      const insidePhoto = img.closest('[data-testid="tweetPhoto"], [id$="-attachments"], a[href*="/photo/"]') !== null;
      if (!insidePhoto && !isMediaUrl2(url)) continue;
      let type = "image";
      if (url.includes("card_img")) type = "card";
      else if (url.includes("video_thumb")) type = "video";
      addEntry(img, {
        type,
        url,
        thumbnail: null,
        alt: img.getAttribute("alt") ?? "",
        width: img.naturalWidth || parseDimension2(img.getAttribute("width")),
        height: img.naturalHeight || parseDimension2(img.getAttribute("height"))
      });
    }
    return entries;
  }
  var xComAdapter = {
    id: "x",
    defaultWidth: DESKTOP_DEFAULT_WIDTH,
    defaultWidthFor(environment) {
      return resolveAdapterDefaultWidth(
        environment,
        DESKTOP_DEFAULT_WIDTH,
        MOBILE_DEFAULT_WIDTH
      );
    },
    match(url) {
      if (url.protocol !== "https:") return false;
      const host = url.hostname.toLowerCase();
      return host === "x.com" || host === "www.x.com" || host === "mobile.x.com" || host === "twitter.com" || host === "www.twitter.com" || host === "mobile.twitter.com";
    },
    isPostRoot(el) {
      if (!el.matches(POST_ROOT_SELECTOR)) return false;
      if (el.closest(STAGING_SELECTOR3)) return false;
      if (el.id === HOST_ID3) return false;
      return true;
    },
    getPostId(root) {
      const postRoot = normalizePostRoot3(root);
      const direct = extractStatusId(postRoot.getAttribute("data-href")) ?? extractStatusId(postRoot.getAttribute("href")) ?? postRoot.getAttribute("data-tweet-id") ?? postRoot.getAttribute("data-item-id");
      if (direct) return direct;
      const ancestorHref = postRoot.closest("[data-href]")?.getAttribute("data-href") ?? null;
      const ancestorId = extractStatusId(ancestorHref);
      if (ancestorId) return ancestorId;
      for (const anchor of postRoot.querySelectorAll('a[href*="/status/"]')) {
        if (!isOwnedByPost(anchor, postRoot)) continue;
        const id = extractStatusId(anchor.getAttribute("href"));
        if (id) return id;
      }
      return null;
    },
    collectMeta(root) {
      const postRoot = normalizePostRoot3(root);
      const author = extractAuthor3(postRoot);
      return {
        id: this.getPostId(postRoot),
        site: "x",
        url: extractPostUrl3(postRoot),
        authorName: author.name,
        authorHandle: author.handle,
        authorAvatar: author.avatar,
        text: extractText3(postRoot),
        timestamp: extractTimestamp3(postRoot)
      };
    },
    getMedia(root) {
      return collectMediaEntries3(root).map((entry) => entry.item);
    },
    getMediaElements(root) {
      return collectMediaEntries3(root).map((entry) => entry.el);
    },
    sanitizeClone(clone) {
      if (!isElement(clone)) return;
      for (const el of clone.querySelectorAll(
        'script, style, link, noscript, template, [data-testid="placementTracking"]'
      )) {
        el.remove();
      }
      const elements = [clone, ...clone.querySelectorAll("*")];
      for (const el of elements) {
        if (!isElement(el)) continue;
        if (el.hasAttribute("data-loading")) el.removeAttribute("data-loading");
        for (const attr of ["contenteditable", "tabindex", "draggable", "autofocus"]) {
          if (el.hasAttribute(attr)) el.removeAttribute(attr);
        }
        for (const attr of Array.from(el.attributes)) {
          if (attr.name.toLowerCase().startsWith("on")) el.removeAttribute(attr.name);
        }
      }
    }
  };

  // src/adapters/xiaohongshu.ts
  var HOST_ID4 = "fly-card-host";
  var STAGING_SELECTOR4 = "[data-fly-card-staging]";
  var EXACT_ROOT_SELECTORS = [
    "#noteContainer",
    ".note-container",
    ".note-card",
    ".note-card-container",
    "section.note-item",
    ".note-item"
  ];
  var EXACT_ROOT_SELECTOR = EXACT_ROOT_SELECTORS.join(",");
  var AUTHOR_NAME_SELECTORS2 = [
    ".note-card-name",
    ".author-name",
    ".author-container .name",
    ".note-card-user .name",
    ".author-wrapper .name",
    ".author-wrapper .username",
    ".note-content .username",
    ".note-content .author .name",
    ".user-info .name",
    ".username",
    'a[href*="/user/profile/"] .name',
    'a[href*="/user/profile/"]',
    ".name"
  ];
  var AVATAR_SELECTORS3 = [
    ".note-card-avatar img",
    ".author-avatar img",
    ".author-avatar-wrap img",
    ".author-wrapper img",
    ".avatar img",
    ".user-info img",
    '[class*="avatar"] img',
    'a[href*="/user/profile/"] img'
  ];
  var TITLE_SELECTORS = [
    "#detail-title",
    ".note-card-title",
    ".note-card-body .title",
    ".note-info-container .title",
    ".note-content .title",
    ".note-scroller .title",
    ".note-item .title",
    ".title"
  ];
  var DESC_SELECTORS = [
    "#detail-desc .note-text",
    "#detail-desc",
    ".note-card-body .desc",
    ".note-card-body",
    ".note-desc-text-opt",
    ".note-info-container .desc",
    ".note-content .desc",
    ".note-content .note-text",
    ".note-scroller .note-text",
    ".note-text",
    ".desc"
  ];
  var TIME_SELECTORS3 = [
    "time[datetime]",
    ".note-card-publish-time",
    ".note-card-time",
    ".note-card-user-meta .time",
    ".note-info-container .date",
    ".bottom-container .date",
    ".note-content .date",
    ".note-scroller .date",
    ".date",
    '[class*="publish-time"]'
  ];
  var COMMENT_EXCLUDE_SELECTORS = [
    '[class*="comment" i]',
    '[class*="Comment"]',
    ".comments-container"
  ];
  var AVATAR_OR_UI_SELECTORS = [
    ".note-card-avatar",
    ".author-avatar",
    ".author-avatar-wrap",
    ".note-card-user",
    '[class*="avatar" i]',
    '[class*="Avatar"]',
    '[class*="author" i]',
    '[class*="emoji" i]',
    '[class*="icon" i]',
    "header",
    ...COMMENT_EXCLUDE_SELECTORS
  ];
  var MEDIA_IMAGE_SELECTORS3 = [
    ".media-container img",
    ".note-image-container img",
    ".note-image-box img",
    ".note-card-img img",
    "img.note-card-img",
    ".slide-item img",
    ".image-item img",
    ".swiper-slide img",
    ".swiper-container img",
    '[class*="swiper"] img',
    ".carousel-image img",
    ".note-slider img",
    ".note-item .cover img",
    ".cover img",
    "img[data-xhs-img]",
    'img[src*="xhscdn.com"]',
    'img[data-src*="xhscdn.com"]'
  ];
  var MEDIA_EXCLUDE_HOST_RE = /\/\/(?:sns-avatar|sns-emoji|fe-static|ci-avatar)[^/]*\./i;
  var MEDIA_HOST_RE = /(?:xhscdn\.com|xiaohongshu\.com)/i;
  function isXhsPostRoot(el) {
    if (el.id === HOST_ID4 || el.closest(STAGING_SELECTOR4)) return false;
    if (el.matches(".note-detail")) {
      return el.querySelector("#noteContainer, .note-container") === null;
    }
    if (el.matches(EXACT_ROOT_SELECTOR)) {
      return true;
    }
    if (el.matches('div[class*="note-item"], [data-note-id][class*="note"]')) {
      const className = Array.from(el.classList).find((name) => /note-item/i.test(name)) ?? "";
      if (/list|container|wrapper|grid|feed/i.test(className)) return false;
      if (el.querySelectorAll("section.note-item, .note-item").length > 0) return false;
      return Boolean(el.querySelector('img, video, .cover, a[href*="/explore/"]'));
    }
    return false;
  }
  function normalizePostRoot4(root) {
    let node = root;
    let found = root;
    while (node) {
      if (isXhsPostRoot(node)) found = node;
      node = node.parentElement;
    }
    return found;
  }
  function isInComments(el) {
    return closestAny(el, COMMENT_EXCLUDE_SELECTORS) !== null;
  }
  function findOwn3(root, selectors, predicate) {
    return queryOwn(root, selectors, () => false, predicate);
  }
  function findOwnAll3(root, selectors, predicate) {
    return queryAllOwn(root, selectors, () => false, predicate);
  }
  function extractNoteIdFromHref(value) {
    if (!value) return null;
    try {
      const url = new URL(value, location.href);
      const match = /\/(?:explore|discovery\/item|search_result)\/([A-Za-z0-9_-]{12,})/i.exec(url.pathname);
      return match?.[1] ?? null;
    } catch {
      return null;
    }
  }
  function extractXhsIdFromRoot(root) {
    const attributes = ["data-note-id", "data-id", "note-id"];
    for (const attr of attributes) {
      const value = root.getAttribute(attr);
      if (value && /^[A-Za-z0-9_-]{12,}$/.test(value)) return value;
    }
    for (const el of queryAll(root, ["[data-note-id]", "[note-id]", "[data-id]"])) {
      for (const attr of attributes) {
        const value = el.getAttribute(attr);
        if (value && /^[A-Za-z0-9_-]{12,}$/.test(value)) return value;
      }
    }
    return null;
  }
  function extractAuthor4(root) {
    const nameEl = findOwn3(root, AUTHOR_NAME_SELECTORS2, (el) => {
      if (isInComments(el)) return false;
      const text = getText(el);
      return text.length > 0 && !/^小红书号/.test(text);
    });
    let name = getText(nameEl);
    let handle = "";
    const idCandidates = findOwnAll3(root, [
      ".author-username",
      ".note-card-user-meta",
      ".note-card-user-info",
      ".user-info .user-id",
      ".user-id",
      ".author-wrapper .user-id",
      ".xhs-id",
      ".red-id",
      '[class*="user-id" i]',
      '[class*="xhs-id" i]',
      ".user-info"
    ]);
    for (const el of idCandidates) {
      if (isInComments(el)) continue;
      const text = getText(el);
      const match = /小红书号[：:\s]*([A-Za-z0-9_.-]+)/.exec(text);
      if (match?.[1]) {
        handle = match[1];
        break;
      }
      if (el.matches('.user-id, .xhs-id, .red-id, [class*="user-id" i], [class*="xhs-id" i]')) {
        const direct = text.replace(/^小红书号[：:\s]*/, "").trim();
        if (direct) {
          handle = direct;
          break;
        }
      }
    }
    if (!name && handle) name = handle;
    const avatarEl = findOwn3(root, AVATAR_SELECTORS3, (el) => !isInComments(el));
    const avatar = avatarEl ? readImageUrl(avatarEl) || null : null;
    return { name, handle, avatar };
  }
  function extractText4(root) {
    const titleEl = findOwn3(root, TITLE_SELECTORS, (el) => !isInComments(el) && getText(el).length > 0);
    const descEl = findOwn3(root, DESC_SELECTORS, (el) => !isInComments(el) && getText(el).length > 0);
    const title = titleEl?.textContent?.trim() ?? "";
    const desc = descEl?.textContent?.trim() ?? "";
    if (title && desc && desc !== title && !desc.includes(title)) return `${title}
${desc}`;
    return desc || title;
  }
  function extractTimestamp4(root) {
    const timeEl = findOwn3(root, TIME_SELECTORS3, (el) => !isInComments(el));
    if (!timeEl) return null;
    if (timeEl.tagName.toLowerCase() === "time") {
      const datetime = timeEl.getAttribute("datetime");
      if (datetime) return datetime;
    }
    const text = getText(timeEl);
    return text || null;
  }
  function extractPostUrl4(root, id) {
    const anchor = findOwn3(root, [
      'a[href*="/explore/"]',
      'a[href*="/discovery/item/"]',
      'a[href*="/search_result/"]'
    ]);
    const href = anchor?.getAttribute("href");
    if (href) return toAbsoluteUrl(href);
    if (id) return `https://www.xiaohongshu.com/explore/${id}`;
    return null;
  }
  function isXhsMediaImage(el) {
    if (closestAny(el, AVATAR_OR_UI_SELECTORS)) return false;
    const url = el instanceof HTMLImageElement ? readImageUrl(el) : "";
    if (!url || !MEDIA_HOST_RE.test(url) || MEDIA_EXCLUDE_HOST_RE.test(url)) return false;
    return true;
  }
  function hasPlayIndicator(el) {
    const card = closestAny(el, [".note-card", ".note-item"]);
    if (card?.querySelector(".note-card-video") && el.closest(".note-card-img")) return true;
    const container = closestAny(el, [
      ".media-container",
      ".note-image-container",
      ".note-image-box",
      '[class*="video" i]',
      '[class*="media" i]'
    ]);
    if (!container) return false;
    if (container.matches('[class*="video" i]')) return true;
    return Boolean(
      container.querySelector(
        '[class*="play" i], [class*="Play"], svg[class*="play" i], [class*="video" i]'
      )
    );
  }
  function collectMediaEntries4(root) {
    const postRoot = normalizePostRoot4(root);
    const entries = [];
    const seenUrls = /* @__PURE__ */ new Set();
    const usedElements = /* @__PURE__ */ new Set();
    const handledVideoContainers = /* @__PURE__ */ new Set();
    const videoPosterUrls = /* @__PURE__ */ new Set();
    const addEntry = (el, item) => {
      if (!item.url || seenUrls.has(item.url) || usedElements.has(el)) return;
      seenUrls.add(item.url);
      usedElements.add(el);
      entries.push({ el, item: { ...item, index: entries.length } });
    };
    for (const video of findOwnAll3(postRoot, ["video"])) {
      if (closestAny(video, AVATAR_OR_UI_SELECTORS)) continue;
      const poster = normalizeImageUrl(video.getAttribute("poster"));
      const url = readVideoUrl(video);
      if (!url) continue;
      if (poster) videoPosterUrls.add(poster);
      const container = closestAny(video, [".media-container", '[class*="video" i]']);
      if (container) handledVideoContainers.add(container);
      addEntry(video, {
        type: "video",
        url,
        thumbnail: poster || null,
        alt: video.getAttribute("aria-label") ?? "",
        width: parseDimension(video.getAttribute("width")) ?? (video.videoWidth || null),
        height: parseDimension(video.getAttribute("height")) ?? (video.videoHeight || null)
      });
    }
    for (const img of findOwnAll3(postRoot, MEDIA_IMAGE_SELECTORS3)) {
      if (!isXhsMediaImage(img) || usedElements.has(img)) continue;
      const container = closestAny(img, [
        ".media-container",
        ".note-image-container",
        ".note-image-box",
        '[class*="video" i]',
        '[class*="media" i]'
      ]);
      if (container && handledVideoContainers.has(container)) continue;
      const url = readImageUrl(img);
      if (!url) continue;
      if (videoPosterUrls.has(url)) continue;
      const isVideoCover = !container?.querySelector("video") && hasPlayIndicator(img);
      addEntry(img, {
        type: isVideoCover ? "video" : "image",
        url,
        thumbnail: isVideoCover ? url : null,
        alt: img.getAttribute("alt") ?? "",
        width: img.naturalWidth || parseDimension(img.getAttribute("width")) || null,
        height: img.naturalHeight || parseDimension(img.getAttribute("height")) || null
      });
    }
    return entries;
  }
  function removeHoverElements(root) {
    for (const el of Array.from(root.querySelectorAll('[class*="hover" i]'))) {
      if (el === root) continue;
      if (el.querySelector("img, video, picture") || el.matches(".media-container, .note-container")) {
        continue;
      }
      if (normalizeWhitespace(el.textContent ?? "").length <= 40) el.remove();
    }
  }
  var xiaohongshuAdapter = {
    id: "xiaohongshu",
    defaultWidth: 600,
    defaultWidthFor(environment) {
      return resolveAdapterDefaultWidth(environment, 600, 390);
    },
    match(url) {
      if (url.protocol !== "https:") return false;
      const host = url.hostname.toLowerCase();
      return host === "xiaohongshu.com" || host === "www.xiaohongshu.com" || host === "m.xiaohongshu.com";
    },
    isPostRoot(el) {
      return isXhsPostRoot(el);
    },
    getPostId(root) {
      const postRoot = normalizePostRoot4(root);
      const direct = extractXhsIdFromRoot(postRoot);
      if (direct) return direct;
      for (const anchor of findOwnAll3(postRoot, [
        'a[href*="/explore/"]',
        'a[href*="/discovery/item/"]',
        'a[href*="/search_result/"]'
      ])) {
        const id = extractNoteIdFromHref(anchor.getAttribute("href"));
        if (id) return id;
      }
      return extractNoteIdFromHref(location.href);
    },
    collectMeta(root) {
      const postRoot = normalizePostRoot4(root);
      const author = extractAuthor4(postRoot);
      const id = this.getPostId(postRoot);
      return {
        id,
        site: "xiaohongshu",
        url: extractPostUrl4(postRoot, id),
        authorName: author.name,
        authorHandle: author.handle,
        authorAvatar: author.avatar,
        text: extractText4(postRoot),
        timestamp: extractTimestamp4(postRoot)
      };
    },
    getMedia(root) {
      return collectMediaEntries4(root).map((entry) => entry.item);
    },
    getMediaElements(root) {
      return collectMediaEntries4(root).map((entry) => entry.el);
    },
    sanitizeClone(clone) {
      if (!isElement(clone)) return;
      sanitizeCommon(clone, [
        "textarea",
        "input",
        "select",
        "[contenteditable]",
        '[class*="comment-input" i]',
        '[class*="commentInput" i]',
        '[class*="input-box" i]',
        '[class*="hover-mask" i]',
        '[class*="hoverMask" i]',
        '[class*="hover-layer" i]',
        '[class*="hoverLayer" i]',
        '[class*="hover-action" i]',
        '[class*="hoverAction" i]',
        '[class*="hover-button" i]',
        '[class*="hoverButton" i]',
        '[class*="tooltip" i]',
        '[class*="popover" i]',
        '[class*="swiper-button"]',
        ".note-card-ads-label",
        '[class*="launch-app" i]',
        ".xhs-ai-note-select-layer__mask",
        ".xhs-ai-note-select-layer__view-detail"
      ]);
      removeHoverElements(clone);
    }
  };

  // src/core/registry.ts
  var siteAdapters = [
    xComAdapter,
    weiboAdapter,
    xiaohongshuAdapter,
    instagramAdapter
  ];
  function resolveAdapter(url) {
    for (const adapter of siteAdapters) {
      if (adapter.match(url)) return adapter;
    }
    return null;
  }

  // src/core/selector.ts
  var HOST_ID5 = "fly-card-host";
  var STAGING_SELECTOR5 = "[data-fly-card-staging]";
  function findOutermostPostRoot(adapter, target) {
    let node = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
    let found = null;
    while (node) {
      if (node.id === HOST_ID5 || node.closest(STAGING_SELECTOR5)) return null;
      if (adapter.isPostRoot(node)) found = node;
      node = node.parentElement;
    }
    return found;
  }
  var SelectionController = class {
    active = false;
    hoveredRoot = null;
    rafId = 0;
    adapter;
    overlay;
    host;
    hooks;
    constructor(adapter, overlay, host, hooks) {
      this.adapter = adapter;
      this.overlay = overlay;
      this.host = host;
      this.hooks = hooks;
    }
    isActive() {
      return this.active;
    }
    setActive(active) {
      if (active === this.active) return;
      this.active = active;
      if (active) {
        this.attach();
        this.scheduleRefresh();
      } else {
        this.detach();
        this.hoveredRoot = null;
        this.overlay.clear();
      }
    }
    refresh() {
      this.scheduleRefresh();
    }
    attach() {
      if (this.hoverEnabled()) {
        window.addEventListener("pointermove", this.onPointerMove, { capture: true, passive: true });
        document.addEventListener("pointerleave", this.onPointerLeave, true);
      }
      window.addEventListener("click", this.onClick, true);
      window.addEventListener("auxclick", this.onClick, true);
      window.addEventListener("scroll", this.onScroll, { capture: true, passive: true });
      window.addEventListener("resize", this.onResize, { passive: true });
    }
    detach() {
      window.removeEventListener("pointermove", this.onPointerMove, true);
      window.removeEventListener("click", this.onClick, true);
      window.removeEventListener("auxclick", this.onClick, true);
      window.removeEventListener("scroll", this.onScroll, true);
      window.removeEventListener("resize", this.onResize);
      document.removeEventListener("pointerleave", this.onPointerLeave, true);
      if (this.rafId) {
        window.cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    }
    hoverEnabled() {
      return !isTouchPrimary();
    }
    isOwnUiTarget(target) {
      return target instanceof Node && (target === this.host || this.host.contains(target));
    }
    onPointerMove = (event) => {
      if (!this.active) return;
      if (this.isOwnUiTarget(event.target)) {
        if (this.hoveredRoot !== null) {
          this.hoveredRoot = null;
          this.scheduleRefresh();
        }
        return;
      }
      const root = findOutermostPostRoot(this.adapter, event.target);
      if (root !== this.hoveredRoot) {
        this.hoveredRoot = root;
        this.scheduleRefresh();
      }
    };
    onClick = (event) => {
      if (!this.active) return;
      if (this.isOwnUiTarget(event.target)) return;
      const root = findOutermostPostRoot(this.adapter, event.target);
      if (!root) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      this.hooks.onToggle(root);
      const touchInteraction = !this.hoverEnabled() || typeof PointerEvent !== "undefined" && event instanceof PointerEvent && event.pointerType === "touch";
      this.hoveredRoot = touchInteraction ? null : root;
      this.scheduleRefresh();
    };
    onScroll = () => {
      if (this.active) this.scheduleRefresh();
    };
    onResize = () => {
      if (this.active) this.scheduleRefresh();
    };
    onPointerLeave = () => {
      if (!this.active || this.hoveredRoot === null) return;
      this.hoveredRoot = null;
      this.scheduleRefresh();
    };
    scheduleRefresh() {
      if (!this.active || this.rafId) return;
      this.rafId = window.requestAnimationFrame(() => {
        this.rafId = 0;
        if (this.active) this.renderOverlay();
      });
    }
    isVisibleRect(rect) {
      if (rect.width <= 0 || rect.height <= 0) return false;
      if (rect.bottom < 0 || rect.top > window.innerHeight) return false;
      return true;
    }
    renderOverlay() {
      const selected = [];
      for (const root of this.hooks.getSelectedRoots()) {
        if (!root.isConnected) continue;
        const rect = root.getBoundingClientRect();
        if (!this.isVisibleRect(rect)) continue;
        const index = this.hooks.getIndex(root);
        if (index !== null) selected.push({ rect, index });
      }
      let hover = null;
      if (this.hoveredRoot && this.hoveredRoot.isConnected) {
        const rect = this.hoveredRoot.getBoundingClientRect();
        if (this.isVisibleRect(rect)) {
          const index = this.hooks.getIndex(this.hoveredRoot);
          hover = {
            rect,
            label: index !== null ? String(index) : "+",
            selected: index !== null
          };
        }
      }
      this.overlay.render(selected, hover);
    }
  };

  // src/core/resources.ts
  var CSS_URL_RE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/gi;
  var RESOURCE_TIMEOUT_MS = 1e4;
  async function fetchWithTimeout(url, timeoutMs = RESOURCE_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        mode: "cors",
        credentials: "omit",
        // <img> loads can populate a CORS-less cache entry that a later cors fetch reuses.
        cache: "no-store",
        signal: controller.signal
      });
    } finally {
      window.clearTimeout(timer);
    }
  }
  function createResourceCache() {
    return /* @__PURE__ */ new Map();
  }
  function createFontCache() {
    return /* @__PURE__ */ new Map();
  }
  function isInlinableUrl(value) {
    const trimmed = value.trim();
    if (!trimmed) return false;
    if (trimmed.startsWith("data:") || trimmed.startsWith("#")) return false;
    return true;
  }
  function bytesToBase64(bytes) {
    let binary = "";
    const chunkSize = 32768;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const chunk = bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length));
      let part = "";
      for (let i = 0; i < chunk.length; i += 1) {
        part += String.fromCharCode(chunk[i] ?? 0);
      }
      binary += part;
    }
    return btoa(binary);
  }
  function inferMimeFromUrl(url, fallback) {
    try {
      const parsed = new URL(url);
      const path = parsed.pathname.toLowerCase();
      if (path.endsWith(".woff2")) return "font/woff2";
      if (path.endsWith(".woff")) return "font/woff";
      if (path.endsWith(".ttf")) return "font/ttf";
      if (path.endsWith(".otf")) return "font/otf";
      if (path.endsWith(".png")) return "image/png";
      if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
      if (path.endsWith(".webp")) return "image/webp";
      if (path.endsWith(".gif")) return "image/gif";
      if (path.endsWith(".svg")) return "image/svg+xml";
      const format = parsed.searchParams.get("format")?.toLowerCase();
      if (format === "jpg" || format === "jpeg") return "image/jpeg";
      if (format === "png") return "image/png";
      if (format === "webp") return "image/webp";
      if (format === "gif") return "image/gif";
      if (format === "svg") return "image/svg+xml";
    } catch {
      return fallback;
    }
    return fallback;
  }
  async function blobToDataUrl(blob, urlHint) {
    let typedBlob = blob;
    if (!blob.type || blob.type === "application/octet-stream") {
      const inferred = inferMimeFromUrl(urlHint, "application/octet-stream");
      typedBlob = new Blob([blob], { type: inferred });
    }
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(new Error(`FileReader failed for ${urlHint}`));
      reader.readAsDataURL(typedBlob);
    });
  }
  async function imageUrlToDataUrl(url) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    await new Promise((resolve, reject) => {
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
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas unavailable");
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL("image/png");
  }
  async function fetchAsDataUrl(rawUrl, cache, warnings) {
    const trimmed = rawUrl.trim();
    if (!trimmed) return rawUrl;
    if (trimmed.startsWith("data:")) return trimmed;
    const absolute = toAbsoluteUrl(trimmed);
    const cached = cache.get(absolute);
    if (cached) return cached;
    const pending = (async () => {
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
  async function fetchAsFontDataUrl(rawUrl, formatHint, cache, warnings) {
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith("data:")) return trimmed;
    const absolute = toAbsoluteUrl(trimmed);
    const cached = cache.get(absolute);
    if (cached) return cached;
    const pending = (async () => {
      try {
        const response = await fetchWithTimeout(absolute);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const buffer = await response.arrayBuffer();
        const normalizedFormat = (formatHint ?? "").toLowerCase();
        const mime = normalizedFormat.startsWith("woff2") || absolute.includes(".woff2") ? "font/woff2" : normalizedFormat.startsWith("woff") || absolute.includes(".woff") ? "font/woff" : normalizedFormat.startsWith("ttf") || absolute.includes(".ttf") ? "font/ttf" : normalizedFormat.startsWith("otf") || absolute.includes(".otf") ? "font/otf" : "font/woff2";
        return `data:${mime};base64,${bytesToBase64(new Uint8Array(buffer))}`;
      } catch {
        warnings.push(`字体加载失败：${absolute}`);
        return null;
      }
    })();
    cache.set(absolute, pending);
    return pending;
  }
  function collectCssUrls(value) {
    if (!value || !value.includes("url(")) return [];
    const urls = /* @__PURE__ */ new Set();
    CSS_URL_RE.lastIndex = 0;
    let match = CSS_URL_RE.exec(value);
    while (match) {
      const raw = (match[1] ?? match[2] ?? match[3] ?? "").trim();
      if (isInlinableUrl(raw)) urls.add(raw);
      match = CSS_URL_RE.exec(value);
    }
    return Array.from(urls);
  }
  async function replaceCssUrls(value, cache, warnings) {
    if (!value || !value.includes("url(")) return value;
    CSS_URL_RE.lastIndex = 0;
    const matches = Array.from(value.matchAll(CSS_URL_RE));
    if (!matches.length) return value;
    let output = "";
    let lastIndex = 0;
    for (const match of matches) {
      const index = match.index ?? 0;
      output += value.slice(lastIndex, index);
      const raw = (match[1] ?? match[2] ?? match[3] ?? "").trim();
      if (isInlinableUrl(raw)) {
        const dataUrl = await fetchAsDataUrl(raw, cache, warnings);
        output += `url("${dataUrl.replace(/"/g, "%22")}")`;
      } else {
        output += match[0];
      }
      lastIndex = index + match[0].length;
    }
    output += value.slice(lastIndex);
    return output;
  }

  // src/core/fonts.ts
  var FONT_FACE_BLOCK_RE = /@font-face\s*\{([^{}]*)\}/gi;
  var SRC_URL_RE = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)(?:\s*format\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\))?/gi;
  var cssTextCache = /* @__PURE__ */ new Map();
  var fontFacesPromise = null;
  var fontFacesSheetSignature = "";
  function stripQuotes(value) {
    const trimmed = value.trim();
    if (trimmed.startsWith('"') && trimmed.endsWith('"') || trimmed.startsWith("'") && trimmed.endsWith("'")) {
      return trimmed.slice(1, -1);
    }
    return trimmed;
  }
  function splitTopLevel(value, separator) {
    const parts = [];
    let current = "";
    let quote = null;
    let depth = 0;
    for (let i = 0; i < value.length; i += 1) {
      const char = value[i] ?? "";
      if (quote) {
        current += char;
        if (char === quote && value[i - 1] !== "\\") quote = null;
        continue;
      }
      if (char === '"' || char === "'") {
        quote = char;
        current += char;
        continue;
      }
      if (char === "(") depth += 1;
      if (char === ")") depth = Math.max(0, depth - 1);
      if (char === separator && depth === 0) {
        parts.push(current);
        current = "";
        continue;
      }
      current += char;
    }
    parts.push(current);
    return parts;
  }
  function parseDeclarations(body) {
    const declarations = /* @__PURE__ */ new Map();
    for (const part of splitTopLevel(body, ";")) {
      const colon = part.indexOf(":");
      if (colon < 0) continue;
      const name = part.slice(0, colon).trim().toLowerCase();
      const value = part.slice(colon + 1).trim();
      if (name && value) declarations.set(name, value);
    }
    return declarations;
  }
  function parseSrc(value) {
    const srcs = [];
    SRC_URL_RE.lastIndex = 0;
    let match = SRC_URL_RE.exec(value);
    while (match) {
      const url = (match[1] ?? match[2] ?? match[3] ?? "").trim();
      const format = (match[4] ?? match[5] ?? match[6] ?? "").trim().toLowerCase() || null;
      if (url) srcs.push({ url, format });
      match = SRC_URL_RE.exec(value);
    }
    return srcs;
  }
  function parseWeight(value) {
    const raw = value.trim() || "400";
    const lower = raw.toLowerCase();
    if (lower === "normal") return { min: 400, max: 400, raw };
    if (lower === "bold") return { min: 700, max: 700, raw };
    const numbers = raw.split(/\s+/).map((token) => Number.parseFloat(token)).filter((num) => Number.isFinite(num));
    if (!numbers.length) return { min: 400, max: 400, raw };
    const min = Math.min(...numbers);
    const max = Math.max(...numbers);
    return { min, max, raw };
  }
  function parseUnicodeRanges(value) {
    const ranges = [];
    for (const part of value.split(",")) {
      const token = part.trim();
      const match = /^u\+([0-9a-f?]+)(?:-([0-9a-f]+))?$/i.exec(token);
      if (!match) continue;
      const startRaw = match[1] ?? "";
      if (startRaw.includes("?")) {
        const start2 = Number.parseInt(startRaw.replace(/\?/g, "0"), 16);
        const end2 = Number.parseInt(startRaw.replace(/\?/g, "F"), 16);
        if (Number.isFinite(start2) && Number.isFinite(end2)) ranges.push([start2, end2]);
        continue;
      }
      const start = Number.parseInt(startRaw, 16);
      const end = match[2] ? Number.parseInt(match[2], 16) : start;
      if (Number.isFinite(start) && Number.isFinite(end)) ranges.push([start, end]);
    }
    return ranges;
  }
  function faceFromDeclarations(declarations) {
    const family = stripQuotes(declarations.get("font-family") ?? "");
    const src = parseSrc(declarations.get("src") ?? "");
    if (!family || !src.length) return null;
    const weight = parseWeight(declarations.get("font-weight") ?? "400");
    const style = (declarations.get("font-style") ?? "normal").trim().toLowerCase();
    const unicodeRangeRaw = declarations.get("unicode-range")?.trim() || null;
    const unicodeRanges = unicodeRangeRaw ? parseUnicodeRanges(unicodeRangeRaw) : [];
    return {
      family,
      src,
      weightMin: weight.min,
      weightMax: weight.max,
      weightRaw: weight.raw,
      style,
      unicodeRangeRaw,
      unicodeRanges
    };
  }
  function parseFontFaceCss(cssText) {
    const faces = [];
    FONT_FACE_BLOCK_RE.lastIndex = 0;
    let match = FONT_FACE_BLOCK_RE.exec(cssText);
    while (match) {
      const face = faceFromDeclarations(parseDeclarations(match[1] ?? ""));
      if (face) faces.push(face);
      match = FONT_FACE_BLOCK_RE.exec(cssText);
    }
    return faces;
  }
  function isFontFaceRule(rule) {
    if (typeof CSSFontFaceRule !== "undefined" && rule instanceof CSSFontFaceRule) return true;
    return rule.constructor?.name === "CSSFontFaceRule";
  }
  function parseFontFaceRule(rule) {
    const declarations = /* @__PURE__ */ new Map();
    for (const prop of ["font-family", "src", "font-weight", "font-style", "unicode-range"]) {
      const value = rule.style.getPropertyValue(prop);
      if (value) declarations.set(prop, value);
    }
    return faceFromDeclarations(declarations);
  }
  function fetchCssText(url) {
    const cached = cssTextCache.get(url);
    if (cached) return cached;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1e4);
    const pending = fetch(url, { mode: "cors", credentials: "omit", signal: controller.signal }).finally(() => window.clearTimeout(timer)).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    }).catch(() => "");
    cssTextCache.set(url, pending);
    return pending;
  }
  async function collectDocumentFontFaces() {
    const faces = [];
    const processedSheets = /* @__PURE__ */ new Set();
    for (const styleEl of Array.from(document.querySelectorAll("style"))) {
      faces.push(...parseFontFaceCss(styleEl.textContent ?? ""));
    }
    const fetchAndParse = async (href) => {
      if (!href || processedSheets.has(href)) return;
      processedSheets.add(href);
      const text = await fetchCssText(href);
      if (text) faces.push(...parseFontFaceCss(text));
    };
    const pendingFetches = [];
    for (const sheet of Array.from(document.styleSheets)) {
      const owner = sheet.ownerNode;
      if (owner && owner.nodeName.toLowerCase() === "style") continue;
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
    for (const link of Array.from(document.querySelectorAll('link[rel~="stylesheet"][href]'))) {
      const href = link.href;
      if (href && !processedSheets.has(href)) {
        pendingFetches.push(fetchAndParse(href));
      }
    }
    await Promise.all(pendingFetches);
    const seen = /* @__PURE__ */ new Set();
    const unique = [];
    for (const face of faces) {
      const key = `${face.family}|${face.weightRaw}|${face.style}|${face.unicodeRangeRaw ?? ""}|${face.src[0]?.url ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(face);
    }
    return unique;
  }
  function loadDocumentFontFaces() {
    const links = Array.from(document.querySelectorAll('link[rel~="stylesheet"][href]')).map((link) => link.href).join("|");
    const inlineCount = Array.from(document.querySelectorAll("style")).filter(
      (styleEl) => !styleEl.closest("[data-fly-card-staging]")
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
  function parseFamilyList(value) {
    return splitTopLevel(value, ",").map((part) => stripQuotes(part)).filter(Boolean);
  }
  function fontContainsCodePoint(face, codePoints) {
    if (!face.unicodeRanges.length) return true;
    if (!codePoints.size) return false;
    for (const codePoint of codePoints) {
      for (const [start, end] of face.unicodeRanges) {
        if (codePoint >= start && codePoint <= end) return true;
      }
    }
    return false;
  }
  function quoteFontFamily(family) {
    if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(family)) return family;
    return `"${family.replace(/"/g, '\\"')}"`;
  }
  function inferFormat(url, format) {
    if (format) {
      if (format.startsWith("woff2")) return "woff2";
      if (format.startsWith("woff")) return "woff";
      if (format.startsWith("truetype")) return "truetype";
      if (format.startsWith("opentype")) return "opentype";
      return format;
    }
    if (url.includes(".woff2")) return "woff2";
    if (url.includes(".woff")) return "woff";
    if (url.includes(".ttf")) return "truetype";
    if (url.includes(".otf")) return "opentype";
    return null;
  }
  function pickFontSrc(srcs) {
    if (!srcs.length) return null;
    const woff2 = srcs.find(
      (src) => src.format?.startsWith("woff2") || src.url.includes(".woff2")
    );
    return woff2 ?? srcs[0] ?? null;
  }
  async function buildEmbeddedFontCss(usedTextStyles, textCodePoints, fontCache2, warnings) {
    if (!usedTextStyles.length || !textCodePoints.size) return "";
    const usage = /* @__PURE__ */ new Map();
    for (const style of usedTextStyles) {
      for (const family of parseFamilyList(style.fontFamily)) {
        const key = family.toLowerCase();
        let entry = usage.get(key);
        if (!entry) {
          entry = { weights: /* @__PURE__ */ new Set(), styles: /* @__PURE__ */ new Set() };
          usage.set(key, entry);
        }
        entry.weights.add(style.fontWeight);
        entry.styles.add(style.fontStyle.toLowerCase());
      }
    }
    const faces = await loadDocumentFontFaces();
    const candidatesByFamily = /* @__PURE__ */ new Map();
    for (const face of faces) {
      const key = face.family.toLowerCase();
      if (!usage.has(key)) continue;
      if (!fontContainsCodePoint(face, textCodePoints)) continue;
      const entry = usage.get(key);
      if (entry && !entry.styles.has(face.style) && face.style !== "normal") continue;
      const list = candidatesByFamily.get(key) ?? [];
      list.push(face);
      candidatesByFamily.set(key, list);
    }
    const selected = /* @__PURE__ */ new Set();
    for (const [familyKey, entry] of usage) {
      const candidates = candidatesByFamily.get(familyKey);
      if (!candidates?.length) continue;
      for (const weight of entry.weights) {
        let matches = candidates.filter(
          (face) => weight >= face.weightMin && weight <= face.weightMax
        );
        if (!matches.length) {
          let bestDistance = Number.POSITIVE_INFINITY;
          for (const face of candidates) {
            const distance = weight < face.weightMin ? face.weightMin - weight : weight > face.weightMax ? weight - face.weightMax : 0;
            if (distance < bestDistance) bestDistance = distance;
          }
          matches = candidates.filter((face) => {
            const distance = weight < face.weightMin ? face.weightMin - weight : weight > face.weightMax ? weight - face.weightMax : 0;
            return distance === bestDistance;
          });
        }
        for (const face of matches) selected.add(face);
      }
    }
    const rules = [];
    const fetched = /* @__PURE__ */ new Set();
    for (const face of selected) {
      const src = pickFontSrc(face.src);
      if (!src) continue;
      const key = `${face.family}|${face.weightRaw}|${face.style}|${src.url}|${face.unicodeRangeRaw ?? ""}`;
      if (fetched.has(key)) continue;
      fetched.add(key);
      const dataUrl = await fetchAsFontDataUrl(src.url, src.format, fontCache2, warnings);
      if (!dataUrl) continue;
      const format = inferFormat(src.url, src.format);
      const formatPart = format ? ` format("${format}")` : "";
      const unicodePart = face.unicodeRangeRaw ? `;unicode-range:${face.unicodeRangeRaw}` : "";
      rules.push(
        `@font-face{font-family:${quoteFontFamily(face.family)};src:url("${dataUrl}")${formatPart};font-weight:${face.weightRaw};font-style:${face.style};font-display:block${unicodePart}}`
      );
    }
    return rules.join("\n");
  }

  // src/core/svg.ts
  var URL_REF_RE = /url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/gi;
  function collectRefs(root, refs) {
    const elements = [root, ...root.querySelectorAll("*")];
    for (const el of elements) {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const value = attr.value;
        if ((name === "href" || name === "xlink:href") && value.startsWith("#")) {
          refs.add(safeDecodeUriComponent(value.slice(1)));
        }
        if (value.includes("url(")) {
          URL_REF_RE.lastIndex = 0;
          let match = URL_REF_RE.exec(value);
          while (match) {
            const id = match[2];
            if (id) refs.add(safeDecodeUriComponent(id));
            match = URL_REF_RE.exec(value);
          }
        }
      }
    }
  }
  function rewriteIdReferences(root, idMap) {
    const elements = [root, ...root.querySelectorAll("*")];
    for (const el of elements) {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        let value = attr.value;
        if ((name === "href" || name === "xlink:href") && value.startsWith("#")) {
          const mapped = idMap.get(safeDecodeUriComponent(value.slice(1)));
          if (mapped) {
            el.setAttribute(attr.name, `#${mapped}`);
            continue;
          }
        }
        if (value.includes("url(")) {
          value = value.replace(URL_REF_RE, (full, quote, id) => {
            const mapped = idMap.get(safeDecodeUriComponent(id));
            return mapped ? `url(${quote}#${mapped}${quote})` : full;
          });
          if (value !== attr.value) el.setAttribute(attr.name, value);
        }
      }
    }
  }
  function cloneWithUniqueIds(source, prefix) {
    const cloned = source.cloneNode(true);
    const idMap = /* @__PURE__ */ new Map();
    const elements = [cloned, ...cloned.querySelectorAll("[id]")];
    for (const el of elements) {
      const oldId = el.id;
      if (!oldId) continue;
      const newId = `${prefix}-${oldId}`;
      idMap.set(oldId, newId);
      el.id = newId;
    }
    if (idMap.size) rewriteIdReferences(cloned, idMap);
    return cloned;
  }
  function getUseHref(use) {
    return use.getAttribute("href") ?? use.getAttribute("xlink:href") ?? use.getAttributeNS(XLINK_NS, "href") ?? null;
  }
  function replaceUseElement(use, doc, prefix) {
    const href = getUseHref(use);
    if (!href || !href.startsWith("#")) return false;
    const id = safeDecodeUriComponent(href.slice(1));
    const target = doc.getElementById(id);
    if (!target || target.namespaceURI !== SVG_NS) return false;
    if (target === use) return false;
    const tag = target.tagName.toLowerCase();
    if (tag === "symbol") {
      const clonedSymbol = cloneWithUniqueIds(target, prefix);
      const nested = doc.createElementNS(SVG_NS, "svg");
      for (const attr of Array.from(use.attributes)) {
        if (attr.name === "href" || attr.name === "xlink:href" || attr.name === "id") continue;
        nested.setAttribute(attr.name, attr.value);
      }
      for (const attr of Array.from(clonedSymbol.attributes)) {
        if (attr.name === "id") continue;
        if (!nested.hasAttribute(attr.name)) nested.setAttribute(attr.name, attr.value);
      }
      const viewBox = clonedSymbol.getAttribute("viewBox") ?? use.getAttribute("viewBox");
      if (viewBox) nested.setAttribute("viewBox", viewBox);
      if (!nested.hasAttribute("width")) nested.setAttribute("width", "100%");
      if (!nested.hasAttribute("height")) nested.setAttribute("height", "100%");
      for (const child of Array.from(clonedSymbol.childNodes)) {
        nested.appendChild(child);
      }
      use.replaceWith(nested);
      return true;
    }
    const group = doc.createElementNS(SVG_NS, "g");
    for (const attr of Array.from(use.attributes)) {
      if (attr.name === "href" || attr.name === "xlink:href" || attr.name === "id" || attr.name === "x" || attr.name === "y" || attr.name === "width" || attr.name === "height") {
        continue;
      }
      group.setAttribute(attr.name, attr.value);
    }
    const x = Number.parseFloat(use.getAttribute("x") ?? "0");
    const y = Number.parseFloat(use.getAttribute("y") ?? "0");
    const transforms = [];
    const existingTransform = use.getAttribute("transform");
    if (existingTransform) transforms.push(existingTransform);
    if (Number.isFinite(x) && x !== 0) transforms.push(`translate(${x} 0)`);
    if (Number.isFinite(y) && y !== 0) transforms.push(`translate(0 ${y})`);
    if (transforms.length) group.setAttribute("transform", transforms.join(" "));
    group.appendChild(cloneWithUniqueIds(target, prefix));
    use.replaceWith(group);
    return true;
  }
  function resolveSvgUse(clone, doc) {
    let counter = 0;
    let remaining = true;
    let guard = 0;
    while (remaining && guard < 50) {
      remaining = false;
      guard += 1;
      for (const use of Array.from(clone.querySelectorAll("use"))) {
        counter += 1;
        if (replaceUseElement(use, doc, `fc-s${counter}`)) {
          remaining = true;
        }
      }
    }
  }
  function inlineReferencedDefs(clone, doc, existingContainer) {
    const container = existingContainer ?? doc.createElementNS(SVG_NS, "svg");
    let defs = container.querySelector(":scope > defs");
    if (!defs) {
      defs = doc.createElementNS(SVG_NS, "defs");
      container.appendChild(defs);
    }
    const knownIds = /* @__PURE__ */ new Set();
    for (const el of [clone, ...clone.querySelectorAll("[id]"), ...container.querySelectorAll("[id]")]) {
      if (el.id) knownIds.add(el.id);
    }
    const pending = /* @__PURE__ */ new Set();
    collectRefs(clone, pending);
    const added = [];
    while (pending.size) {
      const id = pending.values().next().value;
      if (!id) break;
      pending.delete(id);
      if (knownIds.has(id)) continue;
      const target = doc.getElementById(id);
      if (!target || target.namespaceURI !== SVG_NS) continue;
      const clonedDef = target.cloneNode(true);
      for (const bad of Array.from(clonedDef.querySelectorAll("script, style"))) {
        bad.remove();
      }
      for (const inner of [clonedDef, ...clonedDef.querySelectorAll("[id]")]) {
        if (inner.id) knownIds.add(inner.id);
      }
      collectRefs(clonedDef, pending);
      defs.appendChild(clonedDef);
      added.push(id);
    }
    if (!existingContainer && !added.length) return null;
    if (!existingContainer) {
      container.setAttribute("aria-hidden", "true");
      container.setAttribute("width", "0");
      container.setAttribute("height", "0");
      container.setAttribute("focusable", "false");
      container.style.cssText = "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;";
    }
    return container;
  }
  function resolveSvgReferences(clone, doc) {
    resolveSvgUse(clone, doc);
    return inlineReferencedDefs(clone, doc, null);
  }
  function stripInvalidXmlChars(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let current = walker.nextNode();
    while (current) {
      const text = current.nodeValue;
      if (text && /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) {
        current.nodeValue = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
      }
      current = walker.nextNode();
    }
  }
  function utf8ToBase64(value) {
    const bytes = new TextEncoder().encode(value);
    return bytesToBase64(bytes);
  }
  function buildSvgDataUrl(svgMarkup) {
    return `data:image/svg+xml;base64,${utf8ToBase64(svgMarkup)}`;
  }
  async function rasterizeSvgToCanvas(svgMarkup, pixelWidth, pixelHeight, backgroundColor = "#000000") {
    assertCanvasSizeSupported(pixelWidth, pixelHeight, "单帖图片");
    const dataUrl = buildSvgDataUrl(svgMarkup);
    const img = new Image();
    img.decoding = "async";
    await new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error("SVG 渲染超时（资源加载超时）"));
      }, 15e3);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve();
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error("SVG 图像加载失败（foreignObject 渲染异常）"));
      };
      img.src = dataUrl;
    });
    if (typeof img.decode === "function") {
      try {
        await img.decode();
      } catch {
      }
    }
    const canvas = document.createElement("canvas");
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法获取 2D 画布上下文");
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    try {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.getImageData(0, 0, 1, 1);
    } catch (error) {
      if (error instanceof DOMException && error.name === "SecurityError") {
        throw new Error("画布被跨域资源污染（Canvas taint）");
      }
      throw error;
    }
    await nextFrame();
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  // src/core/media-selection.ts
  var HIDDEN_MEDIA_ATTR = "data-fly-card-media-hidden";
  var SINGLE_MEDIA_ATTR = "data-fly-card-single-media";
  var SINGLE_IMAGE_MAX_HEIGHT = 510;
  function isMediaHidden(el) {
    return el.closest(`[${HIDDEN_MEDIA_ATTR}]`) !== null;
  }
  function lowestCommonAncestor(elements) {
    let ancestor = elements[0] ?? null;
    for (let i = 1; i < elements.length && ancestor; i += 1) {
      const el = elements[i];
      if (!el) continue;
      while (ancestor && !ancestor.contains(el)) {
        ancestor = ancestor.parentElement;
      }
    }
    return ancestor;
  }
  function hasContentOutside(parent, child) {
    for (const node of Array.from(parent.childNodes)) {
      if (node === child) continue;
      if (node.nodeType === Node.TEXT_NODE) {
        if ((node.nodeValue ?? "").trim()) return true;
        continue;
      }
      if (!(node instanceof Element)) continue;
      if (node.matches('button, svg, script, style, [hidden], [aria-hidden="true"], .sr-only')) {
        continue;
      }
      if ((node.textContent ?? "").trim()) return true;
      if (node.querySelector("img, video, picture, canvas, iframe")) return true;
    }
    return false;
  }
  function findMediaGroupRoot(lca, clone) {
    let root = lca;
    while (root.parentElement && root.parentElement !== clone) {
      const parent = root.parentElement;
      if (hasContentOutside(parent, root)) break;
      root = parent;
    }
    return root;
  }
  function findMediaCell(mediaEl, lca) {
    let node = mediaEl;
    while (node && node.parentElement && node.parentElement !== lca) {
      node = node.parentElement;
    }
    return node && node.parentElement === lca ? node : null;
  }
  function parseDimension3(value) {
    if (!value) return null;
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  function parseInlineAspectRatio(style) {
    if (!style) return null;
    const match = /aspect-ratio\s*:\s*([\d.]+)(?:\s*\/\s*([\d.]+))?/i.exec(style);
    if (!match) return null;
    const width = Number.parseFloat(match[1] ?? "");
    const height = match[2] ? Number.parseFloat(match[2]) : 1;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return null;
    }
    return { width, height };
  }
  function resolveAspectRatio(mediaEl, cell, mediaItem) {
    if (mediaEl instanceof HTMLImageElement) {
      if (mediaEl.naturalWidth > 0 && mediaEl.naturalHeight > 0) {
        return { width: mediaEl.naturalWidth, height: mediaEl.naturalHeight };
      }
      const width = parseDimension3(mediaEl.getAttribute("width"));
      const height = parseDimension3(mediaEl.getAttribute("height"));
      if (width && height) return { width, height };
    }
    if (mediaEl instanceof HTMLVideoElement) {
      if (mediaEl.videoWidth > 0 && mediaEl.videoHeight > 0) {
        return { width: mediaEl.videoWidth, height: mediaEl.videoHeight };
      }
      const posterImg = cell?.querySelector("img");
      if (posterImg) {
        const width = posterImg.naturalWidth || parseDimension3(posterImg.getAttribute("width"));
        const height = posterImg.naturalHeight || parseDimension3(posterImg.getAttribute("height"));
        if (width && height) return { width, height };
      }
    }
    if (mediaItem?.width && mediaItem.height) {
      return { width: mediaItem.width, height: mediaItem.height };
    }
    if (cell) {
      const candidates = [cell, ...Array.from(cell.querySelectorAll('[style*="aspect-ratio"]'))];
      for (const candidate of candidates) {
        const ratio = parseInlineAspectRatio(candidate.getAttribute("style"));
        if (ratio) return ratio;
      }
    }
    return null;
  }
  function hideElement(el) {
    el.setAttribute(HIDDEN_MEDIA_ATTR, "");
    if (el instanceof HTMLElement) {
      el.style.setProperty("display", "none", "important");
    }
  }
  function applySingleMediaLayout(clone, allCloneMedia, selectedMedia, mediaItem) {
    const lca = lowestCommonAncestor(allCloneMedia);
    if (!lca || lca === clone) return false;
    const groupRoot = findMediaGroupRoot(lca, clone);
    const parent = groupRoot.parentElement;
    if (!parent) return false;
    if (!(selectedMedia instanceof HTMLElement)) return false;
    const cell = findMediaCell(selectedMedia, lca);
    const ratio = resolveAspectRatio(selectedMedia, cell, mediaItem);
    const wrapper = clone.ownerDocument.createElement("div");
    wrapper.setAttribute(SINGLE_MEDIA_ATTR, "");
    wrapper.style.setProperty("display", "block");
    wrapper.style.setProperty("width", "100%");
    wrapper.style.setProperty("max-width", "100%");
    wrapper.style.setProperty("margin", "0");
    wrapper.style.setProperty("padding", "0");
    wrapper.style.setProperty("border", "0");
    wrapper.style.setProperty("border-radius", "0");
    wrapper.style.setProperty("background-color", "transparent");
    wrapper.style.setProperty("overflow", "hidden");
    if (ratio) {
      wrapper.style.setProperty("aspect-ratio", `${ratio.width} / ${ratio.height}`);
      const numeric = ratio.width / ratio.height;
      if (numeric < 1) {
        wrapper.style.setProperty(
          "max-width",
          `${Math.round(SINGLE_IMAGE_MAX_HEIGHT * numeric)}px`
        );
      }
    }
    selectedMedia.style.setProperty("width", "100%");
    selectedMedia.style.setProperty("height", "100%");
    selectedMedia.style.setProperty("max-width", "100%");
    selectedMedia.style.setProperty("max-height", "none");
    selectedMedia.style.setProperty("display", "block");
    selectedMedia.style.setProperty("position", "static");
    selectedMedia.style.setProperty("object-fit", "cover");
    selectedMedia.style.setProperty("transform", "none");
    wrapper.appendChild(selectedMedia);
    hideElement(groupRoot);
    parent.insertBefore(wrapper, groupRoot.nextSibling);
    return true;
  }
  function hideUnselectedMediaCells(clone, allCloneMedia, selectedCloneMedia) {
    const lca = lowestCommonAncestor(allCloneMedia);
    if (!lca || lca === clone) return false;
    const selected = new Set(selectedCloneMedia);
    const cells = /* @__PURE__ */ new Map();
    for (const mediaEl of allCloneMedia) {
      const cell = findMediaCell(mediaEl, lca) ?? mediaEl;
      const list = cells.get(cell) ?? [];
      list.push(mediaEl);
      cells.set(cell, list);
    }
    let hid = false;
    for (const [cell, mediaEls] of cells) {
      if (mediaEls.some((el) => selected.has(el))) continue;
      hideElement(cell);
      hid = true;
    }
    return hid;
  }
  function applyMediaSelection(clone, adapter, originalRoot, originalByClone, mediaSelection) {
    if (!mediaSelection || !mediaSelection.length) return false;
    if (!adapter.getMediaElements) return false;
    const mediaElements = adapter.getMediaElements(originalRoot);
    const mediaItems = adapter.getMedia(originalRoot);
    if (mediaElements.length < 2) return false;
    if (mediaSelection.length >= mediaElements.length) return false;
    const selectedIndices = new Set(mediaSelection);
    const selectedOriginal = /* @__PURE__ */ new Set();
    mediaElements.forEach((el, index) => {
      if (selectedIndices.has(index)) selectedOriginal.add(el);
    });
    if (!selectedOriginal.size || selectedOriginal.size >= mediaElements.length) return false;
    const allOriginal = new Set(mediaElements);
    const allCloneMedia = [];
    const selectedCloneMedia = [];
    for (const [cloneEl, originalEl] of originalByClone) {
      if (!allOriginal.has(originalEl)) continue;
      allCloneMedia.push(cloneEl);
      if (selectedOriginal.has(originalEl)) selectedCloneMedia.push(cloneEl);
    }
    if (!selectedCloneMedia.length || selectedCloneMedia.length >= allCloneMedia.length) {
      return false;
    }
    if (selectedCloneMedia.length === 1) {
      const selected = selectedCloneMedia[0];
      if (!selected) return false;
      const originalEl = originalByClone.get(selected);
      const index = originalEl ? mediaElements.indexOf(originalEl) : -1;
      return applySingleMediaLayout(
        clone,
        allCloneMedia,
        selected,
        index >= 0 ? mediaItems[index] : void 0
      );
    }
    return hideUnselectedMediaCells(clone, allCloneMedia, selectedCloneMedia);
  }
  function stripHiddenMedia(clone) {
    const hiddenRoots = Array.from(clone.querySelectorAll(`[${HIDDEN_MEDIA_ATTR}]`));
    for (const root of hiddenRoots) {
      for (const el of [root, ...Array.from(root.querySelectorAll("img, video, source, iframe, object"))]) {
        if (el instanceof HTMLImageElement || el instanceof HTMLVideoElement) {
          el.removeAttribute("src");
          el.removeAttribute("srcset");
          el.removeAttribute("poster");
          el.removeAttribute("sizes");
        } else if (el instanceof HTMLSourceElement) {
          el.removeAttribute("src");
          el.removeAttribute("srcset");
        } else if (el instanceof HTMLIFrameElement) {
          el.removeAttribute("src");
        } else if (el instanceof HTMLObjectElement) {
          el.removeAttribute("data");
        }
      }
    }
  }

  // src/core/style.ts
  var HTML_PROPERTIES = [
    "display",
    "position",
    "top",
    "right",
    "bottom",
    "left",
    "inset",
    "inset-block",
    "inset-inline",
    "inset-block-start",
    "inset-block-end",
    "inset-inline-start",
    "inset-inline-end",
    "box-sizing",
    "width",
    "height",
    "min-width",
    "min-height",
    "max-width",
    "max-height",
    "aspect-ratio",
    "margin-top",
    "margin-right",
    "margin-bottom",
    "margin-left",
    "margin-block-start",
    "margin-block-end",
    "margin-inline-start",
    "margin-inline-end",
    "padding-top",
    "padding-right",
    "padding-bottom",
    "padding-left",
    "padding-block-start",
    "padding-block-end",
    "padding-inline-start",
    "padding-inline-end",
    "overflow",
    "overflow-x",
    "overflow-y",
    "overflow-wrap",
    "word-break",
    "flex-direction",
    "flex-wrap",
    "flex-grow",
    "flex-shrink",
    "flex-basis",
    "flex",
    "order",
    "justify-content",
    "justify-items",
    "justify-self",
    "align-content",
    "align-items",
    "align-self",
    "place-content",
    "place-items",
    "place-self",
    "row-gap",
    "column-gap",
    "gap",
    "grid-template-columns",
    "grid-template-rows",
    "grid-template-areas",
    "grid-auto-columns",
    "grid-auto-rows",
    "grid-auto-flow",
    "grid-column-start",
    "grid-column-end",
    "grid-row-start",
    "grid-row-end",
    "grid-area",
    "float",
    "clear",
    "vertical-align",
    "z-index",
    "isolation",
    "columns",
    "column-count",
    "column-width",
    "break-inside",
    "table-layout",
    "border-collapse",
    "border-spacing",
    "color",
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "font-variant",
    "font-variant-caps",
    "font-variant-ligatures",
    "font-variant-numeric",
    "font-feature-settings",
    "font-variation-settings",
    "font-stretch",
    "font-kerning",
    "font-optical-sizing",
    "font-synthesis",
    "line-height",
    "letter-spacing",
    "word-spacing",
    "text-align",
    "text-align-last",
    "text-indent",
    "text-transform",
    "text-decoration",
    "text-decoration-line",
    "text-decoration-style",
    "text-decoration-color",
    "text-decoration-thickness",
    "text-underline-offset",
    "text-overflow",
    "text-shadow",
    "white-space",
    "white-space-collapse",
    "text-wrap",
    "text-wrap-mode",
    "text-wrap-style",
    "direction",
    "unicode-bidi",
    "writing-mode",
    "hyphens",
    "tab-size",
    "-webkit-line-clamp",
    "-webkit-text-fill-color",
    "-webkit-text-stroke-color",
    "-webkit-text-stroke-width",
    "-webkit-font-smoothing",
    "-webkit-box-orient",
    "-webkit-box-pack",
    "-webkit-box-align",
    "-webkit-box-flex",
    "background-color",
    "background-image",
    "background-position",
    "background-size",
    "background-repeat",
    "background-origin",
    "background-clip",
    "background-attachment",
    "border-top-width",
    "border-right-width",
    "border-bottom-width",
    "border-left-width",
    "border-top-style",
    "border-right-style",
    "border-bottom-style",
    "border-left-style",
    "border-top-color",
    "border-right-color",
    "border-bottom-color",
    "border-left-color",
    "border-top-left-radius",
    "border-top-right-radius",
    "border-bottom-left-radius",
    "border-bottom-right-radius",
    "border-image-source",
    "border-image-slice",
    "border-image-width",
    "border-image-outset",
    "border-image-repeat",
    "outline-width",
    "outline-style",
    "outline-color",
    "outline-offset",
    "box-shadow",
    "opacity",
    "visibility",
    "mix-blend-mode",
    "filter",
    "backdrop-filter",
    "clip-path",
    "clip",
    "mask-image",
    "mask-position",
    "mask-size",
    "mask-repeat",
    "mask-origin",
    "mask-clip",
    "mask-mode",
    "mask-composite",
    "-webkit-mask-image",
    "-webkit-mask-position",
    "-webkit-mask-size",
    "-webkit-mask-repeat",
    "-webkit-mask-origin",
    "-webkit-mask-clip",
    "-webkit-mask-composite",
    "transform",
    "transform-origin",
    "transform-style",
    "perspective",
    "perspective-origin",
    "translate",
    "rotate",
    "scale",
    "backface-visibility",
    "object-fit",
    "object-position",
    "image-rendering",
    "list-style-type",
    "list-style-position",
    "list-style-image"
  ];
  var SVG_PROPERTIES = [
    "display",
    "position",
    "top",
    "right",
    "bottom",
    "left",
    "inset",
    "width",
    "height",
    "min-width",
    "min-height",
    "max-width",
    "max-height",
    "margin-top",
    "margin-right",
    "margin-bottom",
    "margin-left",
    "padding-top",
    "padding-right",
    "padding-bottom",
    "padding-left",
    "overflow",
    "overflow-x",
    "overflow-y",
    "box-sizing",
    "vertical-align",
    "z-index",
    "color",
    "opacity",
    "visibility",
    "transform",
    "transform-origin",
    "transform-box",
    "transform-style",
    "filter",
    "clip-path",
    "clip",
    "mask",
    "mask-image",
    "mask-position",
    "mask-size",
    "mask-repeat",
    "mix-blend-mode",
    "isolation",
    "fill",
    "fill-opacity",
    "fill-rule",
    "stroke",
    "stroke-width",
    "stroke-opacity",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-miterlimit",
    "stroke-dasharray",
    "stroke-dashoffset",
    "paint-order",
    "stop-color",
    "stop-opacity",
    "vector-effect",
    "shape-rendering",
    "text-rendering",
    "image-rendering",
    "color-interpolation",
    "color-interpolation-filters",
    "clip-rule",
    "marker-start",
    "marker-mid",
    "marker-end",
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "font-variant",
    "font-feature-settings",
    "font-variation-settings",
    "font-stretch",
    "line-height",
    "letter-spacing",
    "word-spacing",
    "text-anchor",
    "dominant-baseline",
    "alignment-baseline",
    "baseline-shift",
    "text-decoration",
    "text-decoration-line",
    "text-decoration-style",
    "text-decoration-color",
    "white-space",
    "direction",
    "writing-mode"
  ];
  var VOID_TAGS = /* @__PURE__ */ new Set([
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr"
  ]);
  var SHIMMER_RE = /shimmer|skeleton/i;
  var PSEUDO_SUPPRESS_STYLE_ATTR = "data-fly-card-pseudo-suppress";
  function unescapeCssString(value) {
    return value.replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_, hex) => {
      const codePoint = Number.parseInt(hex, 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : "";
    }).replace(/\\(.)/g, "$1");
  }
  function parsePseudoContent(content, el) {
    let text = "";
    let url = null;
    const stringRe = /"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'/g;
    let match = stringRe.exec(content);
    while (match) {
      const raw = match[1] ?? match[2] ?? "";
      text += unescapeCssString(raw);
      match = stringRe.exec(content);
    }
    const urlMatch = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)'"\s]+))\s*\)/i.exec(content);
    if (urlMatch) {
      url = (urlMatch[1] ?? urlMatch[2] ?? urlMatch[3] ?? "").trim() || null;
    }
    if (!text) {
      const attrRe = /attr\(\s*([A-Za-z0-9_:-]+)/g;
      let attrMatch = attrRe.exec(content);
      while (attrMatch) {
        const name = attrMatch[1];
        if (name) text += el.getAttribute(name) ?? "";
        attrMatch = attrRe.exec(content);
      }
    }
    return { text, url };
  }
  function hasPseudoVisual(cs, parsed) {
    if (parsed.text.trim().length > 0 || parsed.url) return true;
    if (cs.backgroundImage && cs.backgroundImage !== "none") return true;
    if (cs.backgroundColor && cs.backgroundColor !== "transparent" && cs.backgroundColor !== "rgba(0, 0, 0, 0)") {
      return true;
    }
    if (cs.maskImage && cs.maskImage !== "none") return true;
    const webkitMask = cs.getPropertyValue("-webkit-mask-image");
    if (webkitMask && webkitMask !== "none") return true;
    if (cs.boxShadow && cs.boxShadow !== "none") return true;
    for (const side of ["border-top", "border-right", "border-bottom", "border-left"]) {
      const width = Number.parseFloat(cs.getPropertyValue(`${side}-width`));
      const style = cs.getPropertyValue(`${side}-style`);
      if (Number.isFinite(width) && width > 0 && style !== "none") return true;
    }
    return false;
  }
  function copyComputedStyleToElement(cs, target, properties) {
    for (const prop of properties) {
      const value = cs.getPropertyValue(prop);
      if (value) target.style.setProperty(prop, value);
    }
  }
  function materializePseudoElements(root, staging) {
    for (const el of walkElements(root)) {
      if (el.namespaceURI !== HTML_NS) continue;
      if (isMediaHidden(el)) continue;
      if (el.hasAttribute("data-fly-card-pseudo")) continue;
      if (VOID_TAGS.has(el.tagName.toLowerCase())) continue;
      const className = typeof el.className === "string" ? el.className : el.getAttribute("class") ?? "";
      for (const pseudo of ["::before", "::after"]) {
        const cs = getComputedStyle(el, pseudo);
        if (!cs) continue;
        const content = cs.content;
        if (!content || content === "none" || content === "normal") continue;
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const opacity = Number.parseFloat(cs.opacity);
        if (Number.isFinite(opacity) && opacity <= 0.01) continue;
        if (SHIMMER_RE.test(className) || SHIMMER_RE.test(cs.animationName)) continue;
        const parsed = parsePseudoContent(content, el);
        if (!hasPseudoVisual(cs, parsed)) continue;
        const span = document.createElement("span");
        span.setAttribute("data-fly-card-pseudo", pseudo.slice(2));
        if (parsed.text) span.textContent = parsed.text;
        copyComputedStyleToElement(cs, span, HTML_PROPERTIES);
        span.style.setProperty("pointer-events", "none");
        if (parsed.url) span.style.setProperty("background-image", `url("${parsed.url}")`);
        if (pseudo === "::before") el.insertBefore(span, el.firstChild);
        else el.appendChild(span);
      }
    }
    const suppress = document.createElement("style");
    suppress.setAttribute(PSEUDO_SUPPRESS_STYLE_ATTR, "");
    suppress.textContent = `[data-fly-card-staging] *::before, [data-fly-card-staging] *::after { content: none !important; display: none !important; }`;
    staging.appendChild(suppress);
    void staging.offsetHeight;
  }
  function parseFontWeight(value) {
    const trimmed = value.trim().toLowerCase();
    if (trimmed === "normal") return 400;
    if (trimmed === "bold") return 700;
    const parsed = Number.parseFloat(trimmed);
    return Number.isFinite(parsed) ? parsed : 400;
  }
  function snapshotComputedStyles(root, sourceTheme, targetTheme) {
    const entries = [];
    const usedTextStyles = [];
    for (const el of walkElements(root)) {
      if (isMediaHidden(el)) continue;
      const styledEl = el;
      const cs = getComputedStyle(el);
      const properties = el.namespaceURI === SVG_NS ? SVG_PROPERTIES : HTML_PROPERTIES;
      const styles = /* @__PURE__ */ new Map();
      for (const prop of properties) {
        let value = cs.getPropertyValue(prop);
        if (!value) continue;
        if (shouldMapStyleProperty(prop)) {
          value = mapStyleValueForTheme(prop, value, sourceTheme, targetTheme);
        }
        styles.set(prop, value);
      }
      entries.push({ el: styledEl, styles });
      const hasDirectText = Array.from(el.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.nodeValue ?? "").trim().length > 0
      );
      if (hasDirectText) {
        const fontFamily = styles.get("font-family") ?? cs.fontFamily;
        if (fontFamily) {
          usedTextStyles.push({
            fontFamily,
            fontWeight: parseFontWeight(styles.get("font-weight") ?? cs.fontWeight),
            fontStyle: styles.get("font-style") ?? cs.fontStyle ?? "normal"
          });
        }
      }
    }
    const textCodePoints = /* @__PURE__ */ new Set();
    for (const textNode of walkTextNodes(root)) {
      const parent = textNode.parentElement;
      if (parent && isMediaHidden(parent)) continue;
      const text = textNode.nodeValue ?? "";
      for (const char of text) {
        const codePoint = char.codePointAt(0);
        if (codePoint !== void 0) textCodePoints.add(codePoint);
      }
    }
    return { entries, usedTextStyles, textCodePoints };
  }
  function applyThemeColors(root, sourceTheme, targetTheme) {
    if (sourceTheme === targetTheme) return;
    for (const el of walkElements(root)) {
      if (isMediaHidden(el)) continue;
      const styledEl = el;
      if (!(styledEl instanceof HTMLElement) && !(styledEl instanceof SVGElement)) continue;
      const cs = getComputedStyle(el);
      const properties = el.namespaceURI === SVG_NS ? SVG_PROPERTIES : HTML_PROPERTIES;
      for (const prop of properties) {
        if (!shouldMapStyleProperty(prop)) continue;
        const value = cs.getPropertyValue(prop);
        if (!value) continue;
        styledEl.style.setProperty(
          prop,
          mapStyleValueForTheme(prop, value, sourceTheme, targetTheme)
        );
      }
    }
  }
  async function applySnapshots(snapshot, cache, warnings) {
    const urls = /* @__PURE__ */ new Set();
    for (const entry of snapshot.entries) {
      for (const value of entry.styles.values()) {
        if (!value.includes("url(")) continue;
        for (const url of collectCssUrls(value)) urls.add(url);
      }
    }
    await Promise.all(Array.from(urls, (url) => fetchAsDataUrl(url, cache, warnings)));
    for (const entry of snapshot.entries) {
      for (const [prop, rawValue] of entry.styles) {
        const value = rawValue.includes("url(") ? await replaceCssUrls(rawValue, cache, warnings) : rawValue;
        entry.el.style.setProperty(prop, value);
      }
      entry.el.style.setProperty("animation", "none");
      entry.el.style.setProperty("transition", "none");
      if (entry.el.hasAttribute("data-fly-card-pseudo")) {
        entry.el.style.setProperty("pointer-events", "none");
      }
    }
  }

  // src/core/fallback.ts
  var registeredRenderer = null;
  function getGlobalHtml2Canvas() {
    if (typeof window === "undefined") return null;
    const candidate = window.html2canvas;
    return typeof candidate === "function" ? candidate : null;
  }
  function describeCaptureError(error) {
    const raw = error instanceof Error ? error.message : String(error);
    if (error instanceof DOMException && error.name === "SecurityError") {
      return "画布被跨域资源污染（Canvas taint）";
    }
    if (/taint|SecurityError/i.test(raw)) return "画布被跨域资源污染（Canvas taint）";
    if (/timeout|超时/i.test(raw)) return raw.includes("超时") ? raw : `资源加载超时：${raw}`;
    return raw || "未知渲染错误";
  }
  async function runFallbackCapture(root, adapter, options) {
    if (registeredRenderer) return registeredRenderer(root, adapter, options);
    const html2canvas = getGlobalHtml2Canvas();
    if (!html2canvas) {
      throw new Error("未加载 html2canvas 降级模块");
    }
    const width = Math.max(1, Math.round(options.width));
    const scale = Math.min(Math.max(options.scale || 1, 1), 4);
    const pageTheme = detectPageTheme();
    const targetTheme = resolveOutputTheme(options.theme ?? "auto", pageTheme);
    const targetBackground = getThemeBackground(targetTheme);
    const meta = adapter.collectMeta(root);
    const clone = root.cloneNode(true);
    const originalElements = [root, ...Array.from(root.querySelectorAll("*"))];
    const cloneElements = [clone, ...Array.from(clone.querySelectorAll("*"))];
    const originalByClone = /* @__PURE__ */ new Map();
    for (let i = 0; i < Math.min(originalElements.length, cloneElements.length); i += 1) {
      const originalEl = originalElements[i];
      const cloneEl = cloneElements[i];
      if (originalEl && cloneEl) originalByClone.set(cloneEl, originalEl);
    }
    adapter.sanitizeClone(clone);
    if (applyMediaSelection(clone, adapter, root, originalByClone, options.mediaSelection)) {
      stripHiddenMedia(clone);
    }
    const staging = document.createElement("div");
    staging.setAttribute("data-fly-card-staging", "");
    staging.setAttribute("data-theme", pageTheme);
    staging.classList.toggle("dark-theme", pageTheme === "dark");
    staging.classList.toggle("light-theme", pageTheme === "light");
    staging.style.cssText = `position:fixed;left:-99999px;top:0;width:${width}px;margin:0;padding:0;border:0;background:${getThemeBackground(pageTheme)};color:${pageTheme === "dark" ? "#ffffff" : "#000000"};color-scheme:${pageTheme};pointer-events:none;z-index:-2147483647;`;
    const frame = document.createElement("div");
    frame.style.cssText = `width:${width}px;max-width:none;margin:0;padding:0;border:0;border-radius:0;box-shadow:none;background:${getThemeBackground(pageTheme)};color:${pageTheme === "dark" ? "#ffffff" : "#000000"};box-sizing:border-box;`;
    frame.appendChild(clone);
    staging.appendChild(frame);
    document.body.appendChild(staging);
    try {
      await Promise.race([document.fonts.ready, sleep(3e3)]).catch(() => void 0);
      if (pageTheme !== targetTheme) {
        applyThemeColors(clone, pageTheme, targetTheme);
        void frame.offsetHeight;
      }
      const canvas = await html2canvas(frame, {
        backgroundColor: targetBackground,
        scale,
        width,
        windowWidth: width,
        useCORS: true,
        logging: false,
        imageTimeout: 15e3
      });
      return {
        canvas,
        width,
        height: Math.max(1, canvas.height / scale),
        scale,
        theme: targetTheme,
        meta,
        warnings: ["已使用 html2canvas 降级渲染"]
      };
    } finally {
      staging.remove();
    }
  }

  // src/core/capture.ts
  var fontCache = createFontCache();
  var PLAY_ICON_DATA_URL = "data:image/svg+xml," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="rgba(0,0,0,0.55)" stroke="rgba(255,255,255,0.85)" stroke-width="2"/><path d="M26 19l21 13-21 13z" fill="#ffffff"/></svg>'
  );
  function waitForImageDecode(img) {
    if (typeof img.decode !== "function") {
      return new Promise((resolve) => {
        if (img.complete) resolve();
        else {
          img.onload = () => resolve();
          img.onerror = () => resolve();
        }
      });
    }
    return Promise.race([
      img.decode().catch(() => void 0),
      sleep(3e3)
    ]).then(() => void 0);
  }
  async function prepareImages(clone, widthPx, scale, cache, warnings) {
    const images = Array.from(clone.querySelectorAll("img")).filter(
      (img) => !isMediaHidden(img)
    );
    await Promise.all(
      images.map(async (img) => {
        const url = chooseImageUrl(img, widthPx, scale);
        if (url) {
          const dataUrl = await fetchAsDataUrl(url, cache, warnings);
          img.setAttribute("src", dataUrl);
        }
        for (const attr of [
          "srcset",
          "sizes",
          "crossorigin",
          "fetchpriority",
          "data-loading"
        ]) {
          img.removeAttribute(attr);
        }
        img.setAttribute("loading", "eager");
        img.setAttribute("decoding", "sync");
        const picture = img.closest("picture");
        if (picture) {
          for (const source of Array.from(picture.querySelectorAll("source"))) {
            source.remove();
          }
        }
      })
    );
    const svgImages = Array.from(clone.querySelectorAll("image"));
    await Promise.all(
      svgImages.map(async (imageEl) => {
        if (isMediaHidden(imageEl)) return;
        const href = imageEl.getAttribute("href") ?? imageEl.getAttribute("xlink:href") ?? imageEl.getAttributeNS(XLINK_NS, "href");
        if (!href || href.startsWith("#") || href.startsWith("data:")) return;
        const hadXlink = imageEl.hasAttribute("xlink:href") || imageEl.hasAttributeNS(XLINK_NS, "href");
        const dataUrl = await fetchAsDataUrl(href, cache, warnings);
        imageEl.setAttribute("href", dataUrl);
        if (hadXlink) imageEl.setAttributeNS(XLINK_NS, "xlink:href", dataUrl);
      })
    );
  }
  function captureVideoFrame(video) {
    try {
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/png");
      }
    } catch {
      return null;
    }
    return null;
  }
  function captureCanvasSnapshot(canvas) {
    try {
      const dataUrl = canvas.toDataURL("image/png");
      return dataUrl.startsWith("data:image/") ? dataUrl : null;
    } catch {
      return null;
    }
  }
  function replaceWithImage(el, dataUrl) {
    const img = document.createElement("img");
    img.setAttribute("alt", "");
    img.setAttribute("src", dataUrl);
    const style = el.getAttribute("style");
    if (style) img.setAttribute("style", style);
    if (!img.style.getPropertyValue("object-fit")) img.style.setProperty("object-fit", "cover");
    el.replaceWith(img);
  }
  function replaceWithPlaceholder(el, kind, theme) {
    const div = document.createElement("div");
    div.setAttribute("data-fly-card-placeholder", kind);
    const style = el.getAttribute("style");
    if (style) div.setAttribute("style", style);
    div.style.setProperty("background-color", theme === "dark" ? "#111111" : "#e7e9ea");
    if (!div.style.getPropertyValue("display")) div.style.setProperty("display", "block");
    if (kind === "video") {
      div.style.setProperty("background-image", `url("${PLAY_ICON_DATA_URL}")`);
      div.style.setProperty("background-repeat", "no-repeat");
      div.style.setProperty("background-position", "center");
      div.style.setProperty("background-size", "48px 48px");
    } else {
      div.style.setProperty("border", `1px solid ${theme === "dark" ? "#2f3336" : "#cfd9de"}`);
    }
    el.replaceWith(div);
  }
  async function inlineOrNull(url, cache, warnings) {
    const dataUrl = await fetchAsDataUrl(url, cache, warnings);
    return dataUrl.startsWith("data:") ? dataUrl : null;
  }
  async function degradeMediaElements(clone, originalByClone, cache, warnings, theme) {
    for (const video of Array.from(clone.querySelectorAll("video"))) {
      if (isMediaHidden(video)) continue;
      const original = originalByClone.get(video);
      let dataUrl = null;
      const poster = video.getAttribute("poster");
      if (poster) dataUrl = await inlineOrNull(poster, cache, warnings);
      if (!dataUrl) {
        if (original && original.tagName.toLowerCase() === "video") {
          dataUrl = captureVideoFrame(original);
        }
      }
      if (dataUrl) replaceWithImage(video, dataUrl);
      else replaceWithPlaceholder(video, "video", theme);
    }
    for (const canvas of Array.from(clone.querySelectorAll("canvas"))) {
      if (isMediaHidden(canvas)) continue;
      const original = originalByClone.get(canvas);
      let dataUrl = null;
      if (original && original.tagName.toLowerCase() === "canvas") {
        dataUrl = captureCanvasSnapshot(original);
      }
      if (dataUrl) replaceWithImage(canvas, dataUrl);
      else replaceWithPlaceholder(canvas, "embed", theme);
    }
    for (const iframe of Array.from(clone.querySelectorAll("iframe, object, embed"))) {
      if (isMediaHidden(iframe)) continue;
      replaceWithPlaceholder(iframe, "embed", theme);
    }
  }
  function createStaging(width, sourceTheme) {
    const background = getThemeBackground(sourceTheme);
    const foreground = sourceTheme === "dark" ? "#ffffff" : "#000000";
    const staging = document.createElement("div");
    staging.setAttribute("data-fly-card-staging", "");
    staging.setAttribute("data-theme", sourceTheme);
    staging.classList.toggle("dark-theme", sourceTheme === "dark");
    staging.classList.toggle("light-theme", sourceTheme === "light");
    const style = staging.style;
    style.setProperty("position", "fixed", "important");
    style.setProperty("left", "-99999px", "important");
    style.setProperty("top", "0", "important");
    style.setProperty("width", `${width}px`, "important");
    style.setProperty("max-width", "none", "important");
    style.setProperty("height", "auto", "important");
    style.setProperty("margin", "0", "important");
    style.setProperty("padding", "0", "important");
    style.setProperty("border", "0", "important");
    style.setProperty("background", background, "important");
    style.setProperty("color", foreground, "important");
    style.setProperty("color-scheme", sourceTheme, "important");
    style.setProperty("pointer-events", "none", "important");
    style.setProperty("z-index", "-2147483647", "important");
    style.setProperty("overflow", "visible", "important");
    const frame = document.createElement("div");
    frame.setAttribute("data-fly-card-frame", "");
    frame.style.cssText = `width:${width}px;max-width:none;margin:0;padding:0;border:0;border-radius:0;box-shadow:none;background:${background};color:${foreground};display:flow-root;box-sizing:border-box;`;
    const disableMotion = document.createElement("style");
    disableMotion.textContent = "[data-fly-card-staging] *, [data-fly-card-staging] *::before, [data-fly-card-staging] *::after { animation: none !important; transition: none !important; }";
    staging.appendChild(disableMotion);
    staging.appendChild(frame);
    document.body.appendChild(staging);
    return { staging, frame };
  }
  async function capturePrimary(root, adapter, options) {
    const width = Math.max(1, Math.round(options.width));
    const scale = Math.min(Math.max(options.scale || 1, 1), 4);
    const warnings = [];
    const cache = createResourceCache();
    const pageTheme = detectPageTheme();
    const targetTheme = resolveOutputTheme(options.theme ?? "auto", pageTheme);
    const targetBackground = getThemeBackground(targetTheme);
    const meta = adapter.collectMeta(root);
    const originalElements = [root, ...Array.from(root.querySelectorAll("*"))];
    const clone = root.cloneNode(true);
    const cloneElements = [clone, ...Array.from(clone.querySelectorAll("*"))];
    const originalByClone = /* @__PURE__ */ new Map();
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
        await Promise.race([document.fonts.ready, sleep(3e3)]);
      } catch {
      }
      await prepareImages(clone, width * scale, scale, cache, warnings);
      void frame.offsetHeight;
      const stagedImages = Array.from(staging.querySelectorAll("img")).filter(
        (img) => !isMediaHidden(img)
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
        warnings
      );
      frame.removeChild(clone);
      const wrapper = document.createElement("div");
      wrapper.setAttribute("data-fly-card-root", "");
      wrapper.style.cssText = `width:${width}px;height:${finalHeight}px;margin:0;padding:0;border:0;border-radius:0;box-shadow:none;background-color:${targetBackground};color:${targetTheme === "dark" ? "#ffffff" : "#000000"};overflow:hidden;position:relative;display:flow-root;box-sizing:border-box;`;
      if (fontCss) {
        const styleEl = document.createElement("style");
        styleEl.textContent = fontCss;
        wrapper.appendChild(styleEl);
      }
      if (defsContainer) wrapper.appendChild(defsContainer);
      wrapper.appendChild(clone);
      stripInvalidXmlChars(wrapper);
      const xhtml = new XMLSerializer().serializeToString(wrapper);
      const pixelWidth = Math.max(1, Math.round(width * scale));
      const pixelHeight = Math.max(1, Math.ceil(finalHeight * scale));
      const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${pixelWidth}" height="${pixelHeight}" viewBox="0 0 ${width} ${finalHeight}" style="background:${targetBackground}"><foreignObject x="0" y="0" width="${width}" height="${finalHeight}">${xhtml}</foreignObject></svg>`;
      const canvas = await rasterizeSvgToCanvas(
        svgMarkup,
        pixelWidth,
        pixelHeight,
        targetBackground
      );
      return {
        canvas,
        width,
        height: finalHeight,
        scale,
        theme: targetTheme,
        meta,
        warnings
      };
    } finally {
      staging.remove();
    }
  }
  async function capturePost(root, adapter, options) {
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

  // src/core/selection.ts
  function releaseCanvas(canvas) {
    if (!canvas) return;
    canvas.width = 0;
    canvas.height = 0;
  }
  var SelectionStore = class {
    entries = [];
    anonCounter = 0;
    captureTokens = /* @__PURE__ */ new WeakMap();
    adapter;
    getSettings;
    onChange;
    constructor(adapter, getSettings, onChange) {
      this.adapter = adapter;
      this.getSettings = getSettings;
      this.onChange = onChange;
    }
    getSelected() {
      return this.entries;
    }
    getCount() {
      return this.entries.length;
    }
    getFirst() {
      return this.entries[0] ?? null;
    }
    getSelectedRoots() {
      return this.entries.map((entry) => entry.root);
    }
    getIndex(root) {
      const index = this.entries.findIndex((entry) => entry.root === root);
      return index >= 0 ? index + 1 : null;
    }
    findEntry(root) {
      return this.entries.find((entry) => entry.root === root) ?? null;
    }
    toggle(root) {
      if (this.findEntry(root)) this.remove(root);
      else this.add(root);
    }
    add(root) {
      const existing = this.findEntry(root);
      if (existing) return existing;
      const id = this.adapter.getPostId(root);
      const key = id ?? `anon-${++this.anonCounter}`;
      const sameKey = this.entries.find((entry2) => entry2.key === key);
      if (sameKey) {
        sameKey.root = root;
        sameKey.meta = this.adapter.collectMeta(root);
        sameKey.media = this.adapter.getMedia(root);
        if (sameKey.mediaSelection) {
          const valid = new Set(sameKey.media.map((item) => item.index));
          const filtered = sameKey.mediaSelection.filter((index) => valid.has(index));
          sameKey.mediaSelection = filtered.length > 0 && filtered.length < sameKey.media.length ? filtered : null;
        }
        this.onChange();
        void this.captureEntry(sameKey);
        return sameKey;
      }
      const settings = this.getSettings();
      const entry = {
        key,
        root,
        adapter: this.adapter,
        meta: this.adapter.collectMeta(root),
        order: this.entries.length + 1,
        status: "pending",
        canvas: null,
        error: null,
        width: settings.width,
        scale: settings.scale,
        theme: resolveOutputTheme(settings.theme),
        media: this.adapter.getMedia(root),
        mediaSelection: null,
        capturePromise: null
      };
      this.entries.push(entry);
      this.onChange();
      void this.captureEntry(entry);
      return entry;
    }
    remove(root) {
      const index = this.entries.findIndex((entry) => entry.root === root);
      if (index < 0) return;
      const [removed] = this.entries.splice(index, 1);
      if (removed) this.releaseEntry(removed);
      this.renumber();
      this.onChange();
    }
    removeByKey(key) {
      const index = this.entries.findIndex((entry) => entry.key === key);
      if (index < 0) return;
      const [removed] = this.entries.splice(index, 1);
      if (removed) this.releaseEntry(removed);
      this.renumber();
      this.onChange();
    }
    setMediaSelection(key, indices) {
      const entry = this.entries.find((item) => item.key === key);
      if (!entry) return;
      const valid = new Set(entry.media.map((item) => item.index));
      const unique = Array.from(new Set(indices)).filter((index) => valid.has(index)).sort((a, b) => a - b);
      entry.mediaSelection = unique.length === 0 || unique.length >= entry.media.length ? null : unique;
      this.onChange();
      void this.captureEntry(entry);
    }
    reorder(keys) {
      if (this.entries.length < 2) return;
      const byKey = new Map(this.entries.map((entry) => [entry.key, entry]));
      const next = [];
      for (const key of keys) {
        const entry = byKey.get(key);
        if (!entry) continue;
        byKey.delete(key);
        next.push(entry);
      }
      for (const entry of this.entries) {
        if (byKey.has(entry.key)) next.push(entry);
      }
      if (next.every((entry, index) => entry === this.entries[index])) return;
      this.entries = next;
      this.renumber();
      this.onChange();
    }
    clear() {
      if (!this.entries.length) return;
      for (const entry of this.entries) this.releaseEntry(entry);
      this.entries = [];
      this.onChange();
    }
    pruneDisconnected() {
      const kept = [];
      let removed = 0;
      for (const entry of this.entries) {
        if (entry.root.isConnected) {
          kept.push(entry);
        } else {
          this.releaseEntry(entry);
          removed += 1;
        }
      }
      if (!removed) return 0;
      this.entries = kept;
      this.renumber();
      this.onChange();
      return removed;
    }
    recaptureAll() {
      for (const entry of this.entries) {
        void this.captureEntry(entry);
      }
      this.onChange();
    }
    async waitForEntry(entry) {
      if (entry.status === "pending" && entry.capturePromise) {
        await entry.capturePromise;
      }
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (!this.entries.includes(entry)) return null;
        const desiredWidth = this.getSettings().width;
        const desiredScale = this.getSettings().scale;
        const desiredTheme = resolveOutputTheme(this.getSettings().theme);
        const stale = entry.width !== desiredWidth || entry.scale !== desiredScale || entry.theme !== desiredTheme;
        if (entry.status === "ready" && !stale) return entry.canvas;
        if (entry.status === "pending" && entry.capturePromise) {
          await entry.capturePromise;
          continue;
        }
        if (attempt > 0 && entry.status === "error") return null;
        await this.captureEntry(entry);
      }
      const finalWidth = this.getSettings().width;
      const finalScale = this.getSettings().scale;
      const finalTheme = resolveOutputTheme(this.getSettings().theme);
      if (entry.status !== "ready" || entry.width !== finalWidth || entry.scale !== finalScale || entry.theme !== finalTheme) {
        return null;
      }
      return entry.canvas;
    }
    renumber() {
      this.entries.forEach((entry, index) => {
        entry.order = index + 1;
      });
    }
    releaseEntry(entry) {
      releaseCanvas(entry.canvas);
      entry.canvas = null;
      entry.capturePromise = null;
    }
    captureEntry(entry) {
      const settings = this.getSettings();
      const width = settings.width;
      const scale = settings.scale;
      const theme = resolveOutputTheme(settings.theme);
      const token = (this.captureTokens.get(entry) ?? 0) + 1;
      this.captureTokens.set(entry, token);
      entry.width = width;
      entry.scale = scale;
      entry.theme = theme;
      entry.status = "pending";
      entry.error = null;
      this.onChange();
      const promise = capturePost(entry.root, entry.adapter, {
        width,
        scale,
        theme: settings.theme,
        mediaSelection: entry.mediaSelection,
        fallbackEnabled: settings.fallbackEnabled
      }).then((result) => {
        if (this.captureTokens.get(entry) !== token || !this.entries.includes(entry)) {
          releaseCanvas(result.canvas);
          return null;
        }
        if (entry.canvas && entry.canvas !== result.canvas) releaseCanvas(entry.canvas);
        entry.canvas = result.canvas;
        entry.width = result.width;
        entry.scale = result.scale;
        entry.theme = result.theme ?? theme;
        entry.meta = result.meta;
        entry.status = "ready";
        entry.error = null;
        this.onChange();
        return result;
      }).catch((error) => {
        if (this.captureTokens.get(entry) !== token || !this.entries.includes(entry)) {
          return null;
        }
        releaseCanvas(entry.canvas);
        entry.canvas = null;
        entry.status = "error";
        entry.error = error instanceof Error ? error.message : String(error);
        this.onChange();
        return null;
      });
      entry.capturePromise = promise;
      return promise;
    }
  };

  // src/core/settings.ts
  var LEGACY_STORAGE_KEY = "fly-card:settings";
  var STORAGE_KEY_PREFIX = "fly-card:settings:";
  var MIN_OUTPUT_WIDTH = 100;
  var MAX_OUTPUT_WIDTH = 5e3;
  var DEFAULT_GAP = 16;
  var MIN_GAP = 0;
  var MAX_GAP = 64;
  var DEFAULT_SCALE = 1;
  var MOBILE_DEFAULT_SCALE = 2;
  var MIN_SCALE = 1;
  var MAX_SCALE = 3;
  var DEFAULT_FORMAT = "png";
  function isValidWidth(width) {
    return Number.isFinite(width) && width >= MIN_OUTPUT_WIDTH && width <= MAX_OUTPUT_WIDTH;
  }
  function isValidGap(gap) {
    return Number.isFinite(gap) && gap >= MIN_GAP && gap <= MAX_GAP;
  }
  function isValidScale(scale) {
    return Number.isFinite(scale) && scale >= MIN_SCALE && scale <= MAX_SCALE;
  }
  function isValidFormat(value) {
    return value === "png" || value === "jpeg";
  }
  function getAdapterDefaultWidth(adapter, environment = getRuntimeEnvironment()) {
    const width = adapter.defaultWidthFor?.(environment) ?? adapter.defaultWidth;
    return isValidWidth(width) ? Math.round(width) : adapter.defaultWidth;
  }
  function getDefaultScale(environment = getRuntimeEnvironment()) {
    return environment.mobile ? MOBILE_DEFAULT_SCALE : DEFAULT_SCALE;
  }
  function createDefaultSettings(adapter, environment = getRuntimeEnvironment()) {
    return {
      width: getAdapterDefaultWidth(adapter, environment),
      gap: DEFAULT_GAP,
      scale: getDefaultScale(environment),
      format: DEFAULT_FORMAT,
      fallbackEnabled: true,
      theme: DEFAULT_THEME
    };
  }
  function getSettingsStorageKey(siteId) {
    return `${STORAGE_KEY_PREFIX}${siteId}`;
  }
  function parseStoredSettings(raw, fallback) {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
      return {
        width: typeof parsed.width === "number" && isValidWidth(parsed.width) ? Math.round(parsed.width) : fallback.width,
        gap: typeof parsed.gap === "number" && isValidGap(parsed.gap) ? Math.round(parsed.gap) : fallback.gap,
        scale: typeof parsed.scale === "number" && isValidScale(parsed.scale) ? Math.round(parsed.scale * 100) / 100 : fallback.scale,
        format: isValidFormat(parsed.format) ? parsed.format : fallback.format,
        fallbackEnabled: typeof parsed.fallbackEnabled === "boolean" ? parsed.fallbackEnabled : fallback.fallbackEnabled,
        theme: isValidThemePreference(parsed.theme) ? parsed.theme : fallback.theme
      };
    } catch {
      return null;
    }
  }
  function loadSettings(adapter) {
    const fallback = createDefaultSettings(adapter);
    const siteKey = getSettingsStorageKey(adapter.id);
    try {
      const siteRaw = localStorage.getItem(siteKey);
      if (siteRaw !== null) return parseStoredSettings(siteRaw, fallback) ?? fallback;
      const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (legacyRaw === null) return fallback;
      const migrated = parseStoredSettings(legacyRaw, fallback);
      if (!migrated) return fallback;
      try {
        localStorage.setItem(siteKey, JSON.stringify(migrated));
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
      }
      return migrated;
    } catch {
      return fallback;
    }
  }
  function saveSettings(adapter, settings) {
    try {
      localStorage.setItem(getSettingsStorageKey(adapter.id), JSON.stringify(settings));
    } catch {
    }
  }

  // src/ui/preview-modal.ts
  var MIN_ZOOM = 0.05;
  var MAX_ZOOM = 4;
  var ZOOM_STEP = 1.25;
  var NOTICE_DURATION = 4e3;
  function createButton(label, title) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "fc-btn";
    button.textContent = label;
    button.title = title;
    return button;
  }
  function createPreviewModal(container, callbacks) {
    const modal = document.createElement("div");
    modal.className = "fc-modal";
    modal.setAttribute("data-fly-card-preview", "");
    modal.hidden = true;
    const panel = document.createElement("div");
    panel.className = "fc-modal-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-label", "帖子预览");
    const header = document.createElement("div");
    header.className = "fc-modal-header";
    const heading = document.createElement("div");
    heading.className = "fc-modal-heading";
    const title = document.createElement("span");
    title.className = "fc-modal-title";
    title.textContent = "预览";
    const meta = document.createElement("span");
    meta.className = "fc-modal-meta";
    heading.append(title, meta);
    const actions = document.createElement("div");
    actions.className = "fc-modal-actions";
    const itemsBtn = createButton("条目 (0)", "显示或隐藏条目列表");
    itemsBtn.classList.add("fc-modal-items-btn");
    itemsBtn.setAttribute("aria-expanded", "false");
    const settingsBtn = createButton("设置", "修改输出与导出设置");
    const exportBtn = createButton("导出", "导出拼接后的 PNG");
    const closeBtn = createButton("关闭", "关闭预览");
    actions.append(itemsBtn, settingsBtn, exportBtn, closeBtn);
    header.append(heading, actions);
    const content = document.createElement("div");
    content.className = "fc-modal-content";
    const stage = document.createElement("div");
    stage.className = "fc-modal-stage";
    const zoomBar = document.createElement("div");
    zoomBar.className = "fc-modal-zoom";
    const zoomOutBtn = createButton("−", "缩小");
    const fitBtn = createButton("适应宽度", "按窗口宽度适应显示");
    const hundredBtn = createButton("100%", "按图片像素 1:1 显示");
    const zoomInBtn = createButton("+", "放大");
    const zoomValue = document.createElement("span");
    zoomValue.className = "fc-zoom-value";
    zoomValue.textContent = "—";
    const themeLabel = document.createElement("label");
    themeLabel.className = "fc-modal-theme-label";
    themeLabel.htmlFor = "fc-preview-theme-select";
    themeLabel.textContent = "主题";
    const themeSelect = document.createElement("select");
    themeSelect.id = "fc-preview-theme-select";
    themeSelect.className = "fc-input fc-modal-theme";
    themeSelect.setAttribute("aria-label", "主题");
    for (const { value, label } of THEME_OPTIONS) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      themeSelect.appendChild(option);
    }
    const zoomHint = document.createElement("span");
    zoomHint.className = "fc-zoom-hint";
    zoomHint.textContent = "Ctrl + 滚轮缩放";
    zoomBar.append(
      zoomOutBtn,
      fitBtn,
      hundredBtn,
      zoomInBtn,
      zoomValue,
      themeLabel,
      themeSelect,
      zoomHint
    );
    const stageBody = document.createElement("div");
    stageBody.className = "fc-modal-stage-body";
    const viewport = document.createElement("div");
    viewport.className = "fc-modal-viewport";
    const emptyEl = document.createElement("div");
    emptyEl.className = "fc-modal-empty";
    emptyEl.textContent = "暂无可预览内容";
    const loadingEl = document.createElement("div");
    loadingEl.className = "fc-modal-loading";
    loadingEl.hidden = true;
    stageBody.append(viewport, loadingEl);
    const statusEl = document.createElement("div");
    statusEl.className = "fc-modal-status";
    statusEl.hidden = true;
    const statusText = document.createElement("span");
    statusText.className = "fc-modal-status-text";
    const statusAction = document.createElement("button");
    statusAction.type = "button";
    statusAction.className = "fc-btn fc-modal-status-action";
    statusAction.hidden = true;
    statusEl.append(statusText, statusAction);
    stage.append(zoomBar, stageBody, statusEl);
    const sidebar = document.createElement("div");
    sidebar.className = "fc-modal-sidebar";
    const sidebarHeader = document.createElement("div");
    sidebarHeader.className = "fc-sidebar-header";
    const sidebarTitle = document.createElement("span");
    sidebarTitle.textContent = "条目顺序（拖拽排序）";
    const sidebarCloseBtn = createButton("关闭", "关闭条目列表");
    sidebarCloseBtn.classList.add("fc-sidebar-close");
    sidebarHeader.append(sidebarTitle, sidebarCloseBtn);
    const list = document.createElement("ul");
    list.className = "fc-item-list";
    sidebar.append(sidebarHeader, list);
    const sidebarBackdrop = document.createElement("div");
    sidebarBackdrop.className = "fc-sidebar-backdrop";
    sidebarBackdrop.hidden = true;
    content.append(stage, sidebarBackdrop, sidebar);
    panel.append(header, content);
    modal.appendChild(panel);
    container.appendChild(modal);
    let displayedCanvas = null;
    let zoomMode = "fit";
    let currentScale = 1;
    let dragState = null;
    let noticeTimer = null;
    let noticeText = "";
    let sidebarOpen = false;
    let statusActionHandler = null;
    const clampZoom = (value) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
    const setStatusText = (text, isError = false, action = null) => {
      statusEl.hidden = !text;
      statusText.textContent = text;
      statusEl.classList.toggle("is-error", isError);
      statusActionHandler = action?.onClick ?? null;
      statusAction.hidden = !action;
      statusAction.textContent = action?.label ?? "";
    };
    statusAction.addEventListener("click", (event) => {
      event.stopPropagation();
      statusActionHandler?.();
    });
    const setSidebarOpen = (open) => {
      sidebarOpen = open;
      sidebar.classList.toggle("is-open", open);
      sidebarBackdrop.hidden = !open;
      itemsBtn.setAttribute("aria-expanded", String(open));
    };
    const applyZoom = () => {
      if (!displayedCanvas) {
        zoomValue.textContent = "—";
        zoomOutBtn.disabled = true;
        zoomInBtn.disabled = true;
        fitBtn.disabled = true;
        hundredBtn.disabled = true;
        fitBtn.classList.remove("is-active");
        hundredBtn.classList.remove("is-active");
        return;
      }
      zoomOutBtn.disabled = false;
      zoomInBtn.disabled = false;
      fitBtn.disabled = false;
      hundredBtn.disabled = false;
      const naturalWidth = Math.max(1, displayedCanvas.width);
      let scale;
      if (zoomMode === "fit") {
        const available = Math.max(120, viewport.clientWidth - 24);
        scale = clampZoom(Math.min(1, available / naturalWidth));
      } else {
        scale = clampZoom(zoomMode);
      }
      currentScale = scale;
      displayedCanvas.style.width = `${naturalWidth * scale}px`;
      displayedCanvas.style.height = "auto";
      zoomValue.textContent = `${Math.round(scale * 100)}%`;
      fitBtn.classList.toggle("is-active", zoomMode === "fit");
      hundredBtn.classList.toggle("is-active", zoomMode === 1);
      zoomOutBtn.disabled = scale <= MIN_ZOOM;
      zoomInBtn.disabled = scale >= MAX_ZOOM;
    };
    const stepZoom = (factor) => {
      if (!displayedCanvas) return;
      const base = zoomMode === "fit" ? currentScale : zoomMode;
      zoomMode = clampZoom(base * factor);
      applyZoom();
    };
    const listItems = () => Array.from(list.querySelectorAll("li.fc-item"));
    const renumberLocalItems = () => {
      listItems().forEach((item, index) => {
        const badge = item.querySelector(".fc-item-order");
        if (badge) badge.textContent = String(index + 1);
      });
    };
    const stopDrag = () => {
      if (!dragState) return;
      dragState.item.classList.remove("is-dragging");
      window.removeEventListener("pointermove", onDragMove, true);
      window.removeEventListener("pointerup", onDragEnd, true);
      window.removeEventListener("pointercancel", onDragEnd, true);
      window.removeEventListener("blur", onDragEnd, true);
      dragState = null;
    };
    const onDragMove = (event) => {
      if (!dragState || event.pointerId !== dragState.pointerId) return;
      event.preventDefault();
      if (!dragState.moved && Math.abs(event.clientY - dragState.startY) < 4) return;
      dragState.moved = true;
      const siblings = listItems().filter((item) => item !== dragState.item);
      let placed = false;
      for (const sibling of siblings) {
        const rect = sibling.getBoundingClientRect();
        if (event.clientY < rect.top + rect.height / 2) {
          if (dragState.item.nextElementSibling !== sibling) {
            list.insertBefore(dragState.item, sibling);
          }
          placed = true;
          break;
        }
      }
      if (!placed) list.appendChild(dragState.item);
      renumberLocalItems();
    };
    const onDragEnd = (event) => {
      if (!dragState) return;
      if (event instanceof PointerEvent && event.pointerId !== dragState.pointerId) return;
      const state = dragState;
      stopDrag();
      if (!state.moved) return;
      const keys = listItems().map((item) => item.dataset.key ?? "").filter(Boolean);
      if (keys.length && keys.join("|") !== state.initialKeys.join("|")) {
        callbacks.onReorder(keys);
      }
    };
    const beginDrag = (event, item) => {
      if (event.button !== 0 || dragState) return;
      if (event.target instanceof Element && event.target.closest("button, input, label, .fc-media-section")) {
        return;
      }
      if (isMobileRuntime() && !(event.target instanceof Element && event.target.closest(".fc-item-handle"))) {
        return;
      }
      dragState = {
        pointerId: event.pointerId,
        item,
        startY: event.clientY,
        moved: false,
        initialKeys: listItems().map((el) => el.dataset.key ?? "").filter(Boolean)
      };
      item.classList.add("is-dragging");
      window.addEventListener("pointermove", onDragMove, true);
      window.addEventListener("pointerup", onDragEnd, true);
      window.addEventListener("pointercancel", onDragEnd, true);
      window.addEventListener("blur", onDragEnd, true);
      event.preventDefault();
    };
    const renderItems = (items) => {
      list.replaceChildren();
      if (!items.length) {
        const empty = document.createElement("li");
        empty.className = "fc-empty";
        empty.textContent = "暂无已选帖子";
        list.appendChild(empty);
        return;
      }
      items.forEach((item, index) => {
        const li = document.createElement("li");
        li.className = "fc-item";
        li.dataset.key = item.key;
        li.title = "拖拽调整拼接顺序";
        const row = document.createElement("div");
        row.className = "fc-item-row";
        const handle = document.createElement("span");
        handle.className = "fc-item-handle";
        handle.textContent = "≡";
        handle.setAttribute("aria-hidden", "true");
        const order = document.createElement("span");
        order.className = "fc-item-order";
        order.textContent = String(index + 1);
        const main = document.createElement("div");
        main.className = "fc-item-main";
        const itemTitle = document.createElement("div");
        itemTitle.className = "fc-item-title";
        itemTitle.textContent = item.title;
        const subtitle = document.createElement("div");
        subtitle.className = "fc-item-sub";
        if (item.status === "error") {
          subtitle.classList.add("is-error");
          subtitle.textContent = `渲染失败：${item.error ?? "未知错误"}`;
        } else if (item.status === "pending") {
          subtitle.textContent = "渲染中…";
        } else {
          subtitle.textContent = item.subtitle;
        }
        main.append(itemTitle, subtitle);
        const deleteBtn = document.createElement("button");
        deleteBtn.type = "button";
        deleteBtn.className = "fc-item-delete";
        deleteBtn.textContent = "删除";
        deleteBtn.title = "从选中列表移除";
        deleteBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          callbacks.onDelete(item.key);
        });
        row.append(handle, order, main, deleteBtn);
        li.appendChild(row);
        if (item.media.length > 1) {
          const mediaSection = document.createElement("div");
          mediaSection.className = "fc-media-section";
          const selectedSet = item.mediaSelection === null ? null : new Set(item.mediaSelection);
          const checkedCount = selectedSet ? item.media.filter((media) => selectedSet.has(media.index)).length : item.media.length;
          const mediaHead = document.createElement("div");
          mediaHead.className = "fc-media-head";
          mediaHead.textContent = `媒体筛选（已选 ${checkedCount}/${item.media.length}）`;
          const grid = document.createElement("div");
          grid.className = "fc-media-grid";
          item.media.forEach((media) => {
            const checked = selectedSet === null || selectedSet.has(media.index);
            const label = document.createElement("label");
            label.className = `fc-media-thumb${checked ? " is-selected" : " is-unselected"}`;
            label.title = media.alt || `媒体 ${media.index + 1}`;
            const input = document.createElement("input");
            input.type = "checkbox";
            input.dataset.mediaIndex = String(media.index);
            input.checked = checked;
            input.setAttribute("aria-label", `媒体 ${media.index + 1}`);
            const img = document.createElement("img");
            img.loading = "lazy";
            img.alt = media.alt || `媒体 ${media.index + 1}`;
            img.src = media.thumbnail;
            label.append(input, img);
            if (media.type !== "image") {
              const badge = document.createElement("span");
              badge.className = "fc-media-type";
              badge.textContent = media.type === "video" ? "视频" : media.type === "gif" ? "GIF" : "卡片";
              label.appendChild(badge);
            }
            input.addEventListener("change", () => {
              const indices = Array.from(
                grid.querySelectorAll('input[type="checkbox"]')
              ).filter((el) => el.checked).map((el) => Number(el.dataset.mediaIndex)).filter((value) => Number.isFinite(value));
              callbacks.onMediaSelectionChange(item.key, indices);
            });
            grid.appendChild(label);
          });
          mediaSection.append(mediaHead, grid);
          li.appendChild(mediaSection);
        }
        li.addEventListener("pointerdown", (event) => beginDrag(event, li));
        list.appendChild(li);
      });
    };
    const update = (state) => {
      renderItems(state.items);
      const count = state.items.length;
      itemsBtn.textContent = `条目 (${count})`;
      themeSelect.value = state.theme;
      const metaParts = [`${count} 条`, `宽度 ${state.width}px`];
      metaParts.push(`主题 ${THEME_LABELS[state.theme]}`);
      if (state.gap !== void 0) metaParts.push(`间距 ${state.gap}px`);
      if (state.scale !== void 0) metaParts.push(`倍率 ${state.scale}×`);
      if (state.canvas) metaParts.push(`${state.canvas.width}×${state.canvas.height}px`);
      meta.textContent = metaParts.join(" · ");
      if (state.canvas) {
        if (displayedCanvas !== state.canvas) {
          displayedCanvas = state.canvas;
          displayedCanvas.classList.add("fc-preview-canvas");
          viewport.replaceChildren(displayedCanvas);
        }
        applyZoom();
      } else {
        displayedCanvas = null;
        viewport.replaceChildren(emptyEl);
        emptyEl.textContent = state.loading ? "正在渲染…" : "暂无可预览内容";
        applyZoom();
      }
      loadingEl.hidden = !(state.loading && displayedCanvas);
      loadingEl.textContent = state.loading ? state.message ?? "正在渲染…" : "";
      if (noticeTimer !== null) {
        window.clearTimeout(noticeTimer);
        noticeTimer = null;
      }
      noticeText = "";
      if (state.loading) {
        setStatusText(state.message ?? "正在渲染…", false);
      } else if (state.message) {
        setStatusText(state.message, Boolean(state.isError));
      } else {
        setStatusText("");
      }
    };
    const close = () => {
      if (modal.hidden) return;
      stopDrag();
      modal.hidden = true;
      setSidebarOpen(false);
      displayedCanvas = null;
      viewport.replaceChildren(emptyEl);
      renderItems([]);
      setStatusText("");
      if (noticeTimer !== null) {
        window.clearTimeout(noticeTimer);
        noticeTimer = null;
      }
      zoomMode = "fit";
      callbacks.onClose();
    };
    settingsBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      callbacks.onSettings();
    });
    themeSelect.addEventListener("change", (event) => {
      event.stopPropagation();
      if (isValidThemePreference(themeSelect.value)) {
        callbacks.onThemeChange(themeSelect.value);
      }
    });
    exportBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      callbacks.onExport();
    });
    closeBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      close();
    });
    itemsBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      setSidebarOpen(!sidebarOpen);
    });
    sidebarCloseBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      setSidebarOpen(false);
    });
    sidebarBackdrop.addEventListener("click", (event) => {
      event.stopPropagation();
      setSidebarOpen(false);
    });
    modal.addEventListener("click", (event) => {
      event.stopPropagation();
      if (event.target === modal) close();
    });
    for (const type of ["pointerdown", "mousedown", "auxclick", "dblclick"]) {
      modal.addEventListener(type, (event) => event.stopPropagation());
    }
    modal.addEventListener("wheel", (event) => event.stopPropagation(), { passive: true });
    zoomOutBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      stepZoom(1 / ZOOM_STEP);
    });
    zoomInBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      stepZoom(ZOOM_STEP);
    });
    fitBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      zoomMode = "fit";
      applyZoom();
    });
    hundredBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      zoomMode = 1;
      applyZoom();
    });
    viewport.addEventListener(
      "wheel",
      (event) => {
        if (!displayedCanvas || !(event.ctrlKey || event.metaKey)) return;
        event.preventDefault();
        stepZoom(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
      },
      { passive: false }
    );
    window.addEventListener("resize", () => {
      if (!modal.hidden) applyZoom();
    });
    return {
      open() {
        modal.hidden = false;
        setSidebarOpen(false);
        viewport.scrollTop = 0;
        viewport.scrollLeft = 0;
        applyZoom();
      },
      close,
      isOpen() {
        return !modal.hidden;
      },
      update,
      setNotice(text, isError = false, action = null) {
        if (noticeTimer !== null) {
          window.clearTimeout(noticeTimer);
          noticeTimer = null;
        }
        noticeText = text;
        setStatusText(text, isError, action);
        if (!text || action) return;
        noticeTimer = window.setTimeout(() => {
          noticeTimer = null;
          if (noticeText === text) setStatusText("");
        }, NOTICE_DURATION);
      },
      setBusy(busy) {
        exportBtn.disabled = busy;
        exportBtn.textContent = busy ? "导出中…" : "导出";
      }
    };
  }

  // src/ui/selection-overlay.ts
  var SelectionOverlay = class {
    layer;
    constructor(layer) {
      this.layer = layer;
    }
    render(selected, hover) {
      const fragment = document.createDocumentFragment();
      for (const item of selected) {
        fragment.appendChild(this.createBox(item.rect, String(item.index), false));
      }
      if (hover) {
        fragment.appendChild(this.createBox(hover.rect, hover.label, !hover.selected));
      }
      this.layer.replaceChildren(fragment);
    }
    clear() {
      this.layer.replaceChildren();
    }
    createBox(rect, label, isPlus) {
      const box = document.createElement("div");
      box.className = "fc-box";
      box.style.left = `${rect.left}px`;
      box.style.top = `${rect.top}px`;
      box.style.width = `${rect.width}px`;
      box.style.height = `${rect.height}px`;
      const badge = document.createElement("span");
      badge.className = isPlus ? "fc-badge is-plus" : "fc-badge";
      badge.textContent = label;
      box.appendChild(badge);
      return box;
    }
  };

  // src/ui/settings-panel.ts
  function createField(id, labelText, control, hintText) {
    const field = document.createElement("div");
    field.className = "fc-field";
    const label = document.createElement("label");
    label.htmlFor = id;
    label.textContent = labelText;
    const hint = document.createElement("div");
    hint.className = "fc-hint";
    hint.textContent = hintText;
    field.append(label, control, hint);
    return field;
  }
  function createSettingsPanel(container, adapter, onApply) {
    const panel = document.createElement("div");
    panel.className = "fc-panel";
    panel.setAttribute("data-fly-card-settings", "");
    panel.hidden = true;
    const title = document.createElement("h2");
    title.textContent = "设置";
    const widthInput = document.createElement("input");
    widthInput.id = "fc-width-input";
    widthInput.className = "fc-input";
    widthInput.type = "number";
    widthInput.min = String(MIN_OUTPUT_WIDTH);
    widthInput.max = String(MAX_OUTPUT_WIDTH);
    widthInput.step = "1";
    widthInput.inputMode = "numeric";
    const widthField = createField(
      widthInput.id,
      "输出宽度 (px)",
      widthInput,
      `默认 ${getAdapterDefaultWidth(adapter)}px，建议 480–1600`
    );
    const gapInput = document.createElement("input");
    gapInput.id = "fc-gap-input";
    gapInput.className = "fc-input";
    gapInput.type = "number";
    gapInput.min = String(MIN_GAP);
    gapInput.max = String(MAX_GAP);
    gapInput.step = "1";
    gapInput.inputMode = "numeric";
    const gapField = createField(
      gapInput.id,
      "项间距 (px)",
      gapInput,
      `默认 16px，范围 ${MIN_GAP}–${MAX_GAP}`
    );
    const scaleInput = document.createElement("input");
    scaleInput.id = "fc-scale-input";
    scaleInput.className = "fc-input";
    scaleInput.type = "number";
    scaleInput.min = String(MIN_SCALE);
    scaleInput.max = String(MAX_SCALE);
    scaleInput.step = "0.01";
    scaleInput.inputMode = "decimal";
    const scaleField = createField(
      scaleInput.id,
      "导出倍率",
      scaleInput,
      `移动端默认 2×、桌面默认 1×；手动值优先；范围 ${MIN_SCALE}–${MAX_SCALE}，支持小数；输出像素 = 宽度 × 倍率`
    );
    const formatSelect = document.createElement("select");
    formatSelect.id = "fc-format-select";
    formatSelect.className = "fc-input";
    for (const [value, label] of [
      ["png", "PNG"],
      ["jpeg", "JPEG（质量 0.92）"]
    ]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      formatSelect.appendChild(option);
    }
    const formatField = createField(formatSelect.id, "导出格式", formatSelect, "默认 PNG");
    const themeSelect = document.createElement("select");
    themeSelect.id = "fc-theme-select";
    themeSelect.className = "fc-input";
    for (const { value, label } of THEME_OPTIONS) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      themeSelect.appendChild(option);
    }
    const themeField = createField(
      themeSelect.id,
      "主题",
      themeSelect,
      "默认跟随网站；切换后已选帖子会按新主题重新渲染"
    );
    const fallbackInput = document.createElement("input");
    fallbackInput.id = "fc-fallback-input";
    fallbackInput.type = "checkbox";
    const fallbackLabel = document.createElement("label");
    fallbackLabel.className = "fc-check";
    fallbackLabel.htmlFor = fallbackInput.id;
    fallbackLabel.append(fallbackInput, document.createTextNode("主路线失败时尝试 html2canvas 降级"));
    const fallbackField = document.createElement("div");
    fallbackField.className = "fc-field";
    const fallbackHint = document.createElement("div");
    fallbackHint.className = "fc-hint";
    fallbackHint.textContent = "未内置 html2canvas，仅在页面已加载时生效";
    fallbackField.append(fallbackLabel, fallbackHint);
    const experimental = document.createElement("div");
    experimental.className = "fc-hint fc-experimental";
    experimental.textContent = "移动端 Android Edge + Tampermonkey 为实验性支持；iOS 不支持。";
    const error = document.createElement("div");
    error.className = "fc-error";
    error.setAttribute("data-fc-error", "");
    const actions = document.createElement("div");
    actions.className = "fc-actions";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "fc-btn";
    cancelBtn.textContent = "取消";
    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "fc-btn is-active";
    applyBtn.textContent = "应用";
    actions.append(cancelBtn, applyBtn);
    panel.append(
      title,
      widthField,
      gapField,
      scaleField,
      themeField,
      formatField,
      fallbackField,
      experimental,
      error,
      actions
    );
    container.appendChild(panel);
    const clearError = () => {
      error.textContent = "";
    };
    const close = () => {
      panel.hidden = true;
      clearError();
    };
    const apply = () => {
      const width = Number(widthInput.value);
      if (!isValidWidth(width)) {
        error.textContent = `输出宽度需为 ${MIN_OUTPUT_WIDTH}–${MAX_OUTPUT_WIDTH} 之间的数字`;
        widthInput.focus();
        return;
      }
      const gap = Number(gapInput.value);
      if (!isValidGap(gap)) {
        error.textContent = `项间距需为 ${MIN_GAP}–${MAX_GAP} 之间的数字`;
        gapInput.focus();
        return;
      }
      const scale = Number(scaleInput.value);
      if (!isValidScale(scale)) {
        error.textContent = `导出倍率需为 ${MIN_SCALE}–${MAX_SCALE} 之间的数字`;
        scaleInput.focus();
        return;
      }
      const format = formatSelect.value === "jpeg" ? "jpeg" : "png";
      const theme = isValidThemePreference(themeSelect.value) ? themeSelect.value : "auto";
      onApply({
        width: Math.round(width),
        gap: Math.round(gap),
        scale: Math.round(scale * 100) / 100,
        format,
        fallbackEnabled: fallbackInput.checked,
        theme
      });
      close();
    };
    cancelBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      close();
    });
    applyBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      apply();
    });
    for (const control of [widthInput, gapInput, scaleInput, themeSelect, formatSelect]) {
      control.addEventListener("input", clearError);
      control.addEventListener("keydown", (event) => {
        const key = event instanceof KeyboardEvent ? event.key : "";
        if (key === "Enter") {
          event.preventDefault();
          apply();
        } else if (key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
      });
    }
    fallbackInput.addEventListener("change", clearError);
    for (const type of ["pointerdown", "mousedown", "click", "auxclick", "dblclick"]) {
      panel.addEventListener(type, (event) => event.stopPropagation());
    }
    return {
      open(settings) {
        widthInput.value = String(settings.width);
        gapInput.value = String(settings.gap);
        scaleInput.value = String(settings.scale);
        themeSelect.value = settings.theme;
        formatSelect.value = settings.format;
        fallbackInput.checked = settings.fallbackEnabled;
        clearError();
        panel.hidden = false;
        widthInput.focus();
        widthInput.select();
      },
      close,
      isOpen() {
        return !panel.hidden;
      }
    };
  }

  // src/ui/shadow-root.ts
  var UI_CSS = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  pointer-events: none;
  display: block;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 13px;
  line-height: 1.4;
  color: #e7e9ea;
}
*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }
[data-fly-card-overlay] {
  position: fixed;
  inset: 0;
  z-index: 1;
  pointer-events: none;
}
.fc-box {
  position: fixed;
  border: 2px solid #1d9bf0;
  background: rgba(29, 155, 240, 0.08);
  pointer-events: none;
  box-sizing: border-box;
}
.fc-badge {
  position: absolute;
  top: -2px;
  right: -2px;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  background: #1d9bf0;
  color: #ffffff;
  font: 700 12px/22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  text-align: center;
  pointer-events: none;
}
.fc-badge.is-plus { background: #536471; }
[data-fly-card-toolbar] {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 4;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px;
  background: #16181c;
  border: 1px solid #2f3336;
  color: #e7e9ea;
  pointer-events: auto;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
}
.fc-count {
  padding: 0 8px;
  color: #8b98a5;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.fc-btn {
  appearance: none;
  background: transparent;
  border: 1px solid transparent;
  color: #e7e9ea;
  font: inherit;
  padding: 6px 10px;
  cursor: pointer;
  white-space: nowrap;
  border-radius: 0;
}
.fc-btn:hover { background: #2f3336; }
.fc-btn:focus-visible { outline: 2px solid #1d9bf0; outline-offset: 1px; }
.fc-btn.is-active { background: #1d9bf0; color: #ffffff; }
.fc-btn:disabled { opacity: 0.45; cursor: default; }
.fc-toolbar-toggle,
.fc-modal-items-btn,
.fc-sidebar-close,
.fc-sidebar-backdrop { display: none; }
[data-fly-card-status] {
  position: fixed;
  right: 16px;
  bottom: 64px;
  z-index: 4;
  max-width: 340px;
  padding: 6px 10px;
  background: rgba(22, 24, 28, 0.96);
  border: 1px solid #2f3336;
  color: #e7e9ea;
  pointer-events: none;
}
[data-fly-card-status].is-error { border-color: #f4212e; color: #ffd6d9; }
[data-fly-card-hint] {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 4;
  padding: 6px 12px;
  background: rgba(22, 24, 28, 0.96);
  border: 1px solid #2f3336;
  color: #e7e9ea;
  pointer-events: none;
  white-space: nowrap;
}
[data-fly-card-panels] {
  position: fixed;
  inset: 0;
  z-index: 5;
  pointer-events: none;
}
.fc-panel {
  position: fixed;
  right: 16px;
  bottom: 64px;
  z-index: 7;
  width: 280px;
  max-height: calc(100vh - 96px);
  overflow: auto;
  padding: 12px;
  background: #16181c;
  border: 1px solid #2f3336;
  color: #e7e9ea;
  pointer-events: auto;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
}
.fc-panel h2 {
  margin: 0 0 10px;
  font-size: 14px;
  font-weight: 700;
}
.fc-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 10px;
}
.fc-field label { color: #8b98a5; }
.fc-input {
  width: 100%;
  padding: 6px 8px;
  background: #000000;
  border: 1px solid #2f3336;
  color: #ffffff;
  font: inherit;
  border-radius: 0;
}
.fc-input:focus { outline: 2px solid #1d9bf0; outline-offset: -1px; }
select.fc-input { cursor: pointer; }
.fc-check {
  display: flex;
  align-items: center;
  gap: 8px;
  color: #e7e9ea;
  cursor: pointer;
}
.fc-check input { margin: 0; accent-color: #1d9bf0; }
.fc-hint { color: #8b98a5; font-size: 12px; }
.fc-experimental { margin: 2px 0 10px; }
.fc-error { color: #ff6b75; font-size: 12px; min-height: 16px; }
.fc-actions { display: flex; justify-content: flex-end; gap: 6px; }
.fc-modal {
  position: fixed;
  inset: 0;
  z-index: 6;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.82);
  pointer-events: auto;
}
.fc-modal-panel {
  display: flex;
  flex-direction: column;
  width: 96vw;
  height: 92vh;
  max-width: 1600px;
  background: #000000;
  border: 1px solid #2f3336;
  color: #e7e9ea;
  pointer-events: auto;
}
.fc-modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 12px;
  border-bottom: 1px solid #2f3336;
  flex: 0 0 auto;
}
.fc-modal-heading {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}
.fc-modal-title { font-weight: 700; white-space: nowrap; }
.fc-modal-meta {
  color: #8b98a5;
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fc-modal-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
}
.fc-modal-content {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  position: relative;
}
.fc-modal-stage {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
.fc-modal-zoom {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 12px;
  border-bottom: 1px solid #2f3336;
  flex: 0 0 auto;
}
.fc-zoom-value {
  min-width: 52px;
  text-align: center;
  color: #8b98a5;
  font-variant-numeric: tabular-nums;
}
.fc-zoom-hint {
  margin-left: auto;
  color: #536471;
  font-size: 12px;
  white-space: nowrap;
}
.fc-modal-theme-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #8b98a5;
  font-size: 12px;
  white-space: nowrap;
  flex: 0 0 auto;
}
.fc-modal-theme {
  width: auto;
  min-width: 96px;
  padding: 4px 6px;
  flex: 0 0 auto;
}
.fc-modal-stage-body {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
}
.fc-modal-viewport {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  padding: 12px;
  overflow: auto;
  overscroll-behavior: contain;
  background: #0a0a0a;
}
.fc-preview-canvas {
  display: block;
  margin: 0 auto;
  max-width: none;
  max-height: none;
  background: transparent;
}
.fc-modal-loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.55);
  color: #e7e9ea;
  pointer-events: none;
  text-align: center;
}
.fc-modal-status {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 6px 12px;
  border-top: 1px solid #2f3336;
  color: #8b98a5;
  font-size: 12px;
  flex: 0 0 auto;
}
.fc-modal-status-text { min-width: 0; }
.fc-modal-status-action {
  margin-left: auto;
  border-color: #1d9bf0;
  color: #1d9bf0;
  padding: 4px 8px;
  min-height: 30px;
}
.fc-modal-status-action:hover { background: rgba(29, 155, 240, 0.15); }
.fc-modal-status.is-error { color: #ff6b75; }
.fc-modal-empty {
  padding: 48px 24px;
  text-align: center;
  color: #8b98a5;
}
.fc-empty {
  padding: 12px;
  text-align: center;
  color: #8b98a5;
}
.fc-modal-sidebar {
  display: flex;
  flex-direction: column;
  flex: 0 0 auto;
  width: 280px;
  min-height: 0;
  border-left: 1px solid #2f3336;
}
.fc-sidebar-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid #2f3336;
  color: #8b98a5;
  font-size: 12px;
  flex: 0 0 auto;
}
.fc-item-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1 1 auto;
  min-height: 0;
  margin: 0;
  padding: 6px;
  overflow: auto;
  list-style: none;
}
.fc-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px 8px;
  background: #16181c;
  border: 1px solid #2f3336;
  cursor: grab;
  user-select: none;
  touch-action: none;
}
.fc-item-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.fc-item.is-dragging {
  opacity: 0.55;
  border-color: #1d9bf0;
  cursor: grabbing;
}
.fc-item-handle {
  color: #8b98a5;
  font-size: 14px;
  line-height: 1;
  flex: 0 0 auto;
}
.fc-item-order {
  min-width: 22px;
  height: 22px;
  line-height: 22px;
  text-align: center;
  background: #1d9bf0;
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  flex: 0 0 auto;
}
.fc-item-main {
  flex: 1 1 auto;
  min-width: 0;
}
.fc-item-title {
  color: #e7e9ea;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fc-item-sub {
  color: #8b98a5;
  font-size: 11px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fc-item-sub.is-error { color: #ff6b75; }
.fc-item-delete {
  appearance: none;
  background: transparent;
  border: 1px solid transparent;
  color: #8b98a5;
  font: inherit;
  font-size: 12px;
  padding: 3px 6px;
  cursor: pointer;
  flex: 0 0 auto;
}
.fc-item-delete:hover { color: #ff6b75; border-color: #f4212e; }
.fc-item-delete:focus-visible { outline: 2px solid #1d9bf0; outline-offset: 1px; }
.fc-media-section {
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: default;
  user-select: none;
}
.fc-media-head { color: #8b98a5; font-size: 11px; }
.fc-media-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
}
.fc-media-thumb {
  position: relative;
  display: block;
  aspect-ratio: 1;
  overflow: hidden;
  background: #000000;
  border: 1px solid #2f3336;
  cursor: pointer;
}
.fc-media-thumb.is-selected { border-color: #1d9bf0; }
.fc-media-thumb img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.fc-media-thumb.is-unselected img { opacity: 0.35; }
.fc-media-thumb input {
  position: absolute;
  top: 3px;
  left: 3px;
  z-index: 1;
  margin: 0;
  accent-color: #1d9bf0;
  cursor: pointer;
}
.fc-media-type {
  position: absolute;
  right: 2px;
  bottom: 2px;
  padding: 0 3px;
  background: rgba(0, 0, 0, 0.7);
  color: #ffffff;
  font-size: 9px;
  line-height: 14px;
  pointer-events: none;
}

:host([data-fc-mobile]) [data-fly-card-toolbar] {
  top: auto;
  left: 0;
  right: 0;
  bottom: 0;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 6px;
  padding: 8px 8px calc(8px + env(safe-area-inset-bottom, 0px));
  border-left: 0;
  border-right: 0;
  border-bottom: 0;
  box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.45);
}
:host([data-fc-mobile]) .fc-count {
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 0 8px;
  font-size: 14px;
  flex: 1 1 auto;
}
:host([data-fc-mobile]) .fc-btn {
  min-height: 44px;
  min-width: 44px;
  padding: 10px 12px;
  font-size: 14px;
}
:host([data-fc-mobile]) .fc-toolbar-toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
:host([data-fc-mobile]) [data-fly-card-toolbar][data-collapsed="true"] .fc-btn:not(.fc-export-btn):not(.fc-toolbar-toggle) {
  display: none;
}
:host([data-fc-mobile]) [data-fly-card-status] {
  left: 8px;
  right: 8px;
  bottom: calc(126px + env(safe-area-inset-bottom, 0px));
  max-width: none;
}
:host([data-fc-mobile]) [data-fly-card-toolbar][data-collapsed="true"] + [data-fly-card-status] {
  bottom: calc(74px + env(safe-area-inset-bottom, 0px));
}
:host([data-fc-mobile]) [data-fly-card-hint] {
  top: calc(8px + env(safe-area-inset-top, 0px));
  left: 50%;
  right: auto;
  width: max-content;
  max-width: calc(100vw - 96px);
  transform: translateX(-50%);
  white-space: normal;
  text-align: center;
}
:host([data-fc-mobile]) .fc-box {
  border-width: 3px;
  background: rgba(29, 155, 240, 0.14);
}
:host([data-fc-mobile]) .fc-badge {
  min-width: 28px;
  height: 28px;
  line-height: 28px;
  font-size: 14px;
}
:host([data-fc-mobile]) .fc-panel {
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 8;
  width: auto;
  max-height: calc(100vh - 12px);
  max-height: calc(100dvh - 12px);
  padding: 12px 12px calc(12px + env(safe-area-inset-bottom, 0px));
  border-left: 0;
  border-right: 0;
  border-bottom: 0;
}
:host([data-fc-mobile]) .fc-panel h2 { font-size: 16px; }
:host([data-fc-mobile]) .fc-input {
  min-height: 44px;
  padding: 10px;
  font-size: 16px;
}
:host([data-fc-mobile]) .fc-check { min-height: 44px; }
:host([data-fc-mobile]) .fc-check input { width: 22px; height: 22px; }
:host([data-fc-mobile]) .fc-actions .fc-btn { flex: 1 1 0; min-height: 44px; }
:host([data-fc-mobile]) .fc-modal {
  align-items: stretch;
  padding: 0;
}
:host([data-fc-mobile]) .fc-modal-panel {
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  max-width: none;
  border: 0;
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
:host([data-fc-mobile]) .fc-modal-header {
  gap: 6px;
  padding: calc(8px + env(safe-area-inset-top, 0px)) 8px 8px;
}
:host([data-fc-mobile]) .fc-modal-heading { flex: 1 1 100px; min-width: 0; }
:host([data-fc-mobile]) .fc-modal-actions { gap: 2px; }
:host([data-fc-mobile]) .fc-modal-actions .fc-btn {
  min-height: 44px;
  min-width: 44px;
  padding: 10px 8px;
}
:host([data-fc-mobile]) .fc-modal-items-btn,
:host([data-fc-mobile]) .fc-sidebar-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
:host([data-fc-mobile]) .fc-modal-zoom {
  gap: 4px;
  padding: 6px 8px;
  overflow-x: auto;
}
:host([data-fc-mobile]) .fc-modal-zoom .fc-btn {
  min-height: 44px;
  min-width: 44px;
  padding: 10px 8px;
}
:host([data-fc-mobile]) .fc-modal-theme-label {
  min-height: 44px;
  font-size: 13px;
}
:host([data-fc-mobile]) .fc-modal-theme {
  min-width: 108px;
}
:host([data-fc-mobile]) .fc-zoom-hint { display: none; }
:host([data-fc-mobile]) .fc-modal-content { flex-direction: column; }
:host([data-fc-mobile]) .fc-modal-viewport { padding: 8px; }
:host([data-fc-mobile]) .fc-modal-sidebar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 3;
  width: auto;
  max-height: min(58vh, 480px);
  max-height: min(58dvh, 480px);
  border-left: 0;
  border-top: 1px solid #2f3336;
  background: #16181c;
  box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.5);
  transform: translateY(105%);
  visibility: hidden;
  pointer-events: none;
  transition: transform 160ms ease, visibility 160ms ease;
}
:host([data-fc-mobile]) .fc-modal-sidebar.is-open {
  transform: translateY(0);
  visibility: visible;
  pointer-events: auto;
}
:host([data-fc-mobile]) .fc-sidebar-backdrop {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: block;
  background: rgba(0, 0, 0, 0.45);
  pointer-events: auto;
}
:host([data-fc-mobile]) .fc-sidebar-header { padding: 8px; }
:host([data-fc-mobile]) .fc-item-list {
  gap: 6px;
  padding: 8px;
}
:host([data-fc-mobile]) .fc-item {
  padding: 8px;
  touch-action: pan-y;
}
:host([data-fc-mobile]) .fc-item-handle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  touch-action: none;
}
:host([data-fc-mobile]) .fc-item-delete {
  min-width: 44px;
  min-height: 44px;
  padding: 8px;
  font-size: 13px;
}
:host([data-fc-mobile]) .fc-media-thumb input {
  top: 5px;
  left: 5px;
  width: 20px;
  height: 20px;
}
:host([data-fc-mobile]) .fc-modal-status { padding: 8px; font-size: 13px; }
:host([data-fc-mobile]) .fc-modal-status-action {
  min-height: 44px;
  padding: 8px 10px;
}
`;
  function createUiRoot() {
    const host = document.createElement("div");
    host.id = "fly-card-host";
    host.toggleAttribute("data-fc-mobile", getRuntimeEnvironment().mobile);
    host.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:block;";
    const shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = UI_CSS;
    shadow.appendChild(style);
    const overlayLayer = document.createElement("div");
    overlayLayer.setAttribute("data-fly-card-overlay", "");
    const hint = document.createElement("div");
    hint.setAttribute("data-fly-card-hint", "");
    hint.hidden = true;
    const statusContainer = document.createElement("div");
    statusContainer.setAttribute("data-fly-card-status", "");
    statusContainer.hidden = true;
    const toolbarContainer = document.createElement("div");
    toolbarContainer.setAttribute("data-fly-card-toolbar", "");
    const panelContainer = document.createElement("div");
    panelContainer.setAttribute("data-fly-card-panels", "");
    shadow.append(overlayLayer, hint, toolbarContainer, statusContainer, panelContainer);
    document.documentElement.appendChild(host);
    return {
      host,
      overlayLayer,
      toolbarContainer,
      statusContainer,
      hint,
      panelContainer,
      destroy() {
        host.remove();
      },
      setMobile(mobile) {
        host.toggleAttribute("data-fc-mobile", mobile);
      },
      setHint(visible, text = "") {
        hint.hidden = !visible;
        hint.textContent = visible ? text : "";
      }
    };
  }

  // src/ui/toolbar.ts
  var INTERACTIVE_EVENTS = [
    "pointerdown",
    "mousedown",
    "click",
    "auxclick",
    "dblclick"
  ];
  function createButton2(label, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "fc-btn";
    button.textContent = label;
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      onClick();
    });
    return button;
  }
  function createToolbar(container, statusContainer, callbacks) {
    for (const type of INTERACTIVE_EVENTS) {
      container.addEventListener(type, (event) => event.stopPropagation());
    }
    const countEl = document.createElement("span");
    countEl.className = "fc-count";
    countEl.textContent = "已选 0";
    const selectBtn = createButton2("选择", callbacks.onToggleSelect);
    selectBtn.title = "开启或关闭选择模式";
    selectBtn.setAttribute("aria-pressed", "false");
    const previewBtn = createButton2("预览", callbacks.onPreview);
    previewBtn.title = "预览当前选中的帖子";
    const exportBtn = createButton2("导出", callbacks.onExport);
    exportBtn.classList.add("fc-export-btn");
    exportBtn.title = "导出 PNG 图片";
    const clearBtn = createButton2("清空", callbacks.onClear);
    clearBtn.title = "清空所有已选帖子";
    const settingsBtn = createButton2("设置", callbacks.onSettings);
    settingsBtn.title = "输出与导出设置";
    const closeBtn = createButton2("关闭", callbacks.onClose);
    closeBtn.title = "关闭 fly-card 工具条";
    let collapsed = false;
    const toggleBtn = createButton2("收起", () => {
      collapsed = !collapsed;
      container.dataset.collapsed = String(collapsed);
      toggleBtn.textContent = collapsed ? "展开" : "收起";
      toggleBtn.setAttribute("aria-expanded", String(!collapsed));
    });
    toggleBtn.classList.add("fc-toolbar-toggle");
    toggleBtn.setAttribute("aria-expanded", "true");
    toggleBtn.title = "收起或展开工具条";
    container.dataset.collapsed = "false";
    container.append(
      countEl,
      selectBtn,
      previewBtn,
      exportBtn,
      clearBtn,
      settingsBtn,
      closeBtn,
      toggleBtn
    );
    return {
      setCount(count) {
        countEl.textContent = `已选 ${count}`;
      },
      setSelecting(active) {
        selectBtn.classList.toggle("is-active", active);
        selectBtn.textContent = active ? "选择中" : "选择";
        selectBtn.setAttribute("aria-pressed", String(active));
      },
      setStatus(text, isError = false) {
        statusContainer.hidden = !text;
        statusContainer.textContent = text;
        statusContainer.classList.toggle("is-error", isError);
      },
      setBusy(busy) {
        previewBtn.disabled = busy;
        exportBtn.disabled = busy;
        clearBtn.disabled = busy;
      }
    };
  }

  // src/main.ts
  var HOST_ID6 = "fly-card-host";
  function formatLocalDateTimestamp(date = /* @__PURE__ */ new Date()) {
    const pad = (value) => String(value).padStart(2, "0");
    const datePart = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
    const timePart = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
    return `${datePart}-${timePart}`;
  }
  function buildExportFilename(format) {
    const extension = format === "jpeg" ? "jpg" : "png";
    return `FLY_CARD-${formatLocalDateTimestamp()}.${extension}`;
  }
  function bootstrap() {
    if (document.getElementById(HOST_ID6)) return;
    let currentUrl;
    try {
      currentUrl = new URL(location.href);
    } catch {
      return;
    }
    const adapter = resolveAdapter(currentUrl);
    if (!adapter) return;
    const ui = createUiRoot();
    const overlay = new SelectionOverlay(ui.overlayLayer);
    let settings = loadSettings(adapter);
    let closed = false;
    let urlTimer = null;
    let statusTimer = null;
    let stopEnvironmentWatch = null;
    let fallbackDownloadUrl = null;
    let themeObserver = null;
    let systemThemeMedia = null;
    let lastOutputTheme = resolveOutputTheme(settings.theme);
    let toolbar;
    let settingsPanel;
    let previewModal;
    let controller;
    let store;
    let previewRenderToken = 0;
    let previewCanvas = null;
    const setStatus = (text, isError = false) => {
      if (statusTimer !== null) {
        window.clearTimeout(statusTimer);
        statusTimer = null;
      }
      toolbar.setStatus(text, isError);
      if (text && !isError) {
        statusTimer = window.setTimeout(() => {
          toolbar.setStatus("", false);
          statusTimer = null;
        }, 4e3);
      }
    };
    const releasePreviewCanvas = () => {
      if (!previewCanvas) return;
      previewCanvas.width = 0;
      previewCanvas.height = 0;
      previewCanvas = null;
    };
    const releaseFallbackDownloadUrl = () => {
      if (!fallbackDownloadUrl) return;
      URL.revokeObjectURL(fallbackDownloadUrl);
      fallbackDownloadUrl = null;
    };
    const updateSelectionStatus = () => {
      const entries = store.getSelected();
      const errorEntries = entries.filter((entry) => entry.status === "error");
      if (errorEntries.length) {
        const first = errorEntries[0];
        if (first) {
          const suffix = errorEntries.length > 1 ? `（共 ${errorEntries.length} 条失败）` : "";
          setStatus(`渲染失败 #${first.order}：${first.error ?? "未知错误"}${suffix}`, true);
        }
        return;
      }
      const pending = entries.find((entry) => entry.status === "pending");
      if (pending) {
        setStatus(`正在渲染 #${pending.order}…`);
        return;
      }
      if (!entries.length) {
        setStatus("");
        return;
      }
      setStatus(`已渲染 ${entries.length} 条，可预览或导出`);
    };
    store = new SelectionStore(
      adapter,
      () => settings,
      () => {
        toolbar.setCount(store.getCount());
        controller.refresh();
        updateSelectionStatus();
      }
    );
    controller = new SelectionController(adapter, overlay, ui.host, {
      getIndex: (root) => store.getIndex(root),
      getSelectedRoots: () => store.getSelectedRoots(),
      onToggle: (root) => {
        store.toggle(root);
      }
    });
    function buildPreviewItems() {
      return store.getSelected().map((entry) => {
        const title = entry.meta.authorName || entry.meta.authorHandle || "帖子";
        const subtitleParts = [
          entry.meta.authorHandle,
          entry.meta.id ? `#${entry.meta.id}` : ""
        ].filter(Boolean);
        return {
          key: entry.key,
          order: entry.order,
          title,
          subtitle: subtitleParts.join(" · ") || `帖子 ${entry.order}`,
          status: entry.status,
          error: entry.error,
          media: entry.media.map((media) => ({
            index: media.index,
            type: media.type,
            thumbnail: media.thumbnail ?? media.url,
            alt: media.alt
          })),
          mediaSelection: entry.mediaSelection
        };
      });
    }
    async function prepareComposition() {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const entries = [...store.getSelected()];
        if (!entries.length) return { error: "请先选择帖子" };
        const results = await Promise.all(entries.map((entry) => store.waitForEntry(entry)));
        const current = new Set(store.getSelected());
        const ready = [];
        const failed = [];
        results.forEach((canvas, index) => {
          const entry = entries[index];
          if (!entry || !current.has(entry)) return;
          if (canvas) ready.push({ entry, canvas });
          else failed.push({ entry, error: entry.error ?? "渲染失败" });
        });
        if (!ready.length) {
          return { error: failed[0]?.error ?? "渲染失败" };
        }
        const width = settings.width;
        const scale = settings.scale;
        const theme = resolveOutputTheme(settings.theme);
        const considered = [
          ...ready.map((item) => item.entry),
          ...failed.map((item) => item.entry)
        ];
        if (considered.every(
          (entry) => entry.width === width && entry.scale === scale && entry.theme === theme
        )) {
          return {
            canvases: ready.map((item) => item.canvas),
            entries: ready.map((item) => item.entry),
            failed,
            width,
            scale,
            theme
          };
        }
      }
      return { error: "渲染结果与当前设置不一致，请重试" };
    }
    async function refreshPreview() {
      const token = ++previewRenderToken;
      const items = buildPreviewItems();
      if (!items.length) {
        releasePreviewCanvas();
        previewModal.update({
          canvas: null,
          items,
          width: settings.width,
          gap: settings.gap,
          scale: settings.scale,
          theme: settings.theme,
          loading: false,
          message: "暂无已选帖子"
        });
        return;
      }
      previewModal.update({
        canvas: previewCanvas,
        items,
        width: settings.width,
        gap: settings.gap,
        scale: settings.scale,
        theme: settings.theme,
        loading: true,
        message: `正在按 ${settings.width}px · ${settings.scale}× · ${THEME_LABELS[settings.theme]}渲染 ${items.length} 条帖子…`
      });
      const prepared = await prepareComposition();
      if (token !== previewRenderToken || !previewModal.isOpen()) return;
      if ("error" in prepared) {
        releasePreviewCanvas();
        previewModal.update({
          canvas: null,
          items: buildPreviewItems(),
          width: settings.width,
          gap: settings.gap,
          scale: settings.scale,
          theme: settings.theme,
          loading: false,
          message: `渲染失败：${prepared.error}`,
          isError: true
        });
        return;
      }
      try {
        const composed = composePosts(prepared.canvases, {
          width: prepared.width,
          scale: prepared.scale,
          gap: settings.gap,
          theme: prepared.theme
        });
        const previous = previewCanvas;
        previewCanvas = composed;
        const failedMessage = prepared.failed.length ? `${prepared.failed.length} 条渲染失败已跳过：${prepared.failed[0]?.error ?? "未知错误"}` : null;
        previewModal.update({
          canvas: composed,
          items: buildPreviewItems(),
          width: prepared.width,
          gap: settings.gap,
          scale: prepared.scale,
          theme: settings.theme,
          loading: false,
          message: failedMessage,
          isError: Boolean(failedMessage)
        });
        if (previous && previous !== composed) {
          previous.width = 0;
          previous.height = 0;
        }
      } catch (error) {
        releasePreviewCanvas();
        previewModal.update({
          canvas: null,
          items: buildPreviewItems(),
          width: settings.width,
          gap: settings.gap,
          scale: settings.scale,
          theme: settings.theme,
          loading: false,
          message: `拼接失败：${error instanceof Error ? error.message : String(error)}`,
          isError: true
        });
      }
    }
    function handlePreview() {
      if (!store.getCount()) {
        setStatus("请先选择帖子", true);
        return;
      }
      releaseFallbackDownloadUrl();
      releasePreviewCanvas();
      previewModal.open();
      setStatus("");
      void refreshPreview();
    }
    async function handleExport() {
      if (!store.getCount()) {
        setStatus("请先选择帖子", true);
        previewModal.setNotice("请先选择帖子", true);
        return;
      }
      toolbar.setBusy(true);
      previewModal.setBusy(true);
      previewModal.setNotice("正在导出…");
      releaseFallbackDownloadUrl();
      let composed = null;
      try {
        const prepared = await prepareComposition();
        if ("error" in prepared) {
          const message = `渲染失败：${prepared.error}`;
          setStatus(message, true);
          previewModal.setNotice(message, true);
          return;
        }
        composed = composePosts(prepared.canvases, {
          width: prepared.width,
          scale: prepared.scale,
          gap: settings.gap,
          theme: prepared.theme
        });
        const count = prepared.entries.length;
        const filename = buildExportFilename(settings.format);
        const result = await exportCanvas(composed, filename, settings.format);
        if (result.downloadInitiated) {
          const failedNote = prepared.failed.length ? `，${prepared.failed.length} 条失败已跳过` : "";
          const message = `已导出 ${count} 条（${prepared.width}px${settings.scale !== 1 ? ` @${settings.scale}x` : ""}）${failedNote}`;
          setStatus(message, prepared.failed.length > 0);
          previewModal.setNotice(message, prepared.failed.length > 0);
        } else {
          const url = URL.createObjectURL(result.blob);
          fallbackDownloadUrl = url;
          if (!previewModal.isOpen()) {
            releasePreviewCanvas();
            previewModal.open();
            await refreshPreview();
          }
          const notice = "当前浏览器不支持直接下载，请点击“在新标签页打开图片”";
          setStatus(notice, true);
          previewModal.setNotice(notice, true, {
            label: "在新标签页打开图片",
            onClick: () => {
              if (!fallbackDownloadUrl || fallbackDownloadUrl !== url) return;
              if (!openUrlInNewTab(url)) {
                previewModal.setNotice("浏览器拦截了新标签页，请允许弹窗后重试", true);
              }
            }
          });
        }
      } catch (error) {
        const message = `导出失败：${error instanceof Error ? error.message : String(error)}`;
        setStatus(message, true);
        previewModal.setNotice(message, true);
      } finally {
        if (composed) {
          composed.width = 0;
          composed.height = 0;
          composed = null;
        }
        toolbar.setBusy(false);
        previewModal.setBusy(false);
      }
    }
    function handleKeydown(event) {
      if (event.key !== "Escape") return;
      if (settingsPanel.isOpen()) {
        event.preventDefault();
        event.stopPropagation();
        settingsPanel.close();
        return;
      }
      if (previewModal.isOpen()) {
        event.preventDefault();
        event.stopPropagation();
        previewModal.close();
        return;
      }
      if (controller.isActive()) {
        event.preventDefault();
        event.stopPropagation();
        controller.setActive(false);
        toolbar.setSelecting(false);
        ui.setHint(false);
      }
    }
    function handleClose() {
      closed = true;
      stopEnvironmentWatch?.();
      stopEnvironmentWatch = null;
      themeObserver?.disconnect();
      themeObserver = null;
      systemThemeMedia?.removeEventListener?.("change", syncThemeFromEnvironment);
      systemThemeMedia = null;
      controller.setActive(false);
      releasePreviewCanvas();
      releaseFallbackDownloadUrl();
      store.clear();
      previewModal.close();
      settingsPanel.close();
      ui.setHint(false);
      ui.destroy();
      if (urlTimer !== null) {
        window.clearInterval(urlTimer);
        urlTimer = null;
      }
      if (statusTimer !== null) {
        window.clearTimeout(statusTimer);
        statusTimer = null;
      }
      document.removeEventListener("keydown", handleKeydown, true);
    }
    toolbar = createToolbar(ui.toolbarContainer, ui.statusContainer, {
      onToggleSelect: () => {
        const next = !controller.isActive();
        controller.setActive(next);
        toolbar.setSelecting(next);
        ui.setHint(
          next,
          isMobileRuntime() ? "选择模式：点击帖子选中，再次点击取消" : "选择模式：点击帖子选中，再次点击取消；按 Esc 退出"
        );
        if (next) setStatus("");
      },
      onPreview: () => {
        void handlePreview();
      },
      onExport: () => {
        void handleExport();
      },
      onClear: () => {
        if (!store.getCount()) {
          setStatus("暂无已选帖子");
          return;
        }
        store.clear();
        releaseFallbackDownloadUrl();
        releasePreviewCanvas();
        if (previewModal.isOpen()) void refreshPreview();
        setStatus("已清空选中条目");
      },
      onSettings: () => {
        settingsPanel.open(settings);
      },
      onClose: handleClose
    });
    settingsPanel = createSettingsPanel(ui.panelContainer, adapter, (next) => {
      const previous = settings;
      settings = next;
      saveSettings(adapter, settings);
      const nextOutputTheme = resolveOutputTheme(settings.theme);
      const outputThemeChanged = nextOutputTheme !== lastOutputTheme;
      const needsRecapture = previous.width !== settings.width || previous.scale !== settings.scale || previous.fallbackEnabled !== settings.fallbackEnabled || previous.theme !== settings.theme || outputThemeChanged;
      lastOutputTheme = nextOutputTheme;
      if (needsRecapture) store.recaptureAll();
      setStatus(
        `设置已更新：${settings.width}px · 间距 ${settings.gap}px · ${settings.scale}× · ${settings.format.toUpperCase()} · ${THEME_LABELS[settings.theme]}`
      );
      if (previewModal.isOpen()) void refreshPreview();
    });
    function syncThemeFromEnvironment() {
      if (closed) return;
      const next = resolveOutputTheme(settings.theme);
      if (next === lastOutputTheme) return;
      lastOutputTheme = next;
      if (!store.getCount()) return;
      store.recaptureAll();
      setStatus(
        `主题已切换为「${next === "dark" ? "深色" : "浅色"}」，正在重新渲染…`
      );
      if (previewModal.isOpen()) void refreshPreview();
    }
    previewModal = createPreviewModal(ui.panelContainer, {
      onDelete: (key) => {
        store.removeByKey(key);
        if (previewModal.isOpen()) void refreshPreview();
      },
      onReorder: (keys) => {
        store.reorder(keys);
        if (previewModal.isOpen()) void refreshPreview();
      },
      onMediaSelectionChange: (key, indices) => {
        store.setMediaSelection(key, indices);
        if (previewModal.isOpen()) void refreshPreview();
      },
      onThemeChange: (theme) => {
        if (settings.theme === theme) return;
        settings = { ...settings, theme };
        saveSettings(adapter, settings);
        lastOutputTheme = resolveOutputTheme(settings.theme);
        store.recaptureAll();
        setStatus(`主题已切换为「${THEME_LABELS[theme]}」，正在重新渲染…`);
        if (previewModal.isOpen()) void refreshPreview();
      },
      onSettings: () => {
        settingsPanel.open(settings);
      },
      onExport: () => {
        void handleExport();
      },
      onClose: () => {
        previewRenderToken += 1;
        releaseFallbackDownloadUrl();
        releasePreviewCanvas();
        settingsPanel.close();
      }
    });
    document.addEventListener("keydown", handleKeydown, true);
    stopEnvironmentWatch = watchRuntimeEnvironment((environment) => {
      ui.setMobile(environment.mobile);
      controller.refresh();
    });
    if (typeof window.matchMedia === "function") {
      systemThemeMedia = window.matchMedia("(prefers-color-scheme: dark)");
      systemThemeMedia.addEventListener?.("change", syncThemeFromEnvironment);
    }
    if (typeof MutationObserver === "function") {
      themeObserver = new MutationObserver(syncThemeFromEnvironment);
      const options = {
        attributes: true,
        attributeFilter: ["class", "data-theme", "data-color-scheme", "data-mode", "style"]
      };
      themeObserver.observe(document.documentElement, options);
      if (document.body) themeObserver.observe(document.body, options);
    }
    let lastHref = location.href;
    urlTimer = window.setInterval(() => {
      if (closed) return;
      if (location.href === lastHref) return;
      lastHref = location.href;
      controller.setActive(false);
      toolbar.setSelecting(false);
      ui.setHint(false);
      settingsPanel.close();
      releaseFallbackDownloadUrl();
      const removed = store.pruneDisconnected();
      if (previewModal.isOpen()) void refreshPreview();
      if (removed > 0) {
        const remaining = store.getCount();
        setStatus(
          `路由已切换，已清理 ${removed} 条失效条目${remaining ? `，保留 ${remaining} 条` : ""}`
        );
      } else {
        setStatus("路由已切换");
      }
    }, 1e3);
    toolbar.setCount(0);
    toolbar.setSelecting(false);
    ui.setHint(false);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap, { once: true });
  } else {
    bootstrap();
  }
})();
