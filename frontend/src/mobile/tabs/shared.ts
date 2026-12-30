import type React from 'react';
import type { ModInfo, Relaxation, SolveStatus } from '../../api/client';
import { formatPrice } from '../../components/common/statFormat';
import { TRADER_ZH_MAP } from '../types';

/**
 * Formats a validated solver Relaxation into a crisp Chinese one-tap action label.
 * Returns null for constraints that have no mobile UI control.
 */
export function formatRelaxationAction(r: Relaxation): string | null {
  switch (r.kind) {
    case 'max_price':
      return `预算提至 ${formatPrice(r.value)}`;
    case 'min_ergonomics':
      return r.value > 0 ? `最低人机降至 ${r.value}` : '关闭最低人机限制';
    case 'min_mag_capacity':
      return r.value > 0 ? `最小弹匣降至 ${r.value} 发` : '关闭最小弹匣限制';
    case 'prevent_overswing':
      return '关闭防过摆限制';
    case 'include_items':
      return '清空必选配件';
    case 'exclude_items':
      return '清空禁用配件';
    case 'flea_available':
      return '开启跳蚤市场';
    case 'barter_available':
      return '开启商人以物易物';
    case 'barter_exclude_dogtags':
      return '允许狗牌换物';
    case 'player_level':
      return `玩家等级升至 Lv.${r.value}`;
    case 'trader_levels': {
      const parts = Object.entries(r.levels).map(
        ([k, lv]) => `${TRADER_ZH_MAP[k.toLowerCase()] ?? k} LL${lv}`,
      );
      return parts.length > 0 ? `商人升至 ${parts.join('、')}` : null;
    }
    case 'max_moa':
    case 'max_weight':
    case 'min_sighting_range':
    case 'include_categories':
    case 'exclude_categories':
      return null;
  }
}

/**
 * Mandatory click-outside fallback for `<dialog closedby="any">` on browsers
 * that do not yet implement `HTMLDialogElement.prototype.closedBy` (e.g. Safari).
 */
export function attachClosedByFallback(dialog: HTMLDialogElement): () => void {
  if ('closedBy' in HTMLDialogElement.prototype) {
    return () => {};
  }

  const isOutside = (e: PointerEvent): boolean => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  let pressedOutside = false;
  const onPointerDown = (e: PointerEvent) => {
    pressedOutside = isOutside(e);
  };
  const onPointerUp = (e: PointerEvent) => {
    if (pressedOutside && isOutside(e) && dialog.open) {
      dialog.close();
    }
    pressedOutside = false;
  };

  dialog.addEventListener('pointerdown', onPointerDown);
  dialog.addEventListener('pointerup', onPointerUp);

  return () => {
    dialog.removeEventListener('pointerdown', onPointerDown);
    dialog.removeEventListener('pointerup', onPointerUp);
  };
}

/**
 * IME-safe Enter handler for single-line search inputs:
 * returns true if the keydown is an active IME composition confirm (should be ignored).
 */
export function isImeComposingEnter(e: React.KeyboardEvent<HTMLInputElement>): boolean {
  return e.nativeEvent.isComposing || e.keyCode === 229;
}

export type SourceTone = 'trader' | 'barter' | 'flea' | 'owned' | 'preset' | 'unknown';

export interface SourceBadgeInfo {
  readonly label: string;
  readonly tone: SourceTone;
}

/**
 * Translates an offer source (`fleaMarket`, `mechanic`, `barter:mechanic`, etc.)
 * into a concise Chinese purchase badge using `TRADER_ZH_MAP`.
 */
export function formatPurchaseSource(
  offerSource: string | null | undefined,
  traderLevel: number | undefined,
  supply?: 'preset' | 'owned' | 'offer' | null,
): SourceBadgeInfo {
  if (supply === 'preset') {
    return { label: '预设自带', tone: 'preset' };
  }
  if (supply === 'owned') {
    return { label: '仓库已有 · 0₽', tone: 'owned' };
  }
  if (!offerSource) {
    return { label: '未知来源', tone: 'unknown' };
  }

  const isBarter = offerSource.startsWith('barter:');
  const rawKey = isBarter ? offerSource.slice('barter:'.length) : offerSource;
  const lower = rawKey.toLowerCase();

  if (lower === 'fleamarket' || lower === 'flea') {
    return { label: '跳蚤市场', tone: 'flea' };
  }

  const zhName = TRADER_ZH_MAP[lower] ?? rawKey;
  const levelSuffix = traderLevel !== undefined && traderLevel > 0 ? ` LL${traderLevel}` : '';
  if (isBarter) {
    return { label: `${zhName}${levelSuffix} (换物)`, tone: 'barter' };
  }
  return { label: `${zhName}${levelSuffix}`, tone: 'trader' };
}

export function badgeClassForTone(tone: SourceTone): string {
  switch (tone) {
    case 'trader':
      return 'mtab-badge mtab-badge-blue';
    case 'barter':
      return 'mtab-badge mtab-badge-purple';
    case 'flea':
      return 'mtab-badge mtab-badge-teal';
    case 'preset':
      return 'mtab-badge mtab-badge-gold';
    case 'owned':
      return 'mtab-badge mtab-badge-green';
    case 'unknown':
    default:
      return 'mtab-badge';
  }
}

/**
 * Extracts a localized Chinese category label for a mod.
 */
export function getModCategoryLabel(mod: ModInfo): string {
  if (mod.handbook_categories && mod.handbook_categories.length > 0 && mod.handbook_categories[0]) {
    return mod.handbook_categories[0];
  }
  if (mod.category) {
    const parts = mod.category.split('/').map((s) => s.trim()).filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  return '其他配件';
}

export function formatDurationMs(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatSolveDiagnostic(
  status: SolveStatus | undefined,
  reason: string | undefined,
  solveError: string | null,
): { title: string; hints: string[] } | null {
  if (solveError) {
    return {
      title: '配枪计算中断或出错',
      hints: [
        solveError,
        '若计算超时，可尝试使用「快速模式」或放宽预算/人机限制。',
      ],
    };
  }
  if (status === 'infeasible') {
    return {
      title: '当前条件下无可行配装方案',
      hints: [
        '预算上限可能过低，尝试提高预算或关闭预算限制。',
        '检查「筛选」页中的必选/禁用配件是否存在互相冲突或缺少前置导轨。',
        '当前商人等级过低或未开启跳蚤市场，导致缺少必需核心配件（枪管/机匣/握把等）。',
        ...(reason ? [`求解器说明：${reason}`] : []),
      ],
    };
  }
  if (status === 'incomplete') {
    return {
      title: '求解超时，未能在限时内找到完整方案',
      hints: [
        '请在高级设置中将求解模式切换为「快速模式」，或适当增加超时秒数。',
        ...(reason ? [`求解器说明：${reason}`] : []),
      ],
    };
  }
  if (status === 'error') {
    return {
      title: '求解器返回错误',
      hints: [reason ?? '请重试或刷新游戏数据。'],
    };
  }
  return null;
}

export function formatCompactPriceWan(roubles: number): string {
  if (!Number.isFinite(roubles)) return '0';
  if (roubles >= 10000) {
    const wan = roubles / 10000;
    return `${wan >= 100 ? wan.toFixed(0) : wan.toFixed(1)}万`;
  }
  if (roubles >= 1000) {
    return `${(roubles / 1000).toFixed(1)}k`;
  }
  return `${Math.round(roubles)}`;
}
