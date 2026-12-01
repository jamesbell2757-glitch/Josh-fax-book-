import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRightCircle,
  ImagePlus,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  Direction,
  JKAnalysis,
  JKMessage,
  Pair,
  PrefillTradeSetup,
  RiskSettings,
} from '../types';
import { PAIRS } from '../types';
import { compressImageToDataUrl, formatPrice } from '../utils/trading';
import type { LightboxImage } from './ImageLightbox';

interface JKAssistantViewProps {
  messages: JKMessage[];
  onSetMessages: React.Dispatch<React.SetStateAction<JKMessage[]>>;
  riskSettings: RiskSettings;
  onCopySetupToLog: (setup: PrefillTradeSetup) => void;
  onOpenLightbox: (images: LightboxImage[], initialIndex?: number) => void;
}

function resolvePair(raw: string | undefined): Pair {
  const up = (raw ?? '').toUpperCase().trim();
  if (PAIRS.includes(up as Pair)) return up as Pair;
  if (up.includes('XAU') || up.includes('GOLD')) return 'XAUUSD';
  if (up.includes('BTC')) return 'BTC';
  if (up.includes('EUR')) return 'EURUSD';
  if (up.includes('GBP')) return 'GBPUSD';
  return 'XAUUSD';
}

function formatClientErrorText(raw: string): string {
  const upper = raw.toUpperCase();
  if (
    upper.includes('LOAD FAILED') ||
    upper.includes('FAILED TO FETCH') ||
    upper.includes('NETWORKERROR') ||
    upper.includes('NETWORK ERROR')
  ) {
    return 'Connection interrupted before JK could reply. Check your connection and tap Retry.';
  }
  if (upper.includes('503') || upper.includes('UNAVAILABLE') || upper.includes('HIGH DEMAND')) {
    return 'JK is experiencing temporary high demand right now. Please tap Retry in a moment.';
  }
  if (upper.includes('429') || upper.includes('RESOURCE_EXHAUSTED')) {
    return 'AI rate limit reached momentarily. Please wait a few seconds and tap Retry.';
  }
  return raw;
}

