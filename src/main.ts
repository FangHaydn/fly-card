import { composePosts, exportCanvas, openUrlInNewTab } from './core/compositor';
import { resolveAdapter } from './core/registry';
import { SelectionController } from './core/selector';
import { SelectionStore } from './core/selection';
import { loadSettings, saveSettings } from './core/settings';
import { resolveOutputTheme, THEME_LABELS } from './core/theme';
import { isMobileRuntime, watchRuntimeEnvironment } from './shared/environment';
import type { ExportFormat, ResolvedTheme, SelectedPost } from './shared/types';
import {
  createPreviewModal,
  type PreviewItem,
  type PreviewModalApi,
} from './ui/preview-modal';
import { SelectionOverlay } from './ui/selection-overlay';
import { createSettingsPanel, type SettingsPanelApi } from './ui/settings-panel';
import { createUiRoot } from './ui/shadow-root';
import { createToolbar, type ToolbarApi } from './ui/toolbar';

const HOST_ID = 'fly-card-host';

interface PreparedComposition {
  canvases: HTMLCanvasElement[];
  entries: SelectedPost[];
  failed: Array<{ entry: SelectedPost; error: string }>;
  width: number;
  scale: number;
  theme: ResolvedTheme;
}

function formatLocalDateTimestamp(date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  const datePart = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
  const timePart = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${datePart}-${timePart}`;
}

function buildExportFilename(format: ExportFormat): string {
  const extension = format === 'jpeg' ? 'jpg' : 'png';
  return `FLY_CARD-${formatLocalDateTimestamp()}.${extension}`;
}

function bootstrap(): void {
  if (document.getElementById(HOST_ID)) return;

  let currentUrl: URL;
  try {
    currentUrl = new URL(location.href);
  } catch {
    return;
  }
  const adapter = resolveAdapter(currentUrl);
  if (!adapter) return;

  const ui = createUiRoot();
  const overlay = new SelectionOverlay(ui.overlayLayer);
  let settings = loadSettings(adapter);
  let closed = false;
  let urlTimer: number | null = null;
  let statusTimer: number | null = null;
  let stopEnvironmentWatch: (() => void) | null = null;
  let fallbackDownloadUrl: string | null = null;
  let themeObserver: MutationObserver | null = null;
  let systemThemeMedia: MediaQueryList | null = null;
  let lastOutputTheme: ResolvedTheme = resolveOutputTheme(settings.theme);

  let toolbar: ToolbarApi;
  let settingsPanel: SettingsPanelApi;
  let previewModal: PreviewModalApi;
  let controller: SelectionController;
  let store: SelectionStore;
  let previewRenderToken = 0;
  let previewCanvas: HTMLCanvasElement | null = null;

  const setStatus = (text: string, isError = false): void => {
    if (statusTimer !== null) {
      window.clearTimeout(statusTimer);
      statusTimer = null;
    }
    toolbar.setStatus(text, isError);
    if (text && !isError) {
      statusTimer = window.setTimeout(() => {
        toolbar.setStatus('', false);
        statusTimer = null;
      }, 4000);
    }
  };

  const releasePreviewCanvas = (): void => {
    if (!previewCanvas) return;
    previewCanvas.width = 0;
    previewCanvas.height = 0;
    previewCanvas = null;
  };

  const releaseFallbackDownloadUrl = (): void => {
    if (!fallbackDownloadUrl) return;
    URL.revokeObjectURL(fallbackDownloadUrl);
    fallbackDownloadUrl = null;
  };

  const updateSelectionStatus = (): void => {
    const entries = store.getSelected();
    const errorEntries = entries.filter((entry) => entry.status === 'error');
    if (errorEntries.length) {
      const first = errorEntries[0];
      if (first) {
        const suffix = errorEntries.length > 1 ? `（共 ${errorEntries.length} 条失败）` : '';
        setStatus(`渲染失败 #${first.order}：${first.error ?? '未知错误'}${suffix}`, true);
      }
      return;
    }
    const pending = entries.find((entry) => entry.status === 'pending');
    if (pending) {
      setStatus(`正在渲染 #${pending.order}…`);
      return;
    }
    if (!entries.length) {
      setStatus('');
      return;
    }
    setStatus(`已渲染 ${entries.length} 条，可预览或导出`);
  };

  store = new SelectionStore(
    adapter,
    () => settings,
    () => {
      toolbar.setCount(store.getCount());
      controller.refresh();
      updateSelectionStatus();
    },
  );

  controller = new SelectionController(adapter, overlay, ui.host, {
    getIndex: (root) => store.getIndex(root),
    getSelectedRoots: () => store.getSelectedRoots(),
    onToggle: (root) => {
      store.toggle(root);
    },
  });

  function buildPreviewItems(): PreviewItem[] {
    return store.getSelected().map((entry) => {
      const title = entry.meta.authorName || entry.meta.authorHandle || '帖子';
      const subtitleParts = [
        entry.meta.authorHandle,
        entry.meta.id ? `#${entry.meta.id}` : '',
      ].filter(Boolean);
      return {
        key: entry.key,
        order: entry.order,
        title,
        subtitle: subtitleParts.join(' · ') || `帖子 ${entry.order}`,
        status: entry.status,
        error: entry.error,
        media: entry.media.map((media) => ({
          index: media.index,
          type: media.type,
          thumbnail: media.thumbnail ?? media.url,
          alt: media.alt,
        })),
        mediaSelection: entry.mediaSelection,
      };
    });
  }

  async function prepareComposition(): Promise<PreparedComposition | { error: string }> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const entries = [...store.getSelected()];
      if (!entries.length) return { error: '请先选择帖子' };
      const results = await Promise.all(entries.map((entry) => store.waitForEntry(entry)));
      const current = new Set(store.getSelected());
      const ready: Array<{ entry: SelectedPost; canvas: HTMLCanvasElement }> = [];
      const failed: Array<{ entry: SelectedPost; error: string }> = [];
      results.forEach((canvas, index) => {
        const entry = entries[index];
        if (!entry || !current.has(entry)) return;
        if (canvas) ready.push({ entry, canvas });
        else failed.push({ entry, error: entry.error ?? '渲染失败' });
      });
      if (!ready.length) {
        return { error: failed[0]?.error ?? '渲染失败' };
      }
      const width = settings.width;
      const scale = settings.scale;
      const theme = resolveOutputTheme(settings.theme);
      const considered = [
        ...ready.map((item) => item.entry),
        ...failed.map((item) => item.entry),
      ];
      if (
        considered.every(
          (entry) => entry.width === width && entry.scale === scale && entry.theme === theme,
        )
      ) {
        return {
          canvases: ready.map((item) => item.canvas),
          entries: ready.map((item) => item.entry),
          failed,
          width,
          scale,
          theme,
        };
      }
    }
    return { error: '渲染结果与当前设置不一致，请重试' };
  }

  async function refreshPreview(): Promise<void> {
    const token = ++previewRenderToken;
    const items = buildPreviewItems();
    if (!items.length) {
      releasePreviewCanvas();
      previewModal.update({
        canvas: null,
        items,
        width: settings.width,
        gap: settings.gap,
        scale: settings.scale,
        theme: settings.theme,
        loading: false,
        message: '暂无已选帖子',
      });
      return;
    }
    previewModal.update({
      canvas: previewCanvas,
      items,
      width: settings.width,
      gap: settings.gap,
      scale: settings.scale,
      theme: settings.theme,
      loading: true,
      message: `正在按 ${settings.width}px · ${settings.scale}× · ${THEME_LABELS[settings.theme]}渲染 ${items.length} 条帖子…`,
    });

    const prepared = await prepareComposition();
    if (token !== previewRenderToken || !previewModal.isOpen()) return;
    if ('error' in prepared) {
      releasePreviewCanvas();
      previewModal.update({
        canvas: null,
        items: buildPreviewItems(),
        width: settings.width,
        gap: settings.gap,
        scale: settings.scale,
        theme: settings.theme,
        loading: false,
        message: `渲染失败：${prepared.error}`,
        isError: true,
      });
      return;
    }

    try {
      const composed = composePosts(prepared.canvases, {
        width: prepared.width,
        scale: prepared.scale,
        gap: settings.gap,
        theme: prepared.theme,
      });
      const previous = previewCanvas;
      previewCanvas = composed;
      const failedMessage = prepared.failed.length
        ? `${prepared.failed.length} 条渲染失败已跳过：${prepared.failed[0]?.error ?? '未知错误'}`
        : null;
      previewModal.update({
        canvas: composed,
        items: buildPreviewItems(),
        width: prepared.width,
        gap: settings.gap,
        scale: prepared.scale,
        theme: settings.theme,
        loading: false,
        message: failedMessage,
        isError: Boolean(failedMessage),
      });
      if (previous && previous !== composed) {
        previous.width = 0;
        previous.height = 0;
      }
    } catch (error) {
      releasePreviewCanvas();
      previewModal.update({
        canvas: null,
        items: buildPreviewItems(),
        width: settings.width,
        gap: settings.gap,
        scale: settings.scale,
        theme: settings.theme,
        loading: false,
        message: `拼接失败：${error instanceof Error ? error.message : String(error)}`,
        isError: true,
      });
    }
  }

  function handlePreview(): void {
    if (!store.getCount()) {
      setStatus('请先选择帖子', true);
      return;
    }
    releaseFallbackDownloadUrl();
    releasePreviewCanvas();
    previewModal.open();
    setStatus('');
    void refreshPreview();
  }

  async function handleExport(): Promise<void> {
    if (!store.getCount()) {
      setStatus('请先选择帖子', true);
      previewModal.setNotice('请先选择帖子', true);
      return;
    }
    toolbar.setBusy(true);
    previewModal.setBusy(true);
    previewModal.setNotice('正在导出…');
    releaseFallbackDownloadUrl();
    let composed: HTMLCanvasElement | null = null;
    try {
      const prepared = await prepareComposition();
      if ('error' in prepared) {
        const message = `渲染失败：${prepared.error}`;
        setStatus(message, true);
        previewModal.setNotice(message, true);
        return;
      }
      composed = composePosts(prepared.canvases, {
        width: prepared.width,
        scale: prepared.scale,
        gap: settings.gap,
        theme: prepared.theme,
      });
      const count = prepared.entries.length;
      const filename = buildExportFilename(settings.format);
      const result = await exportCanvas(composed, filename, settings.format);
      if (result.downloadInitiated) {
        const failedNote = prepared.failed.length
          ? `，${prepared.failed.length} 条失败已跳过`
          : '';
        const message = `已导出 ${count} 条（${prepared.width}px${
          settings.scale !== 1 ? ` @${settings.scale}x` : ''
        }）${failedNote}`;
        setStatus(message, prepared.failed.length > 0);
        previewModal.setNotice(message, prepared.failed.length > 0);
      } else {
        const url = URL.createObjectURL(result.blob);
        fallbackDownloadUrl = url;
        if (!previewModal.isOpen()) {
          releasePreviewCanvas();
          previewModal.open();
          await refreshPreview();
        }
        const notice = '当前浏览器不支持直接下载，请点击“在新标签页打开图片”';
        setStatus(notice, true);
        previewModal.setNotice(notice, true, {
          label: '在新标签页打开图片',
          onClick: () => {
            if (!fallbackDownloadUrl || fallbackDownloadUrl !== url) return;
            if (!openUrlInNewTab(url)) {
              previewModal.setNotice('浏览器拦截了新标签页，请允许弹窗后重试', true);
            }
          },
        });
      }
    } catch (error) {
      const message = `导出失败：${error instanceof Error ? error.message : String(error)}`;
      setStatus(message, true);
      previewModal.setNotice(message, true);
    } finally {
      if (composed) {
        composed.width = 0;
        composed.height = 0;
        composed = null;
      }
      toolbar.setBusy(false);
      previewModal.setBusy(false);
    }
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    if (settingsPanel.isOpen()) {
      event.preventDefault();
      event.stopPropagation();
      settingsPanel.close();
      return;
    }
    if (previewModal.isOpen()) {
      event.preventDefault();
      event.stopPropagation();
      previewModal.close();
      return;
    }
    if (controller.isActive()) {
      event.preventDefault();
      event.stopPropagation();
      controller.setActive(false);
      toolbar.setSelecting(false);
      ui.setHint(false);
    }
  }

  function handleClose(): void {
    closed = true;
    stopEnvironmentWatch?.();
    stopEnvironmentWatch = null;
    themeObserver?.disconnect();
    themeObserver = null;
    systemThemeMedia?.removeEventListener?.('change', syncThemeFromEnvironment);
    systemThemeMedia = null;
    controller.setActive(false);
    releasePreviewCanvas();
    releaseFallbackDownloadUrl();
    store.clear();
    previewModal.close();
    settingsPanel.close();
    ui.setHint(false);
    ui.destroy();
    if (urlTimer !== null) {
      window.clearInterval(urlTimer);
      urlTimer = null;
    }
    if (statusTimer !== null) {
      window.clearTimeout(statusTimer);
      statusTimer = null;
    }
    document.removeEventListener('keydown', handleKeydown, true);
  }

  toolbar = createToolbar(ui.toolbarContainer, ui.statusContainer, {
    onToggleSelect: () => {
      const next = !controller.isActive();
      controller.setActive(next);
      toolbar.setSelecting(next);
      ui.setHint(
        next,
        isMobileRuntime()
          ? '选择模式：点击帖子选中，再次点击取消'
          : '选择模式：点击帖子选中，再次点击取消；按 Esc 退出',
      );
      if (next) setStatus('');
    },
    onPreview: () => {
      void handlePreview();
    },
    onExport: () => {
      void handleExport();
    },
    onClear: () => {
      if (!store.getCount()) {
        setStatus('暂无已选帖子');
        return;
      }
      store.clear();
      releaseFallbackDownloadUrl();
      releasePreviewCanvas();
      if (previewModal.isOpen()) void refreshPreview();
      setStatus('已清空选中条目');
    },
    onSettings: () => {
      settingsPanel.open(settings);
    },
    onClose: handleClose,
  });

  settingsPanel = createSettingsPanel(ui.panelContainer, adapter, (next) => {
    const previous = settings;
    settings = next;
    saveSettings(adapter, settings);
    const nextOutputTheme = resolveOutputTheme(settings.theme);
    const outputThemeChanged = nextOutputTheme !== lastOutputTheme;
    const needsRecapture =
      previous.width !== settings.width ||
      previous.scale !== settings.scale ||
      previous.fallbackEnabled !== settings.fallbackEnabled ||
      previous.theme !== settings.theme ||
      outputThemeChanged;
    lastOutputTheme = nextOutputTheme;
    if (needsRecapture) store.recaptureAll();
    setStatus(
      `设置已更新：${settings.width}px · 间距 ${settings.gap}px · ${settings.scale}× · ${settings.format.toUpperCase()} · ${THEME_LABELS[settings.theme]}`,
    );
    if (previewModal.isOpen()) void refreshPreview();
  });

  function syncThemeFromEnvironment(): void {
    if (closed) return;
    const next = resolveOutputTheme(settings.theme);
    if (next === lastOutputTheme) return;
    lastOutputTheme = next;
    if (!store.getCount()) return;
    store.recaptureAll();
    setStatus(
      `主题已切换为「${next === 'dark' ? '深色' : '浅色'}」，正在重新渲染…`,
    );
    if (previewModal.isOpen()) void refreshPreview();
  }

  previewModal = createPreviewModal(ui.panelContainer, {
    onDelete: (key) => {
      store.removeByKey(key);
      if (previewModal.isOpen()) void refreshPreview();
    },
    onReorder: (keys) => {
      store.reorder(keys);
      if (previewModal.isOpen()) void refreshPreview();
    },
    onMediaSelectionChange: (key, indices) => {
      store.setMediaSelection(key, indices);
      if (previewModal.isOpen()) void refreshPreview();
    },
    onThemeChange: (theme) => {
      if (settings.theme === theme) return;
      settings = { ...settings, theme };
      saveSettings(adapter, settings);
      lastOutputTheme = resolveOutputTheme(settings.theme);
      store.recaptureAll();
      setStatus(`主题已切换为「${THEME_LABELS[theme]}」，正在重新渲染…`);
      if (previewModal.isOpen()) void refreshPreview();
    },
    onSettings: () => {
      settingsPanel.open(settings);
    },
    onExport: () => {
      void handleExport();
    },
    onClose: () => {
      previewRenderToken += 1;
      releaseFallbackDownloadUrl();
      releasePreviewCanvas();
      settingsPanel.close();
    },
  });

  document.addEventListener('keydown', handleKeydown, true);
  stopEnvironmentWatch = watchRuntimeEnvironment((environment) => {
    ui.setMobile(environment.mobile);
    controller.refresh();
  });
  if (typeof window.matchMedia === 'function') {
    systemThemeMedia = window.matchMedia('(prefers-color-scheme: dark)');
    systemThemeMedia.addEventListener?.('change', syncThemeFromEnvironment);
  }
  if (typeof MutationObserver === 'function') {
    themeObserver = new MutationObserver(syncThemeFromEnvironment);
    const options: MutationObserverInit = {
      attributes: true,
      attributeFilter: ['class', 'data-theme', 'data-color-scheme', 'data-mode', 'style'],
    };
    themeObserver.observe(document.documentElement, options);
    if (document.body) themeObserver.observe(document.body, options);
  }

  let lastHref = location.href;
  urlTimer = window.setInterval(() => {
    if (closed) return;
    if (location.href === lastHref) return;
    lastHref = location.href;
    controller.setActive(false);
    toolbar.setSelecting(false);
    ui.setHint(false);
    settingsPanel.close();
    releaseFallbackDownloadUrl();
    const removed = store.pruneDisconnected();
    if (previewModal.isOpen()) void refreshPreview();
    if (removed > 0) {
      const remaining = store.getCount();
      setStatus(
        `路由已切换，已清理 ${removed} 条失效条目${remaining ? `，保留 ${remaining} 条` : ''}`,
      );
    } else {
      setStatus('路由已切换');
    }
  }, 1000);

  toolbar.setCount(0);
  toolbar.setSelecting(false);
  ui.setHint(false);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
