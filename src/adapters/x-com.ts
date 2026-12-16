import type { MediaItem, PostMeta, SiteAdapter } from '../shared/types';
import { isElement, normalizeWhitespace, queryAll } from '../shared/dom';
import { resolveAdapterDefaultWidth } from '../shared/environment';
import {
  chooseLargestImageUrl,
  extractStatusId,
  toAbsoluteUrl,
  upgradeXImageUrl,
} from '../shared/url';

const DESKTOP_POST_ROOT_SELECTORS = [
  'article[data-testid="tweet"]',
  'div[role="article"][data-href]',
  'div[role="article"]',
  'article[role="none"]',
  'article[role="article"]',
] as const;

const MOBILE_POST_ROOT_SELECTORS = [
  'div[data-testid="cellInnerDiv"] div[role="article"][data-href]',
  'div[data-testid="cellInnerDiv"] article[data-testid="tweet"]',
  'div[data-testid="tweet"][role="article"]',
  'div[data-testid="tweet"]',
  '[data-testid="primaryColumn"] div[role="article"]',
] as const;

// The focal post on an XDS detail page is a bare <article> with no role or
// data-href, unlike timeline posts and replies which have a role="article"
// wrapper. Its non-interactive [data-navigation-stop] parent distinguishes it
// from quote-tweet <article> elements nested under role="link" wrappers.
const DETAIL_POST_ROOT_SELECTORS = [
  'div[data-navigation-stop]:not([role]) > article:not([role]):not([data-testid])',
] as const;

const POST_ROOT_SELECTORS = [
  ...MOBILE_POST_ROOT_SELECTORS,
  ...DESKTOP_POST_ROOT_SELECTORS,
  ...DETAIL_POST_ROOT_SELECTORS,
] as const;

// Inner <article role="none"> in the new XDS DOM is part of the outer post, so it
// must not be treated as an independent nested post.
const NESTED_POST_SELECTORS = [
  'article[data-testid="tweet"]',
  'div[data-testid="tweet"][role="article"]',
  'div[data-testid="tweet"]',
  'div[data-testid="cellInnerDiv"] div[role="article"][data-href]',
  'div[role="article"][data-href]',
  'div[role="article"]',
  'article[role="article"]',
] as const;

const POST_ROOT_SELECTOR = POST_ROOT_SELECTORS.join(',');
const NESTED_POST_SELECTOR = NESTED_POST_SELECTORS.join(',');

const STAGING_SELECTOR = '[data-fly-card-staging]';
const HOST_ID = 'fly-card-host';

const AUTHOR_SELECTORS = ['[data-testid="User-Name"]', '[id$="-author"]'] as const;
const TEXT_SELECTORS = [
  '[data-testid="tweetText"]',
  '[id$="-text"]',
  '.whitespace-pre-wrap',
] as const;
const TIME_SELECTORS = [
  'time[datetime]',
  '[id$="-time"]',
  'a[href*="/status/"] time',
] as const;
const AVATAR_SELECTORS = [
  '[data-testid="Tweet-User-Avatar"] img',
  '[data-post-avatar] img',
  'img[src*="profile_images"]',
] as const;
const MEDIA_IMAGE_SELECTORS = [
  '[data-testid="tweetPhoto"] img',
  '[id$="-attachments"] img',
  'a[href*="/photo/"] img',
  'img[src*="pbs.twimg.com/media/"]',
  'img[src*="pbs.twimg.com/ext_tw_video_thumb/"]',
  'img[src*="pbs.twimg.com/amplify_video_thumb/"]',
  'img[src*="pbs.twimg.com/tweet_video_thumb/"]',
  'img[src*="pbs.twimg.com/card_img/"]',
] as const;

const MEDIA_URL_PATTERNS = [
  'pbs.twimg.com/media/',
  'pbs.twimg.com/ext_tw_video_thumb/',
  'pbs.twimg.com/amplify_video_thumb/',
  'pbs.twimg.com/tweet_video_thumb/',
  'pbs.twimg.com/card_img/',
] as const;

const VIDEO_CONTAINER_SELECTORS = [
  '[data-testid="videoPlayer"]',
  '[data-testid="videoComponent"]',
  '[aria-label="Video"]',
  '[aria-label*="Video" i]',
] as const;

const DESKTOP_DEFAULT_WIDTH = 600;
const MOBILE_DEFAULT_WIDTH = 390;

function normalizePostRoot(root: Element): Element {
  let node: Element | null = root;
  let outermost: Element = root;
  while (node) {
    if (node.matches(POST_ROOT_SELECTOR)) outermost = node;
    node = node.parentElement;
  }
  return outermost;
}

function isOwnedByPost(el: Element, postRoot: Element): boolean {
  let node: Element | null = el;
  while (node) {
    if (node === postRoot) return true;
    if (node.matches(NESTED_POST_SELECTOR)) return false;
    node = node.parentElement;
  }
  return false;
}

