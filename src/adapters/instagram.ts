import type { MediaItem, PostMeta, SiteAdapter } from '../shared/types';
import { isElement } from '../shared/dom';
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

const ROOT_SELECTORS = [
  'article[role="presentation"]',
  'div[role="dialog"] article',
  'main section article',
  'div[role="dialog"] > div article',
  'article._aapl',
  'main article',
  'article',
] as const;

const ROOT_SELECTOR = ROOT_SELECTORS.join(',');

const MEDIA_IMAGE_SELECTORS = [
  'div[role="presentation"] img',
  'div[role="dialog"] img',
  'article img',
  'ul img',
  'video[poster] ~ img',
  'img[src*="cdninstagram.com"]',
  'img[srcset*="cdninstagram.com"]',
  'img[src*="fbcdn.net"]',
  'img[src*="scontent"]',
  'img[srcset*="scontent"]',
] as const;

const VIDEO_SELECTORS = [
  'div[role="presentation"] video',
  'video',
] as const;

const IG_UI_EXCLUDE_SELECTORS = [
  'header',
  'nav',
  '[role="navigation"]',
  '[class*="comment" i]',
] as const;

const IG_MEDIA_HOST_RE = /(?:cdninstagram\.com|fbcdn\.net|scontent)/i;
const IG_STATIC_HOST_RE = /(?:static\.cdninstagram\.com|rsrc\.php|sprite)/i;

function isInstagramPostRoot(el: Element): boolean {
  if (el.id === HOST_ID || el.closest(STAGING_SELECTOR)) return false;
  if (el.matches(ROOT_SELECTOR)) return true;
  if (el.matches('div[role="dialog"]')) {
    if (el.querySelector('article')) return false;
    return (
      el.querySelectorAll('video').length === 1 &&
      Boolean(el.querySelector('a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"]'))
    );
  }
  return false;
}

function normalizePostRoot(root: Element): Element {
  let node: Element | null = root;
  let found: Element = root;
  while (node) {
    if (isInstagramPostRoot(node)) found = node;
    node = node.parentElement;
  }
  return found;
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

const RESERVED_PROFILE_SEGMENTS = new Set([
  'accounts',
  'about',
  'developer',
  'direct',
  'explore',
  'legal',
  'p',
  'reel',
  'reels',
  'stories',
  'tv',
  'your_activity',
]);

function extractShortcodeFromPath(pathname: string): string | null {
  const match = /^\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i.exec(pathname);
  return match?.[1] ?? null;
}

function extractShortcodeFromUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, location.href);
    return extractShortcodeFromPath(url.pathname);
  } catch {
    return null;
  }
}

function isProfileHref(href: string): boolean {
  try {
    const url = new URL(href, location.origin);
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length !== 1) return false;
    const segment = segments[0] ?? '';
    return !RESERVED_PROFILE_SEGMENTS.has(segment.toLowerCase());
  } catch {
    return false;
  }
}

function profileUsernameFromHref(href: string): string {
  try {
    const url = new URL(href, location.origin);
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length === 1) return segments[0] ?? '';
  } catch {
    return '';
  }
  return '';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripLeadingAuthor(text: string, username: string): string {
  const trimmed = text.trim();
  if (!username) return trimmed;
  const pattern = new RegExp(`^@?${escapeRegExp(username)}[\\s:：-]*`, 'i');
  return trimmed.replace(pattern, '').trim();
}

