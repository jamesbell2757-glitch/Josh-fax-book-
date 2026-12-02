import type {
  AccountType,
  Direction,
  KillzoneSession,
  Outcome,
  RiskSettings,
  TradeEntry,
} from '../types';
import { computeAutoRiskMetrics, inferEatSessionFromTime } from './trading';

export type ImportedTradeDraft = Omit<TradeEntry, 'id' | 'userId' | 'createdAtMs'>;

export interface Mt5ImportResult {
  drafts: ImportedTradeDraft[];
  totalParsed: number;
  skippedDuplicates: number;
  error?: string;
}

function normalizeSymbol(raw: string): string {
  let clean = raw
    .trim()
    .toUpperCase()
    .replace(/\.(M|PRO|RAW|ECN|I|C|R|S|MICRO|CENT)$/i, '')
    .replace(/(#|_SB|_I)$/i, '')
    .replace(/[^A-Z0-9]/g, '');

  if (clean === 'GOLD' || clean === 'XAUUSDX' || clean === 'XAUUSDPRO') return 'XAUUSD';
  if (clean === 'BTCUSD' || clean === 'XBTUSD') return 'BTC';
  if (clean.length < 2) return '';
  return clean.slice(0, 20);
}

function parseMt5Number(raw: string | undefined | null): number {
  if (!raw) return NaN;
  // MT5 uses spaces or non-breaking spaces as thousands separators
  let s = raw.replace(/[\s\u00a0\u202f]/g, '').trim();
  if (!s) return NaN;
  // Handle European comma decimal if no dot is present
  if (s.includes(',') && !s.includes('.')) {
    const parts = s.split(',');
    if (parts.length === 2 && parts[1].length <= 5) {
      s = `${parts[0]}.${parts[1]}`;
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (s.includes(',') && s.includes('.')) {
    s = s.replace(/,/g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function parseMt5Timestamp(raw: string | undefined): {
  dateKey: string;
  session: KillzoneSession;
} | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  // Format: YYYY.MM.DD HH:MM(:SS)? or YYYY-MM-DD HH:MM(:SS)? or YYYY/MM/DD
  let match = trimmed.match(
    /^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2}))?/
  );
  if (match) {
    const year = match[1];
    const month = match[2].padStart(2, '0');
    const day = match[3].padStart(2, '0');
    const hour = match[4] ? Number(match[4]) : 12;
    const min = match[5] ? Number(match[5]) : 0;
    return {
      dateKey: `${year}-${month}-${day}`,
      session: inferEatSessionFromTime(hour, min),
    };
  }

  // Format: DD.MM.YYYY HH:MM(:SS)? or DD/MM/YYYY
  match = trimmed.match(
    /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})(?:[T\s]+(\d{1,2}):(\d{2}))?/
  );
  if (match) {
    const day = match[1].padStart(2, '0');
    const month = match[2].padStart(2, '0');
    const year = match[3];
    const hour = match[4] ? Number(match[4]) : 12;
    const min = match[5] ? Number(match[5]) : 0;
    return {
      dateKey: `${year}-${month}-${day}`,
      session: inferEatSessionFromTime(hour, min),
    };
  }

  return null;
}

export function buildTradeFingerprint(trade: {
  pair: string;
  direction: Direction;
  tradeDate: string;
  entryPrice: number;
  lotSize: number;
  pnlUsd: number;
}): string {
  return [
    trade.pair.toUpperCase(),
    trade.direction,
    trade.tradeDate,
    Number(trade.entryPrice).toFixed(4),
    Number(trade.lotSize).toFixed(2),
    Number(trade.pnlUsd).toFixed(2),
  ].join('|');
}

interface RawParsedRow {
  ticket?: string;
  openTime?: string;
  closeTime?: string;
  symbol: string;
  type: string;
  volume: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  closePrice?: number;
  commission: number;
  swap: number;
  profit: number;
  comment?: string;
}

function finalizeRowsToDrafts(
  rows: RawParsedRow[],
  existingTrades: TradeEntry[],
  accountMode: AccountType,
  riskSettings: RiskSettings
): Mt5ImportResult {
  const existingTickets = new Set<string>();
  const existingSignatures = new Set<string>();

  for (const t of existingTrades) {
    if (t.externalTicketId) existingTickets.add(t.externalTicketId);
    existingSignatures.add(buildTradeFingerprint(t));
  }

  const drafts: ImportedTradeDraft[] = [];
  let totalParsed = 0;
  let skippedDuplicates = 0;

  const fallbackRiskUsd =
    riskSettings.accountBalance > 0 && riskSettings.defaultRiskPercent > 0
      ? (riskSettings.accountBalance * riskSettings.defaultRiskPercent) / 100
      : 100;

  for (const r of rows) {
    const typeLower = r.type.toLowerCase().trim();
    let direction: Direction | null = null;
    if (typeLower === 'buy' || typeLower.startsWith('buy ')) direction = 'BUY';
    else if (typeLower === 'sell' || typeLower.startsWith('sell ')) direction = 'SELL';
    if (!direction) continue; // skip balance/credit/deposit rows

    const pair = normalizeSymbol(r.symbol);
    if (!pair) continue;

    if (!Number.isFinite(r.entryPrice) || r.entryPrice <= 0) continue;
    if (!Number.isFinite(r.volume) || r.volume <= 0) continue;

    const parsedTime = parseMt5Timestamp(r.closeTime) ?? parseMt5Timestamp(r.openTime);
    if (!parsedTime) continue;

    const netPnl = Math.round((r.profit + r.commission + r.swap) * 100) / 100;
    const stopLoss = Number.isFinite(r.stopLoss) && r.stopLoss > 0 ? r.stopLoss : 0;
    const takeProfit = Number.isFinite(r.takeProfit) && r.takeProfit > 0 ? r.takeProfit : 0;

    const autoRisk = computeAutoRiskMetrics({
      pair,
      direction,
      entry: r.entryPrice,
      stopLoss,
      takeProfit,
      lotSize: r.volume,
      pnlUsd: netPnl,
      accountBalance: riskSettings.accountBalance,
    });

    let riskPercent = riskSettings.defaultRiskPercent;
    let rMultiple = 0;

    if (autoRisk.dollarRisk && autoRisk.dollarRisk > 0) {
      riskPercent = Math.min(100, Math.max(0, autoRisk.riskPercent ?? riskSettings.defaultRiskPercent));
      rMultiple = Math.max(-99, Math.min(99, autoRisk.realizedR ?? 0));
    } else if (fallbackRiskUsd > 0) {
      rMultiple = Math.max(
        -99,
        Math.min(99, Math.round((netPnl / fallbackRiskUsd) * 100) / 100)
      );
    }

    const outcome: Outcome =
      netPnl > 0.01 ? 'WIN' : netPnl < -0.01 ? 'LOSS' : 'BE';

    const cleanTicket = r.ticket ? r.ticket.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 72) : '';
    const externalTicketId = cleanTicket ? `mt5_${cleanTicket}` : undefined;
    const signature = buildTradeFingerprint({
      pair,
      direction,
      tradeDate: parsedTime.dateKey,
      entryPrice: r.entryPrice,
      lotSize: r.volume,
      pnlUsd: netPnl,
    });

    totalParsed += 1;

    if (
      (externalTicketId && existingTickets.has(externalTicketId)) ||
      existingSignatures.has(signature)
    ) {
      skippedDuplicates += 1;
      continue;
    }

    if (externalTicketId) existingTickets.add(externalTicketId);
    existingSignatures.add(signature);

    const noteParts: string[] = [];
    if (cleanTicket) noteParts.push(`MT5 #${cleanTicket}`);
    if (r.closePrice && Number.isFinite(r.closePrice) && r.closePrice > 0) {
      noteParts.push(`Exit ${r.closePrice}`);
    }
    if (r.comment && !r.comment.toLowerCase().includes('sl') && !r.comment.toLowerCase().includes('tp')) {
      noteParts.push(r.comment.trim());
    }

    const sessionConfluences =
      parsedTime.session === 'London Killzone' || parsedTime.session === 'New York Killzone'
        ? ['Killzone']
        : [];

    drafts.push({
      accountType: accountMode,
      pair,
      direction,
      session: parsedTime.session,
      entryPrice: r.entryPrice,
      stopLoss,
      takeProfit,
      lotSize: Math.min(1000, Math.round(r.volume * 100) / 100),
      riskPercent: Math.round(riskPercent * 100) / 100,
      pnlUsd: netPnl,
      rMultiple,
      outcome,
      partialCloseEnabled: false,
      setupTag: 'MT5 Import',
      confluences: sessionConfluences,
      mistakes: [],
      grade: 'C',
      notes: noteParts.join(' · ').slice(0, 2000) || undefined,
      externalTicketId,
      tradeDate: parsedTime.dateKey,
    });
  }

  return {
    drafts,
    totalParsed,
    skippedDuplicates,
  };
}

