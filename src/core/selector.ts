import type { SiteAdapter } from '../shared/types';
import { isTouchPrimary } from '../shared/environment';

export interface OverlaySelectedBox {
  rect: DOMRect;
  index: number;
}

export interface OverlayHoverBox {
  rect: DOMRect;
  label: string;
  selected: boolean;
}

export interface SelectionOverlaySink {
  render(selected: OverlaySelectedBox[], hover: OverlayHoverBox | null): void;
  clear(): void;
}

export interface SelectionControllerHooks {
  getIndex(root: Element): number | null;
  getSelectedRoots(): Element[];
  onToggle(root: Element): void;
}

const HOST_ID = 'fly-card-host';
const STAGING_SELECTOR = '[data-fly-card-staging]';

export function findOutermostPostRoot(
  adapter: SiteAdapter,
  target: EventTarget | null,
): Element | null {
  let node: Element | null =
    target instanceof Element
      ? target
      : target instanceof Node
        ? target.parentElement
        : null;
  let found: Element | null = null;
  while (node) {
    if (node.id === HOST_ID || node.closest(STAGING_SELECTOR)) return null;
    if (adapter.isPostRoot(node)) found = node;
    node = node.parentElement;
  }
  return found;
}

export class SelectionController {
  private active = false;
  private hoveredRoot: Element | null = null;
  private rafId = 0;
  private readonly adapter: SiteAdapter;
  private readonly overlay: SelectionOverlaySink;
  private readonly host: HTMLElement;
  private readonly hooks: SelectionControllerHooks;

  constructor(
    adapter: SiteAdapter,
    overlay: SelectionOverlaySink,
    host: HTMLElement,
    hooks: SelectionControllerHooks,
  ) {
    this.adapter = adapter;
    this.overlay = overlay;
    this.host = host;
    this.hooks = hooks;
  }

  isActive(): boolean {
    return this.active;
  }

  setActive(active: boolean): void {
    if (active === this.active) return;
    this.active = active;
    if (active) {
      this.attach();
      this.scheduleRefresh();
    } else {
      this.detach();
      this.hoveredRoot = null;
      this.overlay.clear();
    }
  }

  refresh(): void {
    this.scheduleRefresh();
  }

  private attach(): void {
    if (this.hoverEnabled()) {
      window.addEventListener('pointermove', this.onPointerMove, { capture: true, passive: true });
      document.addEventListener('pointerleave', this.onPointerLeave, true);
    }
    window.addEventListener('click', this.onClick, true);
    window.addEventListener('auxclick', this.onClick, true);
    window.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
    window.addEventListener('resize', this.onResize, { passive: true });
  }

  private detach(): void {
    window.removeEventListener('pointermove', this.onPointerMove, true);
    window.removeEventListener('click', this.onClick, true);
    window.removeEventListener('auxclick', this.onClick, true);
    window.removeEventListener('scroll', this.onScroll, true);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('pointerleave', this.onPointerLeave, true);
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  private hoverEnabled(): boolean {
    return !isTouchPrimary();
  }

  private isOwnUiTarget(target: EventTarget | null): boolean {
    return target instanceof Node && (target === this.host || this.host.contains(target));
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.active) return;
    if (this.isOwnUiTarget(event.target)) {
      if (this.hoveredRoot !== null) {
        this.hoveredRoot = null;
        this.scheduleRefresh();
      }
      return;
    }
    const root = findOutermostPostRoot(this.adapter, event.target);
    if (root !== this.hoveredRoot) {
      this.hoveredRoot = root;
      this.scheduleRefresh();
    }
  };

  private readonly onClick = (event: MouseEvent): void => {
    if (!this.active) return;
    if (this.isOwnUiTarget(event.target)) return;
    const root = findOutermostPostRoot(this.adapter, event.target);
    if (!root) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.hooks.onToggle(root);
    const touchInteraction =
      !this.hoverEnabled() ||
      (typeof PointerEvent !== 'undefined' &&
        event instanceof PointerEvent &&
        event.pointerType === 'touch');
    this.hoveredRoot = touchInteraction ? null : root;
    this.scheduleRefresh();
  };

  private readonly onScroll = (): void => {
    if (this.active) this.scheduleRefresh();
  };

  private readonly onResize = (): void => {
    if (this.active) this.scheduleRefresh();
  };

  private readonly onPointerLeave = (): void => {
    if (!this.active || this.hoveredRoot === null) return;
    this.hoveredRoot = null;
    this.scheduleRefresh();
  };

  private scheduleRefresh(): void {
    if (!this.active || this.rafId) return;
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = 0;
      if (this.active) this.renderOverlay();
    });
  }

  private isVisibleRect(rect: DOMRect): boolean {
    if (rect.width <= 0 || rect.height <= 0) return false;
    if (rect.bottom < 0 || rect.top > window.innerHeight) return false;
    return true;
  }

  private renderOverlay(): void {
    const selected: OverlaySelectedBox[] = [];
    for (const root of this.hooks.getSelectedRoots()) {
      if (!root.isConnected) continue;
      const rect = root.getBoundingClientRect();
      if (!this.isVisibleRect(rect)) continue;
      const index = this.hooks.getIndex(root);
      if (index !== null) selected.push({ rect, index });
    }

    let hover: OverlayHoverBox | null = null;
    if (this.hoveredRoot && this.hoveredRoot.isConnected) {
      const rect = this.hoveredRoot.getBoundingClientRect();
      if (this.isVisibleRect(rect)) {
        const index = this.hooks.getIndex(this.hoveredRoot);
        hover = {
          rect,
          label: index !== null ? String(index) : '+',
          selected: index !== null,
        };
      }
    }
    this.overlay.render(selected, hover);
  }
}
