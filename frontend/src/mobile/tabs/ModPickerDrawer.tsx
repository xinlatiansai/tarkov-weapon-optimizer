import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ModCompatibility, ModInfo } from '../../api/client';
import {
  getModCategoryLabel,
  isImeComposingEnter,
} from './shared';
import './tabs.css';

type ModFilterScope = 'all' | 'owned' | 'included' | 'excluded';

export interface ModPickerDrawerProps {
  open: boolean;
  weaponName: string;
  availableMods: readonly ModInfo[];
  modCompat: ModCompatibility;
  loadingMods: boolean;
  includedModIds: readonly string[];
  excludedModIds: readonly string[];
  ownedModIds: readonly string[];
  onToggleIncludeMod: (modId: string) => void;
  onToggleExcludeMod: (modId: string) => void;
  onToggleOwnedMod: (modId: string) => void;
  onClose: () => void;
}

interface CategoryGroup {
  readonly category: string;
  readonly mods: readonly ModInfo[];
  readonly ownedInGroup: number;
  readonly includedInGroup: number;
  readonly excludedInGroup: number;
}

function formatModStatTag(mod: ModInfo): string | null {
  if (mod.capacity !== undefined && mod.capacity > 0) {
    return `${mod.capacity}发`;
  }
  if (mod.zoom_min !== undefined && mod.zoom_max !== undefined) {
    if (mod.zoom_min === mod.zoom_max) return `${mod.zoom_min}×`;
    return `${mod.zoom_min}-${mod.zoom_max}×`;
  }
  if (mod.base_moa !== undefined && mod.base_moa > 0) {
    return `${mod.base_moa.toFixed(2)} MOA`;
  }
  if (mod.accuracy_modifier !== undefined && mod.accuracy_modifier !== 0) {
    const sign = mod.accuracy_modifier > 0 ? '+' : '';
    return `精度 ${sign}${mod.accuracy_modifier}%`;
  }
  return null;
}

