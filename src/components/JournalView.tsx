import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  ImagePlus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AccountType,
  BiasDirection,
  DailyBiasNote,
  Outcome,
  Pair,
  RiskSettings,
  SetupGrade,
  TradeEntry,
} from '../types';
import { ACCOUNT_TYPES, PAIRS } from '../types';
import {
  compressImageToDataUrl,
  computeJournalMetrics,
  computeSessionAndPairEdge,
  formatCurrency,
  formatPrice,
  getEatTimeAndKillzone,
} from '../utils/trading';
import { EquityCurveChart } from './EquityCurveChart';
import type { LightboxImage } from './ImageLightbox';
import { SetupBreakdownChart } from './SetupBreakdownChart';

interface JournalViewProps {
  accountMode: AccountType;
  trades: TradeEntry[];
  riskSettings: RiskSettings;
  dailyBias: DailyBiasNote;
  onSaveDailyBias: (note: DailyBiasNote) => Promise<void> | void;
  onDeleteTrade: (tradeId: string) => Promise<void> | void;
  onAttachScreenshot: (
    tradeId: string,
    dataUrl: string,
    slot?: 'mt5' | 'tv'
  ) => Promise<void> | void;
  onOpenLightbox: (images: LightboxImage[], initialIndex?: number) => void;
  onGoToLogTrade: () => void;
}

