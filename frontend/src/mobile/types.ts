import type {
  ExplorePoint,
  ExploreResponse,
  GameMode,
  Gun,
  ItemDetail,
  ModCompatibility,
  ModInfo,
  OptimizeResponse,
  PrecisionRequest,
  PresetDetail,
  Relaxation,
} from '../api/client';
import type { TraderLevels } from '../solver/types';

export type MobileTab = 'build' | 'filter' | 'checklist' | 'compare';

export interface MobileDiagnosisState {
  readonly running: boolean;
  readonly complete: boolean;
  readonly relaxations: readonly Relaxation[];
}

export type PresetId = 'recoil' | 'ergo' | 'balanced' | 'budget' | 'custom';

export interface PresetDefinition {
  readonly id: Exclude<PresetId, 'custom'>;
  readonly label: string;
  readonly subtitle: string;
  readonly ergoWeight: number;
  readonly recoilWeight: number;
  readonly priceWeight: number;
  readonly useTchebycheff: boolean;
}

export const MOBILE_PRESETS: readonly PresetDefinition[] = [
  {
    id: 'recoil',
    label: '极低后坐',
    subtitle: '极限压枪扫射',
    ergoWeight: 0.1,
    recoilWeight: 1.0,
    priceWeight: 0,
    useTchebycheff: false,
  },
  {
    id: 'ergo',
    label: '高人机',
    subtitle: '极速开镜拉枪',
    ergoWeight: 1.0,
    recoilWeight: 0.1,
    priceWeight: 0,
    useTchebycheff: false,
  },
  {
    id: 'balanced',
    label: '均衡甜点',
    subtitle: '全能帕累托甜点',
    ergoWeight: 0.5,
    recoilWeight: 0.5,
    priceWeight: 0.15,
    useTchebycheff: true,
  },
  {
    id: 'budget',
    label: '预算优先',
    subtitle: '极致性价比配装',
    ergoWeight: 0.3,
    recoilWeight: 0.4,
    priceWeight: 1.0,
    useTchebycheff: false,
  },
] as const;

export type TraderKey = 'prapor' | 'skier' | 'peacekeeper' | 'mechanic' | 'jaeger' | 'ref';

export interface TraderMeta {
  readonly key: TraderKey;
  readonly zhName: string;
  readonly shortName: string;
  readonly avatar: string;
}

export const TRADERS_META: readonly TraderMeta[] = [
  { key: 'prapor', zhName: '普拉波尔', shortName: '俄商', avatar: '/traders/prapor.webp' },
  { key: 'skier', zhName: '斯基尔', shortName: '滑雪者', avatar: '/traders/skier.webp' },
  { key: 'peacekeeper', zhName: '维和者', shortName: '美商', avatar: '/traders/peacekeeper.webp' },
  { key: 'mechanic', zhName: '机械师', shortName: '机械师', avatar: '/traders/mechanic.webp' },
  { key: 'jaeger', zhName: '猎人', shortName: '猎人', avatar: '/traders/jaeger.webp' },
  { key: 'ref', zhName: '裁判', shortName: '裁判', avatar: '/traders/ref.webp' },
] as const;

export const TRADER_ZH_MAP: Readonly<Record<string, string>> = {
  prapor: '普拉波尔',
  skier: '斯基尔',
  peacekeeper: '维和者',
  mechanic: '机械师',
  jaeger: '猎人',
  ref: '裁判',
  therapist: '医生',
  ragman: '服装商',
  fence: '黑商',
  lightkeeper: '灯塔看守人',
  fleamarket: '跳蚤市场',
};

export interface ActiveBuild {
  readonly id: string;
  readonly weaponId: string;
  readonly weaponName: string;
  readonly sourceLabel: string;
  readonly ergonomics: number;
  readonly recoilV: number;
  readonly recoilH: number;
  readonly totalPrice: number;
  readonly totalWeight?: number;
  readonly moa?: number;
  readonly selectedPreset?: PresetDetail;
  readonly selectedItems: readonly ItemDetail[];
  readonly solveTimeMs?: number;
  readonly status?: string;
  readonly reason?: string;
}

export interface ReleaseInfo {
  readonly tagName: string;
  readonly version: string;
  readonly notes: string;
  readonly apkUrl: string;
  readonly apkName: string;
  readonly apkSize: number;
  readonly htmlUrl: string;
}

