import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightCircle,
  BookOpen,
  BrainCircuit,
  Calculator,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  PlusSquare,
  Share,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AccountType,
  CoachReview,
  KillzoneSession,
  Pair,
  PlaybookModel,
  RiskSettings,
  TradeEntry,
} from '../types';
import { ACCOUNT_TYPES, PAIRS, SETUP_TAGS } from '../types';
import {
  calculateLotSize,
  computeMistakeBreakdown,
  formatCurrency,
} from '../utils/trading';
import { usePWAInstall } from '../hooks/usePWAInstall';

export type DrawerSection =
  | 'menu'
  | 'playbook'
  | 'calculator'
  | 'auditor'
  | 'risk'
  | 'install'
  | 'clear';

interface SideDrawerProps {
  isOpen: boolean;
  initialSection?: DrawerSection;
  onClose: () => void;
  user: User | null;
  authLoading: boolean;
  authError?: string | null;
  onClearAuthError?: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  accountMode: AccountType;
  onChangeAccountMode: (mode: AccountType) => void;
  riskSettings: RiskSettings;
  onSaveRiskSettings: (next: RiskSettings) => Promise<void> | void;
  trades: TradeEntry[];
  todayTrades: TradeEntry[];
  playbooks: PlaybookModel[];
  onSavePlaybook: (
    draft: Omit<PlaybookModel, 'id' | 'userId' | 'createdAtMs'>
  ) => Promise<void> | void;
  onDeletePlaybook: (playbookId: string) => Promise<void> | void;
  onSeedStarterPlaybooks: () => Promise<void> | void;
  onUsePlaybookModel: (model: PlaybookModel) => void;
  onExportCsv: () => void;
  onClearTrades: () => Promise<void> | void;
}

const PLAYBOOK_SESSION_OPTIONS: Array<KillzoneSession | 'London & NY Killzones'> = [
  'London Killzone',
  'New York Killzone',
  'London & NY Killzones',
  'Asian',
];

