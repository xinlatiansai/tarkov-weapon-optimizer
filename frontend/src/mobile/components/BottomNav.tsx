import React from 'react';
import type { MobileTab } from '../types';

export interface BottomNavProps {
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
  filterRuleCount: number;
  checklistChecked: number;
  checklistTotal: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
  filterRuleCount,
  checklistChecked,
  checklistTotal,
}) => {
  const checklistBadge =
    checklistTotal > 0
      ? `${Math.min(checklistChecked, checklistTotal)}/${checklistTotal}`
      : null;

  return (
    <nav className="m-bottom-nav" aria-label="主导航">
      <button
        type="button"
        className={`m-nav-item${activeTab === 'build' ? ' is-active' : ''}`}
        aria-current={activeTab === 'build' ? 'page' : undefined}
        onClick={() => onSelectTab('build')}
      >
        <span className="m-nav-icon-wrap">
          <svg
            className="m-nav-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <line x1="12" y1="3" x2="12" y2="7" />
            <line x1="12" y1="17" x2="12" y2="21" />
            <line x1="3" y1="12" x2="7" y2="12" />
            <line x1="17" y1="12" x2="21" y2="12" />
            <circle cx="12" cy="12" r="2" />
          </svg>
        </span>
        <span className="m-nav-label">配枪</span>
      </button>

      <button
        type="button"
        className={`m-nav-item${activeTab === 'filter' ? ' is-active' : ''}`}
        aria-current={activeTab === 'filter' ? 'page' : undefined}
        onClick={() => onSelectTab('filter')}
      >
        <span className="m-nav-icon-wrap">
          <svg
            className="m-nav-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="4" y1="6" x2="20" y2="6" />
            <circle cx="9" cy="6" r="2" fill="currentColor" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <circle cx="15" cy="12" r="2" fill="currentColor" />
            <line x1="4" y1="18" x2="20" y2="18" />
            <circle cx="10" cy="18" r="2" fill="currentColor" />
          </svg>
          {filterRuleCount > 0 && (
            <span className="m-nav-badge" aria-label={`${filterRuleCount}条配件规则`}>
              {filterRuleCount > 99 ? '99+' : filterRuleCount}
            </span>
          )}
        </span>
        <span className="m-nav-label">过滤</span>
      </button>

      <button
        type="button"
        className={`m-nav-item${activeTab === 'checklist' ? ' is-active' : ''}`}
        aria-current={activeTab === 'checklist' ? 'page' : undefined}
        onClick={() => onSelectTab('checklist')}
      >
        <span className="m-nav-icon-wrap">
          <svg
            className="m-nav-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="4" y="4" width="16" height="16" rx="2" />
            <path d="m9 12 2 2 4-4" />
          </svg>
          {checklistBadge && (
            <span
              className={`m-nav-badge${
                checklistChecked >= checklistTotal && checklistTotal > 0 ? ' is-complete' : ''
              }`}
            >
              {checklistBadge}
            </span>
          )}
        </span>
        <span className="m-nav-label">清单</span>
      </button>

      <button
        type="button"
        className={`m-nav-item${activeTab === 'compare' ? ' is-active' : ''}`}
        aria-current={activeTab === 'compare' ? 'page' : undefined}
        onClick={() => onSelectTab('compare')}
      >
        <span className="m-nav-icon-wrap">
          <svg
            className="m-nav-icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 3v18h18" />
            <path d="M7 15c2-4 5-7 11-9" />
            <circle cx="8" cy="14" r="1.5" fill="currentColor" />
            <circle cx="13" cy="9.5" r="1.5" fill="currentColor" />
            <circle cx="18" cy="6" r="1.5" fill="currentColor" />
          </svg>
        </span>
        <span className="m-nav-label">对比</span>
      </button>
    </nav>
  );
};
