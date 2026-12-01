import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

function getServerGeminiKey(): string | undefined {
  return process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || undefined;
}

function createAiClient() {
  const apiKey = getServerGeminiKey();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server environment.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractInlineImage(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

export interface IncomingMessage {
  role: 'user' | 'model';
  text: string;
  imageDataUrl?: string;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseAiErrorPayload(err: unknown): { code?: number; status?: string; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const directStatus =
    err && typeof err === 'object' && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : undefined;

  const jsonStart = rawMessage.indexOf('{');
  if (jsonStart !== -1) {
    try {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
        code?: number;
        message?: string;
        status?: string;
      };
      const inner = parsed.error ?? parsed;
      return {
        code: typeof inner.code === 'number' ? inner.code : directStatus,
        status: typeof inner.status === 'string' ? inner.status : undefined,
        message: typeof inner.message === 'string' ? inner.message : rawMessage,
      };
    } catch {
      // fall through to raw message
    }
  }

  return {
    code: directStatus,
    message: rawMessage,
  };
}

function isTransientAiError(err: unknown): boolean {
  const parsed = parseAiErrorPayload(err);
  if (parsed.code === 503 || parsed.code === 429 || parsed.code === 500 || parsed.code === 502) {
    return true;
  }
  const combined = `${parsed.status ?? ''} ${parsed.message}`.toUpperCase();
  return (
    combined.includes('503') ||
    combined.includes('429') ||
    combined.includes('UNAVAILABLE') ||
    combined.includes('RESOURCE_EXHAUSTED') ||
    combined.includes('HIGH DEMAND') ||
    combined.includes('OVERLOADED') ||
    combined.includes('TRY AGAIN LATER')
  );
}

function formatCleanAiError(err: unknown, fallback: string): { status: number; message: string } {
  const parsed = parseAiErrorPayload(err);
  const combined = `${parsed.status ?? ''} ${parsed.message}`.toUpperCase();

  if (
    parsed.code === 503 ||
    combined.includes('UNAVAILABLE') ||
    combined.includes('HIGH DEMAND') ||
    combined.includes('OVERLOADED')
  ) {
    return {
      status: 503,
      message: 'JK is experiencing temporary high demand right now. Please tap Retry in a moment.',
    };
  }

  if (parsed.code === 429 || combined.includes('RESOURCE_EXHAUSTED') || combined.includes('QUOTA')) {
    return {
      status: 429,
      message: 'AI rate limit reached momentarily. Please wait a few seconds and tap Retry.',
    };
  }

  const clean = parsed.message.trim();
  if (!clean || clean.startsWith('{')) {
    return { status: 500, message: fallback };
  }
  return { status: 500, message: clean };
}

async function generateJsonWithResilience(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
  }
): Promise<string> {
  const attempts: Array<{ model: string; thinkingLevel?: ThinkingLevel; delayMs: number }> = [
    { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, delayMs: 0 },
    { model: 'gemini-4-hydrogen', delayMs: 600 },
    { model: 'gemini-3.1-flash-lite', delayMs: 600 },
  ];

  let lastError: unknown;

  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }

    try {
      const response = await ai.models.generateContent({
        model: attempt.model,
        contents: params.contents as Parameters<typeof ai.models.generateContent>[0]['contents'],
        config: {
          systemInstruction: params.systemInstruction,
          ...(attempt.thinkingLevel
            ? { thinkingConfig: { thinkingLevel: attempt.thinkingLevel } }
            : {}),
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema as Parameters<
            typeof ai.models.generateContent
          >[0]['config'] extends { responseSchema?: infer S }
            ? S
            : never,
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Model returned an empty response.');
      }
      return rawText;
    } catch (err) {
      lastError = err;
      const canRetry = i < attempts.length - 1 && isTransientAiError(err);
      console.warn(
        `Gemini attempt ${i + 1} (${attempt.model}) failed:`,
        err instanceof Error ? err.message : err
      );
      if (!canRetry) {
        break;
      }
    }
  }

  throw lastError ?? new Error('Failed to generate AI response.');
}

export async function analyzeJkSetup(body: {
  messages?: IncomingMessage[];
  accountBalance?: number;
  defaultRiskPercent?: number;
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  try {
    const { messages, accountBalance, defaultRiskPercent } = body ?? {};

    if (!Array.isArray(messages) || messages.length === 0) {
      return { status: 400, payload: { error: 'At least one message is required.' } };
    }

    const ai = createAiClient();

    const contents = messages.slice(-10).map((msg) => {
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (msg.imageDataUrl) {
        const parsed = extractInlineImage(msg.imageDataUrl);
        if (parsed) {
          parts.push({ inlineData: parsed });
        }
      }
      parts.push({
        text: msg.text?.trim() || 'Analyze this chart using Smart Money Concepts (SMC).',
      });
      return {
        role: msg.role === 'model' ? 'model' : 'user',
        parts,
      };
    });

    const systemInstruction = `You are JK, an institutional Smart Money Concepts (SMC) & Price Action Chart Analyst inside Josh FX Book.
Your primary instruments are XAUUSD, BTC (BTCUSD), EURUSD, and GBPUSD, traded around Asian, London Killzone, and New York Killzone (Kampala EAT / UTC+3).
User risk context: Account Balance $${accountBalance ?? 10000}, Default Risk ${defaultRiskPercent ?? 1}%.

CRITICAL INSTRUCTIONS:
1. Automatically detect the trading pair from the uploaded chart screenshot (ticker label, price scale: ~2000-4000 = XAUUSD, ~40000-150000 = BTC, ~1.00-1.20 = EURUSD, ~1.20-1.40 = GBPUSD) or from the user's message. Use 'GENERAL' only if truly unrelated to those 4 pairs.
2. When analyzing a chart or setup request, deliver crisp, actionable institutional analysis broken down into:
   - Market Structure (HTF/LTF trend, BOS, CHoCH, Premium vs Discount)
   - Order Blocks / FVGs / Supply & Demand Zones
   - Liquidity (BSL/SSL sweeps, equal highs/lows, Asian highs/lows, inducement)
   - Trade Setup with specific numeric Entry, Stop Loss, and Take Profit levels whenever price levels are visible or provided so the trader can copy the setup directly into Log Trade.
3. Keep each section concise, scannable, and free of fluff. If no chart or prices are present yet and the user is asking a general SMC/trading question, set tradePlan.hasSetup to false and answer clearly in replyText.`;

    const rawText = await generateJsonWithResilience(ai, {
      contents,
      systemInstruction,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          pair: {
            type: Type.STRING,
            description: 'Detected pair: XAUUSD, BTC, EURUSD, GBPUSD, or GENERAL.',
          },
          direction: {
            type: Type.STRING,
            description: 'BUY, SELL, or NEUTRAL.',
          },
          bias: {
            type: Type.STRING,
            description: 'Short 2-5 word bias headline.',
          },
          marketStructure: {
            type: Type.STRING,
            description: 'Concise analysis of BOS, CHoCH, and HTF/LTF structure.',
          },
          orderBlocksAndFvgs: {
            type: Type.STRING,
            description: 'Key unmitigated Order Blocks, Fair Value Gaps, or S&D zones.',
          },
          liquidity: {
            type: Type.STRING,
            description: 'Key liquidity pools, sweeps, equal highs/lows, or inducement.',
          },
          tradePlan: {
            type: Type.OBJECT,
            properties: {
              hasSetup: { type: Type.BOOLEAN },
              summary: { type: Type.STRING },
              entry: { type: Type.NUMBER, nullable: true },
              stopLoss: { type: Type.NUMBER, nullable: true },
              takeProfit: { type: Type.NUMBER, nullable: true },
              riskReward: { type: Type.STRING },
              setupTag: {
                type: Type.STRING,
                description: 'One of: OB + FVG, Liquidity Sweep, BOS Retest, Breaker Block, Asian Range Sweep',
              },
            },
            required: ['hasSetup', 'summary', 'riskReward', 'setupTag'],
          },
          replyText: {
            type: Type.STRING,
            description: 'Brief direct response or coaching takeaway.',
          },
        },
        required: [
          'pair',
          'direction',
          'bias',
          'marketStructure',
          'orderBlocksAndFvgs',
          'liquidity',
          'tradePlan',
          'replyText',
        ],
      },
    });

    return { status: 200, payload: { analysis: JSON.parse(rawText) } };
  } catch (err: unknown) {
    console.error('JK analyze error:', err);
    const formatted = formatCleanAiError(err, 'Unable to reach JK right now. Please try again.');
    return { status: formatted.status, payload: { error: formatted.message } };
  }
}

