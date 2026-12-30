import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CancellationError,
  explore,
  getInfo,
  getWeaponMods,
  optimize,
  terminateWorker,
} from '../../api/client';
import type {
  ExplorePoint,
  ExploreResponse,
  ExploreSnapshot,
  GameMode,
  Gun,
  ModCompatibility,
  ModInfo,
  OptimizeResponse,
} from '../../api/client';
import { exploreRequestOf, optimizeRequestOf } from '../../api/requestDomain';
import type { RequestDomainState } from '../../api/requestDomain';
import { DEFAULT_TRADER_LEVELS } from '../../solver/types';
import {
  MOBILE_PRESETS,
} from '../types';
import type {
  ActiveBuild,
  ExploreAxisIgnore,
  MobileBuildParams,
  MobileFilterState,
  MobileTab,
  PresetId,
  TraderKey,
  UpdateStatus,
} from '../types';
import {
  buildFromExplorePoint,
  buildFromOptimizeResponse,
  clearCheckedKeys,
  countChecklistRows,
  loadCheckedKeys,
  saveCheckedKeys,
} from '../services/checklistStore';
import {
  ensureFreshOrClear,
  getCacheTimestamp,
  recordCacheTimestamp,
} from '../services/priceCache';
import {
  checkLatestRelease,
  downloadAndInstallApk,
  getBuildAppVersion,
  getConfiguredRepo,
  getCurrentAppVersion,
  getMirrorPrefix,
  retryInstallApk,
  saveMirrorPrefix,
} from '../services/updater';

const MOBILE_LANG = 'zh';
const CANCEL_ESCALATE_MS = 1500;

const KEY_GAME_MODE = 'tarkov_mobile_game_mode';
const KEY_SELECTED_GUN = 'tarkov_mobile_selected_gun';
const KEY_PARAMS = 'tarkov_mobile_params_v1';
const KEY_FILTER_GLOBAL = 'tarkov_mobile_filter_global_v1';
const KEY_WEAPON_RULES = 'tarkov_mobile_weapon_rules_v1';

interface WeaponModRules {
  included: string[];
  excluded: string[];
}

type WeaponRulesMap = Record<string, WeaponModRules>;

interface GlobalFilterPersisted {
  traderLevels: MobileFilterState['traderLevels'];
  playerLevel: number;
  fleaAvailable: boolean;
  barterAvailable: boolean;
  barterExcludeDogtags: boolean;
}

const DEFAULT_BALANCED_PRESET = MOBILE_PRESETS.find((p) => p.id === 'balanced') ?? MOBILE_PRESETS[0];

const DEFAULT_PARAMS: MobileBuildParams = {
  presetId: DEFAULT_BALANCED_PRESET.id,
  ergoWeight: DEFAULT_BALANCED_PRESET.ergoWeight,
  recoilWeight: DEFAULT_BALANCED_PRESET.recoilWeight,
  priceWeight: DEFAULT_BALANCED_PRESET.priceWeight,
  useTchebycheff: DEFAULT_BALANCED_PRESET.useTchebycheff,
  useBudget: false,
  maxPrice: 350000,
  minErgo: 0,
  useMinMag: false,
  minMagCapacity: 30,
  useTrueErgo: false,
  preventOverswing: false,
  precision: 'fast',
  timeLimitSec: 30,
};

const DEFAULT_GLOBAL_FILTER: GlobalFilterPersisted = {
  traderLevels: { ...DEFAULT_TRADER_LEVELS },
  playerLevel: 42,
  fleaAvailable: true,
  barterAvailable: true,
  barterExcludeDogtags: true,
};

