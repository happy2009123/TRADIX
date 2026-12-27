import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, Maximize, Minimize, PanelLeft, X } from 'lucide-react';
import {
  ChartCustomSettings,
  ChartLayoutMode,
  ChartPaneState,
  ChartTemplate,
  ChartType,
  DataSourceMode,
  DrawingObject,
  DrawingPoint,
  DrawingTool,
  IndicatorConfig,
  OHLCVBar,
  PaperAccount,
  PaperTrade,
  PriceAlert,
  SavedWorkspaceLayout,
  ThemeMode,
  ThemeTokens,
  Timeframe,
  UserProfilePrefs,
  WatchlistGroup,
} from './types/market';
import {
  applyThemeToDocument,
  DEFAULT_CHART_CUSTOM_SETTINGS,
  getEffectiveThemeTokens,
  INDICATOR_DEFAULT_PALETTE,
} from './theme/themePresets';
import {
  buildWorkspaceBackupJson,
  createDefaultPanes,
  DEFAULT_PAPER_ACCOUNT,
  DEFAULT_PROFILE,
  DEFAULT_WATCHLISTS,
  ensureMinimumPanes,
  getInitialAppState,
  parseWorkspaceBackupJson,
  type PersistedAppState,
  saveToStorage,
} from './utils/storage';
import { formatPrice, getInstrumentBySymbol, isLikelyYahooSymbol } from './data/instruments';
import { marketAdapter } from './data/marketAdapter';
import {
  auth,
  getAuthProviderKind,
  onAuthStateChanged,
  registerWithEmailAccount,
  reloadCurrentUser,
  resendVerificationEmail,
  sendPasswordReset,
  signInWithEmailAccount,
  signInWithGoogleAccount,
  signInWithGoogleRedirectFallback,
  signOutAccount,
  type User,
} from './firebase';
import {
  clearClientSessionId,
  clearCloudPaperTrades,
  ensureCloudWorkspaceBootstrapped,
  getOrCreateClientSessionId,
  markUserSessionStatus,
  recordUserLoginSession,
  saveCloudWorkspaceDoc,
  subscribeCloudWorkspace,
  subscribeUserSessions,
  syncAlertsDiffToCloud,
  syncDrawingsDiffToCloud,
  syncPaperTradesDiffToCloud,
  touchWorkspaceLoginMetadata,
  type UserSessionRecord,
} from './utils/cloudSync';
import {
  deleteAlertWebhook,
  dispatchAlertWebhook,
  loadAlertWebhooks,
  loadPendingOrders,
  type PendingPaperOrder,
  saveAlertWebhook,
  savePendingOrders,
  shouldTriggerPendingOrder,
} from './utils/pendingOrders';
import { TopNav } from './components/TopNav';
import { LeftDrawingToolbar } from './components/LeftDrawingToolbar';
import { ChartPane, DateRangeCommand } from './components/ChartPane';
import { RightWatchlistSidebar } from './components/RightWatchlistSidebar';
import { BottomPanel } from './components/BottomPanel';
import { MobileWorkspace } from './components/MobileWorkspace';
import { LoginScreen } from './components/LoginScreen';
import { BrandMark } from './components/BrandMark';
import {
  AlertsModal,
  CompareModal,
  IndicatorModal,
  ProfileModal,
  SettingsModal,
  SymbolSearchModal,
  TemplatesModal,
  TextAnnotationModal,
} from './components/Modals';
import { PaperTradingModal } from './components/PaperTradingModal';
import { MT5BrokerModal } from './components/MT5BrokerModal';
import type { Mt5AccountOverview } from './types/mt5';
import {
  EMPTY_MT5_OVERVIEW,
  fetchMt5AccountOverview,
  normalizeMt5BaseSymbol,
} from './utils/mt5Client';
import {
  syncMt5AccountProfileToFirestore,
  syncMt5ExecutionsToFirestore,
} from './utils/mt5FirestoreSync';
import { BacktestModal } from './components/BacktestModal';
import { ScriptEditorModal } from './components/ScriptEditorModal';
import { IndicatorSettingsModal } from './components/IndicatorSettingsModal';
import { TraderLayoutModal } from './components/TraderLayoutModal';
import { DrawingSettingsModal } from './components/DrawingSettingsModal';
import { WelcomePopupModal } from './components/WelcomePopupModal';
import { OrderBookPanel } from './components/OrderBookPanel';
import { FloatingAnnouncement } from './components/FloatingAnnouncement';
import {
  WinterEffectsLayer,
  type WinterEffectMode,
  loadWinterEffectMode,
  saveWinterEffectMode,
} from './components/WinterEffectsLayer';
import { playAlertChime } from './utils/alertAudio';
import { readSetupFromLocationHash } from './utils/shareSetup';
import {
  applyStyleToAllTools,
  getSavedToolStyle,
  resolveToolStyleDefaults,
  saveToolStyleDefault,
  subscribeToolStyleDefaults,
} from './utils/drawingToolStyles';
import {
  checkIsUserAdmin,
  DEFAULT_PLATFORM_CONFIG,
  fetchPlatformConfig,
  type AdminPlatformConfig,
} from './utils/adminService';

const AdminPage = lazy(() =>
  import('./components/AdminPage').then((mod) => ({ default: mod.AdminPage }))
);