export const JournalView: React.FC<JournalViewProps> = ({
  accountMode,
  trades,
  riskSettings,
  dailyBias,
  onSaveDailyBias,
  onDeleteTrade,
  onAttachScreenshot,
  onOpenLightbox,
  onGoToLogTrade,
}) => {
  const [planOpen, setPlanOpen] = useState(false);
  const [bias, setBias] = useState<BiasDirection>(dailyBias.bias);
  const [htfNotes, setHtfNotes] = useState(dailyBias.htfNotes);
  const [newsEvents, setNewsEvents] = useState(dailyBias.newsEvents);
  const [planSaved, setPlanSaved] = useState(false);

  useEffect(() => {
    setBias(dailyBias.bias);
    setHtfNotes(dailyBias.htfNotes);
    setNewsEvents(dailyBias.newsEvents);
  }, [dailyBias]);

  const [searchQuery, setSearchQuery] = useState('');
  const [pairFilter, setPairFilter] = useState<'ALL' | Pair>('ALL');
  const [outcomeFilter, setOutcomeFilter] = useState<'ALL' | Outcome>('ALL');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | SetupGrade>('ALL');
  const [dateFilter, setDateFilter] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const stats = useMemo(
    () => computeJournalMetrics(trades, riskSettings.accountBalance),
    [trades, riskSettings.accountBalance]
  );

  const edgeStats = useMemo(() => computeSessionAndPairEdge(trades), [trades]);

  const availablePairs = useMemo(
    () => Array.from(new Set([...PAIRS, ...trades.map((t) => t.pair)])),
    [trades]
  );

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      pairFilter !== 'ALL' ||
      outcomeFilter !== 'ALL' ||
      gradeFilter !== 'ALL' ||
      dateFilter
  );

  const resetAllFilters = () => {
    setSearchQuery('');
    setPairFilter('ALL');
    setOutcomeFilter('ALL');
    setGradeFilter('ALL');
    setDateFilter(null);
  };

  const filteredTrades = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trades.filter((t) => {
      if (pairFilter !== 'ALL' && t.pair !== pairFilter) return false;
      if (outcomeFilter !== 'ALL' && t.outcome !== outcomeFilter) return false;
      if (gradeFilter !== 'ALL' && t.grade !== gradeFilter) return false;
      if (dateFilter && t.tradeDate !== dateFilter) return false;
      if (q) {
        const matchesPair = t.pair.toLowerCase().includes(q);
        const matchesSetup = t.setupTag.toLowerCase().includes(q);
        if (!matchesPair && !matchesSetup) return false;
      }
      return true;
    });
  }, [trades, searchQuery, pairFilter, outcomeFilter, gradeFilter, dateFilter]);

  const calendar = useMemo(() => {
    const todayKey = getEatTimeAndKillzone().dateKey;
    const [yStr, mStr] = todayKey.split('-');
    const year = Number(yStr);
    const monthIdx = Number(mStr) - 1;
    const first = new Date(Date.UTC(year, monthIdx, 1));
    const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
    const startDay = first.getUTCDay();

    const byDate = new Map<string, { pnl: number; count: number }>();
    trades.forEach((t) => {
      const prev = byDate.get(t.tradeDate) ?? { pnl: 0, count: 0 };
      prev.pnl += t.pnlUsd;
      prev.count += 1;
      byDate.set(t.tradeDate, prev);
    });

    const cells: Array<{
      dateKey: string | null;
      day: number | null;
      pnl: number;
      count: number;
      isToday: boolean;
    }> = [];

    for (let i = 0; i < startDay; i++) {
      cells.push({ dateKey: null, day: null, pnl: 0, count: 0, isToday: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dk = `${yStr}-${mStr}-${String(d).padStart(2, '0')}`;
      const info = byDate.get(dk) ?? { pnl: 0, count: 0 };
      cells.push({
        dateKey: dk,
        day: d,
        pnl: info.pnl,
        count: info.count,
        isToday: dk === todayKey,
      });
    }

    const monthLabel = first.toLocaleString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });

    return { monthLabel, cells };
  }, [trades]);

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveDailyBias({
      dateKey: dailyBias.dateKey,
      bias,
      htfNotes,
      newsEvents,
    });
    setPlanSaved(true);
    window.setTimeout(() => setPlanSaved(false), 1800);
  };

  const gradeBadge = (g: SetupGrade) =>
    g === 'A+'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
      : g === 'A'
      ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
      : g === 'B'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
      : 'bg-rose-500/15 text-rose-300 border-rose-500/35';

  const outcomeBadge = (o: Outcome) =>
    o === 'WIN'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : o === 'PARTIAL_WIN'
      ? 'bg-teal-500/15 text-teal-300 border-teal-500/30'
      : o === 'LOSS'
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : 'bg-slate-700/60 text-slate-300 border-slate-600/60';

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-5 pt-4 pb-24 space-y-5">
      {/* Collapsible Today's HTF Bias & News Reminder */}
      <section className="rounded-2xl bg-[#111827] border border-[#1E293B] overflow-hidden">
        <button
          type="button"
          onClick={() => setPlanOpen((o) => !o)}
          className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-800/30 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-display font-semibold text-sm text-slate-100">
                  Today&apos;s HTF Bias &amp; News Reminder
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                    bias === 'BULLISH'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : bias === 'BEARISH'
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                      : 'bg-slate-800 text-slate-300 border-slate-700'
                  }`}
                >
                  {bias}
                </span>
              </div>
              {!planOpen && (htfNotes || newsEvents) && (
                <p className="text-xs text-slate-400 truncate mt-0.5">
                  {htfNotes || newsEvents}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 text-slate-400">
            <span className="font-mono-num text-[11px] hidden sm:inline">
              {dailyBias.dateKey}
            </span>
            {planOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </div>
        </button>

        {planOpen && (
          <form
            onSubmit={handleSavePlan}
            className="px-4 pb-4 pt-2 border-t border-[#1E293B] space-y-3"
          >
            <div className="flex items-center gap-2">
              {(['BULLISH', 'BEARISH', 'NEUTRAL'] as BiasDirection[]).map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => setBias(dir)}
                  className={`flex-1 min-h-[40px] rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                    bias === dir
                      ? dir === 'BULLISH'
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                        : dir === 'BEARISH'
                        ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                        : 'bg-slate-700 border-slate-500 text-slate-100'
                      : 'bg-[#090D16] border-[#1E293B] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {dir}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="text-[11px] font-medium text-slate-400">
                  HTF Bias &amp; Key Draw on Liquidity
                </span>
                <textarea
                  rows={2}
                  maxLength={1500}
                  value={htfNotes}
                  onChange={(e) => setHtfNotes(e.target.value)}
                  placeholder="e.g. XAUUSD swept Asian Low; eyeing 4H bullish OB at 2642..."
                  className="w-full px-3 py-2 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 text-xs focus:outline-none focus:border-emerald-500 resize-none"
                />
              </label>

              <label className="space-y-1 block">
                <span className="text-[11px] font-medium text-slate-400">
                  High-Impact EAT News Times
                </span>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={newsEvents}
                  onChange={(e) => setNewsEvents(e.target.value)}
                  placeholder="e.g. 15:30 EAT USD Core CPI · 17:00 EAT ISM Services"
                  className="w-full px-3 py-2 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 text-xs focus:outline-none focus:border-emerald-500 resize-none"
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {planSaved ? (
                  <>
                    <Check className="w-4 h-4" />
                    Saved
                  </>
                ) : (
                  'Save Daily Plan'
                )}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Pro Trading Journal Analytics (6 KPI cards) */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5">
          <p className="text-[11px] text-slate-400">Net PnL</p>
          <p
            className={`font-mono-num text-lg sm:text-xl font-bold mt-1 ${
              stats.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCurrency(stats.netPnl, true)}
          </p>
          <p className="font-mono-num text-[11px] text-slate-500 mt-0.5">
            {stats.totalTrades} {stats.totalTrades === 1 ? 'trade' : 'trades'}
          </p>
        </div>

        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5">
          <p className="text-[11px] text-slate-400">Win Rate</p>
          <p className="font-mono-num text-lg sm:text-xl font-bold text-slate-100 mt-1">
            {stats.winRate.toFixed(1)}%
          </p>
          <p className="font-mono-num text-[11px] text-slate-500 mt-0.5">
            {stats.wins}W · {stats.partialWins}P · {stats.losses}L
          </p>
        </div>

        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5">
          <p className="text-[11px] text-slate-400">Profit Factor</p>
          <p className="font-mono-num text-lg sm:text-xl font-bold text-slate-100 mt-1">
            {stats.profitFactor >= 99 ? '∞' : stats.profitFactor.toFixed(2)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Gross W / Gross L</p>
        </div>

        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5">
          <p className="text-[11px] text-slate-400">Average R:R</p>
          <p
            className={`font-mono-num text-lg sm:text-xl font-bold mt-1 ${
              stats.avgRR >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {stats.avgRR >= 0 ? '+' : ''}
            {stats.avgRR.toFixed(2)}R
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Realized multiple</p>
        </div>

        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5">
          <p className="text-[11px] text-slate-400">Expectancy</p>
          <p
            className={`font-mono-num text-lg sm:text-xl font-bold mt-1 ${
              stats.expectancyUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCurrency(stats.expectancyUsd, true)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">$/trade avg</p>
        </div>

        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5">
          <p className="text-[11px] text-slate-400">Max Drawdown</p>
          <p className="font-mono-num text-lg sm:text-xl font-bold text-rose-400 mt-1">
            {stats.maxDrawdownUsd > 0
              ? `-${formatCurrency(stats.maxDrawdownUsd, false)}`
              : '$0.00'}
          </p>
          <p className="font-mono-num text-[11px] text-slate-500 mt-0.5">
            {stats.maxDrawdownPercent.toFixed(1)}% peak-to-trough
          </p>
        </div>
      </section>

      {/* Equity Curve & Setup Tag Breakdown */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-semibold text-sm text-slate-100">
                Equity Curve
              </h3>
              <p className="text-xs text-slate-400">
                Start {formatCurrency(riskSettings.accountBalance, false)}
              </p>
            </div>
            <span className="font-mono-num text-sm font-bold text-emerald-400">
              {formatCurrency(riskSettings.accountBalance + stats.netPnl, false)}
            </span>
          </div>
          <EquityCurveChart
            points={stats.equityCurve}
            startingBalance={riskSettings.accountBalance}
          />
        </div>

        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-semibold text-sm text-slate-100">
                Win Rate &amp; PnL by Setup Tag
              </h3>
              <p className="text-xs text-slate-400">
                Performance across SMC setups
              </p>
            </div>
            <span className="font-mono-num text-[11px] text-slate-400">
              {stats.setupBreakdown.length} tags
            </span>
          </div>
          <SetupBreakdownChart stats={stats.setupBreakdown} />
        </div>
      </section>

      {/* Session & Pair Edge Performance Card */}
      <section className="rounded-2xl bg-[#111827] border border-[#1E293B] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-semibold text-sm text-slate-100">
              Session &amp; Pair Edge
            </h3>
            <p className="text-xs text-slate-400">
              Real Win Rate &amp; Net R across Killzones and Symbols
            </p>
          </div>
          <span className="font-mono-num text-[11px] text-slate-400">
            {trades.length} {trades.length === 1 ? 'trade' : 'trades'}
          </span>
        </div>

        {trades.length === 0 ? (
          <div className="rounded-xl bg-[#090D16] border border-[#1E293B] px-4 py-6 text-center">
            <p className="text-xs text-slate-400">
              0 trades logged yet — log a setup or import an MT5 HTML/CSV report to compute your real Session &amp; Pair edge.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* By Session (London, NY, Asian) */}
            <div className="rounded-xl bg-[#090D16] border border-[#1E293B] p-3 space-y-2">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                By Session (EAT)
              </p>
              <div className="space-y-1.5">
                {edgeStats.sessions.map((s) => (
                  <div
                    key={s.key}
                    className="flex items-center justify-between gap-2 py-1.5 border-b last:border-b-0 border-[#1E293B]/70 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-slate-200">{s.label}</span>
                      <span className="font-mono-num text-[11px] text-slate-500">
                        {s.trades}T
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono-num shrink-0">
                      <span className="text-slate-300">
                        {s.trades > 0 ? `${s.winRate.toFixed(0)}% WR` : '—'}
                      </span>
                      <span
                        className={`font-bold min-w-[60px] text-right ${
                          s.netR > 0
                            ? 'text-emerald-400'
                            : s.netR < 0
                            ? 'text-rose-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {s.netR >= 0 ? '+' : ''}
                        {s.netR.toFixed(2)}R
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* By Symbol */}
            <div className="rounded-xl bg-[#090D16] border border-[#1E293B] p-3 space-y-2">
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                By Symbol
              </p>
              <div className="space-y-1.5">
                {edgeStats.pairs.map((p) => (
                  <div
                    key={p.key}
                    className="flex items-center justify-between gap-2 py-1.5 border-b last:border-b-0 border-[#1E293B]/70 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-slate-200 truncate">{p.label}</span>
                      <span className="font-mono-num text-[11px] text-slate-500">
                        {p.trades}T
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono-num shrink-0">
                      <span className="text-slate-300">{p.winRate.toFixed(0)}% WR</span>
                      <span
                        className={`font-bold min-w-[60px] text-right ${
                          p.netR > 0
                            ? 'text-emerald-400'
                            : p.netR < 0
                            ? 'text-rose-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {p.netR >= 0 ? '+' : ''}
                        {p.netR.toFixed(2)}R
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* EAT Monthly Calendar */}
      <section className="rounded-2xl bg-[#111827] border border-[#1E293B] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-emerald-400" />
            <h3 className="font-display font-semibold text-sm text-slate-100">
              {calendar.monthLabel} (EAT)
            </h3>
          </div>
          {dateFilter && (
            <button
              type="button"
              onClick={() => setDateFilter(null)}
              className="text-xs font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
            >
              Clear ({dateFilter})
            </button>
          )}
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <span key={i} className="text-[10px] font-medium text-slate-500 pb-1">
              {d}
            </span>
          ))}
          {calendar.cells.map((c, idx) => {
            if (!c.dateKey || c.day === null) {
              return <div key={`empty-${idx}`} className="h-11 rounded-lg" />;
            }
            const hasTrades = c.count > 0;
            const selected = dateFilter === c.dateKey;
            const tone = !hasTrades
              ? 'bg-[#090D16] border-[#1E293B]/60 text-slate-500'
              : c.pnl > 0
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
              : c.pnl < 0
              ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
              : 'bg-slate-800/80 border-slate-700 text-slate-300';

            return (
              <button
                key={c.dateKey}
                type="button"
                onClick={() =>
                  setDateFilter((prev) => (prev === c.dateKey ? null : c.dateKey))
                }
                className={`h-11 rounded-lg border px-1 flex flex-col items-center justify-center transition-colors cursor-pointer ${tone} ${
                  selected ? 'ring-2 ring-emerald-400' : ''
                } ${c.isToday && !selected ? 'ring-1 ring-slate-500' : ''}`}
              >
                <span className="font-mono-num text-[10px] leading-none">{c.day}</span>
                {hasTrades && (
                  <span className="font-mono-num text-[9px] font-semibold mt-1 leading-none truncate max-w-full">
                    {c.pnl >= 0 ? '+' : ''}
                    {Math.round(c.pnl)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Trade Ledger */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <h2 className="font-display font-semibold text-base text-slate-100">
              Trade Ledger
            </h2>
            <span className="text-xs text-slate-400">
              · {ACCOUNT_TYPES.find((a) => a.id === accountMode)?.label ?? 'Live'}
            </span>
            {trades.length > 0 && (
              <span className="font-mono-num text-xs text-slate-500">
                · {hasActiveFilters ? `${filteredTrades.length} of ${trades.length}` : trades.length}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Filter by pair"
              value={pairFilter}
              onChange={(e) => setPairFilter(e.target.value as 'ALL' | Pair)}
              className="h-10 px-2.5 rounded-xl bg-[#111827] border border-[#1E293B] text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="ALL">All Pairs</option>
              {availablePairs.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by outcome"
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value as 'ALL' | Outcome)}
              className="h-10 px-2.5 rounded-xl bg-[#111827] border border-[#1E293B] text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="ALL">All Outcomes</option>
              <option value="WIN">WIN</option>
              <option value="PARTIAL_WIN">PARTIAL WIN</option>
              <option value="LOSS">LOSS</option>
              <option value="BE">BE</option>
            </select>

            <select
              aria-label="Filter by grade"
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value as 'ALL' | SetupGrade)}
              className="h-10 px-2.5 rounded-xl bg-[#111827] border border-[#1E293B] text-xs text-slate-200 focus:outline-none focus:border-emerald-500"
            >
              <option value="ALL">All Grades</option>
              <option value="A+">A+ Setup</option>
              <option value="A">A Setup</option>
              <option value="B">B Setup</option>
              <option value="C">C Setup</option>
            </select>
          </div>
        </div>

        {/* Search by Pair or Setup Tag */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            inputMode="search"
            enterKeyHint="search"
            aria-label="Search trades by currency pair or setup tag"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search pair or setup tag (e.g. XAUUSD, OB + FVG, Liquidity Sweep)..."
            className="w-full min-h-[44px] pl-10 pr-11 rounded-xl bg-[#111827] border border-[#1E293B] text-sm sm:text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {filteredTrades.length === 0 ? (
          <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-slate-500 mx-auto" />
            <div className="space-y-1">
              <p className="font-display font-semibold text-sm text-slate-200">
                {trades.length === 0 ? 'No trades logged yet' : 'No trades match filters'}
              </p>
              <p className="text-xs text-slate-400">
                {trades.length === 0
                  ? 'Log your first SMC execution to start tracking your edge.'
                  : 'Clear your search query, date, or filter selection to inspect all trades.'}
              </p>
            </div>
            {trades.length === 0 ? (
              <button
                type="button"
                onClick={onGoToLogTrade}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Log First Trade
              </button>
            ) : (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-xs cursor-pointer transition-colors"
              >
                Reset Filters
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTrades.map((trade) => {
              const images: LightboxImage[] = [];
              if (trade.mt5Screenshot) {
                images.push({
                  src: trade.mt5Screenshot,
                  label: `${trade.pair} ${trade.direction} — Entry Chart`,
                });
              }
              if (trade.tvScreenshot) {
                images.push({
                  src: trade.tvScreenshot,
                  label: `${trade.pair} ${trade.direction} — Exit Chart`,
                });
              }

              return (
                <article
                  key={trade.id}
                  className="rounded-2xl bg-[#111827] border border-[#1E293B] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-center flex-wrap gap-1.5">
                        <span className="font-display font-bold text-base text-slate-100">
                          {trade.pair}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                            trade.direction === 'BUY'
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          }`}
                        >
                          {trade.direction}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${outcomeBadge(
                            trade.outcome
                          )}`}
                        >
                          {trade.outcome === 'PARTIAL_WIN' ? 'PARTIAL' : trade.outcome}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${gradeBadge(
                            trade.grade
                          )}`}
                        >
                          {trade.grade} Setup
                        </span>
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 text-[11px]">
                        <span className="px-2 py-0.5 rounded-md bg-slate-800/70 border border-slate-700/70 text-slate-300">
                          {trade.session}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-800/70 border border-slate-700/70 text-slate-300">
                          {trade.setupTag}
                        </span>
                        <span className="font-mono-num text-slate-400">
                          {trade.tradeDate}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono-num text-base sm:text-lg font-bold ${
                          trade.pnlUsd > 0
                            ? 'text-emerald-400'
                            : trade.pnlUsd < 0
                            ? 'text-rose-400'
                            : 'text-slate-300'
                        }`}
                      >
                        {formatCurrency(trade.pnlUsd, true)}
                      </p>
                      <p
                        className={`font-mono-num text-xs font-medium ${
                          trade.rMultiple > 0
                            ? 'text-emerald-400/90'
                            : trade.rMultiple < 0
                            ? 'text-rose-400/90'
                            : 'text-slate-400'
                        }`}
                      >
                        {trade.rMultiple >= 0 ? '+' : ''}
                        {trade.rMultiple.toFixed(2)}R
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2 rounded-xl bg-[#090D16] border border-[#1E293B] p-2.5 text-xs">
                    <div>
                      <p className="text-[10px] text-slate-500">Entry</p>
                      <p className="font-mono-num font-medium text-slate-200 mt-0.5">
                        {formatPrice(trade.pair, trade.entryPrice)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Stop Loss</p>
                      <p className="font-mono-num font-medium text-rose-300 mt-0.5">
                        {formatPrice(trade.pair, trade.stopLoss)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Take Profit</p>
                      <p className="font-mono-num font-medium text-emerald-300 mt-0.5">
                        {formatPrice(trade.pair, trade.takeProfit)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500">Lots</p>
                      <p className="font-mono-num font-medium text-slate-200 mt-0.5">
                        {trade.lotSize.toFixed(2)}
                      </p>
                    </div>
                  </div>

                  {trade.partialCloseEnabled && (
                    <div className="text-xs text-teal-300 bg-teal-500/10 border border-teal-500/20 rounded-xl px-3 py-1.5 font-mono-num">
                      Partial Close: {trade.partialTp1Percent ?? 50}% secured at{' '}
                      {trade.partialTp1R ?? 1.5}R · Runner: {trade.runnerStatus ?? 'BE'}
                    </div>
                  )}

                  {trade.confluences.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {trade.confluences.map((c) => (
                        <span
                          key={c}
                          className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-300"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  )}

                  {trade.mistakes && trade.mistakes.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-rose-300">
                      <span className="text-slate-500 font-medium">Mistakes:</span>
                      <span>{trade.mistakes.join(' · ')}</span>
                    </div>
                  )}

                  {trade.notes && (
                    <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                      {trade.notes}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-1 border-t border-[#1E293B]/80">
                    <div className="flex items-center flex-wrap gap-2">
                      {trade.mt5Screenshot ? (
                        <button
                          type="button"
                          onClick={() => onOpenLightbox(images, 0)}
                          className="relative h-14 w-20 rounded-xl overflow-hidden border border-[#1E293B] hover:border-emerald-500/60 transition-colors cursor-pointer"
                        >
                          <img
                            src={trade.mt5Screenshot}
                            alt="Entry Chart"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[9px] font-semibold text-slate-200 px-1 py-0.5 text-center">
                            Entry
                          </span>
                        </button>
                      ) : (
                        <label className="h-12 px-2.5 rounded-xl border border-dashed border-slate-700 hover:border-emerald-500/50 text-[11px] text-slate-400 hover:text-emerald-300 flex items-center gap-1.5 cursor-pointer transition-colors">
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>+ Entry</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              const url = await compressImageToDataUrl(file);
                              await onAttachScreenshot(trade.id, url, 'mt5');
                            }}
                          />
                        </label>
                      )}

                      {trade.tvScreenshot ? (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenLightbox(images, trade.mt5Screenshot ? 1 : 0)
                          }
                          className="relative h-14 w-20 rounded-xl overflow-hidden border border-[#1E293B] hover:border-sky-500/60 transition-colors cursor-pointer"
                        >
                          <img
                            src={trade.tvScreenshot}
                            alt="Exit Chart"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[9px] font-semibold text-slate-200 px-1 py-0.5 text-center">
                            Exit
                          </span>
                        </button>
                      ) : (
                        <label className="h-12 px-2.5 rounded-xl border border-dashed border-slate-700 hover:border-sky-500/50 text-[11px] text-slate-400 hover:text-sky-300 flex items-center gap-1.5 cursor-pointer transition-colors">
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>+ Exit</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              const url = await compressImageToDataUrl(file);
                              await onAttachScreenshot(trade.id, url, 'tv');
                            }}
                          />
                        </label>
                      )}
                    </div>

                    <div>
                      {confirmDeleteId === trade.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteTrade(trade.id);
                              setConfirmDeleteId(null);
                            }}
                            className="min-h-[36px] px-2.5 rounded-lg bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[36px] px-2 rounded-lg bg-slate-800 text-slate-300 text-[11px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(trade.id)}
                          aria-label="Delete trade"
                          className="min-w-[38px] min-h-[38px] rounded-xl text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
