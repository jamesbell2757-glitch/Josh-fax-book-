import type {
  Direction,
  KillzoneSession,
  Pair,
  RunnerStatus,
  SetupGrade,
  TradeEntry,
  TradeMood,
} from '../types';

export interface EatTimeStatus {
  timeStr: string;
  shortTimeStr: string;
  timeFormatted: string;
  dateKey: string;
  session: KillzoneSession;
  isKillzone: boolean;
  countdownText: string;
  countdownLabel: string;
}

export type EatSessionStatus = EatTimeStatus;

export function inferEatSessionFromTime(hours: number, minutes: number): KillzoneSession {
  const totalMinutes = hours * 60 + minutes;
  if (totalMinutes >= 180 && totalMinutes < 540) return 'Asian';
  if (totalMinutes >= 600 && totalMinutes < 780) return 'London Killzone';
  if (totalMinutes >= 900 && totalMinutes < 1080) return 'New York Killzone';
  return 'Off-Session';
}

export function getEatTimeAndKillzone(now: Date = new Date()): EatTimeStatus {
  const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
  const eatDate = new Date(utcMs + 3 * 3600000);

  const year = eatDate.getFullYear();
  const month = String(eatDate.getMonth() + 1).padStart(2, '0');
  const day = String(eatDate.getDate()).padStart(2, '0');
  const dateKey = `${year}-${month}-${day}`;

  const hours = eatDate.getHours();
  const minutes = eatDate.getMinutes();
  const seconds = eatDate.getSeconds();
  const totalMinutes = hours * 60 + minutes;

  const shortTimeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  const timeStr = `${shortTimeStr}:${String(seconds).padStart(2, '0')} EAT`;

  let session: KillzoneSession = 'Off-Session';
  let isKillzone = false;
  let targetMinute = 0;
  let countdownPrefix = '';

  if (totalMinutes >= 180 && totalMinutes < 540) {
    session = 'Asian';
    targetMinute = 600;
    countdownPrefix = 'LDN in';
  } else if (totalMinutes >= 600 && totalMinutes < 780) {
    session = 'London Killzone';
    isKillzone = true;
    targetMinute = 780;
    countdownPrefix = 'Ends in';
  } else if (totalMinutes >= 900 && totalMinutes < 1080) {
    session = 'New York Killzone';
    isKillzone = true;
    targetMinute = 1080;
    countdownPrefix = 'Ends in';
  } else {
    session = 'Off-Session';
    if (totalMinutes < 180) {
      targetMinute = 180;
      countdownPrefix = 'Asia in';
    } else if (totalMinutes >= 540 && totalMinutes < 600) {
      targetMinute = 600;
      countdownPrefix = 'LDN in';
    } else if (totalMinutes >= 780 && totalMinutes < 900) {
      targetMinute = 900;
      countdownPrefix = 'NY in';
    } else {
      targetMinute = 1440 + 180;
      countdownPrefix = 'Asia in';
    }
  }

  let diffMin = targetMinute - totalMinutes;
  if (seconds > 0) diffMin = Math.max(0, diffMin - 1);
  const remH = Math.floor(diffMin / 60);
  const remM = diffMin % 60;
  const countdownText =
    remH > 0 ? `${countdownPrefix} ${remH}h ${remM}m` : `${countdownPrefix} ${remM}m`;

  const timeFormatted = `${shortTimeStr} EAT`;

  return {
    timeStr,
    shortTimeStr,
    timeFormatted,
    dateKey,
    session,
    isKillzone,
    countdownText,
    countdownLabel: countdownText,
  };
}

export function calculateGrade(confluences: string[]): SetupGrade {
  if (confluences.length >= 5) return 'A+';
  if (confluences.length === 4) return 'A';
  if (confluences.length === 3) return 'B';
  return 'C';
}

