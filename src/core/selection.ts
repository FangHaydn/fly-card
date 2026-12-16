import type {
  CaptureResult,
  ResolvedTheme,
  SelectedPost,
  Settings,
  SiteAdapter,
} from '../shared/types';
import { capturePost } from './capture';
import { resolveOutputTheme } from './theme';

function releaseCanvas(canvas: HTMLCanvasElement | null): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

export class SelectionStore {
  private entries: SelectedPost[] = [];
  private anonCounter = 0;
  private readonly captureTokens = new WeakMap<SelectedPost, number>();
  private readonly adapter: SiteAdapter;
  private readonly getSettings: () => Settings;
  private readonly onChange: () => void;

  constructor(
    adapter: SiteAdapter,
    getSettings: () => Settings,
    onChange: () => void,
  ) {
    this.adapter = adapter;
    this.getSettings = getSettings;
    this.onChange = onChange;
  }

  getSelected(): readonly SelectedPost[] {
    return this.entries;
  }

  getCount(): number {
    return this.entries.length;
  }

  getFirst(): SelectedPost | null {
    return this.entries[0] ?? null;
  }

  getSelectedRoots(): Element[] {
    return this.entries.map((entry) => entry.root);
  }

  getIndex(root: Element): number | null {
    const index = this.entries.findIndex((entry) => entry.root === root);
    return index >= 0 ? index + 1 : null;
  }

  findEntry(root: Element): SelectedPost | null {
    return this.entries.find((entry) => entry.root === root) ?? null;
  }

  toggle(root: Element): void {
    if (this.findEntry(root)) this.remove(root);
    else this.add(root);
  }

  add(root: Element): SelectedPost {
    const existing = this.findEntry(root);
    if (existing) return existing;

    const id = this.adapter.getPostId(root);
    const key = id ?? `anon-${++this.anonCounter}`;
    const sameKey = this.entries.find((entry) => entry.key === key);
    if (sameKey) {
      sameKey.root = root;
      sameKey.meta = this.adapter.collectMeta(root);
      sameKey.media = this.adapter.getMedia(root);
      if (sameKey.mediaSelection) {
        const valid = new Set(sameKey.media.map((item) => item.index));
        const filtered = sameKey.mediaSelection.filter((index) => valid.has(index));
        sameKey.mediaSelection =
          filtered.length > 0 && filtered.length < sameKey.media.length ? filtered : null;
      }
      this.onChange();
      void this.captureEntry(sameKey);
      return sameKey;
    }

    const settings = this.getSettings();
    const entry: SelectedPost = {
      key,
      root,
      adapter: this.adapter,
      meta: this.adapter.collectMeta(root),
      order: this.entries.length + 1,
      status: 'pending',
      canvas: null,
      error: null,
      width: settings.width,
      scale: settings.scale,
      theme: resolveOutputTheme(settings.theme),
      media: this.adapter.getMedia(root),
      mediaSelection: null,
      capturePromise: null,
    };
    this.entries.push(entry);
    this.onChange();
    void this.captureEntry(entry);
    return entry;
  }

  remove(root: Element): void {
    const index = this.entries.findIndex((entry) => entry.root === root);
    if (index < 0) return;
    const [removed] = this.entries.splice(index, 1);
    if (removed) this.releaseEntry(removed);
    this.renumber();
    this.onChange();
  }

  removeByKey(key: string): void {
    const index = this.entries.findIndex((entry) => entry.key === key);
    if (index < 0) return;
    const [removed] = this.entries.splice(index, 1);
    if (removed) this.releaseEntry(removed);
    this.renumber();
    this.onChange();
  }

  setMediaSelection(key: string, indices: readonly number[]): void {
    const entry = this.entries.find((item) => item.key === key);
    if (!entry) return;
    const valid = new Set(entry.media.map((item) => item.index));
    const unique = Array.from(new Set(indices))
      .filter((index) => valid.has(index))
      .sort((a, b) => a - b);
    // Selecting everything or nothing both mean "show all" so output is never blank.
    entry.mediaSelection =
      unique.length === 0 || unique.length >= entry.media.length ? null : unique;
    this.onChange();
    void this.captureEntry(entry);
  }

  reorder(keys: readonly string[]): void {
    if (this.entries.length < 2) return;
    const byKey = new Map(this.entries.map((entry) => [entry.key, entry]));
    const next: SelectedPost[] = [];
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

  clear(): void {
    if (!this.entries.length) return;
    for (const entry of this.entries) this.releaseEntry(entry);
    this.entries = [];
    this.onChange();
  }

  pruneDisconnected(): number {
    const kept: SelectedPost[] = [];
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

  recaptureAll(): void {
    for (const entry of this.entries) {
      // Detached roots still reflow when cloned into the live staging container,
      // so width changes keep working after X's virtual list recycles the node.
      void this.captureEntry(entry);
    }
    this.onChange();
  }

  async waitForEntry(entry: SelectedPost): Promise<HTMLCanvasElement | null> {
    if (entry.status === 'pending' && entry.capturePromise) {
      await entry.capturePromise;
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (!this.entries.includes(entry)) return null;
      const desiredWidth = this.getSettings().width;
      const desiredScale = this.getSettings().scale;
      const desiredTheme = resolveOutputTheme(this.getSettings().theme);
      const stale =
        entry.width !== desiredWidth ||
        entry.scale !== desiredScale ||
        entry.theme !== desiredTheme;
      if (entry.status === 'ready' && !stale) return entry.canvas;
      if (entry.status === 'pending' && entry.capturePromise) {
        await entry.capturePromise;
        continue;
      }
      if (attempt > 0 && entry.status === 'error') return null;
      await this.captureEntry(entry);
    }
    const finalWidth = this.getSettings().width;
    const finalScale = this.getSettings().scale;
    const finalTheme = resolveOutputTheme(this.getSettings().theme);
    if (
      entry.status !== 'ready' ||
      entry.width !== finalWidth ||
      entry.scale !== finalScale ||
      entry.theme !== finalTheme
    ) {
      return null;
    }
    return entry.canvas;
  }

  private renumber(): void {
    this.entries.forEach((entry, index) => {
      entry.order = index + 1;
    });
  }

  private releaseEntry(entry: SelectedPost): void {
    releaseCanvas(entry.canvas);
    entry.canvas = null;
    entry.capturePromise = null;
  }

  private captureEntry(entry: SelectedPost): Promise<CaptureResult | null> {
    const settings = this.getSettings();
    const width = settings.width;
    const scale = settings.scale;
    const theme = resolveOutputTheme(settings.theme);
    const token = (this.captureTokens.get(entry) ?? 0) + 1;
    this.captureTokens.set(entry, token);
    entry.width = width;
    entry.scale = scale;
    entry.theme = theme;
    entry.status = 'pending';
    entry.error = null;
    this.onChange();

    const promise = capturePost(entry.root, entry.adapter, {
      width,
      scale,
      theme: settings.theme,
      mediaSelection: entry.mediaSelection,
      fallbackEnabled: settings.fallbackEnabled,
    })
      .then((result) => {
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
        entry.status = 'ready';
        entry.error = null;
        this.onChange();
        return result;
      })
      .catch((error: unknown) => {
        if (this.captureTokens.get(entry) !== token || !this.entries.includes(entry)) {
          return null;
        }
        releaseCanvas(entry.canvas);
        entry.canvas = null;
        entry.status = 'error';
        entry.error = error instanceof Error ? error.message : String(error);
        this.onChange();
        return null;
      });

    entry.capturePromise = promise;
    return promise;
  }
}
