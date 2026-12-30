import React, { useMemo, useState } from 'react';
import type { ExplorePoint, ItemDetail } from '../../api/client';
import { supplyOf } from '../../components/common/manifest';
import { formatPrice } from '../../components/common/statFormat';
import type { CompareTabProps, ExploreAxisIgnore } from '../types';
import { ParetoTouchChart } from './ParetoTouchChart';
import { formatDurationMs } from './shared';
import './tabs.css';

const TRADEOFF_OPTIONS: readonly { value: ExploreAxisIgnore; label: string }[] = [
  { value: 'ergo', label: '价格 vs 后坐' },
  { value: 'recoil', label: '价格 vs 人机' },
  { value: 'price', label: '人机 vs 后坐' },
];

const STEP_OPTIONS = [6, 8, 12] as const;

function topKeyAttachments(items: readonly ItemDetail[]): ItemDetail[] {
  const seen = new Set<string>();
  const unique: ItemDetail[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    unique.push(item);
  }
  unique.sort((a, b) => {
    const aBought = supplyOf(a) === 'preset' ? 0 : 1;
    const bBought = supplyOf(b) === 'preset' ? 0 : 1;
    if (aBought !== bBought) return bBought - aBought;
    return (b.price || 0) - (a.price || 0);
  });
  return unique.slice(0, 4);
}