export function getRiskPerStandardLot(
  pair: string,
  entry: number,
  stopLoss: number
): { riskPerStandardLot: number; stopDistance: number; stopLabel: string } | null {
  if (
    !Number.isFinite(entry) ||
    !Number.isFinite(stopLoss) ||
    entry <= 0 ||
    stopLoss <= 0 ||
    entry === stopLoss
  ) {
    return null;
  }

  const sym = pair.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const priceDiff = Math.abs(entry - stopLoss);

  if (sym.includes('XAU') || sym === 'GOLD') {
    const stopDistance = priceDiff;
    return {
      riskPerStandardLot: priceDiff * 100,
      stopDistance,
      stopLabel: `$${stopDistance.toFixed(2)} (${(stopDistance * 10).toFixed(0)} pips)`,
    };
  }

  if (sym.includes('XAG') || sym === 'SILVER') {
    return {
      riskPerStandardLot: priceDiff * 5000,
      stopDistance: priceDiff,
      stopLabel: `$${priceDiff.toFixed(3)}`,
    };
  }

  if (
    sym.includes('BTC') ||
    sym.includes('ETH') ||
    sym.includes('SOL') ||
    sym.includes('XRP')
  ) {
    return {
      riskPerStandardLot: priceDiff * 1,
      stopDistance: priceDiff,
      stopLabel: `$${priceDiff.toFixed(1)} pts`,
    };
  }

  if (
    sym.includes('US30') ||
    sym.includes('NAS100') ||
    sym.includes('US100') ||
    sym.includes('NDX') ||
    sym.includes('SPX') ||
    sym.includes('US500') ||
    sym.includes('GER40') ||
    sym.includes('DAX')
  ) {
    return {
      riskPerStandardLot: priceDiff * 1,
      stopDistance: priceDiff,
      stopLabel: `${priceDiff.toFixed(1)} pts`,
    };
  }

  if (sym.includes('JPY')) {
    const pips = priceDiff / 0.01;
    return {
      riskPerStandardLot: priceDiff * (100000 / Math.max(1, entry)),
      stopDistance: pips,
      stopLabel: `${pips.toFixed(1)} pips`,
    };
  }

  // Standard 5-digit FX pair (EURUSD, GBPUSD, etc.)
  const pips = priceDiff / 0.0001;
  return {
    riskPerStandardLot: pips * 10,
    stopDistance: pips,
    stopLabel: `${pips.toFixed(1)} pips`,
  };
}

export interface LotCalcResult {
  lotSize: number;
  riskUsd: number;
  stopDistance: number;
  stopLabel: string;
  potential2R: number;
  potential3R: number;
}

export function calculateLotSize(params: {
  pair: Pair;
  balance: number;
  riskPercent: number;
  entry: number;
  stopLoss: number;
}): LotCalcResult | null {
  const { pair, balance, riskPercent, entry, stopLoss } = params;
  if (
    !Number.isFinite(balance) ||
    !Number.isFinite(riskPercent) ||
    balance <= 0 ||
    riskPercent <= 0
  ) {
    return null;
  }

  const perLot = getRiskPerStandardLot(pair, entry, stopLoss);
  if (!perLot || perLot.riskPerStandardLot <= 0) return null;

  const riskUsd = (balance * riskPercent) / 100;
  const rawLot = riskUsd / perLot.riskPerStandardLot;
  const lotSize = Math.max(0.01, Math.round(rawLot * 100) / 100);

  return {
    lotSize,
    riskUsd: Math.round(riskUsd * 100) / 100,
    stopDistance: perLot.stopDistance,
    stopLabel: perLot.stopLabel,
    potential2R: Math.round(riskUsd * 2 * 100) / 100,
    potential3R: Math.round(riskUsd * 3 * 100) / 100,
  };
}

export function calculatePlannedRR(
  direction: Direction,
  entry: number,
  stopLoss: number,
  takeProfit: number
): number | null {
  if (!entry || !stopLoss || !takeProfit || entry === stopLoss) return null;
  const risk = Math.abs(entry - stopLoss);
  const reward = direction === 'BUY' ? takeProfit - entry : entry - takeProfit;
  if (risk <= 0) return null;
  return Math.round((reward / risk) * 100) / 100;
}

export interface AutoRiskMetrics {
  dollarRisk: number | null;
  riskPercent: number | null;
  plannedRR: number | null;
  realizedR: number | null;
  stopLabel: string | null;
}

