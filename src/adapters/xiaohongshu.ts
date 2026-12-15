import type { MediaItem, PostMeta, SiteAdapter } from '../shared/types';
import { isElement, normalizeWhitespace, queryAll } from '../shared/dom';
import { resolveAdapterDefaultWidth } from '../shared/environment';
import { toAbsoluteUrl } from '../shared/url';
import {
  closestAny,
  getText,
  normalizeImageUrl,
  parseDimension,
  queryAllOwn,
  queryOwn,
  readImageUrl,
  readVideoUrl,
  sanitizeCommon,
} from './adapter-utils';

const HOST_ID = 'fly-card-host';
const STAGING_SELECTOR = '[data-fly-card-staging]';

const EXACT_ROOT_SELECTORS = [
  '#noteContainer',
  '.note-container',
  '.note-card',
  '.note-card-container',
  'section.note-item',
  '.note-item',
] as const;

const EXACT_ROOT_SELECTOR = EXACT_ROOT_SELECTORS.join(',');

const AUTHOR_NAME_SELECTORS = [
  '.note-card-name',
  '.author-name',
  '.author-container .name',
  '.note-card-user .name',
  '.author-wrapper .name',
  '.author-wrapper .username',
  '.note-content .username',
  '.note-content .author .name',
  '.user-info .name',
  '.username',
  'a[href*="/user/profile/"] .name',
  'a[href*="/user/profile/"]',
  '.name',
] as const;

const AVATAR_SELECTORS = [
  '.note-card-avatar img',
  '.author-avatar img',
  '.author-avatar-wrap img',
  '.author-wrapper img',
  '.avatar img',
  '.user-info img',
  '[class*="avatar"] img',
  'a[href*="/user/profile/"] img',
] as const;

const TITLE_SELECTORS = [
  '#detail-title',
  '.note-card-title',
  '.note-card-body .title',
  '.note-info-container .title',
  '.note-content .title',
  '.note-scroller .title',
  '.note-item .title',
  '.title',
] as const;

const DESC_SELECTORS = [
  '#detail-desc .note-text',
  '#detail-desc',
  '.note-card-body .desc',
  '.note-card-body',
  '.note-desc-text-opt',
  '.note-info-container .desc',
  '.note-content .desc',
  '.note-content .note-text',
  '.note-scroller .note-text',
  '.note-text',
  '.desc',
] as const;

const TIME_SELECTORS = [
  'time[datetime]',
  '.note-card-publish-time',
  '.note-card-time',
  '.note-card-user-meta .time',
  '.note-info-container .date',
  '.bottom-container .date',
  '.note-content .date',
  '.note-scroller .date',
  '.date',
  '[class*="publish-time"]',
] as const;

const COMMENT_EXCLUDE_SELECTORS = [
  '[class*="comment" i]',
  '[class*="Comment"]',
  '.comments-container',
] as const;

const AVATAR_OR_UI_SELECTORS = [
  '.note-card-avatar',
  '.author-avatar',
  '.author-avatar-wrap',
  '.note-card-user',
  '[class*="avatar" i]',
  '[class*="Avatar"]',
  '[class*="author" i]',
  '[class*="emoji" i]',
  '[class*="icon" i]',
  'header',
  ...COMMENT_EXCLUDE_SELECTORS,
] as const;

const MEDIA_IMAGE_SELECTORS = [
  '.media-container img',
  '.note-image-container img',
  '.note-image-box img',
  '.note-card-img img',
  'img.note-card-img',
  '.slide-item img',
  '.image-item img',
  '.swiper-slide img',
  '.swiper-container img',
  '[class*="swiper"] img',
  '.carousel-image img',
  '.note-slider img',
  '.note-item .cover img',
  '.cover img',
  'img[data-xhs-img]',
  'img[src*="xhscdn.com"]',
  'img[data-src*="xhscdn.com"]',
] as const;

const MEDIA_EXCLUDE_HOST_RE = /\/\/(?:sns-avatar|sns-emoji|fe-static|ci-avatar)[^/]*\./i;
const MEDIA_HOST_RE = /(?:xhscdn\.com|xiaohongshu\.com)/i;

function isXhsPostRoot(el: Element): boolean {
  if (el.id === HOST_ID || el.closest(STAGING_SELECTOR)) return false;
  if (el.matches('.note-detail')) {
    return el.querySelector('#noteContainer, .note-container') === null;
  }
  if (el.matches(EXACT_ROOT_SELECTOR)) {
    return true;
  }
  if (el.matches('div[class*="note-item"], [data-note-id][class*="note"]')) {
    const className = Array.from(el.classList).find((name) => /note-item/i.test(name)) ?? '';
    if (/list|container|wrapper|grid|feed/i.test(className)) return false;
    if (el.querySelectorAll('section.note-item, .note-item').length > 0) return false;
    return Boolean(el.querySelector('img, video, .cover, a[href*="/explore/"]'));
  }
  return false;
}

function normalizePostRoot(root: Element): Element {
  let node: Element | null = root;
  let found: Element = root;
  while (node) {
    if (isXhsPostRoot(node)) found = node;
    node = node.parentElement;
  }
  return found;
}

