import React, { useState } from 'react';
import type { Pair } from '../types';
import { formatCurrency } from '../utils/trading';

interface EquityPoint {
  label: string;
  equity: number;
  pnl: number;
  date: string;
  pair: Pair;
}

interface EquityCurveChartProps {
  points: EquityPoint[];
  startingBalance: number;
}

export const EquityCurveChart: React.FC<EquityCurveChartProps> = ({
  points,
  startingBalance,
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="h-44 flex flex-col items-center justify-center text-center px-4">
        <p className="text-sm text-slate-400">No equity curve yet</p>
        <p className="text-xs text-slate-500 mt-1">
          Log your first trade to plot live account growth.
        </p>
      </div>
    );
  }

  const series: Array<{ label: string; equity: number; pnl: number; date: string; pair?: Pair }> = [
    { label: 'Start', equity: startingBalance, pnl: 0, date: 'Baseline' },
    ...points,
  ];

  const width = 600;
  const height = 200;
  const padX = 16;
  const padY = 20;

  const equities = series.map((s) => s.equity);
  const minVal = Math.min(...equities);
  const maxVal = Math.max(...equities);
  const range = maxVal - minVal || Math.max(startingBalance * 0.05, 100);

  const coords = series.map((s, idx) => {
    const x =
      padX +
      (idx / Math.max(1, series.length - 1)) * (width - padX * 2);
    const y =
      height -
      padY -
      ((s.equity - minVal) / range) * (height - padY * 2);
    return { x, y, ...s };
  });

  const linePath = coords.reduce((acc, pt, i, arr) => {
    if (i === 0) return `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
    const prev = arr[i - 1];
    const cpX = ((prev.x + pt.x) / 2).toFixed(1);
    return `${acc} C ${cpX} ${prev.y.toFixed(1)}, ${cpX} ${pt.y.toFixed(1)}, ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
  }, '');

  const last = coords[coords.length - 1];
  const first = coords[0];
  const areaPath = `${linePath} L ${last.x.toFixed(1)} ${(height - padY).toFixed(1)} L ${first.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`;

  const baselineY =
    height -
    padY -
    ((startingBalance - minVal) / range) * (height - padY * 2);

  const activePoint =
    activeIndex !== null && coords[activeIndex] ? coords[activeIndex] : last;
  const isPositive = activePoint.pnl >= 0;

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <span className="text-xs text-slate-400">
            {activePoint.pair ? `${activePoint.label} · ${activePoint.pair} · ${activePoint.date}` : 'Cumulative Equity'}
          </span>
          <div className="flex items-baseline gap-2 mt-0.5">
            <span className="text-xl font-bold font-mono-num text-slate-100">
              ${activePoint.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span
              className={`text-xs font-mono-num font-semibold ${
                isPositive ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatCurrency(activePoint.pnl, true)}
            </span>
          </div>
        </div>
        <span className="text-xs font-mono-num text-slate-500">
          {points.length} {points.length === 1 ? 'trade' : 'trades'}
        </span>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-44 select-none overflow-visible"
          role="img"
          aria-label="Equity Curve Chart"
        >
          <defs>
            <linearGradient id="equityEmeraldGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10B981" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          <line
            x1={padX}
            y1={baselineY}
            x2={width - padX}
            y2={baselineY}
            stroke="#334155"
            strokeWidth="1"
            strokeDasharray="4 4"
          />

          <path d={areaPath} fill="url(#equityEmeraldGrad)" />

          <path
            d={linePath}
            fill="none"
            stroke="#10B981"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {coords.map((pt, idx) => {
            const isSelected = activeIndex === idx || (activeIndex === null && idx === coords.length - 1);
            return (
              <g key={pt.label + idx}>
                {isSelected && (
                  <line
                    x1={pt.x}
                    y1={padY}
                    x2={pt.x}
                    y2={height - padY}
                    stroke="#10B981"
                    strokeOpacity="0.25"
                    strokeWidth="1"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 5 : 3}
                  fill={pt.pnl >= 0 ? '#10B981' : '#FB7185'}
                  stroke="#090D16"
                  strokeWidth="2"
                />
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={16}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => setActiveIndex(idx)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
