import { clearDataCache } from '../../api/client';
import type { GameMode } from '../../api/client';

/** 30 minutes local price freshness window for mobile sessions. */
export const PRICE_CACHE_TTL_MS = 30 * 60 * 1000;

const ALL_MODES: readonly GameMode[] = ['regular', 'pvp-season', 'pve'];

function storageKey(mode: GameMode): string {
  return `tarkov_mobile_price_ts_${mode}`;
}

export function getCacheTimestamp(mode: GameMode): number | null {
  try {
    const raw = localStorage.getItem(storageKey(mode));
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function isCacheExpired(mode: GameMode, now: number = Date.now()): boolean {
  const ts = getCacheTimestamp(mode);
  if (ts === null) return true;
  return now - ts >= PRICE_CACHE_TTL_MS;
}

export function recordCacheTimestamp(mode: GameMode, now: number = Date.now()): number {
  try {
    localStorage.setItem(storageKey(mode), String(now));
  } catch {
    // Ignore storage quota or private-mode errors
  }
  return now;
}

function clearAllModeTimestamps(): void {
  try {
    for (const mode of ALL_MODES) {
      localStorage.removeItem(storageKey(mode));
    }
  } catch {
    // Ignore storage errors
  }
}

export function formatCacheAge(ts: number | null, now: number = Date.now()): string {
  if (ts === null) return '未缓存';
  const elapsed = Math.max(0, now - ts);
  if (elapsed < 60_000) return '刚刚更新';
  if (elapsed >= PRICE_CACHE_TTL_MS) return '已过期(>30分)';
  const minutes = Math.floor(elapsed / 60_000);
  return `${minutes}分钟前`;
}

/**
 * Clears the upstream IndexedDB cache when force-refreshing or when the
 * 30-minute freshness window has expired, so the next `getInfo(mode, 'zh')`
 * call fetches fresh prices from tarkov.dev without modifying upstream code.
 * Returns `true` if cache was cleared.
 */
export async function ensureFreshOrClear(mode: GameMode, force: boolean): Promise<boolean> {
  if (!force && !isCacheExpired(mode)) {
    return false;
  }
  await clearDataCache();
  clearAllModeTimestamps();
  return true;
}
