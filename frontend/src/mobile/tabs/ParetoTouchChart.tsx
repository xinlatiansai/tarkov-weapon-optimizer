import React, { useMemo } from 'react';
import type { ExplorePoint } from '../../api/client';
import type { ExploreAxisIgnore } from '../types';
import { formatCompactPriceWan } from './shared';
import './tabs.css';

export interface ParetoTouchChartProps {
  points: readonly ExplorePoint[];
  ignore: ExploreAxisIgnore;
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
}

interface AxisConfig {
  readonly xLabel: string;
  readonly yLabel: string;
  readonly getX: (p: ExplorePoint) => number;
  readonly getY: (p: ExplorePoint) => number;
  readonly formatXTick: (v: number) => string;
  readonly formatYTick: (v: number) => string;
  readonly xIsPrice: boolean;
  readonly yIsPrice: boolean;
}

function resolveAxisConfig(
  ignore: ExploreAxisIgnore,
  hasTed: boolean,
): AxisConfig {
  if (ignore === 'ergo') {
    return {
      xLabel: '垂直后坐力 (越低越稳)',
      yLabel: '价格 (万₽)',
      getX: (p) => p.recoil_v,
      getY: (p) => p.price,
      formatXTick: (v) => v.toFixed(0),
      formatYTick: (v) => formatCompactPriceWan(v),
      xIsPrice: false,
      yIsPrice: true,
    };
  }
  if (ignore === 'recoil') {
    return {
      xLabel: hasTed ? '真实人机 TED (越高越快)' : '人机工效 (越高越快)',
      yLabel: '价格 (万₽)',
      getX: (p) => (hasTed && p.ted !== undefined ? p.ted : p.ergo),
      getY: (p) => p.price,
      formatXTick: (v) => v.toFixed(0),
      formatYTick: (v) => formatCompactPriceWan(v),
      xIsPrice: false,
      yIsPrice: true,
    };
  }
  return {
    xLabel: hasTed ? '真实人机 TED (越高越快)' : '人机工效 (越高越快)',
    yLabel: '垂直后坐力',
    getX: (p) => (hasTed && p.ted !== undefined ? p.ted : p.ergo),
    getY: (p) => p.recoil_v,
    formatXTick: (v) => v.toFixed(0),
    formatYTick: (v) => v.toFixed(0),
    xIsPrice: false,
    yIsPrice: false,
  };
}

function computeDomain(values: readonly number[], isPrice: boolean): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const v of values) {
    if (Number.isFinite(v)) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return [0, 100];
  }
  if (min === max) {
    const pad = Math.max(isPrice ? 20000 : 5, Math.abs(min) * 0.1);
    return [Math.max(isPrice ? 0 : -Infinity, min - pad), max + pad];
  }
  const span = max - min;
  const pad = span * 0.12;
  const lo = isPrice ? Math.max(0, min - pad) : min - pad;
  const hi = max + pad;
  return [lo, hi];
}

function makeTicks(min: number, max: number, count: number): number[] {
  if (count <= 1) return [min];
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, i) => min + step * i);
}

const SVG_W = 360;
const SVG_H = 264;
const PAD_L = 56;
const PAD_R = 18;
const PAD_T = 22;
const PAD_B = 46;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

