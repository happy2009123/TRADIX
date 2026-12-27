import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart2,
  Bell,
  Bookmark,
  Brush,
  CandlestickChart,
  ChevronDown,
  Check,
  Circle,
  Clock3,
  Cloud,
  Compass,
  Copy,
  Download,
  Ellipsis,
  Eraser,
  Eye,
  EyeOff,
  GitCommitHorizontal,
  Globe2,
  Image as ImageIcon,
  LayoutGrid,
  LineChart,
  Link2,
  List,
  Lock,
  LogOut,
  Magnet,
  Maximize2,
  MessageCircle,
  Minimize2,
  Minus,
  Monitor,
  Moon,
  MoreHorizontal,
  MousePointer2,
  Pencil,
  PenTool,
  Plus,
  Ruler,
  Search,
  SeparatorVertical,
  Settings,
  Share2,
  Shield,
  SkipForward,
  SlidersHorizontal,
  Snowflake,
  Square,
  Star,
  Sun,
  Trash2,
  TrendingDown,
  TrendingUp,
  Type,
  Undo2,
  Unlock,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  AssetClass,
  ChartCustomSettings,
  ChartPaneState,
  ChartType,
  ConnectionStatus,
  DataSourceMode,
  DrawingObject,
  DrawingPoint,
  DrawingTool,
  IndicatorConfig,
  OHLCVBar,
  PaperTrade,
  PriceAlert,
  ThemeMode,
  ThemeTokens,
  Timeframe,
  WatchlistGroup,
} from '../types/market';
import {
  ASSET_CLASS_LABELS,
  formatPrice,
  getDynamicInstruments,
  getInstrumentBySymbol,
  INSTRUMENTS,
  TIMEFRAMES,
} from '../data/instruments';
import { marketAdapter } from '../data/marketAdapter';
import { createIndicatorInstance, INDICATOR_CATALOG } from '../utils/indicators';
import { ChartPane, DateRangeCommand } from './ChartPane';
import { FloatingChartToolbar } from './FloatingChartToolbar';
import { getDrawingToolLabel } from '../data/drawingTools';
import { DrawingLineStyle } from './LeftDrawingToolbar';
import { DrawingSettingsModal } from './DrawingSettingsModal';
import { CenteredDrumWheel, CenteredDrumWheelHandle, DrumWheelItem, wrapIndex } from './CenteredDrumWheel';
import { InlineDrumWheel } from './InlineDrumWheel';
import { getMarketSessionGuide } from '../utils/marketHours';
import type { User } from '../firebase';
import { SnowCap, type WinterEffectMode } from './WinterEffectsLayer';
import { MobileChatPanel } from './MobileChatPanel';
import { buildShareableSetupUrl } from '../utils/shareSetup';
import { CHART_TYPE_OPTIONS, ChartTypeIcon, getChartTypeShortLabel } from './ChartTypeIcon';
import { usePresence } from '../hooks/usePresence';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

interface MobileWorkspaceProps {
  activePane: ChartPaneState;
  activeBars: OHLCVBar[];
  activeSource: DataSourceMode;
  activeProvider: string;
  activeMarketStatus?: 'open' | 'closed';
  themeMode: ThemeMode;
  effectiveMode: 'light' | 'dark';
  themeTokens: ThemeTokens;
  chartSettings: ChartCustomSettings;
  activeTool: DrawingTool;
  drawingColor: string;
  drawingLineWidth?: number;
  drawingLineStyle?: 'solid' | 'dashed' | 'dotted';
  drawingsVisible?: boolean;
  drawings: DrawingObject[];
  alerts?: PriceAlert[];
  paperTrades?: PaperTrade[];
  watchlists: WatchlistGroup[];
  activeWatchlistId: string;
  recentSymbols?: string[];
  canUndo: boolean;
  canRedo?: boolean;
  dateRangeCommand: DateRangeCommand | null;
  onSelectSymbol: (symbol: string) => void;
  onSelectTimeframe: (tf: Timeframe) => void;
  onSelectChartType: (ct: ChartType) => void;
  onSelectTool: (tool: DrawingTool) => void;
  onChangeDrawingColor?: (color: string) => void;
  onChangeDrawingLineWidth?: (w: number) => void;
  onChangeDrawingLineStyle?: (s: DrawingLineStyle) => void;
  onToggleDrawingsVisible?: () => void;
  onResetChartColors?: () => void;
  onToggleMagnet: () => void;
  snapMode?: 'off' | 'weak' | 'strong';
  magnetMode?: boolean;
  angleSnap?: boolean;
  onSetSnapMode?: (mode: 'off' | 'weak' | 'strong') => void;
  onToggleAngleSnap?: () => void;
  onApplyDrawingStyleToAll?: (patch: {
    color?: string;
    lineWidth?: number;
    lineStyle?: DrawingLineStyle;
  }) => void;
  onUndo: () => void;
  onRedo?: () => void;
  onAddDrawing: (drawing: DrawingObject) => void;
  onUpdateDrawing?: (id: string, patch: Partial<DrawingObject>) => void;
  onRemoveDrawing: (id: string) => void;
  onClearDrawings: () => void;
  onClearIndicators?: () => void;
  onClearAllObjects?: () => void;
  indicatorCount?: number;
  onRequestTextInput: (
    paneId: string,
    symbol: string,
    point: DrawingPoint,
    tool?: 'text' | 'note' | 'callout',
    points?: DrawingPoint[]
  ) => void;
  onEditDrawingText?: (drawing: DrawingObject) => void;
  onToolComplete: () => void;
  onAddAlert?: (symbol: string, condition: 'above' | 'below', targetPrice: number, note?: string) => void;
  onUpdateAlert?: (id: string, patch: { targetPrice?: number; condition?: 'above' | 'below'; note?: string }) => void;
  onToggleAlert?: (id: string) => void;
  onDeleteAlert?: (id: string) => void;
  paperEquity?: number;
  onPlacePaperTrade?: (params: {
    symbol: string;
    side: 'long' | 'short';
    notionalUsd: number;
    entryPrice: number;
    stopLoss?: number;
    takeProfit?: number;
    note?: string;
  }) => void;
  onUpdatePaperTrade?: (
    tradeId: string,
    patch: { stopLoss?: number; takeProfit?: number; note?: string }
  ) => void;
  onClosePaperTrade?: (tradeId: string, exitPrice: number) => void;
  onPartialClosePaperTrade?: (tradeId: string, exitPrice: number, fraction?: number) => void;
  onReplayStateChange?: (paneId: string, state: { active: boolean; currentPrice: number | null }) => void;
  onReplayBarStep?: (symbol: string, bar: OHLCVBar) => void;
  onExportBackup?: () => void;
  onImportBackup?: (file: File) => void;
  onBarsLoaded: (
    paneId: string,
    bars: OHLCVBar[],
    source: DataSourceMode,
    provider: string,
    marketStatus?: 'open' | 'closed'
  ) => void;
  onSelectWatchlist: (id: string) => void;
  onAddSymbolToWatchlist: (symbol: string) => void;
  onRemoveSymbolFromWatchlist: (symbol: string) => void;
  onAddIndicator: (ind: IndicatorConfig) => void;
  onUpdateIndicator: (uid: string, patch: Partial<IndicatorConfig>) => void;
  onRemoveIndicator: (uid: string) => void;
  onOpenIndicatorSettings?: (uid: string) => void;
  onChangeThemeMode: (mode: ThemeMode) => void;
  winterMode?: WinterEffectMode;
  onChangeWinterMode?: (mode: WinterEffectMode) => void;
  onUpdateChartSettings: (patch: Partial<ChartCustomSettings>) => void;
  onOpenSymbolSearch: () => void;
  onOpenPaper?: () => void;
  onOpenMt5?: () => void;
  mt5Connected?: boolean;
  mt5PositionsCount?: number;
  onOpenBacktest?: () => void;
  onOpenLayoutModal?: () => void;
  onSaveCanvasTemplate?: (name: string) => void;
  onOpenTemplates?: () => void;
  onOpenFullSettings: () => void;
  authUser?: User | null;
  cloudSyncing?: boolean;
  isAdmin?: boolean;
  onOpenAdmin?: () => void;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
  onOpenLogin?: () => void;
}

type MobileTab = 'chart' | 'watchlist' | 'markets' | 'indicators' | 'chat' | 'alerts' | 'settings';

const MOBILE_TOOLS: { id: DrawingTool; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'cursor', label: 'Pan / Zoom', Icon: MousePointer2 },
  { id: 'trendline', label: 'Trendline', Icon: GitCommitHorizontal },
  { id: 'hline', label: 'H-Line', Icon: Minus },
  { id: 'hray', label: 'H-Ray', Icon: ArrowRight },
  { id: 'vline', label: 'V-Line', Icon: SeparatorVertical },
  { id: 'arrow', label: 'Arrow', Icon: ArrowUpRight },
  { id: 'channel', label: 'Channel', Icon: SlidersHorizontal },
  { id: 'brush', label: 'Brush', Icon: Brush },
  { id: 'rectangle', label: 'Rectangle', Icon: Square },
  { id: 'ellipse', label: 'Ellipse', Icon: Circle },
  { id: 'fibonacci', label: 'Fib Retrace', Icon: TrendingUp },
  { id: 'text', label: 'Text', Icon: Type },
  { id: 'measure', label: 'Measure', Icon: Ruler },
  { id: 'eraser', label: 'Eraser', Icon: Eraser },
];

const MOBILE_DRAW_COLORS = ['#c2410c', '#ea580c', '#0b8a4b', '#eab308', '#d92d3b', '#1c1917'];

const FAVORITE_TF_STORAGE_KEY = 'meridian_favorite_timeframes_v1';
const DEFAULT_FAVORITE_TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1D'];

const TIMEFRAME_WHEEL_LABELS: Record<Timeframe, string> = {
  '1m': '1 minute',
  '2m': '2 minutes',
  '3m': '3 minutes',
  '5m': '5 minutes',
  '10m': '10 minutes',
  '15m': '15 minutes',
  '20m': '20 minutes',
  '30m': '30 minutes',
  '45m': '45 minutes',
  '1h': '1 hour',
  '2h': '2 hours',
  '3h': '3 hours',
  '4h': '4 hours',
  '6h': '6 hours',
  '8h': '8 hours',
  '12h': '12 hours',
  '1D': '1 day',
  '2D': '2 days',
  '3D': '3 days',
  '4D': '4 days',
  '5D': '5 days',
  '1W': '1 week',
  '2W': '2 weeks',
  '1M': '1 month',
  '3M': '3 months',
  '6M': '6 months',
  '12M': '12 months',
};

const TIMEFRAME_GROUPS: { title: string; items: Timeframe[] }[] = [
  { title: 'Minutes', items: ['1m', '2m', '3m', '5m', '10m', '15m', '20m', '30m', '45m'] },
  { title: 'Hours', items: ['1h', '2h', '3h', '4h', '6h', '8h', '12h'] },
  { title: 'Days', items: ['1D', '2D', '3D', '4D', '5D'] },
  { title: 'Weeks & Months', items: ['1W', '2W', '1M', '3M', '6M', '12M'] },
];

const CURRENCY_BADGE_STYLES: Record<string, { bg: string; fg: string; accent: string; label: string }> = {
  EUR: { bg: '#78350f', fg: '#ffd700', accent: '#78350f', label: '€' },
  USD: { bg: '#9a3412', fg: '#ffffff', accent: '#dc2626', label: '$' },
  GBP: { bg: '#78350f', fg: '#ffffff', accent: '#c8102e', label: '£' },
  JPY: { bg: '#faf8f5', fg: '#bc002d', accent: '#bc002d', label: '¥' },
  CAD: { bg: '#dc2626', fg: '#ffffff', accent: '#ffffff', label: 'C' },
  AUD: { bg: '#7c2d12', fg: '#ffffff', accent: '#dc2626', label: 'A' },
  NZD: { bg: '#92400e', fg: '#ffffff', accent: '#cc142b', label: 'N' },
  CHF: { bg: '#dc2626', fg: '#ffffff', accent: '#ffffff', label: '+' },
  INR: { bg: '#f97316', fg: '#9a3412', accent: '#16a34a', label: '₹' },
  CNY: { bg: '#de2910', fg: '#ffde00', accent: '#ffde00', label: '¥' },
  HKD: { bg: '#de2910', fg: '#ffffff', accent: '#ffffff', label: 'H' },
};

const CRYPTO_BADGE_STYLES: Record<string, { bg: string; glyph: string }> = {
  BTC: { bg: '#f7931a', glyph: '₿' },
  ETH: { bg: '#9a5b2b', glyph: 'Ξ' },
  SOL: { bg: '#d97706', glyph: 'S' },
  XRP: { bg: '#29231d', glyph: 'X' },
  DOGE: { bg: '#c2a633', glyph: 'Ð' },
  BNB: { bg: '#f3ba2f', glyph: 'B' },
  AVAX: { bg: '#e84142', glyph: 'A' },
  ADA: { bg: '#7c2d12', glyph: 'A' },
  LINK: { bg: '#9a5b2b', glyph: 'L' },
  ARB: { bg: '#b45309', glyph: 'A' },
  OP: { bg: '#ff0420', glyph: 'O' },
  SUI: { bg: '#d97706', glyph: 'S' },
  MATIC: { bg: '#ea580c', glyph: 'M' },
  DOT: { bg: '#be123c', glyph: 'D' },
  LTC: { bg: '#78716c', glyph: 'Ł' },
  USDT: { bg: '#26a17b', glyph: '₮' },
  USDC: { bg: '#0f8a4d', glyph: '$' },
};

const BRAND_BADGE_COLORS: Record<string, string> = {
  AAPL: '#57534e',
  NVDA: '#76b900',
  MSFT: '#c2410c',
  TSLA: '#cc0000',
  AMZN: '#ff9900',
  GOOGL: '#c2410c',
  META: '#9a3412',
  JPM: '#57534e',
  SPY: '#78716c',
  QQQ: '#9a3412',
  AMD: '#1c1917',
  SPX: '#a16207',
  NDX: '#b45309',
  DJI: '#a16207',
  NIFTY: '#16a34a',
  BANKNIFTY: '#78716c',
  SENSEX: '#ea580c',
};

const FALLBACK_BADGE_PALETTE = [
  '#c2410c',
  '#a16207',
  '#b45309',
  '#0b8a4b',
  '#d97706',
  '#d92d3b',
  '#57534e',
  '#78716c',
];

