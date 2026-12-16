import { SVG_NS, XLINK_NS, nextFrame, safeDecodeUriComponent } from '../shared/dom';
import { assertCanvasSizeSupported } from './canvas-limits';
import { bytesToBase64 } from './resources';

const URL_REF_RE = /url\(\s*(['"]?)#([^'")\s]+)\1\s*\)/gi;

function collectRefs(root: Element, refs: Set<string>): void {
  const elements: Element[] = [root, ...root.querySelectorAll('*')];
  for (const el of elements) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = attr.value;
      if ((name === 'href' || name === 'xlink:href') && value.startsWith('#')) {
        refs.add(safeDecodeUriComponent(value.slice(1)));
      }
      if (value.includes('url(')) {
        URL_REF_RE.lastIndex = 0;
        let match: RegExpExecArray | null = URL_REF_RE.exec(value);
        while (match) {
          const id = match[2];
          if (id) refs.add(safeDecodeUriComponent(id));
          match = URL_REF_RE.exec(value);
        }
      }
    }
  }
}

function rewriteIdReferences(root: Element, idMap: Map<string, string>): void {
  const elements: Element[] = [root, ...root.querySelectorAll('*')];
  for (const el of elements) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      let value = attr.value;
      if ((name === 'href' || name === 'xlink:href') && value.startsWith('#')) {
        const mapped = idMap.get(safeDecodeUriComponent(value.slice(1)));
        if (mapped) {
          el.setAttribute(attr.name, `#${mapped}`);
          continue;
        }
      }
      if (value.includes('url(')) {
        value = value.replace(URL_REF_RE, (full, quote: string, id: string) => {
          const mapped = idMap.get(safeDecodeUriComponent(id));
          return mapped ? `url(${quote}#${mapped}${quote})` : full;
        });
        if (value !== attr.value) el.setAttribute(attr.name, value);
      }
    }
  }
}