function queryOwn<T extends Element = Element>(
  root: Element,
  selectors: readonly string[],
): T | null {
  for (const selector of selectors) {
    for (const el of root.querySelectorAll<T>(selector)) {
      if (isOwnedByPost(el, root)) return el;
    }
  }
  return null;
}

function queryAllOwn<T extends Element = Element>(
  root: Element,
  selectors: readonly string[],
): T[] {
  return queryAll<T>(root, selectors).filter((el) => isOwnedByPost(el, root));
}

function getText(el: Element | null): string {
  return normalizeWhitespace(el?.textContent ?? '');
}

function extractAuthor(root: Element): {
  name: string;
  handle: string;
  avatar: string | null;
} {
  const authorArea = queryOwn(root, AUTHOR_SELECTORS) ?? root;
  const anchor = queryOwn<HTMLAnchorElement>(authorArea, ['a[href^="/"]']);
  const anchorText = getText(anchor);
  const handleMatch = /^@([A-Za-z0-9_]{1,15})$/.exec(anchorText);
  const handleFromText = queryAllOwn<HTMLElement>(authorArea, ['span', 'div', 'a'])
    .map((el) => getText(el))
    .find((text) => /^@[A-Za-z0-9_]{1,15}$/.test(text));
  let handle = handleFromText ?? (handleMatch ? anchorText : '');
  if (!handle) {
    const profileAnchor = queryAllOwn<HTMLAnchorElement>(authorArea, ['a[href^="/"]']).find(
      (el) => /^\/[A-Za-z0-9_]{1,15}$/.test(el.getAttribute('href') ?? ''),
    );
    const hrefHandle = profileAnchor?.getAttribute('href')?.slice(1);
    if (hrefHandle) handle = `@${hrefHandle}`;
  }

  const nameCandidates = queryAllOwn<HTMLElement>(authorArea, [
    'a[href^="/"]',
    'div[dir="auto"]',
    'span',
  ]);
  let name = '';
  for (const candidate of nameCandidates) {
    if (candidate.getAttribute('aria-label')?.toLowerCase().includes('verified')) continue;
    const text = getText(candidate);
    if (!text || text.startsWith('@')) continue;
    name = text;
    break;
  }
  if (!name && anchorText && !anchorText.startsWith('@')) name = anchorText;
  if (!name) name = handle.replace(/^@/, '');

  const avatarImg = queryOwn<HTMLImageElement>(root, AVATAR_SELECTORS);
  const avatarSrc = avatarImg?.getAttribute('src') ?? avatarImg?.currentSrc ?? null;
  const avatar = avatarSrc ? upgradeXImageUrl(avatarSrc) : null;

  return { name, handle, avatar };
}

function extractText(root: Element): string {
  const textEl = queryOwn(root, TEXT_SELECTORS);
  return textEl?.textContent?.trim() ?? '';
}

function extractTimestamp(root: Element): string | null {
  const timeEl = queryOwn<HTMLTimeElement>(root, TIME_SELECTORS);
  if (timeEl) {
    const datetime = timeEl.getAttribute('datetime');
    if (datetime) return datetime;
    const text = getText(timeEl);
    if (text) return text;
  }
  const timeLink = queryAllOwn<HTMLAnchorElement>(root, ['a[href*="/status/"]']).find(
    (anchor) => getText(anchor).length > 0,
  );
  return timeLink ? getText(timeLink) : null;
}

function extractPostUrl(root: Element): string | null {
  const dataHref = root.getAttribute('data-href');
  if (dataHref) return toAbsoluteUrl(dataHref);
  const anchor = queryOwn<HTMLAnchorElement>(root, ['a[href*="/status/"]']);
  const href = anchor?.getAttribute('href');
  return href ? toAbsoluteUrl(href) : null;
}

function isMediaUrl(url: string): boolean {
  return MEDIA_URL_PATTERNS.some((pattern) => url.includes(pattern));
}

