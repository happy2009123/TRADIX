import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart2,
  Bell,
  BookOpen,
  Camera,
  CandlestickChart,
  Check,
  ChevronDown,
  Clock,
  Cloud,
  Code2,
  Columns2,
  GitCompare,
  Grid2x2,
  Layers,
  LayoutGrid,
  Link2,
  LogIn,
  LogOut,
  Maximize,
  Minimize,
  Monitor,
  Moon,
  Redo2,
  RefreshCw,
  Rows2,
  Search,
  Settings,
  Share2,
  Shield,
  SkipForward,
  Snowflake,
  Square,
  Star,
  Sun,
  TrendingUp,
  Undo2,
  User,
  Wallet,
} from 'lucide-react';
import type { User as FirebaseUser } from '../firebase';
import {
  ChartLayoutMode,
  ChartType,
  ThemeMode,
  Timeframe,
  UserProfilePrefs,
} from '../types/market';
import { TIMEFRAMES } from '../data/instruments';
import { BrandMark } from './BrandMark';
import { type WinterEffectMode } from './WinterEffectsLayer';

interface TopNavProps {
  activeSymbol: string;
  activeTimeframe: Timeframe;
  activeChartType: ChartType;
  indicatorCount: number;
  compareCount: number;
  alertCount?: number;
  openPaperCount?: number;
  openPaperPnl?: number;
  mt5Connected?: boolean;
  mt5PositionsCount?: number;
  onOpenMt5?: () => void;
  showSessions?: boolean;
  syncCrosshair?: boolean;
  syncSymbol?: boolean;
  syncTimeframe?: boolean;
  syncDrawings?: boolean;
  syncDateRange?: boolean;
  syncReplay?: boolean;
  marketsOpen?: boolean;
  orderBookOpen?: boolean;
  isFullscreen?: boolean;
  layoutMode: ChartLayoutMode;
  themeMode: ThemeMode;
  canUndo: boolean;
  canRedo: boolean;
  profile: UserProfilePrefs;
  authUser?: FirebaseUser | null;
  cloudSyncing?: boolean;
  isAdmin?: boolean;
  onOpenAdmin?: () => void;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
  onOpenLogin?: () => void;
  onOpenSymbolSearch: () => void;
  onSelectTimeframe: (tf: Timeframe) => void;
  onSelectChartType: (ct: ChartType) => void;
  onOpenIndicators: () => void;
  onOpenScriptEditor?: () => void;
  onOpenCompare: () => void;
  onOpenAlerts?: () => void;
  onOpenPaper?: () => void;
  onOpenBacktest?: () => void;
  onOpenOrderBook?: () => void;
  onToggleMarkets?: () => void;
  onToggleFullscreen?: () => void;
  onTakeSnapshot?: () => void;
  onOpenShare?: () => void;
  onToggleQuickTrade?: () => void;
  onToggleReplay?: () => void;
  onOpenInfo?: () => void;
  onToggleSessions?: () => void;
  onToggleSyncCrosshair?: () => void;
  onToggleSyncSymbol?: () => void;
  onToggleSyncTimeframe?: () => void;
  onToggleSyncDrawings?: () => void;
  onToggleSyncDateRange?: () => void;
  onToggleSyncReplay?: () => void;
  onSelectLayout: (mode: ChartLayoutMode) => void;
  onOpenLayoutModal?: () => void;
  onOpenTemplates: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onChangeThemeMode: (mode: ThemeMode) => void;
  winterMode?: WinterEffectMode;
  onChangeWinterMode?: (mode: WinterEffectMode) => void;
  onOpenSettings: () => void;
  onOpenProfile: () => void;
}

const FAVORITE_TF_STORAGE_KEY = 'meridian_favorite_timeframes_v1';
const DEFAULT_FAVORITE_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1D'];

const TF_GROUPS: { title: string; items: Timeframe[] }[] = [
  { title: 'Minutes', items: ['1m', '2m', '3m', '5m', '10m', '15m', '20m', '30m', '45m'] },
  { title: 'Hours', items: ['1h', '2h', '3h', '4h', '6h', '8h', '12h'] },
  { title: 'Days', items: ['1D', '2D', '3D', '4D', '5D'] },
  { title: 'Weeks & Months', items: ['1W', '2W', '1M', '3M', '6M', '12M'] },
];

const CHART_TYPE_OPTIONS: { value: ChartType; label: string }[] = [
  { value: 'candlestick', label: 'Candlestick' },
  { value: 'hollow-candlestick', label: 'Hollow Candlestick' },
  { value: 'heikin-ashi', label: 'Heikin-Ashi' },
  { value: 'bar', label: 'OHLC Bars' },
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'hlc-area', label: 'HLC Area' },
  { value: 'baseline', label: 'Baseline' },
  { value: 'renko', label: 'Renko' },
  { value: 'volume', label: 'Volume' },
];