export function computeAutoRiskMetrics(params: {
  pair: string;
  direction: Direction;
  entry: number;
  stopLoss: number;
  takeProfit: number;
  lotSize: number;
  pnlUsd?: number | null;
  accountBalance: number;
}): AutoRiskMetrics {
  const { pair, direction, entry, stopLoss, takeProfit, lotSize, pnlUsd, accountBalance } =
    params;

  const plannedRR = calculatePlannedRR(direction, entry, stopLoss, takeProfit);
  const perLot = getRiskPerStandardLot(pair, entry, stopLoss);

  let dollarRisk: number | null = null;
  let riskPercent: number | null = null;
  let realizedR: number | null = null;
  let stopLabel: string | null = null;

  if (perLot && Number.isFinite(lotSize) && lotSize > 0) {
    dollarRisk = Math.round(perLot.riskPerStandardLot * lotSize * 100) / 100;
    stopLabel = perLot.stopLabel;
    if (Number.isFinite(accountBalance) && accountBalance > 0) {
      riskPercent = Math.round((dollarRisk / accountBalance) * 10000) / 100;
    }
    if (pnlUsd !== null && pnlUsd !== undefined && Number.isFinite(pnlUsd) && dollarRisk > 0) {
      realizedR = Math.round((pnlUsd / dollarRisk) * 100) / 100;
    }
  }

  return {
    dollarRisk,
    riskPercent,
    plannedRR,
    realizedR,
    stopLabel,
  };
}

export function calculatePartialBlendedR(params: {
  tp1Percent: number;
  tp1R: number;
  runnerStatus: RunnerStatus;
  fullTpR: number;
}): number {
  const tp1Frac = Math.max(0, Math.min(100, params.tp1Percent)) / 100;
  const runnerFrac = 1 - tp1Frac;
  let runnerR = 0;
  if (params.runnerStatus === 'BE' || params.runnerStatus === 'OPEN') {
    runnerR = 0;
  } else if (params.runnerStatus === 'TP2') {
    runnerR = Math.max(params.tp1R, params.fullTpR);
  } else if (params.runnerStatus === 'STOPPED') {
    runnerR = -1;
  }
  const blended = tp1Frac * params.tp1R + runnerFrac * runnerR;
  return Math.round(blended * 100) / 100;
}

export interface JournalMetrics {
  totalTrades: number;
  wins: number;
  partialWins: number;
  losses: number;
  netPnl: number;
  winRate: number;
  profitFactor: number;
  avgRR: number;
  expectancyUsd: number;
  maxDrawdownUsd: number;
  maxDrawdownPercent: number;
  equityCurve: Array<{ label: string; equity: number; pnl: number; date: string; pair: Pair }>;
  setupBreakdown: Array<{
    tag: string;
    trades: number;
    wins: number;
    winRate: number;
    netPnl: number;
  }>;
}