type ActiveModal =
  | null
  | 'symbol'
  | 'indicators'
  | 'script'
  | 'compare'
  | 'alerts'
  | 'paper'
  | 'mt5'
  | 'backtest'
  | 'settings'
  | 'templates'
  | 'layouts'
  | 'profile';

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return true;
    return window.matchMedia('(min-width: 768px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

export default function App() {
  const initial = useMemo(() => getInitialAppState(), []);
  const isDesktop = useIsDesktop();

  // Theme & Chart Customization State
  const [themeMode, setThemeMode] = useState<ThemeMode>(initial.themeMode);
  const [customThemeOverrides, setCustomThemeOverrides] = useState<
    Partial<Record<'light' | 'dark', Partial<ThemeTokens>>>
  >(initial.customThemeOverrides);
  const [systemTick, setSystemTick] = useState(0);
  const [chartSettings, setChartSettings] = useState<ChartCustomSettings>(initial.chartSettings);
  const [winterMode, setWinterMode] = useState<WinterEffectMode>(() => loadWinterEffectMode());
  const handleChangeWinterMode = useCallback((mode: WinterEffectMode) => {
    setWinterMode(mode);
    saveWinterEffectMode(mode);
  }, []);

  // Workspace Layout & Chart Panes
  const [layoutMode, setLayoutMode] = useState<ChartLayoutMode>(initial.layoutMode);
  const [panes, setPanes] = useState<ChartPaneState[]>(initial.panes);
  const [activePaneId, setActivePaneId] = useState<string>(initial.activePaneId);
  const [fullscreenPaneId, setFullscreenPaneId] = useState<string | null>(null);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState<boolean>(false);
  const [fullviewShowTools, setFullviewShowTools] = useState<boolean>(false);
  const wasBrowserFsRef = useRef<boolean>(false);

  // Watchlists & Drawings
  const [watchlists, setWatchlists] = useState<WatchlistGroup[]>(initial.watchlists);
  const [activeWatchlistId, setActiveWatchlistId] = useState<string>(initial.activeWatchlistId);
  const [recentSymbols, setRecentSymbols] = useState<string[]>(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.localStorage.getItem('meridian_recent_symbols') : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(0, 8);
      }
    } catch {
      // ignore
    }
    return Array.from(
      new Set([
        initial.panes[0]?.symbol || 'BTC',
        ...(initial.watchlists[0]?.symbols || ['BTC', 'ETH', 'SOL', 'XRP']),
      ])
    ).slice(0, 6);
  });
  const [drawings, setDrawings] = useState<DrawingObject[]>(initial.drawings);
  const [undoStack, setUndoStack] = useState<DrawingObject[][]>([]);
  const [redoStack, setRedoStack] = useState<DrawingObject[][]>([]);

  // Templates, Saved Layouts, Alerts & Profile
  const [templates, setTemplates] = useState<ChartTemplate[]>(initial.templates);
  const [savedLayouts, setSavedLayouts] = useState<SavedWorkspaceLayout[]>(initial.savedLayouts);
  const [alerts, setAlerts] = useState<PriceAlert[]>(initial.alerts);
  const [paperAccount, setPaperAccount] = useState<PaperAccount>(initial.paperAccount);
  const [pendingOrders, setPendingOrders] = useState<PendingPaperOrder[]>(() => loadPendingOrders());
  const pendingOrdersRef = useRef<PendingPaperOrder[]>(pendingOrders);
  pendingOrdersRef.current = pendingOrders;
  useEffect(() => {
    savePendingOrders(pendingOrders);
  }, [pendingOrders]);
  const [syncedCrosshair, setSyncedCrosshair] = useState<{
    sourcePaneId: string;
    time: number | null;
  } | null>(null);
  const [profile, setProfile] = useState<UserProfilePrefs>(initial.profile);
  const [showWelcomePopup, setShowWelcomePopup] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.sessionStorage.getItem('meridian_welcomed') !== '1';
    } catch {
      return true;
    }
  });
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [guestMode, setGuestMode] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.sessionStorage.getItem('meridian_guest_mode') === '1';
    } catch {
      return false;
    }
  });
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authRevision, setAuthRevision] = useState<number>(0);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [userSessions, setUserSessions] = useState<UserSessionRecord[]>([]);
  const activeSessionIdRef = useRef<string | null>(null);
  activeSessionIdRef.current = activeSessionId;
  const revokingSignOutRef = useRef<boolean>(false);
  const [cloudBootstrappedUid, setCloudBootstrappedUid] = useState<string | null>(null);
  const [cloudSyncing, setCloudSyncing] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [showAdminPage, setShowAdminPage] = useState<boolean>(() => {
    try {
      if (typeof window === 'undefined') return false;
      return window.location.hash === '#admin' || window.location.pathname === '/admin';
    } catch {
      return false;
    }
  });
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [checkingAdmin, setCheckingAdmin] = useState<boolean>(false);
  const [platformConfig, setPlatformConfig] = useState<AdminPlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [bannerDismissed, setBannerDismissed] = useState<boolean>(false);
  const [toast, setToast] = useState<{ id: number; title: string; detail?: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const lastSyncedWorkspaceJsonRef = useRef<string>('');
  const lastCloudDrawingsRef = useRef<DrawingObject[]>(initial.drawings);
  const drawingsSaveTimerRef = useRef<number | null>(null);
  const lastCloudAlertsRef = useRef<PriceAlert[]>(initial.alerts);
  const lastCloudTradesRef = useRef<PaperTrade[]>(initial.paperAccount.trades);
  const workspaceSaveTimerRef = useRef<number | null>(null);
  const lastCatchUpAtRef = useRef<number>(0);
  const baseTitleRef = useRef<string>(
    typeof document !== 'undefined' ? document.title || 'Meridian Chart' : 'Meridian Chart'
  );
  const unreadAlertsRef = useRef<number>(0);

  // Restore shared chart setup from URL hash (#setup=...) once on mount
  useEffect(() => {
    const shared = readSetupFromLocationHash();
    if (!shared) return;
    setPanes((prev) =>
      prev.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              symbol: shared.symbol,
              timeframe: shared.timeframe,
              chartType: shared.chartType,
              indicators: shared.indicators,
            }
          : p
      )
    );
    try {
      const cleanUrl = window.location.pathname + window.location.search;
      window.history.replaceState(null, '', cleanUrl);
    } catch {
      // Ignore history errors in restricted iframes
    }
    showToast(
      `Loaded shared setup: ${shared.symbol} · ${shared.timeframe}`,
      shared.note || `${shared.indicators.length} indicator${shared.indicators.length === 1 ? '' : 's'} applied`
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clear unread alert count in browser tab title when returning to tab
  useEffect(() => {
    const onFocus = () => {
      unreadAlertsRef.current = 0;
      if (typeof document !== 'undefined') document.title = baseTitleRef.current;
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);

  // Interactive Tool & Modal State
  const [activeTool, setActiveTool] = useState<DrawingTool>('cursor');
  const [drawingColor, setDrawingColor] = useState<string>('#c2410c');
  const [drawingLineWidth, setDrawingLineWidth] = useState<number>(1.75);
  const [drawingLineStyle, setDrawingLineStyle] = useState<'solid' | 'dashed' | 'dotted'>('solid');

  // Sync active tool's remembered color/width/style on tool switch AND when edited from chart/modals
  useEffect(() => {
    const syncFromMemory = () => {
      if (activeTool === 'cursor' || activeTool === 'crosshair' || activeTool === 'eraser') return;
      const saved = getSavedToolStyle(activeTool);
      if (saved.color) setDrawingColor(saved.color);
      if (saved.lineWidth) setDrawingLineWidth(saved.lineWidth);
      if (saved.lineStyle) setDrawingLineStyle(saved.lineStyle);
    };
    syncFromMemory();
    return subscribeToolStyleDefaults(syncFromMemory);
  }, [activeTool]);

  const handleChangeDrawingColor = useCallback(
    (color: string) => {
      setDrawingColor(color);
      if (
        activeTool !== 'cursor' &&
        activeTool !== 'crosshair' &&
        activeTool !== 'eraser' &&
        activeTool !== 'measure'
      ) {
        saveToolStyleDefault(activeTool, { color });
      } else {
        applyStyleToAllTools({ color });
      }
    },
    [activeTool]
  );

  const handleChangeDrawingLineWidth = useCallback(
    (width: number) => {
      setDrawingLineWidth(width);
      if (
        activeTool !== 'cursor' &&
        activeTool !== 'crosshair' &&
        activeTool !== 'eraser' &&
        activeTool !== 'measure'
      ) {
        saveToolStyleDefault(activeTool, { lineWidth: width });
      } else {
        applyStyleToAllTools({ lineWidth: width });
      }
    },
    [activeTool]
  );

  const handleChangeDrawingLineStyle = useCallback(
    (style: 'solid' | 'dashed' | 'dotted') => {
      setDrawingLineStyle(style);
      if (
        activeTool !== 'cursor' &&
        activeTool !== 'crosshair' &&
        activeTool !== 'eraser' &&
        activeTool !== 'measure'
      ) {
        saveToolStyleDefault(activeTool, { lineStyle: style });
      } else {
        applyStyleToAllTools({ lineStyle: style });
      }
    },
    [activeTool]
  );

  const handleApplyDrawingStyleToAll = useCallback(
    (patch: {
      color?: string;
      lineWidth?: number;
      lineStyle?: 'solid' | 'dashed' | 'dotted';
    }) => {
      if (patch.color) setDrawingColor(patch.color);
      if (patch.lineWidth) setDrawingLineWidth(patch.lineWidth);
      if (patch.lineStyle) setDrawingLineStyle(patch.lineStyle);
      applyStyleToAllTools(patch);
    },
    []
  );

  const handleSetSnapMode = useCallback((mode: 'off' | 'weak' | 'strong') => {
    setChartSettings((s) => ({
      ...s,
      snapMode: mode,
      magnetMode: mode !== 'off',
    }));
  }, []);

  const handleToggleAngleSnap = useCallback(() => {
    setChartSettings((s) => ({
      ...s,
      angleSnap: !s.angleSnap,
    }));
  }, []);
  const [stayInDrawingMode, setStayInDrawingMode] = useState<boolean>(false);
  const [drawingsVisible, setDrawingsVisible] = useState<boolean>(true);
  const [showOrderBook, setShowOrderBook] = useState<boolean>(false);
  const [marketsOpen, setMarketsOpen] = useState<boolean>(false);
  const [desktopSnapshotCommand, setDesktopSnapshotCommand] = useState<number>(0);
  const [desktopReplayNonce, setDesktopReplayNonce] = useState<number>(0);
  const [desktopShareCommand, setDesktopShareCommand] = useState<number>(0);
  const [desktopTradeDockNonce, setDesktopTradeDockNonce] = useState<number>(0);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [pendingTextAnchor, setPendingTextAnchor] = useState<{
    paneId: string;
    symbol: string;
    point: DrawingPoint;
    tool?: 'text' | 'note' | 'callout';
    points?: DrawingPoint[];
  } | null>(null);
  const [editingTextDrawing, setEditingTextDrawing] = useState<DrawingObject | null>(null);
  const [autoSettingsDrawingId, setAutoSettingsDrawingId] = useState<string | null>(null);
  const [symbolSearchInitialQuery, setSymbolSearchInitialQuery] = useState<string>('');
  const [editingIndicatorUid, setEditingIndicatorUid] = useState<string | null>(null);

  // Live Loaded Bars Cache per Pane (for Bottom Panel, Details & Date Range)
  const [paneMarketMeta, setPaneMarketMeta] = useState<
    Record<
      string,
      {
        symbol?: string;
        bars: OHLCVBar[];
        source: DataSourceMode;
        provider: string;
        marketStatus?: 'open' | 'closed';
      }
    >
  >({});
  const [replayStatesByPane, setReplayStatesByPane] = useState<
    Record<string, { active: boolean; currentPrice: number | null }>
  >({});
  const [dateRangeCommand, setDateRangeCommand] = useState<DateRangeCommand | null>(null);
  const [mt5Overview, setMt5Overview] = useState<Mt5AccountOverview>(EMPTY_MT5_OVERVIEW);
  const lastMt5CloudSignatureRef = useRef<string>('');

  // Load authenticated user's MT5 overview when Firebase auth changes
  useEffect(() => {
    if (!authReady) return;
    if (!authUser) {
      setMt5Overview(EMPTY_MT5_OVERVIEW);
      return;
    }
    let active = true;
    fetchMt5AccountOverview()
      .then((next) => {
        if (active) setMt5Overview(next);
      })
      .catch(() => {
        // Optional MT5 terminal not yet paired
      });
    return () => {
      active = false;
    };
  }, [authReady, authUser]);

  // Poll MT5 account state periodically while modal is open or terminal is active
  useEffect(() => {
    if (!authUser || (!mt5Overview.account && activeModal !== 'mt5')) return;
    const id = window.setInterval(() => {
      fetchMt5AccountOverview(mt5Overview.account?.accountId)
        .then((next) => setMt5Overview(next))
        .catch(() => {
          // Keep last known snapshot on transient poll errors
        });
    }, activeModal === 'mt5' ? 4000 : 10000);
    return () => window.clearInterval(id);
  }, [authUser, mt5Overview.account, activeModal]);

  // Sync non-secret MT5 profile & execution logs to Firestore when workspace is bootstrapped
  useEffect(() => {
    if (!authUser || !authUser.emailVerified || !mt5Overview.account) return;
    if (cloudBootstrappedUid !== authUser.uid) return;
    const acc = mt5Overview.account;
    const sig = `${acc.accountId}:${acc.connectionStatus}:${acc.executionMode}:${acc.emergencyStop}:${acc.lastHeartbeatAt}:${mt5Overview.executions.length}:${JSON.stringify(acc.riskPolicy)}`;
    if (sig === lastMt5CloudSignatureRef.current) return;
    lastMt5CloudSignatureRef.current = sig;

    void syncMt5AccountProfileToFirestore(authUser.uid, acc).catch(() => {
      // Non-fatal cloud sync retry on next state change
    });
    if (mt5Overview.executions.length > 0) {
      void syncMt5ExecutionsToFirestore(authUser.uid, mt5Overview.executions).catch(() => {
        // Non-fatal cloud sync
      });
    }
  }, [authUser, cloudBootstrappedUid, mt5Overview]);

  // Listen to OS color scheme changes for System Default theme mode
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystemTick((t) => t + 1);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Load connected provider instrument catalog (Hyperliquid metaAndAssetCtxs) once on startup
  useEffect(() => {
    void marketAdapter.ensureProviderInstruments();
  }, []);

  // Sync admin console route with URL hash/pathname
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncRoute = () => {
      try {
        setShowAdminPage(window.location.hash === '#admin' || window.location.pathname === '/admin');
      } catch {
        // Ignore restricted location access in sandboxed iframes
      }
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  const openAdminPage = useCallback(() => {
    setShowAdminPage(true);
    try {
      if (typeof window !== 'undefined' && window.location.hash !== '#admin') {
        const basePath = window.location.pathname + window.location.search;
        window.history.replaceState(null, '', `${basePath}#admin`);
      }
    } catch {
      // Ignore history errors in restricted iframes
    }
  }, []);

  const closeAdminPage = useCallback(() => {
    setShowAdminPage(false);
    try {
      if (typeof window !== 'undefined') {
        const targetPath = window.location.pathname === '/admin' ? '/' : window.location.pathname;
        window.history.replaceState(null, '', `${targetPath}${window.location.search}`);
      }
    } catch {
      // Ignore history errors in restricted iframes
    }
  }, []);

  // Verify admin privileges and fetch non-PII platform config when signed in
  useEffect(() => {
    let cancelled = false;
    if (!authUser) {
      setIsAdmin(false);
      setCheckingAdmin(false);
      setPlatformConfig(DEFAULT_PLATFORM_CONFIG);
      return;
    }

    setCheckingAdmin(true);
    void checkIsUserAdmin(authUser)
      .then((allowed) => {
        if (!cancelled) setIsAdmin(allowed);
      })
      .finally(() => {
        if (!cancelled) setCheckingAdmin(false);
      });

    if (authUser.emailVerified) {
      void fetchPlatformConfig()
        .then((cfg) => {
          if (!cancelled) {
            setPlatformConfig(cfg);
            setBannerDismissed(false);
          }
        })
        .catch(() => {
          // Ignore config read errors so chart remains responsive
        });
    }

    return () => {
      cancelled = true;
    };
  }, [authUser]);

  const { effectiveMode, tokens: themeTokens } = useMemo(
    () => getEffectiveThemeTokens(themeMode, customThemeOverrides),
    [themeMode, customThemeOverrides, systemTick]
  );

  // Sync CSS variables & `.dark` class immediately without page refresh
  useEffect(() => {
    applyThemeToDocument(effectiveMode, themeTokens);
  }, [effectiveMode, themeTokens]);

  // Persist Preferences & Workspace State
  useEffect(() => saveToStorage('themeMode', themeMode), [themeMode]);
  useEffect(
    () => saveToStorage('customThemeOverrides', customThemeOverrides),
    [customThemeOverrides]
  );
  useEffect(() => saveToStorage('chartSettings', chartSettings), [chartSettings]);
  useEffect(() => saveToStorage('layoutMode', layoutMode), [layoutMode]);
  useEffect(() => saveToStorage('panes', panes), [panes]);
  useEffect(() => saveToStorage('activePaneId', activePaneId), [activePaneId]);
  useEffect(() => saveToStorage('watchlists', watchlists), [watchlists]);
  useEffect(() => saveToStorage('activeWatchlistId', activeWatchlistId), [activeWatchlistId]);
  useEffect(() => saveToStorage('drawings', drawings), [drawings]);
  useEffect(() => saveToStorage('templates', templates), [templates]);
  useEffect(() => saveToStorage('savedLayouts', savedLayouts), [savedLayouts]);
  useEffect(() => saveToStorage('alerts', alerts), [alerts]);
  useEffect(() => saveToStorage('paperAccount', paperAccount), [paperAccount]);
  useEffect(() => saveToStorage('profile', profile), [profile]);

  const showToast = useCallback((title: string, detail?: string) => {
    setToast({ id: Date.now(), title, detail });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const evaluatePriceRangeTriggers = useCallback(
    (
      symbol: string,
      minLow: number,
      maxHigh: number,
      currentClose: number,
      isCatchUp = false
    ) => {
      if (!Number.isFinite(minLow) || !Number.isFinite(maxHigh) || minLow <= 0 || maxHigh <= 0) {
        return;
      }

      // 1. Evaluate Price Alerts
      const triggeredAlerts: PriceAlert[] = [];
      setAlerts((prev) => {
        let changed = false;
        const next = prev.map((a) => {
          if (!a.active || a.triggeredAt || a.symbol.toUpperCase() !== symbol.toUpperCase()) {
            return a;
          }
          const hit =
            (a.condition === 'above' && maxHigh >= a.targetPrice) ||
            (a.condition === 'below' && minLow <= a.targetPrice);
          if (!hit) return a;
          changed = true;
          triggeredAlerts.push(a);
          return { ...a, active: false, triggeredAt: Date.now() };
        });
        return changed ? next : prev;
      });
      for (const a of triggeredAlerts) {
        const inst = getInstrumentBySymbol(a.symbol);
        const msg = `${a.symbol} ${a.condition === 'above' ? 'crossed above' : 'crossed below'} ${formatPrice(a.targetPrice, inst.precision)}`;
        const detail = isCatchUp
          ? `Triggered while away · Last ${formatPrice(currentClose, inst.precision)}`
          : a.note || `Live price: ${formatPrice(currentClose, inst.precision)}`;
        showToast(msg, detail);
        if (!isCatchUp) {
          playAlertChime();
        }
        if (typeof document !== 'undefined' && document.hidden) {
          unreadAlertsRef.current += 1;
          document.title = `(${unreadAlertsRef.current}) ${baseTitleRef.current}`;
        }
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          try {
            new Notification('Meridian Chart Alert', { body: a.note ? `${msg} — ${a.note}` : msg });
          } catch {
            // Ignore notification errors in restricted iframes
          }
        }
        const webhookUrl = loadAlertWebhooks()[a.id];
        if (webhookUrl && !isCatchUp) {
          void dispatchAlertWebhook(webhookUrl, {
            symbol: a.symbol,
            condition: a.condition,
            targetPrice: a.targetPrice,
            currentPrice: currentClose,
            note: a.note,
          });
        }
      }

      // 2. Evaluate Open Paper Trade SL/TP Triggers
      const closedByTrigger: Array<{
        trade: PaperTrade;
        reason: 'sl' | 'tp';
        pnl: number;
        fillPrice: number;
      }> = [];
      setPaperAccount((prev) => {
        let balanceDelta = 0;
        let changed = false;
        const nextTrades = prev.trades.map((tr) => {
          if (tr.status !== 'open' || tr.symbol.toUpperCase() !== symbol.toUpperCase()) return tr;
          let reason: 'sl' | 'tp' | null = null;
          let fillPrice = currentClose;
          if (tr.side === 'long') {
            if (tr.takeProfit && maxHigh >= tr.takeProfit) {
              reason = 'tp';
              fillPrice = isCatchUp ? tr.takeProfit : currentClose;
            } else if (tr.stopLoss && minLow <= tr.stopLoss) {
              reason = 'sl';
              fillPrice = isCatchUp ? tr.stopLoss : currentClose;
            }
          } else {
            if (tr.takeProfit && minLow <= tr.takeProfit) {
              reason = 'tp';
              fillPrice = isCatchUp ? tr.takeProfit : currentClose;
            } else if (tr.stopLoss && maxHigh >= tr.stopLoss) {
              reason = 'sl';
              fillPrice = isCatchUp ? tr.stopLoss : currentClose;
            }
          }
          if (!reason) return tr;
          const dir = tr.side === 'long' ? 1 : -1;
          const pnl = (fillPrice - tr.entryPrice) * tr.qty * dir;
          balanceDelta += pnl;
          changed = true;
          closedByTrigger.push({ trade: tr, reason, pnl, fillPrice });
          return {
            ...tr,
            status: 'closed' as const,
            exitPrice: fillPrice,
            closedAt: Date.now(),
            exitReason: reason,
            realizedPnl: pnl,
          };
        });
        if (!changed) return prev;
        return {
          ...prev,
          balance: prev.balance + balanceDelta,
          trades: nextTrades,
        };
      });
      for (const hit of closedByTrigger) {
        const inst = getInstrumentBySymbol(hit.trade.symbol);
        const label = hit.reason === 'tp' ? 'Take Profit hit' : 'Stop Loss hit';
        showToast(
          `${label}${isCatchUp ? ' while away' : ''}: ${hit.trade.symbol} ${hit.trade.side.toUpperCase()}`,
          `${hit.pnl >= 0 ? '+' : ''}$${hit.pnl.toFixed(2)} @ ${formatPrice(hit.fillPrice, inst.precision)}`
        );
      }

      // 3. Evaluate Pending Limit / Stop-Entry Paper Orders
      if (pendingOrdersRef.current.length > 0 && currentClose > 0) {
        const triggeredOrders: PendingPaperOrder[] = [];
        const remainingOrders: PendingPaperOrder[] = [];
        for (const ord of pendingOrdersRef.current) {
          if (ord.symbol.toUpperCase() !== symbol.toUpperCase()) {
            remainingOrders.push(ord);
            continue;
          }
          const checkPx =
            (ord.orderType === 'limit' && ord.side === 'long') ||
            (ord.orderType === 'stop' && ord.side === 'short')
              ? minLow
              : maxHigh;
          if (shouldTriggerPendingOrder(ord, checkPx)) {
            triggeredOrders.push(ord);
          } else {
            remainingOrders.push(ord);
          }
        }
        if (triggeredOrders.length > 0) {
          setPendingOrders(remainingOrders);
          setPaperAccount((prev) => {
            const newTrades: PaperTrade[] = triggeredOrders.map((ord, idx) => {
              const feeRate = Math.max(0, ord.feeBps ?? 5) / 10000;
              const fillPx =
                ord.side === 'long'
                  ? ord.triggerPrice * (1 + feeRate)
                  : ord.triggerPrice * (1 - feeRate);
              return {
                id: `pt-${Date.now()}-p${idx}-${Math.random().toString(36).slice(2, 5)}`,
                symbol: ord.symbol,
                side: ord.side,
                entryPrice: fillPx,
                qty: ord.notionalUsd / fillPx,
                notionalUsd: ord.notionalUsd,
                stopLoss: ord.stopLoss,
                takeProfit: ord.takeProfit,
                status: 'open',
                openedAt: Date.now(),
                note: [ord.note, `[${ord.orderType.toUpperCase()} fill]`].filter(Boolean).join(' '),
              };
            });
            return { ...prev, trades: [...newTrades, ...prev.trades] };
          });
          for (const ord of triggeredOrders) {
            const inst = getInstrumentBySymbol(ord.symbol);
            showToast(
              `${ord.orderType.toUpperCase()} order filled: ${ord.symbol}`,
              `${ord.side.toUpperCase()} $${ord.notionalUsd.toFixed(0)} @ ${formatPrice(ord.triggerPrice, inst.precision)}`
            );
          }
        }
      }
    },
    [showToast]
  );

  const evaluatePriceTriggers = useCallback(
    (symbol: string, price: number) => {
      evaluatePriceRangeTriggers(symbol, price, price, price, false);
    },
    [evaluatePriceRangeTriggers]
  );

  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;
  const paperTradesRef = useRef(paperAccount.trades);
  paperTradesRef.current = paperAccount.trades;

  const runCatchUpTriggerCheck = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (!force && now - lastCatchUpAtRef.current < 30_000) return;

      const earliestBySym = new Map<string, number>();
      for (const a of alertsRef.current) {
        if (!a.active || a.triggeredAt) continue;
        const t = a.createdAt || now;
        const prev = earliestBySym.get(a.symbol);
        if (prev === undefined || t < prev) earliestBySym.set(a.symbol, t);
      }
      for (const tr of paperTradesRef.current) {
        if (tr.status !== 'open') continue;
        const t = tr.openedAt || now;
        const prev = earliestBySym.get(tr.symbol);
        if (prev === undefined || t < prev) earliestBySym.set(tr.symbol, t);
      }
      if (earliestBySym.size === 0) return;
      lastCatchUpAtRef.current = now;

      const yahooChecks: Array<{ displaySymbol: string; yahooSymbol: string; sinceMs: number }> = [];
      const cryptoChecks: Array<{ displaySymbol: string; sinceMs: number }> = [];

      for (const [sym, sinceMs] of earliestBySym) {
        const inst = getInstrumentBySymbol(sym);
        if (inst.assetClass !== 'crypto' || inst.yahooSymbol || isLikelyYahooSymbol(sym)) {
          const ySym = inst.yahooSymbol || (inst.assetClass === 'forex' && !sym.endsWith('=X') ? `${sym}=X` : sym);
          yahooChecks.push({ displaySymbol: sym, yahooSymbol: ySym, sinceMs });
        } else {
          cryptoChecks.push({ displaySymbol: sym, sinceMs });
        }
      }

      if (yahooChecks.length > 0) {
        try {
          const res = await fetch('/api/market/check-triggers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              checks: yahooChecks.slice(0, 12).map((c) => ({
                yahooSymbol: c.yahooSymbol,
                sinceMs: c.sinceMs,
              })),
            }),
          });
          if (res.ok) {
            const json = (await res.json()) as {
              ranges?: Record<string, { minLow: number; maxHigh: number; lastClose: number }>;
            };
            const ranges = json.ranges || {};
            for (const item of yahooChecks) {
              const r = ranges[item.yahooSymbol];
              if (r && r.minLow > 0 && r.maxHigh > 0) {
                evaluatePriceRangeTriggers(item.displaySymbol, r.minLow, r.maxHigh, r.lastClose, true);
              }
            }
          }
        } catch {
          // Non-fatal catch-up network error
        }
      }

      for (const item of cryptoChecks.slice(0, 4)) {
        try {
          const series = await marketAdapter.getHistoricalOHLCV(item.displaySymbol, '5m', {
            count: 60,
            forceRefresh: false,
          });
          const sinceSec = Math.floor(item.sinceMs / 1000) - 300;
          const relevant = series.bars.filter((b) => b.time >= sinceSec);
          const subset = relevant.length > 0 ? relevant : series.bars.slice(-2);
          if (subset.length > 0) {
            let minLow = Infinity;
            let maxHigh = -Infinity;
            for (const b of subset) {
              if (b.low < minLow) minLow = b.low;
              if (b.high > maxHigh) maxHigh = b.high;
            }
            const lastClose = subset[subset.length - 1].close;
            if (Number.isFinite(minLow) && Number.isFinite(maxHigh)) {
              evaluatePriceRangeTriggers(item.displaySymbol, minLow, maxHigh, lastClose, true);
            }
          }
          await new Promise((r) => setTimeout(r, 150));
        } catch {
          // Non-fatal crypto catch-up error
        }
      }
    },
    [evaluatePriceRangeTriggers]
  );

  // Trigger catch-up check on mount, on tab return, and after cloud workspace loads
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void runCatchUpTriggerCheck(true);
    }, 1500);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void runCatchUpTriggerCheck(false);
      }
    };
    const onFocus = () => {
      void runCatchUpTriggerCheck(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [runCatchUpTriggerCheck, cloudBootstrappedUid]);

  // Firebase Auth listener & Firestore real-time cross-device sync
  const currentPersistedState = useMemo<PersistedAppState>(
    () => ({
      themeMode,
      customThemeOverrides,
      chartSettings,
      layoutMode,
      panes,
      activePaneId,
      watchlists,
      activeWatchlistId,
      drawings,
      templates,
      savedLayouts,
      alerts,
      paperAccount,
      profile,
    }),
    [
      themeMode,
      customThemeOverrides,
      chartSettings,
      layoutMode,
      panes,
      activePaneId,
      watchlists,
      activeWatchlistId,
      drawings,
      templates,
      savedLayouts,
      alerts,
      paperAccount,
      profile,
    ]
  );
  const latestPersistedStateRef = useRef<PersistedAppState>(currentPersistedState);
  latestPersistedStateRef.current = currentPersistedState;

  const workspaceSyncSignature = useMemo(
    () =>
      JSON.stringify({
        themeMode,
        customThemeOverrides,
        chartSettings,
        layoutMode,
        panes,
        activePaneId,
        watchlists,
        activeWatchlistId,
        templates,
        savedLayouts,
        profile,
        paperStartingBalance: paperAccount.startingBalance,
        paperBalance: paperAccount.balance,
      }),
    [
      themeMode,
      customThemeOverrides,
      chartSettings,
      layoutMode,
      panes,
      activePaneId,
      watchlists,
      activeWatchlistId,
      templates,
      savedLayouts,
      profile,
      paperAccount.startingBalance,
      paperAccount.balance,
    ]
  );

  useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setAuthReady(true);
      if (user) {
        setAuthError(null);
        if (user.emailVerified) {
          setAuthNotice(null);
          setLoginModalOpen(false);
          try {
            window.sessionStorage.removeItem('meridian_guest_mode');
          } catch {
            // Ignore storage error
          }
          setGuestMode(false);
        }
      } else {
        setCloudBootstrappedUid(null);
        setCloudError(null);
        setActiveSessionId(null);
        setUserSessions([]);
      }
    });
  }, []);

  const clearAuthFeedback = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const handleSignInGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    setCloudError(null);
    try {
      const user = await signInWithGoogleAccount();
      setLoginModalOpen(false);
      setGuestMode(false);
      try {
        window.sessionStorage.removeItem('meridian_guest_mode');
      } catch {
        // Ignore storage error
      }
      showToast('Signed in', user.email || user.displayName || 'Google Account');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled or failed.';
      setAuthError(msg);
      setCloudError(msg);
      showToast('Sign-in failed', msg);
    } finally {
      setAuthBusy(false);
    }
  }, [showToast]);

  const handleSignInGoogleRedirect = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    setCloudError(null);
    try {
      await signInWithGoogleRedirectFallback();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google redirect sign-in failed.';
      setAuthError(msg);
      setCloudError(msg);
      showToast('Sign-in failed', msg);
      setAuthBusy(false);
    }
  }, [showToast]);

  const handleSignInEmail = useCallback(
    async (emailAddr: string, passwordValue: string) => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthNotice(null);
      setCloudError(null);
      try {
        const user = await signInWithEmailAccount(emailAddr, passwordValue);
        setGuestMode(false);
        setLoginModalOpen(false);
        try {
          window.sessionStorage.removeItem('meridian_guest_mode');
        } catch {
          // Ignore storage error
        }
        if (user.emailVerified) {
          showToast('Signed in', user.email || user.displayName || 'Cloud Account');
        } else {
          setAuthNotice(
            'Your email is not verified yet. Open the verification link in your inbox, then press Check verification.'
          );
          showToast('Email verification required', user.email || '');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Email sign-in failed.';
        setAuthError(msg);
        showToast('Sign-in failed', msg);
      } finally {
        setAuthBusy(false);
      }
    },
    [showToast]
  );

  const handleRegisterEmail = useCallback(
    async (displayName: string, emailAddr: string, passwordValue: string) => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthNotice(null);
      setCloudError(null);
      try {
        const user = await registerWithEmailAccount(displayName, emailAddr, passwordValue);
        if (displayName.trim()) {
          setProfile((prev) => ({
            ...prev,
            displayName: displayName.trim().slice(0, 80),
          }));
        }
        setGuestMode(false);
        setLoginModalOpen(false);
        try {
          window.sessionStorage.removeItem('meridian_guest_mode');
        } catch {
          // Ignore storage error
        }
        if (user.emailVerified) {
          showToast('Account created', user.email || '');
        } else {
          setAuthNotice(
            'Verification email sent. Open the link in your inbox, then click "I\'ve verified my email".'
          );
          showToast('Account created', 'Check your inbox to verify your email');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not create account.';
        setAuthError(msg);
        showToast('Registration failed', msg);
      } finally {
        setAuthBusy(false);
      }
    },
    [showToast]
  );

  const handleResetPassword = useCallback(
    async (emailAddr: string) => {
      setAuthBusy(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        await sendPasswordReset(emailAddr);
        setAuthNotice(
          `Password reset link sent to ${emailAddr}. Check your inbox and spam folder.`
        );
        showToast('Password reset sent', emailAddr);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not send reset email.';
        setAuthError(msg);
        showToast('Reset failed', msg);
      } finally {
        setAuthBusy(false);
      }
    },
    [showToast]
  );

  const handleResendVerification = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await resendVerificationEmail(authUser);
      setAuthNotice('Verification link resent. Open your email and confirm your address.');
      showToast('Verification email sent');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not resend verification email.';
      setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  }, [authUser, showToast]);

  const handleCheckVerification = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const reloaded = await reloadCurrentUser();
      if (reloaded?.emailVerified) {
        await reloaded.getIdToken(true).catch(() => {});
        setAuthUser(reloaded);
        setAuthRevision((n) => n + 1);
        setGuestMode(false);
        setLoginModalOpen(false);
        try {
          window.sessionStorage.removeItem('meridian_guest_mode');
        } catch {
          // Ignore storage error
        }
        showToast('Email verified', reloaded.email || 'Cloud sync enabled');
      } else {
        setAuthError(
          'Your email is still pending verification. Click the link in your inbox first, then check again.'
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to verify status right now.';
      setAuthError(msg);
    } finally {
      setAuthBusy(false);
    }
  }, [showToast]);

  const handleContinueGuest = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
    setGuestMode(true);
    setLoginModalOpen(false);
    try {
      window.sessionStorage.setItem('meridian_guest_mode', '1');
    } catch {
      // Ignore storage error
    }
  }, []);

  const handleSignOutGoogle = useCallback(async () => {
    setCloudError(null);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const currentUid = authUser?.uid;
      const currentSid = activeSessionIdRef.current;
      if (currentUid && currentSid) {
        await markUserSessionStatus(currentUid, currentSid, 'signed_out').catch(() => {});
      }
      clearClientSessionId();
      await signOutAccount();
      setCloudBootstrappedUid(null);
      setActiveSessionId(null);
      setUserSessions([]);
      setGuestMode(false);
      setLoginModalOpen(false);
      try {
        window.sessionStorage.removeItem('meridian_guest_mode');
      } catch {
        // Ignore storage error
      }

      // Clear synced session state back to defaults so private user data does not remain on sign-out
      const freshPanes = createDefaultPanes();
      lastSyncedWorkspaceJsonRef.current = '';
      lastCloudDrawingsRef.current = [];
      lastCloudAlertsRef.current = [];
      lastCloudTradesRef.current = [];
      setLayoutMode('1x1');
      setPanes(freshPanes);
      setActivePaneId(freshPanes[0].id);
      setFullscreenPaneId(null);
      setWatchlists(DEFAULT_WATCHLISTS);
      setActiveWatchlistId(DEFAULT_WATCHLISTS[0].id);
      setDrawings([]);
      setTemplates([]);
      setSavedLayouts([]);
      setAlerts([]);
      setPaperAccount(DEFAULT_PAPER_ACCOUNT);
      setUndoStack([]);
      setRedoStack([]);
      setProfile(DEFAULT_PROFILE);
      setActiveModal(null);

      showToast('Signed out');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sign out.';
      setCloudError(msg);
    } finally {
      revokingSignOutRef.current = false;
    }
  }, [authUser?.uid, showToast]);

  const handleRevokeSession = useCallback(
    async (sessionId: string) => {
      if (!authUser?.uid) return;
      try {
        await markUserSessionStatus(authUser.uid, sessionId, 'revoked');
        showToast('Session revoked');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to revoke session.';
        setCloudError(msg);
      }
    },
    [authUser?.uid, showToast]
  );

  useEffect(() => {
    if (!authReady || !authUser || !authUser.emailVerified) return;
    let active = true;
    let unsub: (() => void) | null = null;
    let unsubSessions: (() => void) | null = null;

    const startSync = async () => {
      setCloudSyncing(true);
      setCloudError(null);
      try {
        const snapshotAtLogin = latestPersistedStateRef.current;
        const createdNew = await ensureCloudWorkspaceBootstrapped(authUser.uid, snapshotAtLogin);
        if (!active) return;

        const providerKind = getAuthProviderKind(authUser);
        void touchWorkspaceLoginMetadata(authUser.uid, providerKind).catch(() => {});
        const clientSessId = getOrCreateClientSessionId();
        void recordUserLoginSession(authUser.uid, clientSessId, providerKind)
          .then((sid) => {
            if (active) setActiveSessionId(sid);
          })
          .catch(() => {});

        if (createdNew) {
          lastSyncedWorkspaceJsonRef.current = JSON.stringify({
            themeMode: snapshotAtLogin.themeMode,
            customThemeOverrides: snapshotAtLogin.customThemeOverrides,
            chartSettings: snapshotAtLogin.chartSettings,
            layoutMode: snapshotAtLogin.layoutMode,
            panes: snapshotAtLogin.panes,
            activePaneId: snapshotAtLogin.activePaneId,
            watchlists: snapshotAtLogin.watchlists,
            activeWatchlistId: snapshotAtLogin.activeWatchlistId,
            templates: snapshotAtLogin.templates,
            savedLayouts: snapshotAtLogin.savedLayouts,
            profile: snapshotAtLogin.profile,
            paperStartingBalance: snapshotAtLogin.paperAccount.startingBalance,
            paperBalance: snapshotAtLogin.paperAccount.balance,
          });
          lastCloudDrawingsRef.current = snapshotAtLogin.drawings;
          lastCloudAlertsRef.current = snapshotAtLogin.alerts;
          lastCloudTradesRef.current = snapshotAtLogin.paperAccount.trades;
        }

        unsub = subscribeCloudWorkspace(authUser.uid, {
          onWorkspace: (ws) => {
            if (!active) return;
            const nextPanes = ws.panes.length > 0 ? ws.panes : latestPersistedStateRef.current.panes;
            const nextWatchlists =
              ws.watchlists.length > 0 ? ws.watchlists : latestPersistedStateRef.current.watchlists;
            lastSyncedWorkspaceJsonRef.current = JSON.stringify({
              themeMode: ws.themeMode,
              customThemeOverrides: ws.customThemeOverrides,
              chartSettings: ws.chartSettings,
              layoutMode: ws.layoutMode,
              panes: nextPanes,
              activePaneId: ws.activePaneId,
              watchlists: nextWatchlists,
              activeWatchlistId: ws.activeWatchlistId,
              templates: ws.templates,
              savedLayouts: ws.savedLayouts,
              profile: ws.profile,
              paperStartingBalance: ws.paperStartingBalance,
              paperBalance: ws.paperBalance,
            });
            setThemeMode(ws.themeMode);
            setCustomThemeOverrides(ws.customThemeOverrides);
            setChartSettings(ws.chartSettings);
            setLayoutMode(ws.layoutMode);
            if (ws.panes.length > 0) setPanes(ensureMinimumPanes(ws.panes, 8));
            setActivePaneId(ws.activePaneId);
            if (ws.watchlists.length > 0) setWatchlists(ws.watchlists);
            setActiveWatchlistId(ws.activeWatchlistId);
            setTemplates(ws.templates);
            setSavedLayouts(ws.savedLayouts);
            setProfile(ws.profile);
            setPaperAccount((prev) => ({
              ...prev,
              startingBalance: ws.paperStartingBalance,
              balance: ws.paperBalance,
            }));
          },
          onDrawings: (remoteDrawings) => {
            if (!active) return;
            // Avoid clobbering active local drawing edits (e.g. typing a tool name) while a debounced write is pending
            if (drawingsSaveTimerRef.current !== null) return;
            lastCloudDrawingsRef.current = remoteDrawings;
            setDrawings(remoteDrawings);
          },
          onAlerts: (remoteAlerts) => {
            if (!active) return;
            lastCloudAlertsRef.current = remoteAlerts;
            setAlerts(remoteAlerts);
          },
          onPaperTrades: (remoteTrades) => {
            if (!active) return;
            lastCloudTradesRef.current = remoteTrades;
            setPaperAccount((prev) => ({ ...prev, trades: remoteTrades }));
          },
          onError: (err) => {
            if (!active) return;
            setCloudError(err.message);
          },
        });

        unsubSessions = subscribeUserSessions(
          authUser.uid,
          (sessions) => {
            if (!active) return;
            setUserSessions(sessions);
            const curSid = activeSessionIdRef.current;
            if (curSid && !revokingSignOutRef.current) {
              const mine = sessions.find((s) => s.sessionId === curSid);
              if (mine && mine.status === 'revoked') {
                revokingSignOutRef.current = true;
                showToast('Session revoked', 'Signed out from this device');
                void handleSignOutGoogle();
              }
            }
          },
          () => {}
        );

        setCloudBootstrappedUid(authUser.uid);
      } catch (err) {
        if (active) {
          setCloudError(err instanceof Error ? err.message : 'Failed to initialize cloud sync.');
        }
      } finally {
        if (active) setCloudSyncing(false);
      }
    };

    void startSync();

    return () => {
      active = false;
      unsub?.();
      unsubSessions?.();
    };
  }, [authReady, authUser, authRevision, handleSignOutGoogle, showToast]);

  // Debounced workspace doc save when authenticated
  useEffect(() => {
    if (!authUser || !authUser.emailVerified || cloudBootstrappedUid !== authUser.uid) return;
    if (workspaceSyncSignature === lastSyncedWorkspaceJsonRef.current) return;

    if (workspaceSaveTimerRef.current) {
      window.clearTimeout(workspaceSaveTimerRef.current);
    }
    workspaceSaveTimerRef.current = window.setTimeout(() => {
      workspaceSaveTimerRef.current = null;
      lastSyncedWorkspaceJsonRef.current = workspaceSyncSignature;
      setCloudSyncing(true);
      void saveCloudWorkspaceDoc(authUser.uid, latestPersistedStateRef.current)
        .catch((err) => {
          setCloudError(err instanceof Error ? err.message : 'Failed saving workspace.');
        })
        .finally(() => setCloudSyncing(false));
    }, 1200);

    return () => {
      if (workspaceSaveTimerRef.current) {
        window.clearTimeout(workspaceSaveTimerRef.current);
      }
    };
  }, [authUser, cloudBootstrappedUid, workspaceSyncSignature]);

  // Debounced drawings diff sync to Firestore (>= 1s to avoid keystroke write bursts & race clobbers)
  useEffect(() => {
    if (!authUser || !authUser.emailVerified || cloudBootstrappedUid !== authUser.uid) return;
    if (drawings === lastCloudDrawingsRef.current) return;
    if (drawingsSaveTimerRef.current !== null) {
      window.clearTimeout(drawingsSaveTimerRef.current);
    }
    drawingsSaveTimerRef.current = window.setTimeout(() => {
      drawingsSaveTimerRef.current = null;
      const prev = lastCloudDrawingsRef.current;
      const next = drawings;
      lastCloudDrawingsRef.current = next;
      void syncDrawingsDiffToCloud(authUser.uid, prev, next)
        .then(() => setCloudError(null))
        .catch((err) => {
          setCloudError(err instanceof Error ? err.message : 'Failed syncing drawings.');
        });
    }, 1000);
    return () => {
      if (drawingsSaveTimerRef.current !== null) {
        window.clearTimeout(drawingsSaveTimerRef.current);
        drawingsSaveTimerRef.current = null;
      }
    };
  }, [authUser, cloudBootstrappedUid, drawings]);

  // Sync alerts diff to Firestore
  useEffect(() => {
    if (!authUser || !authUser.emailVerified || cloudBootstrappedUid !== authUser.uid) return;
    if (alerts === lastCloudAlertsRef.current) return;
    const prev = lastCloudAlertsRef.current;
    lastCloudAlertsRef.current = alerts;
    void syncAlertsDiffToCloud(authUser.uid, prev, alerts).catch((err) => {
      setCloudError(err instanceof Error ? err.message : 'Failed syncing alerts.');
    });
  }, [authUser, cloudBootstrappedUid, alerts]);

  // Sync paper trades diff to Firestore
  useEffect(() => {
    if (!authUser || !authUser.emailVerified || cloudBootstrappedUid !== authUser.uid) return;
    if (paperAccount.trades === lastCloudTradesRef.current) return;
    const prev = lastCloudTradesRef.current;
    lastCloudTradesRef.current = paperAccount.trades;
    void syncPaperTradesDiffToCloud(authUser.uid, prev, paperAccount.trades).catch((err) => {
      setCloudError(err instanceof Error ? err.message : 'Failed syncing paper trades.');
    });
  }, [authUser, cloudBootstrappedUid, paperAccount.trades]);

  // Subscribe to live quotes for symbols that have active alerts OR open paper trades
  const watchedTriggerSymbolsKey = useMemo(() => {
    const syms = new Set<string>();
    for (const a of alerts) {
      if (a.active && !a.triggeredAt) syms.add(a.symbol);
    }
    for (const t of paperAccount.trades) {
      if (t.status === 'open') syms.add(t.symbol);
    }
    for (const o of pendingOrders) {
      syms.add(o.symbol);
    }
    return Array.from(syms).sort().join(',');
  }, [alerts, paperAccount.trades, pendingOrders]);

  useEffect(() => {
    if (!watchedTriggerSymbolsKey) return;
    const symbols = watchedTriggerSymbolsKey.split(',');
    const checkQuotes = () => {
      for (const sym of symbols) {
        const q = marketAdapter.getDailyQuote(sym);
        if (q.last > 0) evaluatePriceTriggers(sym, q.last);
      }
    };
    const unsub = marketAdapter.subscribeWatchlistPrices(checkQuotes, symbols);
    return unsub;
  }, [watchedTriggerSymbolsKey, evaluatePriceTriggers]);

  const visiblePaneCount =
    layoutMode === '1x1'
      ? 1
      : layoutMode === '1x2' || layoutMode === '2x1'
        ? 2
        : layoutMode === '2x3'
          ? 6
          : layoutMode === '2x4'
            ? 8
            : 4;
  const visiblePanes = useMemo(() => panes.slice(0, visiblePaneCount), [panes, visiblePaneCount]);

  const activePane = useMemo(
    () => visiblePanes.find((p) => p.id === activePaneId) || visiblePanes[0] || panes[0],
    [visiblePanes, activePaneId, panes]
  );

  // Sync browser Fullscreen API with chart Fullview state
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFullscreenChange = () => {
      const nowFs = Boolean(document.fullscreenElement);
      setIsBrowserFullscreen(nowFs);
      if (wasBrowserFsRef.current && !nowFs) {
        setFullscreenPaneId(null);
        setFullviewShowTools(false);
      }
      wasBrowserFsRef.current = nowFs;
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const handleToggleFullscreen = useCallback(
    (paneId?: string, syncBrowserFs = true) => {
      const targetId = paneId || activePane.id;
      const shouldExit = fullscreenPaneId !== null && (!paneId || fullscreenPaneId === paneId);
      if (shouldExit) {
        setFullscreenPaneId(null);
        setFullviewShowTools(false);
        if (typeof document !== 'undefined' && document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
      } else {
        setFullscreenPaneId(targetId);
        if (syncBrowserFs && typeof document !== 'undefined' && !document.fullscreenElement) {
          document.documentElement.requestFullscreen?.().catch(() => {});
        }
      }
    },
    [activePane.id, fullscreenPaneId]
  );

  const handleToggleBrowserFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const activeWatchlist = useMemo(
    () => watchlists.find((w) => w.id === activeWatchlistId) || watchlists[0],
    [watchlists, activeWatchlistId]
  );

  const updateActivePane = useCallback(
    (updater: (pane: ChartPaneState) => ChartPaneState) => {
      setPanes((prev) =>
        prev.map((p) => (p.id === activePane.id ? updater(p) : p))
      );
    },
    [activePane.id]
  );

  // Drawing History Helpers
  const commitDrawings = useCallback((updater: (prev: DrawingObject[]) => DrawingObject[]) => {
    setDrawings((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u.slice(-29), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1];
      setDrawings((curr) => {
        setRedoStack((r) => [...r, curr]);
        return previous;
      });
      return u.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const nextState = r[r.length - 1];
      setDrawings((curr) => {
        setUndoStack((u) => [...u, curr]);
        return nextState;
      });
      return r.slice(0, -1);
    });
  }, []);

  // Global Keyboard Shortcuts (including TradingView-style Desktop Type-to-Search)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isInput =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSymbolSearchInitialQuery('');
        setActiveModal('symbol');
        return;
      }
      if (!isInput && e.key === '/') {
        e.preventDefault();
        setSymbolSearchInitialQuery('');
        setActiveModal('symbol');
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (!isInput) {
          e.preventDefault();
          handleUndo();
        }
        return;
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        if (!isInput) {
          e.preventDefault();
          handleRedo();
        }
        return;
      }
      // TradingView-style Alt+Key drawing tool & utility shortcuts (uses e.code for macOS Option compatibility)
      if (!isInput && e.altKey && !e.ctrlKey && !e.metaKey) {
        const code = e.code;
        if (e.shiftKey) {
          if (code === 'KeyH') {
            e.preventDefault();
            setDrawingsVisible((v) => {
              const next = !v;
              showToast(next ? 'Drawings shown' : 'Drawings hidden', 'Alt+Shift+H');
              return next;
            });
            return;
          }
          if (code === 'KeyL') {
            e.preventDefault();
            setStayInDrawingMode((v) => {
              const next = !v;
              showToast(
                next ? 'Stay in drawing mode: On' : 'Stay in drawing mode: Off',
                'Alt+Shift+L'
              );
              return next;
            });
            return;
          }
        } else {
          if (code === 'KeyM') {
            e.preventDefault();
            setChartSettings((s) => {
              const next = !s.magnetMode;
              showToast(next ? 'Magnet snap: On' : 'Magnet snap: Off', 'Alt+M (or hold Ctrl)');
              return { ...s, magnetMode: next };
            });
            return;
          }
          const altToolMap: Record<string, DrawingTool> = {
            KeyT: 'trendline',
            KeyH: 'hline',
            KeyJ: 'hray',
            KeyV: 'vline',
            KeyC: 'cross-line',
            KeyF: 'fibonacci',
            KeyP: 'channel',
            KeyR: 'rectangle',
            KeyE: 'ellipse',
            KeyB: 'brush',
            KeyL: 'long-position',
            KeyS: 'short-position',
            KeyA: 'arrow',
            KeyN: 'text',
            KeyW: 'measure',
          };
          const matchedTool = altToolMap[code];
          if (matchedTool) {
            e.preventDefault();
            setActiveTool((curr) => (curr === matchedTool ? 'cursor' : matchedTool));
            return;
          }
        }
      }

      if (e.key === 'Escape') {
        if (editingTextDrawing) {
          setEditingTextDrawing(null);
        } else if (pendingTextAnchor) {
          setPendingTextAnchor(null);
        } else if (editingIndicatorUid) {
          setEditingIndicatorUid(null);
        } else if (activeModal) {
          setActiveModal(null);
          setSymbolSearchInitialQuery('');
        } else if (fullscreenPaneId) {
          handleToggleFullscreen();
        } else if (activeTool !== 'cursor') {
          setActiveTool('cursor');
        }
        return;
      }

      // Desktop Type-to-Search: typing any letter or digit immediately opens Symbol Search with that character
      const isDesktop = window.innerWidth >= 768;
      const hasAnyDialogOpen = Boolean(document.querySelector('[role="dialog"]'));
      if (
        isDesktop &&
        !isInput &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !activeModal &&
        !editingTextDrawing &&
        !pendingTextAnchor &&
        !editingIndicatorUid &&
        !loginModalOpen &&
        !hasAnyDialogOpen &&
        e.key.length === 1 &&
        /^[a-zA-Z0-9]$/.test(e.key)
      ) {
        e.preventDefault();
        setSymbolSearchInitialQuery(e.key);
        setActiveModal('symbol');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeModal,
    activeTool,
    editingIndicatorUid,
    editingTextDrawing,
    fullscreenPaneId,
    handleRedo,
    handleToggleFullscreen,
    handleUndo,
    loginModalOpen,
    pendingTextAnchor,
    showToast,
  ]);

  // Handlers
  const handleSelectSymbol = (symbol: string) => {
    setRecentSymbols((prev) => {
      const next = [symbol, ...prev.filter((s) => s !== symbol)].slice(0, 6);
      try {
        window.localStorage.setItem('meridian_recent_symbols', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    if (chartSettings.syncSymbol) {
      setPanes((prev) => prev.map((p) => ({ ...p, symbol })));
    } else {
      updateActivePane((p) => ({ ...p, symbol }));
    }
  };

  const handleCrosshairTimeChange = useCallback((sourcePaneId: string, time: number | null) => {
    setSyncedCrosshair((prev) => {
      if (time === null && prev?.sourcePaneId !== sourcePaneId) return prev;
      if (prev && prev.sourcePaneId === sourcePaneId && prev.time === time) return prev;
      return { sourcePaneId, time };
    });
  }, []);

  const handleSelectTimeframe = (timeframe: Timeframe) => {
    if (chartSettings.syncTimeframe) {
      setPanes((prev) => prev.map((p) => ({ ...p, timeframe })));
    } else {
      updateActivePane((p) => ({ ...p, timeframe }));
    }
  };

  const handleSelectChartType = (chartType: ChartType) => {
    updateActivePane((p) => ({ ...p, chartType }));
  };

  const handleAddIndicator = (ind: IndicatorConfig) => {
    updateActivePane((p) => ({ ...p, indicators: [...p.indicators, ind] }));
  };

  const handleUpdateIndicator = (uid: string, patch: Partial<IndicatorConfig>) => {
    updateActivePane((p) => ({
      ...p,
      indicators: p.indicators.map((ind) => (ind.uid === uid ? { ...ind, ...patch } : ind)),
    }));
  };

  const handleRemoveIndicator = (uid: string) => {
    updateActivePane((p) => ({
      ...p,
      indicators: p.indicators.filter((ind) => ind.uid !== uid),
    }));
  };

  const handleAddComparison = (symbol: string) => {
    updateActivePane((p) => {
      if (p.comparisons.some((c) => c.symbol === symbol)) return p;
      const color =
        INDICATOR_DEFAULT_PALETTE[(p.comparisons.length + 2) % INDICATOR_DEFAULT_PALETTE.length];
      return {
        ...p,
        comparisons: [...p.comparisons, { symbol, color, visible: true }],
      };
    });
  };

  const handleToggleComparison = (symbol: string) => {
    updateActivePane((p) => ({
      ...p,
      comparisons: p.comparisons.map((c) =>
        c.symbol === symbol ? { ...c, visible: !c.visible } : c
      ),
    }));
  };

  const handleRemoveComparison = (symbol: string) => {
    updateActivePane((p) => ({
      ...p,
      comparisons: p.comparisons.filter((c) => c.symbol !== symbol),
    }));
  };

  const handleAddDrawing = (drawing: DrawingObject) => {
    commitDrawings((prev) => [...prev, drawing]);
  };

  const handleUpdateDrawing = useCallback(
    (id: string, patch: Partial<DrawingObject>) => {
      commitDrawings((prev) =>
        prev.map((d) => {
          if (d.id !== id) return d;
          if (
            patch.color !== undefined ||
            patch.lineWidth !== undefined ||
            patch.lineStyle !== undefined ||
            patch.fillColor !== undefined ||
            patch.fillOpacity !== undefined ||
            patch.showBackground !== undefined
          ) {
            saveToolStyleDefault(d.tool, {
              color: patch.color,
              lineWidth: patch.lineWidth,
              lineStyle: patch.lineStyle,
              fillColor: patch.fillColor,
              fillOpacity: patch.fillOpacity,
              showBackground: patch.showBackground,
            });
          }
          return { ...d, ...patch };
        })
      );
    },
    [commitDrawings]
  );

  const handleRemoveDrawing = (id: string) => {
    commitDrawings((prev) => prev.filter((d) => d.id !== id));
  };

  const handleClearPaneDrawings = () => {
    commitDrawings((prev) =>
      prev.filter((d) => !(d.paneId === activePane.id && d.symbol === activePane.symbol))
    );
  };

  const handleClearPaneIndicators = () => {
    updateActivePane((p) => ({ ...p, indicators: [] }));
  };

  const handleClearPaneObjects = () => {
    handleClearPaneDrawings();
    handleClearPaneIndicators();
  };

  const handleToggleDrawingVisibility = (id: string) => {
    commitDrawings((prev) =>
      prev.map((d) => (d.id === id ? { ...d, visible: !d.visible } : d))
    );
  };

  const handleUpdateDrawingColor = (id: string, color: string) => {
    commitDrawings((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        saveToolStyleDefault(d.tool, { color });
        return { ...d, color };
      })
    );
  };

  const handleAddAlert = useCallback(
    (
      symbol: string,
      condition: 'above' | 'below',
      targetPrice: number,
      note?: string,
      webhookUrl?: string
    ) => {
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
      const next: PriceAlert = {
        id: `alr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol,
        condition,
        targetPrice,
        note,
        active: true,
        createdAt: Date.now(),
      };
      if (webhookUrl && webhookUrl.trim()) {
        saveAlertWebhook(next.id, webhookUrl.trim());
      }
      setAlerts((prev) => [next, ...prev]);
      const inst = getInstrumentBySymbol(symbol);
      showToast(
        `Alert set for ${symbol}`,
        `${condition === 'above' ? 'Above' : 'Below'} ${formatPrice(targetPrice, inst.precision)}${
          webhookUrl?.trim() ? ' · Webhook linked' : ''
        }`
      );
    },
    [showToast]
  );

  const handleToggleAlert = useCallback((id: string) => {
    setAlerts((prev) =>
      prev.map((a) =>
        a.id === id
          ? a.active
            ? { ...a, active: false }
            : { ...a, active: true, triggeredAt: undefined }
          : a
      )
    );
  }, []);

  const handleUpdateAlert = useCallback(
    (
      id: string,
      patch: { targetPrice?: number; condition?: 'above' | 'below'; note?: string }
    ) => {
      setAlerts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, ...patch, active: true, triggeredAt: undefined } : a))
      );
      if (patch.targetPrice !== undefined) {
        const current = alertsRef.current.find((a) => a.id === id);
        if (current) {
          const inst = getInstrumentBySymbol(current.symbol);
          showToast(
            `Alert updated: ${current.symbol}`,
            `Target ${formatPrice(patch.targetPrice, inst.precision)}`
          );
        }
      }
    },
    [showToast]
  );

  const handleDeleteAlert = useCallback((id: string) => {
    deleteAlertWebhook(id);
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const handlePlacePendingOrder = useCallback(
    (ord: Omit<PendingPaperOrder, 'id' | 'createdAt'>) => {
      const next: PendingPaperOrder = {
        ...ord,
        id: `po-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
      };
      setPendingOrders((prev) => [next, ...prev]);
      const inst = getInstrumentBySymbol(ord.symbol);
      showToast(
        `${ord.orderType.toUpperCase()} order queued: ${ord.symbol}`,
        `${ord.side.toUpperCase()} $${ord.notionalUsd.toFixed(0)} @ ${formatPrice(ord.triggerPrice, inst.precision)}`
      );
    },
    [showToast]
  );

  const handleCancelPendingOrder = useCallback((orderId: string) => {
    setPendingOrders((prev) => prev.filter((o) => o.id !== orderId));
  }, []);

  const handlePlacePaperTrade = useCallback(
    (params: {
      symbol: string;
      side: 'long' | 'short';
      notionalUsd: number;
      entryPrice: number;
      stopLoss?: number;
      takeProfit?: number;
      note?: string;
    }) => {
      const qty = params.notionalUsd / params.entryPrice;
      const trade: PaperTrade = {
        id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol: params.symbol,
        side: params.side,
        entryPrice: params.entryPrice,
        qty,
        notionalUsd: params.notionalUsd,
        openedAt: Date.now(),
        stopLoss: params.stopLoss,
        takeProfit: params.takeProfit,
        status: 'open',
        note: params.note,
      };
      setPaperAccount((prev) => ({
        ...prev,
        trades: [trade, ...prev.trades],
      }));
      const inst = getInstrumentBySymbol(params.symbol);
      showToast(
        `Paper ${params.side.toUpperCase()} opened: ${params.symbol}`,
        `$${params.notionalUsd.toFixed(0)} @ ${formatPrice(params.entryPrice, inst.precision)}`
      );
    },
    [showToast]
  );

  const handleUpdatePaperTrade = useCallback(
    (
      tradeId: string,
      patch: { stopLoss?: number; takeProfit?: number; note?: string }
    ) => {
      let updatedTrade: PaperTrade | null = null;
      setPaperAccount((prev) => ({
        ...prev,
        trades: prev.trades.map((tr) => {
          if (tr.id !== tradeId || tr.status !== 'open') return tr;
          const next: PaperTrade = {
            ...tr,
            ...('stopLoss' in patch ? { stopLoss: patch.stopLoss } : {}),
            ...('takeProfit' in patch ? { takeProfit: patch.takeProfit } : {}),
            ...('note' in patch ? { note: patch.note } : {}),
          };
          updatedTrade = next;
          return next;
        }),
      }));
      if (updatedTrade) {
        const u = updatedTrade as PaperTrade;
        const inst = getInstrumentBySymbol(u.symbol);
        const parts: string[] = [];
        if (u.takeProfit) parts.push(`TP ${formatPrice(u.takeProfit, inst.precision)}`);
        if (u.stopLoss) parts.push(`SL ${formatPrice(u.stopLoss, inst.precision)}`);
        showToast(
          `Updated ${u.symbol} ${u.side.toUpperCase()}`,
          parts.length > 0 ? parts.join(' · ') : 'Cleared bracket levels'
        );
      }
    },
    [showToast]
  );

  const handleClosePaperTrade = useCallback(
    (tradeId: string, exitPrice: number) => {
      let closedInfo: { symbol: string; side: 'long' | 'short'; pnl: number } | null = null;
      setPaperAccount((prev) => {
        let delta = 0;
        const nextTrades = prev.trades.map((tr) => {
          if (tr.id !== tradeId || tr.status !== 'open') return tr;
          const dir = tr.side === 'long' ? 1 : -1;
          const pnl = (exitPrice - tr.entryPrice) * tr.qty * dir;
          delta += pnl;
          closedInfo = { symbol: tr.symbol, side: tr.side, pnl };
          return {
            ...tr,
            status: 'closed' as const,
            exitPrice,
            closedAt: Date.now(),
            exitReason: 'manual' as const,
            realizedPnl: pnl,
          };
        });
        if (!closedInfo) return prev;
        return {
          ...prev,
          balance: prev.balance + delta,
          trades: nextTrades,
        };
      });
      if (closedInfo) {
        const info = closedInfo as { symbol: string; side: 'long' | 'short'; pnl: number };
        showToast(
          `Closed ${info.symbol} ${info.side.toUpperCase()}`,
          `Realized PnL: ${info.pnl >= 0 ? '+' : ''}$${info.pnl.toFixed(2)}`
        );
      }
    },
    [showToast]
  );

  const handlePartialClosePaperTrade = useCallback(
    (tradeId: string, exitPrice: number, fraction = 0.5) => {
      if (!Number.isFinite(exitPrice) || exitPrice <= 0) return;
      const safeFrac = Math.min(0.9, Math.max(0.1, fraction));
      let partialInfo: { symbol: string; side: 'long' | 'short'; pnl: number; pct: number } | null = null;
      const now = Date.now();
      setPaperAccount((prev) => {
        const target = prev.trades.find((tr) => tr.id === tradeId && tr.status === 'open');
        if (!target) return prev;
        const dir = target.side === 'long' ? 1 : -1;
        const closeQty = target.qty * safeFrac;
        const remQty = target.qty - closeQty;
        const closeNotional = target.notionalUsd * safeFrac;
        const remNotional = target.notionalUsd - closeNotional;
        const pnl = (exitPrice - target.entryPrice) * closeQty * dir;
        const pctLabel = Math.round(safeFrac * 100);
        partialInfo = { symbol: target.symbol, side: target.side, pnl, pct: pctLabel };

        const closedLeg: PaperTrade = {
          id: `pt-${now}-c${Math.random().toString(36).slice(2, 5)}`,
          symbol: target.symbol,
          side: target.side,
          entryPrice: target.entryPrice,
          qty: closeQty,
          notionalUsd: closeNotional,
          openedAt: target.openedAt,
          stopLoss: target.stopLoss,
          takeProfit: target.takeProfit,
          status: 'closed',
          exitPrice,
          closedAt: now,
          exitReason: 'manual',
          realizedPnl: pnl,
          note: target.note ? `${target.note} · ${pctLabel}% TP` : `${pctLabel}% Partial TP`,
        };

        const remainingLeg: PaperTrade = {
          id: `pt-${now}-r${Math.random().toString(36).slice(2, 5)}`,
          symbol: target.symbol,
          side: target.side,
          entryPrice: target.entryPrice,
          qty: remQty,
          notionalUsd: remNotional,
          openedAt: target.openedAt,
          stopLoss: target.stopLoss,
          takeProfit: target.takeProfit,
          status: 'open',
          note: target.note,
        };

        const nextTrades = prev.trades.flatMap((tr) =>
          tr.id === tradeId ? [remainingLeg, closedLeg] : [tr]
        );
        return {
          ...prev,
          balance: prev.balance + pnl,
          trades: nextTrades,
        };
      });
      if (partialInfo) {
        const info = partialInfo as { symbol: string; side: 'long' | 'short'; pnl: number; pct: number };
        showToast(
          `Took ${info.pct}% TP on ${info.symbol} ${info.side.toUpperCase()}`,
          `Realized PnL: ${info.pnl >= 0 ? '+' : ''}$${info.pnl.toFixed(2)}`
        );
      }
    },
    [showToast]
  );

  const handleReplayStateChange = useCallback(
    (paneId: string, state: { active: boolean; currentPrice: number | null }) => {
      setReplayStatesByPane((prev) => {
        const cur = prev[paneId];
        if (cur && cur.active === state.active && cur.currentPrice === state.currentPrice) {
          return prev;
        }
        return { ...prev, [paneId]: state };
      });
    },
    []
  );

  const handleReplayBarStep = useCallback(
    (symbol: string, bar: OHLCVBar) => {
      evaluatePriceRangeTriggers(symbol, bar.low, bar.high, bar.close, false);
    },
    [evaluatePriceRangeTriggers]
  );

  const handleResetPaperAccount = useCallback(() => {
    if (authUser && authUser.emailVerified && cloudBootstrappedUid === authUser.uid) {
      lastCloudTradesRef.current = [];
      void clearCloudPaperTrades(authUser.uid).catch((err) => {
        setCloudError(err instanceof Error ? err.message : 'Failed clearing cloud paper trades.');
      });
    }
    setPaperAccount(DEFAULT_PAPER_ACCOUNT);
    showToast('Paper account reset to $100,000');
  }, [authUser, cloudBootstrappedUid, showToast]);

  const panesRef = useRef(panes);
  panesRef.current = panes;

  const handleBarsLoaded = useCallback(
    (
      paneId: string,
      bars: OHLCVBar[],
      source: DataSourceMode,
      provider: string,
      marketStatus?: 'open' | 'closed'
    ) => {
      const pane = panesRef.current.find((p) => p.id === paneId);
      setPaneMarketMeta((prev) => ({
        ...prev,
        [paneId]: { symbol: pane?.symbol, bars, source, provider, marketStatus },
      }));
      const lastBar = bars[bars.length - 1];
      if (pane && lastBar) {
        evaluatePriceTriggers(pane.symbol, lastBar.close);
      }
    },
    [evaluatePriceTriggers]
  );

  // Watchlist Handlers
  const handleCreateWatchlist = (name: string) => {
    const id = `wl-${Date.now()}`;
    setWatchlists((prev) => [...prev, { id, name, symbols: [activePane.symbol] }]);
    setActiveWatchlistId(id);
  };

  const handleDeleteWatchlist = (id: string) => {
    setWatchlists((prev) => {
      const remaining = prev.filter((w) => w.id !== id);
      if (remaining.length === 0) return prev;
      if (activeWatchlistId === id) {
        setActiveWatchlistId(remaining[0].id);
      }
      return remaining;
    });
  };

  const handleAddSymbolToWatchlist = (symbol: string) => {
    setWatchlists((prev) =>
      prev.map((w) =>
        w.id === activeWatchlist.id && !w.symbols.includes(symbol)
          ? { ...w, symbols: [...w.symbols, symbol] }
          : w
      )
    );
  };

  const handleRemoveSymbolFromWatchlist = (symbol: string) => {
    setWatchlists((prev) =>
      prev.map((w) =>
        w.id === activeWatchlist.id
          ? { ...w, symbols: w.symbols.filter((s) => s !== symbol) }
          : w
      )
    );
  };

  const handleReorderWatchlistSymbols = (symbols: string[]) => {
    setWatchlists((prev) =>
      prev.map((w) => (w.id === activeWatchlist.id ? { ...w, symbols } : w))
    );
  };

  // Theme Customization Handlers
  const handleUpdateThemeToken = (
    key: keyof ThemeTokens,
    value: string,
    targetMode?: 'light' | 'dark'
  ) => {
    const modeKey = targetMode || effectiveMode;
    setCustomThemeOverrides((prev) => ({
      ...prev,
      [modeKey]: {
        ...(prev[modeKey] || {}),
        [key]: value,
      },
    }));
  };

  const handleResetThemeOverrides = (targetMode?: 'light' | 'dark') => {
    const modeKey = targetMode || effectiveMode;
    setCustomThemeOverrides((prev) => {
      const next = { ...prev };
      delete next[modeKey];
      return next;
    });
  };

  // Templates & Layouts Handlers
  const handleSaveTemplate = (name: string) => {
    const activeSymbol = activePane.symbol.toUpperCase();
    const canvasDrawings = drawings
      .filter((d) => d.symbol.toUpperCase() === activeSymbol && d.paneId === activePane.id)
      .map((d) => ({ ...d, points: d.points.map((pt) => ({ ...pt })) }));
    const tpl: ChartTemplate = {
      id: `tpl-${Date.now()}`,
      name,
      createdAt: Date.now(),
      symbol: activePane.symbol,
      chartType: activePane.chartType,
      timeframe: activePane.timeframe,
      indicators: activePane.indicators.map((ind) => ({
        ...ind,
        params: { ...ind.params },
      })),
      chartSettings: { ...chartSettings },
      drawings: canvasDrawings,
    };
    setTemplates((prev) => [tpl, ...prev]);
    showToast('Canvas saved as template', name);
  };

  const handleApplyTemplate = (tpl: ChartTemplate) => {
    const targetSymbol = tpl.symbol || activePane.symbol;
    updateActivePane((p) => ({
      ...p,
      symbol: targetSymbol,
      chartType: tpl.chartType,
      timeframe: tpl.timeframe,
      indicators: tpl.indicators.map((ind) => ({
        ...ind,
        uid: `${ind.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      })),
    }));
    setChartSettings(tpl.chartSettings);
    if (Array.isArray(tpl.drawings)) {
      setDrawings((prev) => {
        const remaining = prev.filter(
          (d) =>
            !(
              d.symbol.toUpperCase() === targetSymbol.toUpperCase() &&
              d.paneId === activePane.id
            )
        );
        const restored = tpl.drawings!.map((d) => ({
          ...d,
          id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          paneId: activePane.id,
          symbol: targetSymbol,
          createdAt: Date.now(),
          points: d.points.map((pt) => ({ ...pt })),
        }));
        return [...remaining, ...restored];
      });
    }
    showToast('Canvas template applied', tpl.name);
  };

  const handleSaveLayout = (name: string) => {
    const ly: SavedWorkspaceLayout = {
      id: `ly-${Date.now()}`,
      name,
      updatedAt: Date.now(),
      layoutMode,
      panes,
      drawings,
    };
    setSavedLayouts((prev) => [ly, ...prev]);
  };

  const handleRestoreLayout = (ly: SavedWorkspaceLayout) => {
    setFullscreenPaneId(null);
    setLayoutMode(ly.layoutMode);
    setPanes(ensureMinimumPanes(ly.panes, 8));
    setDrawings(ly.drawings);
    if (ly.panes[0]) setActivePaneId(ly.panes[0].id);
  };

  // Export / Import / Reset Workspace
  const handleExportWorkspace = useCallback(() => {
    const json = buildWorkspaceBackupJson({
      themeMode,
      customThemeOverrides,
      chartSettings,
      layoutMode,
      panes,
      activePaneId,
      watchlists,
      activeWatchlistId,
      drawings,
      templates,
      savedLayouts,
      alerts,
      paperAccount,
      profile,
    });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meridian-chart-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Workspace backup exported');
  }, [
    themeMode,
    customThemeOverrides,
    chartSettings,
    layoutMode,
    panes,
    activePaneId,
    watchlists,
    activeWatchlistId,
    drawings,
    templates,
    savedLayouts,
    alerts,
    paperAccount,
    profile,
    showToast,
  ]);

  const handleImportWorkspace = useCallback(
    (jsonText: string): boolean => {
      const data = parseWorkspaceBackupJson(jsonText);
      if (!data) return false;
      if (data.themeMode) setThemeMode(data.themeMode);
      if (data.customThemeOverrides) setCustomThemeOverrides(data.customThemeOverrides);
      if (data.chartSettings) {
        setChartSettings({
          ...DEFAULT_CHART_CUSTOM_SETTINGS,
          ...data.chartSettings,
          timezone: data.chartSettings.timezone === 'utc' ? 'utc' : 'local',
          showSessions: Boolean(data.chartSettings.showSessions),
          syncCrosshair: data.chartSettings.syncCrosshair !== false,
          syncSymbol: Boolean(data.chartSettings.syncSymbol),
        });
      }
      if (data.layoutMode) setLayoutMode(data.layoutMode);
      if (Array.isArray(data.panes) && data.panes.length > 0) {
        setPanes(ensureMinimumPanes(data.panes, 8));
      }
      if (data.activePaneId) setActivePaneId(data.activePaneId);
      if (Array.isArray(data.watchlists) && data.watchlists.length > 0)
        setWatchlists(data.watchlists);
      if (data.activeWatchlistId) setActiveWatchlistId(data.activeWatchlistId);
      if (Array.isArray(data.drawings)) setDrawings(data.drawings);
      if (Array.isArray(data.templates)) setTemplates(data.templates);
      if (Array.isArray(data.savedLayouts)) setSavedLayouts(data.savedLayouts);
      if (Array.isArray(data.alerts)) setAlerts(data.alerts);
      if (data.paperAccount && Array.isArray(data.paperAccount.trades)) {
        setPaperAccount(data.paperAccount);
      }
      if (data.profile) setProfile(data.profile);
      showToast('Workspace backup restored');
      return true;
    },
    [showToast]
  );

  const handleImportBackupFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const ok = handleImportWorkspace(String(reader.result || ''));
        if (!ok) {
          showToast('Invalid backup file', 'Please select a valid Meridian Chart JSON backup.');
        }
      };
      reader.readAsText(file);
    },
    [handleImportWorkspace, showToast]
  );

  const handleResetWorkspace = () => {
    setThemeMode('light');
    setCustomThemeOverrides({});
    setChartSettings(DEFAULT_CHART_CUSTOM_SETTINGS);
    setLayoutMode('1x1');
    const freshPanes = createDefaultPanes();
    setPanes(freshPanes);
    setActivePaneId(freshPanes[0].id);
    setWatchlists(DEFAULT_WATCHLISTS);
    setActiveWatchlistId(DEFAULT_WATCHLISTS[0].id);
    setDrawings([]);
    setAlerts([]);
    setPaperAccount(DEFAULT_PAPER_ACCOUNT);
    setUndoStack([]);
    setRedoStack([]);
    setProfile(DEFAULT_PROFILE);
  };

  const rawActiveMeta = paneMarketMeta[activePane.id];
  const activeMeta =
    rawActiveMeta && (!rawActiveMeta.symbol || rawActiveMeta.symbol === activePane.symbol)
      ? rawActiveMeta
      : {
          symbol: activePane.symbol,
          bars: [],
          source: 'historical' as DataSourceMode,
          provider: 'Market Feed',
          marketStatus: undefined,
        };

  const activePaneDrawingCount = drawings.filter(
    (d) => d.paneId === activePane.id && d.symbol === activePane.symbol
  ).length;

  const openPaperTrades = useMemo(
    () => paperAccount.trades.filter((t) => t.status === 'open'),
    [paperAccount.trades]
  );

  const openPaperPnl = useMemo(() => {
    const activeReplay = replayStatesByPane[activePane.id];
    const activeClose =
      activeReplay?.active && activeReplay.currentPrice
        ? activeReplay.currentPrice
        : activeMeta.bars[activeMeta.bars.length - 1]?.close || 0;
    let total = 0;
    for (const tr of openPaperTrades) {
      const px =
        tr.symbol.toUpperCase() === activePane.symbol.toUpperCase() && activeClose > 0
          ? activeClose
          : marketAdapter.getDailyQuote(tr.symbol).last;
      if (px > 0) {
        total += (px - tr.entryPrice) * tr.qty * (tr.side === 'long' ? 1 : -1);
      }
    }
    return total;
  }, [openPaperTrades, activePane.id, activePane.symbol, activeMeta.bars, replayStatesByPane]);

  const gridClass =
    fullscreenPaneId !== null
      ? 'grid-cols-1 grid-rows-1'
      : layoutMode === '1x1'
        ? 'grid-cols-1 grid-rows-1'
        : layoutMode === '1x2'
          ? 'grid-cols-2 grid-rows-1'
          : layoutMode === '2x1'
            ? 'grid-cols-1 grid-rows-2'
            : layoutMode === '2x3'
              ? 'grid-cols-2 lg:grid-cols-3 grid-rows-3 lg:grid-rows-2'
              : layoutMode === '2x4'
                ? 'grid-cols-2 lg:grid-cols-4 grid-rows-4 lg:grid-rows-2'
                : 'grid-cols-2 grid-rows-2';

  const displayedPanes =
    fullscreenPaneId !== null
      ? visiblePanes.filter((p) => p.id === fullscreenPaneId)
      : visiblePanes;

  if (!authReady) {
    return (
      <div
        className="fixed inset-0 h-dvh w-full flex flex-col items-center justify-center gap-3 select-none"
        style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
      >
        <BrandMark className="w-8 h-8" />
        <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Restoring session…
        </div>
      </div>
    );
  }

  if (showAdminPage) {
    return (
      <Suspense
        fallback={
          <div
            className="fixed inset-0 h-dvh w-full flex flex-col items-center justify-center gap-3 select-none"
            style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
          >
            <BrandMark className="w-8 h-8" />
            <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Loading admin console…
            </div>
          </div>
        }
      >
        <AdminPage
          authUser={authUser}
          isAdmin={isAdmin}
          checkingAdmin={checkingAdmin}
          onBackToChart={closeAdminPage}
          onSignInGoogle={handleSignInGoogle}
          onPlatformConfigUpdated={(cfg) => {
            setPlatformConfig(cfg);
            setBannerDismissed(false);
          }}
        />
      </Suspense>
    );
  }

  if (
    (!authUser && !guestMode) ||
    (authUser && !authUser.emailVerified && !guestMode) ||
    ((!authUser || !authUser.emailVerified) && loginModalOpen)
  ) {
    return (
      <>
        <LoginScreen
          effectiveMode={effectiveMode}
          authBusy={authBusy}
          authError={authError}
          authNotice={authNotice}
          pendingVerificationUser={authUser && !authUser.emailVerified ? authUser : null}
          canReturnToGuest={guestMode}
          winterMode={winterMode}
          onSignInGoogle={handleSignInGoogle}
          onSignInRedirectFallback={handleSignInGoogleRedirect}
          onSignInEmail={handleSignInEmail}
          onRegisterEmail={handleRegisterEmail}
          onResetPassword={handleResetPassword}
          onResendVerification={handleResendVerification}
          onCheckVerification={handleCheckVerification}
          onSignOut={handleSignOutGoogle}
          onClearAuthFeedback={clearAuthFeedback}
          onContinueGuest={handleContinueGuest}
          onToggleTheme={() => setThemeMode(effectiveMode === 'dark' ? 'light' : 'dark')}
          onToggleWinterMode={() =>
            handleChangeWinterMode(
              winterMode === 'festive' ? 'snow' : winterMode === 'snow' ? 'off' : 'festive'
            )
          }
        />
        <WinterEffectsLayer mode={winterMode} effectiveMode={effectiveMode} interactivePiles />
      </>
    );
  }

  const activeReplayState = replayStatesByPane[activePane.id];
  const activeExecutionPrice =
    activeReplayState?.active && activeReplayState.currentPrice
      ? activeReplayState.currentPrice
      : activeMeta.bars[activeMeta.bars.length - 1]?.close ||
        marketAdapter.getDailyQuote(activePane.symbol).last;

  return (
    <div
      className="fixed inset-0 h-dvh w-full overflow-hidden flex flex-col"
      style={{
        backgroundColor: 'var(--bg-app)',
        backgroundImage: 'var(--bg-app-gradient)',
        color: 'var(--text-primary)',
      }}
    >
      {platformConfig.maintenanceMode && !isAdmin ? (
        <FloatingAnnouncement
          tone="maintenance"
          message="Scheduled maintenance is in progress | Live charts remain viewable while account changes pause temporarily"
          winterActive={winterMode !== 'off'}
          effectiveMode={effectiveMode}
        />
      ) : (
        platformConfig.announcementEnabled &&
        platformConfig.announcementText.trim().length > 0 &&
        !bannerDismissed && (
          <FloatingAnnouncement
            tone={platformConfig.announcementTone}
            message={platformConfig.announcementText}
            onDismiss={() => setBannerDismissed(true)}
            winterActive={winterMode !== 'off'}
            effectiveMode={effectiveMode}
          />
        )
      )}
      {/* Render ONLY the active viewport workspace to avoid duplicate charts, fetches, and WebSockets */}
      {isDesktop ? (
      <div className="relative flex flex-col flex-1 min-h-0 w-full overflow-hidden">
        {fullscreenPaneId === null && (
        <div className="absolute top-0 inset-x-0 z-40 pointer-events-none">
        <TopNav
          activeSymbol={activePane.symbol}
          activeTimeframe={activePane.timeframe}
          activeChartType={activePane.chartType}
          indicatorCount={activePane.indicators.length}
          compareCount={activePane.comparisons.length}
          alertCount={alerts.filter((a) => a.active && !a.triggeredAt).length}
          openPaperCount={openPaperTrades.length}
          openPaperPnl={openPaperPnl}
          showSessions={Boolean(chartSettings.showSessions)}
          syncCrosshair={chartSettings.syncCrosshair !== false}
          syncSymbol={Boolean(chartSettings.syncSymbol)}
          syncTimeframe={Boolean(chartSettings.syncTimeframe)}
          syncDrawings={chartSettings.syncDrawings !== false}
          syncDateRange={Boolean(chartSettings.syncDateRange)}
          syncReplay={Boolean(chartSettings.syncReplay)}
          marketsOpen={marketsOpen}
          orderBookOpen={showOrderBook}
          isFullscreen={fullscreenPaneId !== null}
          layoutMode={layoutMode}
          themeMode={themeMode}
          canUndo={undoStack.length > 0}
          canRedo={redoStack.length > 0}
          profile={profile}
          authUser={authUser}
          cloudSyncing={cloudSyncing}
          isAdmin={isAdmin}
          onOpenAdmin={openAdminPage}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
          onOpenLogin={() => {
            setAuthError(null);
            setLoginModalOpen(true);
          }}
          onOpenSymbolSearch={() => setActiveModal('symbol')}
          onSelectTimeframe={handleSelectTimeframe}
          onSelectChartType={handleSelectChartType}
          onOpenIndicators={() => setActiveModal('indicators')}
          onOpenScriptEditor={() => setActiveModal('script')}
          onOpenCompare={() => setActiveModal('compare')}
          onOpenAlerts={() => setActiveModal('alerts')}
          onOpenPaper={() => setActiveModal('paper')}
          mt5Connected={mt5Overview.connected}
          mt5PositionsCount={mt5Overview.positions.length}
          onOpenMt5={() => setActiveModal('mt5')}
          onOpenBacktest={() => setActiveModal('backtest')}
          onOpenOrderBook={() => setShowOrderBook((prev) => !prev)}
          onToggleMarkets={() => setMarketsOpen((prev) => !prev)}
          onToggleFullscreen={() => handleToggleFullscreen(activePane.id, true)}
          onTakeSnapshot={() => setDesktopSnapshotCommand((n) => n + 1)}
          onOpenShare={() => setDesktopShareCommand((n) => n + 1)}
          onToggleQuickTrade={() => setDesktopTradeDockNonce((n) => n + 1)}
          onToggleReplay={() => setDesktopReplayNonce((n) => n + 1)}
          onOpenInfo={() => setShowOrderBook((prev) => !prev)}
          onToggleSessions={() =>
            setChartSettings((s) => ({ ...s, showSessions: !s.showSessions }))
          }
          onToggleSyncCrosshair={() =>
            setChartSettings((s) => ({ ...s, syncCrosshair: s.syncCrosshair === false }))
          }
          onToggleSyncSymbol={() =>
            setChartSettings((s) => ({ ...s, syncSymbol: !s.syncSymbol }))
          }
          onToggleSyncTimeframe={() =>
            setChartSettings((s) => ({ ...s, syncTimeframe: !s.syncTimeframe }))
          }
          onToggleSyncDrawings={() =>
            setChartSettings((s) => ({ ...s, syncDrawings: s.syncDrawings === false }))
          }
          onToggleSyncDateRange={() =>
            setChartSettings((s) => ({ ...s, syncDateRange: !s.syncDateRange }))
          }
          onToggleSyncReplay={() =>
            setChartSettings((s) => ({ ...s, syncReplay: !s.syncReplay }))
          }
          onSelectLayout={(mode) => {
            setFullscreenPaneId(null);
            setPanes((prev) => ensureMinimumPanes(prev, 8));
            setLayoutMode(mode);
          }}
          onOpenLayoutModal={() => setActiveModal('layouts')}
          onOpenTemplates={() => setActiveModal('templates')}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onChangeThemeMode={setThemeMode}
          winterMode={winterMode}
          onChangeWinterMode={handleChangeWinterMode}
          onOpenSettings={() => setActiveModal('settings')}
          onOpenProfile={() => setActiveModal('profile')}
        />
        </div>
        )}

        <div className="relative flex flex-1 min-h-0 overflow-hidden">
          {(fullscreenPaneId === null || fullviewShowTools) && (
          <div
            className={`hidden md:flex items-center absolute left-3.5 z-30 pointer-events-none ${
              fullscreenPaneId === null ? 'top-[110px] bottom-2.5' : 'top-3 bottom-3'
            }`}
          >
          <LeftDrawingToolbar
            floating={true}
            activeTool={activeTool}
            onSelectTool={setActiveTool}
            magnetMode={chartSettings.magnetMode}
            snapMode={chartSettings.snapMode || (chartSettings.magnetMode ? 'weak' : 'off')}
            onSetSnapMode={handleSetSnapMode}
            onToggleMagnet={() => {
              const current = chartSettings.snapMode || (chartSettings.magnetMode ? 'weak' : 'off');
              handleSetSnapMode(current === 'off' ? 'weak' : 'off');
            }}
            angleSnap={Boolean(chartSettings.angleSnap)}
            onToggleAngleSnap={handleToggleAngleSnap}
            stayInDrawingMode={stayInDrawingMode}
            onToggleStayInDrawingMode={() => setStayInDrawingMode((v) => !v)}
            drawingsVisible={drawingsVisible}
            onToggleDrawingsVisible={() => setDrawingsVisible((v) => !v)}
            drawingColor={drawingColor}
            onChangeDrawingColor={handleChangeDrawingColor}
            drawingLineWidth={drawingLineWidth}
            onChangeDrawingLineWidth={handleChangeDrawingLineWidth}
            drawingLineStyle={drawingLineStyle}
            onChangeDrawingLineStyle={handleChangeDrawingLineStyle}
            onApplyDrawingStyleToAll={handleApplyDrawingStyleToAll}
            onClearPaneDrawings={handleClearPaneDrawings}
            onClearPaneIndicators={handleClearPaneIndicators}
            onClearAllPaneObjects={handleClearPaneObjects}
            drawingCount={activePaneDrawingCount}
            indicatorCount={activePane.indicators.length}
            themeMode={themeMode}
            effectiveMode={effectiveMode}
            themeTokens={themeTokens}
            chartSettings={chartSettings}
            onChangeThemeMode={setThemeMode}
            onUpdateChartSettings={(patch) =>
              setChartSettings((prev) => ({ ...prev, ...patch }))
            }
            onResetChartColors={() =>
              setChartSettings((prev) => ({
                ...prev,
                useCustomChartColors: false,
                chartBgOverride: undefined,
                bullishOverride: undefined,
                bearishOverride: undefined,
                gridlineOverride: undefined,
                crosshairOverride: undefined,
              }))
            }
          />
          </div>
          )}

          {/* Center Chart Area */}
          <main
            className={`relative flex-1 min-w-0 flex flex-col overflow-hidden ${
              fullscreenPaneId !== null
                ? 'p-0'
                : visiblePanes.length > 1
                  ? marketsOpen
                    ? 'pt-[108px] pb-1.5 pl-[74px] pr-2.5'
                    : 'pt-[108px] pb-1.5 pl-[74px] pr-3.5'
                  : marketsOpen
                    ? 'pt-0 pb-1.5 pl-0 pr-2.5'
                    : 'pt-0 pb-1.5 pl-0 pr-3.5'
            }`}
          >
            <div
              className={`flex-1 min-h-0 grid ${gridClass} ${
                fullscreenPaneId !== null
                  ? 'gap-0 rounded-none'
                  : visiblePanes.length > 1
                    ? 'gap-2 rounded-2xl'
                    : 'gap-0 rounded-none'
              } overflow-hidden`}
              style={{ backgroundColor: 'transparent' }}
            >
              {displayedPanes.map((pane) => (
                <ChartPane
                  key={pane.id}
                  pane={pane}
                  isActive={pane.id === activePane.id}
                  showPaneBorder={visiblePanes.length > 1 && fullscreenPaneId === null}
                  floatingTopBar={fullscreenPaneId === null && visiblePanes.length === 1}
                  isFullscreen={fullscreenPaneId === pane.id}
                  onToggleFullscreen={() => handleToggleFullscreen(pane.id, false)}
                  onSelectPane={() => setActivePaneId(pane.id)}
                  themeTokens={themeTokens}
                  chartSettings={chartSettings}
                  activeTool={pane.id === activePane.id ? activeTool : 'cursor'}
                  drawingColor={drawingColor}
                  drawingLineWidth={drawingLineWidth}
                  drawingLineStyle={drawingLineStyle}
                  drawingsVisible={drawingsVisible}
                  drawings={
                    chartSettings.syncDrawings === false
                      ? drawings.filter((d) => d.paneId === pane.id)
                      : drawings
                  }
                  alerts={alerts}
                  paperTrades={paperAccount.trades}
                  syncedCrosshairTime={
                    syncedCrosshair && syncedCrosshair.sourcePaneId !== pane.id
                      ? syncedCrosshair.time
                      : null
                  }
                  onCrosshairTimeChange={handleCrosshairTimeChange}
                  dateRangeCommand={dateRangeCommand}
                  snapshotCommand={pane.id === activePane.id ? desktopSnapshotCommand : undefined}
                  replayToggleNonce={
                    chartSettings.syncReplay || pane.id === activePane.id
                      ? desktopReplayNonce
                      : undefined
                  }
                  shareCommand={pane.id === activePane.id ? desktopShareCommand : undefined}
                  tradeDockToggleNonce={pane.id === activePane.id ? desktopTradeDockNonce : undefined}
                  onAddDrawing={handleAddDrawing}
                  onUpdateDrawing={handleUpdateDrawing}
                  onRemoveDrawing={handleRemoveDrawing}
                  onClearPaneDrawings={handleClearPaneDrawings}
                  onRequestTextInput={(paneId, symbol, point, tool, points) =>
                    setPendingTextAnchor({ paneId, symbol, point, tool, points })
                  }
                  onEditDrawingText={(drawing) => setEditingTextDrawing(drawing)}
                  onToolComplete={() => {
                    if (!stayInDrawingMode) setActiveTool('cursor');
                  }}
                  onBarsLoaded={handleBarsLoaded}
                  onOpenSymbolSearch={() => {
                    setActivePaneId(pane.id);
                    setSymbolSearchInitialQuery('');
                    setActiveModal('symbol');
                  }}
                  onOpenIndicatorSettings={(uid) => {
                    setActivePaneId(pane.id);
                    setEditingIndicatorUid(uid);
                  }}
                  onOpenChartSettings={() => {
                    setActivePaneId(pane.id);
                    setActiveModal('settings');
                  }}
                  onUpdateIndicator={(uid, patch) => {
                    setActivePaneId(pane.id);
                    setPanes((prev) =>
                      prev.map((p) =>
                        p.id === pane.id
                          ? {
                              ...p,
                              indicators: p.indicators.map((ind) =>
                                ind.uid === uid ? { ...ind, ...patch } : ind
                              ),
                            }
                          : p
                      )
                    );
                  }}
                  onRemoveIndicator={(uid) => {
                    setActivePaneId(pane.id);
                    setPanes((prev) =>
                      prev.map((p) =>
                        p.id === pane.id
                          ? { ...p, indicators: p.indicators.filter((ind) => ind.uid !== uid) }
                          : p
                      )
                    );
                  }}
                  onSelectTimeframe={(tf) =>
                    setPanes((prev) =>
                      prev.map((p) => (p.id === pane.id ? { ...p, timeframe: tf } : p))
                    )
                  }
                  paperEquity={paperAccount.balance + openPaperPnl}
                  onPlacePaperTrade={handlePlacePaperTrade}
                  onUpdatePaperTrade={handleUpdatePaperTrade}
                  onClosePaperTrade={handleClosePaperTrade}
                  onPartialClosePaperTrade={handlePartialClosePaperTrade}
                  onAddAlert={handleAddAlert}
                  onUpdateAlert={handleUpdateAlert}
                  onDeleteAlert={handleDeleteAlert}
                  onReplayStateChange={handleReplayStateChange}
                  onReplayBarStep={handleReplayBarStep}
                  onUpdateChartSettings={(patch) =>
                    setChartSettings((prev) => ({ ...prev, ...patch }))
                  }
                />
              ))}
            </div>
            {/* Floating Fullview Control Pill */}
            {fullscreenPaneId !== null && (
              <div
                className="meridian-capsule meridian-popover-enter absolute top-3 z-50 flex items-center gap-1.5 h-10 px-2 rounded-full select-none"
                style={{
                  right: chartSettings.priceScalePosition === 'left' ? 16 : 84,
                }}
              >
                <span
                  className="text-xs font-bold tracking-tight pl-2 pr-1 font-mono-tabular"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {(displayedPanes[0] || activePane).symbol}
                </span>
                <span
                  className="text-[11px] font-mono-tabular font-semibold px-2 py-0.5 rounded-full"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  {(displayedPanes[0] || activePane).timeframe}
                </span>

                <span className="h-4 w-px mx-0.5" style={{ backgroundColor: 'var(--border-color)' }} />

                <button
                  type="button"
                  onClick={() => setFullviewShowTools((v) => !v)}
                  className="meridian-btn-icon w-8 h-8"
                  style={{
                    backgroundColor: fullviewShowTools ? 'var(--accent-soft)' : 'transparent',
                    color: fullviewShowTools ? 'var(--accent-primary)' : 'var(--text-primary)',
                  }}
                  title={fullviewShowTools ? 'Hide drawing toolbar' : 'Show drawing toolbar'}
                  aria-label={fullviewShowTools ? 'Hide drawing toolbar' : 'Show drawing toolbar'}
                  aria-pressed={fullviewShowTools}
                >
                  <PanelLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleToggleBrowserFullscreen}
                  className="meridian-btn-icon w-8 h-8"
                  style={{
                    backgroundColor: isBrowserFullscreen ? 'var(--accent-soft)' : 'transparent',
                    color: isBrowserFullscreen ? 'var(--accent-primary)' : 'var(--text-primary)',
                  }}
                  title={isBrowserFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
                  aria-label={isBrowserFullscreen ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
                >
                  {isBrowserFullscreen ? (
                    <Minimize className="w-4 h-4" />
                  ) : (
                    <Maximize className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleFullscreen()}
                  className="meridian-btn-primary h-7 px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                  title="Exit fullview (Esc)"
                  aria-label="Exit fullview"
                >
                  <Minimize className="w-3.5 h-3.5" />
                  <span>Exit Fullview</span>
                </button>
              </div>
            )}
          </main>

          {fullscreenPaneId === null && marketsOpen && (
            <RightWatchlistSidebar
              topOffsetClass="mt-[106px]"
              watchlists={watchlists}
              activeWatchlistId={activeWatchlist.id}
              activeSymbol={activePane.symbol}
              activeBars={activeMeta.bars}
              activeSource={activeMeta.source}
              onSelectWatchlist={setActiveWatchlistId}
              onCreateWatchlist={handleCreateWatchlist}
              onDeleteWatchlist={handleDeleteWatchlist}
              onSelectSymbol={handleSelectSymbol}
              onAddSymbolToWatchlist={handleAddSymbolToWatchlist}
              onRemoveSymbolFromWatchlist={handleRemoveSymbolFromWatchlist}
              onReorderWatchlistSymbols={handleReorderWatchlistSymbols}
              onOpenSymbolSearch={() => setActiveModal('symbol')}
            />
          )}
        </div>

        {fullscreenPaneId === null && (
          <BottomPanel
            activePane={activePane}
            activeBars={activeMeta.bars}
            activeSource={activeMeta.source}
            activeProvider={activeMeta.provider}
            activeMarketStatus={activeMeta.marketStatus}
            drawings={drawings}
            openPositionsCount={openPaperTrades.length}
            pendingOrdersCount={pendingOrders.length}
            mt5Connected={mt5Overview.connected}
            mt5PositionsCount={mt5Overview.positions.length}
            onOpenMt5={() => setActiveModal('mt5')}
            chartSettings={chartSettings}
            isFullscreen={fullscreenPaneId !== null}
            onUpdateChartSettings={(patch) =>
              setChartSettings((prev) => ({ ...prev, ...patch }))
            }
            onToggleFullscreen={() => handleToggleFullscreen(activePane.id, true)}
            onOpenPaperTrading={() => setActiveModal('paper')}
            onOpenAddIndicator={() => setActiveModal('indicators')}
            onOpenIndicatorSettings={(uid) => setEditingIndicatorUid(uid)}
            onUpdateIndicator={handleUpdateIndicator}
            onRemoveIndicator={handleRemoveIndicator}
            onToggleDrawingVisibility={handleToggleDrawingVisibility}
            onToggleDrawingLock={(id) => {
              const target = drawings.find((d) => d.id === id);
              if (target) handleUpdateDrawing(id, { locked: !target.locked });
            }}
            onUpdateDrawing={handleUpdateDrawing}
            onUpdateDrawingColor={handleUpdateDrawingColor}
            onRemoveDrawing={handleRemoveDrawing}
            onClearDrawings={handleClearPaneDrawings}
            onAddAlert={handleAddAlert}
            onJumpDateRange={(cmd) =>
              setDateRangeCommand({ ...cmd, id: Date.now() })
            }
          />
        )}
      </div>
      ) : (
      <MobileWorkspace
        activePane={activePane}
        activeBars={activeMeta.bars}
        activeSource={activeMeta.source}
        activeProvider={activeMeta.provider}
        activeMarketStatus={activeMeta.marketStatus}
        themeMode={themeMode}
        effectiveMode={effectiveMode}
        themeTokens={themeTokens}
        chartSettings={chartSettings}
        activeTool={activeTool}
        drawingColor={drawingColor}
        drawingLineWidth={drawingLineWidth}
        drawingLineStyle={drawingLineStyle}
        drawingsVisible={drawingsVisible}
        drawings={drawings}
        alerts={alerts}
        paperTrades={paperAccount.trades}
        watchlists={watchlists}
        activeWatchlistId={activeWatchlist.id}
        recentSymbols={recentSymbols}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        dateRangeCommand={dateRangeCommand}
        snapMode={chartSettings.snapMode || (chartSettings.magnetMode ? 'weak' : 'off')}
        magnetMode={chartSettings.magnetMode}
        angleSnap={Boolean(chartSettings.angleSnap)}
        onSetSnapMode={handleSetSnapMode}
        onToggleAngleSnap={handleToggleAngleSnap}
        onSelectSymbol={handleSelectSymbol}
        onSelectTimeframe={handleSelectTimeframe}
        onSelectChartType={handleSelectChartType}
        onSelectTool={setActiveTool}
        onChangeDrawingColor={handleChangeDrawingColor}
        onChangeDrawingLineWidth={handleChangeDrawingLineWidth}
        onChangeDrawingLineStyle={handleChangeDrawingLineStyle}
        onApplyDrawingStyleToAll={handleApplyDrawingStyleToAll}
        onToggleDrawingsVisible={() => setDrawingsVisible((v) => !v)}
        onResetChartColors={() =>
          setChartSettings((prev) => ({
            ...prev,
            useCustomChartColors: false,
            chartBgOverride: undefined,
            bullishOverride: undefined,
            bearishOverride: undefined,
            gridlineOverride: undefined,
            crosshairOverride: undefined,
          }))
        }
        onToggleMagnet={() => {
          const current = chartSettings.snapMode || (chartSettings.magnetMode ? 'weak' : 'off');
          handleSetSnapMode(current === 'off' ? 'weak' : 'off');
        }}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onAddDrawing={handleAddDrawing}
        onUpdateDrawing={handleUpdateDrawing}
        onRemoveDrawing={handleRemoveDrawing}
        onClearDrawings={handleClearPaneDrawings}
        onClearIndicators={handleClearPaneIndicators}
        onClearAllObjects={handleClearPaneObjects}
        indicatorCount={activePane.indicators.length}
        onRequestTextInput={(paneId, symbol, point, tool, points) =>
          setPendingTextAnchor({ paneId, symbol, point, tool, points })
        }
        onEditDrawingText={(drawing) => setEditingTextDrawing(drawing)}
        onToolComplete={() => {
          if (!stayInDrawingMode) setActiveTool('cursor');
        }}
        onAddAlert={handleAddAlert}
        onUpdateAlert={handleUpdateAlert}
        onToggleAlert={handleToggleAlert}
        onDeleteAlert={handleDeleteAlert}
        paperEquity={paperAccount.balance + openPaperPnl}
        onPlacePaperTrade={handlePlacePaperTrade}
        onUpdatePaperTrade={handleUpdatePaperTrade}
        onClosePaperTrade={handleClosePaperTrade}
        onPartialClosePaperTrade={handlePartialClosePaperTrade}
        onReplayStateChange={handleReplayStateChange}
        onReplayBarStep={handleReplayBarStep}
        onExportBackup={handleExportWorkspace}
        onImportBackup={handleImportBackupFile}
        onBarsLoaded={handleBarsLoaded}
        onSelectWatchlist={setActiveWatchlistId}
        onAddSymbolToWatchlist={handleAddSymbolToWatchlist}
        onRemoveSymbolFromWatchlist={handleRemoveSymbolFromWatchlist}
        onAddIndicator={handleAddIndicator}
        onUpdateIndicator={handleUpdateIndicator}
        onOpenIndicatorSettings={(uid) => setEditingIndicatorUid(uid)}
        onRemoveIndicator={handleRemoveIndicator}
        onChangeThemeMode={setThemeMode}
        winterMode={winterMode}
        onChangeWinterMode={handleChangeWinterMode}
        onUpdateChartSettings={(patch) =>
          setChartSettings((prev) => ({ ...prev, ...patch }))
        }
        onOpenSymbolSearch={() => setActiveModal('symbol')}
        onOpenPaper={() => setActiveModal('paper')}
        onOpenMt5={() => setActiveModal('mt5')}
        mt5Connected={mt5Overview.connected}
        mt5PositionsCount={mt5Overview.positions.length}
        onOpenBacktest={() => setActiveModal('backtest')}
        onOpenLayoutModal={() => setActiveModal('layouts')}
        onSaveCanvasTemplate={(name) => handleSaveTemplate(name)}
        onOpenTemplates={() => setActiveModal('templates')}
        onOpenFullSettings={() => setActiveModal('settings')}
        authUser={authUser}
        cloudSyncing={cloudSyncing}
        isAdmin={isAdmin}
        onOpenAdmin={openAdminPage}
        onSignInGoogle={handleSignInGoogle}
        onSignOutGoogle={handleSignOutGoogle}
        onOpenLogin={() => {
          setAuthError(null);
          setLoginModalOpen(true);
        }}
      />
      )}

      {/* MODALS */}
      {activeModal === 'symbol' && (
        <SymbolSearchModal
          activeSymbol={activePane.symbol}
          watchlistSymbols={activeWatchlist.symbols}
          initialQuery={symbolSearchInitialQuery}
          onSelectSymbol={handleSelectSymbol}
          onAddToWatchlist={handleAddSymbolToWatchlist}
          onClose={() => {
            setActiveModal(null);
            setSymbolSearchInitialQuery('');
          }}
        />
      )}

      {activeModal === 'indicators' && (
        <IndicatorModal
          activeIndicators={activePane.indicators}
          onAddIndicator={handleAddIndicator}
          onUpdateIndicator={handleUpdateIndicator}
          onRemoveIndicator={handleRemoveIndicator}
          onOpenScriptEditor={() => setActiveModal('script')}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'script' && (
        <ScriptEditorModal
          open={true}
          onClose={() => setActiveModal(null)}
          bars={activeMeta.bars}
          symbol={activePane.symbol}
          onAddIndicator={handleAddIndicator}
        />
      )}

      {activeModal === 'compare' && (
        <CompareModal
          primarySymbol={activePane.symbol}
          comparisons={activePane.comparisons}
          onAddComparison={handleAddComparison}
          onToggleComparison={handleToggleComparison}
          onRemoveComparison={handleRemoveComparison}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'alerts' && (
        <AlertsModal
          activeSymbol={activePane.symbol}
          currentPrice={activeMeta.bars[activeMeta.bars.length - 1]?.close}
          alerts={alerts}
          onAddAlert={handleAddAlert}
          onToggleAlert={handleToggleAlert}
          onDeleteAlert={handleDeleteAlert}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'paper' && (
        <PaperTradingModal
          activeSymbol={activePane.symbol}
          currentPrice={activeExecutionPrice}
          isReplayPrice={Boolean(activeReplayState?.active)}
          account={paperAccount}
          onPlaceTrade={handlePlacePaperTrade}
          onUpdateTrade={handleUpdatePaperTrade}
          onCloseTrade={handleClosePaperTrade}
          pendingOrders={pendingOrders}
          onPlacePendingOrder={handlePlacePendingOrder}
          onCancelPendingOrder={handleCancelPendingOrder}
          onResetAccount={handleResetPaperAccount}
          onSelectSymbol={handleSelectSymbol}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'mt5' && (
        <MT5BrokerModal
          activeChartSymbol={activePane.symbol}
          chartPrice={activeExecutionPrice}
          overview={mt5Overview}
          authUser={authUser}
          onOverviewChange={setMt5Overview}
          onSignInGoogle={handleSignInGoogle}
          onSelectSymbol={(mt5Sym) => {
            const base = normalizeMt5BaseSymbol(
              mt5Sym,
              mt5Overview.account?.symbolSuffix || ''
            );
            const aliasMap: Record<string, string> = {
              XAUUSD: 'GC=F',
              XAGUSD: 'SI=F',
              USOIL: 'CL=F',
              UKOIL: 'BZ=F',
              US500: '^GSPC',
              NAS100: '^NDX',
              US30: '^DJI',
              GER40: '^GDAXI',
              UK100: '^FTSE',
              JP225: '^N225',
              BTCUSD: 'BTC',
              ETHUSD: 'ETH',
              SOLUSD: 'SOL',
            };
            const target =
              aliasMap[base] ||
              (/^[A-Z]{6}$/.test(base) ? `${base}=X` : base);
            handleSelectSymbol(target);
            setActiveModal(null);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'settings' && (
        <SettingsModal
          themeMode={themeMode}
          effectiveMode={effectiveMode}
          tokens={themeTokens}
          chartSettings={chartSettings}
          winterMode={winterMode}
          onChangeThemeMode={setThemeMode}
          onChangeWinterMode={handleChangeWinterMode}
          onUpdateThemeToken={handleUpdateThemeToken}
          onResetThemeOverrides={handleResetThemeOverrides}
          onUpdateChartSettings={(patch) =>
            setChartSettings((prev) => ({ ...prev, ...patch }))
          }
          onResetChartSettings={() => setChartSettings(DEFAULT_CHART_CUSTOM_SETTINGS)}
          onExportWorkspace={handleExportWorkspace}
          onImportWorkspace={handleImportWorkspace}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'backtest' && (
        <BacktestModal
          symbol={activePane.symbol}
          timeframe={activePane.timeframe}
          bars={activeMeta.bars}
          onApplyIndicatorsToChart={(inds) => {
            updateActivePane((p) => ({ ...p, indicators: inds }));
            showToast('Strategy indicators plotted', activePane.symbol);
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'templates' && (
        <TemplatesModal
          activePane={activePane}
          templates={templates}
          savedLayouts={savedLayouts}
          onSaveTemplate={handleSaveTemplate}
          onApplyTemplate={handleApplyTemplate}
          onApplyPresetIndicators={(inds, presetName) => {
            updateActivePane((p) => ({ ...p, indicators: inds }));
            showToast('Preset applied', `${presetName} on ${activePane.symbol}`);
          }}
          onDeleteTemplate={(id) =>
            setTemplates((prev) => prev.filter((t) => t.id !== id))
          }
          onSaveLayout={handleSaveLayout}
          onRestoreLayout={handleRestoreLayout}
          onDeleteLayout={(id) =>
            setSavedLayouts((prev) => prev.filter((l) => l.id !== id))
          }
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'layouts' && (
        <TraderLayoutModal
          layoutMode={layoutMode}
          panes={panes}
          activePane={activePane}
          savedLayouts={savedLayouts}
          syncCrosshair={chartSettings.syncCrosshair !== false}
          syncSymbol={Boolean(chartSettings.syncSymbol)}
          syncTimeframe={Boolean(chartSettings.syncTimeframe)}
          syncDrawings={chartSettings.syncDrawings !== false}
          syncDateRange={Boolean(chartSettings.syncDateRange)}
          syncReplay={Boolean(chartSettings.syncReplay)}
          onSelectLayoutMode={(mode) => {
            setFullscreenPaneId(null);
            setPanes((prev) => ensureMinimumPanes(prev, 8));
            setLayoutMode(mode);
          }}
          onApplyPreset={(preset) => {
            setFullscreenPaneId(null);
            setLayoutMode(preset.layoutMode);
            setPanes(ensureMinimumPanes(preset.panes, 8));
            if (preset.panes[0]) setActivePaneId(preset.panes[0].id);
            const syncPatch: Partial<ChartCustomSettings> = {};
            if (typeof preset.syncCrosshair === 'boolean') syncPatch.syncCrosshair = preset.syncCrosshair;
            if (typeof preset.syncSymbol === 'boolean') syncPatch.syncSymbol = preset.syncSymbol;
            if (typeof preset.syncTimeframe === 'boolean') syncPatch.syncTimeframe = preset.syncTimeframe;
            if (typeof preset.syncDrawings === 'boolean') syncPatch.syncDrawings = preset.syncDrawings;
            if (typeof preset.syncDateRange === 'boolean') syncPatch.syncDateRange = preset.syncDateRange;
            if (typeof preset.syncReplay === 'boolean') syncPatch.syncReplay = preset.syncReplay;
            if (Object.keys(syncPatch).length > 0) {
              setChartSettings((prev) => ({
                ...prev,
                ...syncPatch,
              }));
            }
            showToast('Layout applied', `${preset.name} (${preset.layoutMode})`);
          }}
          onToggleSyncCrosshair={() =>
            setChartSettings((s) => ({ ...s, syncCrosshair: s.syncCrosshair === false }))
          }
          onToggleSyncSymbol={() =>
            setChartSettings((s) => ({ ...s, syncSymbol: !s.syncSymbol }))
          }
          onToggleSyncTimeframe={() =>
            setChartSettings((s) => ({ ...s, syncTimeframe: !s.syncTimeframe }))
          }
          onToggleSyncDrawings={() =>
            setChartSettings((s) => ({ ...s, syncDrawings: s.syncDrawings === false }))
          }
          onToggleSyncDateRange={() =>
            setChartSettings((s) => ({ ...s, syncDateRange: !s.syncDateRange }))
          }
          onToggleSyncReplay={() =>
            setChartSettings((s) => ({ ...s, syncReplay: !s.syncReplay }))
          }
          onSaveLayout={handleSaveLayout}
          onRestoreLayout={handleRestoreLayout}
          onDeleteLayout={(id) =>
            setSavedLayouts((prev) => prev.filter((l) => l.id !== id))
          }
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'profile' && (
        <ProfileModal
          profile={profile}
          authUser={authUser}
          cloudSyncing={cloudSyncing}
          cloudError={cloudError}
          userSessions={userSessions}
          activeSessionId={activeSessionId}
          onRevokeSession={handleRevokeSession}
          onOpenLogin={() => {
            clearAuthFeedback();
            setLoginModalOpen(true);
          }}
          onSignInGoogle={handleSignInGoogle}
          onSignOutGoogle={handleSignOutGoogle}
          onUpdateProfile={(patch) => setProfile((prev) => ({ ...prev, ...patch }))}
          onExportWorkspace={handleExportWorkspace}
          onImportWorkspace={handleImportWorkspace}
          onResetWorkspace={handleResetWorkspace}
          onClose={() => setActiveModal(null)}
        />
      )}

      {pendingTextAnchor && (
        <TextAnnotationModal
          title={
            pendingTextAnchor.tool === 'callout'
              ? 'Add Callout Note'
              : pendingTextAnchor.tool === 'note'
                ? 'Add Pin Note'
                : 'Add Chart Annotation'
          }
          confirmLabel={
            pendingTextAnchor.tool === 'callout'
              ? 'Place Callout'
              : pendingTextAnchor.tool === 'note'
                ? 'Place Note'
                : 'Place Annotation'
          }
          onConfirm={(text) => {
            const toolKind = pendingTextAnchor.tool || 'text';
            const pts =
              pendingTextAnchor.points && pendingTextAnchor.points.length > 0
                ? pendingTextAnchor.points
                : [pendingTextAnchor.point];
            const newId = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const resolvedStyle = resolveToolStyleDefaults(toolKind, {
              color: drawingColor,
              lineWidth: 1.5,
              lineStyle: drawingLineStyle,
            });
            handleAddDrawing({
              id: newId,
              paneId: pendingTextAnchor.paneId,
              symbol: pendingTextAnchor.symbol,
              tool: toolKind,
              points: pts,
              color: resolvedStyle.color,
              lineWidth: resolvedStyle.lineWidth,
              lineStyle: resolvedStyle.lineStyle,
              text,
              visible: true,
              createdAt: Date.now(),
            });
            setPendingTextAnchor(null);
            if (!stayInDrawingMode) setActiveTool('cursor');
          }}
          onCancel={() => {
            setPendingTextAnchor(null);
            if (!stayInDrawingMode) setActiveTool('cursor');
          }}
        />
      )}

      {editingTextDrawing && (
        <TextAnnotationModal
          title="Edit Annotation Text"
          confirmLabel="Save Text"
          initialText={editingTextDrawing.text || ''}
          onConfirm={(text) => {
            handleUpdateDrawing(editingTextDrawing.id, { text });
            setEditingTextDrawing(null);
          }}
          onCancel={() => setEditingTextDrawing(null)}
        />
      )}

      {autoSettingsDrawingId && (() => {
        const target = drawings.find((d) => d.id === autoSettingsDrawingId);
        if (!target) return null;
        const inst = getInstrumentBySymbol(target.symbol);
        return (
          <DrawingSettingsModal
            drawing={target}
            precision={inst.precision}
            onUpdate={handleUpdateDrawing}
            onDuplicate={(orig) => {
              const cloneId = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              handleAddDrawing({
                ...orig,
                id: cloneId,
                locked: false,
                createdAt: Date.now(),
                points: orig.points.map((pt) => ({ ...pt, time: pt.time + 60 })),
              });
            }}
            onRemove={(id) => {
              handleRemoveDrawing(id);
              setAutoSettingsDrawingId(null);
            }}
            onClose={() => setAutoSettingsDrawingId(null)}
          />
        );
      })()}

      {editingIndicatorUid && (() => {
        const targetInd = activePane.indicators.find((i) => i.uid === editingIndicatorUid);
        if (!targetInd) return null;
        return (
          <IndicatorSettingsModal
            indicator={targetInd}
            onUpdate={handleUpdateIndicator}
            onRemove={handleRemoveIndicator}
            onClose={() => setEditingIndicatorUid(null)}
          />
        );
      })()}

      {toast && (
        <div
          key={toast.id}
          role="status"
          className="meridian-toast-enter fixed bottom-16 md:bottom-5 right-4 z-[60] max-w-xs flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border text-xs"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-color)',
            boxShadow: 'var(--shadow-popover)',
            color: 'var(--text-primary)',
          }}
        >
          <Bell className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
          <div className="min-w-0 flex-1">
            <div className="font-semibold leading-snug">{toast.title}</div>
            {toast.detail && (
              <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                {toast.detail}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-0.5 rounded hover:bg-[var(--bg-surface-hover)] shrink-0"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {showWelcomePopup && (
        <WelcomePopupModal
          currentName={profile.displayName}
          onClose={() => {
            setShowWelcomePopup(false);
            try {
              window.sessionStorage.setItem('meridian_welcomed', '1');
            } catch {
              // ignore
            }
          }}
        />
      )}

      {showOrderBook && (
        <OrderBookPanel
          symbol={activePane.symbol}
          precision={getInstrumentBySymbol(activePane.symbol)?.precision ?? 2}
          tickSize={getInstrumentBySymbol(activePane.symbol)?.tickSize ?? 0.01}
          onClose={() => setShowOrderBook(false)}
          onPlacePaperTrade={handlePlacePaperTrade}
        />
      )}

      <WinterEffectsLayer mode={winterMode} effectiveMode={effectiveMode} />
    </div>
  );
}
