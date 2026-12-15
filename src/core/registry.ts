import type { SiteAdapter } from '../shared/types';
import { instagramAdapter } from '../adapters/instagram';
import { weiboAdapter } from '../adapters/weibo';
import { xComAdapter } from '../adapters/x-com';
import { xiaohongshuAdapter } from '../adapters/xiaohongshu';

export const siteAdapters: readonly SiteAdapter[] = [
  xComAdapter,
  weiboAdapter,
  xiaohongshuAdapter,
  instagramAdapter,
];

export function resolveAdapter(url: URL): SiteAdapter | null {
  for (const adapter of siteAdapters) {
    if (adapter.match(url)) return adapter;
  }
  return null;
}
