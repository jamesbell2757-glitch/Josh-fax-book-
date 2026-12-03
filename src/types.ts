export type Pair = string;
export type Direction = 'BUY' | 'SELL';
export type KillzoneSession = 'Asian' | 'London Killzone' | 'New York Killzone' | 'Off-Session';
export type Outcome = 'WIN' | 'PARTIAL_WIN' | 'LOSS' | 'BE';
export type RunnerStatus = 'BE' | 'TP2' | 'STOPPED' | 'OPEN';
export type SetupGrade = 'A+' | 'A' | 'B' | 'C';
export type BiasDirection = 'BULLISH' | 'BEARISH' | 'NEUTRAL';
export type AccountType = 'LIVE' | 'PROP_FIRM' | 'BACKTEST';
export type TradeMood = 'Calm' | 'Rushed' | 'Angry';

export const TRADE_MOODS: TradeMood[] = ['Calm', 'Rushed', 'Angry'];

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
  | 'HTF Bias'
  | 'Liquidity Sweep'
  | 'BOS/CHoCH'
  | 'Order Block / FVG'
  | 'Killzone';

export const ALL_CONFLUENCES: ConfluenceKey[] = [
  'HTF Bias',
  'Liquidity Sweep',
  'BOS/CHoCH',
  'Order Block / FVG',
  'Killzone',
];

export const SETUP_TAGS = [
  'Liquidity Sweep',
  'Fair Value Gap',
  'Order Block',
  'BOS',
  'OB + FVG',
  'Breaker Block',
  'Asian Range Sweep',
  'MT5 Import',
] as const;

export const PAIRS: string[] = ['XAUUSD', 'BTC', 'EURUSD', 'GBPUSD', 'USDJPY'];

export interface RiskSettings {
  accountBalance: number;
  defaultRiskPercent: number;
  maxDailyLossUsd: number;
  maxTradesPerDay: number;
  activeAccountType?: AccountType;
  weeklyFocus?: string;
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
  confluences: string[];
  mistakes?: string[];
  grade: SetupGrade;
  mood?: TradeMood;
  followedPlan?: boolean;
  notes?: string;
  mt5Screenshot?: string; // Before-entry marked-up chart
  tvScreenshot?: string;  // After-close chart
  externalTicketId?: string;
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

export type AppTab = 'journal' | 'log' | 'calendar';
