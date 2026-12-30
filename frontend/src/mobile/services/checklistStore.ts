import type { ExplorePoint, Gun, OptimizeResponse } from '../../api/client';
import { partitionManifest } from '../../components/common/manifest';
import type { ActiveBuild } from '../types';

const STORAGE_KEY = 'tarkov_mobile_checklist_v1';
const MAX_STORED_BUILDS = 30;

interface StoredChecklistEntry {
  keys: string[];
  updatedAt: number;
}

type ChecklistStorageMap = Record<string, StoredChecklistEntry>;

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Computes a deterministic build signature from weapon, base preset, and
 * installed mod template IDs (order-independent).
 */
export function computeBuildId(
  weaponId: string,
  presetId: string | undefined,
  itemIds: readonly string[],
): string {
  const sorted = [...itemIds].sort();
  const payload = `${weaponId}|${presetId ?? 'naked'}|${sorted.join(',')}`;
  return `${weaponId}_${fnv1aHex(payload)}_${sorted.length}`;
}

function readStorage(): ChecklistStorageMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as ChecklistStorageMap;
  } catch {
    return {};
  }
}

function writeStorage(map: ChecklistStorageMap): void {
  try {
    const entries = Object.entries(map);
    if (entries.length > MAX_STORED_BUILDS) {
      entries.sort((a, b) => (b[1]?.updatedAt ?? 0) - (a[1]?.updatedAt ?? 0));
      const trimmed: ChecklistStorageMap = {};
      for (const [k, v] of entries.slice(0, MAX_STORED_BUILDS)) {
        trimmed[k] = v;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function loadCheckedKeys(buildId: string): Set<string> {
  const map = readStorage();
  const entry = map[buildId];
  if (!entry || !Array.isArray(entry.keys)) return new Set<string>();
  return new Set<string>(entry.keys.filter((k): k is string => typeof k === 'string'));
}

export function saveCheckedKeys(buildId: string, keys: ReadonlySet<string>): void {
  const map = readStorage();
  if (keys.size === 0) {
    delete map[buildId];
  } else {
    map[buildId] = {
      keys: [...keys],
      updatedAt: Date.now(),
    };
  }
  writeStorage(map);
}

export function clearCheckedKeys(buildId: string): void {
  const map = readStorage();
  if (buildId in map) {
    delete map[buildId];
    writeStorage(map);
  }
}

/**
 * Converts a successful OptimizeResponse into an ActiveBuild for the checklist
 * and quick summary card. Returns `null` if no valid build was produced.
 */
export function buildFromOptimizeResponse(
  res: OptimizeResponse,
  gun: Gun | undefined,
): ActiveBuild | null {
  if (!res.final_stats) return null;
  if (res.status === 'infeasible' || res.status === 'error') return null;

  const weaponId = gun?.id ?? res.selected_preset?.receiver_id ?? 'unknown';
  const weaponName = gun?.name ?? res.selected_preset?.name ?? weaponId;
  const id = computeBuildId(weaponId, res.selected_preset?.id, res.selected_item_ids);

  return {
    id,
    weaponId,
    weaponName,
    sourceLabel: '配枪方案',
    ergonomics: res.final_stats.ergonomics,
    recoilV: res.final_stats.recoil_vertical,
    recoilH: res.final_stats.recoil_horizontal,
    totalPrice: res.final_stats.total_price,
    totalWeight: res.final_stats.total_weight,
    moa: res.final_stats.moa,
    selectedPreset: res.selected_preset,
    selectedItems: res.selected_items,
    solveTimeMs: res.solve_time_ms,
    status: res.status,
    reason: res.reason,
  };
}

/**
 * Converts a Pareto ExplorePoint into an ActiveBuild when the user adopts it
 * into the shopping checklist.
 */
export function buildFromExplorePoint(
  point: ExplorePoint,
  gun: Gun | undefined,
): ActiveBuild {
  const weaponId = point.weapon_id ?? gun?.id ?? point.selected_preset?.receiver_id ?? 'unknown';
  const weaponName = point.weapon_name ?? gun?.name ?? point.selected_preset?.name ?? weaponId;
  const id = computeBuildId(weaponId, point.selected_preset?.id, point.selected_item_ids);

  return {
    id,
    weaponId,
    weaponName,
    sourceLabel: '帕累托对比方案',
    ergonomics: point.ergo,
    recoilV: point.recoil_v,
    recoilH: point.recoil_h,
    totalPrice: point.price,
    selectedPreset: point.selected_preset,
    selectedItems: point.selected_items,
    solveTimeMs: point.solve_time_ms,
    status: point.status,
    reason: point.reason,
  };
}

/**
 * Estimates the total number of checkable shopping-list rows for an ActiveBuild
 * (base preset row + grouped purchased/owned mod rows) for the bottom nav badge.
 */
export function countChecklistRows(build: ActiveBuild | null): number {
  if (!build) return 0;
  const { listed } = partitionManifest({
    selected_items: [...build.selectedItems],
    selected_preset: build.selectedPreset,
  });
  const groupKeys = new Set<string>();
  for (const item of listed) {
    const acqSource = item.acquisition?.source ?? 'offer';
    const offerSource = item.acquisition?.offerSource ?? item.source ?? '';
    const traderLevel = item.trader_level ?? 0;
    groupKeys.add(`${item.id}|${acqSource}|${offerSource}|${traderLevel}`);
  }
  return (build.selectedPreset ? 1 : 0) + groupKeys.size;
}