export const JKAssistantView: React.FC<JKAssistantViewProps> = ({
  messages,
  onSetMessages,
  riskSettings,
  onCopySetupToLog,
  onOpenLightbox,
}) => {
  const [input, setInput] = useState('');
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageToDataUrl(file, 1200, 275000);
      setPendingImage(dataUrl);
    } catch (err) {
      console.error('Chart upload error:', err);
    }
  };

  const sendMessages = async (historyToSend: JKMessage[]) => {
    setLoading(true);

    try {
      const validHistory = historyToSend
        .filter((m) => !m.isError && (m.role === 'user' || Boolean(m.analysis)))
        .slice(-10);
      let lastImageIdx = -1;
      for (let i = validHistory.length - 1; i >= 0; i--) {
        if (validHistory[i].imageDataUrl) {
          lastImageIdx = i;
          break;
        }
      }
      const payloadMessages = validHistory.map((m, idx) => ({
        role: m.role,
        text:
          m.role === 'model' && m.analysis
            ? `${m.analysis.bias}\nStructure: ${m.analysis.marketStructure}\nZones: ${m.analysis.orderBlocksAndFvgs}\nLiquidity: ${m.analysis.liquidity}\nPlan: ${m.analysis.tradePlan.summary}`
            : m.text,
        imageDataUrl: idx === lastImageIdx ? m.imageDataUrl : undefined,
      }));

      const resp = await fetch('/api/jk/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: payloadMessages,
          accountBalance: riskSettings.accountBalance,
          defaultRiskPercent: riskSettings.defaultRiskPercent,
        }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Unable to reach JK right now. Please tap Retry.');
      }

      const analysis = data.analysis as JKAnalysis;
      const modelMsg: JKMessage = {
        id: `m_${Date.now()}`,
        role: 'model',
        text: analysis.replyText || analysis.bias,
        analysis,
        createdAt: Date.now(),
      };
      onSetMessages((prev) => [...prev, modelMsg]);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Unable to reach JK Assistant.';
      const errMsg: JKMessage = {
        id: `e_${Date.now()}`,
        role: 'model',
        text: formatClientErrorText(rawMsg),
        isError: true,
        createdAt: Date.now(),
      };
      onSetMessages((prev) => [...prev, errMsg]);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && !pendingImage) || loading) return;

    const userMsg: JKMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed || 'Analyze this chart using Smart Money Concepts.',
      imageDataUrl: pendingImage || undefined,
      createdAt: Date.now(),
    };

    const nextHistory = [...messages.filter((m) => !m.isError), userMsg];
    onSetMessages(nextHistory);
    setInput('');
    setPendingImage(null);
    await sendMessages(nextHistory);
  };

  const handleRetry = async (errorId: string) => {
    if (loading) return;
    const idx = messages.findIndex((m) => m.id === errorId);
    const cleaned = idx >= 0 ? messages.slice(0, idx) : messages.filter((m) => !m.isError);
    onSetMessages(cleaned);
    await sendMessages(cleaned);
  };

  const handleCopySetup = (analysis: JKAnalysis) => {
    const tp = analysis.tradePlan;
    const pair = resolvePair(analysis.pair);
    const direction: Direction = analysis.direction === 'SELL' ? 'SELL' : 'BUY';

    onCopySetupToLog({
      pair,
      direction,
      entryPrice: String(tp.entry ?? ''),
      stopLoss: String(tp.stopLoss ?? ''),
      takeProfit: String(tp.takeProfit ?? ''),
      setupTag: tp.setupTag || 'OB + FVG',
      notes: `${analysis.bias}: ${tp.summary}`,
    });
  };

  return (
    <div className="max-w-3xl mx-auto h-[calc(100dvh-3.5rem-4rem)] flex flex-col">
      {/* Slim Gemini-style Header */}
      <div className="px-4 h-12 border-b border-[#1E293B] bg-[#090D16]/85 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-display font-semibold text-sm text-slate-100 truncate">
            JK · SMC Chart Analyst
          </span>
        </div>

        <button
          type="button"
          onClick={() => onSetMessages([])}
          aria-label="New Chat"
          title="New Chat"
          className="min-w-[40px] min-h-[40px] -mr-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 flex items-center justify-center transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Spacious Full-Height Chat Stream */}
      <div className="flex-1 overflow-y-auto px-3 sm:px-5 py-4 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-10 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Sparkles className="w-6 h-6" />
            </div>
            <div className="space-y-1.5 max-w-sm">
              <h2 className="font-display font-bold text-base text-slate-100">
                Drop a chart or ask JK
              </h2>
              <p className="text-xs text-slate-400 leading-relaxed">
                Upload any chart or MT5 screenshot. JK auto-detects XAUUSD, BTC, EURUSD, or GBPUSD and maps Market Structure, Order Blocks/FVGs, Liquidity, and Entry/SL/TP levels.
              </p>
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl bg-[#111827] border border-[#1E293B] p-3 space-y-2">
                    {msg.imageDataUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenLightbox(
                            [{ src: msg.imageDataUrl!, label: 'Uploaded Chart Screenshot' }],
                            0
                          )
                        }
                        className="block w-full rounded-xl overflow-hidden border border-[#1E293B] hover:border-emerald-500/50 transition-colors cursor-pointer"
                      >
                        <img
                          src={msg.imageDataUrl}
                          alt="Chart upload"
                          referrerPolicy="no-referrer"
                          className="w-full max-h-56 object-cover"
                        />
                      </button>
                    )}
                    <p className="text-xs sm:text-sm text-slate-100 leading-relaxed whitespace-pre-wrap">
                      {msg.text}
                    </p>
                  </div>
                </div>
              );
            }

            const a = msg.analysis;
            if (!a) {
              return (
                <div key={msg.id} className="flex justify-start">
                  <div className="max-w-[92%] rounded-2xl bg-rose-500/12 border border-rose-500/30 p-3.5 flex items-center justify-between gap-3 text-xs text-rose-200">
                    <span>{msg.text}</span>
                    <button
                      type="button"
                      onClick={() => handleRetry(msg.id)}
                      disabled={loading}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-100 font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retry
                    </button>
                  </div>
                </div>
              );
            }

            const tp = a.tradePlan;
            const hasSetup =
              tp?.hasSetup &&
              tp.entry !== null &&
              tp.stopLoss !== null &&
              tp.takeProfit !== null &&
              tp.entry > 0 &&
              tp.stopLoss > 0 &&
              tp.takeProfit > 0;

            return (
              <div key={msg.id} className="flex justify-start">
                <div className="w-full max-w-[96%] rounded-2xl bg-[#111827] border border-[#1E293B] p-4 space-y-3.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    {a.pair !== 'GENERAL' && (
                      <span className="font-display font-bold text-sm text-slate-100">
                        {a.pair}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                        a.direction === 'BUY'
                          ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                          : a.direction === 'SELL'
                          ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      }`}
                    >
                      {a.direction}
                    </span>
                    <span className="text-xs font-medium text-emerald-300">{a.bias}</span>
                  </div>

                  {a.replyText && (
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {a.replyText}
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-[#090D16] border border-[#1E293B] p-3 space-y-1">
                      <p className="text-[11px] font-semibold text-emerald-400">
                        Market Structure
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {a.marketStructure}
                      </p>
                    </div>

                    <div className="rounded-xl bg-[#090D16] border border-[#1E293B] p-3 space-y-1">
                      <p className="text-[11px] font-semibold text-sky-400">
                        Order Blocks / FVGs / S&amp;D Zones
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {a.orderBlocksAndFvgs}
                      </p>
                    </div>

                    <div className="rounded-xl bg-[#090D16] border border-[#1E293B] p-3 space-y-1">
                      <p className="text-[11px] font-semibold text-amber-400">
                        Liquidity
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {a.liquidity}
                      </p>
                    </div>

                    <div className="rounded-xl bg-[#090D16] border border-[#1E293B] p-3 space-y-1">
                      <p className="text-[11px] font-semibold text-slate-200">
                        Entry / SL / TP &amp; Execution
                      </p>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {tp.summary}
                      </p>
                    </div>
                  </div>

                  {hasSetup && (() => {
                    const resolvedPair = resolvePair(a.pair);
                    return (
                    <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/30 p-3 space-y-3">
                      <div className="grid grid-cols-3 gap-2 text-xs">
                        <div>
                          <span className="text-[10px] text-slate-400">Entry</span>
                          <p className="font-mono-num font-bold text-slate-100 mt-0.5">
                            {formatPrice(resolvedPair, tp.entry!)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400">Stop Loss</span>
                          <p className="font-mono-num font-bold text-rose-300 mt-0.5">
                            {formatPrice(resolvedPair, tp.stopLoss!)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400">Take Profit</span>
                          <p className="font-mono-num font-bold text-emerald-300 mt-0.5">
                            {formatPrice(resolvedPair, tp.takeProfit!)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopySetup(a)}
                        className="w-full min-h-[42px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <ArrowRightCircle className="w-4 h-4" />
                        Copy Setup to Log Trade
                      </button>
                    </div>
                    );
                  })()}
                </div>
              </div>
            );
          })
        )}

        {loading && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-[#111827] border border-[#1E293B] px-4 py-3 flex items-center gap-2.5 text-xs text-slate-300">
              <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
              <span>JK is analyzing chart structure &amp; liquidity...</span>
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Minimal Gemini-style Bottom Composer */}
      <div className="px-3 sm:px-5 py-2.5 border-t border-[#1E293B] bg-[#090D16] shrink-0">
        {pendingImage && (
          <div className="mb-2 flex items-center gap-2">
            <div className="relative h-14 w-20 rounded-xl overflow-hidden border border-emerald-500/40">
              <img
                src={pendingImage}
                alt="Pending chart"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setPendingImage(null)}
                aria-label="Remove chart"
                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <span className="text-[11px] text-slate-400">Chart ready</span>
          </div>
        )}

        <form onSubmit={handleSend} className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleImagePick}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            aria-label="Upload chart image"
            title="Upload Chart Image"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-[#111827] hover:bg-slate-800 border border-[#1E293B] text-emerald-400 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ImagePlus className="w-5 h-5" />
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask JK or drop a chart..."
            className="flex-1 min-w-0 h-11 px-3.5 rounded-xl bg-[#111827] border border-[#1E293B] text-slate-100 placeholder:text-slate-500 text-sm focus:outline-none focus:border-emerald-500"
          />

          <button
            type="submit"
            disabled={loading || (!input.trim() && !pendingImage)}
            aria-label="Send"
            className="min-w-[44px] min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
