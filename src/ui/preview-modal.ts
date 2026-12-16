import { isMobileRuntime } from '../shared/environment';
import type { ThemePreference } from '../shared/types';
import {
  isValidThemePreference,
  THEME_LABELS,
  THEME_OPTIONS,
} from '../core/theme';

export interface PreviewMediaItem {
  index: number;
  type: 'image' | 'video' | 'gif' | 'card';
  thumbnail: string;
  alt: string;
}

export interface PreviewItem {
  key: string;
  order: number;
  title: string;
  subtitle: string;
  status: 'pending' | 'ready' | 'error';
  error: string | null;
  media: readonly PreviewMediaItem[];
  mediaSelection: readonly number[] | null;
}

export interface PreviewModalCallbacks {
  onDelete(key: string): void;
  onReorder(keys: string[]): void;
  onMediaSelectionChange(key: string, indices: number[]): void;
  onThemeChange(theme: ThemePreference): void;
  onSettings(): void;
  onExport(): void;
  onClose(): void;
}

export interface PreviewModalState {
  canvas: HTMLCanvasElement | null;
  items: readonly PreviewItem[];
  width: number;
  gap?: number;
  scale?: number;
  theme: ThemePreference;
  loading: boolean;
  message: string | null;
  isError?: boolean;
}

export interface PreviewModalApi {
  open(): void;
  close(): void;
  isOpen(): boolean;
  update(state: PreviewModalState): void;
  setNotice(text: string, isError?: boolean, action?: PreviewNoticeAction | null): void;
  setBusy(busy: boolean): void;
}

export interface PreviewNoticeAction {
  label: string;
  onClick: () => void;
}

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 4;
const ZOOM_STEP = 1.25;
const NOTICE_DURATION = 4000;

interface DragState {
  pointerId: number;
  item: HTMLLIElement;
  startY: number;
  moved: boolean;
  initialKeys: string[];
}

function createButton(label: string, title: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'fc-btn';
  button.textContent = label;
  button.title = title;
  return button;
}