export const SideDrawer: React.FC<SideDrawerProps> = ({
  isOpen,
  initialSection = 'menu',
  onClose,
  user,
  authLoading,
  authError,
  onClearAuthError,
  onSignIn,
  onSignOut,
  accountMode,
  onChangeAccountMode,
  riskSettings,
  onSaveRiskSettings,
  trades,
  todayTrades,
  playbooks,
  onSavePlaybook,
  onDeletePlaybook,
  onSeedStarterPlaybooks,
  onUsePlaybookModel,
  onExportCsv,
  onClearTrades,
}) => {
  const [section, setSection] = useState<DrawerSection>(initialSection);

  // Risk form state
  const [balance, setBalance] = useState(String(riskSettings.accountBalance));
  const [riskPct, setRiskPct] = useState(String(riskSettings.defaultRiskPercent));
  const [maxLoss, setMaxLoss] = useState(String(riskSettings.maxDailyLossUsd));
  const [maxTrades, setMaxTrades] = useState(String(riskSettings.maxTradesPerDay));
  const [savingRisk, setSavingRisk] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  // Calculator state
  const [calcPair, setCalcPair] = useState<Pair>('XAUUSD');
  const [calcBalance, setCalcBalance] = useState(String(riskSettings.accountBalance));
  const [calcRisk, setCalcRisk] = useState(String(riskSettings.defaultRiskPercent));
  const [calcEntry, setCalcEntry] = useState('2650.00');
  const [calcSl, setCalcSl] = useState('2644.00');

  // Playbook creation state
  const [addingPlaybook, setAddingPlaybook] = useState(false);
  const [pbName, setPbName] = useState('');
  const [pbTag, setPbTag] = useState<string>(SETUP_TAGS[0]);
  const [pbSession, setPbSession] = useState<string>('London Killzone');
  const [pbMinRR, setPbMinRR] = useState('1:2.5');
  const [pbCriteria, setPbCriteria] = useState('');
  const [pbRiskRule, setPbRiskRule] = useState('');
  const [savingPlaybook, setSavingPlaybook] = useState(false);

  // Mistake & Leak Auditor state
  const [coachLoading, setCoachLoading] = useState(false);
  const [coachError, setCoachError] = useState<string | null>(null);
  const [coachReview, setCoachReview] = useState<CoachReview | null>(null);

  const [clearing, setClearing] = useState(false);
  const [exportedToast, setExportedToast] = useState(false);

  const { isInstallable, isInstalled, install } = usePWAInstall();

  useEffect(() => {
    if (isOpen) {
      setSection(initialSection);
      setBalance(String(riskSettings.accountBalance));
      setRiskPct(String(riskSettings.defaultRiskPercent));
      setMaxLoss(String(riskSettings.maxDailyLossUsd));
      setMaxTrades(String(riskSettings.maxTradesPerDay));
      setCalcBalance(String(riskSettings.accountBalance));
      setCalcRisk(String(riskSettings.defaultRiskPercent));
      setAddingPlaybook(false);
    }
  }, [isOpen, initialSection, riskSettings]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const drawdownMeter = useMemo(() => {
    const todayPnl = todayTrades.reduce((sum, t) => sum + t.pnlUsd, 0);
    const startBal = Math.max(1, riskSettings.accountBalance);
    const maxDailyLoss = Math.max(0, riskSettings.maxDailyLossUsd);
    const dailyLossUsed = todayPnl < 0 ? Math.abs(todayPnl) : 0;
    const usedRatio =
      maxDailyLoss > 0 ? Math.min(100, (dailyLossUsed / maxDailyLoss) * 100) : 0;
    const remainingBuffer =
      maxDailyLoss > 0 ? Math.max(0, maxDailyLoss - dailyLossUsed) : 0;
    const pnlPctOfBalance = (todayPnl / startBal) * 100;
    const isDanger = maxDailyLoss > 0 && dailyLossUsed >= maxDailyLoss * 0.7;
    const isBreached = maxDailyLoss > 0 && dailyLossUsed >= maxDailyLoss;

    return {
      todayPnl,
      dailyLossUsed,
      maxDailyLoss,
      usedRatio,
      remainingBuffer,
      pnlPctOfBalance,
      isDanger,
      isBreached,
      todayCount: todayTrades.length,
    };
  }, [todayTrades, riskSettings.accountBalance, riskSettings.maxDailyLossUsd]);

  const mistakeSummary = useMemo(
    () => computeMistakeBreakdown(trades),
    [trades]
  );

  if (!isOpen) return null;

  const activeAccountLabel =
    ACCOUNT_TYPES.find((a) => a.id === accountMode)?.label ?? 'Live';

  const lotResult = calculateLotSize({
    pair: calcPair,
    balance: Number(calcBalance),
    riskPercent: Number(calcRisk),
    entry: Number(calcEntry),
    stopLoss: Number(calcSl),
  });

  const handleSaveRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRisk(true);
    try {
      await onSaveRiskSettings({
        accountBalance: Math.max(10, Number(balance) || 10000),
        defaultRiskPercent: Math.min(100, Math.max(0.1, Number(riskPct) || 1)),
        maxDailyLossUsd: Math.max(0, Number(maxLoss) || 300),
        maxTradesPerDay: Math.max(1, Math.round(Number(maxTrades) || 3)),
        activeAccountType: accountMode,
      });
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } finally {
      setSavingRisk(false);
    }
  };

  const handleCreatePlaybook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pbName.trim() || !pbCriteria.trim()) return;
    setSavingPlaybook(true);
    try {
      await onSavePlaybook({
        name: pbName.trim().slice(0, 80),
        setupTag: pbTag.trim().slice(0, 60) || 'OB + FVG',
        sessionRule: pbSession.trim().slice(0, 80) || 'London Killzone',
        minRR: pbMinRR.trim().slice(0, 20) || '1:2',
        entryCriteria: pbCriteria.trim().slice(0, 600),
        riskRule: pbRiskRule.trim().slice(0, 200) || undefined,
      });
      setPbName('');
      setPbCriteria('');
      setPbRiskRule('');
      setAddingPlaybook(false);
    } finally {
      setSavingPlaybook(false);
    }
  };

  const handleRunCoach = async () => {
    setCoachLoading(true);
    setCoachError(null);
    try {
      const res = await fetch('/api/coach/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trades, riskSettings }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate AI Habit Coach review.');
      }
      setCoachReview(data.review);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      const upper = msg.toUpperCase();
      setCoachError(
        upper.includes('LOAD FAILED') || upper.includes('FAILED TO FETCH')
          ? 'Connection interrupted while running the AI Habit Coach. Please try again.'
          : msg || 'Unable to reach AI Habit Coach.'
      );
    } finally {
      setCoachLoading(false);
    }
  };

  const handlePairPreset = (pair: Pair) => {
    setCalcPair(pair);
    if (pair === 'XAUUSD') {
      setCalcEntry('2650.00');
      setCalcSl('2644.00');
    } else if (pair === 'BTC') {
      setCalcEntry('95200.0');
      setCalcSl('94500.0');
    } else if (pair === 'EURUSD') {
      setCalcEntry('1.05500');
      setCalcSl('1.05350');
    } else {
      setCalcEntry('1.26800');
      setCalcSl('1.26600');
    }
  };

  const handleExportClick = () => {
    if (trades.length === 0) return;
    onExportCsv();
    setExportedToast(true);
    window.setTimeout(() => setExportedToast(false), 1800);
  };

  const initials = user?.displayName
    ? user.displayName
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : user?.email
      ? user.email.slice(0, 2).toUpperCase()
      : 'JF';

  const sectionTitle =
    section === 'playbook'
      ? 'SMC Playbook'
      : section === 'calculator'
      ? 'Position Size Calculator'
      : section === 'auditor'
      ? 'Mistake & Leak Auditor'
      : section === 'risk'
      ? 'Risk & Balance Rules'
      : section === 'install'
      ? 'Install on iPhone'
      : section === 'clear'
      ? 'Clear Account Data'
      : 'Terminal Menu';

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Terminal Menu"
    >
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <aside className="relative z-10 w-[88vw] max-w-[372px] h-full bg-[#090D16] border-r border-[#1E293B] flex flex-col shadow-2xl">
        {/* Top Drawer Bar */}
        <div className="flex items-center justify-between px-4 h-14 border-b border-[#1E293B] shrink-0">
          {section === 'menu' ? (
            <span className="font-display font-bold text-sm tracking-tight text-slate-100">
              {sectionTitle}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setSection('menu')}
              className="min-h-[44px] -ml-2 px-2 flex items-center gap-1.5 text-sm font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>{sectionTitle}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-slate-800/70 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {section === 'menu' && (
            <>
              {/* 1. Top Card: Profile + Account Switcher + Live Drawdown Meter */}
              <section className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5 space-y-3.5">
                {/* Compact Profile Row */}
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {user?.photoURL ? (
                      <img
                        src={user.photoURL}
                        alt={user.displayName || 'Trader'}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-emerald-500/40 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-display font-bold text-xs flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100 truncate">
                        {user ? user.displayName || 'Trader Desk' : 'Guest Desk'}
                      </p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {user ? user.email : 'Local mode · Sign in to sync'}
                      </p>
                    </div>
                  </div>

                  {user ? (
                    <button
                      type="button"
                      onClick={onSignOut}
                      disabled={authLoading}
                      aria-label="Sign out"
                      className="min-h-[36px] px-2.5 rounded-lg bg-[#090D16] hover:bg-slate-800 border border-[#1E293B] text-slate-300 text-xs font-medium flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onSignIn}
                      disabled={authLoading}
                      className="min-h-[36px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>{authLoading ? '...' : 'Sign In'}</span>
                    </button>
                  )}
                </div>

                {authError && (
                  <div className="rounded-xl bg-rose-500/12 border border-rose-500/30 px-3 py-2 flex items-start justify-between gap-2 text-[11px] text-rose-200">
                    <span className="leading-relaxed">{authError}</span>
                    {onClearAuthError && (
                      <button
                        type="button"
                        onClick={onClearAuthError}
                        aria-label="Dismiss sign-in notice"
                        className="text-rose-300 hover:text-white shrink-0 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {/* Compact Account Mode Selector (Live | Prop Firm | Backtest) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400 font-medium">Account Mode</span>
                    <span className="font-mono-num text-slate-300">
                      {trades.length} {trades.length === 1 ? 'trade' : 'trades'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#090D16] border border-[#1E293B]">
                    {ACCOUNT_TYPES.map((acc) => {
                      const active = accountMode === acc.id;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => onChangeAccountMode(acc.id)}
                          className={`min-h-[34px] px-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                            active
                              ? 'bg-emerald-500 text-slate-950'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {acc.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Visual Daily Loss & Drawdown Progress Bar */}
                <div className="pt-2.5 border-t border-[#1E293B] space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-400">
                      Daily Drawdown Meter
                    </span>
                    <span
                      className={`font-mono-num text-xs font-bold ${
                        drawdownMeter.todayPnl > 0
                          ? 'text-emerald-400'
                          : drawdownMeter.isBreached
                          ? 'text-rose-400'
                          : drawdownMeter.todayPnl < 0
                          ? 'text-amber-300'
                          : 'text-slate-200'
                      }`}
                    >
                      {formatCurrency(drawdownMeter.todayPnl, true)} (
                      {drawdownMeter.pnlPctOfBalance >= 0 ? '+' : ''}
                      {drawdownMeter.pnlPctOfBalance.toFixed(2)}%)
                    </span>
                  </div>

                  <div className="h-2 w-full rounded-full bg-[#090D16] border border-[#1E293B] overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        drawdownMeter.isBreached || drawdownMeter.isDanger
                          ? 'bg-rose-500'
                          : drawdownMeter.dailyLossUsed > 0
                          ? 'bg-amber-400'
                          : 'bg-emerald-500'
                      }`}
                      style={{
                        width:
                          drawdownMeter.dailyLossUsed > 0
                            ? `${Math.max(4, drawdownMeter.usedRatio)}%`
                            : '0%',
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num">
                    <span
                      className={
                        drawdownMeter.isBreached
                          ? 'text-rose-400 font-semibold'
                          : 'text-slate-400'
                      }
                    >
                      {drawdownMeter.maxDailyLoss > 0
                        ? drawdownMeter.isBreached
                          ? 'Limit reached · Cooldown'
                          : `${formatCurrency(drawdownMeter.remainingBuffer, false)} buffer left`
                        : 'No daily limit set'}
                    </span>
                    <span className="text-slate-400">
                      {drawdownMeter.todayCount}/{riskSettings.maxTradesPerDay} trades
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                    <span className="font-mono-num">
                      Start {formatCurrency(riskSettings.accountBalance, false)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      Max Loss -{formatCurrency(riskSettings.maxDailyLossUsd, false)}
                    </span>
                  </div>
                </div>
              </section>

              {/* 2. Streamlined 3-Item Core Menu */}
              <section className="space-y-2">
                <p className="px-1 text-xs font-medium text-slate-500">
                  Trading Desk
                </p>

                <button
                  type="button"
                  onClick={() => setSection('playbook')}
                  className="w-full min-h-[60px] px-3.5 py-3 rounded-xl bg-[#111827] hover:bg-[#162033] border border-[#1E293B] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-emerald-500/12 text-emerald-400 flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100 truncate">
                        SMC Playbook
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {playbooks.length > 0
                          ? `${playbooks.length} A+ setup ${
                              playbooks.length === 1 ? 'model' : 'models'
                            } · Rules & min R:R`
                          : 'Save & review A+ setup models'}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => setSection('calculator')}
                  className="w-full min-h-[60px] px-3.5 py-3 rounded-xl bg-[#111827] hover:bg-[#162033] border border-[#1E293B] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-sky-500/12 text-sky-400 flex items-center justify-center shrink-0">
                      <Calculator className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100 truncate">
                        Position Size Calculator
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        Instant MT5 lots · XAUUSD, BTC, EUR, GBP
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => setSection('auditor')}
                  className="w-full min-h-[60px] px-3.5 py-3 rounded-xl bg-[#111827] hover:bg-[#162033] border border-[#1E293B] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-rose-500/12 text-rose-400 flex items-center justify-center shrink-0">
                      <BrainCircuit className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-100 truncate">
                        Mistake &amp; Leak Auditor
                      </p>
                      <p className="text-xs font-mono-num text-slate-400 truncate">
                        {mistakeSummary.totalMistakeCostUsd > 0
                          ? `Cost of mistakes: -${formatCurrency(
                              mistakeSummary.totalMistakeCostUsd,
                              false
                            )}`
                          : 'AI Habit Coach & mistake cost'}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                </button>
              </section>
            </>
          )}

          {/* SUB-VIEW: SMC PLAYBOOK */}
          {section === 'playbook' && (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Review your A+ execution rules before taking a setup.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddingPlaybook((v) => !v)}
                  className="min-h-[36px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  {addingPlaybook ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  <span>{addingPlaybook ? 'Cancel' : 'Add Model'}</span>
                </button>
              </div>

              {addingPlaybook && (
                <form
                  onSubmit={handleCreatePlaybook}
                  className="rounded-2xl bg-[#111827] border border-emerald-500/35 p-3.5 space-y-3"
                >
                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-300">Model Name</span>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={pbName}
                      onChange={(e) => setPbName(e.target.value)}
                      placeholder="e.g. London Sweep + CHoCH + FVG"
                      className="w-full h-10 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-300">Setup Tag</span>
                      <select
                        value={pbTag}
                        onChange={(e) => setPbTag(e.target.value)}
                        className="w-full h-10 px-2.5 rounded-xl bg-[#090D16] border border-[#1E293B] text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                      >
                        {SETUP_TAGS.map((tag) => (
                          <option key={tag} value={tag}>
                            {tag}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-medium text-slate-300">Min R:R</span>
                      <input
                        type="text"
                        required
                        maxLength={20}
                        value={pbMinRR}
                        onChange={(e) => setPbMinRR(e.target.value)}
                        placeholder="1:2.5"
                        className="w-full h-10 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] font-mono-num text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-300">Session Rule</span>
                    <select
                      value={pbSession}
                      onChange={(e) => setPbSession(e.target.value)}
                      className="w-full h-10 px-2.5 rounded-xl bg-[#090D16] border border-[#1E293B] text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    >
                      {PLAYBOOK_SESSION_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-300">
                      Entry Checklist &amp; Confirmation
                    </span>
                    <textarea
                      rows={3}
                      required
                      maxLength={600}
                      value={pbCriteria}
                      onChange={(e) => setPbCriteria(e.target.value)}
                      placeholder="1. HTF bias aligned&#10;2. Liquidity swept at Asian/Prev High or Low&#10;3. LTF CHoCH + unmitigated OB/FVG entry"
                      className="w-full px-3 py-2 rounded-xl bg-[#090D16] border border-[#1E293B] text-xs text-slate-100 focus:outline-none focus:border-emerald-500 resize-none"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-medium text-slate-300">
                      Management Rule (Optional)
                    </span>
                    <input
                      type="text"
                      maxLength={200}
                      value={pbRiskRule}
                      onChange={(e) => setPbRiskRule(e.target.value)}
                      placeholder="1% max risk · 50% partial at 1.5R + SL to BE"
                      className="w-full h-10 px-3 rounded-xl bg-[#090D16] border border-[#1E293B] text-xs text-slate-100 focus:outline-none focus:border-emerald-500"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={savingPlaybook}
                    className="w-full min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
                  >
                    {savingPlaybook ? 'Saving...' : 'Save Setup Model'}
                  </button>
                </form>
              )}

              {playbooks.length === 0 ? (
                <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-5 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-200">
                    No SMC Playbook models saved
                  </p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Load 3 institutional A+ templates or add your own custom setup criteria.
                  </p>
                  <button
                    type="button"
                    onClick={() => onSeedStarterPlaybooks()}
                    className="min-h-[40px] px-4 rounded-xl bg-[#090D16] hover:bg-slate-800 border border-[#1E293B] text-emerald-400 font-semibold text-xs cursor-pointer"
                  >
                    Load 3 Starter A+ Models
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {playbooks.map((pb) => (
                    <article
                      key={pb.id}
                      className="rounded-2xl bg-[#111827] border border-[#1E293B] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h4 className="font-display font-bold text-sm text-slate-100">
                            {pb.name}
                          </h4>
                          <p className="text-[11px] text-slate-400 mt-0.5 font-mono-num">
                            {pb.setupTag} · {pb.sessionRule} · Min {pb.minRR}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onDeletePlaybook(pb.id)}
                          aria-label={`Delete ${pb.name}`}
                          className="min-w-[34px] min-h-[34px] rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                        {pb.entryCriteria}
                      </p>

                      {pb.riskRule && (
                        <p className="text-[11px] font-mono-num text-emerald-300/90 pt-1 border-t border-[#1E293B]">
                          {pb.riskRule}
                        </p>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          onUsePlaybookModel(pb);
                          onClose();
                        }}
                        className="w-full min-h-[38px] rounded-xl bg-[#090D16] hover:bg-emerald-500/15 border border-[#1E293B] hover:border-emerald-500/40 text-emerald-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <ArrowRightCircle className="w-3.5 h-3.5" />
                        <span>Pre-Fill in Log Trade</span>
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SUB-VIEW: POSITION SIZE CALCULATOR */}
          {section === 'calculator' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-400">
                Exact MT5 lot sizing for XAUUSD, BTC, EURUSD, and GBPUSD.
              </p>

              <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#111827] border border-[#1E293B]">
                {PAIRS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => handlePairPreset(p)}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      calcPair === p
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-xs text-slate-400">Balance ($)</span>
                  <input
                    type="number"
                    step="any"
                    value={calcBalance}
                    onChange={(e) => setCalcBalance(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-[#1E293B] text-sm font-mono-num text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-slate-400">Risk (%)</span>
                  <input
                    type="number"
                    step="0.1"
                    value={calcRisk}
                    onChange={(e) => setCalcRisk(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-[#1E293B] text-sm font-mono-num text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-slate-400">Entry Price</span>
                  <input
                    type="number"
                    step="any"
                    value={calcEntry}
                    onChange={(e) => setCalcEntry(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-[#1E293B] text-sm font-mono-num text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-slate-400">Stop Loss</span>
                  <input
                    type="number"
                    step="any"
                    value={calcSl}
                    onChange={(e) => setCalcSl(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-[#1E293B] text-sm font-mono-num text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </label>
              </div>

              {lotResult ? (
                <div className="rounded-2xl bg-[#111827] border border-emerald-500/30 p-4 space-y-3">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-slate-400">Recommended MT5 Lot</span>
                    <span className="text-2xl font-bold font-mono-num text-emerald-400">
                      {lotResult.lotSize.toFixed(2)} lots
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1E293B] text-xs">
                    <div>
                      <p className="text-slate-400">Cash Risk</p>
                      <p className="font-mono-num font-semibold text-rose-400 mt-0.5">
                        -${lotResult.riskUsd.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">Stop Distance</p>
                      <p className="font-mono-num font-semibold text-slate-200 mt-0.5">
                        {lotResult.stopLabel}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">1:2 Target</p>
                      <p className="font-mono-num font-semibold text-emerald-400 mt-0.5">
                        +${lotResult.potential2R.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-400">1:3 Target</p>
                      <p className="font-mono-num font-semibold text-emerald-400 mt-0.5">
                        +${lotResult.potential3R.toFixed(2)}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl bg-[#111827] border border-[#1E293B] p-3 text-xs text-slate-400">
                  Enter valid Entry and Stop Loss prices to calculate lot size.
                </div>
              )}
            </div>
          )}

          {/* SUB-VIEW: MISTAKE & LEAK AUDITOR (Cost of Mistakes + AI Habit Coach) */}
          {section === 'auditor' && (
            <div className="space-y-4">
              {/* Cost of Mistakes Breakdown */}
              <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display font-bold text-sm text-slate-100">
                      Cost of Mistakes ({activeAccountLabel})
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      PnL leaked on mistake-tagged trades
                    </p>
                  </div>
                  <span className="font-mono-num text-base font-bold text-rose-400">
                    {mistakeSummary.totalMistakeCostUsd > 0
                      ? `-${formatCurrency(mistakeSummary.totalMistakeCostUsd, false)}`
                      : '$0.00'}
                  </span>
                </div>

                {trades.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1E293B] text-xs">
                    <div>
                      <p className="text-[11px] text-slate-400">Clean Execution WR</p>
                      <p className="font-mono-num font-bold text-emerald-400 mt-0.5">
                        {mistakeSummary.cleanWinRate.toFixed(1)}% ({mistakeSummary.cleanTrades}T)
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-400">Mistake Trades WR</p>
                      <p className="font-mono-num font-bold text-rose-400 mt-0.5">
                        {mistakeSummary.mistakeWinRate.toFixed(1)}% (
                        {mistakeSummary.totalMistakeTrades}T)
                      </p>
                    </div>
                  </div>
                )}

                {mistakeSummary.byTag.length === 0 ? (
                  <p className="text-xs text-slate-400 leading-relaxed pt-1">
                    No execution mistakes tagged in {activeAccountLabel} yet. Tag mistakes like FOMO or Early Entry in Log Trade to quantify their dollar cost.
                  </p>
                ) : (
                  <div className="space-y-2 pt-2 border-t border-[#1E293B]">
                    {mistakeSummary.byTag.map((item) => (
                      <div
                        key={item.tag}
                        className="flex items-center justify-between gap-2 text-xs py-1"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-200 truncate">{item.tag}</p>
                          <p className="text-[11px] font-mono-num text-slate-400">
                            {item.trades} {item.trades === 1 ? 'trade' : 'trades'} · {item.losses}L
                          </p>
                        </div>
                        <span
                          className={`font-mono-num font-bold shrink-0 ${
                            item.netPnl < 0 ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {formatCurrency(item.netPnl, true)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* AI Habit Coach */}
              <div className="space-y-3">
                <div>
                  <h3 className="font-display font-bold text-sm text-slate-100">
                    AI Habit Coach
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Audits your {activeAccountLabel} grades, killzone timing, and tagged mistakes.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRunCoach}
                  disabled={coachLoading || trades.length === 0}
                  className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {coachLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Auditing {trades.length} Trades...
                    </>
                  ) : (
                    <>
                      <BrainCircuit className="w-4 h-4" />
                      Run Habit Audit ({trades.length} trades)
                    </>
                  )}
                </button>

                {coachError && (
                  <div className="rounded-xl bg-rose-500/12 border border-rose-500/30 p-3 text-xs text-rose-300">
                    {coachError}
                  </div>
                )}

                {coachReview && (
                  <div className="space-y-3 rounded-2xl bg-[#111827] border border-[#1E293B] p-4">
                    <div className="space-y-1">
                      <span className="text-xs font-semibold text-emerald-400">
                        {coachReview.disciplineLabel}
                      </span>
                      <p className="text-sm font-medium text-slate-100 leading-relaxed">
                        {coachReview.headline}
                      </p>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[#1E293B]">
                      <p className="text-xs font-semibold text-emerald-400">Strengths</p>
                      <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                        {coachReview.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[#1E293B]">
                      <p className="text-xs font-semibold text-rose-400">Behavioral Leaks</p>
                      <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                        {coachReview.leaks.map((l, i) => (
                          <li key={i}>{l}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-[#1E293B]">
                      <p className="text-xs font-semibold text-sky-400">Next Session Rules</p>
                      <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
                        {coachReview.actionPlan.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUB-VIEW: RISK & BALANCE SETTINGS */}
          {section === 'risk' && (
            <form onSubmit={handleSaveRisk} className="space-y-4">
              <p className="text-xs text-slate-400">
                Powers the Live Drawdown Meter, Position Size Calculator, and daily cooldown guard.
              </p>

              <div className="space-y-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">
                    Starting Balance ($)
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="10"
                    value={balance}
                    onChange={(e) => setBalance(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-[#1E293B] text-sm font-mono-num text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">
                    Default Risk per Trade (%)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    max="100"
                    value={riskPct}
                    onChange={(e) => setRiskPct(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-[#1E293B] text-sm font-mono-num text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">
                    Max Daily Loss ($)
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={maxLoss}
                    onChange={(e) => setMaxLoss(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-[#1E293B] text-sm font-mono-num text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">
                    Max Losses / Trades per Day
                  </span>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    max="50"
                    value={maxTrades}
                    onChange={(e) => setMaxTrades(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#111827] border border-[#1E293B] text-sm font-mono-num text-slate-100 focus:outline-none focus:border-emerald-500"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={savingRisk}
                className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {savedToast ? (
                  <>
                    <Check className="w-4 h-4" />
                    Rules Saved
                  </>
                ) : savingRisk ? (
                  'Saving...'
                ) : (
                  'Save Risk Rules'
                )}
              </button>
            </form>
          )}

          {/* SUB-VIEW: INSTALL ON IPHONE GUIDE */}
          {section === 'install' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-400">
                Run Josh FX Book full-screen from your Home Screen like a native terminal.
              </p>

              {isInstalled ? (
                <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/30 p-3 text-xs text-emerald-300">
                  Josh FX Book is already running in standalone app mode.
                </div>
              ) : isInstallable ? (
                <button
                  type="button"
                  onClick={install}
                  className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" />
                  Install App Now
                </button>
              ) : null}

              <div className="rounded-2xl bg-[#111827] border border-[#1E293B] p-4 space-y-3">
                <p className="text-xs font-semibold text-slate-200">
                  iPhone / iPad (Safari) Instructions
                </p>
                <ol className="space-y-3 text-xs text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-400 font-mono-num font-bold flex items-center justify-center shrink-0">
                      1
                    </span>
                    <span className="leading-relaxed">
                      Open this link in <strong>Safari</strong> and tap the{' '}
                      <span className="inline-flex items-center gap-1 text-slate-100 font-medium">
                        <Share className="w-3.5 h-3.5 text-sky-400" /> Share
                      </span>{' '}
                      button at the bottom toolbar.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-400 font-mono-num font-bold flex items-center justify-center shrink-0">
                      2
                    </span>
                    <span className="leading-relaxed">
                      Scroll down the share sheet and tap{' '}
                      <span className="inline-flex items-center gap-1 text-slate-100 font-medium">
                        <PlusSquare className="w-3.5 h-3.5 text-emerald-400" /> Add to Home Screen
                      </span>
                      .
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-400 font-mono-num font-bold flex items-center justify-center shrink-0">
                      3
                    </span>
                    <span className="leading-relaxed">
                      Tap <strong>Add</strong> in the top-right corner to save the emerald Josh FX icon to your iPhone.
                    </span>
                  </li>
                </ol>
              </div>
            </div>
          )}

          {/* SUB-VIEW: CLEAR ACCOUNT DATA CONFIRMATION */}
          {section === 'clear' && (
            <div className="space-y-4">
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h3 className="font-display font-bold text-sm text-rose-200">
                      Clear {activeAccountLabel} Trades?
                    </h3>
                    <p className="text-xs text-rose-200/80 leading-relaxed">
                      This will permanently delete all {trades.length} logged{' '}
                      {trades.length === 1 ? 'trade' : 'trades'} in your{' '}
                      <strong>{activeAccountLabel}</strong> account. Other account modes will not be affected.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSection('menu')}
                    className="min-h-[42px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={clearing || trades.length === 0}
                    onClick={async () => {
                      setClearing(true);
                      try {
                        await onClearTrades();
                        setSection('menu');
                      } finally {
                        setClearing(false);
                      }
                    }}
                    className="min-h-[42px] rounded-xl bg-rose-500 hover:bg-rose-400 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                  >
                    {clearing ? 'Clearing...' : `Clear ${trades.length} Trades`}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3. Compact 4-Button Bottom Utility Footer */}
        <div className="shrink-0 border-t border-[#1E293B] bg-[#0B1120] px-2.5 py-2 pb-safe">
          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              onClick={() => setSection('risk')}
              className={`min-h-[48px] px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                section === 'risk'
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="text-[10px] font-medium whitespace-nowrap">Risk Rules</span>
            </button>

            <button
              type="button"
              onClick={handleExportClick}
              disabled={trades.length === 0}
              className="min-h-[48px] px-1 rounded-xl flex flex-col items-center justify-center gap-1 text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 disabled:opacity-35 transition-colors cursor-pointer"
            >
              {exportedToast ? (
                <Check className="w-4 h-4 text-emerald-400" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span className="text-[10px] font-medium whitespace-nowrap">
                {exportedToast ? 'Exported' : 'Export CSV'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSection('install')}
              className={`min-h-[48px] px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                section === 'install'
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              <span className="text-[10px] font-medium whitespace-nowrap">iPhone App</span>
            </button>

            <button
              type="button"
              onClick={() => setSection('clear')}
              disabled={trades.length === 0}
              className={`min-h-[48px] px-1 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-35 ${
                section === 'clear'
                  ? 'bg-rose-500/15 text-rose-400'
                  : 'text-rose-400/80 hover:text-rose-300 hover:bg-rose-500/10'
              }`}
            >
              <Trash2 className="w-4 h-4" />
              <span className="text-[10px] font-medium whitespace-nowrap">Clear Data</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