export async function reviewHabitCoach(body: {
  trades?: unknown[];
  riskSettings?: unknown;
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  try {
    const { trades, riskSettings } = body ?? {};

    if (!Array.isArray(trades) || trades.length === 0) {
      return {
        status: 400,
        payload: { error: 'Log at least 1 trade so the AI Habit Coach can review your performance.' },
      };
    }

    const ai = createAiClient();

    const compactTrades = trades.slice(0, 40).map((t: any) => ({
      date: t.tradeDate,
      accountType: t.accountType ?? 'LIVE',
      pair: t.pair,
      direction: t.direction,
      session: t.session,
      grade: t.grade,
      setupTag: t.setupTag,
      confluences: t.confluences,
      mistakes: Array.isArray(t.mistakes) ? t.mistakes : [],
      outcome: t.outcome,
      rMultiple: t.rMultiple,
      pnlUsd: t.pnlUsd,
      riskPercent: t.riskPercent,
      partialCloseEnabled: t.partialCloseEnabled,
    }));

    const rawText = await generateJsonWithResilience(ai, {
      contents: `Review this trader's recent journal history and risk rules.
Risk Rules: ${JSON.stringify(riskSettings ?? {})}
Recent Trades (${compactTrades.length}): ${JSON.stringify(compactTrades)}`,
      systemInstruction: `You are an elite institutional prop-firm trading psychologist & SMC performance coach.
Analyze the trader's real logged trades honestly and directly:
- Evaluate adherence to A+ setups vs impulsive C setups.
- Check killzone discipline (London/NY Killzones vs Off-Session leaks).
- Check risk consistency, daily drawdown discipline, and partial TP management.
- Provide specific, data-backed strengths, behavioral leaks, and concrete next-session rules.`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          disciplineLabel: {
            type: Type.STRING,
            description: '2-4 word status like Disciplined Execution, Killzone Leak Detected, or Needs A+ Patience.',
          },
          headline: {
            type: Type.STRING,
            description: '1-2 sentence executive diagnosis referencing actual pairs/grades.',
          },
          strengths: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          leaks: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          actionPlan: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['disciplineLabel', 'headline', 'strengths', 'leaks', 'actionPlan'],
      },
    });

    return { status: 200, payload: { review: JSON.parse(rawText) } };
  } catch (err: unknown) {
    console.error('Coach review error:', err);
    const formatted = formatCleanAiError(err, 'Failed to run AI Habit Coach review.');
    return { status: formatted.status, payload: { error: formatted.message } };
  }
}

