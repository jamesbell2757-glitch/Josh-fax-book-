import { useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from './firebase';
import type {
  AccountType,
  AppTab,
  DailyBiasNote,
  KillzoneSession,
  PlaybookModel,
  PrefillTradeSetup,
  RiskSettings,
  TradeEntry,
} from './types';
import {
  exportTradesToCsv,
  getEatTimeAndKillzone,
} from './utils/trading';
import {
  buildTradeFingerprint,
  type ImportedTradeDraft,
} from './utils/mt5Parser';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopHeader } from './components/TopHeader';
import { BottomNav } from './components/BottomNav';
import { SideDrawer, type DrawerSection } from './components/SideDrawer';
import { JournalView } from './components/JournalView';
import { LogTradeView } from './components/LogTradeView';
import { CalendarView } from './components/CalendarView';
import { ImageLightbox, type LightboxImage } from './components/ImageLightbox';

const LOCAL_TRADES_KEY = 'josh_fx_book_trades_v1';
const LOCAL_RISK_KEY = 'josh_fx_book_risk_v1';
const LOCAL_BIAS_KEY = 'josh_fx_book_bias_v1';
const LOCAL_PLAYBOOKS_KEY = 'josh_fx_book_playbooks_v1';
const LOCAL_ACCOUNT_MODE_KEY = 'josh_fx_book_account_mode_v1';
const LOCAL_OFFLINE_READY_KEY = 'josh_fx_book_offline_ready_v1';

function isOfflineFirestoreError(err: unknown): boolean {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '').toLowerCase()
      : '';
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('network-request-failed')
  );
}

async function runFirestoreMutation(
  promise: Promise<void>,
  opType: OperationType,
  path: string
): Promise<void> {
  const guarded = promise.catch((err) => {
    if (isOfflineFirestoreError(err)) return;
    handleFirestoreError(err, opType, path);
  });

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }

  await Promise.race([
    guarded,
    new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
  ]);
}

const DEFAULT_RISK: RiskSettings = {
  accountBalance: 10000,
  defaultRiskPercent: 1,
  maxDailyLossUsd: 300,
  maxTradesPerDay: 3,
  activeAccountType: 'LIVE',
};