export function computeJournalMetrics(
  trades: TradeEntry[],
  startingBalance: number
): JournalMetrics {
  const chronological = [...trades].sort(
    (a, b) => a.tradeDate.localeCompare(b.tradeDate) || a.createdAtMs - b.createdAtMs
  );
  const totalTrades = chronological.length;

  let netPnl = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let wins = 0;
  let partialWins = 0;
  let losses = 0;
  let rSum = 0;

  let runningEquity = startingBalance;
  let peakEquity = startingBalance;
  let maxDrawdownUsd = 0;
  let maxDrawdownPercent = 0;

  const equityCurve: JournalMetrics['equityCurve'] = [];
  const tagMap = new Map<string, { trades: number; wins: number; netPnl: number }>();

  for (let i = 0; i < chronological.length; i++) {
    const t = chronological[i];
    netPnl += t.pnlUsd;
    rSum += t.rMultiple;

    if (t.pnlUsd > 0) grossProfit += t.pnlUsd;
    else if (t.pnlUsd < 0) grossLoss += Math.abs(t.pnlUsd);

    if (t.outcome === 'WIN') wins++;
    else if (t.outcome === 'PARTIAL_WIN') partialWins++;
    else if (t.outcome === 'LOSS') losses++;

    runningEquity += t.pnlUsd;
    if (runningEquity > peakEquity) peakEquity = runningEquity;
    const ddUsd = peakEquity - runningEquity;
    if (ddUsd > maxDrawdownUsd) {
      maxDrawdownUsd = ddUsd;
      maxDrawdownPercent = peakEquity > 0 ? (ddUsd / peakEquity) * 100 : 0;
    }

    equityCurve.push({
      label: `#${i + 1}`,
      equity: Math.round(runningEquity * 100) / 100,
      pnl: Math.round(netPnl * 100) / 100,
      date: t.tradeDate,
      pair: t.pair,
    });

    const tagEntry = tagMap.get(t.setupTag) ?? { trades: 0, wins: 0, netPnl: 0 };
    tagEntry.trades += 1;
    if (t.outcome === 'WIN' || t.outcome === 'PARTIAL_WIN') tagEntry.wins += 1;
    tagEntry.netPnl += t.pnlUsd;
    tagMap.set(t.setupTag, tagEntry);
  }

  const totalWins = wins + partialWins;
  const winRate = totalTrades > 0 ? (totalWins / totalTrades) * 100 : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99.9 : 0;
  const avgRR = totalTrades > 0 ? rSum / totalTrades : 0;
  const expectancyUsd = totalTrades > 0 ? netPnl / totalTrades : 0;

  const setupBreakdown = Array.from(tagMap.entries())
    .map(([tag, stat]) => ({
      tag,
      trades: stat.trades,
      wins: stat.wins,
      winRate: stat.trades > 0 ? (stat.wins / stat.trades) * 100 : 0,
      netPnl: Math.round(stat.netPnl * 100) / 100,
    }))
    .sort((a, b) => b.netPnl - a.netPnl);

  return {
    totalTrades,
    wins,
    partialWins,
    losses,
    netPnl: Math.round(netPnl * 100) / 100,
    winRate: Math.round(winRate * 10) / 10,
    profitFactor: Math.round(profitFactor * 100) / 100,
    avgRR: Math.round(avgRR * 100) / 100,
    expectancyUsd: Math.round(expectancyUsd * 100) / 100,
    maxDrawdownUsd: Math.round(maxDrawdownUsd * 100) / 100,
    maxDrawdownPercent: Math.round(maxDrawdownPercent * 100) / 100,
    equityCurve,
    setupBreakdown,
  };
}

export interface EdgeBucket {
  key: string;
  label: string;
  trades: number;
  wins: number;
  winRate: number;
  netR: number;
  netPnl: number;
}

export interface SessionAndPairEdge {
  sessions: EdgeBucket[];
  pairs: EdgeBucket[];
}

export function computeSessionAndPairEdge(trades: TradeEntry[]): SessionAndPairEdge {
  if (trades.length === 0) {
    return { sessions: [], pairs: [] };
  }

  const coreSessions: Array<{ key: KillzoneSession; label: string }> = [
    { key: 'London Killzone', label: 'London' },
    { key: 'New York Killzone', label: 'NY' },
    { key: 'Asian', label: 'Asian' },
  ];

  const sessionMap = new Map<string, { trades: number; wins: number; netR: number; netPnl: number }>();
  const pairMap = new Map<string, { trades: number; wins: number; netR: number; netPnl: number }>();

  for (const t of trades) {
    const isWin = t.outcome === 'WIN' || t.outcome === 'PARTIAL_WIN';

    const sEntry = sessionMap.get(t.session) ?? { trades: 0, wins: 0, netR: 0, netPnl: 0 };
    sEntry.trades += 1;
    if (isWin) sEntry.wins += 1;
    sEntry.netR += t.rMultiple;
    sEntry.netPnl += t.pnlUsd;
    sessionMap.set(t.session, sEntry);

    const pEntry = pairMap.get(t.pair) ?? { trades: 0, wins: 0, netR: 0, netPnl: 0 };
    pEntry.trades += 1;
    if (isWin) pEntry.wins += 1;
    pEntry.netR += t.rMultiple;
    pEntry.netPnl += t.pnlUsd;
    pairMap.set(t.pair, pEntry);
  }

  const sessions: EdgeBucket[] = coreSessions.map(({ key, label }) => {
    const stat = sessionMap.get(key) ?? { trades: 0, wins: 0, netR: 0, netPnl: 0 };
    return {
      key,
      label,
      trades: stat.trades,
      wins: stat.wins,
      winRate: stat.trades > 0 ? Math.round((stat.wins / stat.trades) * 1000) / 10 : 0,
      netR: Math.round(stat.netR * 100) / 100,
      netPnl: Math.round(stat.netPnl * 100) / 100,
    };
  });

  const offStat = sessionMap.get('Off-Session');
  if (offStat && offStat.trades > 0) {
    sessions.push({
      key: 'Off-Session',
      label: 'Off-Session',
      trades: offStat.trades,
      wins: offStat.wins,
      winRate: Math.round((offStat.wins / offStat.trades) * 1000) / 10,
      netR: Math.round(offStat.netR * 100) / 100,
      netPnl: Math.round(offStat.netPnl * 100) / 100,
    });
  }

  const pairs: EdgeBucket[] = Array.from(pairMap.entries())
    .map(([pair, stat]) => ({
      key: pair,
      label: pair,
      trades: stat.trades,
      wins: stat.wins,
      winRate: stat.trades > 0 ? Math.round((stat.wins / stat.trades) * 1000) / 10 : 0,
      netR: Math.round(stat.netR * 100) / 100,
      netPnl: Math.round(stat.netPnl * 100) / 100,
    }))
    .sort((a, b) => b.netR - a.netR || b.trades - a.trades);

  return { sessions, pairs };
}