function getSymbolBadgeMeta(symbol: string): { bg: string; text: string } {
  const clean = symbol.toUpperCase().replace(/[-/](PERP|SPOT|USD|USDT|USDC)$/i, '');
  if (clean === 'BTC') return { bg: '#f7931a', text: '₿' };
  if (clean === 'ETH') return { bg: '#9a5b2b', text: 'Ξ' };
  if (clean === 'SOL') return { bg: '#d97706', text: 'S' };
  if (clean === 'XAU' || clean === 'XAUUSD' || clean === 'GOLD') return { bg: '#ca8a04', text: 'Au' };
  return { bg: 'var(--accent-primary)', text: clean.slice(0, 1) || 'M' };
}

function getUserInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'AR').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

const LAYOUT_OPTIONS: {
  mode: ChartLayoutMode;
  label: string;
  badge: string;
  grid: string;
  cells: number;
}[] = [
  { mode: '1x1', label: 'Single', badge: '1×1', grid: 'grid-cols-1 grid-rows-1', cells: 1 },
  { mode: '1x2', label: '2 Cols', badge: '1×2', grid: 'grid-cols-2 grid-rows-1', cells: 2 },
  { mode: '2x1', label: '2 Rows', badge: '2×1', grid: 'grid-cols-1 grid-rows-2', cells: 2 },
  { mode: '2x2', label: '4 Grid', badge: '2×2', grid: 'grid-cols-2 grid-rows-2', cells: 4 },
  { mode: '2x3', label: '6 Grid', badge: '2×3', grid: 'grid-cols-3 grid-rows-2', cells: 6 },
  { mode: '2x4', label: '8 Grid', badge: '2×4', grid: 'grid-cols-4 grid-rows-2', cells: 8 },
];

const LayoutModeGlyph: React.FC<{ mode: ChartLayoutMode; active: boolean }> = ({
  mode,
  active,
}) => {
  const opt = LAYOUT_OPTIONS.find((item) => item.mode === mode) || LAYOUT_OPTIONS[0];
  return (
    <div
      className={`grid ${opt.grid} gap-[3px] w-full h-8 p-1.5 rounded-lg border transition-colors`}
      style={{
        borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-panel)',
      }}
      aria-hidden="true"
    >
      {Array.from({ length: opt.cells }).map((_, idx) => (
        <span
          key={idx}
          className="rounded-[2px]"
          style={{
            backgroundColor: active ? 'var(--accent-primary)' : 'var(--text-muted)',
            opacity: active ? 0.82 : 0.34,
          }}
        />
      ))}
    </div>
  );
};