function parseDimension(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

interface CollectedMedia {
  el: Element;
  item: MediaItem;
}

function collectMediaEntries(root: Element): CollectedMedia[] {
  const postRoot = normalizePostRoot(root);
  const entries: CollectedMedia[] = [];
  const seenUrls = new Set<string>();

  const addEntry = (el: Element, item: Omit<MediaItem, 'index'>): void => {
    if (!item.url || seenUrls.has(item.url)) return;
    seenUrls.add(item.url);
    entries.push({ el, item: { ...item, index: entries.length } });
  };

  for (const video of queryAllOwn<HTMLVideoElement>(postRoot, ['video'])) {
    const poster = video.getAttribute('poster');
    const source =
      video.currentSrc ||
      video.getAttribute('src') ||
      video.querySelector('source')?.getAttribute('src') ||
      null;
    const url = source ?? poster;
    if (!url) continue;
    addEntry(video, {
      type: video.hasAttribute('loop') && !video.hasAttribute('controls') ? 'gif' : 'video',
      url: upgradeXImageUrl(url),
      thumbnail: poster ? upgradeXImageUrl(poster) : null,
      alt: video.getAttribute('aria-label') ?? '',
      width: parseDimension(video.getAttribute('width')) ?? (video.videoWidth || null),
      height: parseDimension(video.getAttribute('height')) ?? (video.videoHeight || null),
    });
  }

  for (const img of queryAllOwn<HTMLImageElement>(postRoot, MEDIA_IMAGE_SELECTORS)) {
    if (img.closest('[data-testid="Tweet-User-Avatar"], [data-post-avatar], [id$="-author"]')) {
      continue;
    }
    // X renders a poster <img> inside video wrappers; the <video> entry already represents it.
    if (img.closest(VIDEO_CONTAINER_SELECTORS.join(','))) continue;
    const rawUrl = chooseLargestImageUrl(img);
    if (!rawUrl || rawUrl.includes('profile_images')) continue;
    const url = upgradeXImageUrl(rawUrl);
    const insidePhoto =
      img.closest('[data-testid="tweetPhoto"], [id$="-attachments"], a[href*="/photo/"]') !== null;
    if (!insidePhoto && !isMediaUrl(url)) continue;

    let type: MediaItem['type'] = 'image';
    if (url.includes('card_img')) type = 'card';
    else if (url.includes('video_thumb')) type = 'video';

    addEntry(img, {
      type,
      url,
      thumbnail: null,
      alt: img.getAttribute('alt') ?? '',
      width: img.naturalWidth || parseDimension(img.getAttribute('width')),
      height: img.naturalHeight || parseDimension(img.getAttribute('height')),
    });
  }

  return entries;
}

export const xComAdapter: SiteAdapter = {
  id: 'x',
  defaultWidth: DESKTOP_DEFAULT_WIDTH,

  defaultWidthFor(environment) {
    // X mobile web is a full-width column, so the viewport width matches the post width.
    return resolveAdapterDefaultWidth(
      environment,
      DESKTOP_DEFAULT_WIDTH,
      MOBILE_DEFAULT_WIDTH,
    );
  },

  match(url: URL): boolean {
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return (
      host === 'x.com' ||
      host === 'www.x.com' ||
      host === 'mobile.x.com' ||
      host === 'twitter.com' ||
      host === 'www.twitter.com' ||
      host === 'mobile.twitter.com'
    );
  },

  isPostRoot(el: Element): boolean {
    if (!el.matches(POST_ROOT_SELECTOR)) return false;
    if (el.closest(STAGING_SELECTOR)) return false;
    if (el.id === HOST_ID) return false;
    return true;
  },

  getPostId(root: Element): string | null {
    const postRoot = normalizePostRoot(root);
    const direct =
      extractStatusId(postRoot.getAttribute('data-href')) ??
      extractStatusId(postRoot.getAttribute('href')) ??
      postRoot.getAttribute('data-tweet-id') ??
      postRoot.getAttribute('data-item-id');
    if (direct) return direct;

    const ancestorHref = postRoot.closest('[data-href]')?.getAttribute('data-href') ?? null;
    const ancestorId = extractStatusId(ancestorHref);
    if (ancestorId) return ancestorId;

    for (const anchor of postRoot.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')) {
      if (!isOwnedByPost(anchor, postRoot)) continue;
      const id = extractStatusId(anchor.getAttribute('href'));
      if (id) return id;
    }
    return null;
  },

  collectMeta(root: Element): PostMeta {
    const postRoot = normalizePostRoot(root);
    const author = extractAuthor(postRoot);
    return {
      id: this.getPostId(postRoot),
      site: 'x',
      url: extractPostUrl(postRoot),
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
    for (const el of clone.querySelectorAll(
      'script, style, link, noscript, template, [data-testid="placementTracking"]',
    )) {
      el.remove();
    }

    const elements: Element[] = [clone, ...clone.querySelectorAll('*')];
    for (const el of elements) {
      if (!isElement(el)) continue;
      // X keeps data-loading until its lazy image finishes; the capture pipeline
      // replaces images with data URLs, so keeping the flag would leave them at opacity 0.
      if (el.hasAttribute('data-loading')) el.removeAttribute('data-loading');
      for (const attr of ['contenteditable', 'tabindex', 'draggable', 'autofocus']) {
        if (el.hasAttribute(attr)) el.removeAttribute(attr);
      }
      for (const attr of Array.from(el.attributes)) {
        if (attr.name.toLowerCase().startsWith('on')) el.removeAttribute(attr.name);
      }
    }
  },
};