function getHeaderCellIndexes(cells: string[]): Record<string, number[]> {
  const map: Record<string, number[]> = {};
  cells.forEach((raw, idx) => {
    const key = raw.toLowerCase().replace(/\s+/g, ' ').trim();
    if (!map[key]) map[key] = [];
    map[key].push(idx);
  });
  return map;
}

function parseMt5Html(
  htmlText: string,
  existingTrades: TradeEntry[],
  accountMode: AccountType,
  riskSettings: RiskSettings
): Mt5ImportResult {
  const doc = new DOMParser().parseFromString(htmlText, 'text/html');
  const tables = Array.from(doc.querySelectorAll('table'));

  if (tables.length === 0) {
    return {
      drafts: [],
      totalParsed: 0,
      skippedDuplicates: 0,
      error: 'No trade history tables found in the HTML report.',
    };
  }

  // MT5 HTML reports commonly put all sections (Orders, Deals, Positions) inside one large table
  // with section banners like "Positions" or "Deals". Scan rows with state tracking.
  const positionRows: RawParsedRow[] = [];
  const dealRows: RawParsedRow[] = [];

  for (const table of tables) {
    const trs = Array.from(table.querySelectorAll('tr'));
    let activeSection: 'positions' | 'orders' | 'deals' | 'unknown' = 'unknown';
    let headerMap: Record<string, number[]> | null = null;

    for (const tr of trs) {
      const cells = Array.from(tr.querySelectorAll('th, td')).map((el) =>
        (el.textContent ?? '').replace(/\s+/g, ' ').trim()
      );
      if (cells.length === 0) continue;

      const joinedLower = cells.join(' ').toLowerCase();
      if (cells.length <= 3) {
        if (joinedLower.includes('positions')) {
          activeSection = 'positions';
          headerMap = null;
          continue;
        }
        if (joinedLower.includes('deals')) {
          activeSection = 'deals';
          headerMap = null;
          continue;
        }
        if (joinedLower.includes('orders')) {
          activeSection = 'orders';
          headerMap = null;
          continue;
        }
        if (joinedLower.includes('summary') || joinedLower.includes('results')) {
          activeSection = 'unknown';
          headerMap = null;
          continue;
        }
      }

      const lowerCells = cells.map((c) => c.toLowerCase());
      const looksLikeHeader =
        lowerCells.some((c) => c === 'symbol' || c === 'instrument') &&
        lowerCells.some((c) => c === 'type' || c === 'direction') &&
        lowerCells.some((c) => c === 'profit' || c === 'pnl');

      if (looksLikeHeader) {
        headerMap = getHeaderCellIndexes(cells);
        // If no explicit banner appeared, infer section from columns
        if (activeSection === 'unknown') {
          if (headerMap['position'] || (headerMap['time'] && headerMap['time'].length >= 2)) {
            activeSection = 'positions';
          } else if (headerMap['deal'] || headerMap['direction']) {
            activeSection = 'deals';
          } else {
            activeSection = 'positions';
          }
        }
        continue;
      }

      if (!headerMap) continue;
      if (activeSection === 'orders') continue; // skip pending/execution orders without PnL

      const getFirst = (keys: string[], occurrence = 0): string => {
        for (const k of keys) {
          const indices = headerMap![k];
          if (indices && indices.length > occurrence) {
            return cells[indices[occurrence]] ?? '';
          }
        }
        return '';
      };

      const symbol = getFirst(['symbol', 'instrument', 'pair']);
      const type = getFirst(['type', 'side']);
      const dealDir = getFirst(['direction']).toLowerCase();
      const volume = parseMt5Number(getFirst(['volume', 'lots', 'size']));
      const entryPrice = parseMt5Number(getFirst(['open price', 'price', 'entry'], 0));
      const closePrice = parseMt5Number(
        getFirst(['close price'], 0) || getFirst(['price'], 1)
      );
      const stopLoss = parseMt5Number(getFirst(['s / l', 's/l', 'sl', 'stop loss']));
      const takeProfit = parseMt5Number(getFirst(['t / p', 't/p', 'tp', 'take profit']));
      const commission = parseMt5Number(getFirst(['commission', 'comm'])) || 0;
      const swap = parseMt5Number(getFirst(['swap'])) || 0;
      const profit = parseMt5Number(getFirst(['profit', 'pnl']));
      const openTime = getFirst(['open time', 'time'], 0);
      const closeTime = getFirst(['close time'], 0) || getFirst(['time'], 1);
      const ticket = getFirst(['position', 'ticket', 'deal', 'order', 'id']);
      const comment = getFirst(['comment']);

      if (!symbol || !type || !Number.isFinite(profit)) continue;
      if (activeSection === 'deals' && dealDir && dealDir === 'in') continue;

      const parsed: RawParsedRow = {
        ticket,
        openTime,
        closeTime: closeTime || openTime,
        symbol,
        type,
        volume,
        entryPrice,
        stopLoss: Number.isFinite(stopLoss) ? stopLoss : 0,
        takeProfit: Number.isFinite(takeProfit) ? takeProfit : 0,
        closePrice: Number.isFinite(closePrice) ? closePrice : undefined,
        commission,
        swap,
        profit,
        comment,
      };

      if (activeSection === 'positions') {
        positionRows.push(parsed);
      } else {
        dealRows.push(parsed);
      }
    }
  }

  const chosen = positionRows.length > 0 ? positionRows : dealRows;
  if (chosen.length === 0) {
    return {
      drafts: [],
      totalParsed: 0,
      skippedDuplicates: 0,
      error: 'No closed buy/sell positions were found in this MT5 HTML report.',
    };
  }

  return finalizeRowsToDrafts(chosen, existingTrades, accountMode, riskSettings);
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseMt5Csv(
  csvText: string,
  existingTrades: TradeEntry[],
  accountMode: AccountType,
  riskSettings: RiskSettings
): Mt5ImportResult {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      drafts: [],
      totalParsed: 0,
      skippedDuplicates: 0,
      error: 'CSV file appears empty or missing trade rows.',
    };
  }

  // Locate header line
  let headerIdx = -1;
  let delimiter = ',';
  for (let i = 0; i < Math.min(lines.length, 25); i++) {
    const line = lines[i];
    const candidateDelimiters = ['\t', ';', ','];
    for (const d of candidateDelimiters) {
      const cells = splitDelimitedLine(line, d).map((c) => c.toLowerCase());
      if (
        cells.some((c) => c === 'symbol' || c === 'pair' || c === 'instrument') &&
        cells.some((c) => c.includes('profit') || c.includes('pnl'))
      ) {
        headerIdx = i;
        delimiter = d;
        break;
      }
    }
    if (headerIdx !== -1) break;
  }

  if (headerIdx === -1) {
    return {
      drafts: [],
      totalParsed: 0,
      skippedDuplicates: 0,
      error: 'Could not detect MT5 CSV columns (expected Symbol, Type, Volume, Price, Profit).',
    };
  }

  const headerCells = splitDelimitedLine(lines[headerIdx], delimiter);
  const headerMap = getHeaderCellIndexes(headerCells);
  const rows: RawParsedRow[] = [];

  const getFirst = (cells: string[], keys: string[], occurrence = 0): string => {
    for (const k of keys) {
      const indices = headerMap[k];
      if (indices && indices.length > occurrence) {
        return cells[indices[occurrence]] ?? '';
      }
    }
    return '';
  };

  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cells = splitDelimitedLine(lines[i], delimiter);
    if (cells.length < 4) continue;

    const symbol = getFirst(cells, ['symbol', 'pair', 'instrument']);
    const type = getFirst(cells, ['type', 'direction', 'side']);
    const dealDir = getFirst(cells, ['direction']).toLowerCase();
    const volume = parseMt5Number(getFirst(cells, ['volume', 'lots', 'lotsize', 'size']));
    const entryPrice = parseMt5Number(getFirst(cells, ['open price', 'price', 'entry', 'entry price'], 0));
    const closePrice = parseMt5Number(
      getFirst(cells, ['close price', 'exit', 'exit price'], 0) || getFirst(cells, ['price'], 1)
    );
    const stopLoss = parseMt5Number(getFirst(cells, ['s / l', 's/l', 'sl', 'stoploss', 'stop loss']));
    const takeProfit = parseMt5Number(getFirst(cells, ['t / p', 't/p', 'tp', 'takeprofit', 'take profit']));
    const commission = parseMt5Number(getFirst(cells, ['commission', 'comm'])) || 0;
    const swap = parseMt5Number(getFirst(cells, ['swap'])) || 0;
    const profit = parseMt5Number(getFirst(cells, ['profit', 'pnl', 'pnl_usd', 'net pnl']));
    const openTime = getFirst(cells, ['open time', 'time', 'date'], 0);
    const closeTime = getFirst(cells, ['close time'], 0) || getFirst(cells, ['time'], 1);
    const ticket = getFirst(cells, ['position', 'ticket', 'deal', 'order', 'id']);
    const comment = getFirst(cells, ['comment', 'notes']);

    if (!symbol || !type || !Number.isFinite(profit)) continue;
    if (dealDir === 'in') continue;

    rows.push({
      ticket,
      openTime,
      closeTime: closeTime || openTime,
      symbol,
      type,
      volume,
      entryPrice,
      stopLoss: Number.isFinite(stopLoss) ? stopLoss : 0,
      takeProfit: Number.isFinite(takeProfit) ? takeProfit : 0,
      closePrice: Number.isFinite(closePrice) ? closePrice : undefined,
      commission,
      swap,
      profit,
      comment,
    });
  }

  if (rows.length === 0) {
    return {
      drafts: [],
      totalParsed: 0,
      skippedDuplicates: 0,
      error: 'No valid closed trade rows found in the CSV file.',
    };
  }

  return finalizeRowsToDrafts(rows, existingTrades, accountMode, riskSettings);
}

export function parseMt5ReportFile(params: {
  content: string;
  fileName: string;
  existingTrades: TradeEntry[];
  accountMode: AccountType;
  riskSettings: RiskSettings;
}): Mt5ImportResult {
  const { content, fileName, existingTrades, accountMode, riskSettings } = params;
  const trimmed = content.trim();
  const isHtml =
    /\.html?$/i.test(fileName) ||
    trimmed.startsWith('<') ||
    /<table[\s>]/i.test(trimmed);

  if (isHtml) {
    return parseMt5Html(content, existingTrades, accountMode, riskSettings);
  }
  return parseMt5Csv(content, existingTrades, accountMode, riskSettings);
}