export async function scanMt5Screenshot(body: {
  imageDataUrl?: string;
}): Promise<{ status: number; payload: Record<string, unknown> }> {
  try {
    const { imageDataUrl } = body ?? {};
    if (!imageDataUrl || typeof imageDataUrl !== 'string') {
      return { status: 400, payload: { error: 'An MT5 screenshot image is required.' } };
    }

    const parsedImage = extractInlineImage(imageDataUrl);
    if (!parsedImage) {
      return {
        status: 400,
        payload: { error: 'Invalid image format. Please upload a PNG or JPEG screenshot.' },
      };
    }

    const ai = createAiClient();

    const rawText = await generateJsonWithResilience(ai, {
      contents: [
        {
          role: 'user',
          parts: [
            { inlineData: parsedImage },
            {
              text: 'Extract all visible MetaTrader 5 (MT5) trade execution details from this screenshot into the JSON schema.',
            },
          ],
        },
      ],
      systemInstruction: `You are an expert MetaTrader 5 (MT5) screenshot OCR & trade parser for Josh FX Book.
Read the uploaded MT5 mobile or desktop screenshot accurately and extract:
- pair: normalize to one of XAUUSD, BTC, EURUSD, GBPUSD (e.g., GOLD -> XAUUSD, XAUUSD.m -> XAUUSD, BTCUSD -> BTC). Default to XAUUSD if unclear.
- direction: BUY or SELL (from "buy" / "sell" label).
- entryPrice: numeric open/entry price (not the close price if two prices like "2645.10 -> 2652.40" are shown, the first number is entryPrice).
- stopLoss: numeric S / L price if visible, otherwise null.
- takeProfit: numeric T / P price if visible (or if only entry -> close is shown for a closed trade and TP isn't explicitly printed, leave takeProfit null or use close price only if labeled T/P).
- lotSize: numeric lot volume (e.g. 0.10, 0.25, 1.00).
- pnlUsd: signed numeric profit/loss in USD (negative for losses like "-85.40", positive for profit like "214.50").
- tradeDate: YYYY-MM-DD formatted date if visible in the screenshot (e.g., "2026.11.30" -> "2026-11-30"), otherwise null.
- tradeTime: HH:MM 24-hour time if visible (e.g., "14:35"), otherwise null.
- summary: concise 1-sentence summary of what was detected.`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          pair: {
            type: Type.STRING,
            description: 'One of XAUUSD, BTC, EURUSD, GBPUSD.',
          },
          direction: {
            type: Type.STRING,
            description: 'BUY or SELL.',
          },
          entryPrice: { type: Type.NUMBER, nullable: true },
          stopLoss: { type: Type.NUMBER, nullable: true },
          takeProfit: { type: Type.NUMBER, nullable: true },
          lotSize: { type: Type.NUMBER, nullable: true },
          pnlUsd: { type: Type.NUMBER, nullable: true },
          tradeDate: {
            type: Type.STRING,
            nullable: true,
            description: 'YYYY-MM-DD format if visible, else null.',
          },
          tradeTime: {
            type: Type.STRING,
            nullable: true,
            description: 'HH:MM 24h format if visible, else null.',
          },
          summary: { type: Type.STRING },
        },
        required: ['pair', 'direction', 'summary'],
      },
    });

    const raw = JSON.parse(rawText);
    const upPair = String(raw.pair || '').toUpperCase();
    const normalizedPair = upPair.includes('BTC')
      ? 'BTC'
      : upPair.includes('EUR')
      ? 'EURUSD'
      : upPair.includes('GBP')
      ? 'GBPUSD'
      : 'XAUUSD';

    const normalizedDirection = String(raw.direction || '').toUpperCase().includes('SELL')
      ? 'SELL'
      : 'BUY';

    const validDate =
      typeof raw.tradeDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.tradeDate.trim())
        ? raw.tradeDate.trim()
        : null;

    return {
      status: 200,
      payload: {
        scan: {
          pair: normalizedPair,
          direction: normalizedDirection,
          entryPrice: typeof raw.entryPrice === 'number' && Number.isFinite(raw.entryPrice) ? raw.entryPrice : null,
          stopLoss: typeof raw.stopLoss === 'number' && Number.isFinite(raw.stopLoss) ? raw.stopLoss : null,
          takeProfit: typeof raw.takeProfit === 'number' && Number.isFinite(raw.takeProfit) ? raw.takeProfit : null,
          lotSize: typeof raw.lotSize === 'number' && Number.isFinite(raw.lotSize) ? raw.lotSize : null,
          pnlUsd: typeof raw.pnlUsd === 'number' && Number.isFinite(raw.pnlUsd) ? raw.pnlUsd : null,
          tradeDate: validDate,
          tradeTime: typeof raw.tradeTime === 'string' ? raw.tradeTime.trim() : null,
          summary: String(raw.summary || 'Extracted trade details from MT5 screenshot.'),
        },
      },
    };
  } catch (err: unknown) {
    console.error('MT5 scan error:', err);
    const formatted = formatCleanAiError(err, 'Failed to scan MT5 screenshot.');
    return { status: formatted.status, payload: { error: formatted.message } };
  }
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.post('/api/jk/analyze', async (req, res) => {
    const result = await analyzeJkSetup(req.body);
    res.status(result.status).json(result.payload);
  });

  app.post('/api/coach/review', async (req, res) => {
    const result = await reviewHabitCoach(req.body);
    res.status(result.status).json(result.payload);
  });

  app.post('/api/mt5/scan', async (req, res) => {
    const result = await scanMt5Screenshot(req.body);
    res.status(result.status).json(result.payload);
  });

  return app;
}
