import type {
  ExportFormat,
  Settings,
  SiteAdapter,
  ThemePreference,
} from '../shared/types';
import {
  MAX_GAP,
  MAX_SCALE,
  MAX_OUTPUT_WIDTH,
  MIN_GAP,
  MIN_SCALE,
  MIN_OUTPUT_WIDTH,
  getAdapterDefaultWidth,
  isValidGap,
  isValidScale,
  isValidWidth,
} from '../core/settings';
import { isValidThemePreference, THEME_OPTIONS } from '../core/theme';

export interface SettingsPanelApi {
  open(settings: Settings): void;
  close(): void;
  isOpen(): boolean;
}

function createField(
  id: string,
  labelText: string,
  control: HTMLElement,
  hintText: string,
): HTMLDivElement {
  const field = document.createElement('div');
  field.className = 'fc-field';
  const label = document.createElement('label');
  label.htmlFor = id;
  label.textContent = labelText;
  const hint = document.createElement('div');
  hint.className = 'fc-hint';
  hint.textContent = hintText;
  field.append(label, control, hint);
  return field;
}

export function createSettingsPanel(
  container: HTMLElement,
  adapter: SiteAdapter,
  onApply: (settings: Settings) => void,
): SettingsPanelApi {
  const panel = document.createElement('div');
  panel.className = 'fc-panel';
  panel.setAttribute('data-fly-card-settings', '');
  panel.hidden = true;

  const title = document.createElement('h2');
  title.textContent = '设置';

  const widthInput = document.createElement('input');
  widthInput.id = 'fc-width-input';
  widthInput.className = 'fc-input';
  widthInput.type = 'number';
  widthInput.min = String(MIN_OUTPUT_WIDTH);
  widthInput.max = String(MAX_OUTPUT_WIDTH);
  widthInput.step = '1';
  widthInput.inputMode = 'numeric';
  const widthField = createField(
    widthInput.id,
    '输出宽度 (px)',
    widthInput,
    `默认 ${getAdapterDefaultWidth(adapter)}px，建议 480–1600`,
  );

  const gapInput = document.createElement('input');
  gapInput.id = 'fc-gap-input';
  gapInput.className = 'fc-input';
  gapInput.type = 'number';
  gapInput.min = String(MIN_GAP);
  gapInput.max = String(MAX_GAP);
  gapInput.step = '1';
  gapInput.inputMode = 'numeric';
  const gapField = createField(
    gapInput.id,
    '项间距 (px)',
    gapInput,
    `默认 16px，范围 ${MIN_GAP}–${MAX_GAP}`,
  );

  const scaleInput = document.createElement('input');
  scaleInput.id = 'fc-scale-input';
  scaleInput.className = 'fc-input';
  scaleInput.type = 'number';
  scaleInput.min = String(MIN_SCALE);
  scaleInput.max = String(MAX_SCALE);
  scaleInput.step = '0.01';
  scaleInput.inputMode = 'decimal';
  const scaleField = createField(
    scaleInput.id,
    '导出倍率',
    scaleInput,
    `移动端默认 2×、桌面默认 1×；手动值优先；范围 ${MIN_SCALE}–${MAX_SCALE}，支持小数；输出像素 = 宽度 × 倍率`,
  );

  const formatSelect = document.createElement('select');
  formatSelect.id = 'fc-format-select';
  formatSelect.className = 'fc-input';
  for (const [value, label] of [
    ['png', 'PNG'],
    ['jpeg', 'JPEG（质量 0.92）'],
  ] as const) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    formatSelect.appendChild(option);
  }
  const formatField = createField(formatSelect.id, '导出格式', formatSelect, '默认 PNG');

  const themeSelect = document.createElement('select');
  themeSelect.id = 'fc-theme-select';
  themeSelect.className = 'fc-input';
  for (const { value, label } of THEME_OPTIONS) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    themeSelect.appendChild(option);
  }
  const themeField = createField(
    themeSelect.id,
    '主题',
    themeSelect,
    '默认跟随网站；切换后已选帖子会按新主题重新渲染',
  );

  const fallbackInput = document.createElement('input');
  fallbackInput.id = 'fc-fallback-input';
  fallbackInput.type = 'checkbox';
  const fallbackLabel = document.createElement('label');
  fallbackLabel.className = 'fc-check';
  fallbackLabel.htmlFor = fallbackInput.id;
  fallbackLabel.append(fallbackInput, document.createTextNode('主路线失败时尝试 html2canvas 降级'));
  const fallbackField = document.createElement('div');
  fallbackField.className = 'fc-field';
  const fallbackHint = document.createElement('div');
  fallbackHint.className = 'fc-hint';
  fallbackHint.textContent = '未内置 html2canvas，仅在页面已加载时生效';
  fallbackField.append(fallbackLabel, fallbackHint);

  const experimental = document.createElement('div');
  experimental.className = 'fc-hint fc-experimental';
  experimental.textContent =
    '移动端 Android Edge + Tampermonkey 为实验性支持；iOS 不支持。';

  const error = document.createElement('div');
  error.className = 'fc-error';
  error.setAttribute('data-fc-error', '');

  const actions = document.createElement('div');
  actions.className = 'fc-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'fc-btn';
  cancelBtn.textContent = '取消';

  const applyBtn = document.createElement('button');
  applyBtn.type = 'button';
  applyBtn.className = 'fc-btn is-active';
  applyBtn.textContent = '应用';

  actions.append(cancelBtn, applyBtn);
  panel.append(
    title,
    widthField,
    gapField,
    scaleField,
    themeField,
    formatField,
    fallbackField,
    experimental,
    error,
    actions,
  );
  container.appendChild(panel);

  const clearError = (): void => {
    error.textContent = '';
  };

  const close = (): void => {
    panel.hidden = true;
    clearError();
  };

  const apply = (): void => {
    const width = Number(widthInput.value);
    if (!isValidWidth(width)) {
      error.textContent = `输出宽度需为 ${MIN_OUTPUT_WIDTH}–${MAX_OUTPUT_WIDTH} 之间的数字`;
      widthInput.focus();
      return;
    }
    const gap = Number(gapInput.value);
    if (!isValidGap(gap)) {
      error.textContent = `项间距需为 ${MIN_GAP}–${MAX_GAP} 之间的数字`;
      gapInput.focus();
      return;
    }
    const scale = Number(scaleInput.value);
    if (!isValidScale(scale)) {
      error.textContent = `导出倍率需为 ${MIN_SCALE}–${MAX_SCALE} 之间的数字`;
      scaleInput.focus();
      return;
    }
    const format: ExportFormat = formatSelect.value === 'jpeg' ? 'jpeg' : 'png';
    const theme: ThemePreference = isValidThemePreference(themeSelect.value)
      ? themeSelect.value
      : 'auto';
    onApply({
      width: Math.round(width),
      gap: Math.round(gap),
      scale: Math.round(scale * 100) / 100,
      format,
      fallbackEnabled: fallbackInput.checked,
      theme,
    });
    close();
  };

  cancelBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    close();
  });
  applyBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    apply();
  });
  for (const control of [widthInput, gapInput, scaleInput, themeSelect, formatSelect]) {
    control.addEventListener('input', clearError);
    control.addEventListener('keydown', (event) => {
      const key = event instanceof KeyboardEvent ? event.key : '';
      if (key === 'Enter') {
        event.preventDefault();
        apply();
      } else if (key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    });
  }
  fallbackInput.addEventListener('change', clearError);
  for (const type of ['pointerdown', 'mousedown', 'click', 'auxclick', 'dblclick'] as const) {
    panel.addEventListener(type, (event) => event.stopPropagation());
  }

  return {
    open(settings: Settings): void {
      widthInput.value = String(settings.width);
      gapInput.value = String(settings.gap);
      scaleInput.value = String(settings.scale);
      themeSelect.value = settings.theme;
      formatSelect.value = settings.format;
      fallbackInput.checked = settings.fallbackEnabled;
      clearError();
      panel.hidden = false;
      widthInput.focus();
      widthInput.select();
    },
    close,
    isOpen(): boolean {
      return !panel.hidden;
    },
  };
}