export type UpdateStatus =
  | { readonly kind: 'idle' }
  | { readonly kind: 'checking' }
  | { readonly kind: 'up-to-date'; readonly checkedAt: number }
  | { readonly kind: 'available'; readonly release: ReleaseInfo }
  | { readonly kind: 'downloading'; readonly release: ReleaseInfo; readonly progress: number }
  | { readonly kind: 'installing'; readonly release: ReleaseInfo }
  | { readonly kind: 'permission-needed'; readonly release: ReleaseInfo; readonly filePath: string }
  | { readonly kind: 'error'; readonly message: string };

export type ExploreAxisIgnore = 'price' | 'recoil' | 'ergo';

export interface MobileBuildParams {
  presetId: PresetId;
  ergoWeight: number;
  recoilWeight: number;
  priceWeight: number;
  useTchebycheff: boolean;
  useBudget: boolean;
  maxPrice: number;
  minErgo: number;
  useMinMag: boolean;
  minMagCapacity: number;
  useTrueErgo: boolean;
  preventOverswing: boolean;
  precision: PrecisionRequest;
  timeLimitSec: number;
}

export interface MobileFilterState {
  traderLevels: TraderLevels;
  playerLevel: number;
  fleaAvailable: boolean;
  barterAvailable: boolean;
  barterExcludeDogtags: boolean;
  includedModIds: string[];
  excludedModIds: string[];
  /** Global stash items owned by the player (0 roubles, bypasses trader/flea limits). */
  ownedModIds: string[];
}

export interface BuildTabProps {
  guns: readonly Gun[];
  selectedGunId: string;
  onSelectGun: (gunId: string) => void;
  loadingData: boolean;
  dataError: string | null;
  onRetryData: () => void;
  params: MobileBuildParams;
  onSelectPreset: (presetId: Exclude<PresetId, 'custom'>) => void;
  onPatchParams: (patch: Partial<MobileBuildParams>) => void;
  solving: boolean;
  cancelling: boolean;
  onSolve: () => void;
  onCancelSolve: () => void;
  lastOptimizeResponse: OptimizeResponse | null;
  activeBuild: ActiveBuild | null;
  solveError: string | null;
  diagnosis: MobileDiagnosisState;
  onApplyRelaxation: (relaxation: Relaxation) => void;
  onJumpToChecklist: () => void;
  includedCount: number;
  excludedCount: number;
  ownedCompatibleCount: number;
  onOpenFilterTab: () => void;
}

export interface FilterTabProps {
  selectedGun: Gun | undefined;
  availableMods: readonly ModInfo[];
  modCompat: ModCompatibility;
  loadingMods: boolean;
  filter: MobileFilterState;
  onSetTraderLevel: (trader: TraderKey, level: number) => void;
  onSetAllTraders: (level: number) => void;
  onPatchFilter: (patch: Partial<MobileFilterState>) => void;
  onToggleIncludeMod: (modId: string) => void;
  onToggleExcludeMod: (modId: string) => void;
  onToggleOwnedMod: (modId: string) => void;
  onClearModRules: () => void;
  onClearCurrentGunOwnedMods: () => void;
}

export interface ChecklistTabProps {
  activeBuild: ActiveBuild | null;
  checkedKeys: ReadonlySet<string>;
  onToggleChecked: (key: string) => void;
  onResetChecked: () => void;
  onGoToBuild: () => void;
}

export interface CompareTabProps {
  selectedGun: Gun | undefined;
  exploreIgnore: ExploreAxisIgnore;
  onChangeIgnore: (ignore: ExploreAxisIgnore) => void;
  exploreSteps: number;
  onChangeSteps: (steps: number) => void;
  exploring: boolean;
  cancelling: boolean;
  exploreProgress: { launched: number; scheduled: number } | null;
  exploreResult: ExploreResponse | null;
  exploreError: string | null;
  onRunExplore: () => void;
  onCancelExplore: () => void;
  onAdoptPointToChecklist: (point: ExplorePoint) => void;
}

export interface TopBarProps {
  gameMode: GameMode;
  onChangeGameMode: (mode: GameMode) => void;
  cacheTimestamp: number | null;
  loadingData: boolean;
  refreshing: boolean;
  onForceRefresh: () => void;
  onOpenSettings: () => void;
  hasUpdate: boolean;
}
