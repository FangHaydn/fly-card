import type { MediaItem, PostMeta, SiteAdapter } from '../shared/types';
import { isElement, normalizeWhitespace } from '../shared/dom';
import { resolveAdapterDefaultWidth } from '../shared/environment';
import { toAbsoluteUrl } from '../shared/url';
import {
  closestAny,
  getText,
  normalizeImageUrl,
  parseDimension,
  queryAllOwn,
  queryOwn,
  readBackgroundImageUrl,
  readImageUrl,
  readVideoUrl,
  sanitizeCommon,
} from './adapter-utils';

const HOST_ID = 'fly-card-host';
const STAGING_SELECTOR = '[data-fly-card-staging]';

const CARD_ROOT_SELECTORS = [
  '[action-type="feed_list_item"]',
  'div[mid][class*="Feed"]',
  'div[data-mid][class*="Feed"]',
  'div[mid][class*="_body_"]',
  'div[data-mid][class*="_body_"]',
  'div.vue-feed-item',
  'article[mid]',
  'article[data-mid]',
  '.card.m-panel.card9',
  '.card.m-avatar-box.lite-page-list',
  '.m-feed-item',
  'div.m-card[mid]',
  'div.m-card[data-mid]',
  'div.card-wrap[mid]',
] as const;

const WRAPPER_ROOT_SELECTORS = ['div[class*="Feed_wrap"]', 'div[class*="Feed_item"]'] as const;

const CARD_ROOT_SELECTOR = CARD_ROOT_SELECTORS.join(',');
const WRAPPER_ROOT_SELECTOR = WRAPPER_ROOT_SELECTORS.join(',');

const NON_CARD_FEED_CLASS_RE =
  /(?:content|text|header|media|action|tool|footer|info|list|detail|avatar|nick|time|icon)/i;

const AUTHOR_NAME_SELECTORS = [
  'header a[class*="_name_"] span[title]',
  'header a[usercard] span[title]',
  'header [class*="_name_"] span[title]',
  'header .woo-nickname',
  'header.weibo-top .m-text-box h3.m-text-cut',
  'header a[href*="/u/"]',
  'header a[href*="/n/"]',
  'header a[usercard]',
  '.woo-nickname',
  '.m-text-box .m-text-cut',
  '.m-text-box h3.m-text-cut',
  '.m-detail-header .m-text-cut',
  '.card9 .m-text-cut',
  'a[class*="_name_"] span[title]',
  '.WB_info a',
  '[class*="author"] [class*="name"]',
] as const;

const AVATAR_SELECTORS = [
  '.woo-avatar-main img',
  '[class*="avatar"] img',
  'header img',
  'img[src*="tvax"]',
  'img[src*="sinaimg.cn/crop."]',
] as const;

const TEXT_SELECTORS = [
  '[class*="detail_wbtext"]',
  '[class*="wbtext"]',
  '[class*="Feed_text"]',
  '[node-type="feed_list_content"]',
  '[node-type="feed_list_content_full"]',
  '.weibo-text',
  '.m-detail-text',
  '.m-post-text',
  '.WB_text',
  '.wbpro-feed-content',
  '.m-text-box',
] as const;

const TIME_SELECTORS = [
  'a[class*="_time_"]',
  'header a[title]',
  '.from a[title]',
  '[node-type="feed_list_item_date"]',
  'time[datetime]',
  'header time',
  'a[href*="/status/"][title]',
  'a[href*="/detail/"][title]',
  'a[href*="/detail/"]',
  'a[href*="/status/"]',
] as const;

const VIDEO_CONTAINER_SELECTORS = [
  '[class*="video" i]',
  '[class*="Video"]',
  '[class*="m-video" i]',
  '[class*="mVideo"]',
  '.woo-picture-main',
] as const;

const VIDEO_PLAY_SELECTORS = [
  '[class*="play" i]',
  '.woo-font--play',
  '[class*="videotime"]',
  '[class*="videobox"]',
] as const;

const UI_EXCLUDE_SELECTORS = [
  'header',
  '.woo-avatar-main',
  '[class*="avatar" i]',
  '[class*="_icon_" i]',
  '[class*="vip" i]',
  '[class*="emoticon" i]',
  '[class*="emoji" i]',
  '[class*="face" i]',
  '[class*="action" i]',
  '[class*="tool" i]',
] as const;

const WEIBO_IMAGE_HOST_RE = /\/\/(?:wx|ww|wxt|wwt|large|small|thumbnail)\d*\.sinaimg\.cn\//i;
const WEIBO_IMAGE_ANY_RE = /\/\/(?:[\w-]+\.)*(?:sinaimg\.cn|sina\.cn)\//i;
const WEIBO_LOW_RES_PATH_RE =
  /\/(?:orj360|orj480|orj960|orj1080|mw690|mw1024|mw2000|bmiddle|thumb150|thumbnail|small|square|wap180|wap360)\//i;
