import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Gun, PrecisionRequest } from '../../api/client';
import { formatPrice } from '../../components/common/statFormat';
import { MOBILE_PRESETS } from '../types';
import type { BuildTabProps } from '../types';
import {
  formatDurationMs,
  formatRelaxationAction,
  formatSolveDiagnostic,
  isImeComposingEnter,
} from './shared';
import './tabs.css';

const PRECISION_OPTIONS: readonly { value: PrecisionRequest; label: string }[] = [
  { value: 'fast', label: '快速 [默认]' },
  { value: 'auto', label: '自动' },
  { value: 'precise', label: '精确' },
];

const PRECISION_SHORT_LABEL: Readonly<Record<PrecisionRequest, string>> = {
  fast: '快速模式',
  auto: '自动模式',
  precise: '精确模式',
};

const QUICK_BUDGETS = [150_000, 300_000, 500_000, 1_000_000] as const;
const QUICK_MAGS = [20, 30, 45, 60] as const;

interface WeaponPickerDrawerProps {
  open: boolean;
  guns: readonly Gun[];
  selectedGunId: string;
  onSelect: (gunId: string) => void;
  onClose: () => void;
}

const WeaponPickerDrawer: React.FC<WeaponPickerDrawerProps> = ({
  open,
  guns,
  selectedGunId,
  onSelect,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const searchId = useId();

  const [query, setQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('ALL');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    dialog.addEventListener('close', handleClose);

    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, [onClose]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of guns) {
      const cat = g.category || '其他武器';
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [guns]);

  const groupedGuns = useMemo(() => {
    const q = query.trim().toLowerCase();
    const groups = new Map<string, Gun[]>();

    for (const g of guns) {
      const cat = g.category || '其他武器';
      if (activeCategory !== 'ALL' && cat !== activeCategory) continue;
      if (q) {
        const hay = `${g.name} ${g.caliber} ${cat}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const list = groups.get(cat);
      if (list) list.push(g);
      else groups.set(cat, [g]);
    }

    return Array.from(groups.entries()).sort((a, b) => {
      const aSelected = a[1].some((g) => g.id === selectedGunId) ? 1 : 0;
      const bSelected = b[1].some((g) => g.id === selectedGunId) ? 1 : 0;
      if (aSelected !== bSelected) return bSelected - aSelected;
      return b[1].length - a[1].length;
    });
  }, [guns, query, activeCategory, selectedGunId]);

  const totalMatches = useMemo(
    () => groupedGuns.reduce((acc, [, list]) => acc + list.length, 0),
    [groupedGuns],
  );

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (isImeComposingEnter(e)) return;
      e.preventDefault();
      e.currentTarget.blur();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="mtab-drawer"
      aria-labelledby={titleId}
      {...({ closedby: 'closerequest' } as Record<string, string>)}
    >
      <div className="mtab-drawer-header">
        <div className="mtab-drawer-top">
          <h1 id={titleId} className="mtab-drawer-title">
            选择枪械 <span className="mtab-badge mtab-num">{totalMatches}</span>
          </h1>
          <button
            type="button"
            className="mtab-btn"
            onClick={() => dialogRef.current?.close()}
            aria-label="关闭枪械选择器"
          >
            关闭
          </button>
        </div>

        <div className="mtab-search-wrap">
          <label htmlFor={searchId} className="mtab-visually-hidden">
            搜索武器名称或口径
          </label>
          <input
            id={searchId}
            ref={searchInputRef}
            type="search"
            className="mtab-search-input"
            placeholder="搜中文枪名、口径 (如 M4、5.56、AK)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className="mtab-search-clear"
              onClick={() => {
                setQuery('');
                searchInputRef.current?.focus();
              }}
              aria-label="清空搜索"
            >
              ×
            </button>
          )}
        </div>

        {categories.length > 1 && (
          <div
            className="mtab-hscroll"
            role="region"
            aria-label="按武器类别筛选"
            tabIndex={0}
          >
            <button
              type="button"
              className={`mtab-seg-btn${activeCategory === 'ALL' ? ' is-active' : ''}`}
              onClick={() => setActiveCategory('ALL')}
            >
              全部 ({guns.length})
            </button>
            {categories.map(([cat, count]) => (
              <button
                key={cat}
                type="button"
                className={`mtab-seg-btn${activeCategory === cat ? ' is-active' : ''}`}
                onClick={() => setActiveCategory(cat)}
              >
                {cat} ({count})
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mtab-drawer-body">
        {groupedGuns.length === 0 ? (
          <div className="mtab-empty">
            <p className="mtab-section-sub">未找到匹配的枪械，试试换个关键词或口径。</p>
            {(query || activeCategory !== 'ALL') && (
              <button
                type="button"
                className="mtab-btn"
                onClick={() => {
                  setQuery('');
                  setActiveCategory('ALL');
                }}
              >
                重置筛选
              </button>
            )}
          </div>
        ) : (
          groupedGuns.map(([cat, list]) => (
            <section key={cat} className="mtab-field" aria-label={cat}>
              <div className="mtab-card-header">
                <h2 className="mtab-section-title">{cat}</h2>
                <span className="mtab-badge mtab-num">{list.length}</span>
              </div>
              {list.map((gun) => {
                const isSelected = gun.id === selectedGunId;
                const thumb = gun.image || gun.icon;
                return (
                  <button
                    key={gun.id}
                    type="button"
                    className={`mtab-weapon-option${isSelected ? ' is-selected' : ''}`}
                    onClick={() => {
                      onSelect(gun.id);
                      dialogRef.current?.close();
                    }}
                  >
                    <div className="mtab-weapon-thumb">
                      {thumb ? (
                        <img src={thumb} alt="" loading="lazy" />
                      ) : (
                        <span className="mtab-section-sub">枪械</span>
                      )}
                    </div>
                    <div className="mtab-weapon-meta">
                      <span className="mtab-weapon-name">{gun.name}</span>
                      <div className="mtab-weapon-tags">
                        {gun.caliber && <span className="mtab-badge mtab-badge-gold">{gun.caliber}</span>}
                        {isSelected && <span className="mtab-badge mtab-badge-green">当前已选</span>}
                      </div>
                    </div>
                  </button>
                );
              })}
            </section>
          ))
        )}
      </div>
    </dialog>
  );
};

export const BuildTab: React.FC<BuildTabProps> = ({
  guns,
  selectedGunId,
  onSelectGun,
  loadingData,
  dataError,
  onRetryData,
  params,
  onSelectPreset,
  onPatchParams,
  solving,
  cancelling,
  onSolve,
  onCancelSolve,
  lastOptimizeResponse,
  activeBuild,
  solveError,
  diagnosis,
  onApplyRelaxation,
  onJumpToChecklist,
  includedCount,
  excludedCount,
  ownedCompatibleCount,
  onOpenFilterTab,
}) => {
  const [weaponPickerOpen, setWeaponPickerOpen] = useState(false);
  const handleCloseWeaponPicker = useCallback(() => setWeaponPickerOpen(false), []);

  const selectedGun = useMemo(
    () => guns.find((g) => g.id === selectedGunId),
    [guns, selectedGunId],
  );

  const diagnostic = useMemo(() => {
    const responseForDiagnostic =
      activeBuild && lastOptimizeResponse?.status === 'optimal'
        ? undefined
        : lastOptimizeResponse;
    return formatSolveDiagnostic(
      responseForDiagnostic?.status,
      responseForDiagnostic?.reason,
      solveError,
    );
  }, [activeBuild, lastOptimizeResponse, solveError]);

  const relaxationItems = useMemo(
    () =>
      diagnosis.relaxations
        .map((r, idx) => {
          const label = formatRelaxationAction(r);
          return label ? { key: `${r.kind}-${idx}`, label, relaxation: r } : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null),
    [diagnosis.relaxations],
  );

  const activeAdvancedCount = useMemo(() => {
    let n = 0;
    if (params.useBudget) n += 1;
    if (params.minErgo > 0) n += 1;
    if (params.useMinMag) n += 1;
    if (params.useTrueErgo) n += 1;
    if (params.preventOverswing) n += 1;
    if (params.precision !== 'fast') n += 1;
    return n;
  }, [params]);

  const thumbUrl = selectedGun?.image || selectedGun?.icon;
  const totalRuleCount = includedCount + excludedCount + ownedCompatibleCount;

  const displayTimeMs = activeBuild?.solveTimeMs ?? lastOptimizeResponse?.solve_time_ms;

  return (
    <div className="mtab-page">
      {/* Data Error Banner */}
      {dataError && (
        <div className="mtab-alert mtab-alert-error" role="alert">
          <strong>数据加载失败：{dataError}</strong>
          <button type="button" className="mtab-btn" onClick={onRetryData}>
            重新加载数据
          </button>
        </div>
      )}

      {/* 1. Weapon Selector Card */}
      <button
        type="button"
        className="mtab-weapon-trigger"
        onClick={() => setWeaponPickerOpen(true)}
        disabled={loadingData && guns.length === 0}
        aria-label="选择武器"
      >
        <div className="mtab-weapon-thumb">
          {thumbUrl ? (
            <img src={thumbUrl} alt="" />
          ) : (
            <span className="mtab-section-sub">{loadingData ? '载入' : '选枪'}</span>
          )}
        </div>
        <div className="mtab-weapon-meta">
          <span className="mtab-section-sub">当前枪械 · 点击切换</span>
          <span className="mtab-weapon-name">
            {selectedGun
              ? selectedGun.name
              : loadingData
                ? '正在加载武器库...'
                : '请选择一把枪械'}
          </span>
          {selectedGun && (
            <div className="mtab-weapon-tags">
              {selectedGun.caliber && (
                <span className="mtab-badge mtab-badge-gold">{selectedGun.caliber}</span>
              )}
              {selectedGun.category && (
                <span className="mtab-badge">{selectedGun.category}</span>
              )}
            </div>
          )}
        </div>
        <span className="mtab-chevron" aria-hidden="true">
          ▾
        </span>
      </button>

      {/* 2. Big 2x2 Preset Pills */}
      <section className="mtab-card" aria-label="配枪目标预设">
        <div className="mtab-card-header">
          <h2 className="mtab-section-title">配枪目标预设</h2>
          {params.presetId === 'custom' && (
            <span className="mtab-badge mtab-badge-gold">自定义权重</span>
          )}
        </div>

        <div className="mtab-preset-grid">
          {MOBILE_PRESETS.map((preset) => {
            const active = params.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                className={`mtab-preset-pill${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => onSelectPreset(preset.id)}
              >
                <span className="mtab-preset-label">{preset.label}</span>
                <span className="mtab-preset-sub">{preset.subtitle}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Primary Action Area (Start Solve / High-contrast Cancel) */}
      <section className="mtab-card" aria-label="开始配枪">
        <div className="mtab-quick-meta-row">
          <span className="mtab-badge mtab-badge-gold">
            {PRECISION_SHORT_LABEL[params.precision]} · {params.timeLimitSec}s
          </span>
          <button
            type="button"
            className="mtab-inline-chip-btn"
            onClick={onOpenFilterTab}
            aria-label="打开筛选页管理仓库已有、必选和禁用配件"
          >
            <span>配件</span>
            {totalRuleCount > 0 ? (
              <>
                {ownedCompatibleCount > 0 && (
                  <span className="mtab-badge mtab-badge-gold">已有 {ownedCompatibleCount}</span>
                )}
                {includedCount > 0 && (
                  <span className="mtab-badge mtab-badge-green">必选 {includedCount}</span>
                )}
                {excludedCount > 0 && (
                  <span className="mtab-badge mtab-badge-red">禁用 {excludedCount}</span>
                )}
              </>
            ) : (
              <span className="mtab-section-sub">已有/必选</span>
            )}
          </button>
        </div>

        {solving ? (
          <button
            type="button"
            className="mtab-btn mtab-btn-full mtab-btn-danger-pulse"
            onClick={onCancelSolve}
            disabled={cancelling}
          >
            {cancelling ? '正在取消计算...' : '■ 取消计算'}
          </button>
        ) : (
          <button
            type="button"
            className="mtab-btn mtab-btn-full mtab-btn-primary"
            onClick={onSolve}
            disabled={!selectedGunId || loadingData}
          >
            开始配枪
          </button>
        )}
      </section>

      {/* 4. Smart Infeasible Diagnosis & Error Banner */}
      {diagnostic && !solving && (
        <section className="mtab-alert mtab-alert-error" role="alert">
          <strong>{diagnostic.title}</strong>

          {diagnosis.running && (
            <div className="mtab-diag-status">
              <span className="mtab-diag-dot" aria-hidden="true" />
              <span>正在自动反推卡死原因，寻找最小调整方案...</span>
            </div>
          )}

          {relaxationItems.length > 0 && (
            <div className="mtab-diag-box">
              <span className="mtab-diag-heading">
                点击任意一项最小放宽建议，即可自动调整并重新配枪：
              </span>
              <div className="mtab-diag-actions">
                {relaxationItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className="mtab-btn mtab-diag-btn"
                    onClick={() => onApplyRelaxation(item.relaxation)}
                  >
                    ⚡ {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!diagnosis.running && diagnosis.complete && relaxationItems.length === 0 && (
            <p style={{ margin: 0, fontSize: 13 }}>
              单一放宽某项条件仍无法凑齐完整枪械（通常是多项限制同时卡死，或低级商人下缺少多个核心基础件）。建议先标记战局捡到的「仓库已有」配件，或同时放宽多项条件。
            </p>
          )}

          {!diagnosis.running && relaxationItems.length === 0 && (
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              {diagnostic.hints.map((hint, idx) => (
                <li key={idx}>{hint}</li>
              ))}
            </ul>
          )}

          <button type="button" className="mtab-btn" onClick={onOpenFilterTab}>
            前往「过滤」标记仓库已有配件或调整商人等级 →
          </button>
        </section>
      )}

      {/* 5. Quick Build Result Summary Card */}
      {activeBuild && (
        <section className="mtab-card" aria-label="配枪结果速览">
          <div className="mtab-card-header">
            <h2 className="mtab-section-title">配枪结果速览</h2>
            <span className="mtab-badge mtab-badge-gold">{activeBuild.sourceLabel}</span>
          </div>

          <div className="mtab-stat-grid">
            <div className="mtab-stat-box">
              <span className="mtab-stat-label">总价</span>
              <span className="mtab-stat-val mtab-stat-val-gold">
                {formatPrice(activeBuild.totalPrice)}
              </span>
            </div>
            <div className="mtab-stat-box">
              <span className="mtab-stat-label">人机工效</span>
              <span className="mtab-stat-val mtab-stat-val-green">
                {activeBuild.ergonomics.toFixed(1)}
              </span>
            </div>
            <div className="mtab-stat-box">
              <span className="mtab-stat-label">垂直后坐</span>
              <span className="mtab-stat-val">{activeBuild.recoilV.toFixed(1)}</span>
            </div>
            <div className="mtab-stat-box">
              <span className="mtab-stat-label">水平后坐</span>
              <span className="mtab-stat-val">{activeBuild.recoilH.toFixed(1)}</span>
            </div>
          </div>

          <div className="mtab-stat-grid-3">
            <div className="mtab-stat-box">
              <span className="mtab-stat-label">重量</span>
              <span className="mtab-stat-val" style={{ fontSize: 14 }}>
                {activeBuild.totalWeight !== undefined
                  ? `${activeBuild.totalWeight.toFixed(2)} kg`
                  : '—'}
              </span>
            </div>
            <div className="mtab-stat-box">
              <span className="mtab-stat-label">MOA</span>
              <span className="mtab-stat-val" style={{ fontSize: 14 }}>
                {activeBuild.moa !== undefined ? activeBuild.moa.toFixed(2) : '—'}
              </span>
            </div>
            <div className="mtab-stat-box">
              <span className="mtab-stat-label">耗时</span>
              <span className="mtab-stat-val" style={{ fontSize: 14 }}>
                {formatDurationMs(displayTimeMs)}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="mtab-btn mtab-btn-full mtab-btn-success"
            onClick={onJumpToChecklist}
          >
            查看购买清单 ({activeBuild.selectedItems.length} 件配件) →
          </button>
        </section>
      )}

      {/* 6. Collapsible Advanced Settings (collapsed by default) */}
      <details className="mtab-details">
        <summary className="mtab-details-summary">
          <span>
            高级设置
            {activeAdvancedCount > 0 && (
              <span className="mtab-badge mtab-badge-gold" style={{ marginLeft: 8 }}>
                已启 {activeAdvancedCount} 项
              </span>
            )}
          </span>
          <span className="mtab-details-caret" aria-hidden="true">
            ▾
          </span>
        </summary>

        <div className="mtab-details-body">
          {/* Weights */}
          <div className="mtab-field">
            <div className="mtab-field-row">
              <label htmlFor="mtab-ergo-w" className="mtab-field-label">
                人机权重
              </label>
              <span className="mtab-field-value">{params.ergoWeight.toFixed(2)}</span>
            </div>
            <input
              id="mtab-ergo-w"
              type="range"
              className="mtab-range"
              min={0}
              max={1}
              step={0.05}
              value={params.ergoWeight}
              onChange={(e) =>
                onPatchParams({
                  presetId: 'custom',
                  ergoWeight: Number(e.target.value),
                })
              }
            />
          </div>

          <div className="mtab-field">
            <div className="mtab-field-row">
              <label htmlFor="mtab-recoil-w" className="mtab-field-label">
                后坐力权重
              </label>
              <span className="mtab-field-value">{params.recoilWeight.toFixed(2)}</span>
            </div>
            <input
              id="mtab-recoil-w"
              type="range"
              className="mtab-range"
              min={0}
              max={1}
              step={0.05}
              value={params.recoilWeight}
              onChange={(e) =>
                onPatchParams({
                  presetId: 'custom',
                  recoilWeight: Number(e.target.value),
                })
              }
            />
          </div>

          <div className="mtab-field">
            <div className="mtab-field-row">
              <label htmlFor="mtab-price-w" className="mtab-field-label">
                价格权重
              </label>
              <span className="mtab-field-value">{params.priceWeight.toFixed(2)}</span>
            </div>
            <input
              id="mtab-price-w"
              type="range"
              className="mtab-range"
              min={0}
              max={1}
              step={0.05}
              value={params.priceWeight}
              onChange={(e) =>
                onPatchParams({
                  presetId: 'custom',
                  priceWeight: Number(e.target.value),
                })
              }
            />
          </div>

          <label className="mtab-switch-row">
            <span className="mtab-switch-info">
              <span className="mtab-switch-title">甜点模式 (Tchebycheff)</span>
              <span className="mtab-switch-desc">可探索非凸帕累托甜点方案</span>
            </span>
            <span className="mtab-switch">
              <input
                type="checkbox"
                checked={params.useTchebycheff}
                onChange={(e) =>
                  onPatchParams({
                    presetId: 'custom',
                    useTchebycheff: e.target.checked,
                  })
                }
              />
              <span className="mtab-switch-track" aria-hidden="true" />
            </span>
          </label>

          {/* Budget Cap */}
          <div className="mtab-field">
            <label className="mtab-switch-row">
              <span className="mtab-switch-info">
                <span className="mtab-switch-title">启用预算上限</span>
                <span className="mtab-switch-desc">限制整枪总花费 (卢布)</span>
              </span>
              <span className="mtab-switch">
                <input
                  type="checkbox"
                  checked={params.useBudget}
                  onChange={(e) => onPatchParams({ useBudget: e.target.checked })}
                />
                <span className="mtab-switch-track" aria-hidden="true" />
              </span>
            </label>

            {params.useBudget && (
              <>
                <label htmlFor="mtab-budget-input" className="mtab-visually-hidden">
                  最高预算（卢布）
                </label>
                <input
                  id="mtab-budget-input"
                  type="number"
                  inputMode="numeric"
                  className="mtab-input"
                  min={10000}
                  step={10000}
                  value={params.maxPrice}
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (Number.isFinite(next) && next >= 0) {
                      onPatchParams({ maxPrice: next });
                    }
                  }}
                />
                <div className="mtab-seg-group-equal">
                  {QUICK_BUDGETS.map((val) => (
                    <button
                      key={val}
                      type="button"
                      className={`mtab-seg-btn${params.maxPrice === val ? ' is-active' : ''}`}
                      onClick={() => onPatchParams({ maxPrice: val })}
                    >
                      {val / 10000}万
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Min Ergonomics */}
          <div className="mtab-field">
            <div className="mtab-field-row">
              <label htmlFor="mtab-min-ergo" className="mtab-field-label">
                最低人机要求
              </label>
              <span className="mtab-field-value">
                {params.minErgo > 0 ? `≥ ${params.minErgo}` : '不限'}
              </span>
            </div>
            <input
              id="mtab-min-ergo"
              type="range"
              className="mtab-range"
              min={0}
              max={90}
              step={5}
              value={params.minErgo}
              onChange={(e) => onPatchParams({ minErgo: Number(e.target.value) })}
            />
          </div>

          {/* Min Mag Capacity */}
          <div className="mtab-field">
            <label className="mtab-switch-row">
              <span className="mtab-switch-info">
                <span className="mtab-switch-title">最小弹匣容量</span>
                <span className="mtab-switch-desc">强制选用不低于指定容量的弹匣</span>
              </span>
              <span className="mtab-switch">
                <input
                  type="checkbox"
                  checked={params.useMinMag}
                  onChange={(e) => onPatchParams({ useMinMag: e.target.checked })}
                />
                <span className="mtab-switch-track" aria-hidden="true" />
              </span>
            </label>

            {params.useMinMag && (
              <div className="mtab-seg-group-equal">
                {QUICK_MAGS.map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    className={`mtab-seg-btn${params.minMagCapacity === cap ? ' is-active' : ''}`}
                    onClick={() => onPatchParams({ minMagCapacity: cap })}
                  >
                    {cap}发
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* TrueErgo & Prevent Overswing */}
          <label className="mtab-switch-row">
            <span className="mtab-switch-info">
              <span className="mtab-switch-title">真实人机 (TrueErgo)</span>
              <span className="mtab-switch-desc">综合枪重惩罚优化真实开镜手感</span>
            </span>
            <span className="mtab-switch">
              <input
                type="checkbox"
                checked={params.useTrueErgo}
                onChange={(e) => onPatchParams({ useTrueErgo: e.target.checked })}
              />
              <span className="mtab-switch-track" aria-hidden="true" />
            </span>
          </label>

          <label className="mtab-switch-row">
            <span className="mtab-switch-info">
              <span className="mtab-switch-title">防过摆 (Prevent Overswing)</span>
              <span className="mtab-switch-desc">避免超重导致开镜抖动过摆</span>
            </span>
            <span className="mtab-switch">
              <input
                type="checkbox"
                checked={params.preventOverswing}
                onChange={(e) => onPatchParams({ preventOverswing: e.target.checked })}
              />
              <span className="mtab-switch-track" aria-hidden="true" />
            </span>
          </label>

          {/* Precision Mode */}
          <div className="mtab-field">
            <span className="mtab-field-label">求解模式</span>
            <div className="mtab-seg-group-equal" role="group" aria-label="求解模式">
              {PRECISION_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`mtab-seg-btn${params.precision === opt.value ? ' is-active' : ''}`}
                  aria-pressed={params.precision === opt.value}
                  onClick={() => onPatchParams({ precision: opt.value })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Time Limit */}
          <div className="mtab-field">
            <div className="mtab-field-row">
              <label htmlFor="mtab-time-limit" className="mtab-field-label">
                求解超时上限
              </label>
              <span className="mtab-field-value">{params.timeLimitSec} 秒</span>
            </div>
            <input
              id="mtab-time-limit"
              type="range"
              className="mtab-range"
              min={10}
              max={60}
              step={5}
              value={params.timeLimitSec}
              onChange={(e) => onPatchParams({ timeLimitSec: Number(e.target.value) })}
            />
          </div>
        </div>
      </details>

      {/* Full-Screen Weapon Picker Drawer */}
      <WeaponPickerDrawer
        open={weaponPickerOpen}
        guns={guns}
        selectedGunId={selectedGunId}
        onSelect={onSelectGun}
        onClose={handleCloseWeaponPicker}
      />
    </div>
  );
};