function isInComments(el: Element): boolean {
  return closestAny(el, COMMENT_EXCLUDE_SELECTORS) !== null;
}

function findOwn<T extends Element = Element>(
  root: Element,
  selectors: readonly string[],
  predicate?: (el: T) => boolean,
): T | null {
  return queryOwn<T>(root, selectors, () => false, predicate);
}

function findOwnAll<T extends Element = Element>(
  root: Element,
  selectors: readonly string[],
  predicate?: (el: T) => boolean,
): T[] {
  return queryAllOwn<T>(root, selectors, () => false, predicate);
}

function extractNoteIdFromHref(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, location.href);
    const match =
      /\/(?:explore|discovery\/item|search_result)\/([A-Za-z0-9_-]{12,})/i.exec(url.pathname);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

function extractXhsIdFromRoot(root: Element): string | null {
  const attributes = ['data-note-id', 'data-id', 'note-id'];
  for (const attr of attributes) {
    const value = root.getAttribute(attr);
    if (value && /^[A-Za-z0-9_-]{12,}$/.test(value)) return value;
  }
  for (const el of queryAll(root, ['[data-note-id]', '[note-id]', '[data-id]'])) {
    for (const attr of attributes) {
      const value = el.getAttribute(attr);
      if (value && /^[A-Za-z0-9_-]{12,}$/.test(value)) return value;
    }
  }
  return null;
}

function extractAuthor(root: Element): {
  name: string;
  handle: string;
  avatar: string | null;
} {
  const nameEl = findOwn(root, AUTHOR_NAME_SELECTORS, (el) => {
    if (isInComments(el)) return false;
    const text = getText(el);
    return text.length > 0 && !/^小红书号/.test(text);
  });
  let name = getText(nameEl);

  let handle = '';
  const idCandidates = findOwnAll(root, [
    '.author-username',
    '.note-card-user-meta',
    '.note-card-user-info',
    '.user-info .user-id',
    '.user-id',
    '.author-wrapper .user-id',
    '.xhs-id',
    '.red-id',
    '[class*="user-id" i]',
    '[class*="xhs-id" i]',
    '.user-info',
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
      const direct = text.replace(/^小红书号[：:\s]*/, '').trim();
      if (direct) {
        handle = direct;
        break;
      }
    }
  }
  if (!name && handle) name = handle;

  const avatarEl = findOwn<HTMLImageElement>(root, AVATAR_SELECTORS, (el) => !isInComments(el));
  const avatar = avatarEl ? readImageUrl(avatarEl) || null : null;
  return { name, handle, avatar };
}

function extractText(root: Element): string {
  const titleEl = findOwn(root, TITLE_SELECTORS, (el) => !isInComments(el) && getText(el).length > 0);
  const descEl = findOwn(root, DESC_SELECTORS, (el) => !isInComments(el) && getText(el).length > 0);
  const title = titleEl?.textContent?.trim() ?? '';
  const desc = descEl?.textContent?.trim() ?? '';
  if (title && desc && desc !== title && !desc.includes(title)) return `${title}\n${desc}`;
  return desc || title;
}

function extractTimestamp(root: Element): string | null {
  const timeEl = findOwn(root, TIME_SELECTORS, (el) => !isInComments(el));
  if (!timeEl) return null;
  if (timeEl.tagName.toLowerCase() === 'time') {
    const datetime = timeEl.getAttribute('datetime');
    if (datetime) return datetime;
  }
  const text = getText(timeEl);
  return text || null;
}

function extractPostUrl(root: Element, id: string | null): string | null {
  const anchor = findOwn<HTMLAnchorElement>(root, [
    'a[href*="/explore/"]',
    'a[href*="/discovery/item/"]',
    'a[href*="/search_result/"]',
  ]);
  const href = anchor?.getAttribute('href');
  if (href) return toAbsoluteUrl(href);
  if (id) return `https://www.xiaohongshu.com/explore/${id}`;
  return null;
}

function isXhsMediaImage(el: Element): boolean {
  if (closestAny(el, AVATAR_OR_UI_SELECTORS)) return false;
  const url = el instanceof HTMLImageElement ? readImageUrl(el) : '';
  if (!url || !MEDIA_HOST_RE.test(url) || MEDIA_EXCLUDE_HOST_RE.test(url)) return false;
  return true;
}

function hasPlayIndicator(el: Element): boolean {
  const card = closestAny(el, ['.note-card', '.note-item']);
  if (card?.querySelector('.note-card-video') && el.closest('.note-card-img')) return true;
  const container = closestAny(el, [
    '.media-container',
    '.note-image-container',
    '.note-image-box',
    '[class*="video" i]',
    '[class*="media" i]',
  ]);
  if (!container) return false;
  if (container.matches('[class*="video" i]')) return true;
  return Boolean(
    container.querySelector(
      '[class*="play" i], [class*="Play"], svg[class*="play" i], [class*="video" i]',
    ),
  );
}

interface CollectedMedia {
  el: Element;
  item: MediaItem;
}

