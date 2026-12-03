import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  X,
} from 'lucide-react';
import type {
  AccountType,
  ConfluenceKey,
  Direction,
  KillzoneSession,
  Outcome,
  Pair,
  PrefillTradeSetup,
  RiskSettings,
  RunnerStatus,
  TradeEntry,
  TradeMood,
} from '../types';
import {
  ACCOUNT_TYPES,
  ALL_CONFLUENCES,
  MISTAKE_TAGS,
  PAIRS,
  SETUP_TAGS,
  TRADE_MOODS,
} from '../types';
import {
  calculateGrade,
  calculateLotSize,
  calculatePartialBlendedR,
  compressImageToDataUrl,
  computeAutoRiskMetrics,
  formatCurrency,
  type EatSessionStatus,
} from '../utils/trading';
import { parseMt5ReportFile, type ImportedTradeDraft } from '../utils/mt5Parser';
import type { LightboxImage } from './ImageLightbox';

const SESSIONS: KillzoneSession[] = [
  'Asian',
  'London Killzone',
  'New York Killzone',
  'Off-Session',
];

interface LogTradeViewProps {
  accountMode: AccountType;
  onChangeAccountMode: (mode: AccountType) => void;
  eatStatus: EatSessionStatus;
  riskSettings: RiskSettings;
  trades: TradeEntry[];
  todayTrades: TradeEntry[];
  prefill: PrefillTradeSetup | null;
  initialDate?: string | null;
  onClearPrefill: () => void;
  onSaveTrade: (
    draft: Omit<TradeEntry, 'id' | 'userId' | 'createdAtMs'>
  ) => Promise<void>;
  onImportTrades: (
    drafts: ImportedTradeDraft[]
  ) => Promise<{ imported: number; skippedDuplicates: number }>;
  onOpenLightbox: (images: LightboxImage[], initialIndex?: number) => void;
}

