import type {
  OverlayHoverBox,
  OverlaySelectedBox,
  SelectionOverlaySink,
} from '../core/selector';

export class SelectionOverlay implements SelectionOverlaySink {
  private readonly layer: HTMLElement;

  constructor(layer: HTMLElement) {
    this.layer = layer;
  }

  render(selected: OverlaySelectedBox[], hover: OverlayHoverBox | null): void {
    const fragment = document.createDocumentFragment();
    for (const item of selected) {
      fragment.appendChild(this.createBox(item.rect, String(item.index), false));
    }
    if (hover) {
      fragment.appendChild(this.createBox(hover.rect, hover.label, !hover.selected));
    }
    this.layer.replaceChildren(fragment);
  }

  clear(): void {
    this.layer.replaceChildren();
  }

  private createBox(rect: DOMRect, label: string, isPlus: boolean): HTMLElement {
    const box = document.createElement('div');
    box.className = 'fc-box';
    box.style.left = `${rect.left}px`;
    box.style.top = `${rect.top}px`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;

    const badge = document.createElement('span');
    badge.className = isPlus ? 'fc-badge is-plus' : 'fc-badge';
    badge.textContent = label;
    box.appendChild(badge);
    return box;
  }
}
