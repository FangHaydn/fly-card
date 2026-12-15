export const HTML_NS = 'http://www.w3.org/1999/xhtml';
export const SVG_NS = 'http://www.w3.org/2000/svg';
export const XLINK_NS = 'http://www.w3.org/1999/xlink';

export function isElement(node: Node | null): node is Element {
  return node !== null && node.nodeType === Node.ELEMENT_NODE;
}

export function isHtmlElement(el: Element): el is HTMLElement {
  return el.namespaceURI === HTML_NS;
}

export function queryFirst<T extends Element = Element>(
  root: ParentNode,
  selectors: readonly string[],
): T | null {
  for (const selector of selectors) {
    const found = root.querySelector<T>(selector);
    if (found) return found;
  }
  return null;
}

export function queryAll<T extends Element = Element>(
  root: ParentNode,
  selectors: readonly string[],
): T[] {
  const seen = new Set<Element>();
  const found: T[] = [];
  for (const selector of selectors) {
    for (const el of root.querySelectorAll<T>(selector)) {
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

export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function parsePx(value: string): number | null {
  const match = /^(-?\d+(?:\.\d+)?)px$/i.exec(value.trim());
  return match ? Number.parseFloat(match[1] ?? '') : null;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function nextFrame(): Promise<void> {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

export function safeDecodeUriComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function walkElements(root: Element): Element[] {
  const elements: Element[] = [root];
  for (const el of root.querySelectorAll('*')) {
    elements.push(el);
  }
  return elements;
}

export function walkTextNodes(root: Node): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    nodes.push(current as Text);
    current = walker.nextNode();
  }
  return nodes;
}
