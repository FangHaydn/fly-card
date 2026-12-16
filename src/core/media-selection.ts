import type { MediaItem, SiteAdapter } from '../shared/types';

export const HIDDEN_MEDIA_ATTR = 'data-fly-card-media-hidden';
export const SINGLE_MEDIA_ATTR = 'data-fly-card-single-media';

const SINGLE_IMAGE_MAX_HEIGHT = 510;

interface AspectRatio {
  width: number;
  height: number;
}

export function isMediaHidden(el: Element): boolean {
  return el.closest(`[${HIDDEN_MEDIA_ATTR}]`) !== null;
}

function lowestCommonAncestor(elements: readonly Element[]): Element | null {
  let ancestor: Element | null = elements[0] ?? null;
  for (let i = 1; i < elements.length && ancestor; i += 1) {
    const el = elements[i];
    if (!el) continue;
    while (ancestor && !ancestor.contains(el)) {
      ancestor = ancestor.parentElement;
    }
  }
  return ancestor;
}

function hasContentOutside(parent: Element, child: Element): boolean {
  for (const node of Array.from(parent.childNodes)) {
    if (node === child) continue;
    if (node.nodeType === Node.TEXT_NODE) {
      if ((node.nodeValue ?? '').trim()) return true;
      continue;
    }
    if (!(node instanceof Element)) continue;
    if (
      node.matches('button, svg, script, style, [hidden], [aria-hidden="true"], .sr-only')
    ) {
      continue;
    }
    if ((node.textContent ?? '').trim()) return true;
    if (node.querySelector('img, video, picture, canvas, iframe')) return true;
  }
  return false;
}

function findMediaGroupRoot(lca: Element, clone: Element): Element {
  let root = lca;
  while (root.parentElement && root.parentElement !== clone) {
    const parent = root.parentElement;
    if (hasContentOutside(parent, root)) break;
    root = parent;
  }
  return root;
}

function findMediaCell(mediaEl: Element, lca: Element): Element | null {
  let node: Element | null = mediaEl;
  while (node && node.parentElement && node.parentElement !== lca) {
    node = node.parentElement;
  }
  return node && node.parentElement === lca ? node : null;
}

