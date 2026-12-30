import React, { useMemo } from 'react';
import type { ItemDetail } from '../../api/client';
import { supplyOf } from '../../components/common/manifest';
import { formatPrice } from '../../components/common/statFormat';
import type { ChecklistTabProps } from '../types';
import { badgeClassForTone, formatPurchaseSource } from './shared';
import './tabs.css';

interface GroupedChecklistMod {
  readonly key: string;
  readonly id: string;
  readonly name: string;
  readonly shortName?: string;
  readonly icon?: string;
  readonly count: number;
  readonly spend: number;
  readonly supply: 'preset' | 'owned' | 'offer' | null;
  readonly offerSource: string | null;
  readonly traderLevel?: number;
  readonly barterRequirements?: ItemDetail['barter_requirements'];
}

function chargeOf(item: Pick<ItemDetail, 'price'>): number {
  return Number.isFinite(item.price) ? item.price : 0;
}

function formatBarterSummary(
  reqs: Array<{ name: string; count: number; unit_price: number }> | undefined,
): string | null {
  if (!reqs || reqs.length === 0) return null;
  return reqs.map((r) => `${r.name} ×${r.count}`).join(' + ');
}

export const ChecklistTab: React.FC<ChecklistTabProps> = ({
  activeBuild,
  checkedKeys,
  onToggleChecked,
  onResetChecked,
  onGoToBuild,
}) => {
  const { buyItems, presetSuppliedItems, baseRowKey } = useMemo(() => {
    if (!activeBuild) {
      return {
        buyItems: [] as GroupedChecklistMod[],
        presetSuppliedItems: [] as GroupedChecklistMod[],
        baseRowKey: null as string | null,
      };
    }

    const buyMap = new Map<string, GroupedChecklistMod & { count: number; spend: number }>();
    const presetMap = new Map<string, GroupedChecklistMod & { count: number; spend: number }>();

    const hasPreset = activeBuild.selectedPreset !== undefined;

    for (const item of activeBuild.selectedItems) {
      const supply = supplyOf(item);
      const isPresetPart = hasPreset && supply === 'preset';
      const offerSource = item.acquisition?.offerSource ?? item.source ?? null;

      if (isPresetPart) {
        const key = `preset:${item.id}`;
        const existing = presetMap.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          presetMap.set(key, {
            key,
            id: item.id,
            name: item.name,
            shortName: item.short_name,
            icon: item.icon,
            count: 1,
            spend: 0,
            supply: 'preset',
            offerSource: null,
            traderLevel: undefined,
          });
        }
      } else {
        const key = `item:${item.id}:${supply ?? 'offer'}:${offerSource ?? ''}:${item.trader_level ?? ''}`;
        const existing = buyMap.get(key);
        const itemPrice = chargeOf(item);
        if (existing) {
          existing.count += 1;
          existing.spend += itemPrice;
        } else {
          buyMap.set(key, {
            key,
            id: item.id,
            name: item.name,
            shortName: item.short_name,
            icon: item.icon,
            count: 1,
            spend: itemPrice,
            supply,
            offerSource,
            traderLevel: item.trader_level,
            barterRequirements: item.barter_requirements,
          });
        }
      }
    }

    const baseKey = activeBuild.selectedPreset ? `base:${activeBuild.selectedPreset.id}` : null;

    return {
      buyItems: Array.from(buyMap.values()),
      presetSuppliedItems: Array.from(presetMap.values()),
      baseRowKey: baseKey,
    };
  }, [activeBuild]);

  if (!activeBuild) {
    return (
      <div className="mtab-page">
        <section className="mtab-card mtab-empty" aria-label="暂无购买清单">
          <div className="mtab-empty-icon" aria-hidden="true">
            ✓
          </div>
          <h2 className="mtab-section-title">暂无配枪清单</h2>
          <p className="mtab-section-sub" style={{ maxWidth: 280 }}>
            先在「配枪」页生成方案，或在「对比」页选中一个帕累托方案，即可在藏身处逐件对照打勾购买。
          </p>
          <button
            type="button"
            className="mtab-btn mtab-btn-primary"
            style={{ width: '100%', maxWidth: 260 }}
            onClick={onGoToBuild}
          >
            去配枪
          </button>
        </section>
      </div>
    );
  }

  const preset = activeBuild.selectedPreset;
  const presetOwned = preset?.acquisition?.source === 'owned';

  // Progress counts base preset (if present) + all buyItems
  const totalCheckable = (baseRowKey ? 1 : 0) + buyItems.length;
  let checkedCount = 0;
  let remainingSpend = 0;

  if (baseRowKey && preset) {
    if (checkedKeys.has(baseRowKey)) {
      checkedCount += 1;
    } else if (!presetOwned && Number.isFinite(preset.price)) {
      remainingSpend += preset.price;
    }
  }

  for (const row of buyItems) {
    if (checkedKeys.has(row.key)) {
      checkedCount += 1;
    } else if (row.supply !== 'owned') {
      remainingSpend += row.spend;
    }
  }

  const progressPct = totalCheckable > 0 ? Math.round((checkedCount / totalCheckable) * 100) : 0;

  return (
    <div className="mtab-page">
      {/* 1. Top Build Summary + Purchase Progress Bar */}
      <section className="mtab-card" aria-label="配装摘要与购买进度">
        <div className="mtab-card-header">
          <div style={{ minWidth: 0 }}>
            <h2 className="mtab-section-title">{activeBuild.weaponName}</h2>
            <div style={{ marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className="mtab-badge mtab-badge-gold">{activeBuild.sourceLabel}</span>
              <span className="mtab-badge mtab-num">
                总价 {formatPrice(activeBuild.totalPrice)}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="mtab-btn mtab-btn-ghost"
            disabled={checkedCount === 0}
            onClick={onResetChecked}
          >
            重置勾选
          </button>
        </div>

        <div className="mtab-stat-grid-3">
          <div className="mtab-stat-box">
            <span className="mtab-stat-label">人机</span>
            <span className="mtab-stat-val mtab-stat-val-green" style={{ fontSize: 16 }}>
              {activeBuild.ergonomics.toFixed(1)}
            </span>
          </div>
          <div className="mtab-stat-box">
            <span className="mtab-stat-label">垂直后坐</span>
            <span className="mtab-stat-val" style={{ fontSize: 16 }}>
              {activeBuild.recoilV.toFixed(1)}
            </span>
          </div>
          <div className="mtab-stat-box">
            <span className="mtab-stat-label">水平后坐</span>
            <span className="mtab-stat-val" style={{ fontSize: 16 }}>
              {activeBuild.recoilH.toFixed(1)}
            </span>
          </div>
        </div>

        <div className="mtab-field">
          <div className="mtab-card-header">
            <span className="mtab-field-label mtab-num">
              已勾选 {checkedCount} / {totalCheckable} 项 ({progressPct}%)
            </span>
            <span className="mtab-field-value">
              {remainingSpend > 0 ? `剩余 ${formatPrice(remainingSpend)}` : '已全部备齐'}
            </span>
          </div>
          <div
            className="mtab-progress-bar"
            role="progressbar"
            aria-valuenow={checkedCount}
            aria-valuemin={0}
            aria-valuemax={totalCheckable}
            aria-label="配件采购进度"
          >
            <div className="mtab-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      </section>

      {/* 2. Section 1: Base Weapon / Preset */}
      {preset && baseRowKey && (() => {
        const isChecked = checkedKeys.has(baseRowKey);
        const sourceBadge = presetOwned
          ? { label: '自有裸枪', tone: 'owned' as const }
          : formatPurchaseSource(preset.source, preset.trader_level, 'offer');
        const barterText = formatBarterSummary(preset.barter_requirements);

        return (
          <section className="mtab-field" aria-label="基础枪械或预设">
            <div className="mtab-card-header" style={{ padding: '0 2px' }}>
              <h3 className="mtab-section-title">基础枪械 / 预设</h3>
              <span className="mtab-section-sub">点击右侧打勾</span>
            </div>

            <article className={`mtab-check-item${isChecked ? ' is-checked' : ''}`}>
              <div className="mtab-check-thumb">
                {preset.icon ? (
                  <img src={preset.icon} alt="" loading="lazy" />
                ) : (
                  <span className="mtab-section-sub">底枪</span>
                )}
              </div>

              <div className="mtab-check-info">
                <div className="mtab-check-name">{preset.name}</div>
                <div className="mtab-check-meta">
                  <span className={badgeClassForTone(sourceBadge.tone)}>
                    {sourceBadge.label}
                  </span>
                  <span className="mtab-check-price">
                    {presetOwned ? '自有 (₽0)' : formatPrice(preset.price)}
                  </span>
                </div>
                {barterText && (
                  <div className="mtab-barter-line">换物：{barterText}</div>
                )}
              </div>

              <button
                type="button"
                className={`mtab-check-btn${isChecked ? ' is-checked' : ''}`}
                aria-pressed={isChecked}
                aria-label={`${isChecked ? '取消勾选' : '勾选'} ${preset.name}`}
                onClick={() => onToggleChecked(baseRowKey)}
              >
                ✓
              </button>
            </article>
          </section>
        );
      })()}

      {/* 3. Section 2: Mods to Purchase */}
      <section className="mtab-field" aria-label="需要购买的配件">
        <div className="mtab-card-header" style={{ padding: '0 2px' }}>
          <h3 className="mtab-section-title">需要购买的配件</h3>
          <span className="mtab-badge mtab-num">{buyItems.length} 项</span>
        </div>

        {buyItems.length === 0 ? (
          <div className="mtab-card">
            <p className="mtab-section-sub">无需额外购买配件，预设已包含全部所需组件。</p>
          </div>
        ) : (
          <div className="mtab-check-list">
            {buyItems.map((item) => {
              const isChecked = checkedKeys.has(item.key);
              const badge = formatPurchaseSource(item.offerSource, item.traderLevel, item.supply);
              const barterText = formatBarterSummary(item.barterRequirements);

              return (
                <article
                  key={item.key}
                  className={`mtab-check-item${isChecked ? ' is-checked' : ''}`}
                >
                  <div className="mtab-check-thumb">
                    {item.icon ? (
                      <img src={item.icon} alt="" loading="lazy" />
                    ) : (
                      <span className="mtab-section-sub">配件</span>
                    )}
                  </div>

                  <div className="mtab-check-info">
                    <div className="mtab-check-name">
                      {item.name}
                      {item.count > 1 && (
                        <span
                          className="mtab-badge mtab-badge-gold mtab-num"
                          style={{ marginLeft: 6, verticalAlign: 'middle' }}
                        >
                          ×{item.count}
                        </span>
                      )}
                    </div>

                    <div className="mtab-check-meta">
                      <span className={badgeClassForTone(badge.tone)}>{badge.label}</span>
                      <span className="mtab-check-price">
                        {item.supply === 'owned' ? '自有 (₽0)' : formatPrice(item.spend)}
                      </span>
                    </div>

                    {barterText && (
                      <div className="mtab-barter-line">换物：{barterText}</div>
                    )}
                  </div>

                  <button
                    type="button"
                    className={`mtab-check-btn${isChecked ? ' is-checked' : ''}`}
                    aria-pressed={isChecked}
                    aria-label={`${isChecked ? '取消勾选' : '勾选'} ${item.name}`}
                    onClick={() => onToggleChecked(item.key)}
                  >
                    ✓
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Section 3: Collapsible Preset-Supplied Parts (No extra purchase needed) */}
      {presetSuppliedItems.length > 0 && (
        <details className="mtab-details">
          <summary className="mtab-details-summary">
            <span>
              预设已自带配件 (无需另购)
              <span className="mtab-badge mtab-badge-gold mtab-num" style={{ marginLeft: 8 }}>
                {presetSuppliedItems.reduce((sum, i) => sum + i.count, 0)} 件
              </span>
            </span>
            <span className="mtab-details-caret" aria-hidden="true">
              ▾
            </span>
          </summary>

          <div className="mtab-details-body">
            <p className="mtab-section-sub">
              以下配件随所选基础预设附带，请勿在跳蚤市场或商人处重复购买。
            </p>
            <div className="mtab-check-list">
              {presetSuppliedItems.map((item) => (
                <div
                  key={item.key}
                  className="mtab-check-item"
                  style={{ opacity: 0.85, padding: 10 }}
                >
                  <div className="mtab-check-thumb" style={{ width: 40, height: 40 }}>
                    {item.icon ? (
                      <img src={item.icon} alt="" loading="lazy" />
                    ) : (
                      <span className="mtab-section-sub">自带</span>
                    )}
                  </div>
                  <div className="mtab-check-info">
                    <div className="mtab-check-name" style={{ fontSize: 14 }}>
                      {item.name}
                      {item.count > 1 && (
                        <span
                          className="mtab-badge mtab-badge-gold mtab-num"
                          style={{ marginLeft: 6 }}
                        >
                          ×{item.count}
                        </span>
                      )}
                    </div>
                    <div className="mtab-check-meta">
                      <span className="mtab-badge mtab-badge-gold">预设自带 · 无需另购</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </details>
      )}
    </div>
  );
};