const WEIBO_AVATAR_URL_RE = /(?:\/\/tva[x0-9]*\.sinaimg\.cn\/|\/h5\.sinaimg\.cn\/|default_avatar|\/face\/)/i;

function isWeiboPostRoot(el: Element): boolean {
  if (el.id === HOST_ID || el.closest(STAGING_SELECTOR)) return false;
  if (el.matches('.card-wrap')) {
    return el.querySelector('.card.m-panel.card9') === null;
  }
  if (el.matches(CARD_ROOT_SELECTOR)) {
    return true;
  }
  if (el.matches(WRAPPER_ROOT_SELECTOR)) {
    if (el.querySelector(CARD_ROOT_SELECTOR)) return false;
    if (el.querySelectorAll('header').length > 2) return false;
    return Boolean(
      el.querySelector(
        '.wbpro-feed-content, [class*="Feed_text"], [class*="Feed_content"], [node-type="feed_list_content"]',
      ),
    );
  }
  if (el.matches('div[class*="Feed"]')) {
    const feedClass = Array.from(el.classList).find((name) => /feed/i.test(name)) ?? '';
    if (feedClass && NON_CARD_FEED_CLASS_RE.test(feedClass)) return false;
    if (el.querySelector(`${CARD_ROOT_SELECTOR}, ${WRAPPER_ROOT_SELECTOR}`)) return false;
    if (el.querySelectorAll('header').length > 2) return false;
    if (!el.querySelector('header, [class*="Feed_header"], [class*="author"], a[href*="/u/"]')) {
      return false;
    }
    if (
      !el.querySelector(
        '.wbpro-feed-content, [class*="Feed_text"], [class*="Feed_content"], [node-type="feed_list_content"]',
      )
    ) {
      return false;
    }
    return true;
  }
  if (el.matches('article')) {
    if (
      el.querySelector(
        `${CARD_ROOT_SELECTOR}, ${WRAPPER_ROOT_SELECTOR}`,
      )
    ) {
      return false;
    }
    return Boolean(
      el.querySelector(
        '.wbpro-feed-content, [class*="Feed_text"], [node-type="feed_list_content"], header',
      ),
    );
  }
  return false;
}

function normalizePostRoot(root: Element): Element {
  let node: Element | null = root;
  let found: Element = root;
  while (node) {
    if (isWeiboPostRoot(node)) found = node;
    node = node.parentElement;
  }
  return found;
}