export async function compressImageToDataUrl(
  file: File,
  maxWidth = 1200,
  maxDataUrlLength = 275000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(img.width, img.height));
        let currentWidth = Math.max(1, Math.round(img.width * scale));
        let currentHeight = Math.max(1, Math.round(img.height * scale));
        const qualities = [0.78, 0.65, 0.52, 0.4];

        for (let attempt = 0; attempt < 2; attempt++) {
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(currentWidth));
          canvas.height = Math.max(1, Math.round(currentHeight));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas context unavailable.'));
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          for (const q of qualities) {
            const url = canvas.toDataURL('image/jpeg', q);
            if (url.length <= maxDataUrlLength) {
              resolve(url);
              return;
            }
          }
          currentWidth = Math.round(currentWidth * 0.72);
          currentHeight = Math.round(currentHeight * 0.72);
        }

        const fallbackCanvas = document.createElement('canvas');
        fallbackCanvas.width = Math.max(1, Math.round(currentWidth));
        fallbackCanvas.height = Math.max(1, Math.round(currentHeight));
        const fCtx = fallbackCanvas.getContext('2d');
        if (!fCtx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        fCtx.drawImage(img, 0, 0, fallbackCanvas.width, fallbackCanvas.height);
        resolve(fallbackCanvas.toDataURL('image/jpeg', 0.4));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function formatPrice(
  pair: Pair | 'GENERAL' | string,
  price: number | null | undefined
): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return '—';
  if (price === 0) return '0';
  const sym = pair.toUpperCase();
  if (sym === 'EURUSD' || sym === 'GBPUSD') return price.toFixed(5);
  if (sym === 'XAUUSD') return price.toFixed(2);
  if (sym === 'BTC') return price.toFixed(1);
  if (sym.includes('JPY')) return price.toFixed(3);
  return price < 10 ? price.toFixed(5) : price.toFixed(2);
}

export function formatCurrency(amount: number, showSign = false): string {
  const formatted = Math.abs(amount).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (amount < 0) return `-$${formatted}`;
  if (amount > 0 && showSign) return `+$${formatted}`;
  return `$${formatted}`;
}

export interface MistakeStat {
  tag: string;
  trades: number;
  losses: number;
  netPnl: number;
  costUsd: number;
}

export interface MistakeBreakdownSummary {
  totalMistakeTrades: number;
  totalMistakeCostUsd: number;
  netMistakePnl: number;
  cleanTrades: number;
  cleanWinRate: number;
  mistakeWinRate: number;
  byTag: MistakeStat[];
}

