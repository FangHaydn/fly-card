import type { RuntimeEnvironment } from './environment';

export type SiteId = 'x' | 'weibo' | 'xiaohongshu' | 'instagram';
export type ExportFormat = 'png' | 'jpeg';
export type ThemePreference = 'auto' | 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export interface PostMeta {
  id: string | null;
  site: SiteId;
  url: string | null;
  authorName: string;
  authorHandle: string;
  authorAvatar: string | null;
  text: string;
  timestamp: string | null;
}

export interface MediaItem {
  type: 'image' | 'video' | 'gif' | 'card';
  url: string;
  thumbnail: string | null;
  alt: string;
  width: number | null;
  height: number | null;
  /** Stable position in the adapter's media query order, used to map back to DOM nodes. */
  index: number;
}

export interface SiteAdapter {
  id: SiteId;
  match(url: URL): boolean;
  defaultWidth: number;
  defaultWidthFor?(environment: RuntimeEnvironment): number;
  isPostRoot(el: Element): boolean;
  getPostId(root: Element): string | null;
  collectMeta(root: Element): PostMeta;
  getMedia(root: Element): MediaItem[];
  /** Media DOM nodes aligned by index with getMedia(root). */
  getMediaElements?(root: Element): Element[];
  sanitizeClone(clone: Node): void;
}

export interface CaptureOptions {
  width: number;
  scale: number;
  theme?: ThemePreference;
  /** Selected media indices; null/undefined or empty means all media. */
  mediaSelection?: readonly number[] | null;
  fallbackEnabled?: boolean;
}

export interface CaptureResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  scale: number;
  theme?: ResolvedTheme;
  meta: PostMeta;
  warnings: string[];
}

export interface SelectedPost {
  key: string;
  root: Element;
  adapter: SiteAdapter;
  meta: PostMeta;
  order: number;
  status: 'pending' | 'ready' | 'error';
  canvas: HTMLCanvasElement | null;
  error: string | null;
  width: number;
  scale: number;
  theme: ResolvedTheme;
  media: MediaItem[];
  mediaSelection: number[] | null;
  capturePromise: Promise<CaptureResult | null> | null;
}

export interface Settings {
  width: number;
  gap: number;
  scale: number;
  format: ExportFormat;
  fallbackEnabled: boolean;
  theme: ThemePreference;
}