function extractAuthor(root: Element): {
  name: string;
  handle: string;
  avatar: string | null;
} {
  const header = findOwn(root, ['header']) ?? root;
  let username = '';
  let name = '';

  let profileAnchors = findOwnAll<HTMLAnchorElement>(header, ['a[href]'], (el) =>
    isProfileHref(el.getAttribute('href') ?? ''),
  );
  if (!profileAnchors.length) {
    profileAnchors = findOwnAll<HTMLAnchorElement>(root, ['a[href]'], (el) =>
      isProfileHref(el.getAttribute('href') ?? ''),
    );
  }
  for (const anchor of profileAnchors) {
    const text = getText(anchor);
    const fromHref = profileUsernameFromHref(anchor.getAttribute('href') ?? '');
    if (text) {
      username = fromHref || text.replace(/^@/, '');
      name = text.replace(/^@/, '');
      break;
    }
    if (fromHref) {
      username = fromHref;
      name = fromHref;
      break;
    }
  }

  if (!username) {
    const heading = findOwn(root, ['h2[dir]', 'h2']);
    const headingText = getText(heading).replace(/^@/, '');
    if (headingText) {
      username = headingText;
      name = headingText;
    }
  }

  if (!username) {
    const altImg = findOwn<HTMLImageElement>(
      header,
      ['img'],
      (el) => /profile picture/i.test(el.getAttribute('alt') ?? ''),
    );
    const alt = altImg?.getAttribute('alt') ?? '';
    const match = /^(.+?)(?:'s|’s)\s+profile picture/i.exec(alt);
    if (match?.[1]) {
      username = match[1];
      name = match[1];
    }
  }

  let avatarEl = findOwn<HTMLImageElement>(
    header,
    ['img[alt*="profile picture" i]', 'img'],
    (el) => {
      const src = readImageUrl(el);
      return Boolean(src) && !IG_STATIC_HOST_RE.test(src);
    },
  );
  if (!avatarEl) {
    avatarEl = findOwn<HTMLImageElement>(root, ['img[alt*="profile picture" i]'], (el) => {
      const src = readImageUrl(el);
      return Boolean(src) && !IG_STATIC_HOST_RE.test(src);
    });
  }
  const avatar = avatarEl ? readImageUrl(avatarEl) || null : null;
  return {
    name: name || username,
    handle: username ? `@${username}` : '',
    avatar,
  };
}

function extractText(root: Element, author: { name: string; handle: string }): string {
  const username = author.handle.replace(/^@/, '') || author.name;
  const captionEl = findOwn(
    root,
    [
      'h1._aaco',
      'h1',
      'span._aacl',
      'div._aacl',
      '[class*="Caption" i]',
      '[class*="caption" i]',
      '[data-testid="caption"]',
    ],
    (el) => {
      if (closestAny(el, IG_UI_EXCLUDE_SELECTORS)) return false;
      const raw = getText(el);
      if (!raw) return false;
      return stripLeadingAuthor(raw, username).length > 0 || raw.length > username.length + 1;
    },
  );
  if (!captionEl) return '';
  return stripLeadingAuthor(captionEl.textContent?.trim() ?? '', username);
}

function extractTimestamp(root: Element): string | null {
  const timeEl = findOwn(root, ['time[datetime]', 'header time', 'time']);
  if (!timeEl) return null;
  const datetime = timeEl.getAttribute('datetime');
  if (datetime) return datetime;
  const title = timeEl.getAttribute('title');
  if (title) return title.trim();
  const text = getText(timeEl);
  return text || null;
}

function extractPostUrl(root: Element, id: string | null): string | null {
  const anchor = findOwn<HTMLAnchorElement>(root, [
    'a[href*="/p/"]',
    'a[href*="/reel/"]',
    'a[href*="/reels/"]',
    'a[href*="/tv/"]',
  ]);
  const href = anchor?.getAttribute('href');
  if (href) return toAbsoluteUrl(href);
  if (
    id &&
    (location.pathname.startsWith(`/p/${id}`) ||
      location.pathname.startsWith(`/reel/${id}`) ||
      location.pathname.startsWith(`/reels/${id}`))
  ) {
    return location.href;
  }
  if (id) return `https://www.instagram.com/p/${id}/`;
  return null;
}

function isAllowedMediaImage(img: HTMLImageElement): boolean {
  if (closestAny(img, IG_UI_EXCLUDE_SELECTORS)) return false;
  const alt = img.getAttribute('alt') ?? '';
  if (/profile picture/i.test(alt)) return false;
  const profileAnchor = closestAny(img, ['a[href]']);
  if (profileAnchor && isProfileHref(profileAnchor.getAttribute('href') ?? '')) return false;
  const src = readImageUrl(img);
  if (!src || IG_STATIC_HOST_RE.test(src)) return false;
  if (!IG_MEDIA_HOST_RE.test(src) && !src.startsWith('data:image/') && !src.startsWith('blob:')) {
    return false;
  }
  const width = img.naturalWidth || parseDimension(img.getAttribute('width')) || 0;
  const height = img.naturalHeight || parseDimension(img.getAttribute('height')) || 0;
  if (width > 0 && height > 0 && width <= 40 && height <= 40) return false;
  return true;
}

function isAllowedVideo(video: HTMLVideoElement): boolean {
  if (closestAny(video, IG_UI_EXCLUDE_SELECTORS)) return false;
  return Boolean(readVideoUrl(video));
}

interface CollectedMedia {
  el: Element;
  item: MediaItem;
}

function createMediaItem(
  type: MediaItem['type'],
  url: string,
  thumbnail: string | null,
  alt: string,
  width: number | null,
  height: number | null,
): Omit<MediaItem, 'index'> {
  return { type, url, thumbnail, alt, width, height };
}

function addVideoEntry(
  entries: CollectedMedia[],
  seenUrls: Set<string>,
  video: HTMLVideoElement,
): void {
  const url = readVideoUrl(video);
  if (!url || seenUrls.has(url)) return;
  seenUrls.add(url);
  const poster = normalizeImageUrl(video.getAttribute('poster')) || null;
  entries.push({
    el: video,
    item: {
      ...createMediaItem(
        'video',
        url,
        poster,
        video.getAttribute('aria-label') ?? '',
        parseDimension(video.getAttribute('width')) ?? (video.videoWidth || null),
        parseDimension(video.getAttribute('height')) ?? (video.videoHeight || null),
      ),
      index: entries.length,
    },
  });
}

function addImageEntry(
  entries: CollectedMedia[],
  seenUrls: Set<string>,
  img: HTMLImageElement,
): void {
  const url = readImageUrl(img);
  if (!url || seenUrls.has(url)) return;
  seenUrls.add(url);
  entries.push({
    el: img,
    item: {
      ...createMediaItem(
        'image',
        url,
        null,
        img.getAttribute('alt') ?? '',
        img.naturalWidth || parseDimension(img.getAttribute('width')) || null,
        img.naturalHeight || parseDimension(img.getAttribute('height')) || null,
      ),
      index: entries.length,
    },
  });
}

function collectFromContainer(
  container: Element,
  entries: CollectedMedia[],
  seenUrls: Set<string>,
): void {
  if (closestAny(container, IG_UI_EXCLUDE_SELECTORS)) return;
  const slides = Array.from(container.querySelectorAll('ul > li')).filter(
    (li) => li.querySelector('img, video') !== null,
  );
  if (slides.length > 1) {
    for (const slide of slides) {
      const video = findOwnAll<HTMLVideoElement>(slide, VIDEO_SELECTORS, isAllowedVideo)[0];
      if (video) {
        addVideoEntry(entries, seenUrls, video);
        continue;
      }
      const img = findOwnAll<HTMLImageElement>(
        slide,
        MEDIA_IMAGE_SELECTORS,
        (el) => isAllowedMediaImage(el),
      )[0];
      if (img) addImageEntry(entries, seenUrls, img);
    }
    return;
  }

  const videos = findOwnAll<HTMLVideoElement>(container, VIDEO_SELECTORS, isAllowedVideo);
  if (videos.length > 0) {
    for (const video of videos) addVideoEntry(entries, seenUrls, video);
    return;
  }

  const images = findOwnAll<HTMLImageElement>(
    container,
    MEDIA_IMAGE_SELECTORS,
    (el) => isAllowedMediaImage(el),
  );
  for (const img of images) addImageEntry(entries, seenUrls, img);
}

function collectMediaEntries(root: Element): CollectedMedia[] {
  const postRoot = normalizePostRoot(root);
  const entries: CollectedMedia[] = [];
  const seenUrls = new Set<string>();

  const mediaRoots = findOwnAll(postRoot, ['div[role="presentation"]']).filter(
    (el) => el.querySelector('img, video') !== null,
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

export const instagramAdapter: SiteAdapter = {
  id: 'instagram',
  defaultWidth: 600,

  defaultWidthFor(environment) {
    // Mobile Instagram feed/detail media spans the viewport; 待实测确认.
    return resolveAdapterDefaultWidth(environment, 600, 390);
  },

  match(url: URL): boolean {
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return (
      host === 'instagram.com' ||
      host === 'www.instagram.com' ||
      host === 'm.instagram.com'
    );
  },

  isPostRoot(el: Element): boolean {
    return isInstagramPostRoot(el);
  },

  getPostId(root: Element): string | null {
    const postRoot = normalizePostRoot(root);
    const attrId =
      postRoot.getAttribute('data-shortcode') ??
      postRoot.getAttribute('data-post-shortcode') ??
      postRoot.getAttribute('data-media-id');
    if (attrId) return attrId;

    for (const anchor of findOwnAll<HTMLAnchorElement>(postRoot, [
      'a[href*="/p/"]',
      'a[href*="/reel/"]',
      'a[href*="/reels/"]',
      'a[href*="/tv/"]',
    ])) {
      const id = extractShortcodeFromUrl(anchor.getAttribute('href'));
      if (id) return id;
    }

    const fromLocation = extractShortcodeFromPath(location.pathname);
    if (fromLocation) return fromLocation;
    return null;
  },

  collectMeta(root: Element): PostMeta {
    const postRoot = normalizePostRoot(root);
    const author = extractAuthor(postRoot);
    const id = this.getPostId(postRoot);
    return {
      id,
      site: 'instagram',
      url: extractPostUrl(postRoot, id),
      authorName: author.name,
      authorHandle: author.handle,
      authorAvatar: author.avatar,
      text: extractText(postRoot, author),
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
      'div[role="button"][aria-label="Previous" i]',
    ]);
  },
};