export function computeMistakeBreakdown(trades: TradeEntry[]): MistakeBreakdownSummary {
  const tagMap = new Map<
    string,
    { trades: number; losses: number; netPnl: number; costUsd: number }
  >();

  let totalMistakeTrades = 0;
  let totalMistakeCostUsd = 0;
  let netMistakePnl = 0;
  let mistakeWins = 0;
  let cleanTrades = 0;
  let cleanWins = 0;

  for (const t of trades) {
    const mistakes = Array.isArray(t.mistakes) ? t.mistakes.filter(Boolean) : [];
    const isWin = t.outcome === 'WIN' || t.outcome === 'PARTIAL_WIN';

    if (mistakes.length === 0) {
      cleanTrades += 1;
      if (isWin) cleanWins += 1;
      continue;
    }

    totalMistakeTrades += 1;
    netMistakePnl += t.pnlUsd;
    if (isWin) mistakeWins += 1;
    if (t.pnlUsd < 0) {
      totalMistakeCostUsd += Math.abs(t.pnlUsd);
    }

    for (const tag of mistakes) {
      const entry = tagMap.get(tag) ?? { trades: 0, losses: 0, netPnl: 0, costUsd: 0 };
      entry.trades += 1;
      if (t.pnlUsd < 0) {
        entry.losses += 1;
        entry.costUsd += Math.abs(t.pnlUsd);
      }
      entry.netPnl += t.pnlUsd;
      tagMap.set(tag, entry);
    }
  }

  const byTag = Array.from(tagMap.entries())
    .map(([tag, stat]) => ({
      tag,
      trades: stat.trades,
      losses: stat.losses,
      netPnl: Math.round(stat.netPnl * 100) / 100,
      costUsd: Math.round(stat.costUsd * 100) / 100,
    }))
    .sort((a, b) => b.costUsd - a.costUsd || b.trades - a.trades);

  return {
    totalMistakeTrades,
    totalMistakeCostUsd: Math.round(totalMistakeCostUsd * 100) / 100,
    netMistakePnl: Math.round(netMistakePnl * 100) / 100,
    cleanTrades,
    cleanWinRate: cleanTrades > 0 ? Math.round((cleanWins / cleanTrades) * 1000) / 10 : 0,
    mistakeWinRate:
      totalMistakeTrades > 0 ? Math.round((mistakeWins / totalMistakeTrades) * 1000) / 10 : 0,
    byTag,
  };
}

export interface WeekRange {
  startKey: string;
  endKey: string;
  label: string;
}

export function getWeekRangeForOffset(
  referenceDateKey: string,
  weekOffset = 0
): WeekRange {
  const [y, m, d] = referenceDateKey.split('-').map(Number);
  const base = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const dayOfWeek = base.getUTCDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(base.getTime() + (diffToMonday + weekOffset * 7) * 86400000);
  const sunday = new Date(monday.getTime() + 6 * 86400000);

  const fmtKey = (dt: Date) =>
    `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(
      dt.getUTCDate()
    ).padStart(2, '0')}`;

  const fmtShort = (dt: Date) =>
    dt.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });

  return {
    startKey: fmtKey(monday),
    endKey: fmtKey(sunday),
    label: `${fmtShort(monday)} – ${fmtShort(sunday)}`,
  };
}

export function isTradePlanFollowed(trade: TradeEntry): boolean {
  if (typeof trade.followedPlan === 'boolean') return trade.followedPlan;
  return (trade.mistakes?.length ?? 0) === 0;
}

export interface EmotionLeakFlag {
  mood: TradeMood;
  totalTrades: number;
  losses: number;
  netPnl: number;
  message: string;
}

export interface WeeklyReviewSummary {
  weekRange: WeekRange;
  totalTrades: number;
  followedTrades: TradeEntry[];
  brokeTrades: TradeEntry[];
  followedPnl: number;
  followedWinRate: number;
  brokePnl: number;
  brokeWinRate: number;
  costOfTradingCount: number;
  costOfTradingUsd: number;
  luckWinsCount: number;
  luckWinsUsd: number;
  emotionLeaks: EmotionLeakFlag[];
}

