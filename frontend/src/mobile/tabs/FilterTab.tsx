import React, { useCallback, useMemo, useState } from 'react';
import { TRADER_DISABLED } from '../../solver/types';
import { TRADERS_META } from '../types';
import type { FilterTabProps } from '../types';
import { ModPickerDrawer } from './ModPickerDrawer';
import './tabs.css';

const QUICK_TRADER_LEVELS = [1, 2, 3, 4] as const;
const TRADER_LEVEL_PILLS = [
  { value: TRADER_DISABLED, label: '关' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 4, label: '4' },
] as const;

export const FilterTab: React.FC<FilterTabProps> = ({
  selectedGun,
  availableMods,
  modCompat,
  loadingMods,
  filter,
  onSetTraderLevel,
  onSetAllTraders,
  onPatchFilter,
  onToggleIncludeMod,
  onToggleExcludeMod,
  onToggleOwnedMod,
  onClearModRules,
  onClearCurrentGunOwnedMods,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const handleCloseDrawer = useCallback(() => setDrawerOpen(false), []);

  const modById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of availableMods) {
      map.set(m.id, m.short_name ? `${m.name} (${m.short_name})` : m.name);
    }
    return map;
  }, [availableMods]);

  const ownedForCurrentGun = useMemo(() => {
    if (filter.ownedModIds.length === 0 || availableMods.length === 0) return [];
    const availableIds = new Set(availableMods.map((m) => m.id));
    return filter.ownedModIds.filter((id) => availableIds.has(id));
  }, [filter.ownedModIds, availableMods]);

  const uniformTraderLevel = useMemo(() => {
    const levels = TRADERS_META.map((t) => filter.traderLevels[t.key] ?? 4);
    const first = levels[0];
    return levels.every((lv) => lv === first) ? first : null;
  }, [filter.traderLevels]);

  const hasAnyRule = filter.includedModIds.length > 0 || filter.excludedModIds.length > 0;
  const hasAnyChip = hasAnyRule || ownedForCurrentGun.length > 0;

  const clampPlayerLevel = (next: number) => Math.max(1, Math.min(79, Math.round(next)));

  return (
    <div className="mtab-page">
      {/* 1. Trader Loyalty Quick Selector */}
      <section className="mtab-card" aria-label="商人好感度等级">
        <div className="mtab-card-header">
          <h2 className="mtab-section-title">商人等级快捷点选</h2>
          <span className="mtab-section-sub">一键设置全部</span>
        </div>

        <div className="mtab-seg-group-equal" role="group" aria-label="一键设置全部商人等级">
          {QUICK_TRADER_LEVELS.map((lv) => (
            <button
              key={lv}
              type="button"
              className={`mtab-seg-btn${uniformTraderLevel === lv ? ' is-active' : ''}`}
              onClick={() => onSetAllTraders(lv)}
            >
              全部 LL{lv}
            </button>
          ))}
        </div>

        <div className="mtab-trader-list">
          {TRADERS_META.map((trader) => {
            const currentLevel = filter.traderLevels[trader.key] ?? 4;
            return (
              <div key={trader.key} className="mtab-trader-row">
                <div className="mtab-trader-head">
                  <img
                    src={trader.avatar}
                    alt={trader.zhName}
                    className="mtab-trader-avatar"
                    loading="lazy"
                  />
                  <div>
                    <span className="mtab-trader-name">{trader.zhName}</span>
                    {trader.shortName !== trader.zhName && (
                      <span className="mtab-trader-short">({trader.shortName})</span>
                    )}
                  </div>
                </div>

                <div
                  className="mtab-trader-pills"
                  role="group"
                  aria-label={`${trader.zhName} 等级`}
                >
                  {TRADER_LEVEL_PILLS.map((pill) => {
                    const isActive = currentLevel === pill.value;
                    const activeClass =
                      isActive && pill.value === TRADER_DISABLED
                        ? ' is-active-red'
                        : isActive
                          ? ' is-active'
                          : '';
                    return (
                      <button
                        key={pill.value}
                        type="button"
                        className={`mtab-seg-btn${activeClass}`}
                        aria-pressed={isActive}
                        onClick={() => onSetTraderLevel(trader.key, pill.value)}
                      >
                        {pill.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Market & Barter Toggles Card */}
      <section className="mtab-card" aria-label="市场与交易开关">
        <h2 className="mtab-section-title">市场与交易规则</h2>

        <label className="mtab-switch-row">
          <span className="mtab-switch-info">
            <span className="mtab-switch-title">允许跳蚤市场 (Flea Market)</span>
            <span className="mtab-switch-desc">关闭后仅使用已解锁的商人直购/换物</span>
          </span>
          <span className="mtab-switch">
            <input
              type="checkbox"
              checked={filter.fleaAvailable}
              onChange={(e) => onPatchFilter({ fleaAvailable: e.target.checked })}
            />
            <span className="mtab-switch-track" aria-hidden="true" />
          </span>
        </label>

        <div className="mtab-field">
          <div className="mtab-field-row">
            <label htmlFor="mtab-player-level" className="mtab-field-label">
              玩家 PMC 等级
            </label>
            <div className="mtab-stepper">
              <button
                type="button"
                className="mtab-btn"
                aria-label="降低玩家等级"
                disabled={filter.playerLevel <= 1}
                onClick={() =>
                  onPatchFilter({ playerLevel: clampPlayerLevel(filter.playerLevel - 1) })
                }
              >
                −
              </button>
              <span className="mtab-field-value" style={{ minWidth: 46, textAlign: 'center' }}>
                Lv.{filter.playerLevel}
              </span>
              <button
                type="button"
                className="mtab-btn"
                aria-label="提高玩家等级"
                disabled={filter.playerLevel >= 79}
                onClick={() =>
                  onPatchFilter({ playerLevel: clampPlayerLevel(filter.playerLevel + 1) })
                }
              >
                +
              </button>
            </div>
          </div>
          <input
            id="mtab-player-level"
            type="range"
            className="mtab-range"
            min={1}
            max={79}
            step={1}
            value={filter.playerLevel}
            onChange={(e) =>
              onPatchFilter({ playerLevel: clampPlayerLevel(Number(e.target.value)) })
            }
          />
        </div>

        <label className="mtab-switch-row">
          <span className="mtab-switch-info">
            <span className="mtab-switch-title">允许以物易物 (Barter)</span>
            <span className="mtab-switch-desc">启用商人换物配方以降低配枪成本</span>
          </span>
          <span className="mtab-switch">
            <input
              type="checkbox"
              checked={filter.barterAvailable}
              onChange={(e) => onPatchFilter({ barterAvailable: e.target.checked })}
            />
            <span className="mtab-switch-track" aria-hidden="true" />
          </span>
        </label>

        <label
          className="mtab-switch-row"
          style={{ opacity: filter.barterAvailable ? 1 : 0.55 }}
        >
          <span className="mtab-switch-info">
            <span className="mtab-switch-title">排除狗牌交换</span>
            <span className="mtab-switch-desc">忽略需要玩家狗牌的换物选项</span>
          </span>
          <span className="mtab-switch">
            <input
              type="checkbox"
              checked={filter.barterExcludeDogtags}
              onChange={(e) => onPatchFilter({ barterExcludeDogtags: e.target.checked })}
            />
            <span className="mtab-switch-track" aria-hidden="true" />
          </span>
        </label>
      </section>

      {/* 3. Owned / Include / Exclude Mods Entry Card */}
      <section className="mtab-card" aria-label="仓库已有与必选禁用配件">
        <div className="mtab-card-header">
          <div>
            <h2 className="mtab-section-title">仓库已有 / 必选 / 禁用配件</h2>
            <p className="mtab-section-sub">
              {selectedGun
                ? `当前枪械：${selectedGun.name}（战局捡到的高级配件可标为「已有」免费装配）`
                : '请先在「配枪」页选择武器'}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            {ownedForCurrentGun.length > 0 && (
              <button
                type="button"
                className="mtab-btn mtab-btn-ghost"
                style={{ padding: '6px 10px', fontSize: 12 }}
                onClick={onClearCurrentGunOwnedMods}
              >
                清已有
              </button>
            )}
            {hasAnyRule && (
              <button
                type="button"
                className="mtab-btn mtab-btn-ghost"
                style={{ padding: '6px 10px', fontSize: 12 }}
                onClick={onClearModRules}
              >
                清规则
              </button>
            )}
          </div>
        </div>

        <div className="mtab-stat-grid-3">
          <div className="mtab-stat-box">
            <span className="mtab-stat-label">本枪已有</span>
            <span className="mtab-stat-val mtab-stat-val-gold">
              {ownedForCurrentGun.length} 件
            </span>
          </div>
          <div className="mtab-stat-box">
            <span className="mtab-stat-label">已必选</span>
            <span className="mtab-stat-val mtab-stat-val-green">
              {filter.includedModIds.length} 件
            </span>
          </div>
          <div className="mtab-stat-box">
            <span className="mtab-stat-label">已禁用</span>
            <span
              className={`mtab-stat-val${filter.excludedModIds.length > 0 ? ' mtab-stat-val-red' : ''}`}
            >
              {filter.excludedModIds.length} 件
            </span>
          </div>
        </div>

        {hasAnyChip && (
          <div className="mtab-rule-tags" aria-label="已设置的配件规则与仓库已有配件，点击移除">
            {ownedForCurrentGun.map((id) => (
              <button
                key={`own-${id}`}
                type="button"
                className="mtab-rule-chip mtab-rule-chip-own"
                onClick={() => onToggleOwnedMod(id)}
                aria-label={`移除仓库已有：${modById.get(id) ?? id}`}
              >
                <span>★ 已有 · {modById.get(id) ?? id}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
            {filter.includedModIds.map((id) => (
              <button
                key={`inc-${id}`}
                type="button"
                className="mtab-rule-chip mtab-rule-chip-inc"
                onClick={() => onToggleIncludeMod(id)}
                aria-label={`移除必选：${modById.get(id) ?? id}`}
              >
                <span>必选 · {modById.get(id) ?? id}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
            {filter.excludedModIds.map((id) => (
              <button
                key={`exc-${id}`}
                type="button"
                className="mtab-rule-chip mtab-rule-chip-exc"
                onClick={() => onToggleExcludeMod(id)}
                aria-label={`移除禁用：${modById.get(id) ?? id}`}
              >
                <span>禁用 · {modById.get(id) ?? id}</span>
                <span aria-hidden="true">×</span>
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          className="mtab-btn mtab-btn-full mtab-btn-primary"
          disabled={!selectedGun || loadingMods}
          onClick={() => setDrawerOpen(true)}
        >
          {loadingMods
            ? '正在加载配件库...'
            : `打开配件选择器 (已有 / 必选 / 禁用)${
                availableMods.length > 0 ? ` · ${availableMods.length} 件` : ''
              }`}
        </button>
      </section>

      {/* Full-Screen Mod Picker Drawer */}
      <ModPickerDrawer
        key={selectedGun?.id ?? 'none'}
        open={drawerOpen}
        weaponName={selectedGun?.name ?? ''}
        availableMods={availableMods}
        modCompat={modCompat}
        loadingMods={loadingMods}
        includedModIds={filter.includedModIds}
        excludedModIds={filter.excludedModIds}
        ownedModIds={filter.ownedModIds}
        onToggleIncludeMod={onToggleIncludeMod}
        onToggleExcludeMod={onToggleExcludeMod}
        onToggleOwnedMod={onToggleOwnedMod}
        onClose={handleCloseDrawer}
      />
    </div>
  );
};