export const CompareTab: React.FC<CompareTabProps> = ({
  selectedGun,
  exploreIgnore,
  onChangeIgnore,
  exploreSteps,
  onChangeSteps,
  exploring,
  cancelling,
  exploreProgress,
  exploreResult,
  exploreError,
  onRunExplore,
  onCancelExplore,
  onAdoptPointToChecklist,
}) => {
  // Sort points cleanly along the X axis so #1..#N reads left-to-right
  const sortedPoints = useMemo((): readonly ExplorePoint[] => {
    const raw = exploreResult?.points;
    if (!raw || raw.length === 0) return [];
    const hasTed = raw.some((p) => p.ted !== undefined);
    const getX = (p: ExplorePoint) => {
      if (exploreIgnore === 'ergo') return p.recoil_v;
      return hasTed && p.ted !== undefined ? p.ted : p.ergo;
    };
    return [...raw].sort((a, b) => getX(a) - getX(b) || a.price - b.price);
  }, [exploreResult, exploreIgnore]);

  const [selectedIndexState, setSelectedIndexState] = useState<number | null>(null);

  const effectiveIndex = useMemo(() => {
    if (sortedPoints.length === 0) return -1;
    if (
      selectedIndexState !== null &&
      selectedIndexState >= 0 &&
      selectedIndexState < sortedPoints.length
    ) {
      return selectedIndexState;
    }
    return Math.floor(sortedPoints.length / 2);
  }, [sortedPoints.length, selectedIndexState]);

  const selectedPoint =
    effectiveIndex >= 0 ? sortedPoints[effectiveIndex] : undefined;

  const keyParts = useMemo(
    () => (selectedPoint ? topKeyAttachments(selectedPoint.selected_items) : []),
    [selectedPoint],
  );

  const progressPct =
    exploreProgress && exploreProgress.scheduled > 0
      ? Math.min(100, Math.round((exploreProgress.launched / exploreProgress.scheduled) * 100))
      : 0;

  return (
    <div className="mtab-page">
      {/* 1. Control Bar */}
      <section className="mtab-card" aria-label="帕累托对比控制">
        <div className="mtab-card-header">
          <div style={{ minWidth: 0 }}>
            <h2 className="mtab-section-title">帕累托方案对比</h2>
            <p className="mtab-section-sub">
              {selectedGun ? `当前枪械：${selectedGun.name}` : '请先在「配枪」页选择武器'}
            </p>
          </div>
          {exploreResult && (
            <span className="mtab-badge mtab-num">
              {formatDurationMs(exploreResult.total_solve_time_ms)}
            </span>
          )}
        </div>

        {/* Tradeoff selector */}
        <div className="mtab-field">
          <span className="mtab-field-label">对比维度</span>
          <div className="mtab-seg-group-equal" role="group" aria-label="帕累托对比维度">
            {TRADEOFF_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`mtab-seg-btn${exploreIgnore === opt.value ? ' is-active' : ''}`}
                aria-pressed={exploreIgnore === opt.value}
                onClick={() => {
                  setSelectedIndexState(null);
                  onChangeIgnore(opt.value);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sweep points selector */}
        <div className="mtab-field">
          <span className="mtab-field-label">方案点数量</span>
          <div className="mtab-seg-group-equal" role="group" aria-label="方案点数量">
            {STEP_OPTIONS.map((steps) => (
              <button
                key={steps}
                type="button"
                className={`mtab-seg-btn${exploreSteps === steps ? ' is-active' : ''}`}
                aria-pressed={exploreSteps === steps}
                onClick={() => onChangeSteps(steps)}
              >
                {steps} 个点
              </button>
            ))}
          </div>
        </div>

        {/* Action Button / Live Progress */}
        {exploring ? (
          <div className="mtab-field" style={{ gap: 8 }}>
            <button
              type="button"
              className="mtab-btn mtab-btn-full mtab-btn-danger-pulse"
              onClick={onCancelExplore}
              disabled={cancelling}
            >
              {cancelling ? '正在取消计算...' : '■ 取消计算'}
            </button>
            {exploreProgress && (
              <div className="mtab-field" style={{ gap: 4 }}>
                <div className="mtab-card-header">
                  <span className="mtab-section-sub mtab-num">
                    正在探索帕累托前沿：已算 {exploreProgress.launched} /{' '}
                    {exploreProgress.scheduled}
                  </span>
                  <span className="mtab-field-value">{progressPct}%</span>
                </div>
                <div
                  className="mtab-progress-bar"
                  role="progressbar"
                  aria-valuenow={exploreProgress.launched}
                  aria-valuemin={0}
                  aria-valuemax={Math.max(1, exploreProgress.scheduled)}
                  aria-label="帕累托计算进度"
                >
                  <div className="mtab-progress-fill" style={{ width: `${progressPct}%` }} />
                </div>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="mtab-btn mtab-btn-full mtab-btn-primary"
            disabled={!selectedGun}
            onClick={() => {
              setSelectedIndexState(null);
              onRunExplore();
            }}
          >
            生成帕累托对比
          </button>
        )}
      </section>

      {/* Error / Infeasible Banner */}
      {exploreError && !exploring && (
        <section className="mtab-alert mtab-alert-error" role="alert">
          <strong>帕累托计算出错</strong>
          <span>{exploreError}</span>
        </section>
      )}

      {!exploring &&
        exploreResult &&
        (exploreResult.curve_status === 'infeasible' || sortedPoints.length === 0) && (
          <section className="mtab-alert mtab-alert-warn" role="alert">
            <strong>当前约束下未能生成可行帕累托方案</strong>
            <span>
              请检查预算上限、最低人机、商人等级或必选/禁用配件是否存在冲突。
              {exploreResult.reason ? ` (${exploreResult.reason})` : ''}
            </span>
          </section>
        )}

      {/* 2. Portrait Touch-Driven Pareto Scatter Chart */}
      {sortedPoints.length > 0 && (
        <section className="mtab-card" aria-label="帕累托散点图">
          <div className="mtab-card-header">
            <h3 className="mtab-section-title">轻点散点查看方案详情</h3>
            <span className="mtab-badge mtab-badge-gold mtab-num">
              共 {sortedPoints.length} 个方案
            </span>
          </div>

          <ParetoTouchChart
            points={sortedPoints}
            ignore={exploreIgnore}
            selectedIndex={effectiveIndex}
            onSelectIndex={(idx) => setSelectedIndexState(idx)}
          />
        </section>
      )}

      {/* 3. Bottom Detail Sheet / Card for Selected Point */}
      {selectedPoint && (
        <section className="mtab-detail-sheet" aria-label="已选帕累托方案详情">
          <div className="mtab-card-header">
            <h3 className="mtab-section-title">方案 #{effectiveIndex + 1} 详情</h3>
            <span className="mtab-badge mtab-badge-gold mtab-num">
              {selectedPoint.selected_items.length} 件配件
            </span>
          </div>

          <div className="mtab-stat-grid">
            <div className="mtab-stat-box">
              <span className="mtab-stat-label">总价</span>
              <span className="mtab-stat-val mtab-stat-val-gold">
                {formatPrice(selectedPoint.price)}
              </span>
            </div>
            <div className="mtab-stat-box">
              <span className="mtab-stat-label">
                {selectedPoint.ted !== undefined ? '人机 / 真实人机(TED)' : '人机工效'}
              </span>
              <span className="mtab-stat-val mtab-stat-val-green">
                {selectedPoint.ergo.toFixed(1)}
                {selectedPoint.ted !== undefined
                  ? ` / ${selectedPoint.ted > 0 ? '+' : ''}${selectedPoint.ted.toFixed(1)}`
                  : ''}
              </span>
            </div>
            <div className="mtab-stat-box">
              <span className="mtab-stat-label">垂直后坐</span>
              <span className="mtab-stat-val">{selectedPoint.recoil_v.toFixed(1)}</span>
            </div>
            <div className="mtab-stat-box">
              <span className="mtab-stat-label">水平后坐</span>
              <span className="mtab-stat-val">{selectedPoint.recoil_h.toFixed(1)}</span>
            </div>
          </div>

          {keyParts.length > 0 && (
            <div className="mtab-field" style={{ gap: 6 }}>
              <span className="mtab-section-sub">核心配件预览</span>
              <div className="mtab-attachments-preview">
                {keyParts.map((part) => (
                  <span key={part.id} className="mtab-badge">
                    {part.short_name || part.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            className="mtab-btn mtab-btn-full mtab-btn-success"
            onClick={() => onAdoptPointToChecklist(selectedPoint)}
          >
            采用此方案并进入清单 →
          </button>
        </section>
      )}
    </div>
  );
};