const hashSymbolColor = (sym: string): string => {
  let h = 0;
  for (let i = 0; i < sym.length; i += 1) {
    h = (h * 31 + sym.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_BADGE_PALETTE[h % FALLBACK_BADGE_PALETTE.length];
};

const SymbolWheelBadge: React.FC<{ symbol: string }> = ({ symbol }) => {
  const clean = symbol.toUpperCase().replace(/=X$/i, '').replace(/[-/_]/g, '');
  const baseTicker = symbol
    .toUpperCase()
    .replace(/[-/](SPOT|PERP|USD|USDT|USDC)$/i, '')
    .replace(/=X$/i, '');

  // Precious metals / commodities
  if (clean.startsWith('XAU') || clean.startsWith('GOLD')) {
    return (
      <span
        className="relative inline-flex items-center justify-center w-[24px] h-[24px] rounded-full shrink-0 text-[10px] font-black text-white shadow-sm"
        style={{ background: 'linear-gradient(135deg, #facc15 0%, #ca8a04 100%)' }}
        aria-hidden="true"
      >
        Au
      </span>
    );
  }
  if (clean.startsWith('XAG') || clean.startsWith('SILVER')) {
    return (
      <span
        className="relative inline-flex items-center justify-center w-[24px] h-[24px] rounded-full shrink-0 text-[10px] font-black text-[#1c1917] shadow-sm"
        style={{ background: 'linear-gradient(135deg, #e7e5e4 0%, #a8a29e 100%)' }}
        aria-hidden="true"
      >
        Ag
      </span>
    );
  }

  // Dual-circle FX pair badge (matches TradingView style)
  if (clean.length === 6) {
    const base = clean.slice(0, 3);
    const quote = clean.slice(3, 6);
    const bStyle = CURRENCY_BADGE_STYLES[base];
    const qStyle = CURRENCY_BADGE_STYLES[quote];
    if (bStyle && qStyle) {
      return (
        <span className="relative inline-flex w-[26px] h-[24px] shrink-0" aria-hidden="true">
          <span
            className="absolute right-0 top-0 w-[16px] h-[16px] rounded-full flex items-center justify-center text-[8px] font-black border border-white/80 shadow-sm"
            style={{ backgroundColor: qStyle.bg, color: qStyle.fg }}
          >
            {qStyle.label}
          </span>
          <span
            className="absolute left-0 bottom-0 w-[16px] h-[16px] rounded-full flex items-center justify-center text-[8px] font-black border border-white shadow-sm"
            style={{ backgroundColor: bStyle.bg, color: bStyle.fg }}
          >
            {bStyle.label}
          </span>
        </span>
      );
    }
  }

  // Crypto coin badge
  const cryptoStyle = CRYPTO_BADGE_STYLES[baseTicker];
  if (cryptoStyle) {
    return (
      <span
        className="inline-flex items-center justify-center w-[24px] h-[24px] rounded-full shrink-0 text-[12px] font-black text-white shadow-sm"
        style={{ backgroundColor: cryptoStyle.bg }}
        aria-hidden="true"
      >
        {cryptoStyle.glyph}
      </span>
    );
  }

  // Stock / ETF / Index monogram badge
  const bg = BRAND_BADGE_COLORS[baseTicker] || hashSymbolColor(baseTicker);
  const letters = baseTicker.replace(/[^A-Z0-9]/g, '').slice(0, baseTicker.length <= 2 ? 2 : 1) || '?';
  return (
    <span
      className="inline-flex items-center justify-center w-[24px] h-[24px] rounded-full shrink-0 text-[11px] font-black text-white shadow-sm"
      style={{ backgroundColor: bg }}
      aria-hidden="true"
    >
      {letters}
    </span>
  );
};


export const MobileWorkspace: React.FC<MobileWorkspaceProps> = ({
  activePane,
  activeBars,
  activeSource,
  activeMarketStatus,
  themeMode,
  effectiveMode,
  themeTokens,
  chartSettings,
  activeTool,
  drawingColor,
  drawingLineWidth = 1.75,
  drawingLineStyle = 'solid',
  drawingsVisible = true,
  drawings,
  alerts = [],
  paperTrades = [],
  watchlists,
  activeWatchlistId,
  recentSymbols = [],
  canUndo,
  canRedo = false,
  dateRangeCommand,
  onSelectSymbol,
  onSelectTimeframe,
  onSelectChartType,
  onSelectTool,
  onChangeDrawingColor,
  onChangeDrawingLineWidth,
  onChangeDrawingLineStyle,
  onToggleDrawingsVisible,
  onResetChartColors,
  onToggleMagnet,
  snapMode,
  magnetMode = false,
  angleSnap = false,
  onSetSnapMode,
  onToggleAngleSnap,
  onApplyDrawingStyleToAll,
  onUndo,
  onRedo,
  onAddDrawing,
  onUpdateDrawing,
  onRemoveDrawing,
  onClearDrawings,
  onClearIndicators,
  onClearAllObjects,
  indicatorCount,
  onRequestTextInput,
  onEditDrawingText,
  onToolComplete,
  onAddAlert,
  onUpdateAlert,
  onToggleAlert,
  onDeleteAlert,
  paperEquity = 100000,
  onPlacePaperTrade,
  onUpdatePaperTrade,
  onClosePaperTrade,
  onPartialClosePaperTrade,
  onReplayStateChange,
  onReplayBarStep,
  onExportBackup,
  onImportBackup,
  onBarsLoaded,
  onSelectWatchlist,
  onAddSymbolToWatchlist,
  onRemoveSymbolFromWatchlist,
  onAddIndicator,
  onUpdateIndicator,
  onRemoveIndicator,
  onOpenIndicatorSettings,
  onChangeThemeMode,
  winterMode = 'festive',
  onChangeWinterMode,
  onUpdateChartSettings,
  onOpenSymbolSearch,
  onOpenPaper,
  onOpenMt5,
  mt5Connected = false,
  mt5PositionsCount = 0,
  onOpenBacktest,
  onOpenLayoutModal,
  onSaveCanvasTemplate,
  onOpenTemplates,
  onOpenFullSettings,
  authUser = null,
  cloudSyncing = false,
  isAdmin = false,
  onOpenAdmin,
  onSignInGoogle,
  onSignOutGoogle,
  onOpenLogin,
}) => {
  const [mobileTab, setMobileTab] = useState<MobileTab>('chart');
  const chartActionBarRef = useRef<HTMLDivElement | null>(null);
  const [chartActionBarShadows, setChartActionBarShadows] = useState({ left: false, right: true });
  const updateChartActionBarShadows = useCallback(() => {
    const el = chartActionBarRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setChartActionBarShadows((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right }
    );
  }, []);
  const [mobileAvatarBroken, setMobileAvatarBroken] = useState(false);
  const [showFloatingTools, setShowFloatingTools] = useState<boolean>(false);
  const [isMobileFullscreen, setIsMobileFullscreen] = useState<boolean>(false);
  const [snapshotCommand, setSnapshotCommand] = useState<number>(0);
  const [replayToggleNonce, setReplayToggleNonce] = useState<number>(0);
  const [alertPriceInput, setAlertPriceInput] = useState<string>('');
  const [alertCondition, setAlertCondition] = useState<'above' | 'below'>('above');
  const [alertNote, setAlertNote] = useState<string>('');
  const [indQuery, setIndQuery] = useState('');
  const [drawingQuery, setDrawingQuery] = useState('');
  const [confirmClearDrawings, setConfirmClearDrawings] = useState(false);
  const [editingDrawingId, setEditingDrawingId] = useState<string | null>(null);
  const [wlQuery, setWlQuery] = useState('');
  const [wlSortMode, setWlSortMode] = useState<'custom' | 'gainers' | 'losers' | 'volatility'>('custom');
  const [marketQuery, setMarketQuery] = useState('');
  const [marketCategory, setMarketCategory] = useState<'all' | AssetClass>('all');
  const [mobileToast, setMobileToast] = useState<string | null>(null);
  const [showTypeMenu, setShowTypeMenu] = useState(false);
  const [showTimeframeMenu, setShowTimeframeMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showExportSheet, setShowExportSheet] = useState(false);
  const typeMenuPresence = usePresence(showTypeMenu, 150);
  const [bracketSignal, setBracketSignal] = useState<{ side: 'long' | 'short'; nonce: number } | null>(null);
  const [isBracketPlannerOpen, setIsBracketPlannerOpen] = useState<boolean>(false);
  const [marketTick, setMarketTick] = useState(0);
  const [wsStatus, setWsStatus] = useState<ConnectionStatus>(() =>
    marketAdapter.getConnectionStatusForSymbol(activePane.symbol)
  );

  useEffect(() => {
    setMobileAvatarBroken(false);
  }, [authUser?.photoURL]);

  const activeWatchlist = useMemo(
    () => watchlists.find((w) => w.id === activeWatchlistId) || watchlists[0],
    [watchlists, activeWatchlistId]
  );

  const [activeWheel, setActiveWheel] = useState<'symbol' | 'timeframe' | null>(null);
  const [favoriteTimeframes, setFavoriteTimeframes] = useState<Timeframe[]>(() => {
    try {
      const raw = window.localStorage.getItem(FAVORITE_TF_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = new Set(TIMEFRAMES.map((t) => t.value));
          const filtered = parsed.filter((x): x is Timeframe => typeof x === 'string' && valid.has(x as Timeframe));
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

  const favoriteTfSet = useMemo(() => new Set<Timeframe>(favoriteTimeframes), [favoriteTimeframes]);

  const toggleFavoriteTimeframe = useCallback((tf: Timeframe) => {
    setFavoriteTimeframes((prev) => {
      if (prev.includes(tf)) {
        // Keep at least one favorite so the quick strip never empties unexpectedly
        return prev.length > 1 ? prev.filter((item) => item !== tf) : prev;
      }
      const next = [...prev, tf];
      // Keep favorites sorted chronologically
      const order = new Map(TIMEFRAMES.map((t, idx) => [t.value, idx]));
      return next.sort((a, b) => (order.get(a) ?? 99) - (order.get(b) ?? 99));
    });
  }, []);

  // Starred favorite timeframes get highest priority at the start of the timeframe wheel
  const orderedTimeframes = useMemo(() => {
    const order = new Map(TIMEFRAMES.map((t, idx) => [t.value, idx]));
    const starred = TIMEFRAMES.filter((t) => favoriteTfSet.has(t.value)).sort(
      (a, b) => (order.get(a.value) ?? 99) - (order.get(b.value) ?? 99)
    );
    const rest = TIMEFRAMES.filter((t) => !favoriteTfSet.has(t.value));
    return [...starred, ...rest];
  }, [favoriteTfSet]);

  const timeframeWheelItems = useMemo<DrumWheelItem[]>(
    () =>
      orderedTimeframes.map((tf) => ({
        id: tf.value,
        label: TIMEFRAME_WHEEL_LABELS[tf.value] || tf.label,
        priority: favoriteTfSet.has(tf.value) ? 'star' : null,
      })),
    [orderedTimeframes, favoriteTfSet]
  );

  const activeWatchlistSymbolSet = useMemo(
    () => new Set(activeWatchlist.symbols.filter(Boolean).map((s) => s.toUpperCase())),
    [activeWatchlist.symbols]
  );

  const chartSelectorSymbols = useMemo(() => {
    const seen = new Set<string>();
    const ordered: string[] = [];
    const pushUnique = (raw?: string) => {
      const sym = raw?.trim();
      if (!sym) return;
      const key = sym.toUpperCase();
      if (seen.has(key)) return;
      seen.add(key);
      ordered.push(sym);
    };

    // 1. Highest priority: active watchlist symbols in user order
    activeWatchlist.symbols.forEach(pushUnique);
    // 2. Symbols from other watchlists
    watchlists.forEach((wl) => {
      if (wl.id !== activeWatchlist.id) {
        wl.symbols.forEach(pushUnique);
      }
    });
    // 3. Recently viewed symbols
    recentSymbols.forEach(pushUnique);
    // 4. All curated instruments
    INSTRUMENTS.forEach((item) => pushUnique(item.symbol));
    // 5. All dynamically registered instruments
    getDynamicInstruments().forEach((item) => pushUnique(item.symbol));
    // 6. Ensure active chart symbol is always present
    pushUnique(activePane.symbol);

    return ordered;
  }, [activeWatchlist.id, activeWatchlist.symbols, watchlists, recentSymbols, activePane.symbol, activeWheel]);

  const symbolWheelItems = useMemo<DrumWheelItem[]>(
    () =>
      chartSelectorSymbols.map((sym) => ({
        id: sym,
        label: sym,
        badge: <SymbolWheelBadge symbol={sym} />,
        priority: activeWatchlistSymbolSet.has(sym.toUpperCase()) ? 'dot' : null,
      })),
    [chartSelectorSymbols, activeWatchlistSymbolSet]
  );

  const WHEEL_ITEM_HEIGHT = 38;
  const TAP_SLOP_PX = 10;

  const drumWheelRef = useRef<CenteredDrumWheelHandle | null>(null);
  const wheelInitialIndexRef = useRef<number>(0);
  const wheelOffsetRef = useRef<number>(0);
  const activeWheelRef = useRef<'symbol' | 'timeframe' | null>(null);
  const collapseTimerRef = useRef<number | null>(null);
  const cleanupDragRef = useRef<(() => void) | null>(null);
  const suppressClickUntilRef = useRef<{ symbol: number; timeframe: number }>({
    symbol: 0,
    timeframe: 0,
  });
  const cardDragMovedRef = useRef<boolean>(false);
  const sheetOpenedAtRef = useRef<number>(0);
  const timeframeSheetSwipe = useSwipeDownToClose({
    onClose: () => setShowTimeframeMenu(false),
  });
  const exportSheetSwipe = useSwipeDownToClose({
    onClose: () => setShowExportSheet(false),
  });
  const moreSheetSwipe = useSwipeDownToClose({
    onClose: () => setShowMoreMenu(false),
  });
  const snapshotProviderRef = useRef<(() => Promise<Blob | null>) | null>(null);
  const registerSnapshotProvider = useCallback(
    (provider: (() => Promise<Blob | null>) | null) => {
      snapshotProviderRef.current = provider;
    },
    []
  );

  const openTimeframeSheet = useCallback(() => {
    sheetOpenedAtRef.current = Date.now();
    setShowTimeframeMenu(true);
    setShowFloatingTools(false);
    setShowTypeMenu(false);
    setShowMoreMenu(false);
    setShowExportSheet(false);
  }, []);

  useEffect(() => {
    activeWheelRef.current = activeWheel;
  }, [activeWheel]);

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.();
      if (collapseTimerRef.current !== null) window.clearTimeout(collapseTimerRef.current);
    };
  }, []);

  const clearCollapseTimer = useCallback(() => {
    if (collapseTimerRef.current !== null) {
      window.clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
  }, []);

  const scheduleWheelClose = useCallback(
    (delayMs = 140) => {
      clearCollapseTimer();
      collapseTimerRef.current = window.setTimeout(() => {
        collapseTimerRef.current = null;
        setActiveWheel(null);
      }, delayMs);
    },
    [clearCollapseTimer]
  );

  const commitWheelSelection = useCallback(
    (kind: 'symbol' | 'timeframe', rawOffset: number) => {
      const items = kind === 'symbol' ? chartSelectorSymbols : orderedTimeframes.map((t) => t.value);
      const count = items.length;
      if (count === 0) return;
      const idx = count >= 3 ? wrapIndex(Math.round(rawOffset), count) : Math.max(0, Math.min(count - 1, Math.round(rawOffset)));
      const chosen = items[idx];
      if (!chosen) return;
      if (kind === 'symbol') {
        if (chosen !== activePane.symbol) {
          onSelectSymbol(chosen);
        }
        setMobileTab('chart');
      } else {
        const tf = chosen as Timeframe;
        if (tf !== activePane.timeframe) {
          onSelectTimeframe(tf);
        }
      }
    },
    [chartSelectorSymbols, orderedTimeframes, activePane.symbol, activePane.timeframe, onSelectSymbol, onSelectTimeframe]
  );

  const startPillGesture = useCallback(
    (kind: 'symbol' | 'timeframe', e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      cleanupDragRef.current?.();
      clearCollapseTimer();

      const itemsCount = kind === 'symbol' ? chartSelectorSymbols.length : orderedTimeframes.length;
      const currentIdx = Math.max(
        0,
        kind === 'symbol'
          ? chartSelectorSymbols.indexOf(activePane.symbol)
          : orderedTimeframes.findIndex((t) => t.value === activePane.timeframe)
      );

      const startX = e.clientX;
      const startY = e.clientY;
      let dragAnchorY = startY;
      let pointerY = startY;
      let dragging = false;
      let offset = currentIdx;
      let lastTime = performance.now();
      let lastOffset = currentIdx;
      let velocity = 0; // rows per second
      let holdTimer: number | null = null;

      const beginWheelDrag = (anchorY: number) => {
        dragging = true;
        // Anchor drag exactly here so frame 1 starts at 0 movement (zero jump!)
        dragAnchorY = anchorY;
        lastTime = performance.now();
        lastOffset = currentIdx;
        offset = currentIdx;
        velocity = 0;
        suppressClickUntilRef.current[kind] = Date.now() + 500;
        wheelInitialIndexRef.current = currentIdx;
        wheelOffsetRef.current = currentIdx;
        setActiveWheel(kind);
        try {
          navigator.vibrate?.(6);
        } catch {
          // Haptics are optional
        }
      };

      // Press-and-hold (or immediate drag) both activate the centered drum wheel
      if (itemsCount > 1) {
        holdTimer = window.setTimeout(() => {
          holdTimer = null;
          if (!dragging) {
            beginWheelDrag(pointerY);
          }
        }, 240);
      }

      const onMove = (ev: PointerEvent) => {
        pointerY = ev.clientY;
        const dx = ev.clientX - startX;
        const dyFromStart = ev.clientY - startY;
        if (!dragging) {
          // Generous tap slop prevents jittery mobile touches from hijacking a tap
          if (Math.abs(dyFromStart) > TAP_SLOP_PX && Math.abs(dyFromStart) >= Math.abs(dx) * 0.8 && itemsCount > 1) {
            if (holdTimer !== null) {
              window.clearTimeout(holdTimer);
              holdTimer = null;
            }
            beginWheelDrag(ev.clientY);
          }
          return;
        }
        const now = performance.now();
        const dtSec = Math.max(0.004, (now - lastTime) / 1000);
        // Slightly higher ratio feels crisp & responsive under one thumb
        const dy = ev.clientY - dragAnchorY;
        offset = currentIdx - dy / (WHEEL_ITEM_HEIGHT * 0.92);
        const instantVel = (offset - lastOffset) / dtSec;
        velocity = velocity * 0.4 + instantVel * 0.6;
        lastTime = now;
        lastOffset = offset;
        wheelOffsetRef.current = offset;
        drumWheelRef.current?.setOffset(offset);
      };

      const cleanup = () => {
        if (holdTimer !== null) {
          window.clearTimeout(holdTimer);
          holdTimer = null;
        }
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        if (cleanupDragRef.current === cleanup) {
          cleanupDragRef.current = null;
        }
      };

      const onUp = () => {
        cleanup();
        if (dragging) {
          suppressClickUntilRef.current[kind] = Date.now() + 500;
          // Drop stale velocity if finger paused before lifting
          const staleMs = performance.now() - lastTime;
          const releaseVel = staleMs > 90 ? 0 : velocity;
          const wheel = drumWheelRef.current;
          if (wheel) {
            wheel.releaseWithVelocity(releaseVel, (finalOffset) => {
              wheelOffsetRef.current = finalOffset;
              commitWheelSelection(kind, finalOffset);
              scheduleWheelClose(150);
            });
          } else {
            const snapped = Math.round(offset);
            commitWheelSelection(kind, snapped);
            scheduleWheelClose(140);
          }
        }
        // When NOT dragging, let the browser's native onClick fire cleanly so newly
        // mounted portal backdrops never intercept a trailing click and flash-close!
      };

      const onCancel = () => {
        cleanup();
        if (dragging) {
          suppressClickUntilRef.current[kind] = Date.now() + 500;
          drumWheelRef.current?.stopAnimation();
          scheduleWheelClose(100);
        }
      };

      cleanupDragRef.current = cleanup;
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    },
    [chartSelectorSymbols, orderedTimeframes, activePane.symbol, activePane.timeframe, clearCollapseTimer, commitWheelSelection, scheduleWheelClose]
  );

  const startCardGesture = useCallback(
    (kind: 'symbol' | 'timeframe', e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      cleanupDragRef.current?.();
      clearCollapseTimer();
      drumWheelRef.current?.stopAnimation();
      cardDragMovedRef.current = false;

      const startY = e.clientY;
      let dragAnchorY = startY;
      const startOffset = drumWheelRef.current?.getOffset() ?? wheelOffsetRef.current;
      let offset = startOffset;
      let moved = false;
      let lastTime = performance.now();
      let lastOffset = startOffset;
      let velocity = 0;

      const onMove = (ev: PointerEvent) => {
        const dyFromStart = ev.clientY - startY;
        if (!moved) {
          if (Math.abs(dyFromStart) <= 6) return;
          moved = true;
          cardDragMovedRef.current = true;
          dragAnchorY = ev.clientY;
          lastTime = performance.now();
          lastOffset = startOffset;
          velocity = 0;
          return;
        }
        const now = performance.now();
        const dtSec = Math.max(0.004, (now - lastTime) / 1000);
        offset = startOffset - (ev.clientY - dragAnchorY) / (WHEEL_ITEM_HEIGHT * 0.92);
        const instantVel = (offset - lastOffset) / dtSec;
        velocity = velocity * 0.4 + instantVel * 0.6;
        lastTime = now;
        lastOffset = offset;
        wheelOffsetRef.current = offset;
        drumWheelRef.current?.setOffset(offset);
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onEnd);
        if (cleanupDragRef.current === cleanup) {
          cleanupDragRef.current = null;
        }
      };

      const onEnd = () => {
        cleanup();
        if (moved) {
          const staleMs = performance.now() - lastTime;
          const releaseVel = staleMs > 90 ? 0 : velocity;
          const wheel = drumWheelRef.current;
          if (wheel) {
            wheel.releaseWithVelocity(releaseVel, (finalOffset) => {
              wheelOffsetRef.current = finalOffset;
              commitWheelSelection(kind, finalOffset);
              scheduleWheelClose(150);
            });
          } else {
            const snapped = Math.round(offset);
            commitWheelSelection(kind, snapped);
            scheduleWheelClose(140);
          }
        } else {
          // Clean click on open wheel opens search (symbol) or interval sheet (timeframe)
          setActiveWheel(null);
          if (kind === 'symbol') {
            onOpenSymbolSearch();
          } else {
            openTimeframeSheet();
          }
        }
      };

      cleanupDragRef.current = cleanup;
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onEnd);
    },
    [clearCollapseTimer, commitWheelSelection, scheduleWheelClose, onOpenSymbolSearch, openTimeframeSheet]
  );

  const handleWheelStep = useCallback(
    (kind: 'symbol' | 'timeframe', deltaY: number) => {
      const itemsCount = kind === 'symbol' ? chartSelectorSymbols.length : orderedTimeframes.length;
      if (itemsCount <= 1) return;
      const step = deltaY > 0 ? 1 : -1;
      clearCollapseTimer();
      if (activeWheelRef.current !== kind) {
        const currentIdx = Math.max(
          0,
          kind === 'symbol'
            ? chartSelectorSymbols.indexOf(activePane.symbol)
            : orderedTimeframes.findIndex((t) => t.value === activePane.timeframe)
        );
        wheelInitialIndexRef.current = currentIdx;
        wheelOffsetRef.current = currentIdx + step;
        setActiveWheel(kind);
        window.requestAnimationFrame(() => {
          drumWheelRef.current?.animateTo(wheelOffsetRef.current, 145);
        });
      } else {
        const next = Math.round(wheelOffsetRef.current) + step;
        wheelOffsetRef.current = next;
        drumWheelRef.current?.animateTo(next, 145);
      }
      collapseTimerRef.current = window.setTimeout(() => {
        collapseTimerRef.current = null;
        commitWheelSelection(kind, wheelOffsetRef.current);
        setActiveWheel(null);
      }, 900);
    },
    [chartSelectorSymbols, orderedTimeframes, activePane.symbol, activePane.timeframe, clearCollapseTimer, commitWheelSelection]
  );

  useEffect(() => {
    const unsubPrices = marketAdapter.subscribeWatchlistPrices(
      () => {
        setMarketTick((t) => t + 1);
      },
      activeWatchlist.symbols
    );
    const unsubUniverse = marketAdapter.onUniverseUpdate(() => {
      setMarketTick((t) => t + 1);
    });
    return () => {
      unsubPrices();
      unsubUniverse();
    };
  }, [activeWatchlist.symbols]);

  useEffect(() => {
    setWsStatus(marketAdapter.getConnectionStatusForSymbol(activePane.symbol));
    return marketAdapter.onConnectionStatusChangeForSymbol(activePane.symbol, setWsStatus);
  }, [activePane.symbol]);

  const inst = useMemo(
    () => getInstrumentBySymbol(activePane.symbol),
    [activePane.symbol, marketTick]
  );
  const quote = useMemo(() => {
    if (activeBars.length > 0) {
      return marketAdapter.getQuoteFromBars(activePane.symbol, activeBars, activeSource);
    }
    return marketAdapter.getDailyQuote(activePane.symbol);
  }, [activePane.symbol, activeBars, activeSource, marketTick]);

  const filteredCatalog = useMemo(() => {
    const q = indQuery.trim().toLowerCase();
    if (!q) return INDICATOR_CATALOG;
    return INDICATOR_CATALOG.filter(
      (i) => i.shortName.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
    );
  }, [indQuery]);

  const wlSearchResults = useMemo(() => {
    if (!wlQuery.trim()) return [];
    return marketAdapter
      .searchConnectedInstruments(wlQuery)
      .filter((i) => !activeWatchlist.symbols.includes(i.symbol))
      .slice(0, 6);
  }, [wlQuery, activeWatchlist.symbols, marketTick]);

  const marketResults = useMemo(() => {
    const seen = new Set<string>();
    const all = [...getDynamicInstruments(), ...INSTRUMENTS].filter((item) => {
      const key = item.symbol.toUpperCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const q = marketQuery.trim().toLowerCase();
    const filtered = all.filter((item) => {
      if (marketCategory !== 'all' && item.assetClass !== marketCategory) return false;
      if (!q) return true;
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.exchange.toLowerCase().includes(q)
      );
    });
    const limit = q || marketCategory !== 'all' ? 120 : 70;
    return filtered.slice(0, limit);
  }, [marketQuery, marketCategory]);

  const showMobileToast = useCallback((message: string) => {
    setMobileToast(message);
    window.setTimeout(() => setMobileToast(null), 1900);
  }, []);

  const chartShareUrl = useCallback(() => {
    try {
      return buildShareableSetupUrl(activePane);
    } catch {
      return typeof window !== 'undefined' ? window.location.href : '';
    }
  }, [activePane]);

  const chartShareText = useMemo(
    () =>
      `${activePane.symbol} · ${activePane.timeframe} · ${formatPrice(quote.last, inst.precision)}`,
    [activePane.symbol, activePane.timeframe, quote.last, inst.precision]
  );

  const handleShareChart = useCallback(async () => {
    const url = chartShareUrl();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: `${activePane.symbol} Chart`, text: chartShareText, url });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${chartShareText} — ${url}`);
        showMobileToast('Chart link copied');
        return;
      }
      showMobileToast(url);
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        showMobileToast('Unable to share right now');
      }
    }
  }, [activePane.symbol, chartShareText, chartShareUrl, showMobileToast]);

  const handleCopyChartLink = useCallback(async () => {
    const url = chartShareUrl();
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        showMobileToast('Chart link copied');
        return;
      }
      showMobileToast('Copy unavailable on this device');
    } catch {
      showMobileToast('Unable to copy link');
    }
  }, [chartShareUrl, showMobileToast]);

  const downloadSnapshotBlob = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gochart-${activePane.symbol}-${activePane.timeframe}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  }, [activePane.symbol, activePane.timeframe]);

  const handleSaveChartImage = useCallback(async () => {
    try {
      const blob = snapshotProviderRef.current ? await snapshotProviderRef.current() : null;
      if (blob) {
        downloadSnapshotBlob(blob);
        showMobileToast('Chart image saved');
        return;
      }
    } catch {
      // Fall through to command-based snapshot
    }
    setSnapshotCommand((n) => n + 1);
    showMobileToast('Preparing chart snapshot…');
  }, [downloadSnapshotBlob, showMobileToast]);

  const handleShareChartImage = useCallback(async () => {
    try {
      const blob = snapshotProviderRef.current ? await snapshotProviderRef.current() : null;
      if (!blob) {
        await handleShareChart();
        return;
      }
      const filename = `gochart-${activePane.symbol}-${activePane.timeframe}.png`;
      const file = new File([blob], filename, { type: 'image/png' });
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `${activePane.symbol} Chart`,
          text: chartShareText,
          files: [file],
        });
        return;
      }
      downloadSnapshotBlob(blob);
      showMobileToast('Image saved — share sheet unavailable');
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        showMobileToast('Unable to share image right now');
      }
    }
  }, [activePane.symbol, activePane.timeframe, chartShareText, downloadSnapshotBlob, handleShareChart, showMobileToast]);

  useEffect(() => {
    updateChartActionBarShadows();
    const onResize = () => updateChartActionBarShadows();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [mobileTab, isMobileFullscreen, activePane.indicators.length, updateChartActionBarShadows]);

  const positive = quote.change >= 0;
  const paneDrawings = useMemo(
    () => drawings.filter((d) => d.paneId === activePane.id && d.symbol === activePane.symbol),
    [drawings, activePane.id, activePane.symbol]
  );
  const filteredPaneDrawings = useMemo(() => {
    const q = drawingQuery.trim().toLowerCase();
    if (!q) return paneDrawings;
    return paneDrawings.filter((d) => {
      const label = (d.name || d.text || getDrawingToolLabel(d.tool)).toLowerCase();
      return label.includes(q) || getDrawingToolLabel(d.tool).toLowerCase().includes(q);
    });
  }, [paneDrawings, drawingQuery]);

  const sessionGuide = useMemo(
    () => getMarketSessionGuide(inst, activeMarketStatus),
    [inst, activeMarketStatus]
  );

  return (
    <div
      className="flex md:hidden flex-col h-full w-full overflow-hidden select-none"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      {/* Compact tab header for secondary mobile screens (chart stays chrome-free like the reference UI) */}
      {!isMobileFullscreen &&
        (mobileTab === 'watchlist' ||
          mobileTab === 'markets' ||
          mobileTab === 'alerts' ||
          mobileTab === 'settings') && (
          <header
            className="flex items-center justify-between gap-2 min-h-[48px] px-2 pt-[env(safe-area-inset-top)] border-b shrink-0 z-30"
            style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
          >
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                onClick={() => setMobileTab('chart')}
                className="meridian-pressable h-9 pl-2 pr-3 rounded-full border flex items-center gap-1.5 shrink-0"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)',
                  boxShadow: 'var(--shadow-bar)',
                }}
                aria-label="Back to chart"
                title="Back to chart"
              >
                <ArrowLeft className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                <span className="text-[12px] font-semibold leading-none">Chart</span>
              </button>
              <h1 className="text-[15px] font-bold tracking-tight truncate">
                {mobileTab === 'watchlist'
                  ? 'Watchlist'
                  : mobileTab === 'markets'
                    ? 'Markets'
                    : mobileTab === 'alerts'
                      ? 'Price Alerts'
                      : 'More'}
              </h1>
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMobileTab('chart');
                  onOpenSymbolSearch();
                }}
                className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-[var(--bg-surface-hover)] transition-colors"
                style={{ color: 'var(--text-secondary)' }}
                aria-label="Search symbols"
                title="Search symbols"
              >
                <Search className="w-[18px] h-[18px]" />
              </button>

              {onChangeWinterMode && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeWinterMode(
                      winterMode === 'festive' ? 'snow' : winterMode === 'snow' ? 'off' : 'festive'
                    )
                  }
                  className="w-8 h-9 flex items-center justify-center rounded-full"
                  style={{
                    color: winterMode !== 'off' ? '#f59e0b' : 'var(--text-secondary)',
                    backgroundColor: winterMode !== 'off' ? 'rgba(245, 158, 11, 0.12)' : 'transparent',
                  }}
                  aria-label="Toggle winter and Christmas effects"
                  title="Winter & Christmas Effects"
                >
                  <Snowflake className="w-[18px] h-[18px]" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onChangeThemeMode(effectiveMode === 'dark' ? 'light' : 'dark')}
                className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-[var(--bg-surface-hover)] transition-colors"
                style={{ color: 'var(--text-secondary)' }}
                aria-label="Toggle light or dark theme"
                title="Toggle light or dark theme"
              >
                {effectiveMode === 'dark' ? (
                  <Sun className="w-[18px] h-[18px]" />
                ) : (
                  <Moon className="w-[18px] h-[18px]" />
                )}
              </button>

              {authUser ? (
                <button
                  type="button"
                  onClick={() => setMobileTab('settings')}
                  className="w-9 h-9 flex items-center justify-center rounded-full"
                  aria-label="Account and sync settings"
                  title={authUser.email || authUser.displayName || 'Signed in'}
                >
                  {authUser.photoURL && !mobileAvatarBroken ? (
                    <img
                      src={authUser.photoURL}
                      alt={authUser.displayName || 'Account avatar'}
                      referrerPolicy="no-referrer"
                      onError={() => setMobileAvatarBroken(true)}
                      className="w-6 h-6 rounded-full object-cover border"
                      style={{ borderColor: 'var(--border-color)' }}
                    />
                  ) : (
                    <span
                      className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                    >
                      {(authUser.displayName || authUser.email || 'U').charAt(0).toUpperCase()}
                    </span>
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenLogin) onOpenLogin();
                    else if (onSignInGoogle) onSignInGoogle();
                  }}
                  className="h-7 px-2.5 rounded-full text-[11px] font-semibold text-white whitespace-nowrap shrink-0"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Sign in
                </button>
              )}
            </div>
          </header>
        )}

      {/* Main Mobile Content Area */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {mobileTab === 'chart' && (
          <>
            {/* Maximized Canvas-First Mobile Chart */}
            <div className="flex-1 min-h-0 relative">
              <ChartPane
                pane={activePane}
                isActive={true}
                isFullscreen={isMobileFullscreen}
                onToggleFullscreen={() => setIsMobileFullscreen((v) => !v)}
                onSelectPane={() => {}}
                themeTokens={themeTokens}
                chartSettings={chartSettings}
                activeTool={activeTool}
                drawingColor={drawingColor}
                drawingLineWidth={drawingLineWidth}
                drawingLineStyle={drawingLineStyle}
                drawingsVisible={drawingsVisible}
                drawings={drawings}
                alerts={alerts}
                paperTrades={paperTrades}
                dateRangeCommand={dateRangeCommand}
                snapshotCommand={snapshotCommand}
                replayToggleNonce={replayToggleNonce}
                onAddDrawing={onAddDrawing}
                onUpdateDrawing={onUpdateDrawing}
                onRemoveDrawing={onRemoveDrawing}
                onClearPaneDrawings={onClearDrawings}
                onRequestTextInput={onRequestTextInput}
                onEditDrawingText={onEditDrawingText}
                onToolComplete={onToolComplete}
                onBarsLoaded={onBarsLoaded}
                onOpenSymbolSearch={onOpenSymbolSearch}
                onOpenIndicatorSettings={onOpenIndicatorSettings}
                onOpenChartSettings={onOpenFullSettings}
                onUpdateIndicator={onUpdateIndicator}
                onRemoveIndicator={onRemoveIndicator}
                onSelectTimeframe={onSelectTimeframe}
                paperEquity={paperEquity}
                onPlacePaperTrade={onPlacePaperTrade}
                onUpdatePaperTrade={onUpdatePaperTrade}
                onClosePaperTrade={onClosePaperTrade}
                onPartialClosePaperTrade={onPartialClosePaperTrade}
                onAddAlert={onAddAlert}
                onUpdateAlert={onUpdateAlert}
                onDeleteAlert={onDeleteAlert}
                onReplayStateChange={onReplayStateChange}
                onReplayBarStep={onReplayBarStep}
                onUpdateChartSettings={onUpdateChartSettings}
                openBracketPlannerSignal={bracketSignal}
                onPlannedBracketChange={setIsBracketPlannerOpen}
                compactMobile={true}
                registerSnapshotProvider={registerSnapshotProvider}
              />

              {/* Compact canvas top bar: symbol + live price + change (indicators render in ChartPane) */}
              <div className="pointer-events-none absolute top-0 left-0 right-0 z-30 px-3 pt-[calc(env(safe-area-inset-top)+8px)]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileTab('chart');
                      onOpenSymbolSearch();
                    }}
                    className="pointer-events-auto meridian-pressable h-8 pl-2 pr-1.5 rounded-full border flex items-center gap-1.5 min-w-0 shrink-0"
                    style={{
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-color)',
                      boxShadow: 'var(--shadow-bar)',
                      color: 'var(--text-primary)',
                    }}
                    aria-label={`${activePane.symbol}. Tap to search symbols.`}
                    title="Switch symbol"
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: positive ? 'var(--bullish)' : 'var(--bearish)' }}
                      aria-hidden="true"
                    />
                    <span className="font-mono-tabular text-[11.5px] font-extrabold tracking-tight leading-none truncate max-w-[110px]">
                      {activePane.symbol}
                    </span>
                    <ChevronDown className="w-3 h-3 shrink-0 opacity-60" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileTab('chart');
                      onOpenSymbolSearch();
                    }}
                    className="pointer-events-auto meridian-pressable flex items-baseline gap-1.5 min-w-0 px-1 py-0.5 rounded-full active:opacity-75"
                    aria-label={`${activePane.symbol} price ${formatPrice(quote.last, inst.precision)}, ${positive ? 'up' : 'down'} ${Math.abs(quote.changePercent).toFixed(2)} percent`}
                  >
                    <span
                      className="font-mono-tabular text-[13px] font-bold leading-none"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {formatPrice(quote.last, inst.precision)}
                    </span>
                    <span
                      className="font-mono-tabular text-[10.5px] font-semibold leading-none"
                      style={{ color: positive ? 'var(--bullish)' : 'var(--bearish)' }}
                    >
                      {positive ? '+' : ''}
                      {quote.changePercent.toFixed(2)}%
                    </span>
                  </button>
                </div>
              </div>

              {/* Floating drawing-pencil shortcut (most-used drawing tool only) */}
              {activeTool !== 'cursor' && (
                <button
                  type="button"
                  onClick={() => onSelectTool('cursor')}
                  className="meridian-pressable absolute left-3 z-25 h-8 px-3 rounded-full border text-[11px] font-semibold flex items-center gap-1"
                  style={{
                    bottom: isMobileFullscreen ? 104 : 82,
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--accent-primary)',
                    color: 'var(--accent-primary)',
                    boxShadow: 'var(--shadow-bar)',
                  }}
                  aria-label="Finish drawing"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  Done
                </button>
              )}
              {chartSettings.showDrawingShortcuts !== false && (
                <button
                  type="button"
                  onClick={() => setShowFloatingTools((v) => !v)}
                  className="meridian-pressable absolute left-3 z-25 w-11 h-11 rounded-full border flex items-center justify-center"
                  style={{
                    bottom: isMobileFullscreen ? 56 : 26,
                    backgroundColor: showFloatingTools ? 'var(--accent-soft)' : 'var(--bg-panel)',
                    borderColor: showFloatingTools || activeTool !== 'cursor' ? 'var(--accent-primary)' : 'var(--border-color)',
                    color: 'var(--accent-primary)',
                    boxShadow: 'var(--shadow-popover)',
                  }}
                  aria-label={showFloatingTools ? 'Hide drawing tools' : 'Open drawing tools'}
                  aria-expanded={showFloatingTools}
                  title="Drawing tools"
                >
                  <Pencil className="w-[19px] h-[19px]" />
                </button>
              )}

              <FloatingChartToolbar
                visible={showFloatingTools}
                onClose={() => setShowFloatingTools(false)}
                activeTool={activeTool}
                onSelectTool={onSelectTool}
                drawingColor={drawingColor}
                onChangeDrawingColor={onChangeDrawingColor || (() => {})}
                drawingLineWidth={drawingLineWidth}
                onChangeDrawingLineWidth={onChangeDrawingLineWidth || (() => {})}
                drawingLineStyle={drawingLineStyle}
                onChangeDrawingLineStyle={onChangeDrawingLineStyle || (() => {})}
                drawingsVisible={drawingsVisible}
                onToggleDrawingsVisible={onToggleDrawingsVisible || (() => {})}
                themeMode={themeMode}
                effectiveMode={effectiveMode}
                themeTokens={themeTokens}
                chartSettings={chartSettings}
                onChangeThemeMode={onChangeThemeMode}
                onUpdateChartSettings={onUpdateChartSettings}
                onResetChartColors={onResetChartColors || (() => {})}
                onToggleMagnet={onToggleMagnet}
                snapMode={snapMode}
                magnetMode={magnetMode}
                angleSnap={angleSnap}
                onSetSnapMode={onSetSnapMode}
                onToggleAngleSnap={onToggleAngleSnap}
                onApplyDrawingStyleToAll={onApplyDrawingStyleToAll}
                drawingCount={paneDrawings.length}
                indicatorCount={indicatorCount ?? activePane.indicators.length}
                onClearPaneDrawings={onClearDrawings}
                onClearPaneIndicators={onClearIndicators}
                onClearAllPaneObjects={onClearAllObjects}
                canUndo={canUndo}
                canRedo={canRedo}
                onUndo={onUndo}
                onRedo={onRedo}
              />

              {isMobileFullscreen && (
                <button
                  type="button"
                  onClick={() => setIsMobileFullscreen(false)}
                  className="absolute top-[calc(env(safe-area-inset-top)+8px)] right-3 z-30 h-8 px-3 rounded-full border flex items-center gap-1 text-[11px] font-medium"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--border-color)',
                    color: 'var(--text-primary)',
                    boxShadow: 'var(--shadow-bar)',
                  }}
                  aria-label="Exit fullscreen"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Exit</span>
                </button>
              )}
            </div>

            {/* Organized chart action bar: style + interval on the left, actions on the right */}
            {!isMobileFullscreen && (
              <div
                className="relative shrink-0 z-30 px-3 pt-1.5 pb-1"
                style={{ backgroundColor: 'var(--bg-app)' }}
              >
                <div
                  ref={chartActionBarRef}
                  onScroll={updateChartActionBarShadows}
                  className="relative flex items-center gap-1.5 px-1.5 py-1.5 rounded-[28px] border overflow-x-auto no-scrollbar snap-x"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--border-color)',
                    boxShadow: 'var(--shadow-popover)',
                    WebkitOverflowScrolling: 'touch',
                    scrollbarWidth: 'none',
                  }}
                >
                  {/* Left cluster: chart type + timeframe */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setShowTypeMenu((v) => !v);
                        setShowTimeframeMenu(false);
                        setShowMoreMenu(false);
                        setShowExportSheet(false);
                      }}
                      className="meridian-pressable relative h-10 pl-2 pr-1 rounded-full border flex items-center gap-0.5 shrink-0"
                      style={{
                        backgroundColor: showTypeMenu ? 'var(--accent-soft)' : 'var(--bg-app)',
                        borderColor: showTypeMenu ? 'var(--accent-primary)' : 'var(--border-color)',
                        color: showTypeMenu ? 'var(--accent-primary)' : 'var(--text-primary)',
                      }}
                      title={`Chart type: ${getChartTypeShortLabel(activePane.chartType)}`}
                      aria-label={`Chart type: ${getChartTypeShortLabel(activePane.chartType)}`}
                      aria-expanded={showTypeMenu}
                    >
                      <ChartTypeIcon type={activePane.chartType} className="w-[19px] h-[19px]" />
                      <ChevronDown
                        className={`w-3 h-3 shrink-0 opacity-70 transition-transform duration-200 ${
                          showTypeMenu ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onPointerDown={(e) => startPillGesture('timeframe', e)}
                      onClick={() => {
                        if (Date.now() < suppressClickUntilRef.current.timeframe) return;
                        setActiveWheel(null);
                        openTimeframeSheet();
                        setShowTypeMenu(false);
                        setShowMoreMenu(false);
                      }}
                      onWheel={(e) => {
                        if (Math.abs(e.deltaY) > 0) {
                          e.preventDefault();
                          handleWheelStep('timeframe', e.deltaY);
                        }
                      }}
                      className="meridian-pressable h-10 pl-2.5 pr-2 rounded-full border font-mono-tabular text-[12.5px] font-bold flex items-center justify-center gap-1 shrink-0 touch-none select-none"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor:
                          activeWheel === 'timeframe' || showTimeframeMenu
                            ? 'var(--accent-primary)'
                            : 'transparent',
                        color: 'var(--accent-primary)',
                      }}
                      aria-haspopup="dialog"
                      aria-expanded={showTimeframeMenu}
                      aria-label={`Timeframe ${activePane.timeframe}. Tap for intervals and stars, hold and drag to scroll the wheel.`}
                      title="Tap for intervals · Hold & drag to scroll wheel"
                    >
                      <Clock3 className="w-3.5 h-3.5 opacity-75 shrink-0" />
                      <span>{activePane.timeframe}</span>
                      <ChevronDown
                        className={`w-3 h-3 shrink-0 transition-transform duration-200 ${
                          showTimeframeMenu ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  </div>

                  <span
                    className="w-px h-6 shrink-0"
                    style={{ backgroundColor: 'var(--border-color)' }}
                    aria-hidden="true"
                  />

                  {/* Right cluster: tools, export/share, more */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setMobileTab('indicators');
                        setShowFloatingTools(false);
                        setShowTimeframeMenu(false);
                        setShowTypeMenu(false);
                        setShowMoreMenu(false);
                        setShowExportSheet(false);
                      }}
                      className="meridian-pressable relative h-10 w-10 shrink-0 rounded-full flex items-center justify-center"
                      style={{
                        backgroundColor: 'transparent',
                        color:
                          activePane.indicators.length > 0
                            ? 'var(--text-primary)'
                            : 'var(--text-secondary)',
                      }}
                      title="Indicators & Drawings"
                      aria-label="Indicators and drawings"
                    >
                      <Activity className="w-[19px] h-[19px]" strokeWidth={1.9} />
                      {activePane.indicators.length > 0 && (
                        <span
                          className="absolute top-0.5 right-0 min-w-[14px] h-[14px] px-0.5 rounded-full text-[8.5px] font-bold font-mono-tabular flex items-center justify-center text-white"
                          style={{ backgroundColor: 'var(--accent-primary)' }}
                          aria-hidden="true"
                        >
                          {activePane.indicators.length}
                        </span>
                      )}
                    </button>

                    <span
                      className="w-px h-6 shrink-0"
                      style={{ backgroundColor: 'var(--border-color)' }}
                      aria-hidden="true"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        setShowFloatingTools((v) => !v);
                        setShowTimeframeMenu(false);
                        setShowTypeMenu(false);
                        setShowMoreMenu(false);
                        setShowExportSheet(false);
                      }}
                      className="meridian-pressable h-10 w-10 shrink-0 snap-start rounded-full flex items-center justify-center"
                      style={{
                        backgroundColor: showFloatingTools ? 'var(--accent-soft)' : 'transparent',
                        color: showFloatingTools ? 'var(--accent-primary)' : 'var(--text-primary)',
                      }}
                      title="Drawing tools"
                      aria-label="Drawing tools"
                      aria-pressed={showFloatingTools}
                    >
                      <Pencil className="w-[19px] h-[19px]" strokeWidth={1.9} />
                    </button>

                    {onOpenPaper && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowTimeframeMenu(false);
                          setShowTypeMenu(false);
                          setShowMoreMenu(false);
                          setShowExportSheet(false);
                          onOpenPaper();
                        }}
                        className="meridian-pressable h-10 w-10 shrink-0 snap-start rounded-full flex items-center justify-center"
                        style={{ backgroundColor: 'transparent', color: 'var(--text-primary)' }}
                        title="Paper Trading & Journal"
                        aria-label="Paper trading"
                      >
                        <Wallet className="w-[19px] h-[19px]" strokeWidth={1.9} />
                      </button>
                    )}
                    {onOpenMt5 && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowTimeframeMenu(false);
                          setShowTypeMenu(false);
                          setShowMoreMenu(false);
                          setShowExportSheet(false);
                          onOpenMt5();
                        }}
                        className="meridian-pressable relative h-10 w-10 shrink-0 snap-start rounded-full flex items-center justify-center"
                        style={{
                          backgroundColor: mt5Connected ? 'var(--bullish-soft)' : 'transparent',
                          color: mt5Connected ? 'var(--bullish)' : 'var(--text-primary)',
                        }}
                        title={mt5Connected ? `MT5 Connected (${mt5PositionsCount} open)` : 'MetaTrader 5 Broker'}
                        aria-label="MetaTrader 5 Broker"
                      >
                        <Link2 className="w-[19px] h-[19px]" strokeWidth={1.9} />
                      </button>
                    )}

                    {onOpenBacktest && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowTimeframeMenu(false);
                          setShowTypeMenu(false);
                          setShowMoreMenu(false);
                          setShowExportSheet(false);
                          onOpenBacktest();
                        }}
                        className="meridian-pressable h-10 w-10 shrink-0 snap-start rounded-full flex items-center justify-center"
                        style={{ backgroundColor: 'transparent', color: 'var(--text-primary)' }}
                        title="Strategy Backtester"
                        aria-label="Strategy backtester"
                      >
                        <LineChart className="w-[19px] h-[19px]" strokeWidth={1.9} />
                      </button>
                    )}

                    {onOpenLayoutModal && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowTimeframeMenu(false);
                          setShowTypeMenu(false);
                          setShowMoreMenu(false);
                          setShowExportSheet(false);
                          onOpenLayoutModal();
                        }}
                        className="meridian-pressable h-10 w-10 shrink-0 snap-start rounded-full flex items-center justify-center"
                        style={{ backgroundColor: 'transparent', color: 'var(--text-primary)' }}
                        title="Layouts & Presets"
                        aria-label="Layouts and presets"
                      >
                        <LayoutGrid className="w-[19px] h-[19px]" strokeWidth={1.9} />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowTimeframeMenu(false);
                        setShowTypeMenu(false);
                        setShowMoreMenu(false);
                        setShowExportSheet(false);
                        setReplayToggleNonce((n) => n + 1);
                      }}
                      className="meridian-pressable h-10 w-10 shrink-0 snap-start rounded-full flex items-center justify-center"
                      style={{ backgroundColor: 'transparent', color: 'var(--text-primary)' }}
                      title="Bar Replay"
                      aria-label="Bar replay"
                    >
                      <SkipForward className="w-[19px] h-[19px]" strokeWidth={1.9} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowTimeframeMenu(false);
                        setShowTypeMenu(false);
                        setShowMoreMenu(false);
                        setShowExportSheet(false);
                        setIsMobileFullscreen(true);
                      }}
                      className="meridian-pressable h-10 w-10 shrink-0 snap-start rounded-full flex items-center justify-center"
                      style={{ backgroundColor: 'transparent', color: 'var(--text-primary)' }}
                      title="Fullscreen Chart"
                      aria-label="Fullscreen chart"
                    >
                      <Maximize2 className="w-[19px] h-[19px]" strokeWidth={1.9} />
                    </button>

                    <span
                      className="w-px h-6 shrink-0"
                      style={{ backgroundColor: 'var(--border-color)' }}
                      aria-hidden="true"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        sheetOpenedAtRef.current = Date.now();
                        setShowTypeMenu(false);
                        setShowTimeframeMenu(false);
                        setShowMoreMenu(false);
                        setShowExportSheet(true);
                      }}
                      className="meridian-pressable h-10 w-10 shrink-0 rounded-full flex items-center justify-center"
                      style={{
                        backgroundColor: showExportSheet ? 'var(--accent-soft)' : 'transparent',
                        color: showExportSheet ? 'var(--accent-primary)' : 'var(--text-primary)',
                      }}
                      title="Save image, share image or share link"
                      aria-label="Save or share chart"
                      aria-expanded={showExportSheet}
                    >
                      <Share2 className="w-[19px] h-[19px]" strokeWidth={1.9} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        sheetOpenedAtRef.current = Date.now();
                        setShowTimeframeMenu(false);
                        setShowTypeMenu(false);
                        setShowExportSheet(false);
                        setShowMoreMenu(true);
                      }}
                      className="meridian-pressable h-10 w-10 shrink-0 rounded-full flex items-center justify-center"
                      style={{
                        backgroundColor: showMoreMenu ? 'var(--accent-soft)' : 'transparent',
                        color: showMoreMenu ? 'var(--accent-primary)' : 'var(--text-primary)',
                      }}
                      title="More chart tools"
                      aria-label="More chart tools"
                      aria-expanded={showMoreMenu}
                    >
                      <Ellipsis className="w-[21px] h-[21px]" strokeWidth={1.9} />
                    </button>
                  </div>
                </div>

                {chartActionBarShadows.left && (
                  <div
                    className="pointer-events-none absolute left-3 top-1.5 bottom-1 w-8 rounded-l-[28px] z-10"
                    style={{ background: 'linear-gradient(to right, var(--bg-panel), transparent)' }}
                    aria-hidden="true"
                  />
                )}
                {chartActionBarShadows.right && (
                  <>
                    <div
                      className="pointer-events-none absolute right-3 top-1.5 bottom-1 w-10 rounded-r-[28px] z-10"
                      style={{ background: 'linear-gradient(to left, var(--bg-panel), transparent)' }}
                      aria-hidden="true"
                    />
                    <span
                      className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 z-20 w-5 h-5 rounded-full flex items-center justify-center text-[12px] font-bold"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-primary)',
                        boxShadow: '0 1px 4px rgba(0,0,0,0.18)',
                      }}
                      aria-hidden="true"
                    >
                      ›
                    </span>
                  </>
                )}

                {/* TradingView-Style Interval Bottom Sheet with Starred Favorites */}
                {showTimeframeMenu &&
                  createPortal(
                    <div
                      className="fixed inset-0 z-[95] flex items-end justify-center"
                      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
                      onClick={() => {
                        if (Date.now() - sheetOpenedAtRef.current < 320) return;
                        setShowTimeframeMenu(false);
                      }}
                    >
                      <div
                        ref={timeframeSheetSwipe.panelRef}
                        className="meridian-sheet-enter w-full max-w-lg rounded-t-xl border-t px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+18px)] max-h-[75vh] overflow-y-auto"
                        style={{
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-color)',
                          boxShadow: 'var(--shadow-modal)',
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div
                          {...timeframeSheetSwipe.swipeHandlers}
                          className="-mx-4 -mt-3 px-4 pt-3 pb-2 touch-none cursor-grab active:cursor-grabbing select-none"
                        >
                          <div className="w-10 h-1 rounded-full mx-auto opacity-35" style={{ backgroundColor: 'var(--text-muted)' }} />
                        </div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-sm font-semibold">Interval</span>
                          <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                            Hold &amp; drag wheel · star to prioritize
                          </span>
                        </div>

                        {/* Hold-and-drag drum wheel */}
                        <div className="mb-4">
                          <InlineDrumWheel
                            items={timeframeWheelItems}
                            valueId={activePane.timeframe}
                            onChange={(id) => {
                              if (id !== activePane.timeframe) {
                                onSelectTimeframe(id as Timeframe);
                              }
                            }}
                            effectiveMode={effectiveMode}
                            ariaLabel="Hold and drag to scroll timeframes, release to select"
                          />
                          <div
                            className="mt-1.5 text-center text-[10px] font-medium"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            Hold &amp; drag up or down · release to select
                          </div>
                        </div>

                        {/* Favorites (Starred) */}
                        <div className="mb-4">
                          <div className="text-[11px] font-medium mb-2" style={{ color: 'var(--text-muted)' }}>
                            Favorites
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {favoriteTimeframes.map((tfVal) => {
                              const active = activePane.timeframe === tfVal;
                              return (
                                <div
                                  key={`fav-${tfVal}`}
                                  className="flex items-stretch h-10 rounded-xl border overflow-hidden"
                                  style={{
                                    backgroundColor: active ? 'var(--text-primary)' : 'var(--bg-app)',
                                    borderColor: active ? 'var(--text-primary)' : 'rgba(245, 158, 11, 0.55)',
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectTimeframe(tfVal);
                                      setShowTimeframeMenu(false);
                                    }}
                                    className="flex-1 px-2 font-mono-tabular text-xs font-bold flex items-center justify-center active:opacity-75"
                                    style={{
                                      color: active ? 'var(--bg-panel)' : 'var(--text-primary)',
                                    }}
                                  >
                                    {tfVal}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      toggleFavoriteTimeframe(tfVal);
                                    }}
                                    className="w-8 flex items-center justify-center border-l active:scale-90 transition-transform shrink-0"
                                    style={{
                                      borderColor: active ? 'rgba(128,128,128,0.28)' : 'var(--border-color)',
                                      color: '#f59e0b',
                                    }}
                                    aria-label={`Remove ${tfVal} from favorites`}
                                    title="Remove from favorites"
                                  >
                                    <Star className="w-3.5 h-3.5 fill-[#f59e0b]" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Grouped Intervals with Easy Dedicated Star Toggle */}
                        {TIMEFRAME_GROUPS.map((group) => (
                          <div key={group.title} className="mb-3.5 last:mb-1">
                            <div className="text-[11px] font-medium mb-2" style={{ color: 'var(--text-muted)' }}>
                              {group.title}
                            </div>
                            <div className="grid grid-cols-3 gap-2">
                              {group.items.map((tfVal) => {
                                const active = activePane.timeframe === tfVal;
                                const isFav = favoriteTfSet.has(tfVal);
                                return (
                                  <div
                                    key={tfVal}
                                    className="flex items-stretch h-10 rounded-xl border overflow-hidden"
                                    style={{
                                      backgroundColor: active ? 'var(--text-primary)' : 'var(--bg-app)',
                                      borderColor: active ? 'var(--text-primary)' : isFav ? 'rgba(245, 158, 11, 0.55)' : 'var(--border-color)',
                                    }}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onSelectTimeframe(tfVal);
                                        setShowTimeframeMenu(false);
                                      }}
                                      className="flex-1 px-2 font-mono-tabular text-xs font-bold flex items-center justify-center active:opacity-75"
                                      style={{
                                        color: active ? 'var(--bg-panel)' : 'var(--text-primary)',
                                      }}
                                    >
                                      {tfVal}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        toggleFavoriteTimeframe(tfVal);
                                      }}
                                      className="w-8 flex items-center justify-center border-l active:scale-90 transition-transform shrink-0"
                                      style={{
                                        borderColor: active ? 'rgba(128,128,128,0.28)' : 'var(--border-color)',
                                        color: isFav ? '#f59e0b' : active ? 'var(--bg-panel)' : 'var(--text-muted)',
                                        opacity: isFav ? 1 : 0.65,
                                      }}
                                      aria-label={isFav ? `Remove ${tfVal} from favorites` : `Star ${tfVal} as favorite`}
                                      title={isFav ? 'Remove from favorites' : 'Add to favorites'}
                                    >
                                      <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-[#f59e0b]' : ''}`} />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>,
                    document.body
                  )}

                {/* Image & Share bottom sheet */}
                {showExportSheet &&
                  createPortal(
                    <div
                      className="fixed inset-0 z-[95] flex items-end justify-center"
                      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
                      onClick={() => {
                        if (Date.now() - sheetOpenedAtRef.current < 280) return;
                        setShowExportSheet(false);
                      }}
                    >
                      <div
                        ref={exportSheetSwipe.panelRef}
                        role="dialog"
                        aria-modal="true"
                        aria-label="Save and share chart"
                        className="meridian-sheet-enter w-full max-w-lg rounded-t-[28px] border-t px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+18px)] max-h-[80vh] overflow-y-auto"
                        style={{
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-color)',
                          boxShadow: 'var(--shadow-modal)',
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div
                          {...exportSheetSwipe.swipeHandlers}
                          className="-mx-4 -mt-3 px-4 pt-3 pb-2 touch-none cursor-grab active:cursor-grabbing select-none"
                        >
                          <div
                            className="w-10 h-1 rounded-full mx-auto opacity-35"
                            style={{ backgroundColor: 'var(--text-muted)' }}
                          />
                        </div>
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="min-w-0">
                            <div className="text-[15px] font-bold tracking-tight">Image &amp; Share</div>
                            <div
                              className="text-[11px] mt-0.5 truncate"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {activePane.symbol} · {activePane.timeframe} ·{' '}
                              {formatPrice(quote.last, inst.precision)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowExportSheet(false)}
                            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 hover:bg-[var(--bg-surface-hover)]"
                            style={{ color: 'var(--text-secondary)' }}
                            aria-label="Close"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2 mb-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowExportSheet(false);
                              void handleSaveChartImage();
                            }}
                            className="meridian-pressable min-h-[52px] rounded-2xl border flex items-center justify-center gap-2 text-xs font-semibold"
                            style={{
                              backgroundColor: 'var(--accent-primary)',
                              borderColor: 'var(--accent-primary)',
                              color: '#fff',
                            }}
                          >
                            <Download className="w-4 h-4" />
                            <span>Save image</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowExportSheet(false);
                              void handleShareChartImage();
                            }}
                            className="meridian-pressable min-h-[52px] rounded-2xl border flex items-center justify-center gap-2 text-xs font-semibold"
                            style={{
                              backgroundColor: 'var(--bg-app)',
                              borderColor: 'var(--border-color)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <ImageIcon className="w-4 h-4" />
                            <span>Share image</span>
                          </button>
                        </div>

                        <div
                          className="rounded-2xl border overflow-hidden divide-y"
                          style={{
                            backgroundColor: 'var(--bg-app)',
                            borderColor: 'var(--border-color)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setShowExportSheet(false);
                              void handleShareChart();
                            }}
                            className="w-full min-h-[50px] px-3.5 flex items-center gap-3 text-left"
                            style={{ borderColor: 'var(--border-color)' }}
                          >
                            <span
                              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent-primary)',
                              }}
                            >
                              <Share2 className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold">Share chart link</span>
                              <span
                                className="block text-[10.5px] mt-0.5 truncate"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                Includes symbol, timeframe, chart type &amp; indicators
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowExportSheet(false);
                              void handleCopyChartLink();
                            }}
                            className="w-full min-h-[50px] px-3.5 flex items-center gap-3 text-left"
                            style={{ borderColor: 'var(--border-color)' }}
                          >
                            <span
                              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              <Link2 className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold">Copy chart link</span>
                              <span
                                className="block text-[10.5px] mt-0.5"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                Copy the setup link to clipboard
                              </span>
                            </span>
                          </button>
                        </div>
                        <p
                          className="text-[10px] leading-relaxed mt-3 px-1"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Images are exported as PNG at chart resolution. Shared links reopen the
                          exact chart setup on any device.
                        </p>
                      </div>
                    </div>,
                    document.body
                  )}

                {/* Chart Tools (3-dot) modal bottom sheet */}
                {showMoreMenu &&
                  createPortal(
                    <div
                      className="fixed inset-0 z-[95] flex items-end justify-center"
                      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
                      onClick={() => {
                        if (Date.now() - sheetOpenedAtRef.current < 280) return;
                        setShowMoreMenu(false);
                      }}
                    >
                      <div
                        ref={moreSheetSwipe.panelRef}
                        role="dialog"
                        aria-modal="true"
                        aria-label="Chart tools"
                        className="meridian-sheet-enter w-full max-w-lg rounded-t-[28px] border-t px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+18px)] max-h-[85vh] overflow-y-auto"
                        style={{
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-color)',
                          boxShadow: 'var(--shadow-modal)',
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div
                          {...moreSheetSwipe.swipeHandlers}
                          className="-mx-4 -mt-3 px-4 pt-3 pb-2 touch-none cursor-grab active:cursor-grabbing select-none"
                        >
                          <div
                            className="w-10 h-1 rounded-full mx-auto opacity-35"
                            style={{ backgroundColor: 'var(--text-muted)' }}
                          />
                        </div>
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="min-w-0">
                            <div className="text-[15px] font-bold tracking-tight">Chart tools</div>
                            <div
                              className="text-[11px] mt-0.5 truncate"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {activePane.symbol} · {activePane.timeframe} ·{' '}
                              {formatPrice(quote.last, inst.precision)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowMoreMenu(false)}
                            className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 hover:bg-[var(--bg-surface-hover)]"
                            style={{ color: 'var(--text-secondary)' }}
                            aria-label="Close chart tools"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {onPlacePaperTrade && (
                          <div className="grid grid-cols-2 gap-2 mb-3">
                            <button
                              type="button"
                              onClick={() => {
                                setShowMoreMenu(false);
                                setBracketSignal({ side: 'short', nonce: Date.now() });
                              }}
                              className="meridian-pressable h-[54px] rounded-2xl font-semibold text-xs text-white flex items-center justify-between px-4"
                              style={{ backgroundColor: 'var(--bearish)' }}
                            >
                              <span className="flex flex-col items-start leading-tight">
                                <span className="text-[13px] font-bold">Sell</span>
                                <span className="text-[10px] font-mono-tabular font-normal opacity-85">
                                  {formatPrice(quote.last, inst.precision)}
                                </span>
                              </span>
                              <TrendingDown className="w-4 h-4 opacity-85" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowMoreMenu(false);
                                setBracketSignal({ side: 'long', nonce: Date.now() });
                              }}
                              className="meridian-pressable h-[54px] rounded-2xl font-semibold text-xs text-white flex items-center justify-between px-4"
                              style={{ backgroundColor: 'var(--bullish)' }}
                            >
                              <span className="flex flex-col items-start leading-tight">
                                <span className="text-[13px] font-bold">Buy</span>
                                <span className="text-[10px] font-mono-tabular font-normal opacity-85">
                                  {formatPrice(quote.last, inst.precision)}
                                </span>
                              </span>
                              <TrendingUp className="w-4 h-4 opacity-85" />
                            </button>
                          </div>
                        )}

                        <div
                          className="text-[10px] font-semibold uppercase tracking-wider mb-2 px-1"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Tools
                        </div>
                        <div className="grid grid-cols-2 gap-2 mb-3">
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreMenu(false);
                              setMobileTab('indicators');
                            }}
                            className="meridian-pressable min-h-[58px] rounded-2xl border px-3 py-2.5 flex items-center gap-2.5 text-left"
                            style={{
                              backgroundColor: 'var(--bg-app)',
                              borderColor: 'var(--border-color)',
                            }}
                          >
                            <span
                              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent-primary)',
                              }}
                            >
                              <SlidersHorizontal className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold truncate">
                                Indicators &amp; Drawings
                              </span>
                              <span
                                className="block text-[10px] mt-0.5"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {activePane.indicators.length} active · {paneDrawings.length} drawings
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreMenu(false);
                              setMobileTab('chat');
                            }}
                            className="meridian-pressable min-h-[58px] rounded-2xl border px-3 py-2.5 flex items-center gap-2.5 text-left"
                            style={{
                              backgroundColor: 'var(--bg-app)',
                              borderColor: 'var(--border-color)',
                            }}
                          >
                            <span
                              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              <MessageCircle className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold truncate">Trader Chat</span>
                              <span
                                className="block text-[10px] mt-0.5"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                Discuss this market live
                              </span>
                            </span>
                          </button>
                          {onOpenLayoutModal && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowMoreMenu(false);
                                onOpenLayoutModal();
                              }}
                              className="meridian-pressable min-h-[58px] rounded-2xl border px-3 py-2.5 flex items-center gap-2.5 text-left"
                              style={{
                                backgroundColor: 'var(--bg-app)',
                                borderColor: 'var(--border-color)',
                              }}
                            >
                              <span
                                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-primary)',
                                }}
                              >
                                <LayoutGrid className="w-4 h-4" />
                              </span>
                              <span className="min-w-0">
                                <span className="block text-xs font-semibold truncate">
                                  Layouts &amp; Presets
                                </span>
                                <span
                                  className="block text-[10px] mt-0.5"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  Save or switch workspaces
                                </span>
                              </span>
                            </button>
                          )}
                          {onOpenPaper && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowMoreMenu(false);
                                onOpenPaper();
                              }}
                              className="meridian-pressable min-h-[58px] rounded-2xl border px-3 py-2.5 flex items-center gap-2.5 text-left"
                              style={{
                                backgroundColor: 'var(--bg-app)',
                                borderColor: 'var(--border-color)',
                              }}
                            >
                              <span
                                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                <Wallet className="w-4 h-4" />
                              </span>
                              <span className="min-w-0">
                                <span className="block text-xs font-semibold truncate">
                                  Paper Trading
                                </span>
                                <span
                                  className="block text-[10px] mt-0.5"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  Positions &amp; journal
                                </span>
                              </span>
                            </button>
                          )}
                          {onOpenMt5 && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowMoreMenu(false);
                                onOpenMt5();
                              }}
                              className="meridian-pressable min-h-[58px] rounded-2xl border px-3 py-2.5 flex items-center gap-2.5 text-left"
                              style={{
                                backgroundColor: 'var(--bg-app)',
                                borderColor: mt5Connected ? 'var(--bullish)' : 'var(--border-color)',
                              }}
                            >
                              <span
                                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: mt5Connected ? 'var(--bullish-soft)' : 'var(--bg-surface)',
                                  color: mt5Connected ? 'var(--bullish)' : 'var(--text-secondary)',
                                }}
                              >
                                <Link2 className="w-4 h-4" />
                              </span>
                              <span className="min-w-0">
                                <span className="block text-xs font-semibold truncate">
                                  MetaTrader 5
                                </span>
                                <span
                                  className="block text-[10px] mt-0.5"
                                  style={{ color: mt5Connected ? 'var(--bullish)' : 'var(--text-muted)' }}
                                >
                                  {mt5Connected ? `Live · ${mt5PositionsCount} pos` : 'Connect MT5'}
                                </span>
                              </span>
                            </button>
                          )}
                          {onOpenBacktest && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowMoreMenu(false);
                                onOpenBacktest();
                              }}
                              className="meridian-pressable min-h-[58px] rounded-2xl border px-3 py-2.5 flex items-center gap-2.5 text-left"
                              style={{
                                backgroundColor: 'var(--bg-app)',
                                borderColor: 'var(--border-color)',
                              }}
                            >
                              <span
                                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent-primary)',
                                }}
                              >
                                <LineChart className="w-4 h-4" />
                              </span>
                              <span className="min-w-0">
                                <span className="block text-xs font-semibold truncate">
                                  Strategy Backtester
                                </span>
                                <span
                                  className="block text-[10px] mt-0.5"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  Test ideas on history
                                </span>
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreMenu(false);
                              setReplayToggleNonce((n) => n + 1);
                            }}
                            className="meridian-pressable min-h-[58px] rounded-2xl border px-3 py-2.5 flex items-center gap-2.5 text-left"
                            style={{
                              backgroundColor: 'var(--bg-app)',
                              borderColor: 'var(--border-color)',
                            }}
                          >
                            <span
                              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: 'var(--bg-surface)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              <SkipForward className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold truncate">Bar Replay</span>
                              <span
                                className="block text-[10px] mt-0.5"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                Replay historical bars
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreMenu(false);
                              setIsMobileFullscreen(true);
                            }}
                            className="meridian-pressable min-h-[58px] rounded-2xl border px-3 py-2.5 flex items-center gap-2.5 text-left"
                            style={{
                              backgroundColor: 'var(--bg-app)',
                              borderColor: 'var(--border-color)',
                            }}
                          >
                            <span
                              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent-primary)',
                              }}
                            >
                              <Maximize2 className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-xs font-semibold truncate">
                                Fullscreen Chart
                              </span>
                              <span
                                className="block text-[10px] mt-0.5"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                Distraction-free chart view
                              </span>
                            </span>
                          </button>
                        </div>

                        {(onSaveCanvasTemplate || onOpenTemplates || onOpenLayoutModal) && (
                          <>
                            <div
                              className="text-[10px] font-semibold uppercase tracking-wider mb-2 px-1"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              Canvas templates
                            </div>
                            <div
                              className="rounded-2xl border overflow-hidden divide-y mb-3"
                              style={{
                                backgroundColor: 'var(--bg-app)',
                                borderColor: 'var(--border-color)',
                              }}
                            >
                              {onSaveCanvasTemplate && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowMoreMenu(false);
                                    onSaveCanvasTemplate(
                                      `${activePane.symbol} ${activePane.timeframe} canvas`
                                    );
                                    showMobileToast('Canvas saved as template');
                                  }}
                                  className="w-full min-h-[50px] px-3.5 flex items-center gap-3 text-left"
                                  style={{ borderColor: 'var(--border-color)' }}
                                >
                                  <span
                                    className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                                    style={{
                                      backgroundColor: 'var(--accent-soft)',
                                      color: 'var(--accent-primary)',
                                    }}
                                  >
                                    <Bookmark className="w-4 h-4" />
                                  </span>
                                  <span className="min-w-0">
                                    <span className="block text-xs font-semibold">
                                      Save canvas as template
                                    </span>
                                    <span
                                      className="block text-[10.5px] mt-0.5 truncate"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      Saves symbol, timeframe, indicators, drawings &amp;
                                      settings
                                    </span>
                                  </span>
                                </button>
                              )}
                              {(onOpenTemplates || onOpenLayoutModal) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowMoreMenu(false);
                                    if (onOpenTemplates) onOpenTemplates();
                                    else onOpenLayoutModal?.();
                                  }}
                                  className="w-full min-h-[50px] px-3.5 flex items-center gap-3 text-left"
                                  style={{ borderColor: 'var(--border-color)' }}
                                >
                                  <span
                                    className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                                    style={{
                                      backgroundColor: 'var(--bg-surface)',
                                      color: 'var(--text-secondary)',
                                    }}
                                  >
                                    <LayoutGrid className="w-4 h-4" />
                                  </span>
                                  <span className="min-w-0">
                                    <span className="block text-xs font-semibold">
                                      Apply saved template
                                    </span>
                                    <span
                                      className="block text-[10.5px] mt-0.5 truncate"
                                      style={{ color: 'var(--text-muted)' }}
                                    >
                                      Restore a saved canvas setup
                                    </span>
                                  </span>
                                </button>
                              )}
                            </div>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setShowMoreMenu(false);
                            onClearDrawings();
                          }}
                          disabled={paneDrawings.length === 0}
                          className="w-full min-h-[46px] rounded-2xl border flex items-center justify-center gap-2 text-xs font-semibold disabled:opacity-40"
                          style={{
                            backgroundColor: 'var(--bg-app)',
                            borderColor: 'var(--border-color)',
                            color: 'var(--bearish)',
                          }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Clear chart drawings ({paneDrawings.length})</span>
                        </button>
                      </div>
                    </div>,
                    document.body
                  )}

                {/* Chart Type dropdown (anchored, animated open/close) */}
                {typeMenuPresence.mounted && (
                  <div
                    className={`meridian-dropdown-up-enter absolute left-0 bottom-[calc(100%+10px)] w-[min(310px,calc(100vw-48px))] p-2 rounded-2xl border z-40 ${
                      typeMenuPresence.closing ? 'meridian-dropdown-up-exit' : ''
                    }`}
                    style={{
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-color)',
                      boxShadow: 'var(--shadow-modal)',
                    }}
                    role="menu"
                    aria-label="Chart type"
                  >
                    <div
                      className="flex items-center justify-between px-1.5 pb-1.5 mb-1 border-b"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <span
                        className="text-[10px] font-semibold uppercase tracking-wider"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Chart style
                      </span>
                      <span
                        className="text-[10.5px] font-semibold"
                        style={{ color: 'var(--accent-primary)' }}
                      >
                        {getChartTypeShortLabel(activePane.chartType)}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {CHART_TYPE_OPTIONS.map((ct) => {
                        const active = activePane.chartType === ct.value;
                        return (
                          <button
                            key={ct.value}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            onClick={() => {
                              onSelectChartType(ct.value);
                              setShowTypeMenu(false);
                            }}
                            className="meridian-pressable flex items-center gap-2 min-h-[44px] px-2 rounded-xl border text-left"
                            style={{
                              backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                              borderColor: active ? 'var(--accent-primary)' : 'transparent',
                              color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                            }}
                          >
                            <ChartTypeIcon
                              type={ct.value}
                              className="w-[18px] h-[18px] shrink-0"
                            />
                            <span className="min-w-0 flex-1 truncate text-[11px] font-semibold">
                              {ct.shortLabel}
                            </span>
                            {active && (
                              <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.4} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

              </div>
            )}
          </>
        )}

        {mobileTab === 'watchlist' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-3 gap-3">
            <div className="flex items-center justify-between gap-2">
              <select
                value={activeWatchlist.id}
                onChange={(e) => onSelectWatchlist(e.target.value)}
                className="h-10 px-3 rounded border text-xs font-semibold flex-1"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                {watchlists.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.symbols.length})
                  </option>
                ))}
              </select>
            </div>

            <div
              className="flex items-center gap-2 h-10 px-3 rounded border"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            >
              <Search className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={wlQuery}
                onChange={(e) => setWlQuery(e.target.value)}
                placeholder="Add symbol to watchlist..."
                className="w-full bg-transparent text-xs focus:outline-none"
              />
            </div>

            {wlSearchResults.length > 0 && (
              <div
                className="border rounded divide-y shrink-0"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                {wlSearchResults.map((item) => (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => {
                      onAddSymbolToWatchlist(item.symbol);
                      setWlQuery('');
                    }}
                    className="w-full flex items-center justify-between px-3 py-2.5 text-xs"
                  >
                    <span>
                      <strong>{item.symbol}</strong> · {item.name}
                    </span>
                    <Plus className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-4 gap-1 shrink-0">
              {([
                { id: 'custom', label: 'All' },
                { id: 'gainers', label: 'Gainers' },
                { id: 'losers', label: 'Losers' },
                { id: 'volatility', label: 'Volatile' },
              ] as const).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setWlSortMode(m.id)}
                  className="h-8 rounded border text-[11px] font-medium whitespace-nowrap transition-colors"
                  style={{
                    backgroundColor: wlSortMode === m.id ? 'var(--accent-soft)' : 'var(--bg-panel)',
                    borderColor: wlSortMode === m.id ? 'var(--accent-primary)' : 'var(--border-color)',
                    color: wlSortMode === m.id ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div
              className="flex-1 overflow-y-auto border rounded divide-y"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            >
              {[...activeWatchlist.symbols]
                .sort((a, b) => {
                  if (wlSortMode === 'custom') return 0;
                  const qa = marketAdapter.getDailyQuote(a);
                  const qb = marketAdapter.getDailyQuote(b);
                  if (wlSortMode === 'gainers') return qb.changePercent - qa.changePercent;
                  if (wlSortMode === 'losers') return qa.changePercent - qb.changePercent;
                  const va = qa.last > 0 ? ((qa.high - qa.low) / qa.last) * 100 : 0;
                  const vb = qb.last > 0 ? ((qb.high - qb.low) / qb.last) * 100 : 0;
                  return vb - va;
                })
                .map((sym) => {
                const symInst = getInstrumentBySymbol(sym);
                const q = marketAdapter.getDailyQuote(sym);
                const hasPrice = q.last > 0;
                const isClosed = q.marketStatus === 'closed';
                const cryptoTag =
                  symInst.assetClass === 'crypto'
                    ? symInst.providerId === 'coinbase-spot' || symInst.exchange === 'COINBASE'
                      ? 'SPOT'
                      : 'PERP'
                    : null;
                const pos = q.change >= 0;
                return (
                  <div
                    key={sym}
                    onClick={() => {
                      onSelectSymbol(sym);
                      setMobileTab('chart');
                    }}
                    className="flex items-center justify-between px-3 min-h-[54px] cursor-pointer"
                    style={{
                      backgroundColor:
                        sym === activePane.symbol ? 'var(--accent-soft)' : 'transparent',
                      borderColor: 'var(--border-color)',
                    }}
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold">{sym}</span>
                        {cryptoTag && (
                          <span
                            className="text-[9px] font-medium px-1 rounded"
                            style={{ backgroundColor: 'var(--bg-surface-active)', color: 'var(--text-muted)' }}
                          >
                            {cryptoTag}
                          </span>
                        )}
                        {isClosed && (
                          <span
                            className="text-[9px] font-medium px-1 rounded"
                            style={{ backgroundColor: 'var(--bg-surface-active)', color: 'var(--text-secondary)' }}
                          >
                            CLOSED
                          </span>
                        )}
                      </div>
                      <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {wlSortMode === 'volatility' && hasPrice
                          ? `Range ${(((q.high - q.low) / q.last) * 100).toFixed(2)}% · ${symInst.exchange}`
                          : `${symInst.name} · ${ASSET_CLASS_LABELS[symInst.assetClass]}`}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right font-mono-tabular">
                        <div className="text-xs font-semibold">
                          {hasPrice ? formatPrice(q.last, symInst.precision) : '—'}
                        </div>
                        <div
                          className="text-[11px]"
                          style={{
                            color: !hasPrice
                              ? 'var(--text-muted)'
                              : pos
                                ? 'var(--bullish)'
                                : 'var(--bearish)',
                          }}
                        >
                          {hasPrice ? `${pos ? '+' : ''}${q.changePercent.toFixed(2)}%` : '—'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveSymbolFromWatchlist(sym);
                        }}
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center"
                        style={{ color: 'var(--text-muted)' }}
                        aria-label={`Remove ${sym}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {mobileTab === 'markets' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-3 gap-2.5">
            <div
              className="flex items-center gap-2 h-10 px-3 rounded-full border shrink-0"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            >
              <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={marketQuery}
                onChange={(e) => setMarketQuery(e.target.value)}
                placeholder="Search markets, symbols, exchanges..."
                className="w-full bg-transparent text-xs focus:outline-none"
                aria-label="Search markets"
              />
              {marketQuery && (
                <button
                  type="button"
                  onClick={() => setMarketQuery('')}
                  className="w-6 h-6 rounded-full flex items-center justify-center shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                  aria-label="Clear market search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0 pb-0.5">
              {(
                [
                  { id: 'all', label: 'All Markets' },
                  { id: 'stocks', label: ASSET_CLASS_LABELS.stocks },
                  { id: 'crypto', label: ASSET_CLASS_LABELS.crypto },
                  { id: 'forex', label: ASSET_CLASS_LABELS.forex },
                  { id: 'indices', label: ASSET_CLASS_LABELS.indices },
                  { id: 'commodities', label: ASSET_CLASS_LABELS.commodities },
                ] as const
              ).map((cat) => {
                const active = marketCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setMarketCategory(cat.id)}
                    className="h-8 px-3 rounded-full border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-panel)',
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                      color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div
              className="text-[10.5px] font-medium shrink-0 flex items-center justify-between"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>{marketResults.length} instruments</span>
              <span>Tap to open chart</span>
            </div>

            <div
              className="flex-1 overflow-y-auto border rounded-2xl divide-y"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            >
              {marketResults.map((item) => {
                const q = marketAdapter.getDailyQuote(item.symbol);
                const hasPrice = q.last > 0;
                const pos = q.change >= 0;
                const inWatchlist = activeWatchlist.symbols.includes(item.symbol);
                return (
                  <div
                    key={item.symbol}
                    onClick={() => {
                      onSelectSymbol(item.symbol);
                      setMobileTab('chart');
                    }}
                    className="flex items-center gap-2.5 px-3 min-h-[56px] cursor-pointer active:bg-[var(--bg-surface-hover)]"
                    style={{
                      backgroundColor:
                        item.symbol === activePane.symbol ? 'var(--accent-soft)' : 'transparent',
                    }}
                  >
                    <SymbolWheelBadge symbol={item.symbol} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold truncate">{item.symbol}</span>
                        <span
                          className="text-[9px] font-medium px-1.5 py-0.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: 'var(--bg-surface-active)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {ASSET_CLASS_LABELS[item.assetClass]}
                        </span>
                      </div>
                      <div
                        className="text-[11px] truncate mt-0.5"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {item.name} · {item.exchange}
                      </div>
                    </div>
                    <div className="text-right font-mono-tabular shrink-0">
                      <div className="text-xs font-semibold">
                        {hasPrice ? formatPrice(q.last, item.precision) : '—'}
                      </div>
                      <div
                        className="text-[11px]"
                        style={{
                          color: !hasPrice
                            ? 'var(--text-muted)'
                            : pos
                              ? 'var(--bullish)'
                              : 'var(--bearish)',
                        }}
                      >
                        {hasPrice ? `${pos ? '+' : ''}${q.changePercent.toFixed(2)}%` : '—'}
                      </div>
                    </div>
                    <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (inWatchlist) onRemoveSymbolFromWatchlist(item.symbol);
                          else onAddSymbolToWatchlist(item.symbol);
                        }}
                        className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                        style={{
                          color: inWatchlist ? 'var(--accent-primary)' : 'var(--text-muted)',
                        }}
                        aria-label={
                          inWatchlist
                            ? `Remove ${item.symbol} from watchlist`
                            : `Add ${item.symbol} to watchlist`
                        }
                        title={inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'}
                      >
                        <Star
                          className="w-4 h-4"
                          fill={inWatchlist ? 'currentColor' : 'none'}
                        />
                      </button>
                  </div>
                );
              })}
              {marketResults.length === 0 && (
                <div
                  className="px-3 py-10 text-center text-xs"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  No instruments match your search.
                </div>
              )}
            </div>
          </div>
        )}

        {mobileTab === 'indicators' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-y-auto p-3 gap-3">
            <div className="flex items-center justify-between gap-2 pb-1 border-b" style={{ borderColor: 'var(--border-color)' }}>
              <button
                type="button"
                onClick={() => setMobileTab('chart')}
                className="meridian-pressable h-9 pl-2 pr-3 rounded-full border flex items-center gap-1.5 shrink-0"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)',
                  boxShadow: 'var(--shadow-bar)',
                }}
                aria-label="Back to chart"
                title="Back to chart"
              >
                <ArrowLeft className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                <span className="text-[12px] font-semibold leading-none">Chart</span>
              </button>
              <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Indicators &amp; Drawings
              </span>
            </div>
            {/* Summary strip */}
            <div className="grid grid-cols-2 gap-2">
              <div
                className="rounded-xl border px-3 py-2 flex items-center justify-between gap-2"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                <div>
                  <div className="text-[10px] uppercase tracking-wide font-semibold" style={{ color: 'var(--text-muted)' }}>
                    Active Studies
                  </div>
                  <div className="text-sm font-bold font-mono-tabular mt-0.5">
                    {activePane.indicators.length}
                  </div>
                </div>
                <Activity className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              </div>
              <div
                className="rounded-xl border px-3 py-2 flex items-center justify-between gap-2"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                <div>
                  <div className="text-[10px] uppercase tracking-wide font-semibold" style={{ color: 'var(--text-muted)' }}>
                    Drawings
                  </div>
                  <div className="text-sm font-bold font-mono-tabular mt-0.5">
                    {paneDrawings.length}
                  </div>
                </div>
                <PenTool className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <span
                  className="w-1.5 h-3.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                />
                Active on {activePane.symbol}
                <span
                  className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                >
                  {activePane.indicators.length}
                </span>
              </span>
            </div>

            {activePane.indicators.length === 0 ? (
              <div
                className="rounded-xl border border-dashed px-3 py-5 text-center text-[11px] leading-relaxed"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
              >
                No indicators on this chart yet. Add one from the library below.
              </div>
            ) : (
              <div
                className="border rounded-xl divide-y overflow-hidden"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                {activePane.indicators.map((ind) => {
                  const hidden = ind.visible === false;
                  const paramSummary = Object.values(ind.params).join(', ');
                  return (
                    <div
                      key={ind.uid}
                      className="flex items-center justify-between gap-2 px-3 py-2 min-h-[52px]"
                      style={{
                        borderColor: 'var(--border-color)',
                        backgroundColor: hidden ? 'var(--bg-surface)' : undefined,
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <input
                          type="color"
                          value={ind.color}
                          onChange={(e) => onUpdateIndicator(ind.uid, { color: e.target.value })}
                          className="w-6 h-6 rounded-lg border-0 bg-transparent p-0 shrink-0 cursor-pointer"
                          title="Indicator color"
                          aria-label={`Change ${ind.name} color`}
                        />
                        <div className="min-w-0">
                          <div
                            className={`text-xs font-semibold truncate ${hidden ? 'line-through opacity-55' : ''}`}
                          >
                            {ind.name}
                          </div>
                          <div
                            className="text-[10.5px] font-mono-tabular truncate mt-0.5"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {paramSummary ? `(${paramSummary})` : 'Default settings'}
                            {hidden ? ' · Hidden' : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateIndicator(ind.uid, { visible: !ind.visible })
                          }
                          className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
                          style={{ color: hidden ? 'var(--text-muted)' : 'var(--text-secondary)' }}
                          aria-label={hidden ? `Show ${ind.name}` : `Hide ${ind.name}`}
                          title={hidden ? 'Show indicator' : 'Hide indicator'}
                        >
                          {hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                        {onOpenIndicatorSettings && (
                          <button
                            type="button"
                            onClick={() => onOpenIndicatorSettings(ind.uid)}
                            className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
                            style={{ color: 'var(--text-secondary)' }}
                            aria-label={`${ind.name} settings`}
                            title="Indicator settings"
                          >
                            <Settings className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveIndicator(ind.uid)}
                          className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
                          style={{ color: 'var(--bearish)' }}
                          aria-label={`Remove ${ind.name}`}
                          title="Remove indicator"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <span
                  className="w-1.5 h-3.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                />
                Object Tree · Drawings
                <span
                  className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                >
                  {paneDrawings.length}
                </span>
              </span>
              {paneDrawings.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (!confirmClearDrawings) {
                      setConfirmClearDrawings(true);
                      window.setTimeout(() => setConfirmClearDrawings(false), 2500);
                      return;
                    }
                    setConfirmClearDrawings(false);
                    onClearDrawings();
                  }}
                  className="h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition-colors"
                  style={{
                    borderColor: confirmClearDrawings ? 'var(--bearish)' : 'var(--border-color)',
                    color: 'var(--bearish)',
                    backgroundColor: confirmClearDrawings ? 'var(--bearish-soft)' : 'var(--bg-panel)',
                  }}
                  title="Clear all drawing objects on this chart"
                >
                  <Trash2 className="w-3 h-3" />
                  {confirmClearDrawings ? 'Confirm Clear?' : 'Clear All'}
                </button>
              )}
            </div>

            {paneDrawings.length > 0 && (
              <div
                className="flex items-center gap-2 h-10 px-3 rounded-xl border focus-within:border-[var(--accent-primary)] transition-colors"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={drawingQuery}
                  onChange={(e) => setDrawingQuery(e.target.value)}
                  placeholder="Search objects by name or tool..."
                  className="w-full bg-transparent text-xs focus:outline-none"
                />
                {drawingQuery && (
                  <button
                    type="button"
                    onClick={() => setDrawingQuery('')}
                    className="w-6 h-6 flex items-center justify-center shrink-0"
                    style={{ color: 'var(--text-muted)' }}
                    aria-label="Clear object search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {paneDrawings.length === 0 ? (
              <div
                className="rounded-xl border border-dashed px-3 py-5 text-center text-[11px] leading-relaxed"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
              >
                No drawing objects on {activePane.symbol}. Select a drawing tool to annotate the
                chart.
              </div>
            ) : filteredPaneDrawings.length === 0 ? (
              <div
                className="rounded-xl border border-dashed px-3 py-4 text-center text-[11px]"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
              >
                No objects match &ldquo;{drawingQuery}&rdquo;.
              </div>
            ) : (
              <div
                className="border rounded-xl divide-y overflow-hidden"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                {filteredPaneDrawings.map((d) => {
                  const hidden = d.visible === false;
                  return (
                    <div
                      key={d.id}
                      className="flex items-center justify-between px-3 py-2 min-h-[50px] gap-2"
                      style={{
                        borderColor: 'var(--border-color)',
                        backgroundColor: hidden ? 'var(--bg-surface)' : undefined,
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: d.color, opacity: hidden ? 0.4 : 1 }}
                        />
                        <div className="min-w-0">
                          {onUpdateDrawing ? (
                            <button
                              type="button"
                              onClick={() => setEditingDrawingId(d.id)}
                              className={`text-xs font-semibold truncate text-left hover:underline block max-w-full ${
                                hidden ? 'line-through opacity-55' : ''
                              }`}
                              title="Rename or edit drawing settings"
                            >
                              {d.name || d.text || getDrawingToolLabel(d.tool)}
                            </button>
                          ) : (
                            <span
                              className={`text-xs font-semibold truncate block ${
                                hidden ? 'line-through opacity-55' : ''
                              }`}
                            >
                              {d.name || d.text || getDrawingToolLabel(d.tool)}
                            </span>
                          )}
                          <div
                            className="text-[10.5px] font-mono-tabular truncate mt-0.5"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {getDrawingToolLabel(d.tool)} · @{' '}
                            {formatPrice(d.points[0]?.price ?? 0, inst.precision)}
                            {d.locked ? ' · Locked' : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {onUpdateDrawing && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditingDrawingId(d.id)}
                              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
                              style={{ color: 'var(--text-secondary)' }}
                              aria-label="Rename and edit drawing settings"
                              title="Rename & drawing settings"
                            >
                              <Settings className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateDrawing(d.id, { locked: !d.locked })}
                              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
                              style={{
                                color: d.locked ? 'var(--accent-primary)' : 'var(--text-secondary)',
                              }}
                              aria-label={d.locked ? 'Unlock drawing' : 'Lock drawing'}
                              title={d.locked ? 'Unlock drawing' : 'Lock drawing'}
                            >
                              {d.locked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateDrawing(d.id, { visible: hidden })}
                              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
                              style={{ color: hidden ? 'var(--text-muted)' : 'var(--text-secondary)' }}
                              aria-label={hidden ? 'Show drawing' : 'Hide drawing'}
                              title={hidden ? 'Show drawing' : 'Hide drawing'}
                            >
                              {hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveDrawing(d.id)}
                          className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
                          style={{ color: 'var(--bearish)' }}
                          aria-label="Delete drawing"
                          title="Delete drawing"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <span
                  className="w-1.5 h-3.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                />
                Indicator Library
              </span>
              <span className="text-[10px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
                {filteredCatalog.length} studies
              </span>
            </div>

            <div
              className="flex items-center gap-2 h-10 px-3 rounded border"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            >
              <Search className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={indQuery}
                onChange={(e) => setIndQuery(e.target.value)}
                placeholder="Search indicators..."
                className="w-full bg-transparent text-xs focus:outline-none"
              />
            </div>

            <div
              className="border rounded divide-y"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            >
              {filteredCatalog.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between px-3 py-2.5"
                  style={{ borderColor: 'var(--border-color)' }}
                >
                  <div className="pr-2">
                    <div className="text-xs font-semibold">
                      {item.shortName} · {item.name}
                    </div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {item.description}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAddIndicator(createIndicatorInstance(item.id))}
                    className="min-h-[38px] px-3 rounded text-xs font-medium text-white shrink-0"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  >
                    Add
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {mobileTab === 'chat' && (
          <MobileChatPanel
            activeSymbol={activePane.symbol}
            activeTimeframe={activePane.timeframe}
            activePrice={quote.last}
            activeChangePercent={quote.changePercent}
            precision={inst.precision}
            userName={
              authUser?.displayName ||
              authUser?.email?.split('@')[0] ||
              'Guest Trader'
            }
            onBack={() => setMobileTab('chart')}
            onOpenSymbol={(symbol) => {
              onSelectSymbol(symbol);
              setMobileTab('chart');
            }}
          />
        )}

        {mobileTab === 'alerts' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-y-auto p-3 gap-3 text-xs">
            <div className="text-xs font-semibold">
              Price Alerts ({activePane.symbol})
            </div>

            <div
              className="p-3 rounded-lg border flex flex-col gap-2"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            >
              <div className="grid grid-cols-2 gap-1.5">
                {(['above', 'below'] as const).map((cond) => (
                  <button
                    key={cond}
                    type="button"
                    onClick={() => setAlertCondition(cond)}
                    className="h-9 rounded border text-xs font-medium capitalize"
                    style={{
                      borderColor:
                        alertCondition === cond ? 'var(--accent-primary)' : 'var(--border-color)',
                      backgroundColor:
                        alertCondition === cond ? 'var(--accent-soft)' : 'var(--bg-app)',
                      color:
                        alertCondition === cond ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    Crosses {cond}
                  </button>
                ))}
              </div>
              <input
                type="number"
                step="any"
                value={alertPriceInput}
                onChange={(e) => setAlertPriceInput(e.target.value)}
                placeholder={`Target price (current: ${formatPrice(quote.last, inst.precision)})`}
                className="h-10 px-3 rounded border bg-transparent font-mono-tabular text-xs focus:outline-none"
                style={{ borderColor: 'var(--border-color)' }}
              />
              <input
                type="text"
                value={alertNote}
                onChange={(e) => setAlertNote(e.target.value)}
                placeholder="Optional note (e.g. Breakout level)"
                className="h-9 px-3 rounded border bg-transparent text-xs focus:outline-none"
                style={{ borderColor: 'var(--border-color)' }}
              />
              <button
                type="button"
                onClick={() => {
                  const p = Number(alertPriceInput);
                  if (!Number.isFinite(p) || p <= 0 || !onAddAlert) return;
                  onAddAlert(activePane.symbol, alertCondition, p, alertNote.trim() || undefined);
                  setAlertPriceInput('');
                  setAlertNote('');
                }}
                className="h-9 rounded text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                Create Alert
              </button>
            </div>

            {alerts.length === 0 ? (
              <div className="text-center py-6" style={{ color: 'var(--text-muted)' }}>
                No price alerts yet. Active alerts also appear as dashed lines on the chart.
              </div>
            ) : (
              <div
                className="border rounded divide-y"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                {alerts.map((al) => (
                  <div
                    key={al.id}
                    className="flex items-center justify-between px-3 py-2.5 gap-2"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold font-mono-tabular">
                        {al.symbol} {al.condition === 'above' ? '≥' : '≤'} {al.targetPrice}
                      </div>
                      <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                        {al.triggeredAt ? 'Triggered' : al.active ? 'Active' : 'Paused'}
                        {al.note ? ` · ${al.note}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onToggleAlert && (
                        <button
                          type="button"
                          onClick={() => onToggleAlert(al.id)}
                          className="h-8 px-2 rounded border text-[11px]"
                          style={{ borderColor: 'var(--border-color)' }}
                        >
                          {al.active ? 'Pause' : 'Resume'}
                        </button>
                      )}
                      {onDeleteAlert && (
                        <button
                          type="button"
                          onClick={() => onDeleteAlert(al.id)}
                          className="w-8 h-8 flex items-center justify-center"
                          style={{ color: 'var(--bearish)' }}
                          aria-label="Delete alert"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {mobileTab === 'settings' && (
          <div className="flex-1 min-h-0 flex flex-col overflow-y-auto p-3 gap-3 text-xs">
            <div className="text-xs font-semibold">Quick Access</div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMobileTab('chat')}
                className="min-h-[46px] rounded-xl border flex items-center justify-center gap-2 font-medium"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              >
                <MessageCircle className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                <span>Trader Chat</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileTab('indicators')}
                className="min-h-[46px] rounded-xl border flex items-center justify-center gap-2 font-medium"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              >
                <SlidersHorizontal className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                <span>Indicators &amp; Drawings</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileTab('watchlist')}
                className="min-h-[46px] rounded-xl border flex items-center justify-center gap-2 font-medium"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              >
                <List className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                <span>Watchlist</span>
              </button>
              <button
                type="button"
                onClick={() => setMobileTab('markets')}
                className="min-h-[46px] rounded-xl border flex items-center justify-center gap-2 font-medium"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              >
                <Compass className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                <span>Markets</span>
              </button>
            </div>

            <div className="text-xs font-semibold">Account &amp; Cloud Sync</div>
            <div
              className="p-3 rounded border flex flex-col gap-2.5"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            >
              {authUser ? (
                <>
                  <div className="flex items-center gap-2.5 min-w-0">
                    {authUser.photoURL && !mobileAvatarBroken ? (
                      <img
                        src={authUser.photoURL}
                        alt={authUser.displayName || 'Account avatar'}
                        referrerPolicy="no-referrer"
                        onError={() => setMobileAvatarBroken(true)}
                        className="w-8 h-8 rounded-full object-cover shrink-0 border"
                        style={{ borderColor: 'var(--border-color)' }}
                      />
                    ) : (
                      <span
                        className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                      >
                        {(authUser.displayName || authUser.email || 'U').charAt(0).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold truncate">
                        {authUser.displayName || authUser.email}
                      </div>
                      {authUser.email && (
                        <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                          {authUser.email}
                        </div>
                      )}
                      <div
                        className="text-[11px] flex items-center gap-1 mt-0.5"
                        style={{ color: cloudSyncing ? 'var(--accent-primary)' : 'var(--bullish)' }}
                      >
                        <Cloud className="w-3 h-3 shrink-0" />
                        <span>{cloudSyncing ? 'Syncing workspace…' : 'Synced across desktop & mobile'}</span>
                      </div>
                    </div>
                  </div>
                  {isAdmin && onOpenAdmin && (
                    <button
                      type="button"
                      onClick={onOpenAdmin}
                      className="w-full h-9 px-3 rounded border text-xs font-semibold flex items-center justify-center gap-1.5"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent-primary)',
                        color: 'var(--accent-primary)',
                      }}
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>Admin Console</span>
                    </button>
                  )}
                  <div className="flex items-center gap-2">
                    {onSignInGoogle && (
                      <button
                        type="button"
                        onClick={onSignInGoogle}
                        className="flex-1 h-9 px-3 rounded border text-xs font-medium"
                        style={{ borderColor: 'var(--border-color)' }}
                      >
                        Switch Account
                      </button>
                    )}
                    {onSignOutGoogle && (
                      <button
                        type="button"
                        onClick={onSignOutGoogle}
                        className="h-9 px-3 rounded border text-xs font-medium flex items-center gap-1 shrink-0"
                        style={{ borderColor: 'var(--border-color)', color: 'var(--bearish)' }}
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Sign out
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold">Guest session (this device)</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      Sign in with Email or Google to sync watchlists, drawings &amp; alerts
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenLogin) onOpenLogin();
                      else if (onSignInGoogle) onSignInGoogle();
                    }}
                    className="h-9 px-3 rounded text-xs font-semibold text-white shrink-0"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  >
                    Sign in
                  </button>
                </div>
              )}
            </div>

            <div className="text-xs font-semibold pt-1">Theme Preference</div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { mode: 'light', label: 'Light', Icon: Sun },
                  { mode: 'dark', label: 'Dark', Icon: Moon },
                  { mode: 'system', label: 'System', Icon: Monitor },
                ] as const
              ).map(({ mode, label, Icon }) => {
                const active = themeMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChangeThemeMode(mode)}
                    className="min-h-[48px] rounded border flex flex-col items-center justify-center gap-1 font-medium"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-panel)',
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                      color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                    }}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {onChangeWinterMode && (
              <>
                <div className="text-xs font-semibold pt-2">Winter &amp; Christmas Effects</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'festive', label: 'Festive' },
                      { id: 'snow', label: 'Snow & Ice' },
                      { id: 'off', label: 'Off' },
                    ] as const
                  ).map(({ id, label }) => {
                    const active = winterMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onChangeWinterMode(id)}
                        className="min-h-[44px] rounded border flex flex-col items-center justify-center gap-1 font-medium text-xs"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-panel)',
                          borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                          color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                        }}
                      >
                        <Snowflake className="w-3.5 h-3.5" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="text-xs font-semibold pt-2">Chart Scale & Grid</div>
            <div
              className="border rounded divide-y"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            >
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Horizontal Grid</span>
                <input
                  type="checkbox"
                  checked={chartSettings.showHorizontalGrid}
                  onChange={(e) =>
                    onUpdateChartSettings({ showHorizontalGrid: e.target.checked })
                  }
                  className="w-5 h-5 accent-[var(--accent-primary)]"
                />
              </label>
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Vertical Grid</span>
                <input
                  type="checkbox"
                  checked={chartSettings.showVerticalGrid}
                  onChange={(e) =>
                    onUpdateChartSettings({ showVerticalGrid: e.target.checked })
                  }
                  className="w-5 h-5 accent-[var(--accent-primary)]"
                />
              </label>
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Last Price Line</span>
                <input
                  type="checkbox"
                  checked={chartSettings.showPriceLine}
                  onChange={(e) =>
                    onUpdateChartSettings({ showPriceLine: e.target.checked })
                  }
                  className="w-5 h-5 accent-[var(--accent-primary)]"
                />
              </label>
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Logarithmic Scale</span>
                <input
                  type="checkbox"
                  checked={chartSettings.priceScaleMode === 'logarithmic'}
                  onChange={(e) =>
                    onUpdateChartSettings({
                      priceScaleMode: e.target.checked ? 'logarithmic' : 'normal',
                    })
                  }
                  className="w-5 h-5 accent-[var(--accent-primary)]"
                />
              </label>
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Session Killzones (Asia/London/NY)</span>
                <input
                  type="checkbox"
                  checked={Boolean(chartSettings.showSessions)}
                  onChange={(e) =>
                    onUpdateChartSettings({ showSessions: e.target.checked })
                  }
                  className="w-5 h-5 accent-[var(--accent-primary)]"
                />
              </label>
            </div>

            <div className="text-xs font-semibold pt-2">Chart Colors</div>
            <div
              className="border rounded divide-y"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            >
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Chart Background</span>
                <input
                  type="color"
                  value={
                    (chartSettings.useCustomChartColors && chartSettings.chartBgOverride) ||
                    themeTokens.chartBg
                  }
                  onChange={(e) =>
                    onUpdateChartSettings({
                      useCustomChartColors: true,
                      chartBgOverride: e.target.value,
                    })
                  }
                  className="w-8 h-7 rounded border-0 bg-transparent p-0 cursor-pointer"
                  aria-label="Chart background color"
                />
              </label>
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Grid Lines</span>
                <input
                  type="color"
                  value={
                    (chartSettings.useCustomChartColors && chartSettings.gridlineOverride) ||
                    themeTokens.gridlineColor
                  }
                  onChange={(e) =>
                    onUpdateChartSettings({
                      useCustomChartColors: true,
                      gridlineOverride: e.target.value,
                    })
                  }
                  className="w-8 h-7 rounded border-0 bg-transparent p-0 cursor-pointer"
                  aria-label="Grid line color"
                />
              </label>
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Crosshair</span>
                <input
                  type="color"
                  value={
                    (chartSettings.useCustomChartColors && chartSettings.crosshairOverride) ||
                    themeTokens.crosshairColor
                  }
                  onChange={(e) =>
                    onUpdateChartSettings({
                      useCustomChartColors: true,
                      crosshairOverride: e.target.value,
                    })
                  }
                  className="w-8 h-7 rounded border-0 bg-transparent p-0 cursor-pointer"
                  aria-label="Crosshair color"
                />
              </label>
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Last Price Line</span>
                <input
                  type="color"
                  value={
                    (chartSettings.useCustomChartColors && chartSettings.priceLineOverride) ||
                    themeTokens.accentColor
                  }
                  onChange={(e) =>
                    onUpdateChartSettings({
                      useCustomChartColors: true,
                      priceLineOverride: e.target.value,
                    })
                  }
                  className="w-8 h-7 rounded border-0 bg-transparent p-0 cursor-pointer"
                  aria-label="Last price line color"
                />
              </label>
            </div>

            <div className="text-xs font-semibold pt-2">On-Chart Display</div>
            <div
              className="border rounded divide-y"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            >
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>OHLC values (Open / High / Low / Close)</span>
                <input
                  type="checkbox"
                  checked={chartSettings.showOhlcReadout !== false}
                  onChange={(e) =>
                    onUpdateChartSettings({ showOhlcReadout: e.target.checked })
                  }
                  className="w-5 h-5 accent-[var(--accent-primary)]"
                />
              </label>
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Indicator list on chart</span>
                <input
                  type="checkbox"
                  checked={chartSettings.showIndicatorLegend !== false}
                  onChange={(e) =>
                    onUpdateChartSettings({ showIndicatorLegend: e.target.checked })
                  }
                  className="w-5 h-5 accent-[var(--accent-primary)]"
                />
              </label>
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Drawing shortcut button</span>
                <input
                  type="checkbox"
                  checked={chartSettings.showDrawingShortcuts !== false}
                  onChange={(e) =>
                    onUpdateChartSettings({ showDrawingShortcuts: e.target.checked })
                  }
                  className="w-5 h-5 accent-[var(--accent-primary)]"
                />
              </label>
              <label className="flex items-center justify-between px-3 min-h-[48px]">
                <span>Trade button</span>
                <input
                  type="checkbox"
                  checked={chartSettings.showTradeButton !== false}
                  onChange={(e) =>
                    onUpdateChartSettings({ showTradeButton: e.target.checked })
                  }
                  className="w-5 h-5 accent-[var(--accent-primary)]"
                />
              </label>
              <label className="flex items-center justify-between gap-3 px-3 min-h-[48px]">
                <span className="leading-snug">
                  Crosshair placement mode
                  <span className="block text-[10px] font-normal mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    Pick Trend Line → a crosshair follows → tap start point → tap end point.
                    Turn off to draw by press-drag-release.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={chartSettings.drawingAimMode !== false}
                  onChange={(e) =>
                    onUpdateChartSettings({ drawingAimMode: e.target.checked })
                  }
                  className="w-5 h-5 shrink-0 accent-[var(--accent-primary)]"
                />
              </label>
            </div>

            {(onSaveCanvasTemplate || onOpenTemplates) && (
              <>
                <div className="text-xs font-semibold pt-2">Canvas Templates</div>
                <div className="grid grid-cols-2 gap-2">
                  {onSaveCanvasTemplate && (
                    <button
                      type="button"
                      onClick={() => {
                        onSaveCanvasTemplate(`${activePane.symbol} ${activePane.timeframe} canvas`);
                        showMobileToast('Canvas saved as template');
                      }}
                      className="min-h-[44px] rounded border flex items-center justify-center gap-1.5 font-medium"
                      style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderColor: 'var(--border-color)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <Bookmark className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                      Save Canvas
                    </button>
                  )}
                  {onOpenTemplates && (
                    <button
                      type="button"
                      onClick={onOpenTemplates}
                      className="min-h-[44px] rounded border flex items-center justify-center gap-1.5 font-medium"
                      style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderColor: 'var(--border-color)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <LayoutGrid className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                      My Templates
                    </button>
                  )}
                </div>
              </>
            )}

            <div className="text-xs font-semibold pt-2">Time Zone</div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'local', label: 'Local Time' },
                  { id: 'utc', label: 'UTC' },
                ] as const
              ).map(({ id, label }) => {
                const active = (chartSettings.timezone || 'local') === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onUpdateChartSettings({ timezone: id })}
                    className="min-h-[40px] rounded border font-medium"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-panel)',
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                      color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {(onExportBackup || onImportBackup) && (
              <>
                <div className="text-xs font-semibold pt-2">Backup & Device Transfer</div>
                <div className="grid grid-cols-2 gap-2">
                  {onExportBackup && (
                    <button
                      type="button"
                      onClick={onExportBackup}
                      className="min-h-[42px] rounded border flex items-center justify-center gap-1.5 font-medium"
                      style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                    >
                      <Download className="w-4 h-4" />
                      Export JSON
                    </button>
                  )}
                  {onImportBackup && (
                    <label
                      className="min-h-[42px] rounded border flex items-center justify-center gap-1.5 font-medium cursor-pointer"
                      style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                    >
                      <Upload className="w-4 h-4" />
                      Import JSON
                      <input
                        type="file"
                        accept="application/json,.json"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) onImportBackup(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                </div>
              </>
            )}

            <button
              type="button"
              onClick={onOpenFullSettings}
              className="min-h-[44px] w-full rounded border font-medium"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-color)',
                color: 'var(--accent-primary)',
              }}
            >
              Customize Theme Colors & Candles
            </button>
          </div>
        )}
      </div>

      {/* Floating rounded bottom navigation matching the reference mobile UI */}
      {!isMobileFullscreen && (
        <div
          className="relative shrink-0 z-30 px-2 pt-1 pb-[calc(env(safe-area-inset-bottom)+6px)]"
          style={{ backgroundColor: 'var(--bg-app)' }}
        >
          <nav
            className="flex items-center justify-between gap-1 px-1.5 py-1.5 rounded-[30px] border"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
              boxShadow: 'var(--shadow-bar)',
            }}
            aria-label="Mobile navigation"
          >
            {winterMode !== 'off' && (
              <SnowCap effectiveMode={effectiveMode} variant="bar" />
            )}

            {/* 1. Watchlist */}
            <button
              type="button"
              onClick={() => setMobileTab('watchlist')}
              data-mobile-tab-active={mobileTab === 'watchlist'}
              className="meridian-pressable flex flex-1 min-w-0 flex-col items-center justify-center gap-1 min-h-[48px] rounded-2xl"
              style={{
                color: mobileTab === 'watchlist' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                backgroundColor: mobileTab === 'watchlist' ? 'var(--accent-soft)' : 'transparent',
              }}
              aria-label="Watchlist"
              aria-pressed={mobileTab === 'watchlist'}
            >
              <Bookmark className="w-[19px] h-[19px]" strokeWidth={1.9} />
              <span className="text-[9px] font-semibold leading-none">Watchlist</span>
            </button>

            {/* 2. Markets */}
            <button
              type="button"
              onClick={() => setMobileTab('markets')}
              data-mobile-tab-active={mobileTab === 'markets'}
              className="meridian-pressable flex flex-1 min-w-0 flex-col items-center justify-center gap-1 min-h-[48px] rounded-2xl"
              style={{
                color: mobileTab === 'markets' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                backgroundColor: mobileTab === 'markets' ? 'var(--accent-soft)' : 'transparent',
              }}
              aria-label="Markets"
              aria-pressed={mobileTab === 'markets'}
            >
              <Globe2 className="w-[19px] h-[19px]" strokeWidth={1.9} />
              <span className="text-[9px] font-semibold leading-none">Markets</span>
            </button>

            {/* 3. Center Symbol · Asset class · Timeframe Pill (tap search, drag/scroll wheel) */}
            <div className="relative w-[156px] h-[46px] flex items-center justify-center">
              <button
                type="button"
                onPointerDown={(e) => startPillGesture('symbol', e)}
                onClick={() => {
                  if (Date.now() < suppressClickUntilRef.current.symbol) return;
                  setActiveWheel(null);
                  setMobileTab('chart');
                  onOpenSymbolSearch();
                }}
                onWheel={(e) => {
                  if (Math.abs(e.deltaY) > 0 && chartSelectorSymbols.length > 0) {
                    e.preventDefault();
                    handleWheelStep('symbol', e.deltaY);
                  }
                }}
                className="meridian-pressable w-full h-[46px] px-2 rounded-[22px] border flex items-center gap-1.5 touch-none select-none min-w-0"
                style={{
                  backgroundColor: activeWheel === 'symbol' ? 'var(--accent-soft)' : 'var(--bg-panel)',
                  borderColor: activeWheel === 'symbol' ? 'var(--accent-primary)' : 'var(--border-color)',
                  color: activeWheel === 'symbol' ? 'var(--accent-primary)' : 'var(--text-primary)',
                }}
                aria-haspopup="dialog"
                aria-expanded={activeWheel === 'symbol'}
                aria-label={`Search symbols or drag to scroll all charts (watchlist first, current: ${activePane.symbol})`}
                title="Tap to search symbols · Drag to scroll all charts (watchlist first)"
              >
                <SymbolWheelBadge symbol={activePane.symbol} />
                <span className="flex flex-col items-start min-w-0 flex-1">
                  <span className="font-mono-tabular text-[12px] font-extrabold tracking-tight truncate leading-tight w-full">
                    {activePane.symbol}
                  </span>
                  <span
                    className="text-[9px] font-medium truncate leading-tight w-full"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {inst.assetClass === 'indices'
                      ? 'Index'
                      : inst.assetClass === 'stocks'
                        ? 'Stock'
                        : ASSET_CLASS_LABELS[inst.assetClass]}{' '}
                    · {activePane.timeframe}
                  </span>
                </span>
                <span
                  className="flex flex-col items-center justify-center shrink-0 opacity-55"
                  aria-hidden="true"
                >
                  <span className="text-[6px] leading-none">▲</span>
                  <span className="text-[6px] leading-none mt-[1px]">▼</span>
                </span>
              </button>
            </div>

            {/* Zero-Lag GPU-Composited Centered Scroll Wheel (Symbols or Timeframes) */}
            {activeWheel === 'symbol' && (
              <CenteredDrumWheel
                wheelRef={drumWheelRef}
                items={symbolWheelItems}
                initialIndex={wheelInitialIndexRef.current}
                width={208}
                itemHeight={WHEEL_ITEM_HEIGHT}
                visibleRows={7}
                effectiveMode={effectiveMode}
                align="left"
                ariaLabel="Scroll vertically through all charts (watchlist first). Tap to open search."
                onBackdropClick={() => setActiveWheel(null)}
                onCardDragStart={(e) => startCardGesture('symbol', e)}
                onWheelDelta={(deltaY) => handleWheelStep('symbol', deltaY)}
              />
            )}

            {activeWheel === 'timeframe' && (
              <CenteredDrumWheel
                wheelRef={drumWheelRef}
                items={timeframeWheelItems}
                initialIndex={wheelInitialIndexRef.current}
                width={186}
                itemHeight={WHEEL_ITEM_HEIGHT}
                visibleRows={7}
                effectiveMode={effectiveMode}
                align="center"
                ariaLabel="Scroll vertically through timeframes (starred favorites first). Tap to manage intervals."
                onBackdropClick={() => setActiveWheel(null)}
                onCardDragStart={(e) => startCardGesture('timeframe', e)}
                onWheelDelta={(deltaY) => handleWheelStep('timeframe', deltaY)}
              />
            )}

            {/* 4. Alerts */}
            <button
              type="button"
              onClick={() => setMobileTab('alerts')}
              data-mobile-tab-active={mobileTab === 'alerts'}
              className="meridian-pressable flex flex-1 min-w-0 flex-col items-center justify-center gap-1 min-h-[48px] rounded-2xl relative"
              style={{
                color: mobileTab === 'alerts' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                backgroundColor: mobileTab === 'alerts' ? 'var(--accent-soft)' : 'transparent',
              }}
              aria-label="Price alerts"
              aria-pressed={mobileTab === 'alerts'}
            >
              <span className="relative inline-flex">
                <Bell className="w-[19px] h-[19px]" strokeWidth={1.9} />
                {alerts.some((a) => a.active && !a.triggeredAt) && (
                  <span
                    className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  />
                )}
              </span>
              <span className="text-[9px] font-semibold leading-none">Alerts</span>
            </button>

            {/* 5. Settings */}
            <button
              type="button"
              onClick={() => setMobileTab('settings')}
              data-mobile-tab-active={mobileTab === 'settings'}
              className="meridian-pressable flex flex-1 min-w-0 flex-col items-center justify-center gap-1 min-h-[48px] rounded-2xl"
              style={{
                color: mobileTab === 'settings' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                backgroundColor: mobileTab === 'settings' ? 'var(--accent-soft)' : 'transparent',
              }}
              aria-label="Tools and settings"
              aria-pressed={mobileTab === 'settings'}
            >
              <Settings className="w-[19px] h-[19px]" strokeWidth={1.9} />
              <span className="text-[9px] font-semibold leading-none">Settings</span>
            </button>
          </nav>
        </div>
      )}

      {mobileToast && (
        <div
          className="fixed left-1/2 -translate-x-1/2 bottom-[calc(env(safe-area-inset-bottom)+92px)] z-[110] px-3.5 py-2 rounded-full border text-[11px] font-medium pointer-events-none max-w-[85vw] truncate"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderColor: 'var(--border-color)',
            color: 'var(--text-primary)',
            boxShadow: 'var(--shadow-popover)',
          }}
          role="status"
          aria-live="polite"
        >
          {mobileToast}
        </div>
      )}

      {editingDrawingId &&
        onUpdateDrawing &&
        (() => {
          const target = drawings.find((d) => d.id === editingDrawingId);
          if (!target) return null;
          return createPortal(
            <DrawingSettingsModal
              drawing={target}
              precision={inst.precision}
              onUpdate={onUpdateDrawing}
              onRemove={(id) => {
                onRemoveDrawing(id);
                setEditingDrawingId(null);
              }}
              onClose={() => setEditingDrawingId(null)}
              snapMode={snapMode || (magnetMode ? 'weak' : 'off')}
              angleSnap={angleSnap}
              onSetSnapMode={onSetSnapMode}
              onToggleAngleSnap={onToggleAngleSnap}
            />,
            document.body
          );
        })()}
    </div>
  );
};