const TopNavInner: React.FC<TopNavProps> = ({
  activeSymbol,
  activeTimeframe,
  activeChartType,
  indicatorCount,
  compareCount,
  alertCount = 0,
  openPaperCount = 0,
  mt5Connected = false,
  mt5PositionsCount = 0,
  onOpenMt5,
  showSessions = false,
  syncCrosshair = true,
  syncSymbol = false,
  syncTimeframe = false,
  syncDrawings = true,
  syncDateRange = false,
  syncReplay = false,
  marketsOpen = false,
  orderBookOpen = false,
  isFullscreen = false,
  layoutMode,
  themeMode,
  canUndo,
  canRedo,
  profile,
  authUser = null,
  cloudSyncing = false,
  isAdmin = false,
  onOpenAdmin,
  onSignInGoogle,
  onSignOutGoogle,
  onOpenLogin,
  onOpenSymbolSearch,
  onSelectTimeframe,
  onSelectChartType,
  onOpenIndicators,
  onOpenScriptEditor,
  onOpenCompare,
  onOpenAlerts,
  onOpenPaper,
  onOpenBacktest,
  onOpenOrderBook,
  onToggleMarkets,
  onToggleFullscreen,
  onTakeSnapshot,
  onOpenShare,
  onToggleQuickTrade,
  onToggleReplay,
  onOpenInfo,
  onToggleSessions,
  onToggleSyncCrosshair,
  onToggleSyncSymbol,
  onToggleSyncTimeframe,
  onToggleSyncDrawings,
  onToggleSyncDateRange,
  onToggleSyncReplay,
  onSelectLayout,
  onOpenLayoutModal,
  onOpenTemplates,
  onUndo,
  onRedo,
  onChangeThemeMode,
  winterMode,
  onChangeWinterMode,
  onOpenSettings,
  onOpenProfile,
}) => {
  const [openMenu, setOpenMenu] = useState<
    'tf' | 'type' | 'layout' | 'theme' | 'screener' | 'notifications' | 'account' | null
  >(null);
  const [favoriteTimeframes, setFavoriteTimeframes] = useState<Timeframe[]>(() => {
    try {
      const raw = window.localStorage.getItem(FAVORITE_TF_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = new Set(TIMEFRAMES.map((t) => t.value));
          const filtered = parsed.filter(
            (x): x is Timeframe => typeof x === 'string' && valid.has(x as Timeframe)
          );
          if (filtered.length > 0) return Array.from(new Set(filtered));
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_FAVORITE_TIMEFRAMES;
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(FAVORITE_TF_STORAGE_KEY, JSON.stringify(favoriteTimeframes));
    } catch {
      // ignore storage errors
    }
  }, [favoriteTimeframes]);

  const toggleFavoriteTf = (tf: Timeframe) => {
    setFavoriteTimeframes((prev) => {
      if (prev.includes(tf)) {
        return prev.length > 1 ? prev.filter((item) => item !== tf) : prev;
      }
      const order = new Map(TIMEFRAMES.map((t, idx) => [t.value, idx]));
      return [...prev, tf].sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
    });
  };

  const favoriteSet = new Set(favoriteTimeframes);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setAvatarBroken(false);
  }, [authUser?.photoURL]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const currentChartTypeLabel =
    CHART_TYPE_OPTIONS.find((c) => c.value === activeChartType)?.label ?? 'Candlestick';
  const badgeMeta = getSymbolBadgeMeta(activeSymbol);
  const initials = getUserInitials(authUser?.displayName || profile.displayName, authUser?.email);
  const ThemeIcon = themeMode === 'dark' ? Moon : themeMode === 'light' ? Sun : Monitor;
  const hasNotifications = alertCount > 0 || openPaperCount > 0;

  return (
    <div
      ref={navRef}
      className="meridian-top-veil hidden md:flex flex-col gap-2 px-3.5 pt-2.5 pb-6 shrink-0 z-40 select-none pointer-events-none"
    >
      {/* Row 1: Top Minimalist Global Header */}
      <header className="flex items-center justify-between gap-3 h-10 pointer-events-auto">
        {/* Left: Original Meridian Brand Lockup + Primary Navigation */}
        <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (marketsOpen && onToggleMarkets) onToggleMarkets();
            }}
            className="h-9 px-2 rounded-full flex items-center gap-2 transition-colors hover:bg-[var(--bg-surface-hover)] shrink-0 mr-0.5"
            title="Meridian Chart"
            aria-label="Meridian Chart home"
          >
            <BrandMark className="w-5 h-5 shrink-0" />
            <span
              className="hidden lg:inline text-sm font-bold tracking-tight whitespace-nowrap"
              style={{ color: 'var(--text-primary)' }}
            >
              Meridian
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (marketsOpen && onToggleMarkets) onToggleMarkets();
            }}
            className={`meridian-pressable h-9 px-4 rounded-full text-[13px] font-semibold flex items-center gap-2 whitespace-nowrap ${
              !marketsOpen ? 'meridian-pill-active' : 'hover:bg-[var(--bg-surface-hover)]'
            }`}
            style={marketsOpen ? { color: 'var(--text-primary)' } : undefined}
          >
            <TrendingUp className="w-4 h-4 shrink-0" />
            <span>Chart</span>
          </button>

          <button
            type="button"
            onClick={() => onToggleMarkets?.()}
            className={`meridian-pressable h-9 px-3.5 rounded-full text-[13px] font-medium whitespace-nowrap ${
              marketsOpen ? 'meridian-pill-active font-semibold' : 'hover:bg-[var(--bg-surface-hover)]'
            }`}
            style={!marketsOpen ? { color: 'var(--text-primary)' } : undefined}
            aria-pressed={marketsOpen}
          >
            Watchlist
          </button>

          {/* Backtest / Compare / Order Book Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'screener' ? null : 'screener')}
              className="meridian-pressable h-9 px-3.5 rounded-full text-[13px] font-medium whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
              style={{
                color: openMenu === 'screener' ? 'var(--accent-primary)' : 'var(--text-primary)',
                backgroundColor: openMenu === 'screener' ? 'var(--accent-soft)' : 'transparent',
              }}
            >
              Backtest
            </button>

            {openMenu === 'screener' && (
              <div
                className="meridian-popover-enter absolute top-11 left-0 w-56 py-1.5 rounded-2xl border z-50"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-popover)',
                }}
              >
                {onOpenBacktest && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenBacktest();
                    }}
                    className="w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <BarChart2 className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                    <span>Strategy Backtester</span>
                  </button>
                )}
                {onToggleReplay && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onToggleReplay();
                    }}
                    className="w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <SkipForward className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
                    <span>Bar Replay</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenCompare();
                  }}
                  className="w-full px-3.5 py-2 text-xs font-medium flex items-center justify-between hover:bg-[var(--bg-surface-hover)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <span className="flex items-center gap-2.5">
                    <GitCompare className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
                    <span>Compare Symbols</span>
                  </span>
                  {compareCount > 0 && (
                    <span
                      className="text-[11px] font-mono-tabular px-1.5 py-0.5 rounded-full"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                    >
                      {compareCount}
                    </span>
                  )}
                </button>
                {onOpenOrderBook && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenOrderBook();
                    }}
                    className="w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2.5 hover:bg-[var(--bg-surface-hover)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Layers className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
                    <span>L2 Order Book (DOM)</span>
                  </button>
                )}
                {onOpenMt5 && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenMt5();
                    }}
                    className="w-full px-3.5 py-2 text-xs font-medium flex items-center justify-between hover:bg-[var(--bg-surface-hover)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span className="flex items-center gap-2.5">
                      <Link2
                        className="w-4 h-4"
                        style={{ color: mt5Connected ? 'var(--bullish)' : 'var(--text-secondary)' }}
                      />
                      <span>MetaTrader 5 (MT5)</span>
                    </span>
                    {mt5Connected && (
                      <span
                        className="text-[10px] font-semibold"
                        style={{ color: 'var(--bullish)' }}
                      >
                        Live
                      </span>
                    )}
                  </button>
                )}
                {onToggleSessions && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onToggleSessions();
                    }}
                    className="w-full px-3.5 py-2 text-xs font-medium flex items-center justify-between hover:bg-[var(--bg-surface-hover)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span className="flex items-center gap-2.5">
                      <Clock className="w-4 h-4" style={{ color: 'var(--text-secondary)' }} />
                      <span>Session Killzones</span>
                    </span>
                    {showSessions && (
                      <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                    )}
                  </button>
                )}
              </div>
            )}
          </div>

          {onOpenAlerts && (
            <button
              type="button"
              onClick={onOpenAlerts}
              className="meridian-pressable h-9 px-3.5 rounded-full text-[13px] font-medium flex items-center gap-1.5 whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-primary)' }}
            >
              <Bell className="w-4 h-4 shrink-0" style={{ color: 'var(--text-primary)' }} />
              <span>Alerts</span>
              {alertCount > 0 && (
                <span
                  className="text-[11px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                >
                  {alertCount}
                </span>
              )}
            </button>
          )}
          {onOpenMt5 && (
            <button
              type="button"
              onClick={onOpenMt5}
              className="meridian-pressable h-9 px-3 rounded-full text-[13px] font-medium flex items-center gap-1.5 whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
              style={{
                backgroundColor: mt5Connected ? 'var(--bullish-soft)' : 'transparent',
                color: mt5Connected ? 'var(--bullish)' : 'var(--text-primary)',
              }}
              title={mt5Connected ? 'MetaTrader 5 Connected' : 'Connect MetaTrader 5 (MT5)'}
            >
              <Link2 className="w-4 h-4 shrink-0" />
              <span>MT5</span>
              {mt5Connected && mt5PositionsCount > 0 && (
                <span
                  className="text-[11px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--bg-panel)', color: 'var(--bullish)' }}
                >
                  {mt5PositionsCount}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Center: Floating Frosted Pill Global Search */}
        <button
          type="button"
          onClick={onOpenSymbolSearch}
          className="meridian-search-pill meridian-pressable flex items-center justify-between gap-3 h-9 px-3.5 rounded-full flex-1 max-w-[380px] min-w-[180px] text-left"
          title="Search symbols and assets (Ctrl+K)"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-secondary)' }} />
            <span className="text-[13px] truncate" style={{ color: 'var(--text-muted)' }}>
              Search symbols, assets...
            </span>
          </span>
          <kbd
            className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--text-secondary)',
            }}
          >
            ⌘ K
          </kbd>
        </button>

        {/* Right: Theme Toggle + Bell + User Avatar */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Winter & Christmas Effects Quick Toggle */}
          {onChangeWinterMode && (
            <button
              type="button"
              onClick={() =>
                onChangeWinterMode(
                  winterMode === 'festive' ? 'snow' : winterMode === 'snow' ? 'off' : 'festive'
                )
              }
              className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
              style={{
                color: winterMode && winterMode !== 'off' ? '#f59e0b' : 'var(--text-primary)',
                backgroundColor:
                  winterMode && winterMode !== 'off' ? 'rgba(245, 158, 11, 0.12)' : 'transparent',
              }}
              title={`Winter effects: ${
                winterMode === 'festive' ? 'Festive' : winterMode === 'snow' ? 'Snow & Ice' : 'Off'
              }`}
              aria-label="Cycle winter and Christmas effects"
            >
              <Snowflake className="w-[18px] h-[18px]" />
            </button>
          )}

          {/* Theme Switcher */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'theme' ? null : 'theme')}
              className="w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-primary)' }}
              title="Switch theme (Light / Dark / System)"
              aria-label="Switch theme"
            >
              <ThemeIcon className="w-[18px] h-[18px]" />
            </button>

            {openMenu === 'theme' && (
              <div
                className="meridian-popover-enter absolute top-11 right-0 w-44 py-1.5 rounded-2xl border z-50"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-popover)',
                }}
              >
                {(
                  [
                    { mode: 'light', label: 'Light Theme', Icon: Sun },
                    { mode: 'dark', label: 'Dark Theme', Icon: Moon },
                    { mode: 'system', label: 'System Default', Icon: Monitor },
                  ] as const
                ).map(({ mode, label, Icon }) => {
                  const active = themeMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        onChangeThemeMode(mode);
                        setOpenMenu(null);
                      }}
                      className="w-full px-3.5 py-1.5 text-xs font-medium flex items-center gap-2.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
                      style={{
                        color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                        backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      }}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Alerts / Trading Quick Bell */}
          <button
            type="button"
            onClick={() => {
              if (onOpenPaper) onOpenPaper();
              else if (onOpenAlerts) onOpenAlerts();
            }}
            className="relative w-9 h-9 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-primary)' }}
            title="Paper Trading & Alerts"
            aria-label="Open paper trading and alerts"
          >
            <Bell className="w-[18px] h-[18px]" />
            {hasNotifications && (
              <span
                className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              />
            )}
          </button>

          {/* User Avatar Pill */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'account' ? null : 'account')}
              className="flex items-center gap-1 h-9 pl-1 pr-2 rounded-full transition-colors hover:bg-[var(--bg-surface-hover)]"
              title={
                authUser
                  ? `${authUser.email || authUser.displayName || 'Account'}`
                  : 'Account & Workspace'
              }
              aria-label="Account menu"
            >
              {authUser?.photoURL && !avatarBroken ? (
                <img
                  src={authUser.photoURL}
                  alt={authUser.displayName || 'Account avatar'}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarBroken(true)}
                  className="w-8 h-8 rounded-full object-cover shrink-0"
                />
              ) : (
                <span
                  className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  {initials}
                </span>
              )}
              <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
            </button>

            {openMenu === 'account' && (
              <div
                className="meridian-popover-enter absolute top-11 right-0 w-60 py-1.5 rounded-2xl border z-50"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-popover)',
                }}
              >
                <div className="px-3.5 py-2 border-b" style={{ borderColor: 'var(--border-color)' }}>
                  <div className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    {authUser?.displayName || profile.displayName || 'Guest Trader'}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                    {authUser?.email || 'Local browser session'}
                  </div>
                  {authUser && (
                    <div className="text-[11px] mt-1 flex items-center gap-1.5" style={{ color: 'var(--bullish)' }}>
                      <Cloud className="w-3 h-3" />
                      <span>{cloudSyncing ? 'Syncing changes...' : 'Cloud sync active'}</span>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenProfile();
                  }}
                  className="w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  <User className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                  <span>Workspace &amp; Data Feeds</span>
                </button>

                {onOpenPaper && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenPaper();
                    }}
                    className="w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Wallet className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                    <span>Paper Trading &amp; Journal</span>
                  </button>
                )}
                {onOpenMt5 && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenMt5();
                    }}
                    className="w-full px-3.5 py-2 text-xs font-medium flex items-center justify-between transition-colors hover:bg-[var(--bg-surface-hover)]"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <span className="flex items-center gap-2.5">
                      <Link2
                        className="w-3.5 h-3.5"
                        style={{ color: mt5Connected ? 'var(--bullish)' : 'var(--text-secondary)' }}
                      />
                      <span>MetaTrader 5 Broker</span>
                    </span>
                    {mt5Connected && (
                      <span className="text-[10px] font-semibold" style={{ color: 'var(--bullish)' }}>
                        Live
                      </span>
                    )}
                  </button>
                )}

                {isAdmin && onOpenAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenAdmin();
                    }}
                    className="w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    <Shield className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                    <span>Admin Console</span>
                  </button>
                )}

                {authUser ? (
                  <>
                    {onSignInGoogle && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpenMenu(null);
                          onSignInGoogle();
                        }}
                        className="w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        <RefreshCw className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                        <span>Switch Google Account</span>
                      </button>
                    )}
                    {onSignOutGoogle && (
                      <div className="mt-1 pt-1 border-t" style={{ borderColor: 'var(--border-color)' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenu(null);
                            onSignOutGoogle();
                          }}
                          className="w-full px-3.5 py-2 text-xs font-medium flex items-center gap-2.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
                          style={{ color: 'var(--bearish)' }}
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>Sign out</span>
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="mt-1 pt-1 border-t" style={{ borderColor: 'var(--border-color)' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenu(null);
                        if (onOpenLogin) onOpenLogin();
                        else if (onSignInGoogle) onSignInGoogle();
                      }}
                      className="w-full px-3.5 py-2 text-xs font-semibold flex items-center gap-2.5 transition-colors hover:bg-[var(--bg-surface-hover)]"
                      style={{ color: 'var(--accent-primary)' }}
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Sign in / Create account</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Row 2: Floating White Chart Controls Capsule */}
      <div className="meridian-capsule rounded-full h-11 px-2.5 flex items-center justify-between gap-2 pointer-events-auto">
        {/* Left & Center Controls */}
        <div className="flex items-center gap-1.5 lg:gap-2 min-w-0 flex-1">
          {/* Symbol Selector Pill (crisp white pill elevated inside frosted sub-bar) */}
          <button
            type="button"
            onClick={onOpenSymbolSearch}
            className="meridian-pressable flex items-center gap-2 h-8 pl-1.5 pr-2.5 rounded-full border text-xs font-bold whitespace-nowrap shrink-0"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
              boxShadow: '0 2px 6px -1px rgba(194, 65, 12, 0.14)',
              color: 'var(--text-primary)',
            }}
            title="Switch symbol (Ctrl+K)"
          >
            <span
              className="w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0"
              style={{ backgroundColor: badgeMeta.bg }}
              aria-hidden="true"
            >
              {badgeMeta.text}
            </span>
            <span className="tracking-tight">{activeSymbol}</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
          </button>

          {/* Inline Timeframe Pills + Dropdown */}
          <div className="relative flex items-center gap-0.5 shrink-0">
            <div className="flex items-center gap-0.5 overflow-x-auto no-scrollbar max-w-[190px] lg:max-w-[235px] xl:max-w-[310px]">
              {(favoriteSet.has(activeTimeframe)
                ? favoriteTimeframes
                : [activeTimeframe, ...favoriteTimeframes]
              ).map((tfVal) => {
                const active = activeTimeframe === tfVal;
                return (
                  <button
                    key={tfVal}
                    type="button"
                    onClick={() => onSelectTimeframe(tfVal)}
                    className={`meridian-pressable h-7 px-2.5 rounded-full text-xs font-mono-tabular whitespace-nowrap shrink-0 ${
                      active
                        ? 'meridian-pill-active font-semibold'
                        : 'font-medium hover:bg-[var(--bg-surface-hover)]'
                    }`}
                    style={!active ? { color: 'var(--text-primary)' } : undefined}
                  >
                    {tfVal}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'tf' ? null : 'tf')}
              className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors hover:bg-[var(--bg-surface-hover)]"
              style={{
                color: openMenu === 'tf' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                backgroundColor: openMenu === 'tf' ? 'var(--accent-soft)' : 'transparent',
              }}
              title="All timeframes & favorites"
              aria-label="All timeframes and favorites"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {openMenu === 'tf' && (
              <div
                className="meridian-popover-enter absolute top-10 left-0 w-72 p-3 rounded-2xl border z-50 max-h-[75vh] overflow-y-auto"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-popover)',
                }}
              >
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-xs font-semibold">Timeframes</span>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Star to pin
                  </span>
                </div>
                {TF_GROUPS.map((group) => (
                  <div key={group.title} className="mb-2.5 last:mb-0">
                    <div className="text-[11px] font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>
                      {group.title}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {group.items.map((tfVal) => {
                        const active = activeTimeframe === tfVal;
                        const isFav = favoriteSet.has(tfVal);
                        return (
                          <div
                            key={tfVal}
                            className="flex items-stretch h-7 rounded-lg border overflow-hidden"
                            style={{
                              backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                              borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onSelectTimeframe(tfVal);
                                setOpenMenu(null);
                              }}
                              className="flex-1 text-[11px] font-mono-tabular font-semibold flex items-center justify-center hover:bg-[var(--bg-surface-hover)]"
                              style={{ color: active ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                            >
                              {tfVal}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavoriteTf(tfVal);
                              }}
                              className="w-6 flex items-center justify-center border-l hover:bg-[var(--bg-surface-hover)] shrink-0"
                              style={{
                                borderColor: 'var(--border-color)',
                                color: isFav ? '#f59e0b' : 'var(--text-muted)',
                              }}
                              aria-label={
                                isFav ? `Remove ${tfVal} from favorites` : `Star ${tfVal} as favorite`
                              }
                            >
                              <Star className={`w-3 h-3 ${isFav ? 'fill-[#f59e0b]' : ''}`} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <span className="h-5 w-px shrink-0" style={{ backgroundColor: 'var(--border-color)' }} />

          {/* Chart Type Selector */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'type' ? null : 'type')}
              className="h-8 px-2 rounded-full flex items-center gap-1 text-xs font-medium transition-colors hover:bg-[var(--bg-surface-hover)]"
              style={{
                color: openMenu === 'type' ? 'var(--accent-primary)' : 'var(--text-primary)',
                backgroundColor: openMenu === 'type' ? 'var(--accent-soft)' : 'transparent',
              }}
              title={`Chart type: ${currentChartTypeLabel}`}
              aria-label={`Chart type: ${currentChartTypeLabel}`}
            >
              <CandlestickChart className="w-4 h-4 shrink-0" />
              <ChevronDown className="w-3 h-3 shrink-0 opacity-65" />
            </button>

            {openMenu === 'type' && (
              <div
                className="meridian-popover-enter absolute top-10 left-0 w-48 py-1.5 rounded-2xl border z-50"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-popover)',
                }}
              >
                {CHART_TYPE_OPTIONS.map((opt) => {
                  const active = opt.value === activeChartType;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => {
                        onSelectChartType(opt.value);
                        setOpenMenu(null);
                      }}
                      className="w-full text-left px-3.5 py-1.5 text-xs font-medium flex items-center justify-between transition-colors hover:bg-[var(--bg-surface-hover)]"
                      style={{
                        color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                        backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      }}
                    >
                      <span>{opt.label}</span>
                      {active && <Check className="w-3.5 h-3.5" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <span className="h-5 w-px shrink-0" style={{ backgroundColor: 'var(--border-color)' }} />

          {/* fx Indicators */}
          <button
            type="button"
            onClick={onOpenIndicators}
            className="meridian-pressable flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <span className="italic font-serif font-semibold text-sm leading-none">fx</span>
            <span>Indicators</span>
            {indicatorCount > 0 && (
              <span
                className="text-[10px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded-full"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
              >
                {indicatorCount}
              </span>
            )}
            <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
          </button>

          {/* Templates */}
          <button
            type="button"
            onClick={onOpenTemplates}
            className="meridian-pressable hidden lg:flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-primary)' }}
            title="Save or load chart templates"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-primary)' }} />
            <span>Templates</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
          </button>

          {/* Compare Symbols */}
          <button
            type="button"
            onClick={onOpenCompare}
            className="meridian-pressable hidden lg:flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: compareCount > 0 ? 'var(--accent-soft)' : 'transparent',
              color: compareCount > 0 ? 'var(--accent-primary)' : 'var(--text-primary)',
            }}
            title="Compare & overlay symbols"
          >
            <GitCompare className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden 2xl:inline">Compare</span>
            {compareCount > 0 && (
              <span className="text-[10px] font-mono-tabular font-semibold">{compareCount}</span>
            )}
          </button>

          {/* MeridianScript Editor */}
          {onOpenScriptEditor && (
            <button
              type="button"
              onClick={onOpenScriptEditor}
              className="meridian-pressable hidden xl:flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-primary)' }}
              title="Custom MeridianScript Studio"
            >
              <Code2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
              <span className="hidden 2xl:inline">Script</span>
            </button>
          )}

          {/* Bar Replay */}
          {onToggleReplay && (
            <button
              type="button"
              onClick={onToggleReplay}
              className="meridian-pressable hidden xl:flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-primary)' }}
              title="Start or exit Bar Replay"
            >
              <SkipForward className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden 2xl:inline">Replay</span>
            </button>
          )}

          <span className="hidden lg:inline-block h-5 w-px shrink-0" style={{ backgroundColor: 'var(--border-color)' }} />

          {/* Undo / Redo */}
          <div className="hidden lg:flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="meridian-btn-icon w-8 h-8 disabled:opacity-35"
              title="Undo drawing (Ctrl+Z)"
              aria-label="Undo drawing"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="meridian-btn-icon w-8 h-8 disabled:opacity-35"
              title="Redo drawing (Ctrl+Y)"
              aria-label="Redo drawing"
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right Controls: Quick Trade + Order Book + Chart Layout + Share + Camera + Settings + Fullscreen */}
        <div className="flex items-center gap-0.5 shrink-0">
          {onToggleQuickTrade && (
            <button
              type="button"
              onClick={onToggleQuickTrade}
              className="meridian-btn-icon w-8 h-8"
              title="Toggle on-chart Buy / Sell order bar"
              aria-label="Toggle quick trade bar"
            >
              <TrendingUp className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (onOpenOrderBook) onOpenOrderBook();
              else if (onOpenInfo) onOpenInfo();
            }}
            className="meridian-btn-icon w-8 h-8"
            style={{
              backgroundColor: orderBookOpen ? 'var(--accent-soft)' : 'transparent',
              color: orderBookOpen ? 'var(--accent-primary)' : 'var(--text-primary)',
            }}
            title="Toggle L2 Order Book (DOM)"
            aria-label="Toggle Order Book"
            aria-pressed={orderBookOpen}
          >
            <BookOpen className="w-4 h-4" />
          </button>

          {/* Chart Layouts & Multi-Chart Sync */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'layout' ? null : 'layout')}
              className={`meridian-pressable h-8 rounded-full flex items-center justify-center gap-1 transition-colors hover:bg-[var(--bg-surface-hover)] ${
                layoutMode !== '1x1' ? 'px-2.5' : 'w-8'
              }`}
              style={{
                backgroundColor:
                  openMenu === 'layout' || layoutMode !== '1x1' ? 'var(--accent-soft)' : 'transparent',
                color:
                  openMenu === 'layout' || layoutMode !== '1x1'
                    ? 'var(--accent-primary)'
                    : 'var(--text-primary)',
              }}
              title={`Chart layout (${layoutMode})`}
              aria-label="Chart layouts and multi-chart sync"
              aria-expanded={openMenu === 'layout'}
            >
              {layoutMode === '1x2' ? (
                <Columns2 className="w-4 h-4 shrink-0" />
              ) : layoutMode === '2x1' ? (
                <Rows2 className="w-4 h-4 shrink-0" />
              ) : (
                <LayoutGrid className="w-4 h-4 shrink-0" />
              )}
              {layoutMode !== '1x1' && (
                <span className="text-[11px] font-mono-tabular font-semibold">{layoutMode}</span>
              )}
            </button>

            {openMenu === 'layout' && (
              <div
                className="meridian-popover-enter absolute top-10 right-0 w-[340px] max-w-[calc(100vw-20px)] rounded-2xl border z-50 overflow-hidden"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-popover)',
                }}
                role="dialog"
                aria-label="Chart layout and multi-chart sync"
              >
                <div
                  className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-3 border-b"
                  style={{ borderColor: 'var(--border-color)' }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold leading-tight">Chart Layout &amp; Sync</div>
                      <div className="text-[10.5px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                        Pick a grid, then link panes together
                      </div>
                    </div>
                  </div>
                  <span
                    className="text-[10px] font-mono-tabular font-semibold px-2 py-0.5 rounded-full shrink-0"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                  >
                    {layoutMode}
                  </span>
                </div>

                <div className="p-3 max-h-[min(72dvh,580px)] overflow-y-auto">
                  <div className="grid grid-cols-3 gap-2">
                    {LAYOUT_OPTIONS.map((opt) => {
                      const active = layoutMode === opt.mode;
                      return (
                        <button
                          key={opt.mode}
                          type="button"
                          onClick={() => {
                            onSelectLayout(opt.mode);
                            setOpenMenu(null);
                          }}
                          className="meridian-pressable flex flex-col gap-1.5 p-2 rounded-xl border text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                          style={{
                            borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          }}
                          aria-pressed={active}
                          title={`${opt.label} (${opt.badge})`}
                        >
                          <LayoutModeGlyph mode={opt.mode} active={active} />
                          <span className="flex items-center justify-between gap-1 w-full">
                            <span
                              className="text-[10.5px] font-semibold truncate"
                              style={{ color: active ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                            >
                              {opt.label}
                            </span>
                            {active ? (
                              <Check className="w-3 h-3 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                            ) : (
                              <span
                                className="text-[9px] font-mono-tabular shrink-0"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {opt.badge}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 pt-3 border-t" style={{ borderColor: 'var(--border-color)' }}>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-semibold">
                        <Link2 className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                        Multi-Chart Sync
                      </span>
                      <span className="text-[10px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
                        {[syncCrosshair, syncSymbol, syncTimeframe, syncDrawings, syncDateRange, syncReplay].filter(Boolean).length}/6 on
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        {
                          key: 'crosshair',
                          label: 'Crosshair',
                          desc: 'Mirror cursor time',
                          value: syncCrosshair,
                          onToggle: onToggleSyncCrosshair,
                        },
                        {
                          key: 'symbol',
                          label: 'Symbol',
                          desc: 'Switch all tickers',
                          value: syncSymbol,
                          onToggle: onToggleSyncSymbol,
                        },
                        {
                          key: 'timeframe',
                          label: 'Timeframe',
                          desc: 'Match intervals',
                          value: syncTimeframe,
                          onToggle: onToggleSyncTimeframe,
                        },
                        {
                          key: 'drawings',
                          label: 'Drawings',
                          desc: 'Share annotations',
                          value: syncDrawings,
                          onToggle: onToggleSyncDrawings,
                        },
                        {
                          key: 'daterange',
                          label: 'Date Range',
                          desc: 'Jump all charts',
                          value: syncDateRange,
                          onToggle: onToggleSyncDateRange,
                        },
                        {
                          key: 'replay',
                          label: 'Bar Replay',
                          desc: 'Replay in sync',
                          value: syncReplay,
                          onToggle: onToggleSyncReplay,
                        },
                      ].map((item) =>
                        item.onToggle ? (
                          <button
                            key={item.key}
                            type="button"
                            role="switch"
                            aria-checked={item.value}
                            onClick={item.onToggle}
                            className="meridian-pressable flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                            style={{
                              borderColor: item.value ? 'var(--accent-primary)' : 'var(--border-color)',
                              backgroundColor: item.value ? 'var(--accent-soft)' : 'var(--bg-surface)',
                            }}
                          >
                            <span className="min-w-0">
                              <span
                                className="block text-[11px] font-semibold leading-tight truncate"
                                style={{ color: item.value ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                              >
                                {item.label}
                              </span>
                              <span
                                className="block text-[9.5px] leading-tight mt-0.5 truncate"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {item.desc}
                              </span>
                            </span>
                            <span
                              className="relative inline-flex items-center w-7 h-4 rounded-full shrink-0 transition-colors"
                              style={{
                                backgroundColor: item.value ? 'var(--accent-primary)' : 'var(--border-strong)',
                              }}
                            >
                              <span
                                className="w-3 h-3 rounded-full bg-white shadow-xs transition-transform"
                                style={{
                                  transform: item.value ? 'translateX(15px)' : 'translateX(2px)',
                                  transitionDuration: '160ms',
                                }}
                              />
                            </span>
                          </button>
                        ) : null
                      )}
                    </div>
                  </div>
                </div>

                {onOpenLayoutModal && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenLayoutModal();
                    }}
                    className="w-full px-4 py-2.5 text-xs font-semibold flex items-center justify-between gap-2 border-t transition-colors hover:bg-[var(--bg-surface-hover)]"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--accent-primary)',
                    }}
                  >
                    <span className="flex items-center gap-2">
                      <Grid2x2 className="w-3.5 h-3.5" />
                      <span>Trader Layouts &amp; Presets</span>
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 -rotate-90" />
                  </button>
                )}
              </div>
            )}
          </div>

          {onOpenShare && (
            <button
              type="button"
              onClick={onOpenShare}
              className="meridian-btn-icon w-8 h-8"
              title="Share chart setup link"
              aria-label="Share chart setup"
            >
              <Share2 className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onTakeSnapshot?.()}
            className="meridian-btn-icon w-8 h-8"
            title="Download PNG chart snapshot"
            aria-label="Take chart snapshot"
          >
            <Camera className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="meridian-btn-icon w-8 h-8"
            title="Chart & theme settings"
            aria-label="Settings"
          >
            <Settings className="w-4 h-4" />
          </button>

          <span className="h-5 w-px mx-1 shrink-0" style={{ backgroundColor: 'var(--border-color)' }} />

          <button
            type="button"
            onClick={() => onToggleFullscreen?.()}
            className="meridian-btn-icon w-8 h-8"
            style={{
              backgroundColor: isFullscreen ? 'var(--accent-soft)' : 'transparent',
              color: isFullscreen ? 'var(--accent-primary)' : 'var(--text-primary)',
            }}
            title={isFullscreen ? 'Exit fullview (Esc)' : 'Fullview chart'}
            aria-label={isFullscreen ? 'Exit fullview' : 'Fullview chart'}
            aria-pressed={isFullscreen}
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};

export const TopNav = React.memo(TopNavInner);