const STARTER_PLAYBOOKS: Array<Omit<PlaybookModel, 'id' | 'userId' | 'createdAtMs'>> = [
  {
    name: 'London Sweep + CHoCH + OB/FVG',
    setupTag: 'Liquidity Sweep',
    sessionRule: 'London Killzone',
    minRR: '1:2.5',
    entryCriteria:
      '1. HTF 4H/1H directional bias aligned.\n2. Asian High or Low swept into HTF POI.\n3. Wait for M5/M15 CHoCH with displacement leaving an unmitigated FVG or OB.',
    riskRule: '1% risk · 50% partial at 1.5R + SL to BE',
  },
  {
    name: 'NY Continuation BOS + FVG',
    setupTag: 'OB + FVG',
    sessionRule: 'New York Killzone',
    minRR: '1:2',
    entryCriteria:
      '1. Confirm London set the daily High/Low.\n2. Wait for NY Open 15:00 EAT inducement sweep.\n3. Enter 50% equilibrium of unmitigated M15 FVG/OB after BOS.',
    riskRule: '1% risk · Full target at opposing session liquidity',
  },
  {
    name: 'Asian Range Liquidity Raid',
    setupTag: 'Asian Range Sweep',
    sessionRule: 'London Killzone',
    minRR: '1:3',
    entryCriteria:
      '1. Mark tight Asian High/Low (03:00–09:00 EAT).\n2. Wait for one-sided false breakout & strong rejection.\n3. Enter M5 Breaker/OB targeting opposite Asian Range liquidity.',
    riskRule: '0.5%–1% risk · Strict stop beyond sweep wick',
  },
];

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('journal');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerSection, setDrawerSection] = useState<DrawerSection>('menu');

  const [eatStatus, setEatStatus] = useState(() => getEatTimeAndKillzone());
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [accountMode, setAccountMode] = useState<AccountType>(() => {
    const saved = localStorage.getItem(LOCAL_ACCOUNT_MODE_KEY);
    return saved === 'PROP_FIRM' || saved === 'BACKTEST' ? saved : 'LIVE';
  });
  const [trades, setTrades] = useState<TradeEntry[]>(() =>
    readLocalJson<TradeEntry[]>(LOCAL_TRADES_KEY, [])
  );
  const [playbooks, setPlaybooks] = useState<PlaybookModel[]>(() => {
    const raw = localStorage.getItem(LOCAL_PLAYBOOKS_KEY);
    if (raw) {
      return readLocalJson<PlaybookModel[]>(LOCAL_PLAYBOOKS_KEY, []);
    }
    return STARTER_PLAYBOOKS.map((pb, idx) => ({
      ...pb,
      id: `pb_starter_${idx + 1}`,
      userId: 'local_guest',
      createdAtMs: Date.now() + idx,
    }));
  });
  const [riskSettings, setRiskSettings] = useState<RiskSettings>(() =>
    readLocalJson<RiskSettings>(LOCAL_RISK_KEY, DEFAULT_RISK)
  );
  const [dailyBias, setDailyBias] = useState<DailyBiasNote>(() =>
    readLocalJson<DailyBiasNote>(LOCAL_BIAS_KEY, {
      dateKey: getEatTimeAndKillzone().dateKey,
      bias: 'NEUTRAL',
      htfNotes: '',
      newsEvents: '',
    })
  );

  const [offlineReady, setOfflineReady] = useState<boolean>(() => {
    const saved = localStorage.getItem(LOCAL_OFFLINE_READY_KEY) === '1';
    const hasController =
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      Boolean(navigator.serviceWorker.controller);
    return saved || hasController;
  });
  const [offlineReadyToast, setOfflineReadyToast] = useState(false);
  const [prefillSetup, setPrefillSetup] = useState<PrefillTradeSetup | null>(null);
  const [logInitialDate, setLogInitialDate] = useState<string | null>(null);

  const [lightboxData, setLightboxData] = useState<{
    images: LightboxImage[];
    initialIndex: number;
  } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setEatStatus(getEatTimeAndKillzone());
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      testFirestoreConnection();
    };
    const handleOffline = () => setIsOnline(false);
    const handleOfflineReady = () => {
      setOfflineReady(true);
      localStorage.setItem(LOCAL_OFFLINE_READY_KEY, '1');
      setOfflineReadyToast(true);
      window.setTimeout(() => setOfflineReadyToast(false), 4500);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('joshfx-offline-ready', handleOfflineReady);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('joshfx-offline-ready', handleOfflineReady);
    };
  }, []);

  useEffect(() => {
    testFirestoreConnection();

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (
        nextUser &&
        nextUser.emailVerified &&
        (typeof navigator === 'undefined' || navigator.onLine)
      ) {
        const userRef = doc(db, 'users', nextUser.uid);
        try {
          const snap = await getDoc(userRef);
          const displayName = (nextUser.displayName || 'Trader').slice(0, 120);
          const email = (nextUser.email || 'trader@local').slice(0, 200);
          const photoURL = nextUser.photoURL ? nextUser.photoURL.slice(0, 1000) : undefined;

          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: nextUser.uid,
              displayName,
              email,
              ...(photoURL ? { photoURL } : {}),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(
              userRef,
              {
                displayName,
                email,
                ...(photoURL ? { photoURL } : {}),
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          }
        } catch (err) {
          if (!isOfflineFirestoreError(err)) {
            handleFirestoreError(err, OperationType.WRITE, `users/${nextUser.uid}`);
          }
        }
      }
    });

    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;

    const tradesPath = `users/${user.uid}/trades`;
    const tradesQuery = query(
      collection(db, tradesPath),
      where('userId', '==', user.uid)
    );

    const unsubTrades = onSnapshot(
      tradesQuery,
      (snapshot) => {
        const loaded: TradeEntry[] = snapshot.docs.map((d) => {
          const data = d.data();
          const createdAtMs =
            typeof data.createdAt?.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.now();
          return {
            id: d.id,
            userId: data.userId,
            accountType:
              data.accountType === 'PROP_FIRM' || data.accountType === 'BACKTEST'
                ? data.accountType
                : 'LIVE',
            pair: data.pair,
            direction: data.direction,
            session: data.session,
            entryPrice: data.entryPrice,
            stopLoss: data.stopLoss,
            takeProfit: data.takeProfit,
            lotSize: data.lotSize,
            riskPercent: data.riskPercent,
            pnlUsd: data.pnlUsd,
            rMultiple: data.rMultiple,
            outcome: data.outcome,
            partialCloseEnabled: Boolean(data.partialCloseEnabled),
            partialTp1Percent: data.partialTp1Percent,
            partialTp1R: data.partialTp1R,
            runnerStatus: data.runnerStatus,
            setupTag: data.setupTag,
            confluences: Array.isArray(data.confluences) ? data.confluences : [],
            mistakes: Array.isArray(data.mistakes) ? data.mistakes : [],
            grade: data.grade,
            mood:
              data.mood === 'Calm' || data.mood === 'Rushed' || data.mood === 'Angry'
                ? data.mood
                : undefined,
            followedPlan:
              typeof data.followedPlan === 'boolean' ? data.followedPlan : undefined,
            notes: data.notes,
            mt5Screenshot: data.mt5Screenshot,
            tvScreenshot: data.tvScreenshot,
            externalTicketId: data.externalTicketId,
            tradeDate: data.tradeDate,
            createdAtMs,
          };
        });
        loaded.sort((a, b) => b.tradeDate.localeCompare(a.tradeDate) || b.createdAtMs - a.createdAtMs);
        setTrades(loaded);
      },
      (error) => {
        if (isOfflineFirestoreError(error)) return;
        try {
          handleFirestoreError(error, OperationType.LIST, tradesPath);
        } catch (err) {
          console.warn('Trades sync error:', err);
        }
      }
    );

    const riskPath = `users/${user.uid}/settings/risk`;
    const unsubRisk = onSnapshot(
      doc(db, riskPath),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const savedMode =
            data.activeAccountType === 'PROP_FIRM' || data.activeAccountType === 'BACKTEST'
              ? data.activeAccountType
              : data.activeAccountType === 'LIVE'
              ? 'LIVE'
              : undefined;
          setRiskSettings({
            accountBalance: Number(data.accountBalance) || DEFAULT_RISK.accountBalance,
            defaultRiskPercent:
              Number(data.defaultRiskPercent) || DEFAULT_RISK.defaultRiskPercent,
            maxDailyLossUsd: Number.isFinite(Number(data.maxDailyLossUsd))
              ? Number(data.maxDailyLossUsd)
              : DEFAULT_RISK.maxDailyLossUsd,
            maxTradesPerDay:
              Number(data.maxTradesPerDay) || DEFAULT_RISK.maxTradesPerDay,
            activeAccountType: savedMode,
            weeklyFocus: typeof data.weeklyFocus === 'string' ? data.weeklyFocus : '',
          });
          if (savedMode) {
            setAccountMode(savedMode);
          }
        }
      },
      (error) => {
        if (isOfflineFirestoreError(error)) return;
        try {
          handleFirestoreError(error, OperationType.GET, riskPath);
        } catch (err) {
          console.warn('Risk settings sync error:', err);
        }
      }
    );

    const playbooksPath = `users/${user.uid}/playbooks`;
    const playbooksQuery = query(
      collection(db, playbooksPath),
      where('userId', '==', user.uid)
    );
    const unsubPlaybooks = onSnapshot(
      playbooksQuery,
      (snapshot) => {
        const loaded: PlaybookModel[] = snapshot.docs.map((d) => {
          const data = d.data();
          const createdAtMs =
            typeof data.createdAt?.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.now();
          return {
            id: d.id,
            userId: data.userId,
            name: data.name,
            setupTag: data.setupTag,
            sessionRule: data.sessionRule,
            minRR: data.minRR,
            entryCriteria: data.entryCriteria,
            riskRule: data.riskRule,
            createdAtMs,
          };
        });
        loaded.sort((a, b) => b.createdAtMs - a.createdAtMs);
        setPlaybooks(loaded);
      },
      (error) => {
        if (isOfflineFirestoreError(error)) return;
        try {
          handleFirestoreError(error, OperationType.LIST, playbooksPath);
        } catch (err) {
          console.warn('Playbooks sync error:', err);
        }
      }
    );

    const biasPath = `users/${user.uid}/dailyBias/${eatStatus.dateKey}`;
    const unsubBias = onSnapshot(
      doc(db, biasPath),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setDailyBias({
            dateKey: data.dateKey || eatStatus.dateKey,
            bias: data.bias || 'NEUTRAL',
            htfNotes: data.htfNotes || '',
            newsEvents: data.newsEvents || '',
          });
        } else {
          setDailyBias({
            dateKey: eatStatus.dateKey,
            bias: 'NEUTRAL',
            htfNotes: '',
            newsEvents: '',
          });
        }
      },
      (error) => {
        if (isOfflineFirestoreError(error)) return;
        try {
          handleFirestoreError(error, OperationType.GET, biasPath);
        } catch (err) {
          console.warn('Daily bias sync error:', err);
        }
      }
    );

    return () => {
      unsubTrades();
      unsubRisk();
      unsubPlaybooks();
      unsubBias();
    };
  }, [authReady, user, eatStatus.dateKey]);

  useEffect(() => {
    if (!user) {
      localStorage.setItem(LOCAL_TRADES_KEY, JSON.stringify(trades));
    }
  }, [trades, user]);

  useEffect(() => {
    if (!user) {
      localStorage.setItem(LOCAL_PLAYBOOKS_KEY, JSON.stringify(playbooks));
    }
  }, [playbooks, user]);

  useEffect(() => {
    localStorage.setItem(LOCAL_ACCOUNT_MODE_KEY, accountMode);
  }, [accountMode]);

  useEffect(() => {
    if (!user) {
      localStorage.setItem(LOCAL_RISK_KEY, JSON.stringify(riskSettings));
    }
  }, [riskSettings, user]);

  useEffect(() => {
    if (!user) {
      localStorage.setItem(LOCAL_BIAS_KEY, JSON.stringify(dailyBias));
    }
  }, [dailyBias, user]);

  const handleSignIn = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAuthError('You appear to be offline. Reconnect to sign in with Google.');
      return;
    }
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      if (code === 'auth/network-request-failed') {
        setAuthError(
          'Unable to reach Google Sign-In. Check your connection or disable tracker blockers for this tab, then try again.'
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Sign-in popup was blocked by your browser. Allow popups and tap Sign In again.');
      } else if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          host
            ? `Domain "${host}" is not authorized for Google Sign-In in Firebase. Add it under Authentication → Settings → Authorized domains, or continue in local offline mode.`
            : 'This domain is not authorized for Google Sign-In in Firebase. Add it under Authentication → Settings → Authorized domains, or continue in local offline mode.'
        );
      } else {
        setAuthError('Google Sign-In could not be completed. Please try again.');
      }
      console.warn('Google sign-in interrupted:', code || err);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await signOut(auth);
      setTrades(readLocalJson<TradeEntry[]>(LOCAL_TRADES_KEY, []));
      setRiskSettings(readLocalJson<RiskSettings>(LOCAL_RISK_KEY, DEFAULT_RISK));
      const localPbs = localStorage.getItem(LOCAL_PLAYBOOKS_KEY);
      setPlaybooks(
        localPbs
          ? readLocalJson<PlaybookModel[]>(LOCAL_PLAYBOOKS_KEY, [])
          : STARTER_PLAYBOOKS.map((pb, idx) => ({
              ...pb,
              id: `pb_starter_${idx + 1}`,
              userId: 'local_guest',
              createdAtMs: Date.now() + idx,
            }))
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSaveRiskSettings = async (next: RiskSettings) => {
    const merged: RiskSettings = {
      ...next,
      activeAccountType: next.activeAccountType ?? accountMode,
      weeklyFocus: next.weeklyFocus ?? riskSettings.weeklyFocus ?? '',
    };
    setRiskSettings(merged);
    if (!user) return;
    const riskPath = `users/${user.uid}/settings/risk`;
    await runFirestoreMutation(
      setDoc(doc(db, riskPath), {
        userId: user.uid,
        accountBalance: Number(merged.accountBalance),
        defaultRiskPercent: Number(merged.defaultRiskPercent),
        maxDailyLossUsd: Number(merged.maxDailyLossUsd),
        maxTradesPerDay: Math.max(1, Math.round(merged.maxTradesPerDay)),
        activeAccountType: merged.activeAccountType,
        ...(merged.weeklyFocus ? { weeklyFocus: merged.weeklyFocus.slice(0, 300) } : { weeklyFocus: '' }),
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      riskPath
    );
  };

  const handleSaveWeeklyFocus = async (weeklyFocus: string) => {
    const trimmed = weeklyFocus.slice(0, 300);
    const updated: RiskSettings = { ...riskSettings, weeklyFocus: trimmed };
    setRiskSettings(updated);
    if (!user) return;
    const riskPath = `users/${user.uid}/settings/risk`;
    await runFirestoreMutation(
      setDoc(doc(db, riskPath), {
        userId: user.uid,
        accountBalance: Number(updated.accountBalance),
        defaultRiskPercent: Number(updated.defaultRiskPercent),
        maxDailyLossUsd: Number(updated.maxDailyLossUsd),
        maxTradesPerDay: Math.max(1, Math.round(updated.maxTradesPerDay)),
        activeAccountType: updated.activeAccountType ?? accountMode,
        weeklyFocus: trimmed,
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      riskPath
    );
  };

  const handleChangeAccountMode = async (mode: AccountType) => {
    setAccountMode(mode);
    const updated: RiskSettings = { ...riskSettings, activeAccountType: mode };
    setRiskSettings(updated);
    if (!user) return;
    const riskPath = `users/${user.uid}/settings/risk`;
    await runFirestoreMutation(
      setDoc(doc(db, riskPath), {
        userId: user.uid,
        accountBalance: Number(updated.accountBalance),
        defaultRiskPercent: Number(updated.defaultRiskPercent),
        maxDailyLossUsd: Number(updated.maxDailyLossUsd),
        maxTradesPerDay: Math.max(1, Math.round(updated.maxTradesPerDay)),
        activeAccountType: mode,
        weeklyFocus: (updated.weeklyFocus ?? '').slice(0, 300),
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      riskPath
    );
  };

  const handleSaveDailyBias = async (note: DailyBiasNote) => {
    setDailyBias(note);
    if (!user) return;
    const biasPath = `users/${user.uid}/dailyBias/${note.dateKey}`;
    await runFirestoreMutation(
      setDoc(doc(db, biasPath), {
        userId: user.uid,
        dateKey: note.dateKey,
        bias: note.bias,
        htfNotes: note.htfNotes.slice(0, 1500),
        newsEvents: note.newsEvents.slice(0, 1000),
        updatedAt: serverTimestamp(),
      }),
      OperationType.WRITE,
      biasPath
    );
  };

  const handleSaveTrade = async (
    draft: Omit<TradeEntry, 'id' | 'userId' | 'createdAtMs'>
  ) => {
    const tradeId = `tr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    if (!user) {
      const localEntry: TradeEntry = {
        ...draft,
        id: tradeId,
        userId: 'local_guest',
        createdAtMs: Date.now(),
      };
      setTrades((prev) => [localEntry, ...prev]);
      return;
    }

    const docPath = `users/${user.uid}/trades/${tradeId}`;
    const cleanMistakes = Array.isArray(draft.mistakes)
      ? draft.mistakes.slice(0, 7).map((m) => String(m).slice(0, 40))
      : [];
    const payload: Record<string, unknown> = {
      id: tradeId,
      userId: user.uid,
      accountType: draft.accountType ?? accountMode,
      pair: draft.pair,
      direction: draft.direction,
      session: draft.session,
      entryPrice: Number(draft.entryPrice),
      stopLoss: Number(draft.stopLoss),
      takeProfit: Number(draft.takeProfit),
      lotSize: Number(draft.lotSize),
      riskPercent: Number(draft.riskPercent),
      pnlUsd: Number(draft.pnlUsd),
      rMultiple: Number(draft.rMultiple),
      outcome: draft.outcome,
      partialCloseEnabled: Boolean(draft.partialCloseEnabled),
      setupTag: draft.setupTag.slice(0, 60),
      confluences: draft.confluences.slice(0, 5),
      ...(cleanMistakes.length > 0 ? { mistakes: cleanMistakes } : {}),
      grade: draft.grade,
      ...(draft.mood ? { mood: draft.mood } : {}),
      ...(typeof draft.followedPlan === 'boolean'
        ? { followedPlan: draft.followedPlan }
        : {}),
      tradeDate: draft.tradeDate,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (draft.partialCloseEnabled) {
      payload.partialTp1Percent = Number(draft.partialTp1Percent ?? 50);
      payload.partialTp1R = Number(draft.partialTp1R ?? 1.5);
      payload.runnerStatus = draft.runnerStatus ?? 'BE';
    }
    if (draft.notes) {
      payload.notes = draft.notes.slice(0, 2000);
    }
    if (draft.mt5Screenshot && draft.mt5Screenshot.length <= 300000) {
      payload.mt5Screenshot = draft.mt5Screenshot;
    }
    if (draft.tvScreenshot && draft.tvScreenshot.length <= 300000) {
      payload.tvScreenshot = draft.tvScreenshot;
    }
    if (draft.externalTicketId) {
      payload.externalTicketId = draft.externalTicketId.slice(0, 80);
    }

    await runFirestoreMutation(
      setDoc(doc(db, docPath), payload),
      OperationType.CREATE,
      docPath
    );
  };

  const handleImportTrades = async (
    drafts: ImportedTradeDraft[]
  ): Promise<{ imported: number; skippedDuplicates: number }> => {
    if (drafts.length === 0) return { imported: 0, skippedDuplicates: 0 };

    const existingTickets = new Set<string>();
    const existingSignatures = new Set<string>();
    for (const t of trades) {
      if ((t.accountType ?? 'LIVE') !== accountMode) continue;
      if (t.externalTicketId) existingTickets.add(t.externalTicketId);
      existingSignatures.add(buildTradeFingerprint(t));
    }

    const uniqueDrafts: ImportedTradeDraft[] = [];
    let extraSkipped = 0;

    for (const d of drafts) {
      const sig = buildTradeFingerprint(d);
      if (
        (d.externalTicketId && existingTickets.has(d.externalTicketId)) ||
        existingSignatures.has(sig)
      ) {
        extraSkipped += 1;
        continue;
      }
      if (d.externalTicketId) existingTickets.add(d.externalTicketId);
      existingSignatures.add(sig);
      uniqueDrafts.push(d);
    }

    if (uniqueDrafts.length === 0) {
      return { imported: 0, skippedDuplicates: extraSkipped };
    }

    if (!user) {
      const baseMs = Date.now();
      const newEntries: TradeEntry[] = uniqueDrafts.map((draft, idx) => ({
        ...draft,
        id: `tr_${baseMs}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        userId: 'local_guest',
        createdAtMs: baseMs + idx,
      }));
      setTrades((prev) =>
        [...newEntries, ...prev].sort(
          (a, b) => b.tradeDate.localeCompare(a.tradeDate) || b.createdAtMs - a.createdAtMs
        )
      );
      return { imported: newEntries.length, skippedDuplicates: extraSkipped };
    }

    const tradesPath = `users/${user.uid}/trades`;
    const CHUNK_SIZE = 400;
    const baseMs = Date.now();

    for (let start = 0; start < uniqueDrafts.length; start += CHUNK_SIZE) {
      const chunk = uniqueDrafts.slice(start, start + CHUNK_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((draft, offset) => {
        const tradeId = `tr_${baseMs}_${start + offset}_${Math.random().toString(36).slice(2, 6)}`;
        const payload: Record<string, unknown> = {
          id: tradeId,
          userId: user.uid,
          accountType: draft.accountType ?? accountMode,
          pair: draft.pair.slice(0, 20),
          direction: draft.direction,
          session: draft.session,
          entryPrice: Number(draft.entryPrice),
          stopLoss: Number(draft.stopLoss),
          takeProfit: Number(draft.takeProfit),
          lotSize: Number(draft.lotSize),
          riskPercent: Number(draft.riskPercent),
          pnlUsd: Number(draft.pnlUsd),
          rMultiple: Number(draft.rMultiple),
          outcome: draft.outcome,
          partialCloseEnabled: false,
          setupTag: draft.setupTag.slice(0, 60),
          confluences: draft.confluences.slice(0, 5),
          grade: draft.grade,
          tradeDate: draft.tradeDate,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (draft.notes) {
          payload.notes = draft.notes.slice(0, 2000);
        }
        if (draft.externalTicketId) {
          payload.externalTicketId = draft.externalTicketId.slice(0, 80);
        }
        batch.set(doc(db, `${tradesPath}/${tradeId}`), payload);
      });
      await runFirestoreMutation(batch.commit(), OperationType.CREATE, tradesPath);
    }

    return { imported: uniqueDrafts.length, skippedDuplicates: extraSkipped };
  };

  const handleDeleteTrade = async (tradeId: string) => {
    if (!user) {
      setTrades((prev) => prev.filter((t) => t.id !== tradeId));
      return;
    }
    const docPath = `users/${user.uid}/trades/${tradeId}`;
    await runFirestoreMutation(
      deleteDoc(doc(db, docPath)),
      OperationType.DELETE,
      docPath
    );
  };

  const handleAttachScreenshot = async (
    tradeId: string,
    dataUrl: string,
    slot: 'mt5' | 'tv' = 'mt5'
  ) => {
    if (dataUrl.length > 300000) return;
    const fieldName = slot === 'tv' ? 'tvScreenshot' : 'mt5Screenshot';
    if (!user) {
      setTrades((prev) =>
        prev.map((t) =>
          t.id === tradeId
            ? {
                ...t,
                [fieldName]: dataUrl,
              }
            : t
        )
      );
      return;
    }
    const docPath = `users/${user.uid}/trades/${tradeId}`;
    await runFirestoreMutation(
      updateDoc(doc(db, docPath), {
        [fieldName]: dataUrl,
        updatedAt: serverTimestamp(),
      }),
      OperationType.UPDATE,
      docPath
    );
  };

  const accountTrades = useMemo(
    () => trades.filter((t) => (t.accountType ?? 'LIVE') === accountMode),
    [trades, accountMode]
  );

  const todayTrades = useMemo(
    () => accountTrades.filter((t) => t.tradeDate === eatStatus.dateKey),
    [accountTrades, eatStatus.dateKey]
  );

  const handleClearTrades = async () => {
    if (!user) {
      setTrades((prev) => prev.filter((t) => (t.accountType ?? 'LIVE') !== accountMode));
      return;
    }
    const tradesPath = `users/${user.uid}/trades`;
    const batch = writeBatch(db);
    for (const t of accountTrades) {
      batch.delete(doc(db, `${tradesPath}/${t.id}`));
    }
    await runFirestoreMutation(batch.commit(), OperationType.DELETE, tradesPath);
  };

  const handleSavePlaybook = async (
    draft: Omit<PlaybookModel, 'id' | 'userId' | 'createdAtMs'>
  ) => {
    const playbookId = `pb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (!user) {
      const localEntry: PlaybookModel = {
        ...draft,
        id: playbookId,
        userId: 'local_guest',
        createdAtMs: Date.now(),
      };
      setPlaybooks((prev) => [localEntry, ...prev]);
      return;
    }

    const docPath = `users/${user.uid}/playbooks/${playbookId}`;
    const payload: Record<string, unknown> = {
      id: playbookId,
      userId: user.uid,
      name: draft.name.slice(0, 80),
      setupTag: draft.setupTag.slice(0, 60),
      sessionRule: draft.sessionRule.slice(0, 80),
      minRR: draft.minRR.slice(0, 20),
      entryCriteria: draft.entryCriteria.slice(0, 600),
      ...(draft.riskRule ? { riskRule: draft.riskRule.slice(0, 200) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await runFirestoreMutation(
      setDoc(doc(db, docPath), payload),
      OperationType.CREATE,
      docPath
    );
  };

  const handleDeletePlaybook = async (playbookId: string) => {
    if (!user) {
      setPlaybooks((prev) => prev.filter((p) => p.id !== playbookId));
      return;
    }
    const docPath = `users/${user.uid}/playbooks/${playbookId}`;
    await runFirestoreMutation(
      deleteDoc(doc(db, docPath)),
      OperationType.DELETE,
      docPath
    );
  };

  const handleSeedStarterPlaybooks = async () => {
    if (!user) {
      const seeded: PlaybookModel[] = STARTER_PLAYBOOKS.map((pb, idx) => ({
        ...pb,
        id: `pb_${Date.now()}_${idx}`,
        userId: 'local_guest',
        createdAtMs: Date.now() + idx,
      }));
      setPlaybooks((prev) => [...seeded, ...prev]);
      return;
    }

    const path = `users/${user.uid}/playbooks`;
    const batch = writeBatch(db);
    STARTER_PLAYBOOKS.forEach((pb, idx) => {
      const id = `pb_${Date.now()}_${idx}`;
      batch.set(doc(db, `${path}/${id}`), {
        id,
        userId: user.uid,
        name: pb.name,
        setupTag: pb.setupTag,
        sessionRule: pb.sessionRule,
        minRR: pb.minRR,
        entryCriteria: pb.entryCriteria,
        ...(pb.riskRule ? { riskRule: pb.riskRule } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await runFirestoreMutation(batch.commit(), OperationType.CREATE, path);
  };

  const handleUsePlaybookModel = (model: PlaybookModel) => {
    const inferredSession: KillzoneSession | undefined =
      model.sessionRule === 'Asian' ||
      model.sessionRule === 'London Killzone' ||
      model.sessionRule === 'New York Killzone' ||
      model.sessionRule === 'Off-Session'
        ? (model.sessionRule as KillzoneSession)
        : undefined;

    setPrefillSetup({
      setupTag: model.setupTag,
      session: inferredSession,
      notes: `${model.name} (Min ${model.minRR})`,
    });
    setActiveTab('log');
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#090D16] text-slate-100 flex flex-col">
        <TopHeader
          user={user}
          eatStatus={eatStatus}
          onOpenDrawer={() => {
            setDrawerSection('menu');
            setDrawerOpen(true);
          }}
          onAvatarClick={() => {
            if (!user) {
              handleSignIn();
            } else {
              setDrawerSection('menu');
              setDrawerOpen(true);
            }
          }}
        />

        {!isOnline && (
          <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-1.5 text-center text-xs text-amber-200">
            Offline Mode — Journal, Log Trade, Calculator &amp; Calendar active; changes sync when back online
          </div>
        )}

        {offlineReadyToast && (
          <div className="bg-emerald-500/15 border-b border-emerald-500/30 px-4 py-1.5 flex items-center justify-center gap-3 text-xs text-emerald-200">
            <span>App cached and ready for offline use.</span>
            <button
              type="button"
              onClick={() => setOfflineReadyToast(false)}
              className="text-emerald-300 hover:text-white font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {authError && !drawerOpen && (
          <div className="bg-rose-500/15 border-b border-rose-500/30 px-4 py-2 flex items-center justify-between gap-3 text-xs text-rose-200">
            <span className="max-w-6xl mx-auto flex-1 break-words">{authError}</span>
            <button
              type="button"
              onClick={() => setAuthError(null)}
              className="text-rose-300 hover:text-white font-semibold shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1">
          {activeTab === 'journal' && (
            <JournalView
              accountMode={accountMode}
              trades={accountTrades}
              riskSettings={riskSettings}
              dailyBias={dailyBias}
              onSaveWeeklyFocus={handleSaveWeeklyFocus}
              onSaveDailyBias={handleSaveDailyBias}
              onDeleteTrade={handleDeleteTrade}
              onAttachScreenshot={handleAttachScreenshot}
              onOpenLightbox={(images, initialIndex = 0) =>
                setLightboxData({ images, initialIndex })
              }
              onGoToLogTrade={() => setActiveTab('log')}
            />
          )}

          {activeTab === 'log' && (
            <LogTradeView
              accountMode={accountMode}
              onChangeAccountMode={handleChangeAccountMode}
              eatStatus={eatStatus}
              riskSettings={riskSettings}
              trades={accountTrades}
              todayTrades={todayTrades}
              prefill={prefillSetup}
              initialDate={logInitialDate}
              onClearPrefill={() => setPrefillSetup(null)}
              onSaveTrade={handleSaveTrade}
              onImportTrades={handleImportTrades}
              onOpenLightbox={(images, initialIndex = 0) =>
                setLightboxData({ images, initialIndex })
              }
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarView
              accountMode={accountMode}
              trades={accountTrades}
              onDeleteTrade={handleDeleteTrade}
              onAttachScreenshot={handleAttachScreenshot}
              onOpenLightbox={(images, initialIndex = 0) =>
                setLightboxData({ images, initialIndex })
              }
              onGoToLogTrade={(dateKey) => {
                setLogInitialDate(dateKey || null);
                setActiveTab('log');
              }}
            />
          )}
        </main>

        <BottomNav activeTab={activeTab} onSelectTab={setActiveTab} />

        <SideDrawer
          isOpen={drawerOpen}
          initialSection={drawerSection}
          onClose={() => setDrawerOpen(false)}
          user={user}
          authLoading={authLoading}
          authError={authError}
          onClearAuthError={() => setAuthError(null)}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          accountMode={accountMode}
          onChangeAccountMode={handleChangeAccountMode}
          riskSettings={riskSettings}
          onSaveRiskSettings={handleSaveRiskSettings}
          trades={accountTrades}
          todayTrades={todayTrades}
          playbooks={playbooks}
          onSavePlaybook={handleSavePlaybook}
          onDeletePlaybook={handleDeletePlaybook}
          onSeedStarterPlaybooks={handleSeedStarterPlaybooks}
          onUsePlaybookModel={handleUsePlaybookModel}
          onExportCsv={() => exportTradesToCsv(accountTrades)}
          onClearTrades={handleClearTrades}
          isOnline={isOnline}
          offlineReady={offlineReady}
        />

        {lightboxData && (
          <ImageLightbox
            images={lightboxData.images}
            initialIndex={lightboxData.initialIndex}
            onClose={() => setLightboxData(null)}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}