export function computeWeeklyReview(
  trades: TradeEntry[],
  referenceDateKey: string,
  weekOffset = 0
): WeeklyReviewSummary {
  const weekRange = getWeekRangeForOffset(referenceDateKey, weekOffset);
  const weekTrades = trades
    .filter((t) => t.tradeDate >= weekRange.startKey && t.tradeDate <= weekRange.endKey)
    .sort((a, b) => b.tradeDate.localeCompare(a.tradeDate) || b.createdAtMs - a.createdAtMs);

  const followedTrades: TradeEntry[] = [];
  const brokeTrades: TradeEntry[] = [];

  let followedWins = 0;
  let followedPnl = 0;
  let brokeWins = 0;
  let brokePnl = 0;

  let costOfTradingCount = 0;
  let costOfTradingUsd = 0;
  let luckWinsCount = 0;
  let luckWinsUsd = 0;

  const moodStats = new Map<
    TradeMood,
    { totalTrades: number; losses: number; netPnl: number }
  >();

  for (const t of weekTrades) {
    const followed = isTradePlanFollowed(t);
    const isWin = t.outcome === 'WIN' || t.outcome === 'PARTIAL_WIN' || t.pnlUsd > 0.01;
    const isLoss = t.outcome === 'LOSS' || t.pnlUsd < -0.01;

    if (followed) {
      followedTrades.push(t);
      followedPnl += t.pnlUsd;
      if (isWin) followedWins++;
      if (isLoss) {
        costOfTradingCount++;
        costOfTradingUsd += Math.abs(t.pnlUsd);
      }
    } else {
      brokeTrades.push(t);
      brokePnl += t.pnlUsd;
      if (isWin) {
        brokeWins++;
        luckWinsCount++;
        if (t.pnlUsd > 0) luckWinsUsd += t.pnlUsd;
      }
    }

    if (t.mood) {
      const mEntry = moodStats.get(t.mood) ?? { totalTrades: 0, losses: 0, netPnl: 0 };
      mEntry.totalTrades += 1;
      if (isLoss) mEntry.losses += 1;
      mEntry.netPnl += t.pnlUsd;
      moodStats.set(t.mood, mEntry);
    }
  }

  const emotionLeaks: EmotionLeakFlag[] = [];
  (['Rushed', 'Angry'] as TradeMood[]).forEach((mood) => {
    const stat = moodStats.get(mood);
    if (!stat || stat.losses === 0) return;
    emotionLeaks.push({
      mood,
      totalTrades: stat.totalTrades,
      losses: stat.losses,
      netPnl: Math.round(stat.netPnl * 100) / 100,
      message: `${stat.losses} ${mood.toLowerCase()} ${
        stat.losses === 1 ? 'trade' : 'trades'
      } ended in ${stat.losses === 1 ? 'a loss' : 'losses'} (${formatCurrency(
        stat.netPnl,
        true
      )})`,
    });
  });

  return {
    weekRange,
    totalTrades: weekTrades.length,
    followedTrades,
    brokeTrades,
    followedPnl: Math.round(followedPnl * 100) / 100,
    followedWinRate:
      followedTrades.length > 0
        ? Math.round((followedWins / followedTrades.length) * 1000) / 10
        : 0,
    brokePnl: Math.round(brokePnl * 100) / 100,
    brokeWinRate:
      brokeTrades.length > 0
        ? Math.round((brokeWins / brokeTrades.length) * 1000) / 10
        : 0,
    costOfTradingCount,
    costOfTradingUsd: Math.round(costOfTradingUsd * 100) / 100,
    luckWinsCount,
    luckWinsUsd: Math.round(luckWinsUsd * 100) / 100,
    emotionLeaks,
  };
}

export function exportTradesToCsv(trades: TradeEntry[]): void {
  const headers = [
    'Date',
    'Account',
    'Pair',
    'Direction',
    'Session',
    'Grade',
    'Mood',
    'FollowedPlan',
    'Setup',
    'Entry',
    'StopLoss',
    'TakeProfit',
    'LotSize',
    'RiskPct',
    'Outcome',
    'RMultiple',
    'PnL_USD',
    'PartialClose',
    'TP1_Pct',
    'TP1_R',
    'RunnerStatus',
    'Confluences',
    'Mistakes',
    'Notes',
  ];

  const escapeCsv = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = trades.map((t) =>
    [
      t.tradeDate,
      t.accountType ?? 'LIVE',
      t.pair,
      t.direction,
      t.session,
      t.grade,
      t.mood ?? '',
      t.followedPlan === false ? 'No' : t.followedPlan === true ? 'Yes' : '',
      t.setupTag,
      t.entryPrice,
      t.stopLoss,
      t.takeProfit,
      t.lotSize,
      t.riskPercent,
      t.outcome,
      t.rMultiple,
      t.pnlUsd,
      t.partialCloseEnabled ? 'Yes' : 'No',
      t.partialTp1Percent ?? '',
      t.partialTp1R ?? '',
      t.runnerStatus ?? '',
      t.confluences.join(' | '),
      (t.mistakes ?? []).join(' | '),
      t.notes ?? '',
    ]
      .map(escapeCsv)
      .join(',')
  );

  const csv = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `josh-fx-book-trades-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