function extractWeiboIdFromHref(value: string | null): string | null {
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

function extractActionDataId(value: string | null): string | null {
  if (!value) return null;
  const match = /(?:^|[&?;])mid=([^&;]+)/i.exec(value);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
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

function isVideoThumbnailContainer(el: Element): boolean {
  const container = closestAny(el, VIDEO_CONTAINER_SELECTORS);
  if (!container) return false;
  if (container.querySelector('video')) return true;
  return Boolean(container.querySelector(VIDEO_PLAY_SELECTORS.join(',')));
}

function isUiMediaElement(el: Element): boolean {
  return closestAny(el, UI_EXCLUDE_SELECTORS) !== null;
}

function isMediaUrl(url: string, insideMediaContainer: boolean): boolean {
  if (!url || WEIBO_AVATAR_URL_RE.test(url)) return false;
  if (WEIBO_IMAGE_HOST_RE.test(url)) return true;
  return insideMediaContainer && WEIBO_IMAGE_ANY_RE.test(url);
}

function upgradeWeiboImageUrl(url: string): string {
  if (!url || !WEIBO_IMAGE_HOST_RE.test(url)) return url;
  return url.replace(WEIBO_LOW_RES_PATH_RE, '/large/');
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
  const videoPosterUrls = new Set<string>();
  const handledVideoContainers = new Set<Element>();

  const addEntry = (el: Element, item: Omit<MediaItem, 'index'>): void => {
    if (!item.url || seenUrls.has(item.url) || usedElements.has(el)) return;
    seenUrls.add(item.url);
    usedElements.add(el);
    entries.push({ el, item: { ...item, index: entries.length } });
  };

  for (const video of findOwnAll<HTMLVideoElement>(postRoot, ['video'])) {
    const poster = normalizeImageUrl(video.getAttribute('poster'));
    const url = readVideoUrl(video);
    if (!url) continue;
    if (poster) videoPosterUrls.add(poster);
    const container = closestAny(video, VIDEO_CONTAINER_SELECTORS);
    if (container) handledVideoContainers.add(container);
    addEntry(video, {
      type: video.hasAttribute('loop') && !video.hasAttribute('controls') ? 'gif' : 'video',
      url,
      thumbnail: poster || null,
      alt: video.getAttribute('aria-label') ?? '',
      width: parseDimension(video.getAttribute('width')) ?? (video.videoWidth || null),
      height: parseDimension(video.getAttribute('height')) ?? (video.videoHeight || null),
    });
  }

  const mediaImageSelectors = [
    'img.woo-picture-img',
    '.m-img-box img',
    '.m-nine-grid img',
    '.m-picture img',
    '.m-media img',
    'img[class*="picture_focusImg"]',
    'img[class*="focusImg"]',
    '[class*="woo-picture"] img',
    '[class*="Media"] img',
    '[class*="media"] img',
    '[class*="picture"] img',
    'img[src*="sinaimg.cn"]',
    'img[data-src*="sinaimg.cn"]',
    'img[src*="sina.cn"]',
    'img[data-src*="sina.cn"]',
  ] as const;

  const candidateImages = new Set<Element>();
  for (const img of findOwnAll<HTMLImageElement>(postRoot, mediaImageSelectors)) {
    candidateImages.add(img);
  }
  for (const el of findOwnAll(postRoot, ['[style*="sinaimg.cn"]', '[style*="sina.cn"]'])) {
    if (el instanceof HTMLImageElement || el.querySelector('img')) continue;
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
      '.m-img-box',
      '.m-nine-grid',
    ]) !== null;
    const rawUrl = img ? readImageUrl(img) : readBackgroundImageUrl(el);
    const url = upgradeWeiboImageUrl(rawUrl);
    if (!isMediaUrl(url, insideMediaContainer)) continue;
    if (videoPosterUrls.has(rawUrl) || videoPosterUrls.has(url)) continue;
    const videoContainer = closestAny(el, VIDEO_CONTAINER_SELECTORS);
    if (videoContainer && handledVideoContainers.has(videoContainer)) continue;
    if (videoContainer && isVideoThumbnailContainer(el)) {
      addEntry(el, {
        type: 'video',
        url,
        thumbnail: url,
        alt: img?.getAttribute('alt') ?? '',
        width: img?.naturalWidth || parseDimension(img?.getAttribute('width')) || null,
        height: img?.naturalHeight || parseDimension(img?.getAttribute('height')) || null,
      });
      continue;
    }

    addEntry(el, {
      type: 'image',
      url,
      thumbnail: null,
      alt: img?.getAttribute('alt') ?? '',
      width: img?.naturalWidth || parseDimension(img?.getAttribute('width')) || null,
      height: img?.naturalHeight || parseDimension(img?.getAttribute('height')) || null,
    });
  }

  return entries;
}

function extractAuthor(root: Element): {
  name: string;
  handle: string;
  avatar: string | null;
} {
  const header = findOwn(root, ['header', '[class*="Feed_header"]']) ?? root;
  const nameEl = findOwn(header, AUTHOR_NAME_SELECTORS) ?? findOwn(root, AUTHOR_NAME_SELECTORS);
  let name = getText(nameEl);
  const title = nameEl?.getAttribute('title');
  if (title) name = normalizeWhitespace(title);

  const profileAnchors = findOwnAll<HTMLAnchorElement>(root, [
    'a[href*="weibo.com/u/"]',
    'a[href*="weibo.cn/u/"]',
    'a[href*="/profile/"]',
    'a[href*="weibo.com/n/"]',
    'a[usercard]',
  ]);
  let handle = '';
  for (const anchor of profileAnchors) {
    const href = anchor.getAttribute('href') ?? '';
    const uid = /\/u\/(\d+)/.exec(href)?.[1] ?? /\/profile\/(\d+)/.exec(href)?.[1];
    if (uid) {
      handle = `@${uid}`;
      break;
    }
    const usercard = anchor.getAttribute('usercard') ?? '';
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
    const attrUid =
      root.getAttribute('data-uid') ??
      root.getAttribute('uid') ??
      findOwn(root, ['[data-uid]', '[uid]'])?.getAttribute('data-uid') ??
      findOwn(root, ['[data-uid]', '[uid]'])?.getAttribute('uid');
    if (attrUid) handle = `@${attrUid}`;
  }
  if (!name && handle) name = handle.replace(/^@/, '');

  const avatarEl = findOwn<HTMLImageElement>(root, AVATAR_SELECTORS);
  const avatar = avatarEl ? readImageUrl(avatarEl) || null : null;
  return { name, handle, avatar };
}

function extractText(root: Element): string {
  const textEl =
    findOwn(root, TEXT_SELECTORS, (el) => {
      if (el.matches('.m-text-box')) {
        if (el.closest('header')) return false;
        const heading = el.querySelector('h3.m-text-cut');
        if (heading && heading.textContent === el.textContent) return false;
      }
      return getText(el).length > 0;
    }) ?? null;
  return textEl?.textContent?.trim() ?? '';
}