const EMPTY_COMPAT: ModCompatibility = {
  conflicts: {},
  slots_by_item: {},
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

function loadInitialGameMode(): GameMode {
  try {
    const raw = localStorage.getItem(KEY_GAME_MODE);
    if (raw === 'regular' || raw === 'pvp-season' || raw === 'pve') {
      return raw;
    }
  } catch {
    // Ignore storage errors
  }
  return 'regular';
}

function loadInitialGunId(): string {
  try {
    return localStorage.getItem(KEY_SELECTED_GUN) ?? '';
  } catch {
    return '';
  }
}

function loadInitialParams(): MobileBuildParams {
  const stored = loadJson<Partial<MobileBuildParams>>(KEY_PARAMS, {});
  return {
    ...DEFAULT_PARAMS,
    ...stored,
    precision:
      stored.precision === 'fast' || stored.precision === 'auto' || stored.precision === 'precise'
        ? stored.precision
        : DEFAULT_PARAMS.precision,
  };
}

function loadInitialGlobalFilter(): GlobalFilterPersisted {
  const stored = loadJson<Partial<GlobalFilterPersisted>>(KEY_FILTER_GLOBAL, {});
  return {
    ...DEFAULT_GLOBAL_FILTER,
    ...stored,
    traderLevels: {
      ...DEFAULT_TRADER_LEVELS,
      ...(stored.traderLevels ?? {}),
    },
  };
}

function loadInitialWeaponRules(): WeaponRulesMap {
  return loadJson<WeaponRulesMap>(KEY_WEAPON_RULES, {});
}

function pickDefaultGunId(guns: readonly Gun[], currentId: string): string {
  if (currentId && guns.some((g) => g.id === currentId)) {
    return currentId;
  }
  const preferred = guns.find(
    (g) => /M4A1|AK-74N|HK 416/i.test(g.name),
  );
  return preferred?.id ?? guns[0]?.id ?? '';
}

function formatUserError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export function useMobileOptimizer() {
  const [activeTab, setActiveTab] = useState<MobileTab>('build');
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Game mode & data state
  const [gameMode, setGameModeState] = useState<GameMode>(loadInitialGameMode);
  const [guns, setGuns] = useState<Gun[]>([]);
  const [selectedGunId, setSelectedGunIdState] = useState<string>(loadInitialGunId);
  const [loadingData, setLoadingData] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [cacheTimestamp, setCacheTimestamp] = useState<number | null>(() =>
    getCacheTimestamp(loadInitialGameMode()),
  );
  const [dataRevision, setDataRevision] = useState<number>(0);

  // Weapon mods state
  const [availableMods, setAvailableMods] = useState<ModInfo[]>([]);
  const [modCompat, setModCompat] = useState<ModCompatibility>(EMPTY_COMPAT);
  const [loadedModsKey, setLoadedModsKey] = useState<string>('');

  // Build parameters & filter state
  const [params, setParams] = useState<MobileBuildParams>(loadInitialParams);
  const [globalFilter, setGlobalFilter] = useState<GlobalFilterPersisted>(loadInitialGlobalFilter);
  const [weaponRules, setWeaponRules] = useState<WeaponRulesMap>(loadInitialWeaponRules);

  // Solve state
  const [solving, setSolving] = useState<boolean>(false);
  const [cancellingSolve, setCancellingSolve] = useState<boolean>(false);
  const [lastOptimizeResponse, setLastOptimizeResponse] = useState<OptimizeResponse | null>(null);
  const [solveError, setSolveError] = useState<string | null>(null);

  // Active build & checklist state
  const [activeBuild, setActiveBuild] = useState<ActiveBuild | null>(null);
  const [checkedKeys, setCheckedKeys] = useState<Set<string>>(() => new Set<string>());

  // Explore / Compare state
  const [exploreIgnore, setExploreIgnore] = useState<ExploreAxisIgnore>('ergo');
  const [exploreSteps, setExploreSteps] = useState<number>(8);
  const [exploring, setExploring] = useState<boolean>(false);
  const [cancellingExplore, setCancellingExplore] = useState<boolean>(false);
  const [exploreProgress, setExploreProgress] = useState<{ launched: number; scheduled: number } | null>(null);
  const [exploreResult, setExploreResult] = useState<ExploreResponse | null>(null);
  const [exploreError, setExploreError] = useState<string | null>(null);

  // OTA Updater state
  const [appVersion, setAppVersion] = useState<string>(getBuildAppVersion);
  const [configuredRepo] = useState<string>(getConfiguredRepo);
  const [mirrorPrefix, setMirrorPrefixState] = useState<string>(getMirrorPrefix);
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({ kind: 'idle' });
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(false);

  // Cancellation & sequencing refs
  const infoSeqRef = useRef<number>(0);
  const modsSeqRef = useRef<number>(0);
  const solveAbortRef = useRef<AbortController | null>(null);
  const solveEscalateRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exploreAbortRef = useRef<AbortController | null>(null);
  const exploreEscalateRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedGunIdRef = useRef<string>(selectedGunId);

  useEffect(() => {
    selectedGunIdRef.current = selectedGunId;
  }, [selectedGunId]);

  const expectedModsKey = selectedGunId ? `${selectedGunId}|${gameMode}|${dataRevision}` : '';
  const loadingMods = Boolean(expectedModsKey) && !loadingData && loadedModsKey !== expectedModsKey;

  const selectedGun = useMemo(
    () => guns.find((g) => g.id === selectedGunId),
    [guns, selectedGunId],
  );

  const currentWeaponRules = useMemo<WeaponModRules>(
    () => weaponRules[selectedGunId] ?? { included: [], excluded: [] },
    [weaponRules, selectedGunId],
  );

  const filter = useMemo<MobileFilterState>(
    () => ({
      ...globalFilter,
      includedModIds: currentWeaponRules.included,
      excludedModIds: currentWeaponRules.excluded,
    }),
    [globalFilter, currentWeaponRules],
  );

  const checklistTotal = useMemo(() => countChecklistRows(activeBuild), [activeBuild]);

  // Persist parameters & filters
  useEffect(() => {
    saveJson(KEY_PARAMS, params);
  }, [params]);

  useEffect(() => {
    saveJson(KEY_FILTER_GLOBAL, globalFilter);
  }, [globalFilter]);

  useEffect(() => {
    saveJson(KEY_WEAPON_RULES, weaponRules);
  }, [weaponRules]);

  // Async fetcher: only calls setState after awaiting external I/O
  const fetchGameData = useCallback(async (mode: GameMode, force: boolean) => {
    const seq = ++infoSeqRef.current;

    try {
      const cleared = await ensureFreshOrClear(mode, force);
      if (seq !== infoSeqRef.current) return;

      const info = await getInfo(mode, MOBILE_LANG);
      if (seq !== infoSeqRef.current) return;

      const existingTs = getCacheTimestamp(mode);
      const ts = cleared || existingTs === null ? recordCacheTimestamp(mode) : existingTs;
      setCacheTimestamp(ts);
      setGuns(info.guns);
      setDataError(null);

      const nextGunId = pickDefaultGunId(info.guns, selectedGunIdRef.current);
      if (nextGunId !== selectedGunIdRef.current) {
        setSelectedGunIdState(nextGunId);
        try {
          localStorage.setItem(KEY_SELECTED_GUN, nextGunId);
        } catch {
          // Ignore storage error
        }
      }
      setDataRevision((r) => r + 1);
    } catch (err) {
      if (seq !== infoSeqRef.current) return;
      if (err instanceof CancellationError) return;
      setDataError(formatUserError(err, '无法加载塔科夫武器数据，请检查网络连接'));
    } finally {
      if (seq === infoSeqRef.current) {
        setLoadingData(false);
        setRefreshing(false);
      }
    }
  }, []);

  // Trigger initial load & reload when gameMode changes
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void fetchGameData(gameMode, false);
      }
    });
    return () => {
      active = false;
    };
  }, [gameMode, fetchGameData]);

  // Load compatible mods whenever selectedGunId, gameMode, or dataRevision changes
  useEffect(() => {
    if (!selectedGunId || loadingData || !expectedModsKey) return;
    const seq = ++modsSeqRef.current;

    void getWeaponMods(selectedGunId, gameMode, MOBILE_LANG, { withCompat: true })
      .then((res) => {
        if (seq !== modsSeqRef.current) return;
        setAvailableMods(res.mods);
        setModCompat({
          conflicts: res.conflicts ?? {},
          slots_by_item: res.slots_by_item ?? {},
        });
      })
      .catch((err) => {
        if (seq !== modsSeqRef.current) return;
        if (err instanceof CancellationError) return;
        setAvailableMods([]);
        setModCompat(EMPTY_COMPAT);
      })
      .finally(() => {
        if (seq === modsSeqRef.current) {
          setLoadedModsKey(expectedModsKey);
        }
      });
  }, [selectedGunId, gameMode, dataRevision, loadingData, expectedModsKey]);

  // Cleanup escalation timers on unmount
  useEffect(() => {
    return () => {
      if (solveEscalateRef.current) clearTimeout(solveEscalateRef.current);
      if (exploreEscalateRef.current) clearTimeout(exploreEscalateRef.current);
    };
  }, []);

  // Startup OTA check (silent, strictly bounded to 4s)
  useEffect(() => {
    let active = true;
    void (async () => {
      const ver = await getCurrentAppVersion();
      if (!active) return;
      setAppVersion(ver);

      const res = await checkLatestRelease({
        mirrorPrefix: getMirrorPrefix(),
        timeoutMs: 4000,
      });
      if (!active) return;
      if (res.hasUpdate && res.release) {
        setUpdateStatus({ kind: 'available', release: res.release });
        setBannerDismissed(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleChangeGameMode = useCallback((mode: GameMode) => {
    if (mode === gameMode) return;
    try {
      localStorage.setItem(KEY_GAME_MODE, mode);
    } catch {
      // Ignore storage error
    }
    setLoadingData(true);
    setDataError(null);
    setCacheTimestamp(getCacheTimestamp(mode));
    setExploreResult(null);
    setLastOptimizeResponse(null);
    setGameModeState(mode);
  }, [gameMode]);

  const handleForceRefresh = useCallback(() => {
    if (refreshing || loadingData) return;
    setRefreshing(true);
    setDataError(null);
    void fetchGameData(gameMode, true);
  }, [gameMode, fetchGameData, loadingData, refreshing]);

  const handleRetryData = useCallback(() => {
    setLoadingData(true);
    setDataError(null);
    void fetchGameData(gameMode, false);
  }, [gameMode, fetchGameData]);

  const handleSelectGun = useCallback((gunId: string) => {
    setSelectedGunIdState(gunId);
    setSolveError(null);
    setExploreError(null);
    setExploreResult(null);
    try {
      localStorage.setItem(KEY_SELECTED_GUN, gunId);
    } catch {
      // Ignore storage error
    }
  }, []);

  const handleSelectPreset = useCallback((presetId: Exclude<PresetId, 'custom'>) => {
    const def = MOBILE_PRESETS.find((p) => p.id === presetId);
    if (!def) return;
    setParams((prev) => ({
      ...prev,
      presetId: def.id,
      ergoWeight: def.ergoWeight,
      recoilWeight: def.recoilWeight,
      priceWeight: def.priceWeight,
      useTchebycheff: def.useTchebycheff,
    }));
  }, []);

  const handlePatchParams = useCallback((patch: Partial<MobileBuildParams>) => {
    setParams((prev) => {
      const next: MobileBuildParams = { ...prev, ...patch };
      const touchedWeight =
        patch.ergoWeight !== undefined ||
        patch.recoilWeight !== undefined ||
        patch.priceWeight !== undefined ||
        patch.useTchebycheff !== undefined;
      if (touchedWeight && patch.presetId === undefined) {
        next.presetId = 'custom';
      }
      return next;
    });
  }, []);

  // Filter actions
  const handleSetTraderLevel = useCallback((trader: TraderKey, level: number) => {
    const clamped = Math.max(0, Math.min(4, Math.round(level)));
    setGlobalFilter((prev) => ({
      ...prev,
      traderLevels: {
        ...prev.traderLevels,
        [trader]: clamped,
      },
    }));
  }, []);

  const handleSetAllTraders = useCallback((level: number) => {
    const clamped = Math.max(0, Math.min(4, Math.round(level)));
    setGlobalFilter((prev) => ({
      ...prev,
      traderLevels: {
        prapor: clamped,
        skier: clamped,
        peacekeeper: clamped,
        mechanic: clamped,
        jaeger: clamped,
        ref: clamped,
      },
    }));
  }, []);

  const handlePatchFilter = useCallback((patch: Partial<MobileFilterState>) => {
    setGlobalFilter((prev) => ({
      traderLevels: patch.traderLevels ?? prev.traderLevels,
      playerLevel: patch.playerLevel ?? prev.playerLevel,
      fleaAvailable: patch.fleaAvailable ?? prev.fleaAvailable,
      barterAvailable: patch.barterAvailable ?? prev.barterAvailable,
      barterExcludeDogtags: patch.barterExcludeDogtags ?? prev.barterExcludeDogtags,
    }));
    if (patch.includedModIds !== undefined || patch.excludedModIds !== undefined) {
      const gunId = selectedGunIdRef.current;
      if (gunId) {
        setWeaponRules((prev) => {
          const existing = prev[gunId] ?? { included: [], excluded: [] };
          return {
            ...prev,
            [gunId]: {
              included: patch.includedModIds ?? existing.included,
              excluded: patch.excludedModIds ?? existing.excluded,
            },
          };
        });
      }
    }
  }, []);

  const handleToggleIncludeMod = useCallback((modId: string) => {
    const gunId = selectedGunIdRef.current;
    if (!gunId) return;
    setWeaponRules((prev) => {
      const current = prev[gunId] ?? { included: [], excluded: [] };
      const exists = current.included.includes(modId);
      const nextIncluded = exists
        ? current.included.filter((id) => id !== modId)
        : [...current.included, modId];
      const nextExcluded = exists
        ? current.excluded
        : current.excluded.filter((id) => id !== modId);
      return {
        ...prev,
        [gunId]: { included: nextIncluded, excluded: nextExcluded },
      };
    });
  }, []);

  const handleToggleExcludeMod = useCallback((modId: string) => {
    const gunId = selectedGunIdRef.current;
    if (!gunId) return;
    setWeaponRules((prev) => {
      const current = prev[gunId] ?? { included: [], excluded: [] };
      const exists = current.excluded.includes(modId);
      const nextExcluded = exists
        ? current.excluded.filter((id) => id !== modId)
        : [...current.excluded, modId];
      const nextIncluded = exists
        ? current.included
        : current.included.filter((id) => id !== modId);
      return {
        ...prev,
        [gunId]: { included: nextIncluded, excluded: nextExcluded },
      };
    });
  }, []);

  const handleClearModRules = useCallback(() => {
    const gunId = selectedGunIdRef.current;
    if (!gunId) return;
    setWeaponRules((prev) => {
      if (!(gunId in prev)) return prev;
      const next = { ...prev };
      delete next[gunId];
      return next;
    });
  }, []);

  const buildDomainState = useCallback((): RequestDomainState => ({
    weaponId: selectedGunId,
    useBudget: params.useBudget,
    maxPrice: params.maxPrice,
    minErgo: params.minErgo,
    useMinMag: params.useMinMag,
    minMagCapacity: params.minMagCapacity,
    useTrueErgo: params.useTrueErgo,
    preventOverswing: params.preventOverswing,
    equipErgoPenalty: 0,
    includedModIds: filter.includedModIds,
    excludedModIds: filter.excludedModIds,
    includedCategories: [],
    excludedCategories: [],
    traderLevels: filter.traderLevels,
    playerLevel: filter.playerLevel,
    fleaAvailable: filter.fleaAvailable,
    barterAvailable: filter.barterAvailable,
    barterExcludeDogtags: filter.barterExcludeDogtags,
  }), [selectedGunId, params, filter]);

  // Optimize solver with safe soft+hard cancel
  const handleSolve = useCallback(async () => {
    if (!selectedGunId || solving) return;

    const controller = new AbortController();
    solveAbortRef.current = controller;
    setSolving(true);
    setCancellingSolve(false);
    setSolveError(null);

    try {
      const request = optimizeRequestOf(buildDomainState(), {
        ergoWeight: params.ergoWeight,
        recoilWeight: params.recoilWeight,
        priceWeight: params.priceWeight,
        useTchebycheff: params.useTchebycheff,
        maxMoa: null,
        precision: params.precision,
        timeLimitSec: params.timeLimitSec,
      });

      const res = await optimize(request, gameMode, MOBILE_LANG, {
        signal: controller.signal,
      });

      setLastOptimizeResponse(res);
      const built = buildFromOptimizeResponse(res, selectedGun);
      if (built) {
        setActiveBuild(built);
        setCheckedKeys(loadCheckedKeys(built.id));
      } else if (res.reason === 'Cancelled by user') {
        setSolveError(null);
      } else if (res.status === 'infeasible') {
        setSolveError('当前条件下无可行配枪方案，请尝试放宽预算、调高商人等级或取消冲突配件。');
      } else {
        setSolveError(res.reason || '未能生成有效配枪方案，请调整参数后重试。');
      }
    } catch (err) {
      if (err instanceof CancellationError) {
        setSolveError(null);
      } else {
        setSolveError(formatUserError(err, '求解过程出错，请重试'));
      }
    } finally {
      if (solveEscalateRef.current) {
        clearTimeout(solveEscalateRef.current);
        solveEscalateRef.current = null;
      }
      solveAbortRef.current = null;
      setSolving(false);
      setCancellingSolve(false);
    }
  }, [selectedGunId, solving, buildDomainState, params, gameMode, selectedGun]);

  const handleCancelSolve = useCallback(() => {
    if (!solving || cancellingSolve) return;
    setCancellingSolve(true);
    solveAbortRef.current?.abort();
    if (solveEscalateRef.current) clearTimeout(solveEscalateRef.current);
    solveEscalateRef.current = setTimeout(() => {
      terminateWorker('Cancelled by user');
    }, CANCEL_ESCALATE_MS);
  }, [solving, cancellingSolve]);

  // Explore Pareto sweep with streaming snapshots & safe soft+hard cancel
  const handleRunExplore = useCallback(async () => {
    if (!selectedGunId || exploring) return;

    const controller = new AbortController();
    exploreAbortRef.current = controller;
    setExploring(true);
    setCancellingExplore(false);
    setExploreError(null);
    setExploreProgress({ launched: 0, scheduled: exploreSteps });

    try {
      const request = exploreRequestOf(buildDomainState(), {
        ignore: exploreIgnore,
        steps: exploreSteps,
        maxMoa: null,
        precision: params.precision,
        timeLimitSec: Math.max(params.timeLimitSec, 45),
        axisLimit: null,
      });

      const res = await explore(request, gameMode, MOBILE_LANG, {
        signal: controller.signal,
        onSnapshot: (raw) => {
          const snap = raw as ExploreSnapshot | null;
          if (!snap || typeof snap !== 'object') return;
          if (typeof snap.launched === 'number' && typeof snap.scheduled === 'number') {
            setExploreProgress({ launched: snap.launched, scheduled: snap.scheduled });
          }
          if (snap.response) {
            setExploreResult(snap.response);
          }
        },
      });

      setExploreResult(res);
      if (res.points.length === 0 && res.reason !== 'Cancelled by user') {
        setExploreError('当前筛选条件下未找到可对比的帕累托方案点，请放宽过滤条件后重试。');
      }
    } catch (err) {
      if (err instanceof CancellationError) {
        const snap = err.snapshot as ExploreSnapshot | null;
        if (snap && typeof snap === 'object' && snap.response && snap.response.points.length > 0) {
          setExploreResult(snap.response);
        }
        setExploreError(null);
      } else {
        setExploreError(formatUserError(err, '帕累托对比计算失败，请重试'));
      }
    } finally {
      if (exploreEscalateRef.current) {
        clearTimeout(exploreEscalateRef.current);
        exploreEscalateRef.current = null;
      }
      exploreAbortRef.current = null;
      setExploring(false);
      setCancellingExplore(false);
      setExploreProgress(null);
    }
  }, [selectedGunId, exploring, exploreSteps, buildDomainState, exploreIgnore, params.precision, params.timeLimitSec, gameMode]);

  const handleCancelExplore = useCallback(() => {
    if (!exploring || cancellingExplore) return;
    setCancellingExplore(true);
    exploreAbortRef.current?.abort();
    if (exploreEscalateRef.current) clearTimeout(exploreEscalateRef.current);
    exploreEscalateRef.current = setTimeout(() => {
      terminateWorker('Cancelled by user');
    }, CANCEL_ESCALATE_MS);
  }, [exploring, cancellingExplore]);

  // Checklist actions
  const handleAdoptPointToChecklist = useCallback(
    (point: ExplorePoint) => {
      const built = buildFromExplorePoint(point, selectedGun);
      setActiveBuild(built);
      setCheckedKeys(loadCheckedKeys(built.id));
      setActiveTab('checklist');
    },
    [selectedGun],
  );

  const handleToggleChecked = useCallback(
    (key: string) => {
      if (!activeBuild) return;
      setCheckedKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
        }
        saveCheckedKeys(activeBuild.id, next);
        return next;
      });
    },
    [activeBuild],
  );

  const handleResetChecked = useCallback(() => {
    if (!activeBuild) return;
    clearCheckedKeys(activeBuild.id);
    setCheckedKeys(new Set<string>());
  }, [activeBuild]);

  // OTA Updater actions
  const handleSaveMirrorPrefix = useCallback((next: string) => {
    const saved = saveMirrorPrefix(next);
    setMirrorPrefixState(saved);
  }, []);

  const handleManualCheckUpdate = useCallback(async () => {
    setUpdateStatus({ kind: 'checking' });
    const res = await checkLatestRelease({
      mirrorPrefix,
      timeoutMs: 4000,
    });
    setAppVersion(res.currentVersion);

    if (res.hasUpdate && res.release) {
      setUpdateStatus({ kind: 'available', release: res.release });
      setBannerDismissed(false);
    } else if (res.error) {
      setUpdateStatus({ kind: 'error', message: res.error });
    } else {
      setUpdateStatus({ kind: 'up-to-date', checkedAt: Date.now() });
    }
  }, [mirrorPrefix]);

  const handleStartUpdate = useCallback(async () => {
    if (
      updateStatus.kind !== 'available' &&
      updateStatus.kind !== 'permission-needed'
    ) {
      return;
    }
    const release = updateStatus.release;
    setBannerDismissed(false);
    setUpdateStatus({ kind: 'downloading', release, progress: 0 });

    try {
      const res = await downloadAndInstallApk(release, mirrorPrefix, (pct) => {
        setUpdateStatus({ kind: 'downloading', release, progress: pct });
      });

      if (res.status === 'permission_required' && res.filePath) {
        setUpdateStatus({
          kind: 'permission-needed',
          release,
          filePath: res.filePath,
        });
      } else if (res.status === 'launched') {
        setUpdateStatus({ kind: 'installing', release });
      } else {
        // browser_opened fallback
        setUpdateStatus({ kind: 'available', release });
      }
    } catch (err) {
      setUpdateStatus({
        kind: 'error',
        message: formatUserError(err, '更新包下载或安装失败，可尝试配置 GitHub 镜像加速'),
      });
    }
  }, [mirrorPrefix, updateStatus]);

  const handleRetryInstall = useCallback(async () => {
    if (updateStatus.kind !== 'permission-needed') return;
    const { release, filePath } = updateStatus;
    try {
      const res = await retryInstallApk(filePath);
      if (res.status === 'launched') {
        setUpdateStatus({ kind: 'installing', release });
      } else {
        setUpdateStatus({ kind: 'permission-needed', release, filePath });
      }
    } catch (err) {
      setUpdateStatus({
        kind: 'error',
        message: formatUserError(err, '调起系统安装失败，请检查安装未知应用权限'),
      });
    }
  }, [updateStatus]);

  const hasUpdate =
    updateStatus.kind === 'available' ||
    updateStatus.kind === 'downloading' ||
    updateStatus.kind === 'installing' ||
    updateStatus.kind === 'permission-needed';

  return {
    // Navigation & modals
    activeTab,
    setActiveTab,
    settingsOpen,
    setSettingsOpen,

    // Mode & data
    gameMode,
    handleChangeGameMode,
    guns,
    selectedGunId,
    selectedGun,
    handleSelectGun,
    loadingData,
    refreshing,
    dataError,
    cacheTimestamp,
    handleForceRefresh,
    handleRetryData,

    // Mods & filters
    availableMods,
    modCompat,
    loadingMods,
    filter,
    handleSetTraderLevel,
    handleSetAllTraders,
    handlePatchFilter,
    handleToggleIncludeMod,
    handleToggleExcludeMod,
    handleClearModRules,

    // Build & solve
    params,
    handleSelectPreset,
    handlePatchParams,
    solving,
    cancellingSolve,
    handleSolve,
    handleCancelSolve,
    lastOptimizeResponse,
    solveError,

    // Checklist
    activeBuild,
    checkedKeys,
    checklistTotal,
    handleToggleChecked,
    handleResetChecked,

    // Compare / Explore
    exploreIgnore,
    setExploreIgnore,
    exploreSteps,
    setExploreSteps,
    exploring,
    cancellingExplore,
    exploreProgress,
    exploreResult,
    exploreError,
    handleRunExplore,
    handleCancelExplore,
    handleAdoptPointToChecklist,

    // Updater
    appVersion,
    configuredRepo,
    mirrorPrefix,
    handleSaveMirrorPrefix,
    updateStatus,
    hasUpdate,
    bannerDismissed,
    setBannerDismissed,
    handleManualCheckUpdate,
    handleStartUpdate,
    handleRetryInstall,
  };
}
