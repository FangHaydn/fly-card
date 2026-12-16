import type {
  ExportFormat,
  Settings,
  SiteAdapter,
  SiteId,
  ThemePreference,
} from '../shared/types';
import { getRuntimeEnvironment, type RuntimeEnvironment } from '../shared/environment';
import { DEFAULT_THEME, isValidThemePreference } from './theme';

const LEGACY_STORAGE_KEY = 'fly-card:settings';
const STORAGE_KEY_PREFIX = 'fly-card:settings:';
export const MIN_OUTPUT_WIDTH = 100;
export const MAX_OUTPUT_WIDTH = 5000;
export const DEFAULT_GAP = 16;
export const MIN_GAP = 0;
export const MAX_GAP = 64;
export const DEFAULT_SCALE = 1;
export const MOBILE_DEFAULT_SCALE = 2;
export const MIN_SCALE = 1;
export const MAX_SCALE = 3;
export const DEFAULT_FORMAT: ExportFormat = 'png';

export function isValidWidth(width: number): boolean {
  return Number.isFinite(width) && width >= MIN_OUTPUT_WIDTH && width <= MAX_OUTPUT_WIDTH;
}

export function isValidGap(gap: number): boolean {
  return Number.isFinite(gap) && gap >= MIN_GAP && gap <= MAX_GAP;
}

export function isValidScale(scale: number): boolean {
  return Number.isFinite(scale) && scale >= MIN_SCALE && scale <= MAX_SCALE;
}

export function isValidFormat(value: unknown): value is ExportFormat {
  return value === 'png' || value === 'jpeg';
}

export function getAdapterDefaultWidth(
  adapter: SiteAdapter,
  environment: RuntimeEnvironment = getRuntimeEnvironment(),
): number {
  const width = adapter.defaultWidthFor?.(environment) ?? adapter.defaultWidth;
  return isValidWidth(width) ? Math.round(width) : adapter.defaultWidth;
}

export function getDefaultScale(
  environment: RuntimeEnvironment = getRuntimeEnvironment(),
): number {
  return environment.mobile ? MOBILE_DEFAULT_SCALE : DEFAULT_SCALE;
}

export function createDefaultSettings(
  adapter: SiteAdapter,
  environment: RuntimeEnvironment = getRuntimeEnvironment(),
): Settings {
  return {
    width: getAdapterDefaultWidth(adapter, environment),
    gap: DEFAULT_GAP,
    scale: getDefaultScale(environment),
    format: DEFAULT_FORMAT,
    fallbackEnabled: true,
    theme: DEFAULT_THEME,
  };
}

export function getSettingsStorageKey(siteId: SiteId): string {
  return `${STORAGE_KEY_PREFIX}${siteId}`;
}

function parseStoredSettings(raw: string | null, fallback: Settings): Settings | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<Settings> | null;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return {
      width:
        typeof parsed.width === 'number' && isValidWidth(parsed.width)
          ? Math.round(parsed.width)
          : fallback.width,
      gap:
        typeof parsed.gap === 'number' && isValidGap(parsed.gap)
          ? Math.round(parsed.gap)
          : fallback.gap,
      scale:
        typeof parsed.scale === 'number' && isValidScale(parsed.scale)
          ? Math.round(parsed.scale * 100) / 100
          : fallback.scale,
      format: isValidFormat(parsed.format) ? parsed.format : fallback.format,
      fallbackEnabled:
        typeof parsed.fallbackEnabled === 'boolean'
          ? parsed.fallbackEnabled
          : fallback.fallbackEnabled,
      theme: isValidThemePreference(parsed.theme)
        ? (parsed.theme as ThemePreference)
        : fallback.theme,
    };
  } catch {
    return null;
  }
}

export function loadSettings(adapter: SiteAdapter): Settings {
  const fallback = createDefaultSettings(adapter);
  const siteKey = getSettingsStorageKey(adapter.id);
  try {
    const siteRaw = localStorage.getItem(siteKey);
    if (siteRaw !== null) return parseStoredSettings(siteRaw, fallback) ?? fallback;

    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw === null) return fallback;
    const migrated = parseStoredSettings(legacyRaw, fallback);
    if (!migrated) return fallback;
    try {
      localStorage.setItem(siteKey, JSON.stringify(migrated));
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // Storage can be read-only in private contexts; keep the migrated value in memory.
    }
    return migrated;
  } catch {
    return fallback;
  }
}

export function saveSettings(adapter: SiteAdapter, settings: Settings): void {
  try {
    localStorage.setItem(getSettingsStorageKey(adapter.id), JSON.stringify(settings));
  } catch {
    // Storage can be unavailable in private contexts; keep in-memory settings.
  }
}
