export const MOBILE_VIEWPORT_MAX_WIDTH = 768;
export const MIN_MOBILE_DEFAULT_WIDTH = 320;
export const MAX_MOBILE_DEFAULT_WIDTH = 600;

export interface RuntimeEnvironment {
  viewportWidth: number;
  viewportHeight: number;
  touchPrimary: boolean;
  mobile: boolean;
}

export function isTouchPrimary(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

export function isMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth <= MOBILE_VIEWPORT_MAX_WIDTH;
}

export function isMobileRuntime(): boolean {
  return isTouchPrimary() || isMobileViewport();
}

export function getRuntimeEnvironment(): RuntimeEnvironment {
  const viewportWidth = typeof window === 'undefined' ? 1024 : window.innerWidth;
  const viewportHeight = typeof window === 'undefined' ? 768 : window.innerHeight;
  const touchPrimary = isTouchPrimary();
  return {
    viewportWidth,
    viewportHeight,
    touchPrimary,
    mobile: touchPrimary || viewportWidth <= MOBILE_VIEWPORT_MAX_WIDTH,
  };
}

export function watchRuntimeEnvironment(
  listener: (environment: RuntimeEnvironment) => void,
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  let last = getRuntimeEnvironment();
  const emit = (): void => {
    const next = getRuntimeEnvironment();
    if (
      next.mobile === last.mobile &&
      next.touchPrimary === last.touchPrimary &&
      next.viewportWidth === last.viewportWidth &&
      next.viewportHeight === last.viewportHeight
    ) {
      return;
    }
    last = next;
    listener(next);
  };
  window.addEventListener('resize', emit, { passive: true });
  window.addEventListener('orientationchange', emit, { passive: true });
  const media =
    typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
  media?.addEventListener?.('change', emit);
  return () => {
    window.removeEventListener('resize', emit);
    window.removeEventListener('orientationchange', emit);
    media?.removeEventListener?.('change', emit);
  };
}

export function resolveAdapterDefaultWidth(
  environment: RuntimeEnvironment,
  desktopWidth: number,
  mobileFallbackWidth: number,
  mobileInset = 0,
): number {
  if (!environment.mobile) return desktopWidth;
  const viewportWidth = Math.round(environment.viewportWidth - mobileInset);
  if (!Number.isFinite(viewportWidth) || viewportWidth <= 0) return mobileFallbackWidth;
  return Math.min(
    MAX_MOBILE_DEFAULT_WIDTH,
    Math.max(MIN_MOBILE_DEFAULT_WIDTH, viewportWidth),
  );
}
