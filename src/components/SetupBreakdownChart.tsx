import React from 'react';
import { formatCurrency } from '../utils/trading';

interface SetupStat {
  tag: string;
  trades: number;
  wins: number;
  winRate: number;
  netPnl: number;
}

interface SetupBreakdownChartProps {
  stats: SetupStat[];
}

export const SetupBreakdownChart: React.FC<SetupBreakdownChartProps> = ({ stats }) => {
  if (stats.length === 0) {
    return (
      <div className="h-36 flex flex-col items-center justify-center text-center px-4">
        <p className="text-sm text-slate-400">No setup breakdown yet</p>
        <p className="text-xs text-slate-500 mt-1">
          Log trades with SMC setup tags to compare edge.
        </p>
      </div>
    );
  }

  const maxAbsPnl = Math.max(...stats.map((s) => Math.abs(s.netPnl)), 1);

  return (
    <div className="space-y-3">
      {stats.map((item) => {
        const isPos = item.netPnl >= 0;
        const barWidth = Math.max(8, Math.round((Math.abs(item.netPnl) / maxAbsPnl) * 100));
        return (
          <div key={item.tag} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium text-slate-200 truncate">{item.tag}</span>
                <span className="text-slate-500 font-mono-num shrink-0">
                  {item.wins}/{item.trades} ({item.winRate.toFixed(0)}%)
                </span>
              </div>
              <span
                className={`font-mono-num font-semibold shrink-0 ${
                  isPos ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {formatCurrency(item.netPnl, true)}
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-slate-800/90 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isPos ? 'bg-emerald-500/85' : 'bg-rose-500/80'
                }`}
                style={{ width: `${barWidth}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