function collectMediaEntries(root: Element): CollectedMedia[] {
  const postRoot = normalizePostRoot(root);
  const entries: CollectedMedia[] = [];
  const seenUrls = new Set<string>();
  const usedElements = new Set<Element>();
  const handledVideoContainers = new Set<Element>();
  const videoPosterUrls = new Set<string>();

  const addEntry = (el: Element, item: Omit<MediaItem, 'index'>): void => {
    if (!item.url || seenUrls.has(item.url) || usedElements.has(el)) return;
    seenUrls.add(item.url);
    usedElements.add(el);
    entries.push({ el, item: { ...item, index: entries.length } });
  };

  for (const video of findOwnAll<HTMLVideoElement>(postRoot, ['video'])) {
    if (closestAny(video, AVATAR_OR_UI_SELECTORS)) continue;
    const poster = normalizeImageUrl(video.getAttribute('poster'));
    const url = readVideoUrl(video);
    if (!url) continue;
    if (poster) videoPosterUrls.add(poster);
    const container = closestAny(video, ['.media-container', '[class*="video" i]']);
    if (container) handledVideoContainers.add(container);
    addEntry(video, {
      type: 'video',
      url,
      thumbnail: poster || null,
      alt: video.getAttribute('aria-label') ?? '',
      width: parseDimension(video.getAttribute('width')) ?? (video.videoWidth || null),
      height: parseDimension(video.getAttribute('height')) ?? (video.videoHeight || null),
    });
  }

  for (const img of findOwnAll<HTMLImageElement>(postRoot, MEDIA_IMAGE_SELECTORS)) {
    if (!isXhsMediaImage(img) || usedElements.has(img)) continue;
    const container = closestAny(img, [
      '.media-container',
      '.note-image-container',
      '.note-image-box',
      '[class*="video" i]',
      '[class*="media" i]',
    ]);
    if (container && handledVideoContainers.has(container)) continue;
    const url = readImageUrl(img);
    if (!url) continue;
    if (videoPosterUrls.has(url)) continue;
    const isVideoCover = !container?.querySelector('video') && hasPlayIndicator(img);
    addEntry(img, {
      type: isVideoCover ? 'video' : 'image',
      url,
      thumbnail: isVideoCover ? url : null,
      alt: img.getAttribute('alt') ?? '',
      width: img.naturalWidth || parseDimension(img.getAttribute('width')) || null,
      height: img.naturalHeight || parseDimension(img.getAttribute('height')) || null,
    });
  }

  return entries;
}

function removeHoverElements(root: Element): void {
  for (const el of Array.from(root.querySelectorAll('[class*="hover" i]'))) {
    if (el === root) continue;
    if (el.querySelector('img, video, picture') || el.matches('.media-container, .note-container')) {
      continue;
    }
    if (normalizeWhitespace(el.textContent ?? '').length <= 40) el.remove();
  }
}

export const xiaohongshuAdapter: SiteAdapter = {
  id: 'xiaohongshu',
  defaultWidth: 600,

  defaultWidthFor(environment) {
    // Mobile note cards are responsive and fill the viewport width; 待实测确认.
    return resolveAdapterDefaultWidth(environment, 600, 390);
  },

  match(url: URL): boolean {
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return (
      host === 'xiaohongshu.com' ||
      host === 'www.xiaohongshu.com' ||
      host === 'm.xiaohongshu.com'
    );
  },

  isPostRoot(el: Element): boolean {
    return isXhsPostRoot(el);
  },

  getPostId(root: Element): string | null {
    const postRoot = normalizePostRoot(root);
    const direct = extractXhsIdFromRoot(postRoot);
    if (direct) return direct;
    for (const anchor of findOwnAll<HTMLAnchorElement>(postRoot, [
      'a[href*="/explore/"]',
      'a[href*="/discovery/item/"]',
      'a[href*="/search_result/"]',
    ])) {
      const id = extractNoteIdFromHref(anchor.getAttribute('href'));
      if (id) return id;
    }
    return extractNoteIdFromHref(location.href);
  },

  collectMeta(root: Element): PostMeta {
    const postRoot = normalizePostRoot(root);
    const author = extractAuthor(postRoot);
    const id = this.getPostId(postRoot);
    return {
      id,
      site: 'xiaohongshu',
      url: extractPostUrl(postRoot, id),
      authorName: author.name,
      authorHandle: author.handle,
      authorAvatar: author.avatar,
      text: extractText(postRoot),
      timestamp: extractTimestamp(postRoot),
    };
  },

  getMedia(root: Element): MediaItem[] {
    return collectMediaEntries(root).map((entry) => entry.item);
  },

  getMediaElements(root: Element): Element[] {
    return collectMediaEntries(root).map((entry) => entry.el);
  },

  sanitizeClone(clone: Node): void {
    if (!isElement(clone)) return;
    sanitizeCommon(clone, [
      'textarea',
      'input',
      'select',
      '[contenteditable]',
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
      '.note-card-ads-label',
      '[class*="launch-app" i]',
      '.xhs-ai-note-select-layer__mask',
      '.xhs-ai-note-select-layer__view-detail',
    ]);
    removeHoverElements(clone);
  },
};