export const ParetoTouchChart: React.FC<ParetoTouchChartProps> = ({
  points,
  ignore,
  selectedIndex,
  onSelectIndex,
}) => {
  const hasTed = useMemo(
    () => points.some((p) => p.ted !== undefined),
    [points],
  );

  const axis = useMemo(
    () => resolveAxisConfig(ignore, hasTed),
    [ignore, hasTed],
  );

  const { coords, xTicks, yTicks, polylinePoints } = useMemo(() => {
    const xs = points.map((p) => axis.getX(p));
    const ys = points.map((p) => axis.getY(p));
    const [xMin, xMax] = computeDomain(xs, axis.xIsPrice);
    const [yMin, yMax] = computeDomain(ys, axis.yIsPrice);

    const toSvgX = (v: number) =>
      PAD_L + ((v - xMin) / (xMax - xMin || 1)) * PLOT_W;
    const toSvgY = (v: number) =>
      PAD_T + PLOT_H - ((v - yMin) / (yMax - yMin || 1)) * PLOT_H;

    const plotted = points.map((point, idx) => ({
      idx,
      point,
      cx: toSvgX(axis.getX(point)),
      cy: toSvgY(axis.getY(point)),
    }));

    const sortedForLine = [...plotted].sort((a, b) => a.cx - b.cx || a.cy - b.cy);
    const lineStr = sortedForLine
      .map((p) => `${p.cx.toFixed(1)},${p.cy.toFixed(1)}`)
      .join(' ');

    return {
      coords: plotted,
      xTicks: makeTicks(xMin, xMax, 4).map((v) => ({ v, x: toSvgX(v) })),
      yTicks: makeTicks(yMin, yMax, 4).map((v) => ({ v, y: toSvgY(v) })),
      polylinePoints: lineStr,
    };
  }, [points, axis]);

  return (
    <div className="mtab-field" style={{ gap: 10 }}>
      <div className="mtab-chart-wrap">
        <svg
          className="mtab-chart-svg"
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          role="img"
          aria-label={`帕累托前沿散点图：横轴 ${axis.xLabel}，纵轴 ${axis.yLabel}，共 ${points.length} 个方案点`}
        >
          {/* Horizontal grid lines + Y ticks */}
          {yTicks.map((tick, i) => (
            <g key={`y-${i}`}>
              <line
                x1={PAD_L}
                y1={tick.y}
                x2={SVG_W - PAD_R}
                y2={tick.y}
                className="mtab-svg-grid"
                strokeDasharray={i === 0 ? undefined : '3 3'}
              />
              <text
                x={PAD_L - 8}
                y={tick.y + 4}
                textAnchor="end"
                className="mtab-svg-tick"
              >
                {axis.formatYTick(tick.v)}
              </text>
            </g>
          ))}

          {/* Vertical grid lines + X ticks */}
          {xTicks.map((tick, i) => (
            <g key={`x-${i}`}>
              <line
                x1={tick.x}
                y1={PAD_T}
                x2={tick.x}
                y2={PAD_T + PLOT_H}
                className="mtab-svg-grid"
                strokeDasharray={i === 0 ? undefined : '3 3'}
              />
              <text
                x={tick.x}
                y={PAD_T + PLOT_H + 17}
                textAnchor="middle"
                className="mtab-svg-tick"
              >
                {axis.formatXTick(tick.v)}
              </text>
            </g>
          ))}

          {/* Axes border */}
          <line
            x1={PAD_L}
            y1={PAD_T}
            x2={PAD_L}
            y2={PAD_T + PLOT_H}
            className="mtab-svg-axis"
          />
          <line
            x1={PAD_L}
            y1={PAD_T + PLOT_H}
            x2={SVG_W - PAD_R}
            y2={PAD_T + PLOT_H}
            className="mtab-svg-axis"
          />

          {/* Y axis title */}
          <text
            x={PAD_L}
            y={13}
            textAnchor="start"
            className="mtab-svg-axis-title"
          >
            {axis.yLabel}
          </text>

          {/* X axis title */}
          <text
            x={PAD_L + PLOT_W / 2}
            y={SVG_H - 6}
            textAnchor="middle"
            className="mtab-svg-axis-title"
          >
            {axis.xLabel}
          </text>

          {/* Pareto Frontier Polyline */}
          {coords.length > 1 && (
            <polyline
              className="mtab-svg-frontier"
              points={polylinePoints}
            />
          )}

          {/* Unselected points first, selected point on top so halo is never occluded */}
          {coords.map((c) => {
            if (c.idx === selectedIndex) return null;
            return (
              <g
                key={`pt-${c.idx}`}
                role="button"
                tabIndex={0}
                aria-label={`选择方案 #${c.idx + 1}，价格 ${formatCompactPriceWan(c.point.price)}，后坐 ${c.point.recoil_v.toFixed(1)}，人机 ${c.point.ergo.toFixed(1)}`}
                className="mtab-svg-point-hit"
                onClick={() => onSelectIndex(c.idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectIndex(c.idx);
                  }
                }}
              >
                {/* >=44px equivalent transparent touch target */}
                <circle cx={c.cx} cy={c.cy} r={22} fill="transparent" />
                <circle
                  cx={c.cx}
                  cy={c.cy}
                  r={7}
                  className="mtab-svg-dot"
                />
              </g>
            );
          })}

          {coords[selectedIndex] && (() => {
            const sel = coords[selectedIndex];
            return (
              <g
                key={`pt-selected-${sel.idx}`}
                role="button"
                tabIndex={0}
                aria-label={`已选方案 #${sel.idx + 1}，价格 ${formatCompactPriceWan(sel.point.price)}，后坐 ${sel.point.recoil_v.toFixed(1)}，人机 ${sel.point.ergo.toFixed(1)}`}
                className="mtab-svg-point-hit"
                onClick={() => onSelectIndex(sel.idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectIndex(sel.idx);
                  }
                }}
              >
                <circle cx={sel.cx} cy={sel.cy} r={22} fill="transparent" />
                {/* Golden halo ring */}
                <circle
                  cx={sel.cx}
                  cy={sel.cy}
                  r={15}
                  className="mtab-svg-halo"
                />
                <circle
                  cx={sel.cx}
                  cy={sel.cy}
                  r={10}
                  className="mtab-svg-dot-selected"
                />
                <text
                  x={sel.cx}
                  y={sel.cy + 3.5}
                  textAnchor="middle"
                  className="mtab-svg-dot-label"
                >
                  {sel.idx + 1}
                </text>
              </g>
            );
          })()}
        </svg>
      </div>

      {/* Horizontal scrollable quick-tap chips for closely spaced points */}
      <div
        className="mtab-point-chips"
        role="region"
        tabIndex={0}
        aria-label="帕累托方案点快速切换"
      >
        {points.map((pt, idx) => {
          const isSel = idx === selectedIndex;
          return (
            <button
              key={`chip-${idx}`}
              type="button"
              className={`mtab-point-chip${isSel ? ' is-selected' : ''}`}
              aria-pressed={isSel}
              onClick={() => onSelectIndex(idx)}
            >
              <span>#{idx + 1}</span>
              <span>₽{formatCompactPriceWan(pt.price)}</span>
              <span>后坐 {pt.recoil_v.toFixed(0)}</span>
              <span>人机 {pt.ergo.toFixed(0)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