export const LogTradeView: React.FC<LogTradeViewProps> = ({
  accountMode,
  onChangeAccountMode,
  eatStatus,
  riskSettings,
  trades,
  todayTrades,
  prefill,
  initialDate,
  onClearPrefill,
  onSaveTrade,
  onImportTrades,
  onOpenLightbox,
}) => {
  // MT5 Report Bulk Importer state
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Collapsible Position Size Calculator inside Log Trade tab
  const [calcOpen, setCalcOpen] = useState(false);
  const [calcPair, setCalcPair] = useState<Pair>('XAUUSD');
  const [calcBalance, setCalcBalance] = useState(String(riskSettings.accountBalance));
  const [calcRiskPct, setCalcRiskPct] = useState(String(riskSettings.defaultRiskPercent));
  const [calcEntry, setCalcEntry] = useState('');
  const [calcSl, setCalcSl] = useState('');

  useEffect(() => {
    setCalcBalance(String(riskSettings.accountBalance));
    setCalcRiskPct(String(riskSettings.defaultRiskPercent));
  }, [riskSettings.accountBalance, riskSettings.defaultRiskPercent]);

  // 5-Point Trade Entry Form State
  // 1. The Setup
  const [pair, setPair] = useState<Pair>('XAUUSD');
  const [direction, setDirection] = useState<Direction>('BUY');
  const [session, setSession] = useState<KillzoneSession>(eatStatus.session);
  const [tradeDate, setTradeDate] = useState<string>(initialDate || eatStatus.dateKey);
  const [setupTag, setSetupTag] = useState<string>(SETUP_TAGS[0]);
  const [confluences, setConfluences] = useState<ConfluenceKey[]>(
    eatStatus.isKillzone ? ['HTF Bias', 'Killzone'] : ['HTF Bias']
  );

  // 2. The Numbers
  const [entryPrice, setEntryPrice] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [lotSize, setLotSize] = useState('0.10');
  const [riskPercent, setRiskPercent] = useState(String(riskSettings.defaultRiskPercent));
  const [outcome, setOutcome] = useState<Outcome>('WIN');
  const [partialCloseEnabled, setPartialCloseEnabled] = useState(false);
  const [partialTp1Percent, setPartialTp1Percent] = useState('50');
  const [partialTp1R, setPartialTp1R] = useState('1.5');
  const [runnerStatus, setRunnerStatus] = useState<RunnerStatus>('BE');
  const [rMultiple, setRMultiple] = useState('2.0');
  const [pnlUsd, setPnlUsd] = useState('');

  // 3. Before & After Screenshots
  const [beforeScreenshot, setBeforeScreenshot] = useState<string | undefined>(undefined);
  const [afterScreenshot, setAfterScreenshot] = useState<string | undefined>(undefined);

  // 4. How You Felt
  const [mood, setMood] = useState<TradeMood>('Calm');

  // 5. Followed Your Plan?
  const [followedPlan, setFollowedPlan] = useState<boolean>(true);
  const [mistakes, setMistakes] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  const [prefillNotice, setPrefillNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);

  useEffect(() => {
    if (initialDate) {
      setTradeDate(initialDate);
    }
  }, [initialDate]);

  useEffect(() => {
    if (!prefill) return;
    if (prefill.pair) {
      setPair(prefill.pair);
      setCalcPair(prefill.pair);
    }
    if (prefill.direction) setDirection(prefill.direction);
    if (prefill.session) setSession(prefill.session);
    if (prefill.entryPrice !== undefined) {
      setEntryPrice(prefill.entryPrice);
      setCalcEntry(prefill.entryPrice);
    }
    if (prefill.stopLoss !== undefined) {
      setStopLoss(prefill.stopLoss);
      setCalcSl(prefill.stopLoss);
    }
    if (prefill.takeProfit !== undefined) setTakeProfit(prefill.takeProfit);
    if (prefill.setupTag) setSetupTag(prefill.setupTag);
    if (prefill.notes) setNotes(prefill.notes);

    setPrefillNotice(
      `Loaded "${prefill.setupTag || 'SMC Playbook'}" setup into Log Trade.`
    );
    onClearPrefill();
  }, [prefill, onClearPrefill]);

  // Daily Drawdown & Loss Guard
  const guard = useMemo(() => {
    const todayPnl = todayTrades.reduce((s, t) => s + t.pnlUsd, 0);
    const todayLosses = todayTrades.filter((t) => t.outcome === 'LOSS').length;
    const lossLimitHit =
      riskSettings.maxDailyLossUsd > 0 && todayPnl <= -riskSettings.maxDailyLossUsd;
    const countLimitHit =
      riskSettings.maxTradesPerDay > 0 &&
      (todayLosses >= riskSettings.maxTradesPerDay ||
        todayTrades.length >= riskSettings.maxTradesPerDay);

    return {
      todayPnl,
      todayLosses,
      todayCount: todayTrades.length,
      triggered: lossLimitHit || countLimitHit,
      lossLimitHit,
      countLimitHit,
    };
  }, [todayTrades, riskSettings.maxDailyLossUsd, riskSettings.maxTradesPerDay]);

  const calcResult = useMemo(
    () =>
      calculateLotSize({
        pair: calcPair,
        balance: Number(calcBalance),
        riskPercent: Number(calcRiskPct),
        entry: Number(calcEntry),
        stopLoss: Number(calcSl),
      }),
    [calcPair, calcBalance, calcRiskPct, calcEntry, calcSl]
  );

  // Live Auto Risk & R-Multiple Engine
  const autoRisk = useMemo(
    () =>
      computeAutoRiskMetrics({
        pair,
        direction,
        entry: Number(entryPrice),
        stopLoss: Number(stopLoss),
        takeProfit: Number(takeProfit),
        lotSize: Number(lotSize),
        pnlUsd: pnlUsd.trim() === '' ? null : Number(pnlUsd),
        accountBalance: riskSettings.accountBalance,
      }),
    [
      pair,
      direction,
      entryPrice,
      stopLoss,
      takeProfit,
      lotSize,
      pnlUsd,
      riskSettings.accountBalance,
    ]
  );

  useEffect(() => {
    if (autoRisk.riskPercent !== null && autoRisk.riskPercent > 0) {
      setRiskPercent(String(autoRisk.riskPercent));
    }
    if (autoRisk.realizedR !== null && pnlUsd.trim() !== '' && !partialCloseEnabled) {
      setRMultiple(String(autoRisk.realizedR));
    }
  }, [autoRisk.riskPercent, autoRisk.realizedR, pnlUsd, partialCloseEnabled]);

  const grade = useMemo(() => calculateGrade(confluences), [confluences]);

  const toggleConfluence = (key: ConfluenceKey) => {
    setConfluences((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const toggleMistake = (tag: string) => {
    setMistakes((prev) =>
      prev.includes(tag) ? prev.filter((m) => m !== tag) : [...prev, tag]
    );
  };

  const getEffectiveDollarRisk = (): number => {
    if (autoRisk.dollarRisk && autoRisk.dollarRisk > 0) return autoRisk.dollarRisk;
    const pct = Number(riskPercent) || riskSettings.defaultRiskPercent;
    return Math.max(1, (riskSettings.accountBalance * pct) / 100);
  };

  const handleOutcomeSelect = (next: Outcome) => {
    setOutcome(next);
    const riskDollar = getEffectiveDollarRisk();

    if (next === 'PARTIAL_WIN') {
      setPartialCloseEnabled(true);
      const computedR = calculatePartialBlendedR({
        tp1Percent: Number(partialTp1Percent) || 50,
        tp1R: Number(partialTp1R) || 1.5,
        runnerStatus,
        fullTpR: autoRisk.plannedRR ?? 2.5,
      });
      setRMultiple(String(computedR));
      setPnlUsd((computedR * riskDollar).toFixed(2));
    } else if (next === 'WIN') {
      setPartialCloseEnabled(false);
      const rVal = autoRisk.plannedRR && autoRisk.plannedRR > 0 ? autoRisk.plannedRR : 2;
      setRMultiple(String(rVal));
      setPnlUsd((rVal * riskDollar).toFixed(2));
    } else if (next === 'LOSS') {
      setPartialCloseEnabled(false);
      setRMultiple('-1');
      setPnlUsd((-riskDollar).toFixed(2));
    } else {
      setPartialCloseEnabled(false);
      setRMultiple('0');
      setPnlUsd('0');
    }
  };

  const handlePnlChange = (raw: string) => {
    setPnlUsd(raw);
    const val = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(val)) return;

    if (!partialCloseEnabled) {
      if (val > 0.01) setOutcome('WIN');
      else if (val < -0.01) setOutcome('LOSS');
      else setOutcome('BE');
    }

    const riskDollar = getEffectiveDollarRisk();
    if (riskDollar > 0 && !partialCloseEnabled) {
      setRMultiple((Math.round((val / riskDollar) * 100) / 100).toString());
    }
  };

  const updatePartialCalc = (tp1Pct: string, tp1R: string, runner: RunnerStatus) => {
    setPartialTp1Percent(tp1Pct);
    setPartialTp1R(tp1R);
    setRunnerStatus(runner);
    const computedR = calculatePartialBlendedR({
      tp1Percent: Number(tp1Pct) || 50,
      tp1R: Number(tp1R) || 1.5,
      runnerStatus: runner,
      fullTpR: autoRisk.plannedRR ?? 2.5,
    });
    setRMultiple(String(computedR));
    const riskDollar = getEffectiveDollarRisk();
    setPnlUsd((computedR * riskDollar).toFixed(2));
  };

  const applyCalcToForm = () => {
    setPair(calcPair);
    if (calcEntry) setEntryPrice(calcEntry);
    if (calcSl) setStopLoss(calcSl);
    if (calcResult) {
      setLotSize(calcResult.lotSize.toFixed(2));
      setRiskPercent(calcRiskPct);
    }
    setCalcOpen(false);
  };

  const handleChartFilePick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    slot: 'before' | 'after'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      if (slot === 'before') setBeforeScreenshot(compressed);
      else setAfterScreenshot(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach chart image.');
    }
  };

  const handleMt5ReportImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImporting(true);
    setImportFeedback(null);
    try {
      const content = await file.text();
      const parsed = parseMt5ReportFile({
        content,
        fileName: file.name,
        existingTrades: trades,
        accountMode,
        riskSettings,
      });

      if (parsed.error) {
        setImportFeedback({ type: 'error', message: parsed.error });
        return;
      }

      if (parsed.drafts.length === 0) {
        setImportFeedback({
          type: 'success',
          message: `All ${parsed.totalParsed} closed trades in "${file.name}" are already in your journal (${parsed.skippedDuplicates} duplicates skipped).`,
        });
        return;
      }

      const saved = await onImportTrades(parsed.drafts);
      const totalDupes = parsed.skippedDuplicates + saved.skippedDuplicates;
      const acctLabel = ACCOUNT_TYPES.find((a) => a.id === accountMode)?.label ?? 'Live';
      setImportFeedback({
        type: 'success',
        message: `Imported ${saved.imported} closed ${
          saved.imported === 1 ? 'trade' : 'trades'
        } into ${acctLabel}${totalDupes > 0 ? ` (${totalDupes} duplicates skipped)` : ''}.`,
      });
    } catch (err) {
      setImportFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to parse MT5 report file.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedOk(false);

    const eNum = Number(entryPrice);
    const slNum = Number(stopLoss);
    const tpNum = Number(takeProfit);
    const lotNum = Number(lotSize);
    const riskPctNum = Number(riskPercent);

    if (!eNum || eNum <= 0 || !slNum || slNum <= 0 || !tpNum || tpNum <= 0) {
      setError('Enter valid positive Entry, Stop Loss, and Take Profit levels.');
      return;
    }
    if (!lotNum || lotNum <= 0) {
      setError('Enter a valid positive Lot Size.');
      return;
    }
    if (!Number.isFinite(riskPctNum) || riskPctNum <= 0 || riskPctNum > 100) {
      setError('Enter a valid Risk % between 0.01 and 100.');
      return;
    }
    if (pnlUsd.trim() === '' || !Number.isFinite(Number(pnlUsd))) {
      setError('Enter your realized P&L ($).');
      return;
    }

    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(tradeDate) ? tradeDate : eatStatus.dateKey;

    setSaving(true);
    try {
      await onSaveTrade({
        accountType: accountMode,
        pair: pair.trim().toUpperCase(),
        direction,
        session,
        entryPrice: eNum,
        stopLoss: slNum,
        takeProfit: tpNum,
        lotSize: lotNum,
        riskPercent: Math.round(riskPctNum * 100) / 100,
        pnlUsd: Number(pnlUsd),
        rMultiple: Number(rMultiple || 0),
        outcome,
        partialCloseEnabled,
        partialTp1Percent: partialCloseEnabled ? Number(partialTp1Percent) || 50 : undefined,
        partialTp1R: partialCloseEnabled ? Number(partialTp1R) || 1.5 : undefined,
        runnerStatus: partialCloseEnabled ? runnerStatus : undefined,
        setupTag: setupTag.trim() || 'Liquidity Sweep',
        confluences,
        mistakes,
        grade,
        mood,
        followedPlan,
        notes: notes.trim() || undefined,
        mt5Screenshot: beforeScreenshot,
        tvScreenshot: afterScreenshot,
        tradeDate: safeDate,
      });

      setSavedOk(true);
      setEntryPrice('');
      setStopLoss('');
      setTakeProfit('');
      setPnlUsd('');
      setMistakes([]);
      setNotes('');
      setBeforeScreenshot(undefined);
      setAfterScreenshot(undefined);
      setMood('Calm');
      setFollowedPlan(true);
      setPrefillNotice(null);
      window.setTimeout(() => setSavedOk(false), 2400);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save trade.');
    } finally {
      setSaving(false);
    }
  };

  const gradeStyle =
    grade === 'A+'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
      : grade === 'A'
      ? 'bg-sky-500/15 text-sky-300 border-sky-500/40'
      : grade === 'B'
      ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
      : 'bg-rose-500/15 text-rose-300 border-rose-500/40';

  const accountLabel = ACCOUNT_TYPES.find((a) => a.id === accountMode)?.label ?? 'Live';

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-5 pt-4 pb-24 space-y-4">
      {/* Daily Drawdown & Loss Guard Warning Banner */}
      {guard.triggered && (
        <div className="rounded-2xl bg-rose-500/15 border border-rose-500/40 p-4 flex items-start gap-3">
          <AlertOctagon className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1 flex-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-display font-bold text-sm text-rose-200">
                Daily Drawdown &amp; Loss Guard Active — Take a Cooldown
              </h2>
              <span className="font-mono-num text-xs font-semibold text-rose-300">
                Today: {formatCurrency(guard.todayPnl, true)} · {guard.todayLosses}L / {guard.todayCount}T
              </span>
            </div>
            <p className="text-xs text-rose-200/85 leading-relaxed">
              {guard.lossLimitHit &&
                `Daily max loss limit (${formatCurrency(riskSettings.maxDailyLossUsd, false)}) reached. `}
              {guard.countLimitHit &&
                `Daily max losses/trades limit (${riskSettings.maxTradesPerDay}) reached. `}
              Pause trading until the next Kampala EAT session to protect your equity.
            </p>
          </div>
        </div>
      )}

      {prefillNotice && (
        <div className="rounded-2xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-emerald-200">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{prefillNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setPrefillNotice(null)}
            aria-label="Dismiss"
            className="text-emerald-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Local MT5 HTML/CSV Report Bulk Importer */}
      <section className="rounded-2xl bg-[#111827] border border-[#1E293B] p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
              <h2 className="font-display font-semibold text-sm text-slate-100">
                MT5 Report Bulk Importer
              </h2>
            </div>
            <p className="text-xs text-slate-400">
              Parses MetaTrader 5 HTML or CSV trade history locally into{' '}
              <span className="text-slate-200 font-medium">{accountLabel}</span> with zero duplicates.
            </p>
          </div>

          <label className="min-h-[42px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-2 shrink-0 cursor-pointer transition-colors">
            {importing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Importing...</span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="w-4 h-4" />
                <span>Import MT5 HTML/CSV</span>
              </>
            )}
            <input
              type="file"
              accept=".html,.htm,.csv,.txt,text/html,text/csv"
              disabled={importing}
              className="hidden"
              onChange={handleMt5ReportImport}
            />
          </label>
        </div>

        {importFeedback && (
          <div
            className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
              importFeedback.type === 'success'
                ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
                : 'bg-rose-500/12 border-rose-500/35 text-rose-200'
            }`}
          >
            <span>{importFeedback.message}</span>
            <button
              type="button"
              onClick={() => setImportFeedback(null)}
              aria-label="Dismiss import notice"
              className="opacity-75 hover:opacity-100 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* Compact Collapsible Position Size Calculator */}
      <section className="rounded-2xl bg-[#111827] border border-[#1E293B] overflow-hidden">
        <button
          type="button"
          onClick={() => setCalcOpen((o) => !o)}
          className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-800/30 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <Calculator className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-display font-semibold text-sm text-slate-100">
              Position Size Calculator
            </span>
            {calcResult && !calcOpen && (
              <span className="font-mono-num text-xs text-emerald-400 font-semibold">
                {calcResult.lotSize.toFixed(2)} lots
              </span>
            )}
          </div>
          {calcOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400" />
          )}
        </button>

        {calcOpen && (
          <div className="px-4 pb-4 pt-2 border-t border-[#1E293B] space-y-3">
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 p-1 rounded-xl bg-[#090D16] border border-[#1E293B]">
              {PAIRS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setCalcPair(p)}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    calcPair === p
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">Balance ($)</span>
                <input
                  type="number"
                  step="any"
                  value={calcBalance}
                  onChange={(e) => setCalcBalance(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">Risk (%)</span>
                <input
                  type="number"
                  step="0.1"
                  value={calcRiskPct}
                  onChange={(e) => setCalcRiskPct(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">Entry</span>
                <input
                  type="number"
                  step="any"
                  value={calcEntry}
                  onChange={(e) => setCalcEntry(e.target.value)}
                  placeholder={
                    calcPair === 'XAUUSD'
                      ? '2650.00'
                      : calcPair === 'BTC'
                      ? '95000'
                      : calcPair === 'USDJPY'
                      ? '150.000'
                      : '1.0850'
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-[11px] text-slate-400">Stop Loss</span>
                <input
                  type="number"
                  step="any"
                  value={calcSl}
                  onChange={(e) => setCalcSl(e.target.value)}
                  placeholder={
                    calcPair === 'XAUUSD'
                      ? '2645.00'
                      : calcPair === 'BTC'
                      ? '94500'
                      : calcPair === 'USDJPY'
                      ? '149.500'
                      : '1.0830'
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
                />
              </label>
            </div>

            <div className="rounded-xl bg-[#090D16] border border-[#1E293B] p-3 flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-3">
                <div>
                  <p className="text-[10px] text-slate-400">MT5 Lot Size</p>
                  <p className="font-mono-num text-2xl font-bold text-emerald-400">
                    {calcResult ? calcResult.lotSize.toFixed(2) : '0.00'}
                  </p>
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num">
                  <p>Risk: {calcResult ? formatCurrency(calcResult.riskUsd) : '$0.00'}</p>
                  <p>Stop: {calcResult ? calcResult.stopLabel : '—'}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={applyCalcToForm}
                disabled={!calcResult}
                className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-xs whitespace-nowrap cursor-pointer"
              >
                Apply to Trade
              </button>
            </div>
          </div>
        )}
      </section>

      {/* 5-Point Trade Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-[#111827] border border-[#1E293B] p-4 sm:p-5 space-y-6"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="font-display font-bold text-base text-slate-100">
              5-Point Trade Execution Log
            </h1>
            <p className="text-xs text-slate-400">
              Tagging into{' '}
              <span className="text-slate-200 font-medium">{accountLabel}</span> account.
            </p>
          </div>
          <span className={`px-2.5 py-1 rounded-xl border text-xs font-bold ${gradeStyle}`}>
            {grade} Setup ({confluences.length}/5)
          </span>
        </div>

        {/* Account Mode Quick Selector */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#090D16] border border-[#1E293B]">
          {ACCOUNT_TYPES.map((acc) => (
            <button
              key={acc.id}
              type="button"
              onClick={() => onChangeAccountMode(acc.id)}
              className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                accountMode === acc.id
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {acc.label}
            </button>
          ))}
        </div>

        {/* STEP 1: THE SETUP */}
        <div className="space-y-3.5 pt-2 border-t border-[#1E293B]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm text-slate-100">
              1. The Setup
            </h2>
            <span className="text-[11px] text-slate-400">
              Pair · Direction · Reason Tag
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <span className="text-[11px] font-medium text-slate-400">Pair</span>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 p-1 rounded-xl bg-[#090D16] border border-[#1E293B]">
                {PAIRS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPair(p)}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      pair === p
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-medium text-slate-400">Direction</span>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#090D16] border border-[#1E293B]">
                {(['BUY', 'SELL'] as Direction[]).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => setDirection(dir)}
                    className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      direction === dir
                        ? dir === 'BUY'
                          ? 'bg-sky-500/25 text-sky-300 border border-sky-500/40'
                          : 'bg-rose-500/25 text-rose-300 border border-rose-500/40'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {dir}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1.5 block">
              <span className="text-[11px] font-medium text-slate-400">Trade Date (EAT)</span>
              <input
                type="date"
                required
                value={tradeDate}
                onChange={(e) => setTradeDate(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
              />
            </label>

            <label className="space-y-1.5 block">
              <span className="text-[11px] font-medium text-slate-400">Session (EAT)</span>
              <select
                value={session}
                onChange={(e) => setSession(e.target.value as KillzoneSession)}
                className="w-full h-11 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 text-sm focus:outline-none focus:border-emerald-500"
              >
                {SESSIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-[11px] font-medium text-slate-400">Setup Reason</span>
              <input
                type="text"
                required
                maxLength={60}
                value={setupTag}
                onChange={(e) => setSetupTag(e.target.value)}
                placeholder="Liquidity Sweep"
                className="w-full h-11 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 text-sm focus:outline-none focus:border-emerald-500"
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SETUP_TAGS.filter((t) => t !== 'MT5 Import').map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSetupTag(tag)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                  setupTag === tag
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#090D16] border-[#1E293B] text-slate-400 hover:text-slate-200'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>

          {/* SMC Confluence Grader */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-400">
                SMC Confluences (Auto-Grades Setup)
              </span>
              <span className="text-[11px] text-slate-500">
                5 = A+ · 4 = A · 3 = B · ≤2 = C
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ALL_CONFLUENCES.map((item) => {
                const checked = confluences.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleConfluence(item)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-left text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      checked
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                        : 'bg-[#090D16] border-[#1E293B] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span className="truncate">{item}</span>
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                        checked
                          ? 'bg-emerald-500 border-emerald-400 text-slate-950'
                          : 'border-slate-700'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3 stroke-[2.5]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* STEP 2: THE NUMBERS */}
        <div className="space-y-3.5 pt-3 border-t border-[#1E293B]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm text-slate-100">
              2. The Numbers
            </h2>
            <span className="text-[11px] text-slate-400">
              Entry · SL · TP · Risk % · P&amp;L
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="space-y-1 block">
              <span className="text-[11px] text-slate-400">Entry Price</span>
              <input
                type="number"
                step="any"
                required
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                placeholder="0.00"
                className="w-full h-11 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] text-slate-400">Stop Loss</span>
              <input
                type="number"
                step="any"
                required
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                placeholder="0.00"
                className="w-full h-11 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] text-slate-400">
                Take Profit {autoRisk.plannedRR ? `(1:${autoRisk.plannedRR})` : ''}
              </span>
              <input
                type="number"
                step="any"
                required
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                placeholder="0.00"
                className="w-full h-11 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] text-slate-400">Lot Size (MT5)</span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={lotSize}
                onChange={(e) => setLotSize(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <label className="space-y-1 block">
              <span className="text-[11px] text-slate-400">Risk (%)</span>
              <input
                type="number"
                step="0.01"
                required
                value={riskPercent}
                onChange={(e) => setRiskPercent(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] text-slate-400">Realized P&amp;L ($)</span>
              <input
                type="number"
                step="0.01"
                required
                value={pnlUsd}
                onChange={(e) => handlePnlChange(e.target.value)}
                placeholder="200.00"
                className="w-full h-11 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-[11px] text-slate-400">Realized R</span>
              <input
                type="number"
                step="0.01"
                required
                value={rMultiple}
                onChange={(e) => setRMultiple(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 font-mono-num text-sm focus:outline-none focus:border-emerald-500"
              />
            </label>
          </div>

          {/* Live Auto Risk & R-Multiple Engine Strip */}
          <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#090D16] border border-[#1E293B] p-3">
            <div>
              <p className="text-[10px] text-slate-400">Auto Dollar Risk</p>
              <p className="font-mono-num text-sm font-bold text-rose-400 mt-0.5">
                {autoRisk.dollarRisk !== null
                  ? `-${formatCurrency(autoRisk.dollarRisk, false)}`
                  : '—'}
              </p>
              {autoRisk.stopLabel && (
                <p className="font-mono-num text-[10px] text-slate-500">
                  {autoRisk.stopLabel}
                </p>
              )}
            </div>

            <div>
              <p className="text-[10px] text-slate-400">Planned R:R</p>
              <p
                className={`font-mono-num text-sm font-bold mt-0.5 ${
                  autoRisk.plannedRR !== null && autoRisk.plannedRR >= 2
                    ? 'text-emerald-400'
                    : 'text-slate-200'
                }`}
              >
                {autoRisk.plannedRR !== null ? `1:${autoRisk.plannedRR.toFixed(2)}` : '—'}
              </p>
              <p className="text-[10px] text-slate-500">From Entry / SL / TP</p>
            </div>

            <div>
              <p className="text-[10px] text-slate-400">Realized R</p>
              <p
                className={`font-mono-num text-sm font-bold mt-0.5 ${
                  Number(rMultiple) > 0
                    ? 'text-emerald-400'
                    : Number(rMultiple) < 0
                    ? 'text-rose-400'
                    : 'text-slate-200'
                }`}
              >
                {autoRisk.realizedR !== null
                  ? `${autoRisk.realizedR >= 0 ? '+' : ''}${autoRisk.realizedR.toFixed(2)}R`
                  : pnlUsd.trim() !== ''
                  ? `${Number(rMultiple) >= 0 ? '+' : ''}${Number(rMultiple).toFixed(2)}R`
                  : '—'}
              </p>
              <p className="text-[10px] text-slate-500">Net PnL ÷ Risk</p>
            </div>
          </div>

          {/* Outcome Quick-Fill */}
          <div className="space-y-2">
            <span className="text-[11px] font-medium text-slate-400">
              Outcome Quick-Fill
            </span>
            <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#090D16] border border-[#1E293B]">
              {(
                [
                  { id: 'WIN', label: 'WIN' },
                  { id: 'PARTIAL_WIN', label: 'PARTIAL' },
                  { id: 'LOSS', label: 'LOSS' },
                  { id: 'BE', label: 'BE' },
                ] as Array<{ id: Outcome; label: string }>
              ).map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => handleOutcomeSelect(o.id)}
                  className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    outcome === o.id
                      ? o.id === 'WIN'
                        ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40'
                        : o.id === 'PARTIAL_WIN'
                        ? 'bg-teal-500/25 text-teal-300 border border-teal-500/40'
                        : o.id === 'LOSS'
                        ? 'bg-rose-500/25 text-rose-300 border border-rose-500/40'
                        : 'bg-slate-700 text-slate-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>

            {partialCloseEnabled && (
              <div className="rounded-xl bg-[#090D16] border border-teal-500/30 p-3 space-y-2.5">
                <p className="text-[11px] font-semibold text-teal-300">
                  Partial Close &amp; Runner Breakdown
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <label className="space-y-1 block">
                    <span className="text-[10px] text-slate-400">TP1 Closed (%)</span>
                    <input
                      type="number"
                      min="10"
                      max="95"
                      value={partialTp1Percent}
                      onChange={(e) =>
                        updatePartialCalc(e.target.value, partialTp1R, runnerStatus)
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#111827] border border-[#1E293B] text-slate-100 font-mono-num text-xs focus:outline-none focus:border-teal-500"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[10px] text-slate-400">TP1 Multiple (R)</span>
                    <input
                      type="number"
                      step="0.1"
                      value={partialTp1R}
                      onChange={(e) =>
                        updatePartialCalc(partialTp1Percent, e.target.value, runnerStatus)
                      }
                      className="w-full h-9 px-2.5 rounded-lg bg-[#111827] border border-[#1E293B] text-slate-100 font-mono-num text-xs focus:outline-none focus:border-teal-500"
                    />
                  </label>
                  <label className="space-y-1 block">
                    <span className="text-[10px] text-slate-400">Runner</span>
                    <select
                      value={runnerStatus}
                      onChange={(e) =>
                        updatePartialCalc(
                          partialTp1Percent,
                          partialTp1R,
                          e.target.value as RunnerStatus
                        )
                      }
                      className="w-full h-9 px-2 rounded-lg bg-[#111827] border border-[#1E293B] text-slate-100 text-xs focus:outline-none focus:border-teal-500"
                    >
                      <option value="BE">Break-Even</option>
                      <option value="TP2">Hit TP2</option>
                      <option value="OPEN">Still Open</option>
                      <option value="STOPPED">Stopped Out</option>
                    </select>
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* STEP 3: BEFORE & AFTER SCREENSHOTS */}
        <div className="space-y-3 pt-3 border-t border-[#1E293B]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm text-slate-100">
              3. Before &amp; After Screenshots
            </h2>
            <span className="text-[11px] text-slate-400">
              Marked-Up Entry &amp; Closed Chart
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#090D16] border border-[#1E293B] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-200">
                  Before Entry (Marked-Up)
                </span>
                {beforeScreenshot && (
                  <button
                    type="button"
                    onClick={() => setBeforeScreenshot(undefined)}
                    className="text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
              {beforeScreenshot ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenLightbox(
                      [{ src: beforeScreenshot, label: `${pair} Before Entry` }],
                      0
                    )
                  }
                  className="w-full h-28 rounded-lg overflow-hidden border border-[#1E293B] cursor-pointer"
                >
                  <img
                    src={beforeScreenshot}
                    alt="Before entry chart preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ) : (
                <label className="h-20 rounded-lg border border-dashed border-slate-700 hover:border-emerald-500/50 flex flex-col items-center justify-center gap-1 text-slate-400 hover:text-emerald-300 text-xs cursor-pointer transition-colors">
                  <ImagePlus className="w-4 h-4" />
                  <span>Upload Before Entry Chart</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleChartFilePick(e, 'before')}
                  />
                </label>
              )}
            </div>

            <div className="rounded-xl bg-[#090D16] border border-[#1E293B] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-200">
                  After Close (Result)
                </span>
                {afterScreenshot && (
                  <button
                    type="button"
                    onClick={() => setAfterScreenshot(undefined)}
                    className="text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
              {afterScreenshot ? (
                <button
                  type="button"
                  onClick={() =>
                    onOpenLightbox(
                      [{ src: afterScreenshot, label: `${pair} After Close` }],
                      0
                    )
                  }
                  className="w-full h-28 rounded-lg overflow-hidden border border-[#1E293B] cursor-pointer"
                >
                  <img
                    src={afterScreenshot}
                    alt="After close chart preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ) : (
                <label className="h-20 rounded-lg border border-dashed border-slate-700 hover:border-sky-500/50 flex flex-col items-center justify-center gap-1 text-slate-400 hover:text-sky-300 text-xs cursor-pointer transition-colors">
                  <ImagePlus className="w-4 h-4" />
                  <span>Upload After Close Chart</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleChartFilePick(e, 'after')}
                  />
                </label>
              )}
            </div>
          </div>
        </div>

        {/* STEP 4: HOW YOU FELT */}
        <div className="space-y-2.5 pt-3 border-t border-[#1E293B]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm text-slate-100">
              4. How You Felt
            </h2>
            <span className="text-[11px] text-slate-400">Single-tap state</span>
          </div>

          <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-[#090D16] border border-[#1E293B]">
            {TRADE_MOODS.map((m) => {
              const active = mood === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMood(m)}
                  className={`min-h-[42px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? m === 'Calm'
                        ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/40'
                        : m === 'Rushed'
                        ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40'
                        : 'bg-rose-500/25 text-rose-300 border border-rose-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>
        </div>

        {/* STEP 5: FOLLOWED YOUR PLAN? */}
        <div className="space-y-3 pt-3 border-t border-[#1E293B]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm text-slate-100">
              5. Followed Your Plan?
            </h2>
            <span className="text-[11px] text-slate-400">
              Sorts into Weekly Review buckets
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#090D16] border border-[#1E293B]">
            <button
              type="button"
              onClick={() => setFollowedPlan(true)}
              className={`min-h-[44px] rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                followedPlan
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Check className="w-4 h-4" />
              <span>Yes — Followed Plan</span>
            </button>
            <button
              type="button"
              onClick={() => setFollowedPlan(false)}
              className={`min-h-[44px] rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                !followedPlan
                  ? 'bg-rose-500 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <X className="w-4 h-4" />
              <span>No — Broke Plan</span>
            </button>
          </div>

          {!followedPlan && (
            <div className="space-y-2 pt-1">
              <span className="text-[11px] font-medium text-rose-300">
                Rule Broken Tags (Optional)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {MISTAKE_TAGS.map((tag) => {
                  const active = mistakes.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleMistake(tag)}
                      className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-rose-500/18 border-rose-500/45 text-rose-200'
                          : 'bg-[#090D16] border-[#1E293B] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="space-y-1.5 block">
            <span className="text-[11px] font-medium text-slate-400">
              Execution Notes (Optional)
            </span>
            <textarea
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Liquidity sweep timing, CHoCH confirmation, lesson..."
              className="w-full px-3 py-2 rounded-xl bg-[#090D16] border border-[#1E293B] text-slate-100 text-xs focus:outline-none focus:border-emerald-500 resize-none"
            />
          </label>
        </div>

        {error && (
          <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl px-3 py-2">
            {error}
          </p>
        )}

        {savedOk && (
          <p className="text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-3 py-2">
            Trade saved to journal.
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-display font-bold text-sm transition-colors cursor-pointer"
        >
          {saving ? 'Saving...' : 'Log Trade to Journal'}
        </button>
      </form>
    </div>
  );
};
