import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Plus,
  Trash2,
} from 'lucide-react';
import { ACCOUNT_TYPES, type AccountType, type Outcome, type SetupGrade, type TradeEntry } from '../types';
import {
  compressImageToDataUrl,
  formatCurrency,
  formatPrice,
  getEatTimeAndKillzone,
  isTradePlanFollowed,
} from '../utils/trading';
import type { LightboxImage } from './ImageLightbox';

interface CalendarViewProps {
  accountMode: AccountType;
  trades: TradeEntry[];
  onDeleteTrade: (tradeId: string) => Promise<void> | void;
  onAttachScreenshot: (
    tradeId: string,
    dataUrl: string,
    slot?: 'mt5' | 'tv'
  ) => Promise<void> | void;
  onOpenLightbox: (images: LightboxImage[], initialIndex?: number) => void;
  onGoToLogTrade: (dateKey?: string) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  accountMode,
  trades,
  onDeleteTrade,
  onAttachScreenshot,
  onOpenLightbox,
  onGoToLogTrade,
}) => {
  const todayKey = getEatTimeAndKillzone().dateKey;
  const [todayYear, todayMonth] = todayKey.split('-').map(Number);

  const [viewYear, setViewYear] = useState(todayYear);
  const [viewMonth, setViewMonth] = useState(todayMonth); // 1-12
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const monthPrefix = `${viewYear}-${String(viewMonth).padStart(2, '0')}`;

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    setViewYear(todayYear);
    setViewMonth(todayMonth);
    setSelectedDate(todayKey);
  };

  const calendarData = useMemo(() => {
    const first = new Date(Date.UTC(viewYear, viewMonth - 1, 1));
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const startDay = first.getUTCDay();

    const byDate = new Map<string, TradeEntry[]>();
    for (const t of trades) {
      const list = byDate.get(t.tradeDate) ?? [];
      list.push(t);
      byDate.set(t.tradeDate, list);
    }

    let monthlyPnl = 0;
    let monthlyTrades = 0;
    let monthlyWins = 0;
    let greenDays = 0;
    let redDays = 0;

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
      const dk = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayTrades = byDate.get(dk) ?? [];
      const dayPnl = dayTrades.reduce((acc, t) => acc + t.pnlUsd, 0);

      if (dayTrades.length > 0) {
        monthlyPnl += dayPnl;
        monthlyTrades += dayTrades.length;
        monthlyWins += dayTrades.filter(
          (t) => t.outcome === 'WIN' || t.outcome === 'PARTIAL_WIN'
        ).length;
        if (dayPnl > 0) greenDays++;
        else if (dayPnl < 0) redDays++;
      }

      cells.push({
        dateKey: dk,
        day: d,
        pnl: Math.round(dayPnl * 100) / 100,
        count: dayTrades.length,
        isToday: dk === todayKey,
      });
    }

    const monthLabel = first.toLocaleString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });

    const monthlyWinRate = monthlyTrades > 0 ? (monthlyWins / monthlyTrades) * 100 : 0;

    return {
      monthLabel,
      cells,
      monthlyPnl: Math.round(monthlyPnl * 100) / 100,
      monthlyTrades,
      monthlyWinRate,
      greenDays,
      redDays,
      byDate,
    };
  }, [trades, viewYear, viewMonth, todayKey]);

  const selectedDayTrades = useMemo(() => {
    const list = calendarData.byDate.get(selectedDate) ?? [];
    return [...list].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [calendarData.byDate, selectedDate]);

  const selectedDayPnl = useMemo(
    () => selectedDayTrades.reduce((sum, t) => sum + t.pnlUsd, 0),
    [selectedDayTrades]
  );

  const selectedDayStats = useMemo(() => {
    let wins = 0;
    let losses = 0;
    for (const t of selectedDayTrades) {
      if (t.outcome === 'WIN' || t.outcome === 'PARTIAL_WIN') wins++;
      else if (t.outcome === 'LOSS') losses++;
    }
    return { wins, losses };
  }, [selectedDayTrades]);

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

  const isViewingCurrentMonth =
    monthPrefix === `${todayYear}-${String(todayMonth).padStart(2, '0')}`;

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-5 pt-4 pb-24 space-y-4">
      {/* Monthly PnL KPI Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5">
          <p className="text-[11px] text-slate-400">Month Net PnL</p>
          <p
            className={`font-mono-num text-lg sm:text-xl font-bold mt-1 ${
              calendarData.monthlyPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatCurrency(calendarData.monthlyPnl, true)}
          </p>
        </div>

        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5">
          <p className="text-[11px] text-slate-400">Green / Red Days</p>
          <p className="font-mono-num text-lg sm:text-xl font-bold mt-1 text-slate-100">
            <span className="text-emerald-400">{calendarData.greenDays}</span>
            <span className="text-slate-600 mx-1">/</span>
            <span className="text-rose-400">{calendarData.redDays}</span>
          </p>
        </div>

        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5">
          <p className="text-[11px] text-slate-400">Month Trades</p>
          <p className="font-mono-num text-lg sm:text-xl font-bold text-slate-100 mt-1">
            {calendarData.monthlyTrades}
          </p>
        </div>

        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5">
          <p className="text-[11px] text-slate-400">Month Win Rate</p>
          <p className="font-mono-num text-lg sm:text-xl font-bold text-slate-100 mt-1">
            {calendarData.monthlyWinRate.toFixed(1)}%
          </p>
        </div>
      </section>

      {/* Interactive Monthly Calendar Grid */}
      <section className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5 sm:p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarDays className="w-4 h-4 text-emerald-400 shrink-0" />
            <h1 className="font-display font-bold text-sm sm:text-base text-slate-100 truncate">
              {calendarData.monthLabel}{' '}
              <span className="text-slate-500 font-normal text-xs">
                · {ACCOUNT_TYPES.find((a) => a.id === accountMode)?.label ?? 'Live'} (EAT)
              </span>
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isViewingCurrentMonth && (
              <button
                type="button"
                onClick={handleJumpToday}
                className="h-9 px-2.5 rounded-xl bg-[#090D16] border border-[#1E293B] text-xs font-medium text-emerald-400 hover:bg-slate-800 cursor-pointer"
              >
                Today
              </button>
            )}
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="w-9 h-9 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="w-9 h-9 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <span
              key={d}
              className="text-[10px] sm:text-[11px] font-semibold text-slate-500 pb-1"
            >
              {d}
            </span>
          ))}

          {calendarData.cells.map((c, idx) => {
            if (!c.dateKey || c.day === null) {
              return <div key={`empty-${idx}`} className="h-14 sm:h-16 rounded-xl" />;
            }
            const hasTrades = c.count > 0;
            const isSelected = selectedDate === c.dateKey;
            const tone = !hasTrades
              ? 'bg-[#090D16] border-[#1E293B]/70 text-slate-500 hover:border-slate-700'
              : c.pnl > 0
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/22'
              : c.pnl < 0
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/22'
              : 'bg-slate-800/80 border-slate-600 text-slate-200';

            return (
              <button
                key={c.dateKey}
                type="button"
                onClick={() => setSelectedDate(c.dateKey!)}
                className={`h-14 sm:h-16 rounded-xl border p-1 sm:p-1.5 flex flex-col items-center justify-between transition-all cursor-pointer ${tone} ${
                  isSelected
                    ? 'ring-2 ring-emerald-400 ring-offset-1 ring-offset-[#111827]'
                    : c.isToday
                    ? 'ring-1 ring-slate-500'
                    : ''
                }`}
              >
                <div className="w-full flex items-center justify-between leading-none">
                  <span className="font-mono-num text-[10px] sm:text-xs font-semibold">
                    {c.day}
                  </span>
                  {hasTrades && (
                    <span className="font-mono-num text-[9px] opacity-75">
                      {c.count}T
                    </span>
                  )}
                </div>

                {hasTrades ? (
                  <span className="font-mono-num text-[10px] sm:text-xs font-bold leading-none truncate max-w-full">
                    {c.pnl >= 0 ? '+' : '-'}
                    ${Math.abs(Math.round(c.pnl))}
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-700 leading-none">·</span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Daily Trade Breakdown Panel */}
      <section className="space-y-3">
        <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-display font-bold text-sm sm:text-base text-slate-100">
                Daily Breakdown
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-[#090D16] border border-[#1E293B] font-mono-num text-xs text-slate-300">
                {selectedDate}
              </span>
            </div>
            <p className="font-mono-num text-xs text-slate-400 mt-1">
              {selectedDayTrades.length}{' '}
              {selectedDayTrades.length === 1 ? 'trade' : 'trades'} ·{' '}
              {selectedDayStats.wins}W / {selectedDayStats.losses}L
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`font-mono-num text-lg font-bold ${
                selectedDayPnl > 0
                  ? 'text-emerald-400'
                  : selectedDayPnl < 0
                  ? 'text-rose-400'
                  : 'text-slate-300'
              }`}
            >
              {formatCurrency(selectedDayPnl, true)}
            </span>
            <button
              type="button"
              onClick={() => onGoToLogTrade(selectedDate)}
              className="min-h-[38px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Log
            </button>
          </div>
        </div>

        {selectedDayTrades.length === 0 ? (
          <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-7 text-center space-y-2">
            <p className="font-display font-semibold text-sm text-slate-200">
              No trades logged on {selectedDate}
            </p>
            <p className="text-xs text-slate-400">
              Tap any highlighted date on the calendar to inspect trades or log a new setup for this day.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {selectedDayTrades.map((trade) => {
              const images: LightboxImage[] = [];
              if (trade.mt5Screenshot) {
                images.push({
                  src: trade.mt5Screenshot,
                  label: `${trade.pair} ${trade.direction} — Before Entry`,
                });
              }
              if (trade.tvScreenshot) {
                images.push({
                  src: trade.tvScreenshot,
                  label: `${trade.pair} ${trade.direction} — After Close`,
                });
              }
              const followed = isTradePlanFollowed(trade);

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
                        <span
                          className={`px-2 py-0.5 rounded-md border font-semibold ${
                            followed
                              ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                              : 'bg-rose-500/12 border-rose-500/30 text-rose-300'
                          }`}
                        >
                          {followed ? 'Followed Plan' : 'Broke Plan'}
                        </span>
                        {trade.mood && (
                          <span
                            className={`px-2 py-0.5 rounded-md border font-semibold ${
                              trade.mood === 'Calm'
                                ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30'
                                : trade.mood === 'Rushed'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                            }`}
                          >
                            {trade.mood}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-md bg-slate-800/70 border border-slate-700/70 text-slate-300">
                          {trade.session}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-slate-800/70 border border-slate-700/70 text-slate-300">
                          {trade.setupTag}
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
                          className="relative h-12 w-18 rounded-xl overflow-hidden border border-[#1E293B] hover:border-emerald-500/60 transition-colors cursor-pointer"
                        >
                          <img
                            src={trade.mt5Screenshot}
                            alt="Before Entry Chart"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[9px] font-semibold text-slate-200 px-1 py-0.5 text-center">
                            Before
                          </span>
                        </button>
                      ) : (
                        <label className="h-10 px-2.5 rounded-xl border border-dashed border-slate-700 hover:border-emerald-500/50 text-[11px] text-slate-400 hover:text-emerald-300 flex items-center gap-1.5 cursor-pointer transition-colors">
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>+ Before</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              try {
                                const url = await compressImageToDataUrl(file);
                                await onAttachScreenshot(trade.id, url, 'mt5');
                              } catch (err) {
                                console.warn('Failed to attach before screenshot:', err);
                              }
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
                          className="relative h-12 w-18 rounded-xl overflow-hidden border border-[#1E293B] hover:border-sky-500/60 transition-colors cursor-pointer"
                        >
                          <img
                            src={trade.tvScreenshot}
                            alt="After Close Chart"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[9px] font-semibold text-slate-200 px-1 py-0.5 text-center">
                            After
                          </span>
                        </button>
                      ) : (
                        <label className="h-10 px-2.5 rounded-xl border border-dashed border-slate-700 hover:border-sky-500/50 text-[11px] text-slate-400 hover:text-sky-300 flex items-center gap-1.5 cursor-pointer transition-colors">
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>+ After</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              try {
                                const url = await compressImageToDataUrl(file);
                                await onAttachScreenshot(trade.id, url, 'tv');
                              } catch (err) {
                                console.warn('Failed to attach after screenshot:', err);
                              }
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