function isDateLike(value: string): boolean {
  return (
    /\d{4}[-年/]\d{1,2}[-月/]\d{1,2}/.test(value) ||
    /\d{1,2}[-/月]\d{1,2}/.test(value) ||
    /\d{1,2}:\d{2}/.test(value) ||
    /(?:刚刚|分钟前|小时前|今天|昨天)/.test(value)
  );
}

function extractTimestamp(root: Element): string | null {
  const timeEl = findOwn(root, TIME_SELECTORS);
  if (!timeEl) return null;
  if (timeEl.tagName.toLowerCase() === 'time') {
    const datetime = timeEl.getAttribute('datetime');
    if (datetime) return datetime;
  }
  const title = timeEl.getAttribute('title');
  if (title && isDateLike(title)) return title.trim();
  const text = getText(timeEl);
  if (text && isDateLike(text)) return text;
  return null;
}

function extractPostUrl(root: Element, id: string | null): string | null {
  const anchors = findOwnAll<HTMLAnchorElement>(root, [
    'a[href*="/status/"]',
    'a[href*="/detail/"]',
    'a[action-type="feed_list_item_date"]',
    'a[href*="weibo.com"]',
    'a[href*="weibo.cn"]',
  ]);
  for (const anchor of anchors) {
    const href = anchor.getAttribute('href');
    if (href && extractWeiboIdFromHref(href)) return toAbsoluteUrl(href);
  }
  if (id) {
    if (location.hostname.includes('m.weibo')) return `https://m.weibo.cn/detail/${id}`;
    return `https://weibo.com/detail/${id}`;
  }
  return null;
}

function removeHoverActionBars(root: Element): void {
  const iconSelector = [
    '[class*="woo-font--retweet"]',
    '[class*="woo-font--comment"]',
    '[class*="woo-font--like"]',
    '[class*="woo-font--share"]',
    '[class*="woo-font--turn"]',
    '[class*="woo-font--chat"]',
    '[class*="woo-font--good"]',
  ].join(',');

  const bars = new Set<Element>();
  for (const icon of Array.from(root.querySelectorAll(iconSelector))) {
    let node = icon.parentElement;
    while (node && node !== root) {
      const iconCount = node.querySelectorAll(iconSelector).length;
      const text = getText(node);
      const actionWords = ['转发', '评论', '赞'].filter((word) => text.includes(word)).length;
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

export const weiboAdapter: SiteAdapter = {
  id: 'weibo',
  defaultWidth: 600,

  defaultWidthFor(environment) {
    // m.weibo.cn cards sit inside ~10px side gutters; actual width is 待实测确认.
    return resolveAdapterDefaultWidth(environment, 600, 375, 20);
  },

  match(url: URL): boolean {
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return (
      host === 'weibo.com' ||
      host === 'www.weibo.com' ||
      host === 'm.weibo.com' ||
      host === 'weibo.cn' ||
      host === 'www.weibo.cn' ||
      host === 'm.weibo.cn'
    );
  },

  isPostRoot(el: Element): boolean {
    return isWeiboPostRoot(el);
  },

  getPostId(root: Element): string | null {
    const postRoot = normalizePostRoot(root);
    const direct =
      postRoot.getAttribute('mid') ??
      postRoot.getAttribute('data-mid') ??
      postRoot.getAttribute('data-oid') ??
      extractActionDataId(postRoot.getAttribute('action-data')) ??
      extractActionDataId(postRoot.getAttribute('data-action-data'));
    if (direct) return direct;

    const nested = findOwn(postRoot, ['[mid]', '[data-mid]', '[action-type="feed_list_item"]']);
    if (nested) {
      const nestedId =
        nested.getAttribute('mid') ??
        nested.getAttribute('data-mid') ??
        extractActionDataId(nested.getAttribute('action-data'));
      if (nestedId) return nestedId;
    }

    const idAttr = postRoot.getAttribute('id') ?? '';
    const idMatch = /^(?:M_|m_)([A-Za-z0-9]+)$/.exec(idAttr);
    if (idMatch?.[1]) return idMatch[1];

    for (const anchor of findOwnAll<HTMLAnchorElement>(postRoot, [
      'a[href*="/status/"]',
      'a[href*="/detail/"]',
      'a[action-type="feed_list_item_date"]',
      'a[action-data]',
    ])) {
      const fromHref = extractWeiboIdFromHref(anchor.getAttribute('href'));
      if (fromHref) return fromHref;
      const fromAction = extractActionDataId(anchor.getAttribute('action-data'));
      if (fromAction) return fromAction;
    }
    return null;
  },

  collectMeta(root: Element): PostMeta {
    const postRoot = normalizePostRoot(root);
    const author = extractAuthor(postRoot);
    const id = this.getPostId(postRoot);
    return {
      id,
      site: 'weibo',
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
      '[class*="qr-code" i]',
    ]);
    removeHoverActionBars(clone);
  },
};
