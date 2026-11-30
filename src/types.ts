export type Pair = 'XAUUSD' | 'BTC' | 'EURUSD' | 'GBPUSD';
export type Direction = 'BUY' | 'SELL';
export type KillzoneSession = 'Asian' | 'London Killzone' | 'New York Killzone' | 'Off-Session';
export type Outcome = 'WIN' | 'PARTIAL_WIN' | 'LOSS' | 'BE';
export type RunnerStatus = 'BE' | 'TP2' | 'STOPPED' | 'OPEN';
export type SetupGrade = 'A+' | 'B' | 'C';
export type BiasDirection = 'BULLISH' | 'BEARISH' | 'NEUTRAL';
export type AccountType = 'LIVE' | 'PROP_FIRM' | 'BACKTEST';

export const ACCOUNT_TYPES: Array<{ id: AccountType; label: string }> = [
  { id: 'LIVE', label: 'Live' },
  { id: 'PROP_FIRM', label: 'Prop Firm' },
  { id: 'BACKTEST', label: 'Backtest' },
];

export const MISTAKE_TAGS = [
  'FOMO',
  'Off-Session',
  'Early Entry',
  'No CHoCH',
  'Over-Risk',
  'Moved SL',
  'Revenge Trade',
] as const;

export type MistakeTag = (typeof MISTAKE_TAGS)[number];

export type ConfluenceKey =
  | 'HTF Bias Aligned'
  | 'Liquidity Swept'
  | 'Unmitigated OB/FVG'
  | 'Killzone Timing'
  | 'R:R >= 1:2';

export const ALL_CONFLUENCES: ConfluenceKey[] = [
  'HTF Bias Aligned',
  'Liquidity Swept',
  'Unmitigated OB/FVG',
  'Killzone Timing',
  'R:R >= 1:2',
];

export const SETUP_TAGS = [
  'OB + FVG',
  'Liquidity Sweep',
  'BOS Retest',
  'Breaker Block',
  'Asian Range Sweep',
] as const;

export const PAIRS: Pair[] = ['XAUUSD', 'BTC', 'EURUSD', 'GBPUSD'];

export interface RiskSettings {
  accountBalance: number;
  defaultRiskPercent: number;
  maxDailyLossUsd: number;
  maxTradesPerDay: number;
  activeAccountType?: AccountType;
}

export interface TradeEntry {
  id: string;
  userId: string;
  accountType?: AccountType;
  pair: Pair;
  direction: Direction;
  session: KillzoneSession;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  lotSize: number;
  riskPercent: number;
  pnlUsd: number;
  rMultiple: number;
  outcome: Outcome;
  partialCloseEnabled: boolean;
  partialTp1Percent?: number;
  partialTp1R?: number;
  runnerStatus?: RunnerStatus;
  setupTag: string;
  confluences: ConfluenceKey[];
  mistakes?: string[];
  grade: SetupGrade;
  notes?: string;
  mt5Screenshot?: string;
  tradeDate: string; // YYYY-MM-DD (EAT)
  createdAtMs: number;
}

export interface PlaybookModel {
  id: string;
  userId: string;
  name: string;
  setupTag: string;
  sessionRule: string;
  minRR: string;
  entryCriteria: string;
  riskRule?: string;
  createdAtMs: number;
}

export interface DailyBiasNote {
  dateKey: string;
  bias: BiasDirection;
  htfNotes: string;
  newsEvents: string;
}

export interface JKTradePlan {
  hasSetup: boolean;
  summary: string;
  entry: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  riskReward: string;
  setupTag: string;
}

export interface JKAnalysis {
  pair: Pair | 'GENERAL';
  direction: Direction | 'NEUTRAL';
  bias: string;
  marketStructure: string;
  orderBlocksAndFvgs: string;
  liquidity: string;
  tradePlan: JKTradePlan;
  replyText: string;
}

export interface JKMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  imageDataUrl?: string;
  analysis?: JKAnalysis;
  isError?: boolean;
  createdAt: number;
}

export interface CoachReview {
  disciplineLabel: string;
  headline: string;
  strengths: string[];
  leaks: string[];
  actionPlan: string[];
}

export interface PrefillTradeSetup {
  pair?: Pair;
  direction?: Direction;
  session?: KillzoneSession;
  entryPrice?: string;
  stopLoss?: string;
  takeProfit?: string;
  setupTag?: string;
  notes?: string;
}

export interface MT5ScanResult {
  pair: Pair;
  direction: Direction;
  entryPrice: number | null;
  stopLoss: number | null;
  takeProfit: number | null;
  lotSize: number | null;
  pnlUsd: number | null;
  tradeDate: string | null;
  tradeTime: string | null;
  summary: string;
}

export type AppTab = 'journal' | 'log' | 'jk' | 'calendar';