export const ModPickerDrawer: React.FC<ModPickerDrawerProps> = ({
  open,
  weaponName,
  availableMods,
  modCompat,
  loadingMods,
  includedModIds,
  excludedModIds,
  ownedModIds,
  onToggleIncludeMod,
  onToggleExcludeMod,
  onToggleOwnedMod,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const searchId = useId();

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<ModFilterScope>('all');
  const [userExpandedCats, setUserExpandedCats] = useState<ReadonlySet<string> | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      if (bodyRef.current) {
        bodyRef.current.scrollTop = 0;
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

  const includedSet = useMemo(() => new Set(includedModIds), [includedModIds]);
  const excludedSet = useMemo(() => new Set(excludedModIds), [excludedModIds]);
  const ownedSet = useMemo(() => new Set(ownedModIds), [ownedModIds]);

  const ownedInWeaponCount = useMemo(() => {
    let count = 0;
    for (const m of availableMods) {
      if (ownedSet.has(m.id)) count += 1;
    }
    return count;
  }, [availableMods, ownedSet]);

  const modNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of availableMods) {
      map.set(m.id, m.short_name || m.name);
    }
    return map;
  }, [availableMods]);

  const groups = useMemo((): CategoryGroup[] => {
    const q = query.trim().toLowerCase();
    const byCat = new Map<string, ModInfo[]>();

    for (const mod of availableMods) {
      if (scope === 'owned' && !ownedSet.has(mod.id)) continue;
      if (scope === 'included' && !includedSet.has(mod.id)) continue;
      if (scope === 'excluded' && !excludedSet.has(mod.id)) continue;

      const cat = getModCategoryLabel(mod);
      if (q) {
        const hay = `${mod.name} ${mod.short_name ?? ''} ${cat}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      const list = byCat.get(cat);
      if (list) list.push(mod);
      else byCat.set(cat, [mod]);
    }

    const result: CategoryGroup[] = [];
    for (const [category, mods] of byCat.entries()) {
      let ownedInGroup = 0;
      let includedInGroup = 0;
      let excludedInGroup = 0;
      for (const m of mods) {
        if (ownedSet.has(m.id)) ownedInGroup += 1;
        if (includedSet.has(m.id)) includedInGroup += 1;
        if (excludedSet.has(m.id)) excludedInGroup += 1;
      }
      result.push({ category, mods, ownedInGroup, includedInGroup, excludedInGroup });
    }

    result.sort((a, b) => {
      const aActive = a.ownedInGroup + a.includedInGroup + a.excludedInGroup;
      const bActive = b.ownedInGroup + b.includedInGroup + b.excludedInGroup;
      if ((aActive > 0) !== (bActive > 0)) return bActive - aActive;
      return b.mods.length - a.mods.length;
    });

    return result;
  }, [availableMods, query, scope, ownedSet, includedSet, excludedSet]);

  const defaultExpandedCats = useMemo(() => {
    const initial = new Set<string>();
    for (const g of groups) {
      if (g.ownedInGroup > 0 || g.includedInGroup > 0 || g.excludedInGroup > 0) {
        initial.add(g.category);
      }
    }
    if (groups.length > 0) {
      initial.add(groups[0].category);
    }
    return initial;
  }, [groups]);

  const expandedCats = userExpandedCats ?? defaultExpandedCats;

  // Auto-expand all matching categories when searching or filtering by active rules
  const forceExpandAll = query.trim().length > 0 || scope !== 'all';

  const allExpanded =
    groups.length > 0 && groups.every((g) => forceExpandAll || expandedCats.has(g.category));

  const toggleCategory = (cat: string) => {
    setUserExpandedCats((prev) => {
      const next = new Set(prev ?? defaultExpandedCats);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  const handleToggleAllCategories = () => {
    if (allExpanded) {
      setUserExpandedCats(new Set());
    } else {
      setUserExpandedCats(new Set(groups.map((g) => g.category)));
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      if (isImeComposingEnter(e)) return;
      e.preventDefault();
      e.currentTarget.blur();
    }
  };

  const getConflictLabel = (modId: string): string | null => {
    if (includedSet.has(modId)) return null;
    const conflicts = modCompat.conflicts?.[modId];
    if (!conflicts || conflicts.length === 0) return null;
    for (const cid of conflicts) {
      if (includedSet.has(cid)) {
        const cname = modNameById.get(cid);
        return cname ? `与「${cname}」冲突` : '与已必选配件冲突';
      }
    }
    return null;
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
            配件选择 · {weaponName || '未选枪械'}
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            {!forceExpandAll && groups.length > 1 && (
              <button
                type="button"
                className="mtab-btn"
                style={{ minHeight: 44, padding: '8px 10px', fontSize: 13 }}
                onClick={handleToggleAllCategories}
              >
                {allExpanded ? '收起' : '展开'}
              </button>
            )}
            <button
              type="button"
              className="mtab-btn mtab-btn-primary"
              style={{ minHeight: 44, padding: '8px 16px', fontSize: 14 }}
              onClick={() => dialogRef.current?.close()}
            >
              完成
            </button>
          </div>
        </div>

        <div className="mtab-search-wrap">
          <label htmlFor={searchId} className="mtab-visually-hidden">
            搜索中文配件名称或分类
          </label>
          <input
            id={searchId}
            ref={searchRef}
            type="search"
            className="mtab-search-input"
            placeholder="搜中文配件名、缩写或分类 (如 消音、握把、60发)..."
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
                searchRef.current?.focus();
              }}
              aria-label="清空搜索"
            >
              ×
            </button>
          )}
        </div>

        <div className="mtab-seg-group-equal" role="tablist" aria-label="配件筛选范围">
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'all'}
            className={`mtab-seg-btn mtab-seg-btn-compact${scope === 'all' ? ' is-active' : ''}`}
            onClick={() => setScope('all')}
          >
            全部 {availableMods.length}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'owned'}
            className={`mtab-seg-btn mtab-seg-btn-compact${scope === 'owned' ? ' is-active' : ''}`}
            onClick={() => setScope('owned')}
          >
            已有 {ownedInWeaponCount}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'included'}
            className={`mtab-seg-btn mtab-seg-btn-compact${scope === 'included' ? ' is-active-green' : ''}`}
            onClick={() => setScope('included')}
          >
            必选 {includedModIds.length}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'excluded'}
            className={`mtab-seg-btn mtab-seg-btn-compact${scope === 'excluded' ? ' is-active-red' : ''}`}
            onClick={() => setScope('excluded')}
          >
            禁用 {excludedModIds.length}
          </button>
        </div>

        <p className="mtab-drawer-tip">
          点「仓库已有」= 0₽ 且无视商人/跳蚤限制；再点「必选」可强制围绕它配枪。
        </p>
      </div>

      <div ref={bodyRef} className="mtab-drawer-body">
        {loadingMods ? (
          <div className="mtab-empty">
            <p className="mtab-section-sub">正在加载该枪械可用配件...</p>
          </div>
        ) : groups.length === 0 ? (
          <div className="mtab-empty">
            <p className="mtab-section-sub">
              {availableMods.length === 0
                ? '当前枪械暂无可选配件。'
                : scope === 'owned'
                  ? '暂未标记本枪可用的「仓库已有」配件，可在「全部」中搜索战局捡到的装备并点「仓库已有」。'
                  : '没有符合当前条件的配件。'}
            </p>
            {(query || scope !== 'all') && (
              <button
                type="button"
                className="mtab-btn"
                onClick={() => {
                  setQuery('');
                  setScope('all');
                }}
              >
                查看全部配件
              </button>
            )}
          </div>
        ) : (
          groups.map((group) => {
            const isOpen = forceExpandAll || expandedCats.has(group.category);
            return (
              <div key={group.category} className="mtab-accordion">
                <button
                  type="button"
                  className="mtab-accordion-btn"
                  aria-expanded={isOpen}
                  onClick={() => toggleCategory(group.category)}
                >
                  <span className="mtab-accordion-title">{group.category}</span>
                  <span className="mtab-accordion-right">
                    {group.ownedInGroup > 0 && (
                      <span className="mtab-badge mtab-badge-gold">
                        已有 {group.ownedInGroup}
                      </span>
                    )}
                    {group.includedInGroup > 0 && (
                      <span className="mtab-badge mtab-badge-green">
                        必选 {group.includedInGroup}
                      </span>
                    )}
                    {group.excludedInGroup > 0 && (
                      <span className="mtab-badge mtab-badge-red">
                        禁用 {group.excludedInGroup}
                      </span>
                    )}
                    <span className="mtab-badge mtab-num">{group.mods.length}</span>
                    <span aria-hidden="true" style={{ color: 'var(--text-secondary)' }}>
                      {isOpen ? '▴' : '▾'}
                    </span>
                  </span>
                </button>

                {isOpen && (
                  <div className="mtab-mod-grid">
                    {group.mods.map((mod) => {
                      const isIncluded = includedSet.has(mod.id);
                      const isExcluded = excludedSet.has(mod.id);
                      const isOwned = ownedSet.has(mod.id);
                      const statTag = formatModStatTag(mod);
                      const conflictMsg = getConflictLabel(mod.id);

                      const cardToneClass = isExcluded
                        ? ' is-excluded'
                        : isIncluded
                          ? ' is-included'
                          : isOwned
                            ? ' is-owned'
                            : '';

                      return (
                        <article
                          key={mod.id}
                          className={`mtab-mod-card${cardToneClass}`}
                        >
                          <div className="mtab-mod-icon-box">
                            {mod.icon ? (
                              <img src={mod.icon} alt="" loading="lazy" />
                            ) : (
                              <span className="mtab-section-sub">配件</span>
                            )}
                          </div>

                          <div className="mtab-mod-name">{mod.name}</div>
                          {mod.short_name && mod.short_name !== mod.name && (
                            <div className="mtab-mod-short">{mod.short_name}</div>
                          )}

                          {statTag && (
                            <div>
                              <span className="mtab-badge mtab-badge-gold">{statTag}</span>
                            </div>
                          )}

                          {conflictMsg && (
                            <div className="mtab-badge mtab-badge-red" style={{ whiteSpace: 'normal' }}>
                              ⚠ {conflictMsg}
                            </div>
                          )}

                          <div className="mtab-mod-controls">
                            <div className="mtab-mod-actions">
                              <button
                                type="button"
                                className={`mtab-mod-act-btn${isIncluded ? ' is-inc' : ''}`}
                                aria-pressed={isIncluded}
                                onClick={() => onToggleIncludeMod(mod.id)}
                              >
                                {isIncluded ? '✓ 必选' : '必选'}
                              </button>
                              <button
                                type="button"
                                className={`mtab-mod-act-btn${isExcluded ? ' is-exc' : ''}`}
                                aria-pressed={isExcluded}
                                onClick={() => onToggleExcludeMod(mod.id)}
                              >
                                {isExcluded ? '✕ 禁用' : '禁用'}
                              </button>
                            </div>
                            <button
                              type="button"
                              className={`mtab-mod-act-btn mtab-mod-own-btn${isOwned ? ' is-own' : ''}`}
                              aria-pressed={isOwned}
                              onClick={() => onToggleOwnedMod(mod.id)}
                            >
                              {isOwned ? '★ 仓库已有 · 0₽' : '仓库已有 (0₽)'}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </dialog>
  );
};