function cloneWithUniqueIds(source: Element, prefix: string): Element {
  const cloned = source.cloneNode(true) as Element;
  const idMap = new Map<string, string>();
  const elements: Element[] = [cloned, ...cloned.querySelectorAll('[id]')];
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

function getUseHref(use: Element): string | null {
  return (
    use.getAttribute('href') ??
    use.getAttribute('xlink:href') ??
    use.getAttributeNS(XLINK_NS, 'href') ??
    null
  );
}

function replaceUseElement(use: Element, doc: Document, prefix: string): boolean {
  const href = getUseHref(use);
  if (!href || !href.startsWith('#')) return false;
  const id = safeDecodeUriComponent(href.slice(1));
  const target = doc.getElementById(id);
  if (!target || target.namespaceURI !== SVG_NS) return false;
  if (target === use) return false;

  const tag = target.tagName.toLowerCase();
  if (tag === 'symbol') {
    const clonedSymbol = cloneWithUniqueIds(target, prefix);
    const nested = doc.createElementNS(SVG_NS, 'svg');
    for (const attr of Array.from(use.attributes)) {
      if (attr.name === 'href' || attr.name === 'xlink:href' || attr.name === 'id') continue;
      nested.setAttribute(attr.name, attr.value);
    }
    for (const attr of Array.from(clonedSymbol.attributes)) {
      if (attr.name === 'id') continue;
      if (!nested.hasAttribute(attr.name)) nested.setAttribute(attr.name, attr.value);
    }
    const viewBox = clonedSymbol.getAttribute('viewBox') ?? use.getAttribute('viewBox');
    if (viewBox) nested.setAttribute('viewBox', viewBox);
    if (!nested.hasAttribute('width')) nested.setAttribute('width', '100%');
    if (!nested.hasAttribute('height')) nested.setAttribute('height', '100%');
    for (const child of Array.from(clonedSymbol.childNodes)) {
      nested.appendChild(child);
    }
    use.replaceWith(nested);
    return true;
  }

  const group = doc.createElementNS(SVG_NS, 'g');
  for (const attr of Array.from(use.attributes)) {
    if (
      attr.name === 'href' ||
      attr.name === 'xlink:href' ||
      attr.name === 'id' ||
      attr.name === 'x' ||
      attr.name === 'y' ||
      attr.name === 'width' ||
      attr.name === 'height'
    ) {
      continue;
    }
    group.setAttribute(attr.name, attr.value);
  }
  const x = Number.parseFloat(use.getAttribute('x') ?? '0');
  const y = Number.parseFloat(use.getAttribute('y') ?? '0');
  const transforms: string[] = [];
  const existingTransform = use.getAttribute('transform');
  if (existingTransform) transforms.push(existingTransform);
  if (Number.isFinite(x) && x !== 0) transforms.push(`translate(${x} 0)`);
  if (Number.isFinite(y) && y !== 0) transforms.push(`translate(0 ${y})`);
  if (transforms.length) group.setAttribute('transform', transforms.join(' '));
  group.appendChild(cloneWithUniqueIds(target, prefix));
  use.replaceWith(group);
  return true;
}

export function resolveSvgUse(clone: Element, doc: Document): void {
  let counter = 0;
  let remaining = true;
  let guard = 0;
  while (remaining && guard < 50) {
    remaining = false;
    guard += 1;
    for (const use of Array.from(clone.querySelectorAll('use'))) {
      counter += 1;
      if (replaceUseElement(use, doc, `fc-s${counter}`)) {
        remaining = true;
      }
    }
  }
}

export function inlineReferencedDefs(
  clone: Element,
  doc: Document,
  existingContainer: SVGElement | null,
): SVGElement | null {
  const container = existingContainer ?? doc.createElementNS(SVG_NS, 'svg');
  let defs = container.querySelector(':scope > defs');
  if (!defs) {
    defs = doc.createElementNS(SVG_NS, 'defs');
    container.appendChild(defs);
  }

  const knownIds = new Set<string>();
  for (const el of [clone, ...clone.querySelectorAll('[id]'), ...container.querySelectorAll('[id]')]) {
    if (el.id) knownIds.add(el.id);
  }

  const pending = new Set<string>();
  collectRefs(clone, pending);
  const added: string[] = [];

  while (pending.size) {
    const id = pending.values().next().value;
    if (!id) break;
    pending.delete(id);
    if (knownIds.has(id)) continue;
    const target = doc.getElementById(id);
    if (!target || target.namespaceURI !== SVG_NS) continue;
    const clonedDef = target.cloneNode(true) as Element;
    for (const bad of Array.from(clonedDef.querySelectorAll('script, style'))) {
      bad.remove();
    }
    for (const inner of [clonedDef, ...clonedDef.querySelectorAll('[id]')]) {
      if (inner.id) knownIds.add(inner.id);
    }
    collectRefs(clonedDef, pending);
    defs.appendChild(clonedDef);
    added.push(id);
  }

  if (!existingContainer && !added.length) return null;
  if (!existingContainer) {
    container.setAttribute('aria-hidden', 'true');
    container.setAttribute('width', '0');
    container.setAttribute('height', '0');
    container.setAttribute('focusable', 'false');
    container.style.cssText =
      'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
  }
  return container;
}

export function resolveSvgReferences(clone: Element, doc: Document): SVGElement | null {
  resolveSvgUse(clone, doc);
  return inlineReferencedDefs(clone, doc, null);
}

export function stripInvalidXmlChars(root: Node): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    const text = current.nodeValue;
    if (text && /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) {
      current.nodeValue = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    }
    current = walker.nextNode();
  }
}

export function utf8ToBase64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  return bytesToBase64(bytes);
}

export function buildSvgDataUrl(svgMarkup: string): string {
  return `data:image/svg+xml;base64,${utf8ToBase64(svgMarkup)}`;
}

export async function rasterizeSvgToCanvas(
  svgMarkup: string,
  pixelWidth: number,
  pixelHeight: number,
  backgroundColor = '#000000',
): Promise<HTMLCanvasElement> {
  assertCanvasSizeSupported(pixelWidth, pixelHeight, '单帖图片');
  const dataUrl = buildSvgDataUrl(svgMarkup);
  const img = new Image();
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('SVG 渲染超时（资源加载超时）'));
    }, 15000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve();
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error('SVG 图像加载失败（foreignObject 渲染异常）'));
    };
    img.src = dataUrl;
  });
  if (typeof img.decode === 'function') {
    try {
      await img.decode();
    } catch {
      // onload already succeeded; decode can still reject for SVG images in some builds.
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法获取 2D 画布上下文');

  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  try {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.getImageData(0, 0, 1, 1);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'SecurityError') {
      throw new Error('画布被跨域资源污染（Canvas taint）');
    }
    throw error;
  }

  // Redraw after a frame so embedded fonts that finish on the first raster pass are not lost.
  await nextFrame();
  ctx.fillStyle = backgroundColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  return canvas;
}
