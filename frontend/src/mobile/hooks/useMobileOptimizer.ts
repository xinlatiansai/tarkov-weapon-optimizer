import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CancellationError,
  diagnose,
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
  InfeasibleDiagnosis,
  ModCompatibility,
  ModInfo,
  OptimizeRequest,
  OptimizeResponse,
  Relaxation,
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
  MobileDiagnosisState,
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
const KEY_OWNED_MODS = 'tarkov_mobile_owned_mods_v1';

const EMPTY_DIAGNOSIS: MobileDiagnosisState = {
  running: false,
  complete: false,
  relaxations: [],
};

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

function loadInitialOwnedMods(): string[] {
  const raw = loadJson<unknown>(KEY_OWNED_MODS, []);
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((id): id is string => typeof id === 'string' && id.length > 0))];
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
  const [ownedModIds, setOwnedModIds] = useState<string[]>(loadInitialOwnedMods);

  // Solve & infeasible diagnosis state
  const [solving, setSolving] = useState<boolean>(false);
  const [cancellingSolve, setCancellingSolve] = useState<boolean>(false);
  const [lastOptimizeResponse, setLastOptimizeResponse] = useState<OptimizeResponse | null>(null);
  const [solveError, setSolveError] = useState<string | null>(null);
  const [diagnosis, setDiagnosis] = useState<MobileDiagnosisState>(EMPTY_DIAGNOSIS);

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
  const diagnoseAbortRef = useRef<AbortController | null>(null);
  const diagnoseSeqRef = useRef<number>(0);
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
      ownedModIds,
    }),
    [globalFilter, currentWeaponRules, ownedModIds],
  );

  const ownedCompatibleCount = useMemo(() => {
    if (ownedModIds.length === 0 || availableMods.length === 0) return 0;
    const ownedSet = new Set(ownedModIds);
    let count = 0;
    for (const m of availableMods) {
      if (ownedSet.has(m.id)) count += 1;
    }
    return count;
  }, [ownedModIds, availableMods]);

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

  useEffect(() => {
    saveJson(KEY_OWNED_MODS, ownedModIds);
  }, [ownedModIds]);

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

  const cancelDiagnosis = useCallback(() => {
    diagnoseSeqRef.current += 1;
    if (diagnoseAbortRef.current) {
      diagnoseAbortRef.current.abort();
      diagnoseAbortRef.current = null;
    }
    setDiagnosis(EMPTY_DIAGNOSIS);
  }, []);

  // Cleanup escalation timers and active diagnosis on unmount
  useEffect(() => {
    return () => {
      if (solveEscalateRef.current) clearTimeout(solveEscalateRef.current);
      if (exploreEscalateRef.current) clearTimeout(exploreEscalateRef.current);
      diagnoseAbortRef.current?.abort();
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
    cancelDiagnosis();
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
  }, [gameMode, cancelDiagnosis]);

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
    cancelDiagnosis();
    setSelectedGunIdState(gunId);
    setSolveError(null);
    setExploreError(null);
    setExploreResult(null);
    try {
      localStorage.setItem(KEY_SELECTED_GUN, gunId);
    } catch {
      // Ignore storage error
    }
  }, [cancelDiagnosis]);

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
    if (patch.ownedModIds !== undefined) {
      setOwnedModIds([...new Set(patch.ownedModIds)]);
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

  const handleToggleOwnedMod = useCallback((modId: string) => {
    setOwnedModIds((prev) =>
      prev.includes(modId) ? prev.filter((id) => id !== modId) : [...prev, modId],
    );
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

  const handleClearCurrentGunOwnedMods = useCallback(() => {
    if (availableMods.length === 0) return;
    const compatIds = new Set(availableMods.map((m) => m.id));
    setOwnedModIds((prev) => prev.filter((id) => !compatIds.has(id)));
  }, [availableMods]);

  const buildDomainState = useCallback(
    (
      overrideParams?: MobileBuildParams,
      overrideFilter?: MobileFilterState,
    ): RequestDomainState => {
      const p = overrideParams ?? params;
      const f = overrideFilter ?? filter;
      return {
        weaponId: selectedGunId,
        useBudget: p.useBudget,
        maxPrice: p.maxPrice,
        minErgo: p.minErgo,
        useMinMag: p.useMinMag,
        minMagCapacity: p.minMagCapacity,
        useTrueErgo: p.useTrueErgo,
        preventOverswing: p.preventOverswing,
        equipErgoPenalty: 0,
        includedModIds: f.includedModIds,
        excludedModIds: f.excludedModIds,
        includedCategories: [],
        excludedCategories: [],
        traderLevels: f.traderLevels,
        playerLevel: f.playerLevel,
        fleaAvailable: f.fleaAvailable,
        barterAvailable: f.barterAvailable,
        barterExcludeDogtags: f.barterExcludeDogtags,
      };
    },
    [selectedGunId, params, filter],
  );

  const runInfeasibleDiagnosis = useCallback(
    async (failedRequest: OptimizeRequest, mode: GameMode) => {
      const seq = ++diagnoseSeqRef.current;
      diagnoseAbortRef.current?.abort();
      const controller = new AbortController();
      diagnoseAbortRef.current = controller;
      setDiagnosis({ running: true, complete: false, relaxations: [] });

      try {
        const result = await diagnose(
          failedRequest,
          mode,
          MOBILE_LANG,
          {
            signal: controller.signal,
            onSnapshot: (raw) => {
              if (seq !== diagnoseSeqRef.current) return;
              const snap = raw as InfeasibleDiagnosis | null;
              if (!snap || typeof snap !== 'object' || !Array.isArray(snap.relaxations)) return;
              setDiagnosis({
                running: true,
                complete: Boolean(snap.complete),
                relaxations: snap.relaxations,
              });
            },
          },
          'all',
        );
        if (seq !== diagnoseSeqRef.current) return;
        setDiagnosis({
          running: false,
          complete: result.complete,
          relaxations: result.relaxations,
        });
      } catch (err) {
        if (seq !== diagnoseSeqRef.current) return;
        if (err instanceof CancellationError) {
          const snap = err.snapshot as InfeasibleDiagnosis | null;
          setDiagnosis({
            running: false,
            complete: false,
            relaxations: Array.isArray(snap?.relaxations) ? snap.relaxations : [],
          });
        } else {
          setDiagnosis({ running: false, complete: true, relaxations: [] });
        }
      } finally {
        if (diagnoseAbortRef.current === controller) {
          diagnoseAbortRef.current = null;
        }
      }
    },
    [],
  );

  // Optimize solver with safe soft+hard cancel & automatic infeasible diagnosis
  const handleSolve = useCallback(
    async (overrides?: {
      params?: MobileBuildParams;
      filter?: MobileFilterState;
    }) => {
      if (!selectedGunId || solving) return;

      cancelDiagnosis();
      const controller = new AbortController();
      solveAbortRef.current = controller;
      setSolving(true);
      setCancellingSolve(false);
      setSolveError(null);

      const effectiveParams = overrides?.params ?? params;
      const effectiveFilter = overrides?.filter ?? filter;

      try {
        const baseReq = optimizeRequestOf(buildDomainState(effectiveParams, effectiveFilter), {
          ergoWeight: effectiveParams.ergoWeight,
          recoilWeight: effectiveParams.recoilWeight,
          priceWeight: effectiveParams.priceWeight,
          useTchebycheff: effectiveParams.useTchebycheff,
          maxMoa: null,
          precision: effectiveParams.precision,
          timeLimitSec: effectiveParams.timeLimitSec,
        });
        const request: OptimizeRequest =
          effectiveFilter.ownedModIds.length > 0
            ? { ...baseReq, owned_items: effectiveFilter.ownedModIds }
            : baseReq;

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
          setSolveError('当前条件下无可行配枪方案，正在自动诊断卡死原因...');
          void runInfeasibleDiagnosis(request, gameMode);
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
    },
    [
      selectedGunId,
      solving,
      cancelDiagnosis,
      buildDomainState,
      params,
      filter,
      gameMode,
      selectedGun,
      runInfeasibleDiagnosis,
    ],
  );

  const handleApplyRelaxation = useCallback(
    (relaxation: Relaxation) => {
      cancelDiagnosis();
      const gunId = selectedGunIdRef.current;
      let nextParams = params;
      let nextFilter = filter;

      switch (relaxation.kind) {
        case 'max_price':
          nextParams = { ...params, useBudget: true, maxPrice: relaxation.value };
          setParams(nextParams);
          break;
        case 'min_ergonomics':
          nextParams = { ...params, minErgo: Math.max(0, relaxation.value) };
          setParams(nextParams);
          break;
        case 'min_mag_capacity':
          nextParams =
            relaxation.value > 0
              ? { ...params, useMinMag: true, minMagCapacity: relaxation.value }
              : { ...params, useMinMag: false };
          setParams(nextParams);
          break;
        case 'prevent_overswing':
          nextParams = { ...params, preventOverswing: false };
          setParams(nextParams);
          break;
        case 'include_items':
          nextFilter = { ...filter, includedModIds: [] };
          if (gunId) {
            setWeaponRules((prev) => {
              const cur = prev[gunId] ?? { included: [], excluded: [] };
              return { ...prev, [gunId]: { ...cur, included: [] } };
            });
          }
          break;
        case 'exclude_items':
          nextFilter = { ...filter, excludedModIds: [] };
          if (gunId) {
            setWeaponRules((prev) => {
              const cur = prev[gunId] ?? { included: [], excluded: [] };
              return { ...prev, [gunId]: { ...cur, excluded: [] } };
            });
          }
          break;
        case 'flea_available':
          nextFilter = { ...filter, fleaAvailable: true };
          setGlobalFilter((prev) => ({ ...prev, fleaAvailable: true }));
          break;
        case 'barter_available':
          nextFilter = { ...filter, barterAvailable: true };
          setGlobalFilter((prev) => ({ ...prev, barterAvailable: true }));
          break;
        case 'barter_exclude_dogtags':
          nextFilter = { ...filter, barterExcludeDogtags: false };
          setGlobalFilter((prev) => ({ ...prev, barterExcludeDogtags: false }));
          break;
        case 'player_level': {
          const clamped = Math.max(1, Math.min(79, Math.round(relaxation.value)));
          nextFilter = { ...filter, playerLevel: clamped };
          setGlobalFilter((prev) => ({ ...prev, playerLevel: clamped }));
          break;
        }
        case 'trader_levels': {
          const nextLevels = { ...filter.traderLevels, ...relaxation.levels };
          nextFilter = { ...filter, traderLevels: nextLevels };
          setGlobalFilter((prev) => ({
            ...prev,
            traderLevels: { ...prev.traderLevels, ...relaxation.levels },
          }));
          break;
        }
        default:
          return;
      }

      void handleSolve({ params: nextParams, filter: nextFilter });
    },
    [cancelDiagnosis, params, filter, handleSolve],
  );

  const handleCancelSolve = useCallback(() => {
    cancelDiagnosis();
    if (!solving || cancellingSolve) return;
    setCancellingSolve(true);
    solveAbortRef.current?.abort();
    if (solveEscalateRef.current) clearTimeout(solveEscalateRef.current);
    solveEscalateRef.current = setTimeout(() => {
      terminateWorker('Cancelled by user');
    }, CANCEL_ESCALATE_MS);
  }, [solving, cancellingSolve, cancelDiagnosis]);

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
      const baseExploreReq = exploreRequestOf(buildDomainState(), {
        ignore: exploreIgnore,
        steps: exploreSteps,
        maxMoa: null,
        precision: params.precision,
        timeLimitSec: Math.max(params.timeLimitSec, 45),
        axisLimit: null,
      });
      const request =
        filter.ownedModIds.length > 0
          ? { ...baseExploreReq, owned_items: filter.ownedModIds }
          : baseExploreReq;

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
        setExploreError('当前筛选条件下未找到可对比的帕累托方案点，请放宽过滤条件或标记仓库已有配件后重试。');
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
  }, [
    selectedGunId,
    exploring,
    exploreSteps,
    buildDomainState,
    exploreIgnore,
    params.precision,
    params.timeLimitSec,
    filter.ownedModIds,
    gameMode,
  ]);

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
    ownedCompatibleCount,
    handleSetTraderLevel,
    handleSetAllTraders,
    handlePatchFilter,
    handleToggleIncludeMod,
    handleToggleExcludeMod,
    handleToggleOwnedMod,
    handleClearModRules,
    handleClearCurrentGunOwnedMods,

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
    diagnosis,
    handleApplyRelaxation,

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