export function createPreviewModal(
  container: HTMLElement,
  callbacks: PreviewModalCallbacks,
): PreviewModalApi {
  const modal = document.createElement('div');
  modal.className = 'fc-modal';
  modal.setAttribute('data-fly-card-preview', '');
  modal.hidden = true;

  const panel = document.createElement('div');
  panel.className = 'fc-modal-panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', '帖子预览');

  const header = document.createElement('div');
  header.className = 'fc-modal-header';

  const heading = document.createElement('div');
  heading.className = 'fc-modal-heading';

  const title = document.createElement('span');
  title.className = 'fc-modal-title';
  title.textContent = '预览';

  const meta = document.createElement('span');
  meta.className = 'fc-modal-meta';

  heading.append(title, meta);

  const actions = document.createElement('div');
  actions.className = 'fc-modal-actions';

  const itemsBtn = createButton('条目 (0)', '显示或隐藏条目列表');
  itemsBtn.classList.add('fc-modal-items-btn');
  itemsBtn.setAttribute('aria-expanded', 'false');
  const settingsBtn = createButton('设置', '修改输出与导出设置');
  const exportBtn = createButton('导出', '导出拼接后的 PNG');
  const closeBtn = createButton('关闭', '关闭预览');
  actions.append(itemsBtn, settingsBtn, exportBtn, closeBtn);

  header.append(heading, actions);

  const content = document.createElement('div');
  content.className = 'fc-modal-content';

  const stage = document.createElement('div');
  stage.className = 'fc-modal-stage';

  const zoomBar = document.createElement('div');
  zoomBar.className = 'fc-modal-zoom';

  const zoomOutBtn = createButton('−', '缩小');
  const fitBtn = createButton('适应宽度', '按窗口宽度适应显示');
  const hundredBtn = createButton('100%', '按图片像素 1:1 显示');
  const zoomInBtn = createButton('+', '放大');
  const zoomValue = document.createElement('span');
  zoomValue.className = 'fc-zoom-value';
  zoomValue.textContent = '—';
  const themeLabel = document.createElement('label');
  themeLabel.className = 'fc-modal-theme-label';
  themeLabel.htmlFor = 'fc-preview-theme-select';
  themeLabel.textContent = '主题';
  const themeSelect = document.createElement('select');
  themeSelect.id = 'fc-preview-theme-select';
  themeSelect.className = 'fc-input fc-modal-theme';
  themeSelect.setAttribute('aria-label', '主题');
  for (const { value, label } of THEME_OPTIONS) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    themeSelect.appendChild(option);
  }
  const zoomHint = document.createElement('span');
  zoomHint.className = 'fc-zoom-hint';
  zoomHint.textContent = 'Ctrl + 滚轮缩放';

  zoomBar.append(
    zoomOutBtn,
    fitBtn,
    hundredBtn,
    zoomInBtn,
    zoomValue,
    themeLabel,
    themeSelect,
    zoomHint,
  );

  const stageBody = document.createElement('div');
  stageBody.className = 'fc-modal-stage-body';

  const viewport = document.createElement('div');
  viewport.className = 'fc-modal-viewport';

  const emptyEl = document.createElement('div');
  emptyEl.className = 'fc-modal-empty';
  emptyEl.textContent = '暂无可预览内容';

  const loadingEl = document.createElement('div');
  loadingEl.className = 'fc-modal-loading';
  loadingEl.hidden = true;

  stageBody.append(viewport, loadingEl);

  const statusEl = document.createElement('div');
  statusEl.className = 'fc-modal-status';
  statusEl.hidden = true;
  const statusText = document.createElement('span');
  statusText.className = 'fc-modal-status-text';
  const statusAction = document.createElement('button');
  statusAction.type = 'button';
  statusAction.className = 'fc-btn fc-modal-status-action';
  statusAction.hidden = true;
  statusEl.append(statusText, statusAction);

  stage.append(zoomBar, stageBody, statusEl);

  const sidebar = document.createElement('div');
  sidebar.className = 'fc-modal-sidebar';

  const sidebarHeader = document.createElement('div');
  sidebarHeader.className = 'fc-sidebar-header';
  const sidebarTitle = document.createElement('span');
  sidebarTitle.textContent = '条目顺序（拖拽排序）';
  const sidebarCloseBtn = createButton('关闭', '关闭条目列表');
  sidebarCloseBtn.classList.add('fc-sidebar-close');
  sidebarHeader.append(sidebarTitle, sidebarCloseBtn);

  const list = document.createElement('ul');
  list.className = 'fc-item-list';

  sidebar.append(sidebarHeader, list);
  const sidebarBackdrop = document.createElement('div');
  sidebarBackdrop.className = 'fc-sidebar-backdrop';
  sidebarBackdrop.hidden = true;
  content.append(stage, sidebarBackdrop, sidebar);
  panel.append(header, content);
  modal.appendChild(panel);
  container.appendChild(modal);

  let displayedCanvas: HTMLCanvasElement | null = null;
  let zoomMode: 'fit' | number = 'fit';
  let currentScale = 1;
  let dragState: DragState | null = null;
  let noticeTimer: number | null = null;
  let noticeText = '';
  let sidebarOpen = false;
  let statusActionHandler: (() => void) | null = null;

  const clampZoom = (value: number): number =>
    Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));

  const setStatusText = (
    text: string,
    isError = false,
    action: PreviewNoticeAction | null = null,
  ): void => {
    statusEl.hidden = !text;
    statusText.textContent = text;
    statusEl.classList.toggle('is-error', isError);
    statusActionHandler = action?.onClick ?? null;
    statusAction.hidden = !action;
    statusAction.textContent = action?.label ?? '';
  };

  statusAction.addEventListener('click', (event) => {
    event.stopPropagation();
    statusActionHandler?.();
  });

  const setSidebarOpen = (open: boolean): void => {
    sidebarOpen = open;
    sidebar.classList.toggle('is-open', open);
    sidebarBackdrop.hidden = !open;
    itemsBtn.setAttribute('aria-expanded', String(open));
  };

  const applyZoom = (): void => {
    if (!displayedCanvas) {
      zoomValue.textContent = '—';
      zoomOutBtn.disabled = true;
      zoomInBtn.disabled = true;
      fitBtn.disabled = true;
      hundredBtn.disabled = true;
      fitBtn.classList.remove('is-active');
      hundredBtn.classList.remove('is-active');
      return;
    }

    zoomOutBtn.disabled = false;
    zoomInBtn.disabled = false;
    fitBtn.disabled = false;
    hundredBtn.disabled = false;

    const naturalWidth = Math.max(1, displayedCanvas.width);
    let scale: number;
    if (zoomMode === 'fit') {
      const available = Math.max(120, viewport.clientWidth - 24);
      scale = clampZoom(Math.min(1, available / naturalWidth));
    } else {
      scale = clampZoom(zoomMode);
    }
    currentScale = scale;
    displayedCanvas.style.width = `${naturalWidth * scale}px`;
    displayedCanvas.style.height = 'auto';
    zoomValue.textContent = `${Math.round(scale * 100)}%`;
    fitBtn.classList.toggle('is-active', zoomMode === 'fit');
    hundredBtn.classList.toggle('is-active', zoomMode === 1);
    zoomOutBtn.disabled = scale <= MIN_ZOOM;
    zoomInBtn.disabled = scale >= MAX_ZOOM;
  };

  const stepZoom = (factor: number): void => {
    if (!displayedCanvas) return;
    const base = zoomMode === 'fit' ? currentScale : zoomMode;
    zoomMode = clampZoom(base * factor);
    applyZoom();
  };

  const listItems = (): HTMLLIElement[] =>
    Array.from(list.querySelectorAll<HTMLLIElement>('li.fc-item'));

  const renumberLocalItems = (): void => {
    listItems().forEach((item, index) => {
      const badge = item.querySelector<HTMLElement>('.fc-item-order');
      if (badge) badge.textContent = String(index + 1);
    });
  };

  const stopDrag = (): void => {
    if (!dragState) return;
    dragState.item.classList.remove('is-dragging');
    window.removeEventListener('pointermove', onDragMove, true);
    window.removeEventListener('pointerup', onDragEnd, true);
    window.removeEventListener('pointercancel', onDragEnd, true);
    window.removeEventListener('blur', onDragEnd, true);
    dragState = null;
  };

  const onDragMove = (event: PointerEvent): void => {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    event.preventDefault();
    if (!dragState.moved && Math.abs(event.clientY - dragState.startY) < 4) return;
    dragState.moved = true;

    const siblings = listItems().filter((item) => item !== dragState!.item);
    let placed = false;
    for (const sibling of siblings) {
      const rect = sibling.getBoundingClientRect();
      if (event.clientY < rect.top + rect.height / 2) {
        if (dragState.item.nextElementSibling !== sibling) {
          list.insertBefore(dragState.item, sibling);
        }
        placed = true;
        break;
      }
    }
    if (!placed) list.appendChild(dragState.item);
    renumberLocalItems();
  };

  const onDragEnd = (event: Event): void => {
    if (!dragState) return;
    if (event instanceof PointerEvent && event.pointerId !== dragState.pointerId) return;
    const state = dragState;
    stopDrag();
    if (!state.moved) return;
    const keys = listItems()
      .map((item) => item.dataset.key ?? '')
      .filter(Boolean);
    if (keys.length && keys.join('|') !== state.initialKeys.join('|')) {
      callbacks.onReorder(keys);
    }
  };

  const beginDrag = (event: PointerEvent, item: HTMLLIElement): void => {
    if (event.button !== 0 || dragState) return;
    if (
      event.target instanceof Element &&
      event.target.closest('button, input, label, .fc-media-section')
    ) {
      return;
    }
    if (
      isMobileRuntime() &&
      !(event.target instanceof Element && event.target.closest('.fc-item-handle'))
    ) {
      return;
    }
    dragState = {
      pointerId: event.pointerId,
      item,
      startY: event.clientY,
      moved: false,
      initialKeys: listItems().map((el) => el.dataset.key ?? '').filter(Boolean),
    };
    item.classList.add('is-dragging');
    window.addEventListener('pointermove', onDragMove, true);
    window.addEventListener('pointerup', onDragEnd, true);
    window.addEventListener('pointercancel', onDragEnd, true);
    window.addEventListener('blur', onDragEnd, true);
    event.preventDefault();
  };

  const renderItems = (items: readonly PreviewItem[]): void => {
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('li');
      empty.className = 'fc-empty';
      empty.textContent = '暂无已选帖子';
      list.appendChild(empty);
      return;
    }

    items.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = 'fc-item';
      li.dataset.key = item.key;
      li.title = '拖拽调整拼接顺序';

      const row = document.createElement('div');
      row.className = 'fc-item-row';

      const handle = document.createElement('span');
      handle.className = 'fc-item-handle';
      handle.textContent = '≡';
      handle.setAttribute('aria-hidden', 'true');

      const order = document.createElement('span');
      order.className = 'fc-item-order';
      order.textContent = String(index + 1);

      const main = document.createElement('div');
      main.className = 'fc-item-main';

      const itemTitle = document.createElement('div');
      itemTitle.className = 'fc-item-title';
      itemTitle.textContent = item.title;

      const subtitle = document.createElement('div');
      subtitle.className = 'fc-item-sub';
      if (item.status === 'error') {
        subtitle.classList.add('is-error');
        subtitle.textContent = `渲染失败：${item.error ?? '未知错误'}`;
      } else if (item.status === 'pending') {
        subtitle.textContent = '渲染中…';
      } else {
        subtitle.textContent = item.subtitle;
      }
      main.append(itemTitle, subtitle);

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'fc-item-delete';
      deleteBtn.textContent = '删除';
      deleteBtn.title = '从选中列表移除';
      deleteBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        callbacks.onDelete(item.key);
      });

      row.append(handle, order, main, deleteBtn);
      li.appendChild(row);

      if (item.media.length > 1) {
        const mediaSection = document.createElement('div');
        mediaSection.className = 'fc-media-section';

        const selectedSet =
          item.mediaSelection === null ? null : new Set(item.mediaSelection);
        const checkedCount = selectedSet
          ? item.media.filter((media) => selectedSet.has(media.index)).length
          : item.media.length;

        const mediaHead = document.createElement('div');
        mediaHead.className = 'fc-media-head';
        mediaHead.textContent = `媒体筛选（已选 ${checkedCount}/${item.media.length}）`;

        const grid = document.createElement('div');
        grid.className = 'fc-media-grid';

        item.media.forEach((media) => {
          const checked = selectedSet === null || selectedSet.has(media.index);
          const label = document.createElement('label');
          label.className = `fc-media-thumb${checked ? ' is-selected' : ' is-unselected'}`;
          label.title = media.alt || `媒体 ${media.index + 1}`;

          const input = document.createElement('input');
          input.type = 'checkbox';
          input.dataset.mediaIndex = String(media.index);
          input.checked = checked;
          input.setAttribute('aria-label', `媒体 ${media.index + 1}`);

          const img = document.createElement('img');
          img.loading = 'lazy';
          img.alt = media.alt || `媒体 ${media.index + 1}`;
          img.src = media.thumbnail;

          label.append(input, img);

          if (media.type !== 'image') {
            const badge = document.createElement('span');
            badge.className = 'fc-media-type';
            badge.textContent =
              media.type === 'video' ? '视频' : media.type === 'gif' ? 'GIF' : '卡片';
            label.appendChild(badge);
          }

          input.addEventListener('change', () => {
            const indices = Array.from(
              grid.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
            )
              .filter((el) => el.checked)
              .map((el) => Number(el.dataset.mediaIndex))
              .filter((value) => Number.isFinite(value));
            callbacks.onMediaSelectionChange(item.key, indices);
          });

          grid.appendChild(label);
        });

        mediaSection.append(mediaHead, grid);
        li.appendChild(mediaSection);
      }

      li.addEventListener('pointerdown', (event) => beginDrag(event, li));
      list.appendChild(li);
    });
  };

  const update = (state: PreviewModalState): void => {
    renderItems(state.items);
    const count = state.items.length;
    itemsBtn.textContent = `条目 (${count})`;
    themeSelect.value = state.theme;
    const metaParts = [`${count} 条`, `宽度 ${state.width}px`];
    metaParts.push(`主题 ${THEME_LABELS[state.theme]}`);
    if (state.gap !== undefined) metaParts.push(`间距 ${state.gap}px`);
    if (state.scale !== undefined) metaParts.push(`倍率 ${state.scale}×`);
    if (state.canvas) metaParts.push(`${state.canvas.width}×${state.canvas.height}px`);
    meta.textContent = metaParts.join(' · ');

    if (state.canvas) {
      if (displayedCanvas !== state.canvas) {
        displayedCanvas = state.canvas;
        displayedCanvas.classList.add('fc-preview-canvas');
        viewport.replaceChildren(displayedCanvas);
      }
      applyZoom();
    } else {
      displayedCanvas = null;
      viewport.replaceChildren(emptyEl);
      emptyEl.textContent = state.loading ? '正在渲染…' : '暂无可预览内容';
      applyZoom();
    }

    loadingEl.hidden = !(state.loading && displayedCanvas);
    loadingEl.textContent = state.loading ? (state.message ?? '正在渲染…') : '';

    if (noticeTimer !== null) {
      window.clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    noticeText = '';
    if (state.loading) {
      setStatusText(state.message ?? '正在渲染…', false);
    } else if (state.message) {
      setStatusText(state.message, Boolean(state.isError));
    } else {
      setStatusText('');
    }
  };

  const close = (): void => {
    if (modal.hidden) return;
    stopDrag();
    modal.hidden = true;
    setSidebarOpen(false);
    displayedCanvas = null;
    viewport.replaceChildren(emptyEl);
    renderItems([]);
    setStatusText('');
    if (noticeTimer !== null) {
      window.clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    zoomMode = 'fit';
    callbacks.onClose();
  };

  settingsBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    callbacks.onSettings();
  });
  themeSelect.addEventListener('change', (event) => {
    event.stopPropagation();
    if (isValidThemePreference(themeSelect.value)) {
      callbacks.onThemeChange(themeSelect.value);
    }
  });
  exportBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    callbacks.onExport();
  });
  closeBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    close();
  });
  itemsBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    setSidebarOpen(!sidebarOpen);
  });
  sidebarCloseBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    setSidebarOpen(false);
  });
  sidebarBackdrop.addEventListener('click', (event) => {
    event.stopPropagation();
    setSidebarOpen(false);
  });
  modal.addEventListener('click', (event) => {
    event.stopPropagation();
    if (event.target === modal) close();
  });
  for (const type of ['pointerdown', 'mousedown', 'auxclick', 'dblclick'] as const) {
    modal.addEventListener(type, (event) => event.stopPropagation());
  }
  modal.addEventListener('wheel', (event) => event.stopPropagation(), { passive: true });

  zoomOutBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    stepZoom(1 / ZOOM_STEP);
  });
  zoomInBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    stepZoom(ZOOM_STEP);
  });
  fitBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    zoomMode = 'fit';
    applyZoom();
  });
  hundredBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    zoomMode = 1;
    applyZoom();
  });
  viewport.addEventListener(
    'wheel',
    (event) => {
      if (!displayedCanvas || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      stepZoom(event.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP);
    },
    { passive: false },
  );
  window.addEventListener('resize', () => {
    if (!modal.hidden) applyZoom();
  });

  return {
    open(): void {
      modal.hidden = false;
      setSidebarOpen(false);
      viewport.scrollTop = 0;
      viewport.scrollLeft = 0;
      applyZoom();
    },
    close,
    isOpen(): boolean {
      return !modal.hidden;
    },
    update,
    setNotice(
      text: string,
      isError = false,
      action: PreviewNoticeAction | null = null,
    ): void {
      if (noticeTimer !== null) {
        window.clearTimeout(noticeTimer);
        noticeTimer = null;
      }
      noticeText = text;
      setStatusText(text, isError, action);
      if (!text || action) return;
      noticeTimer = window.setTimeout(() => {
        noticeTimer = null;
        if (noticeText === text) setStatusText('');
      }, NOTICE_DURATION);
    },
    setBusy(busy: boolean): void {
      exportBtn.disabled = busy;
      exportBtn.textContent = busy ? '导出中…' : '导出';
    },
  };
}
