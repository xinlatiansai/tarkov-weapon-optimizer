import React, { useEffect, useState } from 'react';
import type { GameMode } from '../../api/client';
import { formatCacheAge, isCacheExpired } from '../services/priceCache';
import type { TopBarProps } from '../types';

const MODE_OPTIONS: ReadonlyArray<{ id: GameMode; label: string }> = [
  { id: 'regular', label: 'PvP' },
  { id: 'pvp-season', label: 'PvP赛季' },
  { id: 'pve', label: 'PvE' },
];

export const TopBar: React.FC<TopBarProps> = ({
  gameMode,
  onChangeGameMode,
  cacheTimestamp,
  loadingData,
  refreshing,
  onForceRefresh,
  onOpenSettings,
  hasUpdate,
}) => {
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const ageLabel = loadingData && cacheTimestamp === null
    ? '加载中...'
    : refreshing
      ? '刷新中...'
      : formatCacheAge(cacheTimestamp, now);
  const expired = cacheTimestamp !== null && isCacheExpired(gameMode, now);
  const busy = loadingData || refreshing;

  return (
    <header className="m-topbar">
      <div className="m-topbar-main">
        <div className="m-mode-segment" role="group" aria-label="游戏模式选择">
          {MODE_OPTIONS.map((opt) => {
            const active = gameMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                className={`m-mode-btn${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => onChangeGameMode(opt.id)}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="m-topbar-actions">
          <button
            type="button"
            className="m-icon-btn"
            aria-label="强制刷新物价数据"
            title="强制刷新物价数据"
            disabled={busy}
            onClick={onForceRefresh}
          >
            <svg
              className={`m-icon${busy ? ' is-spinning' : ''}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
              <path d="M16 16h5v5" />
            </svg>
          </button>

          <button
            type="button"
            className="m-icon-btn m-settings-btn"
            aria-label={hasUpdate ? '设置（有新版本可用）' : '设置'}
            title="设置"
            onClick={onOpenSettings}
          >
            <svg
              className="m-icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
            {hasUpdate && <span className="m-update-dot" aria-hidden="true" />}
          </button>
        </div>
      </div>

      <div className="m-topbar-sub">
        <span className="m-app-brand">塔科夫改枪优化器</span>
        <span className={`m-cache-pill${expired ? ' is-expired' : ''}`}>
          <span className="m-cache-dot" aria-hidden="true" />
          物价: {ageLabel}
        </span>
      </div>
    </header>
  );
};