function parseDimension(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function parseInlineAspectRatio(style: string | null): AspectRatio | null {
  if (!style) return null;
  const match = /aspect-ratio\s*:\s*([\d.]+)(?:\s*\/\s*([\d.]+))?/i.exec(style);
  if (!match) return null;
  const width = Number.parseFloat(match[1] ?? '');
  const height = match[2] ? Number.parseFloat(match[2]) : 1;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  return { width, height };
}

function resolveAspectRatio(
  mediaEl: Element,
  cell: Element | null,
  mediaItem: MediaItem | undefined,
): AspectRatio | null {
  if (mediaEl instanceof HTMLImageElement) {
    if (mediaEl.naturalWidth > 0 && mediaEl.naturalHeight > 0) {
      return { width: mediaEl.naturalWidth, height: mediaEl.naturalHeight };
    }
    const width = parseDimension(mediaEl.getAttribute('width'));
    const height = parseDimension(mediaEl.getAttribute('height'));
    if (width && height) return { width, height };
  }

  if (mediaEl instanceof HTMLVideoElement) {
    if (mediaEl.videoWidth > 0 && mediaEl.videoHeight > 0) {
      return { width: mediaEl.videoWidth, height: mediaEl.videoHeight };
    }
    const posterImg = cell?.querySelector<HTMLImageElement>('img');
    if (posterImg) {
      const width = posterImg.naturalWidth || parseDimension(posterImg.getAttribute('width'));
      const height = posterImg.naturalHeight || parseDimension(posterImg.getAttribute('height'));
      if (width && height) return { width, height };
    }
  }

  if (mediaItem?.width && mediaItem.height) {
    return { width: mediaItem.width, height: mediaItem.height };
  }

  if (cell) {
    const candidates = [cell, ...Array.from(cell.querySelectorAll('[style*="aspect-ratio"]'))];
    for (const candidate of candidates) {
      const ratio = parseInlineAspectRatio(candidate.getAttribute('style'));
      if (ratio) return ratio;
    }
  }
  return null;
}

function hideElement(el: Element): void {
  el.setAttribute(HIDDEN_MEDIA_ATTR, '');
  if (el instanceof HTMLElement) {
    el.style.setProperty('display', 'none', 'important');
  }
}

function applySingleMediaLayout(
  clone: Element,
  allCloneMedia: readonly Element[],
  selectedMedia: Element,
  mediaItem: MediaItem | undefined,
): boolean {
  const lca = lowestCommonAncestor(allCloneMedia);
  if (!lca || lca === clone) return false;
  const groupRoot = findMediaGroupRoot(lca, clone);
  const parent = groupRoot.parentElement;
  if (!parent) return false;
  if (!(selectedMedia instanceof HTMLElement)) return false;

  const cell = findMediaCell(selectedMedia, lca);
  const ratio = resolveAspectRatio(selectedMedia, cell, mediaItem);

  const wrapper = clone.ownerDocument.createElement('div');
  wrapper.setAttribute(SINGLE_MEDIA_ATTR, '');
  wrapper.style.setProperty('display', 'block');
  wrapper.style.setProperty('width', '100%');
  wrapper.style.setProperty('max-width', '100%');
  wrapper.style.setProperty('margin', '0');
  wrapper.style.setProperty('padding', '0');
  wrapper.style.setProperty('border', '0');
  wrapper.style.setProperty('border-radius', '0');
  wrapper.style.setProperty('background-color', 'transparent');
  wrapper.style.setProperty('overflow', 'hidden');
  if (ratio) {
    wrapper.style.setProperty('aspect-ratio', `${ratio.width} / ${ratio.height}`);
    const numeric = ratio.width / ratio.height;
    if (numeric < 1) {
      wrapper.style.setProperty(
        'max-width',
        `${Math.round(SINGLE_IMAGE_MAX_HEIGHT * numeric)}px`,
      );
    }
  }

  selectedMedia.style.setProperty('width', '100%');
  selectedMedia.style.setProperty('height', '100%');
  selectedMedia.style.setProperty('max-width', '100%');
  selectedMedia.style.setProperty('max-height', 'none');
  selectedMedia.style.setProperty('display', 'block');
  selectedMedia.style.setProperty('position', 'static');
  selectedMedia.style.setProperty('object-fit', 'cover');
  selectedMedia.style.setProperty('transform', 'none');
  wrapper.appendChild(selectedMedia);

  hideElement(groupRoot);
  parent.insertBefore(wrapper, groupRoot.nextSibling);
  return true;
}

function hideUnselectedMediaCells(
  clone: Element,
  allCloneMedia: readonly Element[],
  selectedCloneMedia: readonly Element[],
): boolean {
  const lca = lowestCommonAncestor(allCloneMedia);
  if (!lca || lca === clone) return false;
  const selected = new Set(selectedCloneMedia);
  const cells = new Map<Element, Element[]>();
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

export function applyMediaSelection(
  clone: Element,
  adapter: SiteAdapter,
  originalRoot: Element,
  originalByClone: Map<Element, Element>,
  mediaSelection: readonly number[] | null | undefined,
): boolean {
  if (!mediaSelection || !mediaSelection.length) return false;
  if (!adapter.getMediaElements) return false;

  const mediaElements = adapter.getMediaElements(originalRoot);
  const mediaItems = adapter.getMedia(originalRoot);
  if (mediaElements.length < 2) return false;
  if (mediaSelection.length >= mediaElements.length) return false;

  const selectedIndices = new Set(mediaSelection);
  const selectedOriginal = new Set<Element>();
  mediaElements.forEach((el, index) => {
    if (selectedIndices.has(index)) selectedOriginal.add(el);
  });
  if (!selectedOriginal.size || selectedOriginal.size >= mediaElements.length) return false;

  const allOriginal = new Set(mediaElements);
  const allCloneMedia: Element[] = [];
  const selectedCloneMedia: Element[] = [];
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
      index >= 0 ? mediaItems[index] : undefined,
    );
  }
  return hideUnselectedMediaCells(clone, allCloneMedia, selectedCloneMedia);
}

export function stripHiddenMedia(clone: Element): void {
  const hiddenRoots = Array.from(clone.querySelectorAll(`[${HIDDEN_MEDIA_ATTR}]`));
  for (const root of hiddenRoots) {
    for (const el of [root, ...Array.from(root.querySelectorAll('img, video, source, iframe, object'))]) {
      if (el instanceof HTMLImageElement || el instanceof HTMLVideoElement) {
        el.removeAttribute('src');
        el.removeAttribute('srcset');
        el.removeAttribute('poster');
        el.removeAttribute('sizes');
      } else if (el instanceof HTMLSourceElement) {
        el.removeAttribute('src');
        el.removeAttribute('srcset');
      } else if (el instanceof HTMLIFrameElement) {
        el.removeAttribute('src');
      } else if (el instanceof HTMLObjectElement) {
        el.removeAttribute('data');
      }
    }
  }
}
