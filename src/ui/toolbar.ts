export interface ToolbarCallbacks {
  onToggleSelect: () => void;
  onPreview: () => void;
  onExport: () => void;
  onClear: () => void;
  onSettings: () => void;
  onClose: () => void;
}

export interface ToolbarApi {
  setCount(count: number): void;
  setSelecting(active: boolean): void;
  setStatus(text: string, isError?: boolean): void;
  setBusy(busy: boolean): void;
}

const INTERACTIVE_EVENTS = [
  'pointerdown',
  'mousedown',
  'click',
  'auxclick',
  'dblclick',
] as const;

function createButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'fc-btn';
  button.textContent = label;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onClick();
  });
  return button;
}

export function createToolbar(
  container: HTMLElement,
  statusContainer: HTMLElement,
  callbacks: ToolbarCallbacks,
): ToolbarApi {
  for (const type of INTERACTIVE_EVENTS) {
    container.addEventListener(type, (event) => event.stopPropagation());
  }

  const countEl = document.createElement('span');
  countEl.className = 'fc-count';
  countEl.textContent = '已选 0';

  const selectBtn = createButton('选择', callbacks.onToggleSelect);
  selectBtn.title = '开启或关闭选择模式';
  selectBtn.setAttribute('aria-pressed', 'false');

  const previewBtn = createButton('预览', callbacks.onPreview);
  previewBtn.title = '预览当前选中的帖子';

  const exportBtn = createButton('导出', callbacks.onExport);
  exportBtn.classList.add('fc-export-btn');
  exportBtn.title = '导出 PNG 图片';

  const clearBtn = createButton('清空', callbacks.onClear);
  clearBtn.title = '清空所有已选帖子';

  const settingsBtn = createButton('设置', callbacks.onSettings);
  settingsBtn.title = '输出与导出设置';

  const closeBtn = createButton('关闭', callbacks.onClose);
  closeBtn.title = '关闭 fly-card 工具条';

  let collapsed = false;
  const toggleBtn = createButton('收起', () => {
    collapsed = !collapsed;
    container.dataset.collapsed = String(collapsed);
    toggleBtn.textContent = collapsed ? '展开' : '收起';
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
  });
  toggleBtn.classList.add('fc-toolbar-toggle');
  toggleBtn.setAttribute('aria-expanded', 'true');
  toggleBtn.title = '收起或展开工具条';
  container.dataset.collapsed = 'false';

  container.append(
    countEl,
    selectBtn,
    previewBtn,
    exportBtn,
    clearBtn,
    settingsBtn,
    closeBtn,
    toggleBtn,
  );

  return {
    setCount(count: number): void {
      countEl.textContent = `已选 ${count}`;
    },
    setSelecting(active: boolean): void {
      selectBtn.classList.toggle('is-active', active);
      selectBtn.textContent = active ? '选择中' : '选择';
      selectBtn.setAttribute('aria-pressed', String(active));
    },
    setStatus(text: string, isError = false): void {
      statusContainer.hidden = !text;
      statusContainer.textContent = text;
      statusContainer.classList.toggle('is-error', isError);
    },
    setBusy(busy: boolean): void {
      previewBtn.disabled = busy;
      exportBtn.disabled = busy;
      clearBtn.disabled = busy;
    },
  };
}
