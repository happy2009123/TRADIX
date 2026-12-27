import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  createSeriesMarkers,
  CrosshairMode,
  HistogramSeries,
  IChartApi,
  ISeriesApi,
  LineSeries,
  LineStyle,
  LineWidth,
  PriceScaleMode,
  SeriesType,
  Time,
} from 'lightweight-charts';
import {
  Bell,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Search,
  Settings,
  Share2,
  SkipForward,
  StepForward,
  Trash2,
  TrendingDown,
  TrendingUp,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  ChartCustomSettings,
  ChartPaneState,
  ConnectionStatus,
  DataSourceMode,
  DrawingObject,
  DrawingPoint,
  DrawingTool,
  IndicatorConfig,
  OHLCVBar,
  PaperTrade,
  PriceAlert,
  ThemeTokens,
  Timeframe,
} from '../types/market';
import {
  ASSET_CLASS_LABELS,
  formatCompactVolume,
  formatPrice,
  getInstrumentBySymbol,
  TIMEFRAMES,
} from '../data/instruments';
import { marketAdapter } from '../data/marketAdapter';
import {
  calculateADX,
  calculateAnchoredVWAP,
  calculateAroon,
  calculateATR,
  calculateAwesomeOscillator,
  calculateBollingerBands,
  calculateCCI,
  calculateClassicPivots,
  calculateCMF,
  calculateDEMA,
  calculateDonchianChannels,
  calculateEMA,
  calculateHeikinAshi,
  calculateHMA,
  calculateIchimoku,
  calculateKeltnerChannels,
  calculateMACD,
  calculateMFI,
  calculateOBV,
  calculatePSAR,
  calculateRenko,
  calculateROC,
  calculateRSI,
  calculateSMA,
  calculateStochastic,
  calculateStochRSI,
  calculateSupertrend,
  calculateTRIX,
  calculateVolumeProfile,
  calculateVWAP,
  calculateVWMA,
  calculateWilliamsR,
  calculateWMA,
  calculateZigZag,
  computeIndicatorPrimarySeries,
} from '../utils/indicators';
import { DARK_THEME_PRESET, hexToRgba, LIGHT_THEME_PRESET } from '../theme/themePresets';
import { getMarketSessionGuide } from '../utils/marketHours';
import { getDrawingToolLabel } from '../data/drawingTools';
import { findBarIndexByTime, formatChartTime, formatLinePnlText } from '../utils/chartHelpers';
import { runMeridianScript } from '../utils/scriptEngine';
import { DrawingLayer } from './DrawingLayer';
import { DrawingSettingsModal } from './DrawingSettingsModal';
import { ShareChartModal } from './ShareChartModal';
import { ActiveBracketData, TradingBracketOverlay } from './TradingBracketOverlay';
import { TvGripDotsIcon } from './TradingViewIcons';

export interface DateRangeCommand {
  id: number;
  fromTime: number;
  toTime: number;
  fitAll?: boolean;
}

interface ChartPaneProps {
  pane: ChartPaneState;
  isActive: boolean;
  showPaneBorder?: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  onSelectPane: () => void;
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
  syncedCrosshairTime?: number | null;
  onCrosshairTimeChange?: (paneId: string, time: number | null) => void;
  dateRangeCommand: DateRangeCommand | null;
  snapshotCommand?: number;
  replayToggleNonce?: number;
  shareCommand?: number;
  tradeDockToggleNonce?: number;
  onAddDrawing: (drawing: DrawingObject) => void;
  onUpdateDrawing?: (id: string, patch: Partial<DrawingObject>) => void;
  onRemoveDrawing: (id: string) => void;
  onClearPaneDrawings?: () => void;
  onRequestTextInput: (
    paneId: string,
    symbol: string,
    point: DrawingPoint,
    tool?: 'text' | 'note' | 'callout',
    points?: DrawingPoint[]
  ) => void;
  onEditDrawingText?: (drawing: DrawingObject) => void;
  onToolComplete: () => void;
  onBarsLoaded?: (
    paneId: string,
    bars: OHLCVBar[],
    source: DataSourceMode,
    providerName: string,
    marketStatus?: 'open' | 'closed'
  ) => void;
  onOpenSymbolSearch?: () => void;
  onOpenIndicatorSettings?: (uid: string) => void;
  onOpenChartSettings?: () => void;
  onUpdateIndicator?: (uid: string, patch: Partial<IndicatorConfig>) => void;
  onRemoveIndicator?: (uid: string) => void;
  onSelectTimeframe?: (tf: Timeframe) => void;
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
  onAddAlert?: (
    symbol: string,
    condition: 'above' | 'below',
    targetPrice: number,
    note?: string
  ) => void;
  onUpdateAlert?: (
    id: string,
    patch: { targetPrice?: number; condition?: 'above' | 'below'; note?: string }
  ) => void;
  onDeleteAlert?: (id: string) => void;
  onReplayStateChange?: (
    paneId: string,
    state: { active: boolean; currentPrice: number | null }
  ) => void;
  onReplayBarStep?: (symbol: string, bar: OHLCVBar) => void;
  onUpdateChartSettings?: (patch: Partial<ChartCustomSettings>) => void;
  openBracketPlannerSignal?: { side: 'long' | 'short'; nonce: number } | null;
  onPlannedBracketChange?: (open: boolean) => void;
  compactMobile?: boolean;
  floatingTopBar?: boolean;
  registerSnapshotProvider?: (provider: (() => Promise<Blob | null>) | null) => void;
}

interface CrosshairReadout {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  change: number;
  changePercent: number;
  indicatorValues: { uid: string; label: string; value: string; color: string }[];
}

function clampLineWidth(w: number): LineWidth {
  if (w <= 1) return 1;
  if (w === 2) return 2;
  if (w === 3) return 3;
  return 4;
}

const ChartPaneInner: React.FC<ChartPaneProps> = ({
  pane,
  isActive,
  showPaneBorder = false,
  isFullscreen,
  onToggleFullscreen,
  onSelectPane,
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
  syncedCrosshairTime = null,
  onCrosshairTimeChange,
  dateRangeCommand,
  snapshotCommand,
  replayToggleNonce,
  shareCommand,
  tradeDockToggleNonce,
  onAddDrawing,
  onUpdateDrawing,
  onRemoveDrawing,
  onClearPaneDrawings,
  onRequestTextInput,
  onEditDrawingText,
  onToolComplete,
  onBarsLoaded,
  onOpenSymbolSearch,
  onOpenIndicatorSettings,
  onOpenChartSettings,
  onUpdateIndicator,
  onRemoveIndicator,
  onSelectTimeframe,
  paperEquity = 100000,
  onPlacePaperTrade,
  onUpdatePaperTrade,
  onClosePaperTrade,
  onPartialClosePaperTrade,
  onAddAlert,
  onUpdateAlert,
  onDeleteAlert,
  onReplayStateChange,
  onReplayBarStep,
  onUpdateChartSettings,
  openBracketPlannerSignal = null,
  onPlannedBracketChange,
  compactMobile = false,
  floatingTopBar = false,
  registerSnapshotProvider,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const extraSeriesRef = useRef<ISeriesApi<SeriesType>[]>([]);

  const [bars, setBars] = useState<OHLCVBar[]>([]);
  const [dataSource, setDataSource] = useState<DataSourceMode>('historical');
  const [providerId, setProviderId] = useState<string>('hyperliquid');
  const [providerName, setProviderName] = useState<string>('Hyperliquid DEX');
  const [marketStatus, setMarketStatus] = useState<'open' | 'closed' | undefined>(undefined);
  const [lastMarketTime, setLastMarketTime] = useState<number | undefined>(undefined);
  const [hasMoreHistory, setHasMoreHistory] = useState<boolean>(true);
  const [isPaginating, setIsPaginating] = useState<boolean>(false);
  const [wsStatus, setWsStatus] = useState<ConnectionStatus>(() =>
    marketAdapter.getConnectionStatusForSymbol(pane.symbol)
  );
  const [retryNonce, setRetryNonce] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [readout, setReadout] = useState<CrosshairReadout | null>(null);
  const [renderTick, setRenderTick] = useState<number>(0);
  const [seriesVersion, setSeriesVersion] = useState<number>(0);
  const [universeTick, setUniverseTick] = useState<number>(0);
  const [replayActive, setReplayActive] = useState<boolean>(false);
  const [replayPlaying, setReplayPlaying] = useState<boolean>(false);
  const [replayIndex, setReplayIndex] = useState<number>(0);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2 | 5>(1);
  const [spotPrice, setSpotPrice] = useState<number | null>(null);
  const [dismissedSparseHintKey, setDismissedSparseHintKey] = useState<string | null>(null);
  const [mobileIndicatorsCollapsed, setMobileIndicatorsCollapsed] = useState<boolean>(false);

  // On-chart Quick Trade Dock (off by default to keep chart canvas uncluttered like reference)
  const [showTradeDock, setShowTradeDock] = useState<boolean>(false);
  const [showTradeOverlay, setShowTradeOverlay] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('meridian_show_trade_overlay') !== 'false';
    } catch {
      return true;
    }
  });
  const toggleTradeOverlay = (next?: boolean) => {
    setShowTradeOverlay((prev) => {
      const value = typeof next === 'boolean' ? next : !prev;
      try {
        window.localStorage.setItem('meridian_show_trade_overlay', String(value));
      } catch {
        // Ignore storage quota errors
      }
      return value;
    });
  };
  const [objectTreeOpen, setObjectTreeOpen] = useState<boolean>(false);
  const [objectTreeQuery, setObjectTreeQuery] = useState<string>('');
  const [confirmClearObjects, setConfirmClearObjects] = useState<boolean>(false);
  const [objectTreeSettingsId, setObjectTreeSettingsId] = useState<string | null>(null);
  const [quickNotional, setQuickNotional] = useState<number>(1000);
  const [quickAutoBracket, setQuickAutoBracket] = useState<boolean>(true);
  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);
  const lastShareCommandRef = useRef<number>(shareCommand || 0);
  const lastTradeDockNonceRef = useRef<number>(tradeDockToggleNonce || 0);

  useEffect(() => {
    if (shareCommand && shareCommand !== lastShareCommandRef.current) {
      lastShareCommandRef.current = shareCommand;
      setShareModalOpen(true);
    }
  }, [shareCommand]);

  useEffect(() => {
    if (tradeDockToggleNonce && tradeDockToggleNonce !== lastTradeDockNonceRef.current) {
      lastTradeDockNonceRef.current = tradeDockToggleNonce;
      setShowTradeDock((v) => !v);
    }
  }, [tradeDockToggleNonce]);
  const [plannedBracket, setPlannedBracket] = useState<{
    side: 'long' | 'short';
    takeProfit?: number;
    stopLoss?: number;
  } | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    price: number;
    barIndex: number;
  } | null>(null);
  const [isContextMenuCollapsed, setIsContextMenuCollapsed] = useState<boolean>(false);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const contextMenuDragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const contextMenuLineDragRef = useRef<{
    startY: number;
    origPrice: number;
  } | null>(null);
  const [hoveredLine, setHoveredLine] = useState<{
    kind: 'alert' | 'sl' | 'tp';
    id: string;
    price: number;
    y: number;
    label: string;
    color: string;
    pnlText?: string;
  } | null>(null);
  const [draggingLine, setDraggingLine] = useState<{
    kind: 'alert' | 'sl' | 'tp';
    id: string;
    price: number;
    y: number;
    label: string;
    color: string;
    pnlText?: string;
  } | null>(null);
  const [isHoveringPriceScale, setIsHoveringPriceScale] = useState<boolean>(false);
  const [isPanningChart, setIsPanningChart] = useState<boolean>(false);
  const [hoveredIndicatorUid, setHoveredIndicatorUid] = useState<string | null>(null);
  const [hoveredIndicatorDot, setHoveredIndicatorDot] = useState<{
    x: number;
    y: number;
    color: string;
    label: string;
  } | null>(null);
  const hoveredTargetRef = useRef<
    { kind: 'indicator'; uid: string } | { kind: 'candle' } | null
  >(null);
  const lastCanvasTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const lastIndicatorTapRef = useRef<{ uid: string; time: number } | null>(null);
  const onOpenChartSettingsRef = useRef(onOpenChartSettings);
  onOpenChartSettingsRef.current = onOpenChartSettings;
  const chartSettingsRef = useRef(chartSettings);
  chartSettingsRef.current = chartSettings;
  const onUpdateChartSettingsRef = useRef(onUpdateChartSettings);
  onUpdateChartSettingsRef.current = onUpdateChartSettings;
  const smoothViewportRafRef = useRef<number | null>(null);
  const smoothViewportLastTsRef = useRef<number>(0);
  const smoothTimeTargetRef = useRef<{ from: number; to: number } | null>(null);
  const smoothPriceTargetRef = useRef<{
    side: 'left' | 'right';
    from: number;
    to: number;
    isLog: boolean;
  } | null>(null);
  const lastReadoutKeyRef = useRef<string>('');
  const freeVertPanRef = useRef<{
    startX: number;
    startY: number;
    lastY: number;
    unlocked: boolean;
    side: 'left' | 'right';
    paneH: number;
  } | null>(null);

  const fullBarsRef = useRef<OHLCVBar[]>([]);
  const replayActiveRef = useRef<boolean>(false);
  replayActiveRef.current = replayActive;
  const replayIndexRef = useRef<number>(0);
  replayIndexRef.current = replayIndex;
  const alertPriceLinesRef = useRef<ReturnType<ISeriesApi<SeriesType>['createPriceLine']>[]>([]);
  const pivotPriceLinesRef = useRef<ReturnType<ISeriesApi<SeriesType>['createPriceLine']>[]>([]);
  const paperPriceLinesRef = useRef<ReturnType<ISeriesApi<SeriesType>['createPriceLine']>[]>([]);
  const draggableLinesRef = useRef<
    Array<{
      kind: 'alert' | 'sl' | 'tp';
      id: string;
      price: number;
      side?: 'long' | 'short';
      entryPrice?: number;
      qty?: number;
      color: string;
      label: string;
      line: ReturnType<ISeriesApi<SeriesType>['createPriceLine']>;
    }>
  >([]);
  const dragLineMetaRef = useRef<{
    kind: 'alert' | 'sl' | 'tp';
    id: string;
    side?: 'long' | 'short';
    entryPrice?: number;
    qty?: number;
    color: string;
    label: string;
    price: number;
    y: number;
    line: ReturnType<ISeriesApi<SeriesType>['createPriceLine']>;
  } | null>(null);
  const lastAxisTapRef = useRef<number>(0);
  const longPressTimerRef = useRef<number | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const onCrosshairTimeChangeRef = useRef(onCrosshairTimeChange);
  onCrosshairTimeChangeRef.current = onCrosshairTimeChange;
  const liveIndicatorUpdatersRef = useRef<
    Array<(allBars: OHLCVBar[]) => { uid: string; label: string; value: string; color: string } | null>
  >([]);
  const lastIndUpdateMsRef = useRef<number>(0);
  const renderTickRafRef = useRef<number | null>(null);
  const viewportSyncBusRef = useRef<Set<() => void>>(new Set());
  const readoutRafRef = useRef<number | null>(null);
  const pendingReadoutRef = useRef<CrosshairReadout | null>(null);
  const isScalingAxisRef = useRef<boolean>(false);
  const isTouchActiveRef = useRef<boolean>(false);
  const pointerPanningRef = useRef<boolean>(false);
  const wheelActiveRef = useRef<boolean>(false);
  const wheelIdleTimerRef = useRef<number | null>(null);
  const pendingOlderBarsRef = useRef<OHLCVBar[] | null>(null);
  const pendingAxisResetRef = useRef<boolean>(false);
  const pendingAutoScaleOnRef = useRef<'left' | 'right' | null>(null);
  const syntheticTouchCancelRef = useRef<boolean>(false);
  const lastPaginationAttemptRef = useRef<number>(0);

  const isUserScrolling = () =>
    isTouchActiveRef.current || pointerPanningRef.current || wheelActiveRef.current;

  const flushPendingAutoScale = () => {
    const side = pendingAutoScaleOnRef.current;
    if (!side || isTouchActiveRef.current || isScalingAxisRef.current || pointerPanningRef.current) {
      return;
    }
    pendingAutoScaleOnRef.current = null;
    const chart = chartRef.current;
    if (!chart) return;
    try {
      const ps = chart.priceScale(side);
      if (!ps.options().autoScale) {
        ps.setAutoScale(true);
      }
    } catch {
      // Ignore disposed chart
    }
  };

  const scheduleFlushPendingAutoScale = () => {
    if (!pendingAutoScaleOnRef.current) return;
    window.setTimeout(flushPendingAutoScale, 0);
  };

  const safeSetAutoScale = (side: 'left' | 'right', on: boolean) => {
    const chart = chartRef.current;
    if (!chart) return;
    if (on && (isTouchActiveRef.current || isScalingAxisRef.current || pointerPanningRef.current)) {
      pendingAutoScaleOnRef.current = side;
      return;
    }
    if (!on && pendingAutoScaleOnRef.current === side) {
      pendingAutoScaleOnRef.current = null;
    }
    try {
      const ps = chart.priceScale(side);
      if (ps.options().autoScale !== on) {
        ps.setAutoScale(on);
      }
    } catch {
      // Ignore disposed chart
    }
  };

  const flushPendingOlderBars = () => {
    if (!pendingOlderBarsRef.current || isUserScrolling()) return;
    const olderFiltered = pendingOlderBarsRef.current;
    pendingOlderBarsRef.current = null;
    window.setTimeout(() => {
      if (isUserScrolling()) {
        pendingOlderBarsRef.current = olderFiltered;
        return;
      }
      const chart = chartRef.current;
      const currentRange = chart?.timeScale().getVisibleLogicalRange();
      if (currentRange) {
        preserveViewportRangeRef.current = {
          from: currentRange.from + olderFiltered.length,
          to: currentRange.to + olderFiltered.length,
        };
      }
      setBars((prev) => {
        const map = new Map<number, OHLCVBar>();
        for (const b of olderFiltered) map.set(b.time, b);
        for (const b of prev) map.set(b.time, b);
        return Array.from(map.values()).sort((a, b) => a.time - b.time);
      });
    }, 0);
  };
  const hasVisibleDrawingsRef = useRef<boolean>(false);
  hasVisibleDrawingsRef.current =
    Boolean(chartSettings.showSessions) ||
    Boolean(chartSettings.showVolumeProfile) ||
    Boolean(plannedBracket) ||
    paperTrades.some((t) => t.status === 'open' && t.symbol.toUpperCase() === pane.symbol.toUpperCase());
  const activeToolRef = useRef<DrawingTool>(activeTool);
  activeToolRef.current = activeTool;
  const lastSnapshotCmdRef = useRef<number | undefined>(snapshotCommand);
  const lastReplayNonceRef = useRef<number | undefined>(replayToggleNonce);

  const instrument = useMemo(
    () => getInstrumentBySymbol(pane.symbol),
    [pane.symbol, universeTick]
  );
  const instrumentRef = useRef(instrument);
  instrumentRef.current = instrument;
  const timeframeSec = useMemo(
    () => TIMEFRAMES.find((t) => t.value === pane.timeframe)?.seconds ?? 86400,
    [pane.timeframe]
  );

  const contractBadge = useMemo(() => {
    if (instrument.assetClass === 'crypto') {
      if (instrument.providerId === 'coinbase-spot' || instrument.exchange === 'COINBASE') {
        return 'SPOT · CB';
      }
      return 'PERP · HL';
    }
    return instrument.exchange;
  }, [instrument.assetClass, instrument.providerId, instrument.exchange]);

  // Resolve chart colors respecting custom chart settings independence
  const resolvedColors = useMemo(() => {
    const useCustom = chartSettings.useCustomChartColors;
    const chartBg = (useCustom && chartSettings.chartBgOverride) || themeTokens.chartBg;
    const isDefaultSeamlessBg =
      !useCustom &&
      (chartBg.toLowerCase() === LIGHT_THEME_PRESET.chartBg.toLowerCase() ||
        chartBg.toLowerCase() === DARK_THEME_PRESET.chartBg.toLowerCase());
    const bullish = (useCustom && chartSettings.bullishOverride) || themeTokens.bullishColor;
    const bearish = (useCustom && chartSettings.bearishOverride) || themeTokens.bearishColor;
    return {
      chartBg,
      effectiveCanvasBg: isDefaultSeamlessBg ? 'transparent' : chartBg,
      bullish,
      bearish,
      candleBodyVisible: chartSettings.candleBodyVisible !== false,
      candleBorderVisible: chartSettings.candleBorderVisible !== false,
      candleWickVisible: chartSettings.candleWickVisible !== false,
      borderUp: chartSettings.candleBorderUpColor || bullish,
      borderDown: chartSettings.candleBorderDownColor || bearish,
      wickUp: chartSettings.candleWickUpColor || bullish,
      wickDown: chartSettings.candleWickDownColor || bearish,
      gridline: (useCustom && chartSettings.gridlineOverride) || themeTokens.gridlineColor,
      crosshair: (useCustom && chartSettings.crosshairOverride) || themeTokens.crosshairColor,
      priceLine: (useCustom && chartSettings.priceLineOverride) || themeTokens.accentColor,
      textPrimary: themeTokens.textPrimary,
      textSecondary: themeTokens.textSecondary,
      borderColor: themeTokens.borderColor,
      volumeUp: hexToRgba(
        (useCustom && chartSettings.bullishOverride) || themeTokens.volumeUpColor,
        0.28
      ),
      volumeDown: hexToRgba(
        (useCustom && chartSettings.bearishOverride) || themeTokens.volumeDownColor,
        0.28
      ),
      accent: themeTokens.accentColor,
    };
  }, [themeTokens, chartSettings]);

  const barsRef = useRef<OHLCVBar[]>([]);
  barsRef.current = bars;
  const hasLoadedBars = bars.length > 0;
  const precisionRef = useRef<number>(instrument.precision);
  precisionRef.current = instrument.precision;
  const paginatingRef = useRef<boolean>(false);
  const hasMoreRef = useRef<boolean>(true);
  hasMoreRef.current = hasMoreHistory;
  const preserveViewportRangeRef = useRef<{ from: number; to: number } | null>(null);
  const lastFramedSeriesKeyRef = useRef<string>('');
  const hoveredTimeRef = useRef<number | null>(null);
  const lastParentNotifyRef = useRef<number>(0);
  const onBarsLoadedRef = useRef(onBarsLoaded);
  onBarsLoadedRef.current = onBarsLoaded;
  const providerNameRef = useRef(providerName);
  providerNameRef.current = providerName;
  const activeQueryRef = useRef({ symbol: pane.symbol, timeframe: pane.timeframe });
  activeQueryRef.current = { symbol: pane.symbol, timeframe: pane.timeframe };

  const indicatorSeriesLookupRef = useRef<
    Map<string, { label: string; color: string; series: ISeriesApi<SeriesType> }>
  >(new Map());
  const seriesToIndicatorUidRef = useRef<Map<ISeriesApi<SeriesType>, string>>(new Map());
  const onOpenIndicatorSettingsRef = useRef(onOpenIndicatorSettings);
  onOpenIndicatorSettingsRef.current = onOpenIndicatorSettings;

  // Re-resolve instrument metadata (precision, tickSize, name) once provider catalog loads
  useEffect(() => {
    return marketAdapter.onUniverseUpdate(() => {
      setUniverseTick((t) => t + 1);
    });
  }, []);

  // Subscribe to active provider real-time stream connection status
  useEffect(() => {
    setWsStatus(marketAdapter.getConnectionStatusForSymbol(pane.symbol));
    return marketAdapter.onConnectionStatusChangeForSymbol(pane.symbol, setWsStatus);
  }, [pane.symbol, universeTick]);

  // 1. Fetch historical OHLCV data whenever symbol or timeframe changes
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setBars([]);
    setReplayActive(false);
    setReplayPlaying(false);
    fullBarsRef.current = [];
    setMarketStatus(undefined);
    setLastMarketTime(undefined);
    setDataSource('historical');
    hoveredTimeRef.current = null;
    preserveViewportRangeRef.current = null;
    lastFramedSeriesKeyRef.current = '';
    paginatingRef.current = false;

    let autoRetryTimer: number | null = null;
    marketAdapter
      .getHistoricalOHLCV(pane.symbol, pane.timeframe, {
        count: 750,
        forceRefresh: retryNonce > 0,
      })
      .then((res) => {
        if (cancelled) return;
        if (res.bars.length === 0 && retryNonce === 0) {
          autoRetryTimer = window.setTimeout(() => {
            if (!cancelled) setRetryNonce((n) => n + 1);
          }, 700);
          return;
        }
        setBars(res.bars);
        setDataSource(res.source);
        setProviderId(res.providerId);
        setProviderName(res.providerName);
        setMarketStatus(res.marketStatus);
        setLastMarketTime(res.lastMarketTime);
        setHasMoreHistory(Boolean(res.hasMoreHistory));
        setLoading(false);
        onBarsLoadedRef.current?.(
          pane.id,
          res.bars,
          res.source,
          res.providerName,
          res.marketStatus
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load market series.');
        setLoading(false);
      });

    return () => {
      cancelled = true;
      if (autoRetryTimer !== null) window.clearTimeout(autoRetryTimer);
    };
  }, [pane.symbol, pane.timeframe, retryNonce]);

  // 2. Initialize Lightweight Charts instance once per pane mount
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      width: el.clientWidth || 600,
      height: el.clientHeight || 400,
      layout: {
        background: {
          type: ColorType.Solid,
          color: resolvedColors.effectiveCanvasBg,
        },
        textColor: resolvedColors.textPrimary,
        fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
        fontSize: 12,
        attributionLogo: false,
        panes: {
          separatorColor: resolvedColors.borderColor,
          separatorHoverColor: resolvedColors.accent,
          enableResize: true,
        },
      },
      grid: {
        vertLines: {
          color: resolvedColors.gridline,
          style: LineStyle.Dotted,
          visible: chartSettings.showVerticalGrid,
        },
        horzLines: {
          color: resolvedColors.gridline,
          style: LineStyle.Dotted,
          visible: chartSettings.showHorizontalGrid,
        },
      },
      crosshair: {
        mode:
          activeTool === 'crosshair' || activeTool === 'cursor'
            ? CrosshairMode.Normal
            : CrosshairMode.Magnet,
        vertLine: {
          color: resolvedColors.crosshair,
          width: 1,
          style: LineStyle.Dotted,
          labelBackgroundColor: '#1c1917',
        },
        horzLine: {
          color: resolvedColors.crosshair,
          width: 1,
          style: LineStyle.Dotted,
          labelBackgroundColor: '#1c1917',
        },
      },
      rightPriceScale: {
        visible: chartSettings.priceScalePosition === 'right',
        borderVisible: true,
        borderColor: resolvedColors.borderColor,
        autoScale: true,
        scaleMargins: { top: 0.12, bottom: 0.18 },
      },
      leftPriceScale: {
        visible: chartSettings.priceScalePosition === 'left',
        borderColor: resolvedColors.borderColor,
        autoScale: true,
        scaleMargins: { top: 0.12, bottom: 0.18 },
      },
      timeScale: {
        borderColor: resolvedColors.borderColor,
        timeVisible: !['1D', '2D', '3D', '4D', '5D', '1W', '2W', '1M', '3M', '6M', '12M'].includes(pane.timeframe),
        secondsVisible: chartSettings.showTimeScaleSeconds,
        rightOffset: compactMobile ? 30 : 45,
        barSpacing: compactMobile ? 6.5 : 8.5,
        minBarSpacing: 0.8,
        maxBarSpacing: 90,
        fixLeftEdge: false,
        fixRightEdge: false,
      },
      kineticScroll: {
        touch: true,
        mouse: true,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: {
          time: true,
          price: true,
        },
        axisDoubleClickReset: {
          time: true,
          price: false,
        },
        mouseWheel: true,
        pinch: true,
      },
    });

    chartRef.current = chart;

    const scheduleRenderTick = (force = false) => {
      if (viewportSyncBusRef.current.size > 0) {
        viewportSyncBusRef.current.forEach((fn) => fn());
      }
      if (!force && !hasVisibleDrawingsRef.current) return;
      if (renderTickRafRef.current !== null) return;
      renderTickRafRef.current = window.requestAnimationFrame(() => {
        renderTickRafRef.current = null;
        setRenderTick((t) => (t + 1) % 100000);
      });
    };

    const scheduleReadout = (next: CrosshairReadout) => {
      pendingReadoutRef.current = next;
      if (readoutRafRef.current !== null) return;
      readoutRafRef.current = window.requestAnimationFrame(() => {
        readoutRafRef.current = null;
        if (pendingReadoutRef.current) {
          setReadout(pendingReadoutRef.current);
          pendingReadoutRef.current = null;
        }
      });
    };

    const handleVisibleChange = () => {
      scheduleRenderTick(false);
      const range = chart.timeScale().getVisibleLogicalRange();
      const currentBars = barsRef.current;
      if (
        range &&
        range.from < 10 &&
        hasMoreRef.current &&
        !paginatingRef.current &&
        currentBars.length > 0 &&
        Date.now() - lastPaginationAttemptRef.current > 2000
      ) {
        lastPaginationAttemptRef.current = Date.now();
        paginatingRef.current = true;
        setIsPaginating(true);
        const oldestTime = currentBars[0].time;
        const { symbol, timeframe } = activeQueryRef.current;

        marketAdapter
          .getHistoricalOHLCV(symbol, timeframe, {
            count: 500,
            endTimeSec: oldestTime - 1,
          })
          .then((older) => {
            if (
              activeQueryRef.current.symbol !== symbol ||
              activeQueryRef.current.timeframe !== timeframe
            ) {
              return;
            }
            const olderFiltered = older.bars.filter((b) => b.time < oldestTime);
            if (olderFiltered.length === 0) {
              setHasMoreHistory(false);
              return;
            }
            setHasMoreHistory(Boolean(older.hasMoreHistory));
            if (isUserScrolling()) {
              pendingOlderBarsRef.current = olderFiltered;
            } else {
              const currentRange = chart.timeScale().getVisibleLogicalRange();
              if (currentRange) {
                preserveViewportRangeRef.current = {
                  from: currentRange.from + olderFiltered.length,
                  to: currentRange.to + olderFiltered.length,
                };
              }
              setBars((prev) => {
                const map = new Map<number, OHLCVBar>();
                for (const b of olderFiltered) map.set(b.time, b);
                for (const b of prev) map.set(b.time, b);
                return Array.from(map.values()).sort((a, b) => a.time - b.time);
              });
            }
          })
          .catch(() => {
            // Keep current bars on transient pagination error & cool down 8s
            lastPaginationAttemptRef.current = Date.now() + 8000;
          })
          .finally(() => {
            paginatingRef.current = false;
            setIsPaginating(false);
          });
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleVisibleChange);

    const handleCrosshair = (param: Parameters<Parameters<IChartApi['subscribeCrosshairMove']>[0]>[0]) => {
      // Skip React readout re-renders during active pan, zoom, or axis scaling to keep 60-120fps butter-smooth
      if (pointerPanningRef.current || wheelActiveRef.current || isScalingAxisRef.current) {
        return;
      }
      const currentBars = barsRef.current;
      if (currentBars.length === 0) return;

      let targetBar = currentBars[currentBars.length - 1];
      let prevBar = currentBars.length > 1 ? currentBars[currentBars.length - 2] : targetBar;
      let isHoveringCandle = false;

      if (param.point !== undefined && param.time !== undefined) {
        const tNum = Number(param.time);
        const idx = findBarIndexByTime(currentBars, tNum);
        if (idx !== -1) {
          targetBar = currentBars[idx];
          prevBar = idx > 0 ? currentBars[idx - 1] : targetBar;
          isHoveringCandle = true;
        }
      }

      hoveredTimeRef.current = isHoveringCandle ? targetBar.time : null;
      if (isHoveringCandle && param.point !== undefined) {
        onCrosshairTimeChangeRef.current?.(pane.id, targetBar.time);
      } else if (param.point === undefined) {
        onCrosshairTimeChangeRef.current?.(pane.id, null);
      }

      const change = targetBar.close - prevBar.close;
      const changePercent = prevBar.close !== 0 ? (change / prevBar.close) * 100 : 0;

      const indVals: { uid: string; label: string; value: string; color: string }[] = [];
      indicatorSeriesLookupRef.current.forEach((meta, uid) => {
        const val = param.seriesData?.get(meta.series) as { value?: number } | undefined;
        if (val && typeof val.value === 'number') {
          indVals.push({
            uid,
            label: meta.label,
            value: val.value.toFixed(precisionRef.current > 2 ? precisionRef.current : 2),
            color: meta.color,
          });
        }
      });

      // Detect hovered indicator line or hovered candle for visual hover dot & double-click settings
      if (param.point !== undefined && activeToolRef.current === 'cursor') {
        const hoveredIndUid = param.hoveredSeries
          ? seriesToIndicatorUidRef.current.get(param.hoveredSeries as ISeriesApi<SeriesType>)
          : undefined;
        if (hoveredIndUid && param.hoveredSeries) {
          hoveredTargetRef.current = { kind: 'indicator', uid: hoveredIndUid };
          setHoveredIndicatorUid((prev) => (prev === hoveredIndUid ? prev : hoveredIndUid));
          const meta = indicatorSeriesLookupRef.current.get(hoveredIndUid);
          const rawVal = param.seriesData?.get(param.hoveredSeries) as
            | { value?: number }
            | undefined;
          let dotY: number | null = param.point.y;
          if (rawVal && typeof rawVal.value === 'number') {
            try {
              const c = (param.hoveredSeries as ISeriesApi<SeriesType>).priceToCoordinate(
                rawVal.value
              );
              if (c !== null && Number.isFinite(c)) dotY = Number(c);
            } catch {
              dotY = param.point.y;
            }
          }
          let leftW = 0;
          try {
            leftW = chart.priceScale('left').width();
          } catch {
            leftW = 0;
          }
          setHoveredIndicatorDot({
            x: leftW + param.point.x,
            y: dotY ?? param.point.y,
            color: meta?.color || 'var(--accent-primary)',
            label: meta?.label || 'Indicator',
          });
        } else {
          setHoveredIndicatorUid((prev) => (prev !== null ? null : prev));
          setHoveredIndicatorDot((prev) => (prev !== null ? null : prev));
          let onCandle = param.hoveredSeries === mainSeriesRef.current;
          if (!onCandle && isHoveringCandle && mainSeriesRef.current) {
            try {
              const yHi = mainSeriesRef.current.priceToCoordinate(targetBar.high);
              const yLo = mainSeriesRef.current.priceToCoordinate(targetBar.low);
              if (yHi !== null && yLo !== null) {
                const topY = Math.min(Number(yHi), Number(yLo)) - 12;
                const botY = Math.max(Number(yHi), Number(yLo)) + 12;
                if (param.point.y >= topY && param.point.y <= botY) {
                  onCandle = true;
                }
              }
            } catch {
              // ignore
            }
          }
          hoveredTargetRef.current = onCandle ? { kind: 'candle' } : null;
        }
      } else if (param.point === undefined) {
        hoveredTargetRef.current = null;
        setHoveredIndicatorUid((prev) => (prev !== null ? null : prev));
        setHoveredIndicatorDot((prev) => (prev !== null ? null : prev));
      }

      const readoutKey = `${targetBar.time}:${targetBar.close}:${indVals.map((v) => v.value).join(',')}`;
      if (readoutKey === lastReadoutKeyRef.current) return;
      lastReadoutKeyRef.current = readoutKey;

      scheduleReadout({
        time: targetBar.time,
        open: targetBar.open,
        high: targetBar.high,
        low: targetBar.low,
        close: targetBar.close,
        volume: targetBar.volume,
        change,
        changePercent,
        indicatorValues: indVals,
      });
    };

    chart.subscribeCrosshairMove(handleCrosshair);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 10 && height > 10) {
          chart.resize(Math.floor(width), Math.floor(height));
          scheduleRenderTick(true);
        }
      }
    });
    ro.observe(el);

    return () => {
      if (renderTickRafRef.current !== null) {
        window.cancelAnimationFrame(renderTickRafRef.current);
        renderTickRafRef.current = null;
      }
      if (readoutRafRef.current !== null) {
        window.cancelAnimationFrame(readoutRafRef.current);
        readoutRafRef.current = null;
      }
      if (wheelIdleTimerRef.current !== null) {
        window.clearTimeout(wheelIdleTimerRef.current);
        wheelIdleTimerRef.current = null;
      }
      ro.disconnect();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleVisibleChange);
      chart.unsubscribeCrosshairMove(handleCrosshair);
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      volumeSeriesRef.current = null;
      extraSeriesRef.current = [];
    };
  }, []);

  // 3a. Apply live theme & grid colors without touching timeScale/priceScale options
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    chart.applyOptions({
      layout: {
        background: {
          type: ColorType.Solid,
          color: resolvedColors.effectiveCanvasBg,
        },
        textColor: resolvedColors.textPrimary,
        attributionLogo: false,
        panes: {
          separatorColor: resolvedColors.borderColor,
          separatorHoverColor: resolvedColors.accent,
        },
      },
      grid: {
        vertLines: {
          color: resolvedColors.gridline,
          style: LineStyle.Dotted,
          visible: chartSettings.showVerticalGrid,
        },
        horzLines: {
          color: resolvedColors.gridline,
          style: LineStyle.Dotted,
          visible: chartSettings.showHorizontalGrid,
        },
      },
      crosshair: {
        vertLine: {
          color: resolvedColors.crosshair,
          style: LineStyle.Dotted,
          labelBackgroundColor: '#1c1917',
        },
        horzLine: {
          color: resolvedColors.crosshair,
          style: LineStyle.Dotted,
          labelBackgroundColor: '#1c1917',
        },
      },
    });
  }, [
    resolvedColors.chartBg,
    resolvedColors.effectiveCanvasBg,
    resolvedColors.textSecondary,
    resolvedColors.borderColor,
    resolvedColors.accent,
    resolvedColors.gridline,
    resolvedColors.crosshair,
    resolvedColors.textPrimary,
    chartSettings.useCustomChartColors,
    chartSettings.showVerticalGrid,
    chartSettings.showHorizontalGrid,
  ]);

  // 3b. Apply price scale options only when position, border color, mode, or inversion actually change
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const psMode =
      chartSettings.priceScaleMode === 'logarithmic'
        ? PriceScaleMode.Logarithmic
        : chartSettings.priceScaleMode === 'percentage'
          ? PriceScaleMode.Percentage
          : chartSettings.priceScaleMode === 'indexed-to-100'
            ? PriceScaleMode.IndexedTo100
            : PriceScaleMode.Normal;

    const invertScale = Boolean(chartSettings.invertScale);

    chart.applyOptions({
      rightPriceScale: {
        visible: chartSettings.priceScalePosition === 'right',
        borderColor: resolvedColors.borderColor,
        mode: psMode,
        invertScale,
        scaleMargins: {
          top: floatingTopBar ? 0.17 : 0.08,
          bottom: 0.08,
        },
      },
      leftPriceScale: {
        visible: chartSettings.priceScalePosition === 'left',
        borderColor: resolvedColors.borderColor,
        mode: psMode,
        invertScale,
        scaleMargins: {
          top: floatingTopBar ? 0.17 : 0.08,
          bottom: 0.08,
        },
      },
    });
  }, [
    chartSettings.priceScaleMode,
    chartSettings.priceScalePosition,
    chartSettings.invertScale,
    resolvedColors.borderColor,
    floatingTopBar,
  ]);

  // 3b2. Live real-time candle body, border, and wick styling updates without recreating chart
  useEffect(() => {
    const series = mainSeriesRef.current;
    if (!series) return;
    if (
      pane.chartType === 'candlestick' ||
      pane.chartType === 'heikin-ashi' ||
      pane.chartType === 'renko'
    ) {
      series.applyOptions({
        upColor: resolvedColors.candleBodyVisible ? resolvedColors.bullish : 'transparent',
        downColor: resolvedColors.candleBodyVisible ? resolvedColors.bearish : 'transparent',
        borderVisible: resolvedColors.candleBorderVisible,
        borderUpColor: resolvedColors.borderUp,
        borderDownColor: resolvedColors.borderDown,
        wickVisible: resolvedColors.candleWickVisible,
        wickUpColor: resolvedColors.wickUp,
        wickDownColor: resolvedColors.wickDown,
      });
    } else if (pane.chartType === 'hollow-candlestick') {
      series.applyOptions({
        upColor: 'transparent',
        downColor: resolvedColors.candleBodyVisible ? resolvedColors.bearish : 'transparent',
        borderVisible: resolvedColors.candleBorderVisible,
        borderUpColor: resolvedColors.borderUp,
        borderDownColor: resolvedColors.borderDown,
        wickVisible: resolvedColors.candleWickVisible,
        wickUpColor: resolvedColors.wickUp,
        wickDownColor: resolvedColors.wickDown,
      });
    }
  }, [
    pane.chartType,
    resolvedColors.bullish,
    resolvedColors.bearish,
    resolvedColors.candleBodyVisible,
    resolvedColors.candleBorderVisible,
    resolvedColors.candleWickVisible,
    resolvedColors.borderUp,
    resolvedColors.borderDown,
    resolvedColors.wickUp,
    resolvedColors.wickDown,
  ]);

  // 3c. Apply timeScale & localization formatters only when timeframe, timezone, seconds, or border change
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    const tz = chartSettings.timezone || 'local';
    const isDailyOrHigher = [
      '1D',
      '2D',
      '3D',
      '4D',
      '5D',
      '1W',
      '2W',
      '1M',
      '3M',
      '6M',
      '12M',
    ].includes(pane.timeframe);
    const savedRange = chart.timeScale().getVisibleLogicalRange();

    chart.applyOptions({
      localization: {
        timeFormatter: (time: Time) => {
          const t = typeof time === 'number' ? time : Number(time);
          if (!Number.isFinite(t)) return '';
          if (isDailyOrHigher) {
            const d = new Date(t * 1000);
            const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            const yr = tz === 'utc' ? d.getUTCFullYear() : d.getFullYear();
            const mo = tz === 'utc' ? d.getUTCMonth() : d.getMonth();
            const day = tz === 'utc' ? d.getUTCDate() : d.getDate();
            return `${months[mo]} ${day}, ${yr}`;
          }
          return formatChartTime(t, true, tz);
        },
      },
      timeScale: {
        borderColor: resolvedColors.borderColor,
        timeVisible: !isDailyOrHigher,
        secondsVisible: chartSettings.showTimeScaleSeconds,
        tickMarkFormatter: (time: Time) => {
          const t = typeof time === 'number' ? time : Number(time);
          if (!Number.isFinite(t)) return '';
          const d = new Date(t * 1000);
          const pad = (n: number) => String(n).padStart(2, '0');
          const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          const hr = tz === 'utc' ? d.getUTCHours() : d.getHours();
          const min = tz === 'utc' ? d.getUTCMinutes() : d.getMinutes();
          const day = tz === 'utc' ? d.getUTCDate() : d.getDate();
          const mo = tz === 'utc' ? d.getUTCMonth() : d.getMonth();
          if (isDailyOrHigher) {
            return `${months[mo]} ${day}`;
          }
          return `${pad(hr)}:${pad(min)}`;
        },
      },
    });

    if (savedRange) {
      const nextRange = chart.timeScale().getVisibleLogicalRange();
      if (
        nextRange &&
        (Math.abs(nextRange.from - savedRange.from) > 1e-4 ||
          Math.abs(nextRange.to - savedRange.to) > 1e-4)
      ) {
        chart.timeScale().setVisibleLogicalRange(savedRange);
      }
    }
  }, [
    pane.timeframe,
    chartSettings.timezone,
    chartSettings.showTimeScaleSeconds,
    resolvedColors.borderColor,
  ]);

  // 3d. Dedicated crosshair.mode sync so selecting tools never touches layout, timeScale, or priceScale
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const savedRange = chart.timeScale().getVisibleLogicalRange();
    chart.applyOptions({
      crosshair: {
        mode:
          activeTool === 'crosshair' || activeTool === 'cursor'
            ? CrosshairMode.Normal
            : CrosshairMode.Magnet,
      },
    });
    if (savedRange) {
      const nextRange = chart.timeScale().getVisibleLogicalRange();
      if (
        nextRange &&
        (Math.abs(nextRange.from - savedRange.from) > 1e-4 ||
          Math.abs(nextRange.to - savedRange.to) > 1e-4)
      ) {
        chart.timeScale().setVisibleLogicalRange(savedRange);
      }
    }
  }, [activeTool]);

  // Dedicated autoScale sync so tool/theme changes never overwrite user vertical scale mid-gesture
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const side = chartSettings.priceScalePosition === 'left' ? 'left' : 'right';
    safeSetAutoScale(side, chartSettings.autoScale);
  }, [chartSettings.autoScale, chartSettings.priceScalePosition]);

  // Smooth 60-120fps damped viewport interpolation helpers for wheel zoom, horizontal pan & price scale
  const cancelSmoothViewport = useCallback(() => {
    if (smoothViewportRafRef.current !== null) {
      window.cancelAnimationFrame(smoothViewportRafRef.current);
      smoothViewportRafRef.current = null;
    }
    smoothTimeTargetRef.current = null;
    smoothPriceTargetRef.current = null;
  }, []);

  const startSmoothViewportLoop = useCallback(() => {
    if (smoothViewportRafRef.current !== null) return;
    smoothViewportLastTsRef.current = performance.now();

    const step = (now: number) => {
      const chart = chartRef.current;
      if (!chart) {
        smoothViewportRafRef.current = null;
        smoothTimeTargetRef.current = null;
        smoothPriceTargetRef.current = null;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.004, (now - smoothViewportLastTsRef.current) / 1000));
      smoothViewportLastTsRef.current = now;
      // Frame-rate independent exponential smoothing (silky & snappy at 60/120/144Hz)
      const alpha = 1 - Math.exp(-dt * 20);
      let keepRunning = false;
      let mutated = false;

      const tTarget = smoothTimeTargetRef.current;
      if (tTarget) {
        try {
          const ts = chart.timeScale();
          const cur = ts.getVisibleLogicalRange();
          if (cur) {
            const dFrom = tTarget.from - cur.from;
            const dTo = tTarget.to - cur.to;
            if (Math.abs(dFrom) < 0.004 && Math.abs(dTo) < 0.004) {
              ts.setVisibleLogicalRange(tTarget);
              smoothTimeTargetRef.current = null;
              mutated = true;
            } else {
              ts.setVisibleLogicalRange({
                from: cur.from + dFrom * alpha,
                to: cur.to + dTo * alpha,
              });
              keepRunning = true;
              mutated = true;
            }
          } else {
            smoothTimeTargetRef.current = null;
          }
        } catch {
          smoothTimeTargetRef.current = null;
        }
      }

      const pTarget = smoothPriceTargetRef.current;
      if (pTarget) {
        try {
          const ps = chart.priceScale(pTarget.side);
          const cur = ps.getVisibleRange();
          if (cur && Number.isFinite(cur.from) && Number.isFinite(cur.to)) {
            const targetSpan = Math.max(1e-9, Math.abs(pTarget.to - pTarget.from));
            if (
              Math.abs(pTarget.from - cur.from) < targetSpan * 0.0008 &&
              Math.abs(pTarget.to - cur.to) < targetSpan * 0.0008
            ) {
              ps.setVisibleRange({ from: pTarget.from, to: pTarget.to });
              smoothPriceTargetRef.current = null;
              mutated = true;
            } else if (
              pTarget.isLog &&
              cur.from > 0 &&
              cur.to > 0 &&
              pTarget.from > 0 &&
              pTarget.to > 0
            ) {
              const nextFrom = Math.exp(
                Math.log(cur.from) + (Math.log(pTarget.from) - Math.log(cur.from)) * alpha
              );
              const nextTo = Math.exp(
                Math.log(cur.to) + (Math.log(pTarget.to) - Math.log(cur.to)) * alpha
              );
              ps.setVisibleRange({ from: nextFrom, to: nextTo });
              keepRunning = true;
              mutated = true;
            } else {
              ps.setVisibleRange({
                from: cur.from + (pTarget.from - cur.from) * alpha,
                to: cur.to + (pTarget.to - cur.to) * alpha,
              });
              keepRunning = true;
              mutated = true;
            }
          } else {
            smoothPriceTargetRef.current = null;
          }
        } catch {
          smoothPriceTargetRef.current = null;
        }
      }

      if (mutated) {
        if (viewportSyncBusRef.current.size > 0) {
          viewportSyncBusRef.current.forEach((fn) => fn());
        }
        if (hasVisibleDrawingsRef.current && renderTickRafRef.current === null) {
          renderTickRafRef.current = window.requestAnimationFrame(() => {
            renderTickRafRef.current = null;
            setRenderTick((t) => (t + 1) % 100000);
          });
        }
      }

      if (keepRunning) {
        smoothViewportRafRef.current = window.requestAnimationFrame(step);
      } else {
        smoothViewportRafRef.current = null;
      }
    };

    smoothViewportRafRef.current = window.requestAnimationFrame(step);
  }, []);

  // Capture-phase smooth wheel controller for price-scale zoom, cursor-anchored time zoom, and horizontal pan
  useEffect(() => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return;

    const markWheelActive = () => {
      wheelActiveRef.current = true;
      if (wheelIdleTimerRef.current !== null) {
        window.clearTimeout(wheelIdleTimerRef.current);
      }
      wheelIdleTimerRef.current = window.setTimeout(() => {
        wheelIdleTimerRef.current = null;
        wheelActiveRef.current = false;
        flushPendingOlderBars();
      }, 200);
    };

    const normalizeWheelDelta = (val: number, mode: number) =>
      mode === 1 ? val * 18 : mode === 2 ? val * 120 : val;

    const handleSmoothWheel = (e: WheelEvent) => {
      const chart = chartRef.current;
      const series = mainSeriesRef.current;
      if (!chart || !series) return;

      const settings = chartSettingsRef.current;
      const side = settings.priceScalePosition === 'left' ? 'left' : 'right';
      let inPriceScale = false;
      let paneW = 0;
      let paneH = 0;
      let leftW = 0;
      let relX = 0;
      let relY = 0;

      try {
        const rect = wrap.getBoundingClientRect();
        relX = e.clientX - rect.left;
        relY = e.clientY - rect.top;
        const sz = chart.paneSize(0);
        paneW = sz.width;
        paneH = sz.height;
        leftW = chart.priceScale('left').width();
        const rightW = chart.priceScale('right').width();
        if (relY >= 0 && relY <= sz.height) {
          if (side === 'left') {
            inPriceScale = leftW > 0 && relX >= 0 && relX <= leftW + 4;
          } else {
            inPriceScale = rightW > 0 && relX >= leftW + sz.width - 4;
          }
        }
      } catch {
        return;
      }

      if (paneW <= 0 || paneH <= 0) return;

      e.preventDefault();
      e.stopPropagation();
      markWheelActive();

      const rawDeltaY = normalizeWheelDelta(e.deltaY, e.deltaMode);
      const rawDeltaX = normalizeWheelDelta(e.deltaX, e.deltaMode);

      // 1. Cursor over Price Scale -> Smooth Vertical Price Zoom
      if (inPriceScale) {
        const clampedDelta = Math.max(-180, Math.min(180, rawDeltaY));
        if (Math.abs(clampedDelta) < 0.01) return;

        try {
          const ps = chart.priceScale(side);
          let baseRange =
            smoothPriceTargetRef.current && smoothPriceTargetRef.current.side === side
              ? { from: smoothPriceTargetRef.current.from, to: smoothPriceTargetRef.current.to }
              : ps.getVisibleRange();

          if (!baseRange) {
            const topP = series.coordinateToPrice(0);
            const botP = series.coordinateToPrice(paneH);
            if (
              topP !== null &&
              botP !== null &&
              Number.isFinite(topP) &&
              Number.isFinite(botP) &&
              topP !== botP
            ) {
              baseRange = {
                from: Math.min(Number(topP), Number(botP)),
                to: Math.max(Number(topP), Number(botP)),
              };
            }
          }
          if (!baseRange || !Number.isFinite(baseRange.from) || !Number.isFinite(baseRange.to)) {
            return;
          }

          const scaleFactor = Math.exp(clampedDelta * 0.0018);
          const isLog =
            settings.priceScaleMode === 'logarithmic' && baseRange.from > 0 && baseRange.to > 0;
          let nextFrom: number;
          let nextTo: number;

          if (isLog) {
            const logFrom = Math.log(baseRange.from);
            const logTo = Math.log(baseRange.to);
            const logMid = (logFrom + logTo) / 2;
            const halfLog = Math.max(
              1e-5,
              Math.min(10, ((logTo - logFrom) / 2) * scaleFactor)
            );
            nextFrom = Math.exp(logMid - halfLog);
            nextTo = Math.exp(logMid + halfLog);
          } else {
            const mid = (baseRange.from + baseRange.to) / 2;
            const tick = instrumentRef.current?.tickSize || 0.01;
            const minHalf = Math.max(tick * 2, Math.abs(mid) * 1e-6);
            const maxHalf = Math.max(Math.abs(mid) * 50, 1e7);
            const half = Math.max(
              minHalf,
              Math.min(maxHalf, ((baseRange.to - baseRange.from) / 2) * scaleFactor)
            );
            nextFrom = mid - half;
            nextTo = mid + half;
          }

          if (!Number.isFinite(nextFrom) || !Number.isFinite(nextTo) || nextTo <= nextFrom) {
            return;
          }

          ps.setAutoScale(false);
          if (settings.autoScale !== false) {
            onUpdateChartSettingsRef.current?.({ autoScale: false });
          }

          smoothPriceTargetRef.current = { side, from: nextFrom, to: nextTo, isLog };
          startSmoothViewportLoop();
        } catch {
          // Ignore transient chart disposal errors
        }
        return;
      }

      // 2. Cursor over Chart / Time Scale -> Smooth Horizontal Pan OR Cursor-Anchored Zoom
      try {
        const ts = chart.timeScale();
        const base = smoothTimeTargetRef.current ?? ts.getVisibleLogicalRange();
        if (!base) return;
        const currentSpan = Math.max(2, base.to - base.from);

        const isHorizontalPan =
          Math.abs(rawDeltaX) > Math.abs(rawDeltaY) ||
          (e.shiftKey && Math.abs(rawDeltaY) > 0.01);

        if (isHorizontalPan) {
          const panPx =
            e.shiftKey && Math.abs(rawDeltaY) > Math.abs(rawDeltaX) ? rawDeltaY : rawDeltaX;
          const clampedPan = Math.max(-420, Math.min(420, panPx));
          if (Math.abs(clampedPan) < 0.05) return;
          const barsShift = (clampedPan / Math.max(1, paneW)) * currentSpan;
          const totalBars = Math.max(barsRef.current.length, 20);
          const minFrom = -Math.max(40, currentSpan * 0.5);
          const maxTo = totalBars + Math.max(80, currentSpan * 0.85);
          let nextFrom = base.from + barsShift;
          let nextTo = base.to + barsShift;
          if (nextFrom < minFrom) {
            const diff = minFrom - nextFrom;
            nextFrom += diff;
            nextTo += diff;
          } else if (nextTo > maxTo) {
            const diff = nextTo - maxTo;
            nextFrom -= diff;
            nextTo -= diff;
          }
          smoothTimeTargetRef.current = { from: nextFrom, to: nextTo };
          startSmoothViewportLoop();
          return;
        }

        // Smooth cursor-anchored zoom in / out
        const clampedDeltaY = Math.max(-200, Math.min(200, rawDeltaY));
        if (Math.abs(clampedDeltaY) < 0.01) return;

        const anchorRatio =
          relY <= paneH && relX >= leftW && relX <= leftW + paneW
            ? Math.max(0, Math.min(1, (relX - leftW) / paneW))
            : 0.5;
        const anchorLogical = base.from + currentSpan * anchorRatio;
        const zoomFactor = Math.exp(clampedDeltaY * 0.00165);
        const minBars = Math.max(6, paneW / 90);
        const maxBars = Math.max(
          minBars + 10,
          Math.min(Math.max(barsRef.current.length + 140, 480), paneW / 0.8)
        );
        const nextSpan = Math.max(minBars, Math.min(maxBars, currentSpan * zoomFactor));

        smoothTimeTargetRef.current = {
          from: anchorLogical - nextSpan * anchorRatio,
          to: anchorLogical + nextSpan * (1 - anchorRatio),
        };
        startSmoothViewportLoop();
      } catch {
        // Ignore transient chart errors
      }
    };

    wrap.addEventListener('wheel', handleSmoothWheel, { passive: false, capture: true });
    return () => {
      wrap.removeEventListener('wheel', handleSmoothWheel, { capture: true });
      cancelSmoothViewport();
    };
  }, [cancelSmoothViewport, startSmoothViewportLoop]);

  // 4. Rebuild series & indicator panes when bars, chartType, indicators, or comparisons change
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || bars.length === 0) return;

    let cancelled = false;

    const rebuildSeries = async () => {
      // Save current logical range if rebuilding the same symbol/timeframe (e.g. indicator/precision update)
      const seriesKey = `${pane.symbol}:${pane.timeframe}`;
      const existingRange =
        !preserveViewportRangeRef.current && lastFramedSeriesKeyRef.current === seriesKey
          ? chart.timeScale().getVisibleLogicalRange()
          : null;

      // Remove existing series safely
      const allOld: ISeriesApi<SeriesType>[] = [];
      if (mainSeriesRef.current) allOld.push(mainSeriesRef.current);
      if (volumeSeriesRef.current) allOld.push(volumeSeriesRef.current);
      allOld.push(...extraSeriesRef.current);

      for (const s of allOld) {
        try {
          chart.removeSeries(s);
        } catch {
          // Already removed
        }
      }

      // Remove extra panes (keep pane 0)
      while (chart.panes().length > 1) {
        try {
          chart.removePane(chart.panes().length - 1);
        } catch {
          break;
        }
      }

      mainSeriesRef.current = null;
      volumeSeriesRef.current = null;
      extraSeriesRef.current = [];
      indicatorSeriesLookupRef.current.clear();
      seriesToIndicatorUidRef.current.clear();
      liveIndicatorUpdatersRef.current = [];
      alertPriceLinesRef.current = [];
      pivotPriceLinesRef.current = [];
      paperPriceLinesRef.current = [];

      const toChartLineStyle = (ls?: 'solid' | 'dashed' | 'dotted') =>
        ls === 'dashed' ? LineStyle.Dashed : ls === 'dotted' ? LineStyle.Dotted : LineStyle.Solid;
      const withIndOpacity = (hex: string, opacity?: number) =>
        typeof opacity === 'number' && opacity < 0.99
          ? hexToRgba(hex, Math.max(0.1, Math.min(1, opacity)))
          : hex;
      const isTfVisible = (ind: IndicatorConfig) =>
        !ind.visibleTimeframes ||
        ind.visibleTimeframes.length === 0 ||
        ind.visibleTimeframes.includes(pane.timeframe);
      const getIndPrecision = (ind: IndicatorConfig) =>
        typeof ind.precision === 'number'
          ? ind.precision
          : precisionRef.current > 2
            ? precisionRef.current
            : 2;

      const priceScaleId = chartSettings.priceScalePosition;
      const priceFormat = {
        type: 'price' as const,
        precision: instrument.precision,
        minMove: instrument.tickSize,
      };

      const sourceBars =
        pane.chartType === 'heikin-ashi'
          ? calculateHeikinAshi(bars)
          : pane.chartType === 'renko'
            ? calculateRenko(bars)
            : bars;

      // Main Series
      let mainSeries: ISeriesApi<SeriesType>;
      if (pane.chartType === 'line') {
        const s = chart.addSeries(LineSeries, {
          color: resolvedColors.accent,
          lineWidth: 2,
          priceScaleId,
          priceLineVisible: chartSettings.showPriceLine,
          priceLineColor: resolvedColors.priceLine,
          priceFormat,
        }, 0);
        s.setData(sourceBars.map((b) => ({ time: b.time as Time, value: b.close })));
        mainSeries = s;
      } else if (pane.chartType === 'area') {
        const s = chart.addSeries(AreaSeries, {
          lineColor: resolvedColors.accent,
          topColor: hexToRgba(resolvedColors.accent, 0.28),
          bottomColor: hexToRgba(resolvedColors.accent, 0.02),
          lineWidth: 2,
          priceScaleId,
          priceLineVisible: chartSettings.showPriceLine,
          priceLineColor: resolvedColors.priceLine,
          priceFormat,
        }, 0);
        s.setData(sourceBars.map((b) => ({ time: b.time as Time, value: b.close })));
        mainSeries = s;
      } else if (pane.chartType === 'hlc-area') {
        const s = chart.addSeries(AreaSeries, {
          lineColor: resolvedColors.accent,
          topColor: hexToRgba(resolvedColors.accent, 0.28),
          bottomColor: hexToRgba(resolvedColors.accent, 0.02),
          lineWidth: 2,
          priceScaleId,
          priceLineVisible: chartSettings.showPriceLine,
          priceLineColor: resolvedColors.priceLine,
          priceFormat,
        }, 0);
        s.setData(
          sourceBars.map((b) => ({
            time: b.time as Time,
            value: (b.high + b.low + b.close) / 3,
          }))
        );
        mainSeries = s;
      } else if (pane.chartType === 'baseline') {
        const baseVal = sourceBars.length > 0 ? sourceBars[0].close : 0;
        const s = chart.addSeries(BaselineSeries, {
          baseValue: { type: 'price', price: baseVal },
          topLineColor: resolvedColors.bullish,
          bottomLineColor: resolvedColors.bearish,
          topFillColor1: hexToRgba(resolvedColors.bullish, 0.28),
          topFillColor2: hexToRgba(resolvedColors.bullish, 0.04),
          bottomFillColor1: hexToRgba(resolvedColors.bearish, 0.04),
          bottomFillColor2: hexToRgba(resolvedColors.bearish, 0.28),
          lineWidth: 2,
          priceScaleId,
          priceLineVisible: chartSettings.showPriceLine,
          priceLineColor: resolvedColors.priceLine,
          priceFormat,
        }, 0);
        s.setData(sourceBars.map((b) => ({ time: b.time as Time, value: b.close })));
        mainSeries = s;
      } else if (pane.chartType === 'hollow-candlestick') {
        const s = chart.addSeries(CandlestickSeries, {
          upColor: 'transparent',
          downColor: resolvedColors.candleBodyVisible ? resolvedColors.bearish : 'transparent',
          borderVisible: resolvedColors.candleBorderVisible,
          borderUpColor: resolvedColors.borderUp,
          borderDownColor: resolvedColors.borderDown,
          wickVisible: resolvedColors.candleWickVisible,
          wickUpColor: resolvedColors.wickUp,
          wickDownColor: resolvedColors.wickDown,
          priceScaleId,
          priceLineVisible: chartSettings.showPriceLine,
          priceLineColor: resolvedColors.priceLine,
          priceFormat,
        }, 0);
        s.setData(
          sourceBars.map((b) => ({
            time: b.time as Time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
          }))
        );
        mainSeries = s;
      } else if (pane.chartType === 'bar') {
        const s = chart.addSeries(BarSeries, {
          upColor: resolvedColors.bullish,
          downColor: resolvedColors.bearish,
          priceScaleId,
          priceLineVisible: chartSettings.showPriceLine,
          priceLineColor: resolvedColors.priceLine,
          priceFormat,
        }, 0);
        s.setData(
          sourceBars.map((b) => ({
            time: b.time as Time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
          }))
        );
        mainSeries = s;
      } else if (pane.chartType === 'volume') {
        const s = chart.addSeries(HistogramSeries, {
          priceFormat: { type: 'volume' },
          priceScaleId,
          priceLineVisible: false,
        }, 0);
        s.setData(
          bars.map((b) => ({
            time: b.time as Time,
            value: b.volume,
            color: b.close >= b.open ? resolvedColors.bullish : resolvedColors.bearish,
          }))
        );
        mainSeries = s;
      } else {
        // candlestick, heikin-ashi & renko
        const s = chart.addSeries(CandlestickSeries, {
          upColor: resolvedColors.candleBodyVisible ? resolvedColors.bullish : 'transparent',
          downColor: resolvedColors.candleBodyVisible ? resolvedColors.bearish : 'transparent',
          borderVisible: resolvedColors.candleBorderVisible,
          borderUpColor: resolvedColors.borderUp,
          borderDownColor: resolvedColors.borderDown,
          wickVisible: resolvedColors.candleWickVisible,
          wickUpColor: resolvedColors.wickUp,
          wickDownColor: resolvedColors.wickDown,
          priceScaleId,
          priceLineVisible: chartSettings.showPriceLine,
          priceLineColor: resolvedColors.priceLine,
          priceFormat,
        }, 0);
        s.setData(
          sourceBars.map((b) => ({
            time: b.time as Time,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
          }))
        );
        mainSeries = s;
      }

      mainSeriesRef.current = mainSeries;

      // Volume Histogram Overlay (if enabled and chartType !== 'volume')
      const volIndicator = pane.indicators.find(
        (i) => i.id === 'volume' && i.visible && isTfVisible(i)
      );
      if (volIndicator && pane.chartType !== 'volume') {
        const volSeries = chart.addSeries(
          HistogramSeries,
          {
            priceFormat: { type: 'volume' },
            priceScaleId: 'volume-overlay',
            lastValueVisible: Boolean(volIndicator.showPriceLine),
            priceLineVisible: Boolean(volIndicator.showPriceLine),
          },
          0
        );
        chart.priceScale('volume-overlay', 0).applyOptions({
          scaleMargins: { top: 0.82, bottom: 0 },
        });
        volSeries.setData(
          bars.map((b) => ({
            time: b.time as Time,
            value: b.volume,
            color: withIndOpacity(
              b.close >= b.open ? resolvedColors.volumeUp : resolvedColors.volumeDown,
              volIndicator.opacity
            ),
          }))
        );
        volumeSeriesRef.current = volSeries;
        seriesToIndicatorUidRef.current.set(volSeries, volIndicator.uid);
      }

      // Overlay Indicators (pane 0)
      const visibleIndicators = pane.indicators.filter(
        (i) => i.visible && i.id !== 'volume' && isTfVisible(i)
      );
      const overlays = visibleIndicators.filter((i) => i.category === 'overlay');
      const oscillators = visibleIndicators.filter((i) => i.category === 'oscillator');

      for (const ind of overlays) {
        const lw = clampLineWidth(ind.lineWidth);
        const ls = toChartLineStyle(ind.lineStyle);
        const priColor = withIndOpacity(ind.color, ind.opacity);
        const showVal = Boolean(ind.showPriceLine);
        const src = ind.source || 'close';
        const fmtPrec = getIndPrecision(ind);
        if (ind.id === 'sma') {
          const pts = calculateSMA(bars, ind.params.period ?? 20, src);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: `${ind.name}(${ind.params.period ?? 20})`,
            color: ind.color,
            series: s,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const p = ind.params.period ?? 20;
            const latest = calculateSMA(allBars.slice(-(p + 2)), p, src);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return {
              uid: ind.uid,
              label: `${ind.name}(${p})`,
              value: pt.value.toFixed(fmtPrec),
              color: ind.color,
            };
          });
        } else if (ind.id === 'ema') {
          const pts = calculateEMA(bars, ind.params.period ?? 50, src);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: `${ind.name}(${ind.params.period ?? 50})`,
            color: ind.color,
            series: s,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const p = ind.params.period ?? 50;
            const tail = allBars.slice(-Math.max(p * 6, 200));
            const latest = calculateEMA(tail, p, src);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return {
              uid: ind.uid,
              label: `${ind.name}(${p})`,
              value: pt.value.toFixed(fmtPrec),
              color: ind.color,
            };
          });
        } else if (ind.id === 'vwap') {
          const pts = calculateVWAP(bars, ind.params.anchorBars ?? 60);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ind.lineStyle ? ls : LineStyle.Dashed,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: ind.name || 'VWAP',
            color: ind.color,
            series: s,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const anchor = ind.params.anchorBars ?? 60;
            const latest = calculateVWAP(allBars.slice(-(anchor + 5)), anchor);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return {
              uid: ind.uid,
              label: ind.name || 'VWAP',
              value: pt.value.toFixed(fmtPrec),
              color: ind.color,
            };
          });
        } else if (ind.id === 'bb') {
          const bb = calculateBollingerBands(
            bars,
            ind.params.period ?? 20,
            ind.params.stdDev ?? 2,
            src
          );
          const upperS = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          const basisS = chart.addSeries(LineSeries, {
            color: withIndOpacity(ind.secondaryColor || '#78716c', ind.opacity),
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            priceScaleId,
            lastValueVisible: false,
            priceLineVisible: false,
          }, 0);
          const lowerS = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          upperS.setData(bb.upper.map((p) => ({ time: p.time as Time, value: p.value })));
          basisS.setData(bb.basis.map((p) => ({ time: p.time as Time, value: p.value })));
          lowerS.setData(bb.lower.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(upperS, basisS, lowerS);
          seriesToIndicatorUidRef.current.set(upperS, ind.uid);
          seriesToIndicatorUidRef.current.set(basisS, ind.uid);
          seriesToIndicatorUidRef.current.set(lowerS, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: `${ind.name}(${ind.params.period ?? 20},${ind.params.stdDev ?? 2})`,
            color: ind.color,
            series: basisS,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const p = ind.params.period ?? 20;
            const sd = ind.params.stdDev ?? 2;
            const latest = calculateBollingerBands(allBars.slice(-(p + 5)), p, sd, src);
            const u = latest.upper[latest.upper.length - 1];
            const b = latest.basis[latest.basis.length - 1];
            const l = latest.lower[latest.lower.length - 1];
            if (!u || !b || !l) return null;
            upperS.update({ time: u.time as Time, value: u.value });
            basisS.update({ time: b.time as Time, value: b.value });
            lowerS.update({ time: l.time as Time, value: l.value });
            return {
              uid: ind.uid,
              label: `${ind.name}(${p},${sd})`,
              value: b.value.toFixed(fmtPrec),
              color: ind.color,
            };
          });
        } else if (ind.id === 'supertrend') {
          const pts = calculateSupertrend(
            bars,
            ind.params.period ?? 10,
            ind.params.multiplier ?? 3,
            priColor,
            withIndOpacity(ind.secondaryColor || resolvedColors.bearish, ind.opacity)
          );
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value, color: p.color })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: `${ind.name}(${ind.params.period ?? 10},${ind.params.multiplier ?? 3})`,
            color: ind.color,
            series: s,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const p = ind.params.period ?? 10;
            const m = ind.params.multiplier ?? 3;
            const tail = allBars.slice(-Math.max(p * 8, 120));
            const latest = calculateSupertrend(
              tail,
              p,
              m,
              priColor,
              withIndOpacity(ind.secondaryColor || resolvedColors.bearish, ind.opacity)
            );
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value, color: pt.color });
            return {
              uid: ind.uid,
              label: `${ind.name}(${p},${m})`,
              value: pt.value.toFixed(fmtPrec),
              color: ind.color,
            };
          });
        } else if (ind.id === 'ichimoku') {
          const conv = ind.params.conversion ?? 9;
          const base = ind.params.base ?? 26;
          const spB = ind.params.spanB ?? 52;
          const ichi = calculateIchimoku(bars, conv, base, spB);
          const tS = chart.addSeries(LineSeries, { color: priColor, lineWidth: lw, lineStyle: ls, priceScaleId, lastValueVisible: showVal, priceLineVisible: showVal }, 0);
          const kS = chart.addSeries(LineSeries, { color: withIndOpacity(ind.secondaryColor || '#ea580c', ind.opacity), lineWidth: 1, priceScaleId, lastValueVisible: false, priceLineVisible: false }, 0);
          const aS = chart.addSeries(LineSeries, { color: withIndOpacity(ind.tertiaryColor || '#15803d', ind.opacity), lineWidth: 1, lineStyle: LineStyle.Dotted, priceScaleId, lastValueVisible: false, priceLineVisible: false }, 0);
          const bS = chart.addSeries(LineSeries, { color: withIndOpacity('#dc2626', ind.opacity), lineWidth: 1, lineStyle: LineStyle.Dotted, priceScaleId, lastValueVisible: false, priceLineVisible: false }, 0);
          tS.setData(ichi.tenkan.map((p) => ({ time: p.time as Time, value: p.value })));
          kS.setData(ichi.kijun.map((p) => ({ time: p.time as Time, value: p.value })));
          aS.setData(ichi.spanA.map((p) => ({ time: p.time as Time, value: p.value })));
          bS.setData(ichi.spanB.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(tS, kS, aS, bS);
          seriesToIndicatorUidRef.current.set(tS, ind.uid);
          seriesToIndicatorUidRef.current.set(kS, ind.uid);
          seriesToIndicatorUidRef.current.set(aS, ind.uid);
          seriesToIndicatorUidRef.current.set(bS, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: ind.name || 'Ichimoku', color: ind.color, series: tS });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateIchimoku(allBars.slice(-Math.max(spB + 10, 80)), conv, base, spB);
            const tPt = latest.tenkan[latest.tenkan.length - 1];
            const kPt = latest.kijun[latest.kijun.length - 1];
            const aPt = latest.spanA[latest.spanA.length - 1];
            const bPt = latest.spanB[latest.spanB.length - 1];
            if (tPt) tS.update({ time: tPt.time as Time, value: tPt.value });
            if (kPt) kS.update({ time: kPt.time as Time, value: kPt.value });
            if (aPt) aS.update({ time: aPt.time as Time, value: aPt.value });
            if (bPt) bS.update({ time: bPt.time as Time, value: bPt.value });
            if (!tPt) return null;
            return {
              uid: ind.uid,
              label: 'Ichimoku',
              value: tPt.value.toFixed(precisionRef.current > 2 ? precisionRef.current : 2),
              color: ind.color,
            };
          });
        } else if (ind.id === 'pivots') {
          const pv = calculateClassicPivots(bars, ind.params.lookback ?? 96);
          if (pv && mainSeriesRef.current) {
            const levels = [
              { price: pv.r2, label: 'R2', color: ind.secondaryColor || '#f23645' },
              { price: pv.r1, label: 'R1', color: ind.secondaryColor || '#f23645' },
              { price: pv.pp, label: 'PP', color: ind.color },
              { price: pv.s1, label: 'S1', color: ind.tertiaryColor || '#0f8a4d' },
              { price: pv.s2, label: 'S2', color: ind.tertiaryColor || '#0f8a4d' },
            ];
            for (const lvItem of levels) {
              const pl = mainSeriesRef.current.createPriceLine({
                price: lvItem.price,
                color: lvItem.color,
                lineWidth: 1,
                lineStyle: lvItem.label === 'PP' ? LineStyle.Solid : LineStyle.Dotted,
                axisLabelVisible: true,
                title: lvItem.label,
              });
              pivotPriceLinesRef.current.push(pl);
            }
          }
        } else if (ind.id === 'wma') {
          const pts = calculateWMA(bars, ind.params.period ?? 20, src);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: `${ind.name}(${ind.params.period ?? 20})`,
            color: ind.color,
            series: s,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const p = ind.params.period ?? 20;
            const latest = calculateWMA(allBars.slice(-(p + 4)), p, src);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return {
              uid: ind.uid,
              label: `${ind.name}(${p})`,
              value: pt.value.toFixed(fmtPrec),
              color: ind.color,
            };
          });
        } else if (ind.id === 'hma') {
          const pts = calculateHMA(bars, ind.params.period ?? 20, src);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: `${ind.name}(${ind.params.period ?? 20})`,
            color: ind.color,
            series: s,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const p = ind.params.period ?? 20;
            const latest = calculateHMA(allBars.slice(-(p * 3)), p, src);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return {
              uid: ind.uid,
              label: `${ind.name}(${p})`,
              value: pt.value.toFixed(fmtPrec),
              color: ind.color,
            };
          });
        } else if (ind.id === 'vwma') {
          const pts = calculateVWMA(bars, ind.params.period ?? 20);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: `${ind.name}(${ind.params.period ?? 20})`,
            color: ind.color,
            series: s,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const p = ind.params.period ?? 20;
            const latest = calculateVWMA(allBars.slice(-(p + 4)), p);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return {
              uid: ind.uid,
              label: `${ind.name}(${p})`,
              value: pt.value.toFixed(fmtPrec),
              color: ind.color,
            };
          });
        } else if (ind.id === 'dema') {
          const pts = calculateDEMA(bars, ind.params.period ?? 20, src);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: `${ind.name}(${ind.params.period ?? 20})`,
            color: ind.color,
            series: s,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const p = ind.params.period ?? 20;
            const latest = calculateDEMA(allBars.slice(-(p * 4)), p, src);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return {
              uid: ind.uid,
              label: `${ind.name}(${p})`,
              value: pt.value.toFixed(fmtPrec),
              color: ind.color,
            };
          });
        } else if (ind.id === 'keltner') {
          const p = ind.params.period ?? 20;
          const mult = ind.params.multiplier ?? 2;
          const kc = calculateKeltnerChannels(bars, p, mult);
          const upS = chart.addSeries(LineSeries, { color: priColor, lineWidth: lw, lineStyle: ls, priceScaleId, lastValueVisible: false, priceLineVisible: false }, 0);
          const midS = chart.addSeries(LineSeries, { color: withIndOpacity(ind.secondaryColor || '#c2410c', ind.opacity), lineWidth: 1, lineStyle: LineStyle.Dashed, priceScaleId, lastValueVisible: showVal, priceLineVisible: showVal }, 0);
          const lowS = chart.addSeries(LineSeries, { color: priColor, lineWidth: lw, lineStyle: ls, priceScaleId, lastValueVisible: false, priceLineVisible: false }, 0);
          upS.setData(kc.upper.map((x) => ({ time: x.time as Time, value: x.value })));
          midS.setData(kc.basis.map((x) => ({ time: x.time as Time, value: x.value })));
          lowS.setData(kc.lower.map((x) => ({ time: x.time as Time, value: x.value })));
          extraSeriesRef.current.push(upS, midS, lowS);
          seriesToIndicatorUidRef.current.set(upS, ind.uid);
          seriesToIndicatorUidRef.current.set(midS, ind.uid);
          seriesToIndicatorUidRef.current.set(lowS, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${p},${mult})`, color: ind.color, series: midS });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateKeltnerChannels(allBars.slice(-Math.max(p * 4, 80)), p, mult);
            const m = latest.basis[latest.basis.length - 1];
            const u = latest.upper[latest.upper.length - 1];
            const l = latest.lower[latest.lower.length - 1];
            if (m) midS.update({ time: m.time as Time, value: m.value });
            if (u) upS.update({ time: u.time as Time, value: u.value });
            if (l) lowS.update({ time: l.time as Time, value: l.value });
            if (!m) return null;
            return { uid: ind.uid, label: `${ind.name}(${p})`, value: m.value.toFixed(fmtPrec), color: ind.color };
          });
        } else if (ind.id === 'donchian') {
          const p = ind.params.period ?? 20;
          const dc = calculateDonchianChannels(bars, p);
          const upS = chart.addSeries(LineSeries, { color: priColor, lineWidth: lw, lineStyle: ls, priceScaleId, lastValueVisible: false, priceLineVisible: false }, 0);
          const midS = chart.addSeries(LineSeries, { color: withIndOpacity(ind.secondaryColor || '#c2410c', ind.opacity), lineWidth: 1, lineStyle: LineStyle.Dotted, priceScaleId, lastValueVisible: showVal, priceLineVisible: showVal }, 0);
          const lowS = chart.addSeries(LineSeries, { color: priColor, lineWidth: lw, lineStyle: ls, priceScaleId, lastValueVisible: false, priceLineVisible: false }, 0);
          upS.setData(dc.upper.map((x) => ({ time: x.time as Time, value: x.value })));
          midS.setData(dc.basis.map((x) => ({ time: x.time as Time, value: x.value })));
          lowS.setData(dc.lower.map((x) => ({ time: x.time as Time, value: x.value })));
          extraSeriesRef.current.push(upS, midS, lowS);
          seriesToIndicatorUidRef.current.set(upS, ind.uid);
          seriesToIndicatorUidRef.current.set(midS, ind.uid);
          seriesToIndicatorUidRef.current.set(lowS, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${p})`, color: ind.color, series: midS });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateDonchianChannels(allBars.slice(-(p + 4)), p);
            const m = latest.basis[latest.basis.length - 1];
            const u = latest.upper[latest.upper.length - 1];
            const l = latest.lower[latest.lower.length - 1];
            if (m) midS.update({ time: m.time as Time, value: m.value });
            if (u) upS.update({ time: u.time as Time, value: u.value });
            if (l) lowS.update({ time: l.time as Time, value: l.value });
            if (!m) return null;
            return { uid: ind.uid, label: `${ind.name}(${p})`, value: m.value.toFixed(fmtPrec), color: ind.color };
          });
        } else if (ind.id === 'psar') {
          const step = ind.params.step ?? 0.02;
          const maxStep = ind.params.maxStep ?? 0.2;
          const pts = calculatePSAR(bars, step, maxStep);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: LineStyle.Dotted,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: ind.name || 'Parabolic SAR', color: ind.color, series: s });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculatePSAR(allBars.slice(-120), step, maxStep);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return { uid: ind.uid, label: ind.name || 'PSAR', value: pt.value.toFixed(fmtPrec), color: ind.color };
          });
        } else if (ind.id === 'anchored-vwap') {
          const anchorIdx = ind.params.anchorIndex ?? 0;
          const pts = calculateAnchoredVWAP(bars, anchorIdx);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: showVal,
          }, 0);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: ind.name || 'Anchored VWAP', color: ind.color, series: s });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateAnchoredVWAP(allBars, anchorIdx);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return { uid: ind.uid, label: ind.name || 'AVWAP', value: pt.value.toFixed(fmtPrec), color: ind.color };
          });
        } else if (ind.id === 'zigzag') {
          const dev = ind.params.deviationPct ?? 3;
          const pts = calculateZigZag(bars, dev);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: false,
            priceLineVisible: false,
          }, 0);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${dev}%)`, color: ind.color, series: s });
        } else if (ind.id === 'script' && ind.scriptCode) {
          const res = runMeridianScript(ind.scriptCode, bars);
          if (res.ok) {
            const lineSeriesList: Array<{
              series: ISeriesApi<'Line'>;
              color: string;
              plotIdx: number;
            }> = [];
            res.plots.forEach((p, idx) => {
              if (p.kind === 'hline' && typeof p.hlinePrice === 'number' && mainSeriesRef.current) {
                const pl = mainSeriesRef.current.createPriceLine({
                  price: p.hlinePrice,
                  color: p.color,
                  lineWidth: 1,
                  lineStyle: LineStyle.Dotted,
                  axisLabelVisible: true,
                  title: p.title,
                });
                pivotPriceLinesRef.current.push(pl);
              } else {
                const s = chart.addSeries(LineSeries, {
                  color: p.color,
                  lineWidth: clampLineWidth(p.lineWidth),
                  priceScaleId,
                  lastValueVisible: false,
                  priceLineVisible: false,
                  title: p.title,
                }, 0);
                const data = bars
                  .map((b, bi) => {
                    const v = p.values[bi];
                    return typeof v === 'number' && Number.isFinite(v)
                      ? { time: b.time as Time, value: v }
                      : null;
                  })
                  .filter((x): x is { time: Time; value: number } => x !== null);
                s.setData(data);
                extraSeriesRef.current.push(s);
                seriesToIndicatorUidRef.current.set(s, ind.uid);
                lineSeriesList.push({ series: s, color: p.color, plotIdx: idx });
                if (lineSeriesList.length === 1) {
                  indicatorSeriesLookupRef.current.set(ind.uid, {
                    label: ind.scriptName || ind.name,
                    color: p.color,
                    series: s,
                  });
                }
              }
            });
            if (lineSeriesList.length > 0) {
              liveIndicatorUpdatersRef.current.push((allBars) => {
                const tail = allBars.slice(-Math.min(allBars.length, 320));
                const live = runMeridianScript(ind.scriptCode || '', tail);
                if (!live.ok || tail.length === 0) return null;
                const lastBar = tail[tail.length - 1];
                let firstVal: number | null = null;
                for (const item of lineSeriesList) {
                  const v = live.plots[item.plotIdx]?.values[tail.length - 1];
                  if (typeof v === 'number' && Number.isFinite(v)) {
                    item.series.update({ time: lastBar.time as Time, value: v });
                    if (firstVal === null) firstVal = v;
                  }
                }
                if (firstVal === null) return null;
                return {
                  uid: ind.uid,
                  label: ind.scriptName || ind.name,
                  value: firstVal.toFixed(precisionRef.current > 2 ? precisionRef.current : 2),
                  color: lineSeriesList[0].color,
                };
              });
            }
          }
        }
      }

      // Comparison Symbols (percentage-normalized overlay on left/opposite scale)
      const visibleComps = pane.comparisons.filter((c) => c.visible);
      if (visibleComps.length > 0) {
        for (const comp of visibleComps) {
          let compRes;
          try {
            compRes = await marketAdapter.getHistoricalOHLCV(comp.symbol, pane.timeframe, {
              count: bars.length,
            });
          } catch {
            continue;
          }
          if (cancelled) return;
          const baseVal = compRes.bars[0]?.close || 1;
          const compMap = new Map(compRes.bars.map((b) => [b.time, b.close]));
          const aligned = bars
            .map((b) => {
              const val = compMap.get(b.time);
              if (val === undefined) return null;
              return { time: b.time as Time, value: ((val - baseVal) / baseVal) * 100 };
            })
            .filter((x): x is { time: Time; value: number } => x !== null);

          if (aligned.length > 0) {
            const s = chart.addSeries(LineSeries, {
              color: comp.color,
              lineWidth: 2,
              priceScaleId: 'compare-scale',
              title: `${comp.symbol} %`,
              priceFormat: {
                type: 'custom',
                formatter: (p: number) => `${p >= 0 ? '+' : ''}${p.toFixed(1)}%`,
              },
            }, 0);
            s.setData(aligned);
            extraSeriesRef.current.push(s);
          }
        }
      }

      // Oscillator Sub-Panes (pane 1, 2, ...)
      if (oscillators.length > 0) {
        chart.panes()[0]?.setStretchFactor(Math.max(2.2, oscillators.length * 2.2));
      } else {
        chart.panes()[0]?.setStretchFactor(1);
      }

      oscillators.forEach((ind, idx) => {
        const subPane = chart.addPane();
        subPane.setStretchFactor(1);
        const paneIdx = idx + 1;
        const lw = clampLineWidth(ind.lineWidth);
        const ls = toChartLineStyle(ind.lineStyle);
        const priColor = withIndOpacity(ind.color, ind.opacity);
        const showVal = ind.showPriceLine !== false;
        const src = ind.source || 'close';

        if (ind.id === 'rsi') {
          const pts = calculateRSI(bars, ind.params.period ?? 14, src);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: Boolean(ind.showPriceLine),
            title: `${ind.name}(${ind.params.period ?? 14})`,
          }, paneIdx);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          s.createPriceLine({ price: ind.upperLevel ?? 70, color: resolvedColors.bearish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          s.createPriceLine({ price: ind.lowerLevel ?? 30, color: resolvedColors.bullish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: `${ind.name}(${ind.params.period ?? 14})`,
            color: ind.color,
            series: s,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const p = ind.params.period ?? 14;
            const tail = allBars.slice(-Math.max(p * 8, 120));
            const latest = calculateRSI(tail, p, src);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return {
              uid: ind.uid,
              label: `${ind.name}(${p})`,
              value: pt.value.toFixed(typeof ind.precision === 'number' ? ind.precision : 2),
              color: ind.color,
            };
          });
        } else if (ind.id === 'macd') {
          const macd = calculateMACD(
            bars,
            ind.params.fast ?? 12,
            ind.params.slow ?? 26,
            ind.params.signal ?? 9,
            src
          );
          const histS = chart.addSeries(HistogramSeries, {
            priceScaleId,
            lastValueVisible: false,
            priceLineVisible: false,
          }, paneIdx);
          const macdS = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: Boolean(ind.showPriceLine),
            title: ind.name || 'MACD',
          }, paneIdx);
          const sigS = chart.addSeries(LineSeries, {
            color: withIndOpacity(ind.secondaryColor || '#ea580c', ind.opacity),
            lineWidth: 1,
            priceScaleId,
          }, paneIdx);
          histS.setData(macd.histogram.map((p) => ({ time: p.time as Time, value: p.value, color: p.color })));
          macdS.setData(macd.macd.map((p) => ({ time: p.time as Time, value: p.value })));
          sigS.setData(macd.signal.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(histS, macdS, sigS);
          seriesToIndicatorUidRef.current.set(histS, ind.uid);
          seriesToIndicatorUidRef.current.set(macdS, ind.uid);
          seriesToIndicatorUidRef.current.set(sigS, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: ind.name || 'MACD',
            color: ind.color,
            series: macdS,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const fast = ind.params.fast ?? 12;
            const slow = ind.params.slow ?? 26;
            const signal = ind.params.signal ?? 9;
            const tail = allBars.slice(-Math.max((slow + signal) * 5, 200));
            const latest = calculateMACD(tail, fast, slow, signal, src);
            const h = latest.histogram[latest.histogram.length - 1];
            const m = latest.macd[latest.macd.length - 1];
            const sg = latest.signal[latest.signal.length - 1];
            if (h) histS.update({ time: h.time as Time, value: h.value, color: h.color });
            if (m) macdS.update({ time: m.time as Time, value: m.value });
            if (sg) sigS.update({ time: sg.time as Time, value: sg.value });
            if (!m) return null;
            return {
              uid: ind.uid,
              label: ind.name || 'MACD',
              value: m.value.toFixed(typeof ind.precision === 'number' ? ind.precision : 2),
              color: ind.color,
            };
          });
        } else if (ind.id === 'atr') {
          const pts = calculateATR(bars, ind.params.period ?? 14);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: Boolean(ind.showPriceLine),
            title: `${ind.name}(${ind.params.period ?? 14})`,
          }, paneIdx);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: `${ind.name}(${ind.params.period ?? 14})`,
            color: ind.color,
            series: s,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const p = ind.params.period ?? 14;
            const tail = allBars.slice(-Math.max(p * 8, 120));
            const latest = calculateATR(tail, p);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return {
              uid: ind.uid,
              label: `${ind.name}(${p})`,
              value: pt.value.toFixed(getIndPrecision(ind)),
              color: ind.color,
            };
          });
        } else if (ind.id === 'stochrsi') {
          const stoch = calculateStochRSI(
            bars,
            ind.params.rsiPeriod ?? 14,
            ind.params.stochPeriod ?? 14,
            ind.params.kSmooth ?? 3,
            ind.params.dSmooth ?? 3
          );
          const kS = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: Boolean(ind.showPriceLine),
            title: `${ind.name} %K`,
          }, paneIdx);
          const dS = chart.addSeries(LineSeries, {
            color: withIndOpacity(ind.secondaryColor || '#ea580c', ind.opacity),
            lineWidth: 1,
            priceScaleId,
            title: '%D',
          }, paneIdx);
          kS.setData(stoch.k.map((p) => ({ time: p.time as Time, value: p.value })));
          dS.setData(stoch.d.map((p) => ({ time: p.time as Time, value: p.value })));
          kS.createPriceLine({ price: ind.upperLevel ?? 80, color: resolvedColors.bearish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          kS.createPriceLine({ price: ind.lowerLevel ?? 20, color: resolvedColors.bullish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(kS, dS);
          seriesToIndicatorUidRef.current.set(kS, ind.uid);
          seriesToIndicatorUidRef.current.set(dS, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, {
            label: ind.name || 'StochRSI',
            color: ind.color,
            series: kS,
          });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const rp = ind.params.rsiPeriod ?? 14;
            const sp = ind.params.stochPeriod ?? 14;
            const ks = ind.params.kSmooth ?? 3;
            const ds = ind.params.dSmooth ?? 3;
            const tail = allBars.slice(-Math.max((rp + sp) * 6, 180));
            const latest = calculateStochRSI(tail, rp, sp, ks, ds);
            const k = latest.k[latest.k.length - 1];
            const d = latest.d[latest.d.length - 1];
            if (k) kS.update({ time: k.time as Time, value: k.value });
            if (d) dS.update({ time: d.time as Time, value: d.value });
            if (!k) return null;
            return {
              uid: ind.uid,
              label: ind.name || 'StochRSI',
              value: k.value.toFixed(typeof ind.precision === 'number' ? ind.precision : 2),
              color: ind.color,
            };
          });
        } else if (ind.id === 'adx') {
          const period = ind.params.period ?? 14;
          const adxRes = calculateADX(bars, period);
          const adxS = chart.addSeries(LineSeries, { color: priColor, lineWidth: lw, lineStyle: ls, priceScaleId, lastValueVisible: showVal, priceLineVisible: Boolean(ind.showPriceLine), title: `${ind.name}(${period})` }, paneIdx);
          const pdiS = chart.addSeries(LineSeries, { color: withIndOpacity(ind.secondaryColor || '#0f8a4d', ind.opacity), lineWidth: 1, priceScaleId, title: '+DI' }, paneIdx);
          const mdiS = chart.addSeries(LineSeries, { color: withIndOpacity(ind.tertiaryColor || '#f23645', ind.opacity), lineWidth: 1, priceScaleId, title: '-DI' }, paneIdx);
          adxS.setData(adxRes.adx.map((p) => ({ time: p.time as Time, value: p.value })));
          pdiS.setData(adxRes.plusDI.map((p) => ({ time: p.time as Time, value: p.value })));
          mdiS.setData(adxRes.minusDI.map((p) => ({ time: p.time as Time, value: p.value })));
          adxS.createPriceLine({ price: 25, color: resolvedColors.crosshair, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(adxS, pdiS, mdiS);
          seriesToIndicatorUidRef.current.set(adxS, ind.uid);
          seriesToIndicatorUidRef.current.set(pdiS, ind.uid);
          seriesToIndicatorUidRef.current.set(mdiS, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${period})`, color: ind.color, series: adxS });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateADX(allBars.slice(-Math.max(period * 10, 160)), period);
            const a = latest.adx[latest.adx.length - 1];
            const pPt = latest.plusDI[latest.plusDI.length - 1];
            const mPt = latest.minusDI[latest.minusDI.length - 1];
            if (a) adxS.update({ time: a.time as Time, value: a.value });
            if (pPt) pdiS.update({ time: pPt.time as Time, value: pPt.value });
            if (mPt) mdiS.update({ time: mPt.time as Time, value: mPt.value });
            if (!a) return null;
            return { uid: ind.uid, label: `${ind.name}(${period})`, value: a.value.toFixed(1), color: ind.color };
          });
        } else if (ind.id === 'obv') {
          const pts = calculateOBV(bars);
          const s = chart.addSeries(LineSeries, { color: priColor, lineWidth: lw, lineStyle: ls, priceScaleId, lastValueVisible: showVal, priceLineVisible: Boolean(ind.showPriceLine), title: ind.name || 'OBV' }, paneIdx);
          s.setData(pts.map((p) => ({ time: p.time as Time, value: p.value })));
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: ind.name || 'OBV', color: ind.color, series: s });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateOBV(allBars.slice(-Math.min(allBars.length, 250)));
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return { uid: ind.uid, label: ind.name || 'OBV', value: formatCompactVolume(pt.value), color: ind.color };
          });
        } else if (ind.id === 'stoch') {
          const kp = ind.params.kPeriod ?? 14;
          const dp = ind.params.dPeriod ?? 3;
          const slow = ind.params.slowing ?? 3;
          const stoch = calculateStochastic(bars, kp, dp, slow);
          const kS = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: Boolean(ind.showPriceLine),
            title: `${ind.name} %K`,
          }, paneIdx);
          const dS = chart.addSeries(LineSeries, {
            color: withIndOpacity(ind.secondaryColor || '#ea580c', ind.opacity),
            lineWidth: 1,
            priceScaleId,
            lastValueVisible: false,
            priceLineVisible: false,
            title: '%D',
          }, paneIdx);
          kS.setData(stoch.k.map((p) => ({ time: p.time as Time, value: p.value })));
          dS.setData(stoch.d.map((p) => ({ time: p.time as Time, value: p.value })));
          kS.createPriceLine({ price: 80, color: resolvedColors.bearish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          kS.createPriceLine({ price: 20, color: resolvedColors.bullish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(kS, dS);
          seriesToIndicatorUidRef.current.set(kS, ind.uid);
          seriesToIndicatorUidRef.current.set(dS, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${kp},${dp})`, color: ind.color, series: kS });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateStochastic(allBars.slice(-Math.max(kp * 6, 120)), kp, dp, slow);
            const kPt = latest.k[latest.k.length - 1];
            const dPt = latest.d[latest.d.length - 1];
            if (kPt) kS.update({ time: kPt.time as Time, value: kPt.value });
            if (dPt) dS.update({ time: dPt.time as Time, value: dPt.value });
            if (!kPt) return null;
            return { uid: ind.uid, label: `${ind.name}`, value: kPt.value.toFixed(2), color: ind.color };
          });
        } else if (ind.id === 'cci') {
          const p = ind.params.period ?? 20;
          const pts = calculateCCI(bars, p);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: Boolean(ind.showPriceLine),
            title: `${ind.name}(${p})`,
          }, paneIdx);
          s.setData(pts.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          s.createPriceLine({ price: 100, color: resolvedColors.bearish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          s.createPriceLine({ price: -100, color: resolvedColors.bullish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${p})`, color: ind.color, series: s });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateCCI(allBars.slice(-Math.max(p * 4, 80)), p);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return { uid: ind.uid, label: `${ind.name}`, value: pt.value.toFixed(1), color: ind.color };
          });
        } else if (ind.id === 'willr') {
          const p = ind.params.period ?? 14;
          const pts = calculateWilliamsR(bars, p);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: Boolean(ind.showPriceLine),
            title: `${ind.name}(${p})`,
          }, paneIdx);
          s.setData(pts.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          s.createPriceLine({ price: -20, color: resolvedColors.bearish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          s.createPriceLine({ price: -80, color: resolvedColors.bullish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${p})`, color: ind.color, series: s });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateWilliamsR(allBars.slice(-(p + 10)), p);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return { uid: ind.uid, label: `${ind.name}`, value: pt.value.toFixed(1), color: ind.color };
          });
        } else if (ind.id === 'mfi') {
          const p = ind.params.period ?? 14;
          const pts = calculateMFI(bars, p);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: Boolean(ind.showPriceLine),
            title: `${ind.name}(${p})`,
          }, paneIdx);
          s.setData(pts.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          s.createPriceLine({ price: 80, color: resolvedColors.bearish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          s.createPriceLine({ price: 20, color: resolvedColors.bullish, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${p})`, color: ind.color, series: s });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateMFI(allBars.slice(-(p + 10)), p);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return { uid: ind.uid, label: `${ind.name}`, value: pt.value.toFixed(1), color: ind.color };
          });
        } else if (ind.id === 'cmf') {
          const p = ind.params.period ?? 20;
          const pts = calculateCMF(bars, p);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: Boolean(ind.showPriceLine),
            title: `${ind.name}(${p})`,
          }, paneIdx);
          s.setData(pts.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          s.createPriceLine({ price: 0, color: resolvedColors.borderColor, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${p})`, color: ind.color, series: s });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateCMF(allBars.slice(-(p + 10)), p);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return { uid: ind.uid, label: `${ind.name}`, value: pt.value.toFixed(3), color: ind.color };
          });
        } else if (ind.id === 'aroon') {
          const p = ind.params.period ?? 14;
          const ar = calculateAroon(bars, p);
          const upS = chart.addSeries(LineSeries, {
            color: resolvedColors.bullish,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            title: 'Aroon Up',
          }, paneIdx);
          const dnS = chart.addSeries(LineSeries, {
            color: resolvedColors.bearish,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            title: 'Aroon Down',
          }, paneIdx);
          upS.setData(ar.up.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          dnS.setData(ar.down.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          upS.createPriceLine({ price: 70, color: resolvedColors.borderColor, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          upS.createPriceLine({ price: 30, color: resolvedColors.borderColor, lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(upS, dnS);
          seriesToIndicatorUidRef.current.set(upS, ind.uid);
          seriesToIndicatorUidRef.current.set(dnS, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${p})`, color: ind.color, series: upS });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateAroon(allBars.slice(-(p + 10)), p);
            const u = latest.up[latest.up.length - 1];
            const d = latest.down[latest.down.length - 1];
            if (u) upS.update({ time: u.time as Time, value: u.value });
            if (d) dnS.update({ time: d.time as Time, value: d.value });
            if (!u) return null;
            return { uid: ind.uid, label: `${ind.name}`, value: `${u.value.toFixed(0)}/${d?.value.toFixed(0) ?? ''}`, color: ind.color };
          });
        } else if (ind.id === 'roc') {
          const p = ind.params.period ?? 9;
          const pts = calculateROC(bars, p, src);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: Boolean(ind.showPriceLine),
            title: `${ind.name}(${p})`,
          }, paneIdx);
          s.setData(pts.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          s.createPriceLine({ price: 0, color: resolvedColors.borderColor, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${p})`, color: ind.color, series: s });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateROC(allBars.slice(-(p + 10)), p, src);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return { uid: ind.uid, label: `${ind.name}`, value: `${pt.value.toFixed(2)}%`, color: ind.color };
          });
        } else if (ind.id === 'ao') {
          const pts = calculateAwesomeOscillator(bars);
          const s = chart.addSeries(HistogramSeries, {
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: false,
            title: 'AO',
          }, paneIdx);
          s.setData(
            pts.map((pt, i) => {
              const prev = i > 0 ? pts[i - 1].value : pt.value;
              const color = pt.value >= prev ? resolvedColors.bullish : resolvedColors.bearish;
              return { time: pt.time as Time, value: pt.value, color };
            })
          );
          s.createPriceLine({ price: 0, color: resolvedColors.borderColor, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: 'AO', color: ind.color, series: s });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateAwesomeOscillator(allBars.slice(-60));
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            const prev = latest.length > 1 ? latest[latest.length - 2].value : pt.value;
            const color = pt.value >= prev ? resolvedColors.bullish : resolvedColors.bearish;
            s.update({ time: pt.time as Time, value: pt.value, color });
            return { uid: ind.uid, label: 'AO', value: pt.value.toFixed(2), color };
          });
        } else if (ind.id === 'trix') {
          const p = ind.params.period ?? 15;
          const pts = calculateTRIX(bars, p);
          const s = chart.addSeries(LineSeries, {
            color: priColor,
            lineWidth: lw,
            lineStyle: ls,
            priceScaleId,
            lastValueVisible: showVal,
            priceLineVisible: Boolean(ind.showPriceLine),
            title: `${ind.name}(${p})`,
          }, paneIdx);
          s.setData(pts.map((pt) => ({ time: pt.time as Time, value: pt.value })));
          s.createPriceLine({ price: 0, color: resolvedColors.borderColor, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
          extraSeriesRef.current.push(s);
          seriesToIndicatorUidRef.current.set(s, ind.uid);
          indicatorSeriesLookupRef.current.set(ind.uid, { label: `${ind.name}(${p})`, color: ind.color, series: s });
          liveIndicatorUpdatersRef.current.push((allBars) => {
            const latest = calculateTRIX(allBars.slice(-Math.max(p * 5, 80)), p);
            const pt = latest[latest.length - 1];
            if (!pt) return null;
            s.update({ time: pt.time as Time, value: pt.value });
            return { uid: ind.uid, label: `${ind.name}`, value: pt.value.toFixed(3), color: ind.color };
          });
        } else if (ind.id === 'script' && ind.scriptCode) {
          const res = runMeridianScript(ind.scriptCode, bars);
          if (res.ok) {
            const lineSeriesList: Array<{
              series: ISeriesApi<'Line'>;
              color: string;
              plotIdx: number;
            }> = [];
            const hlines: Array<{ price: number; color: string; title: string }> = [];
            res.plots.forEach((p, idx) => {
              if (p.kind === 'hline' && typeof p.hlinePrice === 'number') {
                hlines.push({ price: p.hlinePrice, color: p.color, title: p.title });
              } else {
                const s = chart.addSeries(LineSeries, {
                  color: p.color,
                  lineWidth: clampLineWidth(p.lineWidth),
                  priceScaleId,
                  title: p.title,
                }, paneIdx);
                const data = bars
                  .map((b, bi) => {
                    const v = p.values[bi];
                    return typeof v === 'number' && Number.isFinite(v)
                      ? { time: b.time as Time, value: v }
                      : null;
                  })
                  .filter((x): x is { time: Time; value: number } => x !== null);
                s.setData(data);
                extraSeriesRef.current.push(s);
                seriesToIndicatorUidRef.current.set(s, ind.uid);
                lineSeriesList.push({ series: s, color: p.color, plotIdx: idx });
                if (lineSeriesList.length === 1) {
                  indicatorSeriesLookupRef.current.set(ind.uid, {
                    label: ind.scriptName || ind.name,
                    color: p.color,
                    series: s,
                  });
                }
              }
            });
            if (lineSeriesList.length > 0) {
              for (const hl of hlines) {
                lineSeriesList[0].series.createPriceLine({
                  price: hl.price,
                  color: hl.color,
                  lineWidth: 1,
                  lineStyle: LineStyle.Dotted,
                  axisLabelVisible: true,
                  title: hl.title,
                });
              }
              liveIndicatorUpdatersRef.current.push((allBars) => {
                const tail = allBars.slice(-Math.min(allBars.length, 320));
                const live = runMeridianScript(ind.scriptCode || '', tail);
                if (!live.ok || tail.length === 0) return null;
                const lastBar = tail[tail.length - 1];
                let firstVal: number | null = null;
                for (const item of lineSeriesList) {
                  const v = live.plots[item.plotIdx]?.values[tail.length - 1];
                  if (typeof v === 'number' && Number.isFinite(v)) {
                    item.series.update({ time: lastBar.time as Time, value: v });
                    if (firstVal === null) firstVal = v;
                  }
                }
                if (firstVal === null) return null;
                return {
                  uid: ind.uid,
                  label: ind.scriptName || ind.name,
                  value: firstVal.toFixed(2),
                  color: lineSeriesList[0].color,
                };
              });
            }
          }
        }
      });

      // Set initial readout to latest bar only when not hovering a historical candle
      const last = bars[bars.length - 1];
      const prev = bars.length > 1 ? bars[bars.length - 2] : last;
      const chg = last.close - prev.close;
      if (hoveredTimeRef.current === null || hoveredTimeRef.current === last.time) {
        const initialIndValues: { uid: string; label: string; value: string; color: string }[] = [];
        for (const fn of liveIndicatorUpdatersRef.current) {
          const v = fn(bars);
          if (v) initialIndValues.push(v);
        }
        setReadout({
          time: last.time,
          open: last.open,
          high: last.high,
          low: last.low,
          close: last.close,
          volume: last.volume,
          change: chg,
          changePercent: prev.close !== 0 ? (chg / prev.close) * 100 : 0,
          indicatorValues: initialIndValues,
        });
      }

      // Restore viewport after pagination prepend or same-series rebuild, or frame readable candle width
      if (preserveViewportRangeRef.current) {
        chart.timeScale().setVisibleLogicalRange(preserveViewportRangeRef.current);
        preserveViewportRangeRef.current = null;
      } else if (existingRange) {
        chart.timeScale().setVisibleLogicalRange(existingRange);
      } else {
        // Always auto-fit price scale on initial load or symbol/timeframe switch so candles are never blank
        // Defer turning autoScale ON until any active touch/axis gesture completes so lightweight-charts clears scroll state cleanly
        safeSetAutoScale(priceScaleId === 'left' ? 'left' : 'right', true);
        if (chartSettingsRef.current.autoScale === false) {
          onUpdateChartSettingsRef.current?.({ autoScale: true });
        }
        const visibleBars = compactMobile ? 48 : 115;
        const fromIdx = Math.max(0, bars.length - visibleBars);
        chart.timeScale().setVisibleLogicalRange({
          from: fromIdx,
          to: bars.length + (compactMobile ? 4 : 6),
        });
      }

      // Corporate Event markers (Yahoo Finance dividend & split actions)
      if (chartSettings.showEvents !== false && mainSeriesRef.current) {
        fetch(`/api/market/events?symbol=${encodeURIComponent(pane.symbol)}`)
          .then((r) => r.json())
          .then((data: { events?: Array<{ time: number; kind: 'dividend' | 'split'; label: string; detail: string }> }) => {
            if (cancelled || !data?.events || data.events.length === 0 || !mainSeriesRef.current) return;
            const markers = data.events.map((ev) => ({
              time: ev.time as Time,
              position: ev.kind === 'dividend' ? ('belowBar' as const) : ('aboveBar' as const),
              color: ev.kind === 'dividend' ? '#d97706' : '#d97706',
              shape: ev.kind === 'dividend' ? ('circle' as const) : ('square' as const),
              text: `${ev.label} (${ev.detail})`,
            }));
            try {
              createSeriesMarkers(mainSeriesRef.current, markers);
            } catch {
              // Ignore marker error if series was disposed
            }
          })
          .catch(() => {
            // Optional events
          });
      }

      lastFramedSeriesKeyRef.current = seriesKey;
      setSeriesVersion((v) => (v + 1) % 100000);
      viewportSyncBusRef.current.forEach((fn) => fn());
    };

    rebuildSeries();

    return () => {
      cancelled = true;
    };
  }, [
    bars,
    pane.chartType,
    pane.indicators,
    pane.comparisons,
    pane.timeframe,
    chartSettings.priceScalePosition,
    chartSettings.showPriceLine,
    chartSettings.showEvents,
    resolvedColors.bullish,
    resolvedColors.bearish,
    resolvedColors.accent,
    resolvedColors.priceLine,
    resolvedColors.volumeUp,
    resolvedColors.volumeDown,
    instrument.precision,
    instrument.tickSize,
  ]);

  // 5. Modular live streaming updates without full series rebuild or reconnect churn
  useEffect(() => {
    if (!hasLoadedBars || replayActive) return;

    return marketAdapter.subscribeUpdates({
      symbol: pane.symbol,
      timeframe: pane.timeframe,
      providerId,
      getLatestBar: () => barsRef.current[barsRef.current.length - 1],
      onBarUpdate: (updated, updateSource) => {
        if (replayActiveRef.current) return;
        const current = barsRef.current;
        if (current.length === 0 || !mainSeriesRef.current) return;
        const lastBar = current[current.length - 1];

        // Strictly reject out-of-order / older timestamps so Lightweight Charts & barsRef stay valid
        if (updated.time < lastBar.time) {
          return;
        }

        if (updateSource === 'live') {
          setDataSource((prev) => (prev === 'live' ? prev : 'live'));
          setMarketStatus((prev) => (prev === 'open' ? prev : 'open'));
          setLastMarketTime(updated.time);
        }

        const isNewCandle = updated.time > lastBar.time;
        // Mutate in-place to avoid O(N) array copies on every live tick
        if (isNewCandle) {
          current.push(updated);
        } else {
          current[current.length - 1] = updated;
        }
        const nextBars = current;

        try {
          if (pane.chartType === 'line' || pane.chartType === 'area' || pane.chartType === 'baseline') {
            mainSeriesRef.current.update({ time: updated.time as Time, value: updated.close });
          } else if (pane.chartType === 'hlc-area') {
            mainSeriesRef.current.update({
              time: updated.time as Time,
              value: (updated.high + updated.low + updated.close) / 3,
            });
          } else if (pane.chartType === 'volume') {
            mainSeriesRef.current.update({
              time: updated.time as Time,
              value: updated.volume,
              color:
                updated.close >= updated.open ? resolvedColors.bullish : resolvedColors.bearish,
            });
          } else if (pane.chartType === 'heikin-ashi') {
            const haBars = calculateHeikinAshi(nextBars.slice(-10));
            const haLast = haBars[haBars.length - 1];
            if (haLast) {
              mainSeriesRef.current.update({
                time: haLast.time as Time,
                open: haLast.open,
                high: haLast.high,
                low: haLast.low,
                close: haLast.close,
              });
            }
          } else if (pane.chartType === 'renko') {
            const renkoBars = calculateRenko(nextBars.slice(-50));
            const rLast = renkoBars[renkoBars.length - 1];
            if (rLast) {
              mainSeriesRef.current.update({
                time: rLast.time as Time,
                open: rLast.open,
                high: rLast.high,
                low: rLast.low,
                close: rLast.close,
              });
            }
          } else {
            mainSeriesRef.current.update({
              time: updated.time as Time,
              open: updated.open,
              high: updated.high,
              low: updated.low,
              close: updated.close,
            });
          }

          if (volumeSeriesRef.current) {
            volumeSeriesRef.current.update({
              time: updated.time as Time,
              value: updated.volume,
              color:
                updated.close >= updated.open
                  ? resolvedColors.volumeUp
                  : resolvedColors.volumeDown,
            });
          }

          // Live-update all active overlay & oscillator indicators on tail window (250ms throttle)
          const nowForInd = Date.now();
          let liveIndValues: { uid: string; label: string; value: string; color: string }[] | null = null;
          if (
            liveIndicatorUpdatersRef.current.length > 0 &&
            (isNewCandle || nowForInd - lastIndUpdateMsRef.current >= 250)
          ) {
            lastIndUpdateMsRef.current = nowForInd;
            liveIndValues = [];
            for (const fn of liveIndicatorUpdatersRef.current) {
              try {
                const v = fn(nextBars);
                if (v) liveIndValues.push(v);
              } catch {
                // Ignore transient indicator series update error
              }
            }
          }

          // Preserve hovered historical candle readout; coalesce live readout updates with rAF
          if (hoveredTimeRef.current === null || hoveredTimeRef.current === updated.time) {
            const prev = nextBars.length > 1 ? nextBars[nextBars.length - 2] : updated;
            const chg = updated.close - prev.close;
            const nextIndVals = liveIndValues;
            if (readoutRafRef.current === null) {
              readoutRafRef.current = window.requestAnimationFrame(() => {
                readoutRafRef.current = null;
                setReadout((r) =>
                  r
                    ? {
                        ...r,
                        time: updated.time,
                        open: updated.open,
                        high: updated.high,
                        low: updated.low,
                        close: updated.close,
                        volume: updated.volume,
                        change: chg,
                        changePercent: prev.close !== 0 ? (chg / prev.close) * 100 : 0,
                        indicatorValues: nextIndVals ?? r.indicatorValues,
                      }
                    : null
                );
              });
            }
          }

          // Throttle parent notifications so live ticks don't re-render the entire workspace rapidly
          const nowMs = Date.now();
          if (isNewCandle || nowMs - lastParentNotifyRef.current >= 3000) {
            lastParentNotifyRef.current = nowMs;
            onBarsLoadedRef.current?.(
              pane.id,
              nextBars.slice(),
              updateSource,
              providerNameRef.current,
              'open'
            );
          }
        } catch {
          // Ignore transient update error during series swap
        }
      },
    });
  }, [
    providerId,
    hasLoadedBars,
    replayActive,
    pane.id,
    pane.symbol,
    pane.timeframe,
    pane.chartType,
    resolvedColors.bullish,
    resolvedColors.bearish,
    resolvedColors.volumeUp,
    resolvedColors.volumeDown,
  ]);

  // 5b. Sync active price alert lines onto the main price series
  useEffect(() => {
    const s = mainSeriesRef.current;
    if (!s) return;
    for (const pl of alertPriceLinesRef.current) {
      try {
        s.removePriceLine(pl);
      } catch {
        // Already disposed
      }
    }
    alertPriceLinesRef.current = [];
    draggableLinesRef.current = draggableLinesRef.current.filter((d) => d.kind !== 'alert');

    const matching = alerts.filter((a) => a.active && a.symbol.toUpperCase() === pane.symbol.toUpperCase());
    for (const al of matching) {
      try {
        const color = al.condition === 'above' ? resolvedColors.bullish : resolvedColors.bearish;
        const label = `Alert ${al.condition === 'above' ? '≥' : '≤'}`;
        const pl = s.createPriceLine({
          price: al.targetPrice,
          color,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: label,
        });
        alertPriceLinesRef.current.push(pl);
        draggableLinesRef.current.push({
          kind: 'alert',
          id: al.id,
          price: al.targetPrice,
          color,
          label,
          line: pl,
        });
      } catch {
        // Ignore if series swapped
      }
    }
  }, [alerts, pane.symbol, seriesVersion, resolvedColors.bullish, resolvedColors.bearish]);

  // 5b-ii. Fetch live Coinbase Spot ticker for crypto Perp/Spot Basis calculation (15s refresh)
  const baseCryptoCoin = useMemo(() => {
    if (instrument.assetClass !== 'crypto') return null;
    const raw = (instrument.coin || pane.symbol).toUpperCase().replace(/-SPOT$|-PERP$|-USD$|-USDT$/, '');
    const supported = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'AVAX', 'LINK', 'ADA', 'LTC', 'BCH', 'SUI', 'UNI', 'AAVE'];
    return supported.includes(raw) ? raw : null;
  }, [instrument.assetClass, instrument.coin, pane.symbol]);

  useEffect(() => {
    if (!baseCryptoCoin) {
      setSpotPrice(null);
      return;
    }
    let cancelled = false;
    let backoffUntil = 0;
    const loadSpot = async () => {
      if (document.visibilityState === 'hidden' || Date.now() < backoffUntil) return;
      try {
        const res = await fetch(`https://api.exchange.coinbase.com/products/${baseCryptoCoin}-USD/ticker`);
        if (res.status === 429) {
          backoffUntil = Date.now() + 30000;
          return;
        }
        if (!res.ok) return;
        const json = (await res.json()) as { price?: string };
        const p = Number(json.price);
        if (!cancelled && Number.isFinite(p) && p > 0) {
          setSpotPrice(p);
        }
      } catch {
        // Ignore transient ticker errors
      }
    };
    void loadSpot();
    const id = window.setInterval(loadSpot, 45000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [baseCryptoCoin]);

  // 5b-iii. Sync active Paper Trade entry, SL, and TP lines onto the main price series
  useEffect(() => {
    const s = mainSeriesRef.current;
    if (!s) return;
    for (const pl of paperPriceLinesRef.current) {
      try {
        s.removePriceLine(pl);
      } catch {
        // Already disposed
      }
    }
    paperPriceLinesRef.current = [];
    draggableLinesRef.current = draggableLinesRef.current.filter((d) => d.kind === 'alert');

    if (!showTradeOverlay) return;

    const openMatching = paperTrades.filter(
      (t) => t.status === 'open' && t.symbol.toUpperCase() === pane.symbol.toUpperCase()
    );
    const livePx = barsRef.current[barsRef.current.length - 1]?.close ?? 0;
    openMatching.forEach((tr, idx) => {
      // Primary open trade is rendered via TradingBracketOverlay with full interactive TP/Entry/SL bands
      if (idx === 0) return;
      const dir = tr.side === 'long' ? 1 : -1;
      const pnl = livePx > 0 ? (livePx - tr.entryPrice) * tr.qty * dir : 0;
      try {
        paperPriceLinesRef.current.push(
          s.createPriceLine({
            price: tr.entryPrice,
            color: tr.side === 'long' ? resolvedColors.bullish : resolvedColors.bearish,
            lineWidth: 2,
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: `${tr.side.toUpperCase()} ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(0)}`,
          })
        );
        if (tr.takeProfit && tr.takeProfit > 0) {
          const tpDiff = (tr.takeProfit - tr.entryPrice) * dir;
          const tpDollar = tpDiff * tr.qty;
          const tpPct = tr.entryPrice > 0 ? (tpDiff / tr.entryPrice) * 100 : 0;
          const tpTitle = `TP ${tpDollar >= 0 ? '+' : ''}$${tpDollar.toFixed(0)} (${tpPct >= 0 ? '+' : ''}${tpPct.toFixed(1)}%)`;
          const tpLine = s.createPriceLine({
            price: tr.takeProfit,
            color: resolvedColors.bullish,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: tpTitle,
          });
          paperPriceLinesRef.current.push(tpLine);
          draggableLinesRef.current.push({
            kind: 'tp',
            id: tr.id,
            price: tr.takeProfit,
            side: tr.side,
            entryPrice: tr.entryPrice,
            qty: tr.qty,
            color: resolvedColors.bullish,
            label: 'TP',
            line: tpLine,
          });
        }
        if (tr.stopLoss && tr.stopLoss > 0) {
          const slDiff = (tr.stopLoss - tr.entryPrice) * dir;
          const slDollar = slDiff * tr.qty;
          const slPct = tr.entryPrice > 0 ? (slDiff / tr.entryPrice) * 100 : 0;
          const slTitle = `SL ${slDollar >= 0 ? '+' : ''}$${slDollar.toFixed(0)} (${slPct >= 0 ? '+' : ''}${slPct.toFixed(1)}%)`;
          const slLine = s.createPriceLine({
            price: tr.stopLoss,
            color: resolvedColors.bearish,
            lineWidth: 1,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: slTitle,
          });
          paperPriceLinesRef.current.push(slLine);
          draggableLinesRef.current.push({
            kind: 'sl',
            id: tr.id,
            price: tr.stopLoss,
            side: tr.side,
            entryPrice: tr.entryPrice,
            qty: tr.qty,
            color: resolvedColors.bearish,
            label: 'SL',
            line: slLine,
          });
        }
      } catch {
        // Ignore transient swap error
      }
    });
  }, [paperTrades, pane.symbol, seriesVersion, showTradeOverlay, resolvedColors.bullish, resolvedColors.bearish]);

  // 5b-iv. Drag SL / TP / Alert price lines directly on chart canvas
  useEffect(() => {
    const onWindowMove = (e: PointerEvent) => {
      const drag = dragLineMetaRef.current;
      const chart = chartRef.current;
      const series = mainSeriesRef.current;
      const wrap = canvasWrapRef.current;
      if (!drag || !chart || !series || !wrap) return;
      const rect = wrap.getBoundingClientRect();
      let paneH = rect.height;
      try {
        paneH = chart.paneSize(0).height || rect.height;
      } catch {
        paneH = rect.height;
      }
      const clampedY = Math.max(8, Math.min(paneH - 8, e.clientY - rect.top));
      const rawPrice = series.coordinateToPrice(clampedY);
      if (rawPrice === null || !Number.isFinite(rawPrice) || rawPrice < 0) return;

      const nextPrice = Math.max(0, Number(Number(rawPrice).toFixed(instrument.precision)));
      if (!Number.isFinite(nextPrice) || nextPrice < 0) return;

      drag.price = nextPrice;
      drag.y = clampedY;
      let pnlText: string | undefined;
      if (drag.entryPrice && drag.side && drag.qty) {
        const dir = drag.side === 'long' ? 1 : -1;
        const diff = (nextPrice - drag.entryPrice) * dir;
        const dollar = diff * drag.qty;
        const pct = drag.entryPrice > 0 ? (diff / drag.entryPrice) * 100 : 0;
        pnlText = `${dollar >= 0 ? '+' : ''}$${dollar.toFixed(0)} (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;
      }
      try {
        drag.line.applyOptions({
          price: nextPrice,
          ...(pnlText ? { title: `${drag.label} ${pnlText}` } : {}),
        });
      } catch {
        // Ignore transient option update
      }
      setDraggingLine({
        kind: drag.kind,
        id: drag.id,
        price: nextPrice,
        y: clampedY,
        label: drag.label,
        color: drag.color,
        pnlText,
      });
    };

    const onWindowUp = () => {
      const drag = dragLineMetaRef.current;
      if (!drag) return;
      dragLineMetaRef.current = null;
      setDraggingLine(null);
      setHoveredLine(null);

      try {
        chartRef.current?.applyOptions({
          handleScroll: {
            mouseWheel: true,
            pressedMouseMove: true,
            horzTouchDrag: true,
            vertTouchDrag: true,
          },
          handleScale: {
            axisPressedMouseMove: {
              time: true,
              price: true,
            },
            axisDoubleClickReset: {
              time: true,
              price: false,
            },
            mouseWheel: true,
            pinch: true,
          },
        });
      } catch {
        // Ignore chart restore error
      }

      const finalPrice = drag.price;
      if (drag.kind === 'alert') {
        const refPx = barsRef.current[barsRef.current.length - 1]?.close ?? finalPrice;
        onUpdateAlert?.(drag.id, {
          targetPrice: finalPrice,
          condition: finalPrice >= refPx ? 'above' : 'below',
        });
      } else if (drag.kind === 'sl') {
        onUpdatePaperTrade?.(drag.id, { stopLoss: finalPrice });
      } else if (drag.kind === 'tp') {
        onUpdatePaperTrade?.(drag.id, { takeProfit: finalPrice });
      }
    };

    window.addEventListener('pointermove', onWindowMove);
    window.addEventListener('pointerup', onWindowUp);
    window.addEventListener('pointercancel', onWindowUp);
    return () => {
      window.removeEventListener('pointermove', onWindowMove);
      window.removeEventListener('pointerup', onWindowUp);
      window.removeEventListener('pointercancel', onWindowUp);
    };
  }, [instrument.precision, instrument.tickSize, onUpdateAlert, onUpdatePaperTrade]);

  // 5c. Bar Replay helpers (toggle, custom start candle, scrub, step forward, play loop)
  const enterReplayAtCount = (targetCount?: number) => {
    const source = fullBarsRef.current.length > 0 ? fullBarsRef.current : barsRef.current;
    if (source.length < 10) return;
    fullBarsRef.current = source;
    const defaultStart = Math.max(
      5,
      source.length - Math.min(50, Math.floor(source.length * 0.35))
    );
    const startIdx = Math.max(5, Math.min(source.length, targetCount ?? defaultStart));
    setReplayIndex(startIdx);
    replayIndexRef.current = startIdx;
    setReplayPlaying(false);
    setReplayActive(true);
    setBars(source.slice(0, startIdx));
  };

  const enterOrExitReplay = () => {
    if (replayActive) {
      setReplayPlaying(false);
      setReplayActive(false);
      if (fullBarsRef.current.length > 0) {
        setBars(fullBarsRef.current);
      }
      return;
    }
    enterReplayAtCount();
  };

  const scrubReplayTo = (targetCount: number) => {
    const full = fullBarsRef.current;
    if (!replayActive || full.length === 0) return;
    const clamped = Math.max(5, Math.min(full.length, Math.round(targetCount)));
    setReplayPlaying(false);
    setReplayIndex(clamped);
    replayIndexRef.current = clamped;
    setBars(full.slice(0, clamped));
  };

  const stepReplayForward = () => {
    const full = fullBarsRef.current;
    if (!replayActiveRef.current || full.length === 0) return;
    const idx = replayIndexRef.current;
    if (idx >= full.length) {
      setReplayPlaying(false);
      return;
    }
    const nextBar = full[idx];
    const nextCount = idx + 1;
    const nextSlice = full.slice(0, nextCount);
    barsRef.current = nextSlice;
    replayIndexRef.current = nextCount;
    setReplayIndex(nextCount);

    if (mainSeriesRef.current) {
      try {
        if (pane.chartType === 'line' || pane.chartType === 'area') {
          mainSeriesRef.current.update({ time: nextBar.time as Time, value: nextBar.close });
        } else if (pane.chartType === 'volume') {
          mainSeriesRef.current.update({
            time: nextBar.time as Time,
            value: nextBar.volume,
            color: nextBar.close >= nextBar.open ? resolvedColors.bullish : resolvedColors.bearish,
          });
        } else if (pane.chartType === 'heikin-ashi') {
          const ha = calculateHeikinAshi(nextSlice.slice(-10));
          const hl = ha[ha.length - 1];
          if (hl) {
            mainSeriesRef.current.update({
              time: hl.time as Time,
              open: hl.open,
              high: hl.high,
              low: hl.low,
              close: hl.close,
            });
          }
        } else {
          mainSeriesRef.current.update({
            time: nextBar.time as Time,
            open: nextBar.open,
            high: nextBar.high,
            low: nextBar.low,
            close: nextBar.close,
          });
        }
        if (volumeSeriesRef.current) {
          volumeSeriesRef.current.update({
            time: nextBar.time as Time,
            value: nextBar.volume,
            color: nextBar.close >= nextBar.open ? resolvedColors.volumeUp : resolvedColors.volumeDown,
          });
        }
        const vals: { uid: string; label: string; value: string; color: string }[] = [];
        for (const fn of liveIndicatorUpdatersRef.current) {
          const v = fn(nextSlice);
          if (v) vals.push(v);
        }
        const prev = nextSlice.length > 1 ? nextSlice[nextSlice.length - 2] : nextBar;
        const chg = nextBar.close - prev.close;
        setReadout({
          time: nextBar.time,
          open: nextBar.open,
          high: nextBar.high,
          low: nextBar.low,
          close: nextBar.close,
          volume: nextBar.volume,
          change: chg,
          changePercent: prev.close !== 0 ? (chg / prev.close) * 100 : 0,
          indicatorValues: vals,
        });
      } catch {
        // Ignore transient update errors
      }
    }

    onReplayBarStep?.(pane.symbol, nextBar);
    if (nextCount >= full.length) {
      setReplayPlaying(false);
    }
  };

  useEffect(() => {
    const px = replayActive ? readout?.close ?? bars[bars.length - 1]?.close ?? null : null;
    onReplayStateChange?.(pane.id, { active: replayActive, currentPrice: px });
  }, [replayActive, pane.id, readout?.close, bars.length, onReplayStateChange]);

  useEffect(() => {
    if (!replayActive || !replayPlaying) return;
    const ms = replaySpeed === 5 ? 180 : replaySpeed === 2 ? 420 : 850;
    const id = window.setInterval(stepReplayForward, ms);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayActive, replayPlaying, replaySpeed, pane.chartType]);

  const handleTakeSnapshot = () => {
    const chart = chartRef.current;
    if (!chart) return;
    try {
      const canvas = chart.takeScreenshot();
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `meridian-${pane.symbol}-${pane.timeframe}.png`;
      a.click();
    } catch {
      // Ignore screenshot errors on restricted browsers
    }
  };

  useEffect(() => {
    if (!registerSnapshotProvider) return;
    const capture = () =>
      new Promise<Blob | null>((resolve) => {
        try {
          const canvas = chartRef.current?.takeScreenshot();
          if (!canvas) {
            resolve(null);
            return;
          }
          if (typeof canvas.toBlob === 'function') {
            canvas.toBlob((blob) => resolve(blob), 'image/png');
          } else {
            resolve(null);
          }
        } catch {
          resolve(null);
        }
      });
    registerSnapshotProvider(capture);
    return () => registerSnapshotProvider(null);
  }, [registerSnapshotProvider]);

  useEffect(() => {
    if (snapshotCommand === undefined || snapshotCommand === lastSnapshotCmdRef.current) return;
    lastSnapshotCmdRef.current = snapshotCommand;
    handleTakeSnapshot();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshotCommand]);

  useEffect(() => {
    if (replayToggleNonce === undefined || replayToggleNonce === lastReplayNonceRef.current) return;
    lastReplayNonceRef.current = replayToggleNonce;
    enterOrExitReplay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayToggleNonce]);

  // 6. Execute Date Range navigation commands on active pane
  useEffect(() => {
    if (!dateRangeCommand || !isActive || !chartRef.current || bars.length === 0) return;
    if (dateRangeCommand.fitAll) {
      chartRef.current.timeScale().fitContent();
      return;
    }
    try {
      chartRef.current.timeScale().setVisibleRange({
        from: dateRangeCommand.fromTime as Time,
        to: dateRangeCommand.toTime as Time,
      });
    } catch {
      chartRef.current.timeScale().fitContent();
    }
  }, [dateRangeCommand, isActive, bars.length]);

  const handleZoom = (direction: 'in' | 'out' | 'fit') => {
    const chart = chartRef.current;
    if (!chart) return;
    const ts = chart.timeScale();
    if (direction === 'fit') {
      cancelSmoothViewport();
      ts.fitContent();
      return;
    }
    const base = smoothTimeTargetRef.current ?? ts.getVisibleLogicalRange();
    if (!base) return;
    const span = Math.max(4, base.to - base.from);
    const factor = direction === 'in' ? 0.78 : 1.28;
    const mid = (base.from + base.to) / 2;
    const nextSpan = Math.max(6, Math.min(Math.max(barsRef.current.length + 140, 480), span * factor));
    smoothTimeTargetRef.current = {
      from: mid - nextSpan / 2,
      to: mid + nextSpan / 2,
    };
    startSmoothViewportLoop();
  };

  const [countdownText, setCountdownText] = useState<string | null>(null);
  const isPositive = (readout?.change ?? 0) >= 0;
  const isBarBullish = (readout ? readout.close >= readout.open : true);
  const isMarketClosed = marketStatus === 'closed' && dataSource !== 'live';

  useEffect(() => {
    if (isMarketClosed || bars.length === 0 || timeframeSec > 86400) {
      setCountdownText(null);
      return;
    }
    const updateCountdown = () => {
      const latestBar = barsRef.current[barsRef.current.length - 1];
      if (!latestBar) {
        setCountdownText(null);
        return;
      }
      const nowSec = Math.floor(Date.now() / 1000);
      const barEnd = latestBar.time + timeframeSec;
      const remaining = Math.max(0, barEnd - nowSec);
      if (remaining > timeframeSec * 2) {
        setCountdownText(null);
        return;
      }
      const hrs = Math.floor(remaining / 3600);
      const mins = Math.floor((remaining % 3600) / 60);
      const secs = remaining % 60;
      setCountdownText(
        hrs > 0
          ? `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
          : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      );
    };
    updateCountdown();
    const id = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(id);
  }, [isMarketClosed, hasLoadedBars, pane.symbol, pane.timeframe, timeframeSec]);
  const lastUpdatedLabel = lastMarketTime
    ? formatChartTime(lastMarketTime, true, chartSettings.timezone || 'local')
    : undefined;
  const statusLabel = replayActive
    ? 'BAR REPLAY'
    : isMarketClosed
      ? 'MARKET CLOSED'
      : wsStatus === 'connected' || dataSource === 'live'
        ? 'LIVE DATA'
        : wsStatus === 'reconnecting'
          ? 'LIVE · Reconnecting'
          : wsStatus === 'connecting'
            ? 'LIVE · Connecting'
            : 'HISTORICAL DATA';
  const statusColor = isMarketClosed
    ? 'var(--text-secondary)'
    : wsStatus === 'connected' || dataSource === 'live'
      ? 'var(--bullish)'
      : wsStatus === 'reconnecting' || wsStatus === 'connecting'
        ? '#d97706'
        : 'var(--text-secondary)';

  const sessionGuide = useMemo(
    () => getMarketSessionGuide(instrument, marketStatus),
    [instrument, marketStatus, hasLoadedBars]
  );
  const sparseHintKey = `${pane.symbol}:${pane.timeframe}`;
  const isSparse1mFeed = useMemo(() => {
    if (pane.timeframe !== '1m' || instrument.assetClass === 'crypto' || bars.length < 20) {
      return false;
    }
    let flat = 0;
    for (const b of bars) {
      if (b.open === b.high && b.high === b.low && b.low === b.close) flat++;
    }
    return flat / bars.length >= 0.2;
  }, [bars, instrument.assetClass, pane.timeframe]);

  const latestMarketPrice =
    bars.length > 0 ? bars[bars.length - 1].close : readout?.close ?? 0;
  const desktopHeaderQuote = useMemo(() => {
    if (bars.length > 0) {
      return marketAdapter.getQuoteFromBars(pane.symbol, bars, dataSource);
    }
    return marketAdapter.getDailyQuote(pane.symbol);
  }, [pane.symbol, bars, dataSource]);
  const showDesktopPriceHeader = !compactMobile && (floatingTopBar || isFullscreen);
  const desktopHeaderLast =
    desktopHeaderQuote.last > 0 ? desktopHeaderQuote.last : latestMarketPrice;
  const desktopHeaderPositive = desktopHeaderQuote.change >= 0;
  const latestMarketPriceRef = useRef<number>(latestMarketPrice);
  latestMarketPriceRef.current = latestMarketPrice;
  const getLatestMarketPrice = useCallback(() => latestMarketPriceRef.current, []);
  const onRequestTextInputRef = useRef(onRequestTextInput);
  onRequestTextInputRef.current = onRequestTextInput;
  const handleDrawingRequestTextInput = useCallback(
    (point: DrawingPoint, tool?: 'text' | 'note' | 'callout', points?: DrawingPoint[]) => {
      onRequestTextInputRef.current(pane.id, pane.symbol, point, tool, points);
    },
    [pane.id, pane.symbol]
  );
  const openMatchingTrades = useMemo(
    () =>
      paperTrades.filter(
        (t) => t.status === 'open' && t.symbol.toUpperCase() === pane.symbol.toUpperCase()
      ),
    [paperTrades, pane.symbol]
  );
  const primaryOpenTrade = openMatchingTrades[0] ?? null;

  useEffect(() => {
    setPlannedBracket(null);
  }, [pane.symbol]);

  const computeSmartBracketOffsets = (px: number): { tpDist: number; slDist: number } => {
    const minStep =
      instrument.tickSize > 0
        ? instrument.tickSize * 2
        : Math.pow(10, -instrument.precision) * 2;
    const series = mainSeriesRef.current;
    const chart = chartRef.current;
    if (series && chart) {
      try {
        const h = chart.paneSize(0).height || 0;
        if (h > 80) {
          const pTop = series.coordinateToPrice(0);
          const pBottom = series.coordinateToPrice(h);
          if (pTop !== null && pBottom !== null) {
            const span = Math.abs(Number(pTop) - Number(pBottom));
            if (Number.isFinite(span) && span > minStep * 2) {
              const tpPx = Math.max(48, Math.min(h * 0.15, 96));
              const slPx = Math.max(44, Math.min(h * 0.11, 72));
              return {
                tpDist: Math.max(minStep, (span * tpPx) / h),
                slDist: Math.max(minStep, (span * slPx) / h),
              };
            }
          }
        }
      } catch {
        // Fall back to recent candle range
      }
    }
    const recent = barsRef.current.slice(-20);
    if (recent.length > 0) {
      const avgRange =
        recent.reduce((acc, b) => acc + Math.max(0, b.high - b.low), 0) / recent.length;
      if (avgRange > minStep) {
        return { tpDist: avgRange * 2.2, slDist: avgRange * 1.4 };
      }
    }
    return {
      tpDist: Math.max(minStep, px * 0.0025),
      slDist: Math.max(minStep, px * 0.0015),
    };
  };

  const openBracketPlanner = (side: 'long' | 'short' = 'long') => {
    const px = barsRef.current[barsRef.current.length - 1]?.close ?? latestMarketPrice;
    if (!px || px <= 0) return;
    const dir = side === 'long' ? 1 : -1;
    const { tpDist, slDist } = computeSmartBracketOffsets(px);
    toggleTradeOverlay(true);
    setPlannedBracket({
      side,
      takeProfit: Number((px + dir * tpDist).toFixed(instrument.precision)),
      stopLoss: Number((px - dir * slDist).toFixed(instrument.precision)),
    });
  };

  useEffect(() => {
    if (openBracketPlannerSignal) {
      openBracketPlanner(openBracketPlannerSignal.side);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openBracketPlannerSignal?.nonce]);

  useEffect(() => {
    onPlannedBracketChange?.(Boolean(plannedBracket));
  }, [plannedBracket, onPlannedBracketChange]);

  const flipPlannedSide = (nextSide: 'long' | 'short') => {
    const px = barsRef.current[barsRef.current.length - 1]?.close ?? latestMarketPrice;
    if (!px || px <= 0) return;
    setPlannedBracket((prev) => {
      if (!prev || prev.side === nextSide) return prev;
      const dir = nextSide === 'long' ? 1 : -1;
      const tpDist = prev.takeProfit !== undefined ? Math.abs(prev.takeProfit - px) : undefined;
      const slDist = prev.stopLoss !== undefined ? Math.abs(prev.stopLoss - px) : undefined;
      return {
        side: nextSide,
        takeProfit: tpDist ? Number((px + dir * tpDist).toFixed(instrument.precision)) : undefined,
        stopLoss: slDist ? Number((px - dir * slDist).toFixed(instrument.precision)) : undefined,
      };
    });
  };

  const activeBracket: ActiveBracketData | null = useMemo(() => {
    if (plannedBracket && latestMarketPrice > 0) {
      return {
        mode: 'planned',
        side: plannedBracket.side,
        entryPrice: latestMarketPrice,
        qty: quickNotional / latestMarketPrice,
        notionalUsd: quickNotional,
        takeProfit: plannedBracket.takeProfit,
        stopLoss: plannedBracket.stopLoss,
        liveMarketPrice: latestMarketPrice,
      };
    }
    if (primaryOpenTrade && latestMarketPrice > 0) {
      return {
        mode: 'open',
        tradeId: primaryOpenTrade.id,
        side: primaryOpenTrade.side,
        entryPrice: primaryOpenTrade.entryPrice,
        qty: primaryOpenTrade.qty,
        notionalUsd: primaryOpenTrade.notionalUsd,
        takeProfit: primaryOpenTrade.takeProfit,
        stopLoss: primaryOpenTrade.stopLoss,
        liveMarketPrice: latestMarketPrice,
      };
    }
    return null;
  }, [primaryOpenTrade, plannedBracket, latestMarketPrice, quickNotional]);

  const placeQuickOrder = (
    side: 'long' | 'short',
    opts?: { sl?: number; tp?: number; notional?: number; note?: string }
  ) => {
    const px = barsRef.current[barsRef.current.length - 1]?.close ?? latestMarketPrice;
    if (!px || px <= 0 || !onPlacePaperTrade) return;
    let sl = opts?.sl;
    let tp = opts?.tp;
    if (sl === undefined && tp === undefined && quickAutoBracket) {
      const { tpDist, slDist } = computeSmartBracketOffsets(px);
      const dir = side === 'long' ? 1 : -1;
      sl = Number((px - dir * slDist).toFixed(instrument.precision));
      tp = Number((px + dir * tpDist).toFixed(instrument.precision));
    }
    onPlacePaperTrade({
      symbol: pane.symbol,
      side,
      notionalUsd: opts?.notional ?? quickNotional,
      entryPrice: px,
      stopLoss: sl,
      takeProfit: tp,
      note: opts?.note ?? (replayActive ? 'Replay trade' : undefined),
    });
  };

  const handleExecutePositionDrawingRef = useRef<
    (side: 'long' | 'short', setupEntry: number, tp: number, sl: number, notionalUsd: number) => void
  >(() => {});
  handleExecutePositionDrawingRef.current = (
    side: 'long' | 'short',
    setupEntry: number,
    tp: number,
    sl: number,
    notionalUsd: number
  ) => {
    const px = barsRef.current[barsRef.current.length - 1]?.close ?? setupEntry;
    if (!px || px <= 0 || !onPlacePaperTrade) return;
    const validSl =
      Number.isFinite(sl) && sl >= 0 ? Number(sl.toFixed(instrument.precision)) : undefined;
    const validTp =
      Number.isFinite(tp) && tp >= 0 ? Number(tp.toFixed(instrument.precision)) : undefined;
    onPlacePaperTrade({
      symbol: pane.symbol,
      side,
      notionalUsd,
      entryPrice: px,
      stopLoss: validSl,
      takeProfit: validTp,
      note: 'From position setup',
    });
  };
  const handleExecutePositionDrawing = useCallback(
    (side: 'long' | 'short', setupEntry: number, tp: number, sl: number, notionalUsd: number) => {
      handleExecutePositionDrawingRef.current(side, setupEntry, tp, sl, notionalUsd);
    },
    []
  );

  const findDraggableHit = (clientX: number, clientY: number) => {
    const wrap = canvasWrapRef.current;
    const series = mainSeriesRef.current;
    const chart = chartRef.current;
    if (!wrap || !series || !chart || draggableLinesRef.current.length === 0) return null;
    const rect = wrap.getBoundingClientRect();
    let paneW = rect.width;
    let paneH = rect.height;
    let leftOffset = 0;
    try {
      const sz = chart.paneSize(0);
      paneW = sz.width;
      paneH = sz.height;
      leftOffset = chart.priceScale('left').width();
    } catch {
      return null;
    }
    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    if (relX < leftOffset || relX > leftOffset + paneW || relY < 0 || relY > paneH) {
      return null;
    }
    let best: (typeof draggableLinesRef.current)[number] | null = null;
    let bestDist = 10;
    let bestY = relY;
    for (const item of draggableLinesRef.current) {
      const coord = series.priceToCoordinate(item.price);
      if (coord === null || !Number.isFinite(coord)) continue;
      const dist = Math.abs(Number(coord) - relY);
      if (dist <= bestDist) {
        bestDist = dist;
        best = item;
        bestY = Number(coord);
      }
    }
    return best ? { item: best, y: bestY } : null;
  };

  const openContextMenuAt = (clientX: number, clientY: number) => {
    const wrap = canvasWrapRef.current;
    const series = mainSeriesRef.current;
    const chart = chartRef.current;
    if (!wrap || !series || !chart || barsRef.current.length === 0) return;
    const rect = wrap.getBoundingClientRect();
    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    const rawPrice = series.coordinateToPrice(relY);
    if (rawPrice === null || !Number.isFinite(rawPrice) || rawPrice <= 0) return;

    let leftOffset = 0;
    try {
      leftOffset = chart.priceScale('left').width();
    } catch {
      leftOffset = 0;
    }
    const logical = chart.timeScale().coordinateToLogical(relX - leftOffset);
    const barIndex =
      logical !== null && Number.isFinite(logical)
        ? Math.max(0, Math.min(barsRef.current.length - 1, Math.round(Number(logical))))
        : Math.max(0, barsRef.current.length - 1);

    const menuW = 224;
    const menuH = 260;
    const minTop = floatingTopBar ? 112 : 8;
    const x = Math.max(8, Math.min(rect.width - menuW - 8, relX));
    const y = Math.max(minTop, Math.min(rect.height - menuH - 8, relY));
    setIsContextMenuCollapsed(false);
    setContextMenu({
      x,
      y,
      price: Number(Number(rawPrice).toFixed(instrument.precision)),
      barIndex,
    });
  };

  const handleContextMenuGripPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (!contextMenu || !canvasWrapRef.current) return;
    contextMenuDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: contextMenu.x,
      origY: contextMenu.y,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleContextMenuGripPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!contextMenuDragRef.current || !canvasWrapRef.current || !contextMenu) return;
    e.stopPropagation();
    const wrapRect = canvasWrapRef.current.getBoundingClientRect();
    const menuEl = contextMenuRef.current;
    const menuRect = menuEl?.getBoundingClientRect();
    const menuW = menuRect ? menuRect.width : 224;
    const menuH = menuRect ? menuRect.height : (isContextMenuCollapsed ? 40 : 260);

    const dx = e.clientX - contextMenuDragRef.current.startX;
    const dy = e.clientY - contextMenuDragRef.current.startY;

    const nextX = Math.max(4, Math.min(wrapRect.width - menuW - 4, contextMenuDragRef.current.origX + dx));
    const nextY = Math.max(floatingTopBar ? 108 : 4, Math.min(wrapRect.height - menuH - 4, contextMenuDragRef.current.origY + dy));

    setContextMenu((prev) => (prev ? { ...prev, x: nextX, y: nextY } : null));
  };

  const handleContextMenuGripPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (contextMenuDragRef.current) {
      e.stopPropagation();
      contextMenuDragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handlePriceGuidelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (!contextMenu) return;
    contextMenuLineDragRef.current = {
      startY: e.clientY,
      origPrice: contextMenu.price,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handlePriceGuidelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!contextMenuLineDragRef.current || !canvasWrapRef.current || !contextMenu || !mainSeriesRef.current) return;
    e.stopPropagation();
    const wrapRect = canvasWrapRef.current.getBoundingClientRect();
    const relY = Math.max(0, Math.min(wrapRect.height, e.clientY - wrapRect.top));
    const newPrice = mainSeriesRef.current.coordinateToPrice(relY);
    if (newPrice !== null && Number.isFinite(newPrice) && newPrice > 0) {
      setContextMenu((prev) => (prev ? {
        ...prev,
        price: Number(Number(newPrice).toFixed(instrument.precision)),
      } : null));
    }
  };

  const handlePriceGuidelinePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (contextMenuLineDragRef.current) {
      e.stopPropagation();
      contextMenuLineDragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    if (!contextMenu) return;
    const handleResize = () => {
      const wrap = canvasWrapRef.current;
      const menuEl = contextMenuRef.current;
      if (!wrap || !menuEl) return;
      const wrapRect = wrap.getBoundingClientRect();
      const menuRect = menuEl.getBoundingClientRect();
      const maxX = Math.max(4, wrapRect.width - menuRect.width - 4);
      const maxY = Math.max(4, wrapRect.height - menuRect.height - 4);
      setContextMenu((prev) => {
        if (!prev) return null;
        if (prev.x > maxX || prev.y > maxY) {
          return {
            ...prev,
            x: Math.min(prev.x, maxX),
            y: Math.min(prev.y, maxY),
          };
        }
        return prev;
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [contextMenu]);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartPosRef.current = null;
  };

  const formatLinePnl = (item: (typeof draggableLinesRef.current)[number]): string | undefined =>
    formatLinePnlText({
      kind: item.kind,
      price: item.price,
      side: item.side,
      entryPrice: item.entryPrice,
      qty: item.qty,
    });

  const resetChartAxes = () => {
    const chart = chartRef.current;
    if (!chart) return;
    cancelSmoothViewport();
    try {
      const side = chartSettings.priceScalePosition === 'left' ? 'left' : 'right';
      // 1. Reset Y (price) axis to auto-fit (deferred if a touch/drag is still active)
      safeSetAutoScale(side, true);
      onUpdateChartSettings?.({ autoScale: true });

      // 2. Reset X (time) axis position & readable candle spacing
      chart.timeScale().resetTimeScale();
      const total = barsRef.current.length;
      if (total > 0) {
        const visibleBars = compactMobile ? 48 : 115;
        const fromIdx = Math.max(0, total - visibleBars);
        chart.timeScale().setVisibleLogicalRange({
          from: fromIdx,
          to: total + (compactMobile ? 4 : 6),
        });
      }
      if (viewportSyncBusRef.current.size > 0) {
        viewportSyncBusRef.current.forEach((fn) => fn());
      }
    } catch {
      // ignore
    }
  };

  // Detect double-click or double-tap on an indicator line or candle to open its settings
  const handleDoubleActivateCanvas = (clientX: number, clientY: number) => {
    if (activeToolRef.current !== 'cursor') return;
    const chart = chartRef.current;
    const series = mainSeriesRef.current;
    const wrap = canvasWrapRef.current;
    if (!chart || !series || !wrap) return;

    // 0. Early check: if a drawing was recently selected/interacted with, skip chart settings
    //    so double-tapping a drawing opens the drawing's inline toolbar instead of chart settings.
    const symbolDrawings = (drawings || []).filter(
      (d) => d.symbol.toUpperCase() === pane.symbol.toUpperCase() && d.visible !== false
    );
    if (symbolDrawings.length > 0) {
      try {
        const rect = wrap.getBoundingClientRect();
        const leftW = chart.priceScale('left').width();
        const relX = clientX - rect.left - leftW;
        const relY = clientY - rect.top;
        const distToSegment = (
          px: number,
          py: number,
          ax: number,
          ay: number,
          bx: number,
          by: number
        ) => {
          const dx = bx - ax;
          const dy = by - ay;
          const lenSq = dx * dx + dy * dy;
          const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
          return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
        };
        // Proper X+Y hit-test of each drawing in screen coordinates
        for (const d of symbolDrawings) {
          if (!d.points || d.points.length === 0) continue;
          const screenPts = d.points
            .map((pt) => {
              try {
                const y = series.priceToCoordinate(pt.price);
                const x = chart.timeScale().timeToCoordinate(pt.time as Time);
                if (y === null || x === null) return null;
                return { x: Number(x), y: Number(y) };
              } catch {
                return null;
              }
            })
            .filter((p): p is { x: number; y: number } => p !== null);
          if (screenPts.length === 0) continue;
          if (
            d.tool === 'rectangle' ||
            d.tool === 'ellipse' ||
            d.tool === 'gann-box'
          ) {
            if (screenPts.length >= 2) {
              const xs = screenPts.map((p) => p.x);
              const ys = screenPts.map((p) => p.y);
              const minX = Math.min(...xs) - 14;
              const maxX = Math.max(...xs) + 14;
              const minY = Math.min(...ys) - 14;
              const maxY = Math.max(...ys) + 14;
              if (relX >= minX && relX <= maxX && relY >= minY && relY <= maxY) return;
            }
          } else if (screenPts.length === 1) {
            if (Math.hypot(relX - screenPts[0].x, relY - screenPts[0].y) <= 20) return;
          } else {
            for (let i = 0; i < screenPts.length - 1; i += 1) {
              const a = screenPts[i];
              const b = screenPts[i + 1];
              if (distToSegment(relX, relY, a.x, a.y, b.x, b.y) <= 14) return;
            }
            if (Math.hypot(relX - screenPts[0].x, relY - screenPts[0].y) <= 16) return;
            const last = screenPts[screenPts.length - 1];
            if (Math.hypot(relX - last.x, relY - last.y) <= 16) return;
          }
        }
      } catch {
        // ignore
      }
    }

    // 1. Direct hovered indicator match from crosshair
    if (hoveredTargetRef.current?.kind === 'indicator') {
      onOpenIndicatorSettingsRef.current?.(hoveredTargetRef.current.uid);
      return;
    }

    // 2. Coordinate hit-test for touch double-tap or fast double-click
    try {
      const rect = wrap.getBoundingClientRect();
      const leftW = chart.priceScale('left').width();
      const relX = clientX - rect.left - leftW;
      const relY = clientY - rect.top;
      const logical = chart.timeScale().coordinateToLogical(relX);
      const currentBars = barsRef.current;
      if (logical !== null && Number.isFinite(logical) && currentBars.length > 0) {
        const idx = Math.max(0, Math.min(currentBars.length - 1, Math.round(Number(logical))));
        const bar = currentBars[idx];

        // Check nearby overlay indicators first (for touch / fast clicks)
        for (const [uid, meta] of indicatorSeriesLookupRef.current.entries()) {
          const indCfg = pane.indicators.find((i) => i.uid === uid);
          if (!indCfg || !indCfg.visible || indCfg.category !== 'overlay') continue;
          const pts = computeIndicatorPrimarySeries(indCfg, pane.indicators, currentBars);
          const match = pts.find((p) => p.time === bar.time);
          if (match) {
            const iy = meta.series.priceToCoordinate(match.value);
            if (iy !== null && Math.abs(Number(iy) - relY) <= 14) {
              onOpenIndicatorSettingsRef.current?.(uid);
              return;
            }
          }
        }

        // Check candle body/wick hit -> open Chart Settings
        const yHi = series.priceToCoordinate(bar.high);
        const yLo = series.priceToCoordinate(bar.low);
        if (yHi !== null && yLo !== null) {
          const topY = Math.min(Number(yHi), Number(yLo)) - 16;
          const botY = Math.max(Number(yHi), Number(yLo)) + 16;
          if (relY >= topY && relY <= botY) {
            onOpenChartSettingsRef.current?.();
            return;
          }
        }
      }
    } catch {
      // fallback to hoveredTargetRef
    }

    if (hoveredTargetRef.current?.kind === 'candle') {
      onOpenChartSettingsRef.current?.();
    }
  };

  const isPointInPriceScale = (clientX: number, clientY: number): boolean => {
    const wrap = canvasWrapRef.current;
    const chart = chartRef.current;
    if (!wrap || !chart) return false;
    try {
      const rect = wrap.getBoundingClientRect();
      const relX = clientX - rect.left;
      const relY = clientY - rect.top;
      const sz = chart.paneSize(0);
      const leftW = chart.priceScale('left').width();
      const rightW = chart.priceScale('right').width();
      if (relY < 0 || relY > sz.height) return false;
      if (chartSettings.priceScalePosition === 'left') {
        return leftW > 0 && relX >= 0 && relX <= leftW + 4;
      }
      return rightW > 0 && relX >= leftW + sz.width - 4;
    } catch {
      return false;
    }
  };

  const isPointInTimeScale = (clientX: number, clientY: number): boolean => {
    const wrap = canvasWrapRef.current;
    const chart = chartRef.current;
    if (!wrap || !chart) return false;
    try {
      const rect = wrap.getBoundingClientRect();
      const relY = clientY - rect.top;
      const sz = chart.paneSize(0);
      return relY > sz.height && relY <= rect.height;
    } catch {
      return false;
    }
  };

  const isPointInAxis = (clientX: number, clientY: number): boolean => {
    return isPointInPriceScale(clientX, clientY) || isPointInTimeScale(clientX, clientY);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerPanningRef.current) {
      const overPriceScale = isPointInPriceScale(e.clientX, e.clientY);
      if (overPriceScale !== isHoveringPriceScale) {
        setIsHoveringPriceScale(overPriceScale);
      }
    }

    // Smooth free 2D vertical panning when dragging intentionally up/down from autoScale mode
    const vp = freeVertPanRef.current;
    if (vp && pointerPanningRef.current && chartRef.current && mainSeriesRef.current) {
      const dxTotal = e.clientX - vp.startX;
      const dyTotal = e.clientY - vp.startY;
      if (!vp.unlocked && Math.abs(dyTotal) >= 18 && Math.abs(dyTotal) > Math.abs(dxTotal) * 1.2) {
        vp.unlocked = true;
        vp.lastY = e.clientY;
        try {
          chartRef.current.priceScale(vp.side).setAutoScale(false);
          if (chartSettingsRef.current.autoScale !== false) {
            onUpdateChartSettingsRef.current?.({ autoScale: false });
          }
        } catch {
          // ignore
        }
      } else if (vp.unlocked && vp.paneH > 0) {
        const dyStep = e.clientY - vp.lastY;
        vp.lastY = e.clientY;
        if (Math.abs(dyStep) >= 0.5) {
          try {
            const ps = chartRef.current.priceScale(vp.side);
            let range = ps.getVisibleRange();
            if (!range) {
              const topP = mainSeriesRef.current.coordinateToPrice(0);
              const botP = mainSeriesRef.current.coordinateToPrice(vp.paneH);
              if (topP !== null && botP !== null && topP !== botP) {
                range = {
                  from: Math.min(Number(topP), Number(botP)),
                  to: Math.max(Number(topP), Number(botP)),
                };
              }
            }
            if (range && Number.isFinite(range.from) && Number.isFinite(range.to)) {
              const invertDir = chartSettingsRef.current.invertScale ? -1 : 1;
              const frac = (dyStep / vp.paneH) * invertDir;
              if (
                chartSettingsRef.current.priceScaleMode === 'logarithmic' &&
                range.from > 0 &&
                range.to > 0
              ) {
                const logSpan = Math.log(range.to) - Math.log(range.from);
                const logShift = logSpan * frac;
                ps.setVisibleRange({
                  from: Math.exp(Math.log(range.from) + logShift),
                  to: Math.exp(Math.log(range.to) + logShift),
                });
              } else {
                const span = range.to - range.from;
                const shift = span * frac;
                ps.setVisibleRange({
                  from: range.from + shift,
                  to: range.to + shift,
                });
              }
              if (viewportSyncBusRef.current.size > 0) {
                viewportSyncBusRef.current.forEach((fn) => fn());
              }
            }
          } catch {
            // ignore
          }
        }
      }
    }

    if (isScalingAxisRef.current) {
      if (viewportSyncBusRef.current.size > 0) {
        viewportSyncBusRef.current.forEach((fn) => fn());
      }
      if (hasVisibleDrawingsRef.current && renderTickRafRef.current === null) {
        renderTickRafRef.current = window.requestAnimationFrame(() => {
          renderTickRafRef.current = null;
          setRenderTick((t) => (t + 1) % 100000);
        });
      }
    }
    if (touchStartPosRef.current) {
      const dx = e.clientX - touchStartPosRef.current.x;
      const dy = e.clientY - touchStartPosRef.current.y;
      if (Math.hypot(dx, dy) > 8) cancelLongPress();
    }
    if (dragLineMetaRef.current || activeTool !== 'cursor' || e.buttons !== 0) {
      if (hoveredLine) setHoveredLine(null);
      return;
    }
    const hit = findDraggableHit(e.clientX, e.clientY);
    if (hit) {
      setHoveredLine({
        kind: hit.item.kind,
        id: hit.item.id,
        price: hit.item.price,
        y: hit.y,
        label: hit.item.label,
        color: hit.item.color,
        pnlText: formatLinePnl(hit.item),
      });
    } else if (hoveredLine) {
      setHoveredLine(null);
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    cancelSmoothViewport();
    if (contextMenu) setContextMenu(null);

    if (isPointInAxis(e.clientX, e.clientY)) {
      const startedOnPriceScale = isPointInPriceScale(e.clientX, e.clientY);
      isScalingAxisRef.current = true;
      const stopAxisDrag = () => {
        isScalingAxisRef.current = false;
        window.removeEventListener('pointerup', stopAxisDrag);
        window.removeEventListener('pointercancel', stopAxisDrag);
        if (startedOnPriceScale && chartRef.current) {
          try {
            const side = chartSettingsRef.current.priceScalePosition === 'left' ? 'left' : 'right';
            const isAutoNow = chartRef.current.priceScale(side).options().autoScale;
            if (!isAutoNow && chartSettingsRef.current.autoScale !== false) {
              onUpdateChartSettingsRef.current?.({ autoScale: false });
            }
          } catch {
            // ignore
          }
        }
        scheduleFlushPendingAutoScale();
      };
      window.addEventListener('pointerup', stopAxisDrag);
      window.addEventListener('pointercancel', stopAxisDrag);

      if (e.pointerType === 'touch' && isPointInPriceScale(e.clientX, e.clientY)) {
        const now = Date.now();
        if (now - lastAxisTapRef.current < 320) {
          lastAxisTapRef.current = 0;
          pendingAxisResetRef.current = true;
          return;
        }
        lastAxisTapRef.current = now;
      }
    }

    if (activeTool !== 'cursor') return;

    if (e.button === 0) {
      const hit = findDraggableHit(e.clientX, e.clientY);
      if (hit) {
        e.preventDefault();
        e.stopPropagation();
        try {
          chartRef.current?.applyOptions({
            handleScroll: false,
            handleScale: false,
          });
        } catch {
          // Ignore chart option lock error
        }
        dragLineMetaRef.current = {
          kind: hit.item.kind,
          id: hit.item.id,
          side: hit.item.side,
          entryPrice: hit.item.entryPrice,
          qty: hit.item.qty,
          color: hit.item.color,
          label: hit.item.label,
          price: hit.item.price,
          y: hit.y,
          line: hit.item.line,
        };
        setDraggingLine({
          kind: hit.item.kind,
          id: hit.item.id,
          price: hit.item.price,
          y: hit.y,
          label: hit.item.label,
          color: hit.item.color,
          pnlText: formatLinePnl(hit.item),
        });
        return;
      }
    }

    if (e.pointerType !== 'touch' && !isPointInPriceScale(e.clientX, e.clientY) && !isPointInTimeScale(e.clientX, e.clientY)) {
      pointerPanningRef.current = true;
      setIsPanningChart(true);
      try {
        const side = chartSettingsRef.current.priceScalePosition === 'left' ? 'left' : 'right';
        const isAutoNow = chartRef.current?.priceScale(side).options().autoScale ?? true;
        const paneH = chartRef.current?.paneSize(0).height ?? 0;
        if (isAutoNow && paneH > 0) {
          freeVertPanRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            lastY: e.clientY,
            unlocked: false,
            side,
            paneH,
          };
        } else {
          freeVertPanRef.current = null;
        }
      } catch {
        freeVertPanRef.current = null;
      }
      const stopPointerPan = () => {
        pointerPanningRef.current = false;
        freeVertPanRef.current = null;
        setIsPanningChart(false);
        window.removeEventListener('pointerup', stopPointerPan);
        window.removeEventListener('pointercancel', stopPointerPan);
        scheduleFlushPendingAutoScale();
        flushPendingOlderBars();
      };
      window.addEventListener('pointerup', stopPointerPan);
      window.addEventListener('pointercancel', stopPointerPan);
    }

    if (e.pointerType === 'touch' && !isPointInAxis(e.clientX, e.clientY)) {
      const nowTap = Date.now();
      const prevTap = lastCanvasTapRef.current;
      if (
        prevTap &&
        nowTap - prevTap.time < 320 &&
        Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 26
      ) {
        lastCanvasTapRef.current = null;
        cancelLongPress();
        handleDoubleActivateCanvas(e.clientX, e.clientY);
        return;
      }
      lastCanvasTapRef.current = { time: nowTap, x: e.clientX, y: e.clientY };

      cancelLongPress();
      touchStartPosRef.current = { x: e.clientX, y: e.clientY };
      const cx = e.clientX;
      const cy = e.clientY;
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTimerRef.current = null;
        openContextMenuAt(cx, cy);
      }, 520);
    }
  };

  const activeLineOverlay = draggingLine ?? hoveredLine;
  const visibleOverlayIndicators = pane.indicators.filter(
    (i) => i.showInLegend !== false
  );
  const visibleOverlayComparisons = pane.comparisons.filter((c) => c.visible);

  return (
    <div
      onMouseDown={onSelectPane}
      className={`relative flex flex-col w-full h-full min-w-0 min-h-0 overflow-hidden select-none ${
        showPaneBorder ? 'rounded-2xl' : ''
      }`}
      style={{
        backgroundColor: resolvedColors.effectiveCanvasBg,
        border: showPaneBorder
          ? isActive
            ? `1.5px solid var(--accent-primary)`
            : `1px solid var(--border-color)`
          : undefined,
      }}
    >
      {/* Multi-pane symbol badge only (no duplicate toolbar inside the chart canvas) */}
      {!compactMobile && showPaneBorder && (
      <div
        className="flex items-center justify-between gap-2 px-3 py-1 z-20"
        style={{
          backgroundColor: resolvedColors.chartBg,
        }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelectPane();
            onOpenSymbolSearch?.();
          }}
          className="flex items-center gap-1.5 text-left hover:opacity-80 transition-opacity cursor-pointer"
          title="Switch symbol"
        >
          <span className="text-xs font-semibold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {pane.symbol}
          </span>
          <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
            {pane.timeframe}
          </span>
          <span className="text-[11px] font-medium" style={{ color: statusColor }}>
            {statusLabel}
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFullscreen();
          }}
          className="meridian-btn-icon w-7 h-7"
          title={isFullscreen ? 'Exit fullview' : 'Expand pane to fullview'}
          aria-label={isFullscreen ? 'Exit fullview' : 'Expand pane to fullview'}
        >
          {isFullscreen ? (
            <Minimize className="w-3.5 h-3.5" />
          ) : (
            <Maximize className="w-3.5 h-3.5" />
          )}
        </button>
      </div>
      )}

      {/* Low-liquidity 1m transparency hint (no synthetic bars) */}
      {isSparse1mFeed && dismissedSparseHintKey !== sparseHintKey && !loading && (
        <div
          className={`flex items-center justify-between gap-2 px-3 py-1 text-[11px] border-b z-20 ${
            floatingTopBar ? 'mt-[106px]' : ''
          }`}
          style={{
            backgroundColor: 'var(--bg-sidebar)',
            borderColor: 'var(--border-color)',
            color: 'var(--text-secondary)',
          }}
        >
          <span className="truncate">
            1m ticks on this exchange are sparse — switch to 5m for fuller candles
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {onSelectTimeframe && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectTimeframe('5m');
                }}
                className="px-2 py-0.5 rounded font-semibold text-[11px]"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent-primary)',
                }}
              >
                Switch to 5m
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDismissedSparseHintKey(sparseHintKey);
              }}
              className="p-0.5 rounded hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Dismiss 1m notice"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Chart Canvas & Synchronized SVG Drawing Layer */}
      <div
        ref={canvasWrapRef}
        className="relative flex-1 min-h-0 w-full select-none"
        onWheel={() => {
          wheelActiveRef.current = true;
          if (wheelIdleTimerRef.current !== null) {
            window.clearTimeout(wheelIdleTimerRef.current);
          }
          wheelIdleTimerRef.current = window.setTimeout(() => {
            wheelIdleTimerRef.current = null;
            wheelActiveRef.current = false;
            flushPendingOlderBars();
          }, 200);
        }}
        onTouchStart={() => {
          isTouchActiveRef.current = true;
        }}
        onTouchEnd={(e) => {
          if (syntheticTouchCancelRef.current) {
            syntheticTouchCancelRef.current = false;
            return;
          }
          if (e.touches.length === 0) {
            isTouchActiveRef.current = false;
            if (pendingAxisResetRef.current) {
              pendingAxisResetRef.current = false;
              window.setTimeout(() => {
                if (!isTouchActiveRef.current) resetChartAxes();
              }, 0);
            }
            scheduleFlushPendingAutoScale();
            flushPendingOlderBars();
          }
        }}
        onTouchCancel={(e) => {
          pendingAxisResetRef.current = false;
          if (e.touches.length === 0) {
            isTouchActiveRef.current = false;
          }
          // lightweight-charts 5.4 does not call _private__endScroll on touchcancel,
          // which can leave stale _scrollStartPoint state and throw in PriceScale._internal_scrollTo.
          // Forward a matching touchend so the library cleanly releases active touch/scroll state.
          try {
            if (typeof TouchEvent === 'function' && e.target && e.changedTouches.length > 0) {
              syntheticTouchCancelRef.current = true;
              const endEvt = new TouchEvent('touchend', {
                bubbles: true,
                cancelable: true,
                touches: Array.from(e.nativeEvent.touches),
                targetTouches: Array.from(e.nativeEvent.targetTouches),
                changedTouches: Array.from(e.nativeEvent.changedTouches),
              });
              e.target.dispatchEvent(endEvt);
              syntheticTouchCancelRef.current = false;
            }
          } catch {
            syntheticTouchCancelRef.current = false;
          }
          if (e.touches.length === 0) {
            scheduleFlushPendingAutoScale();
            flushPendingOlderBars();
          }
        }}
        onPointerMove={handleCanvasPointerMove}
        onPointerLeave={() => {
          if (isHoveringPriceScale) setIsHoveringPriceScale(false);
          if (hoveredIndicatorUid) setHoveredIndicatorUid(null);
          if (hoveredIndicatorDot) setHoveredIndicatorDot(null);
          hoveredTargetRef.current = null;
        }}
        onPointerDown={handleCanvasPointerDown}
        onPointerUp={cancelLongPress}
        onPointerCancel={cancelLongPress}
        onDoubleClick={(e) => {
          if (isPointInPriceScale(e.clientX, e.clientY)) {
            window.setTimeout(resetChartAxes, 0);
          } else if (isPointInTimeScale(e.clientX, e.clientY)) {
            chartRef.current?.timeScale().resetTimeScale();
          } else {
            handleDoubleActivateCanvas(e.clientX, e.clientY);
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          openContextMenuAt(e.clientX, e.clientY);
        }}
        style={{
          touchAction: 'none',
          cursor:
            draggingLine || isHoveringPriceScale
              ? 'ns-resize'
              : hoveredLine && activeTool === 'cursor'
                ? 'ns-resize'
                : hoveredIndicatorUid && activeTool === 'cursor'
                  ? 'pointer'
                  : isPanningChart
                    ? 'grabbing'
                    : activeTool === 'cursor'
                      ? 'grab'
                      : undefined,
        }}
      >
        <div ref={containerRef} className="w-full h-full" style={{ touchAction: 'none' }} />

        {/* Volume Profile Visible Range (VPVR) Horizontal Depth Overlay */}
        {chartSettings.showVolumeProfile && (() => {
          const vp = calculateVolumeProfile(bars.slice(-160));
          if (!vp || !mainSeriesRef.current || vp.maxVolume <= 0) return null;
          const series = mainSeriesRef.current;
          const maxW = 85;
          const isLeft = chartSettings.priceScalePosition === 'left';
          const scaleW = isLeft ? 0 : 54;
          return (
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-15 overflow-hidden"
              style={{
                right: scaleW + 2,
                width: maxW + 20,
              }}
            >
              {vp.bins.map((bin, i) => {
                let y: number | null = null;
                try {
                  const coord = series.priceToCoordinate(bin.price);
                  if (coord !== null && Number.isFinite(coord)) y = Number(coord);
                } catch {
                  y = null;
                }
                if (y === null) return null;
                const totalW = Math.max(2, (bin.totalVolume / vp.maxVolume) * maxW);
                const upW = bin.totalVolume > 0 ? (bin.upVolume / bin.totalVolume) * totalW : 0;
                const downW = Math.max(0, totalW - upW);
                const isPoc = Math.abs(bin.price - vp.pocPrice) < (bin.price * 0.0015);
                return (
                  <div
                    key={`vpvr-${i}`}
                    className="absolute right-0 flex items-center h-2 opacity-65"
                    style={{
                      top: Math.max(0, y - 4),
                      width: totalW,
                    }}
                  >
                    <div
                      className="h-full"
                      style={{
                        width: upW,
                        backgroundColor: 'var(--bullish)',
                      }}
                    />
                    <div
                      className="h-full"
                      style={{
                        width: downW,
                        backgroundColor: 'var(--bearish)',
                      }}
                    />
                    {isPoc && (
                      <div
                        className="absolute -left-14 h-0.5 w-14 opacity-90 shadow-sm"
                        style={{ backgroundColor: '#ef4444' }}
                        title={`Point of Control: ${formatPrice(vp.pocPrice, instrument.precision)}`}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* Reference-style desktop price header overlay */}
        {showDesktopPriceHeader && (
          <div
            className="pointer-events-none absolute z-25 flex items-stretch gap-2.5"
            style={{
              top: floatingTopBar ? 104 : 12,
              left: floatingTopBar ? 74 : 12,
            }}
          >
            <span
              className="w-[3px] rounded-full shrink-0"
              style={{
                backgroundColor: desktopHeaderPositive
                  ? resolvedColors.bullish
                  : resolvedColors.bearish,
                minHeight: 46,
              }}
              aria-hidden="true"
            />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenSymbolSearch?.();
              }}
              className="pointer-events-auto text-left min-w-0 group"
              title="Switch symbol"
              aria-label={`${pane.symbol} price ${formatPrice(desktopHeaderLast, instrument.precision)}. Switch symbol.`}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="font-mono-tabular text-[27px] leading-none font-bold tracking-tight transition-colors group-hover:text-[var(--accent-primary)]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {formatPrice(desktopHeaderLast, instrument.precision)}
                </span>
                <span
                  className="hidden xl:inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-semibold uppercase tracking-wide"
                  style={{
                    backgroundColor: hexToRgba(resolvedColors.chartBg, 0.82),
                    borderColor: 'var(--border-color)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span style={{ color: 'var(--text-primary)' }}>{pane.symbol}</span>
                  <span>·</span>
                  <span>{ASSET_CLASS_LABELS[instrument.assetClass]}</span>
                  <span>·</span>
                  <span className="font-mono-tabular">{pane.timeframe}</span>
                </span>
              </div>
              <div className="mt-1.5 flex items-center gap-2 font-mono-tabular text-[12.5px] font-semibold leading-none">
                <span
                  style={{
                    color: desktopHeaderPositive
                      ? resolvedColors.bullish
                      : resolvedColors.bearish,
                  }}
                >
                  {desktopHeaderPositive ? '+' : ''}
                  {formatPrice(desktopHeaderQuote.change, instrument.precision)} (
                  {desktopHeaderPositive ? '+' : ''}
                  {desktopHeaderQuote.changePercent.toFixed(2)}%)
                </span>
                <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  24h
                </span>
                <span
                  className="inline-flex items-center gap-1.5 text-[10px] font-semibold"
                  style={{ color: statusColor }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: statusColor }}
                  />
                  {statusLabel}
                </span>
              </div>
            </button>
          </div>
        )}

        {/* Compact mobile OHLC readout + vertical indicator legend overlay */}
        {compactMobile &&
          (chartSettings.showOhlcReadout !== false ||
            chartSettings.showIndicatorLegend !== false) && (
          <div
            className="pointer-events-none absolute left-2.5 z-25 flex flex-col items-start gap-1.5"
            style={{
              top: 'calc(env(safe-area-inset-top) + 44px)',
              maxWidth: 'min(64vw, 230px)',
            }}
          >
            {chartSettings.showOhlcReadout !== false && readout && (
              <div
                className="inline-flex max-w-full items-center gap-1.5 rounded-lg border px-2 py-1 text-[9.5px] font-mono-tabular leading-none shadow-sm"
                style={{
                  backgroundColor: hexToRgba(resolvedColors.chartBg, 0.88),
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-secondary)',
                  backdropFilter: 'blur(8px)',
                }}
              >
                <span className="flex items-center gap-0.5" style={{ color: 'var(--text-muted)' }}>
                  <span className="font-semibold opacity-70">O</span>
                  <span style={{ color: isBarBullish ? resolvedColors.bullish : resolvedColors.bearish }}>
                    {formatPrice(readout.open, instrument.precision)}
                  </span>
                </span>
                <span className="flex items-center gap-0.5" style={{ color: 'var(--text-muted)' }}>
                  <span className="font-semibold opacity-70">H</span>
                  <span style={{ color: isBarBullish ? resolvedColors.bullish : resolvedColors.bearish }}>
                    {formatPrice(readout.high, instrument.precision)}
                  </span>
                </span>
                <span className="flex items-center gap-0.5" style={{ color: 'var(--text-muted)' }}>
                  <span className="font-semibold opacity-70">L</span>
                  <span style={{ color: isBarBullish ? resolvedColors.bullish : resolvedColors.bearish }}>
                    {formatPrice(readout.low, instrument.precision)}
                  </span>
                </span>
                <span className="flex items-center gap-0.5" style={{ color: 'var(--text-muted)' }}>
                  <span className="font-semibold opacity-70">C</span>
                  <span
                    className="font-semibold"
                    style={{ color: isBarBullish ? resolvedColors.bullish : resolvedColors.bearish }}
                  >
                    {formatPrice(readout.close, instrument.precision)}
                  </span>
                </span>
                {isPaginating && <span style={{ color: 'var(--text-muted)' }}>…</span>}
              </div>
            )}
            {chartSettings.showIndicatorLegend !== false &&
              (visibleOverlayIndicators.length > 0 || visibleOverlayComparisons.length > 0) && (
              <div className="flex w-full flex-col items-start gap-1">
                {visibleOverlayIndicators.length > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMobileIndicatorsCollapsed((v) => !v);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[9px] font-semibold uppercase tracking-wider leading-none shadow-sm"
                    style={{
                      backgroundColor: hexToRgba(resolvedColors.chartBg, 0.9),
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-muted)',
                      backdropFilter: 'blur(8px)',
                    }}
                    aria-expanded={!mobileIndicatorsCollapsed}
                    aria-label={mobileIndicatorsCollapsed ? 'Expand indicators list' : 'Collapse indicators list'}
                    title={mobileIndicatorsCollapsed ? 'Show indicators' : 'Hide indicator list'}
                  >
                    <Layers className="w-2.5 h-2.5" />
                    <span>Indicators</span>
                    <span
                      className="rounded-full px-1 py-[1px] text-[8px] font-bold font-mono-tabular"
                      style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                    >
                      {visibleOverlayIndicators.length}
                    </span>
                    {(() => {
                      const hiddenCount = visibleOverlayIndicators.filter((ind) => {
                        const hiddenByTf =
                          ind.visibleTimeframes &&
                          ind.visibleTimeframes.length > 0 &&
                          !ind.visibleTimeframes.includes(pane.timeframe);
                        return ind.visible === false || Boolean(hiddenByTf);
                      }).length;
                      return hiddenCount > 0 ? (
                        <span
                          className="rounded-full px-1 py-[1px] text-[8px] font-bold font-mono-tabular"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                        >
                          {hiddenCount} hidden
                        </span>
                      ) : null;
                    })()}
                    {mobileIndicatorsCollapsed ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronUp className="w-3 h-3" />
                    )}
                  </button>
                )}

                {!mobileIndicatorsCollapsed && visibleOverlayIndicators.length > 0 && (
                  <div
                    className="no-scrollbar pointer-events-auto flex w-full flex-col items-start gap-0.5 overflow-y-auto overscroll-contain pr-0.5"
                    style={{ maxHeight: 'min(144px, 26vh)' }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                  >
                    {visibleOverlayIndicators.map((ind) => {
                      const liveReadout = readout?.indicatorValues.find((v) => v.uid === ind.uid);
                      const paramSummary = Object.values(ind.params).join(', ');
                      const hiddenByTf =
                        ind.visibleTimeframes &&
                        ind.visibleTimeframes.length > 0 &&
                        !ind.visibleTimeframes.includes(pane.timeframe);
                      const isHidden = ind.visible === false || Boolean(hiddenByTf);
                      return (
                        <div
                          key={ind.uid}
                          className={`flex max-w-full items-center gap-0.5 rounded-full border py-[2px] pl-1.5 pr-0.5 text-[9px] font-medium leading-none shadow-sm transition-all ${
                            isHidden ? 'opacity-60' : ''
                          }`}
                          style={{
                            backgroundColor: hexToRgba(resolvedColors.chartBg, isHidden ? 0.72 : 0.9),
                            borderColor: isHidden ? 'var(--border-color)' : hexToRgba(ind.color, 0.35),
                            borderStyle: isHidden ? 'dashed' : 'solid',
                            backdropFilter: 'blur(8px)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const now = performance.now();
                              const prev = lastIndicatorTapRef.current;
                              if (prev && prev.uid === ind.uid && now - prev.time < 340) {
                                lastIndicatorTapRef.current = null;
                                onOpenIndicatorSettings?.(ind.uid);
                              } else {
                                lastIndicatorTapRef.current = { uid: ind.uid, time: now };
                              }
                            }}
                            className="flex min-w-0 flex-1 items-center gap-1 rounded-full py-0.5 text-left cursor-pointer transition-opacity hover:opacity-80"
                            title={`Double-tap ${ind.name} to open settings`}
                            aria-label={`Double-tap ${ind.name} to open settings`}
                          >
                            <span
                              className="inline-block h-3 w-[2.5px] rounded-full shrink-0"
                              style={{ backgroundColor: ind.color }}
                            />
                            <span
                              className={`truncate text-[9px] font-semibold leading-none ${
                                isHidden ? 'line-through opacity-60' : ''
                              }`}
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {ind.name}
                            </span>
                            {paramSummary && (
                              <span
                                className="truncate font-mono-tabular text-[8px] font-medium leading-none"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                ({paramSummary})
                              </span>
                            )}
                            {liveReadout && !isHidden && (
                              <span
                                className="ml-auto shrink-0 font-mono-tabular text-[9px] font-semibold leading-none"
                                style={{ color: ind.color }}
                              >
                                {liveReadout.value}
                              </span>
                            )}
                          </button>
                          {onUpdateIndicator && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isHidden) {
                                  onUpdateIndicator(ind.uid, {
                                    visible: true,
                                    ...(hiddenByTf ? { visibleTimeframes: [] } : {}),
                                  });
                                } else {
                                  onUpdateIndicator(ind.uid, { visible: false });
                                }
                              }}
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-surface-hover)] active:scale-90"
                              style={{
                                color: isHidden ? 'var(--accent-primary)' : 'var(--text-secondary)',
                                backgroundColor: isHidden ? 'var(--accent-soft)' : 'transparent',
                              }}
                              title={isHidden ? `Show ${ind.name}` : `Hide ${ind.name}`}
                              aria-label={isHidden ? `Show ${ind.name}` : `Hide ${ind.name}`}
                              aria-pressed={!isHidden}
                            >
                              {isHidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>
                          )}
                          {onOpenIndicatorSettings && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenIndicatorSettings(ind.uid);
                              }}
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-surface-hover)] active:scale-90"
                              style={{ color: 'var(--text-secondary)' }}
                              title={`${ind.name} settings`}
                              aria-label={`Open ${ind.name} settings`}
                            >
                              <Settings className="w-3 h-3" />
                            </button>
                          )}
                          {onRemoveIndicator && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveIndicator(ind.uid);
                              }}
                              className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--bg-surface-hover)] active:scale-90"
                              style={{ color: 'var(--bearish)' }}
                              title={`Remove ${ind.name}`}
                              aria-label={`Remove ${ind.name}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {!mobileIndicatorsCollapsed && visibleOverlayComparisons.map((comp) => (
                  <span
                    key={comp.symbol}
                    className="pointer-events-auto inline-flex max-w-full items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium leading-none shadow-sm"
                    style={{
                      backgroundColor: hexToRgba(resolvedColors.chartBg, 0.9),
                      borderColor: 'var(--border-color)',
                      color: comp.color,
                      backdropFilter: 'blur(8px)',
                    }}
                  >
                    <span className="truncate">vs {comp.symbol}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Top-Right Compact Trade Overlay Toggle & Object Tree Pill */}
        {(() => {
          const rightPos =
            chartSettings.priceScalePosition === 'left'
              ? 8
              : (chartRef.current?.priceScale('right').width() || 66) + 6;
          const symbolDrawings = drawings.filter(
            (d) => d.symbol.toUpperCase() === pane.symbol.toUpperCase()
          );
          const openLivePnl =
            primaryOpenTrade && latestMarketPrice > 0
              ? (latestMarketPrice - primaryOpenTrade.entryPrice) *
                primaryOpenTrade.qty *
                (primaryOpenTrade.side === 'long' ? 1 : -1)
              : null;

          const showCompactTradeButton =
            chartSettings.showTradeButton !== false &&
            Boolean(onPlacePaperTrade) &&
            !primaryOpenTrade;
          if (!showCompactTradeButton && !primaryOpenTrade && !plannedBracket && symbolDrawings.length === 0) {
            return null;
          }

          const baseTopOffset = floatingTopBar ? 106 : 8;
          return (
            <div
              className="absolute z-30 flex items-center gap-1"
              style={{
                top: compactMobile ? 6 : showTradeDock && !plannedBracket ? baseTopOffset + 38 : baseTopOffset,
                right: rightPos,
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
            >
              {symbolDrawings.length > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setObjectTreeOpen((v) => !v);
                  }}
                  className="h-6 px-1.5 rounded border text-[10px] font-semibold flex items-center gap-1 transition-colors"
                  style={{
                    backgroundColor: objectTreeOpen
                      ? 'var(--accent-soft)'
                      : hexToRgba(resolvedColors.chartBg, 0.88),
                    borderColor: objectTreeOpen ? 'var(--accent-primary)' : 'var(--border-color)',
                    color: objectTreeOpen ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                  title="Object Tree — show, hide, lock, or delete drawings"
                  aria-label="Toggle drawings object tree"
                >
                  <Layers className="w-3 h-3" />
                  <span>{symbolDrawings.length}</span>
                </button>
              )}

              {(primaryOpenTrade || plannedBracket) && onPlacePaperTrade && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleTradeOverlay();
                  }}
                  className="h-6 px-2 rounded border text-[10px] font-semibold flex items-center gap-1 transition-colors font-mono-tabular"
                  style={{
                    backgroundColor: showTradeOverlay
                      ? 'var(--accent-soft)'
                      : hexToRgba(resolvedColors.chartBg, 0.92),
                    borderColor: showTradeOverlay
                      ? 'var(--accent-primary)'
                      : openLivePnl !== null
                        ? openLivePnl >= 0
                          ? resolvedColors.bullish
                          : resolvedColors.bearish
                        : 'var(--border-color)',
                    color: showTradeOverlay
                      ? 'var(--accent-primary)'
                      : openLivePnl !== null
                        ? openLivePnl >= 0
                          ? resolvedColors.bullish
                          : resolvedColors.bearish
                        : 'var(--text-secondary)',
                  }}
                  title={
                    showTradeOverlay
                      ? 'Hide trade buttons & SL/TP overlay to see chart clearly'
                      : 'Show trade buttons & SL/TP overlay'
                  }
                >
                  {showTradeOverlay ? (
                    <>
                      <EyeOff className="w-3 h-3" />
                      <span>Hide</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3 h-3" />
                      <span>
                        {openLivePnl !== null
                          ? `${openLivePnl >= 0 ? '+' : '-'}$${Math.abs(openLivePnl).toFixed(2)}`
                          : 'Show'}
                      </span>
                    </>
                  )}
                </button>
              )}

              {showCompactTradeButton && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (plannedBracket) {
                      setPlannedBracket(null);
                      setShowTradeDock(false);
                    } else {
                      setShowTradeDock(true);
                      toggleTradeOverlay(true);
                      openBracketPlanner('long');
                    }
                  }}
                  className="h-6 px-2 rounded border text-[10px] font-semibold transition-colors"
                  style={{
                    backgroundColor:
                      plannedBracket || showTradeDock
                        ? 'var(--accent-soft)'
                        : hexToRgba(resolvedColors.chartBg, 0.88),
                    borderColor: plannedBracket || showTradeDock ? 'var(--accent-primary)' : 'var(--border-color)',
                    color: plannedBracket || showTradeDock ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                  title="Toggle TradingView-style SL/TP order bracket"
                >
                  {plannedBracket ? 'Cancel' : 'Trade'}
                </button>
              )}
            </div>
          );
        })()}

        {/* Floating Object Tree Drawer for Current Symbol Drawings */}
        {objectTreeOpen && (() => {
          const symbolDrawings = drawings.filter(
            (d) => d.symbol.toUpperCase() === pane.symbol.toUpperCase()
          );
          const q = objectTreeQuery.trim().toLowerCase();
          const filteredDrawings = symbolDrawings.filter((d) => {
            if (!q) return true;
            const label = (d.name || d.text || getDrawingToolLabel(d.tool) || '').toLowerCase();
            const toolName = getDrawingToolLabel(d.tool).toLowerCase();
            return label.includes(q) || toolName.includes(q);
          });
          const visibleCount = symbolDrawings.filter((d) => d.visible !== false).length;
          return (
            <div
              className="meridian-floating-rail meridian-popover-enter absolute z-35 w-[276px] max-w-[calc(100vw-16px)] max-h-[min(72dvh,400px)] flex flex-col rounded-2xl overflow-hidden text-[11px]"
              style={{
                top: compactMobile ? 34 : floatingTopBar ? 144 : 74,
                right:
                  chartSettings.priceScalePosition === 'left'
                    ? 8
                    : (chartRef.current?.priceScale('right').width() || 66) + 6,
                color: 'var(--text-primary)',
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              role="dialog"
              aria-label={`Object tree for ${pane.symbol}`}
            >
              <div
                className="flex items-center justify-between gap-2 px-3 py-2.5 border-b shrink-0"
                style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                  >
                    <Layers className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold text-[11.5px] leading-tight truncate">
                      Object Tree
                    </div>
                    <div className="text-[9.5px] leading-tight mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                      {pane.symbol} · {symbolDrawings.length} object{symbolDrawings.length === 1 ? '' : 's'}
                      {symbolDrawings.length > 0 ? ` · ${visibleCount} visible` : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setObjectTreeOpen(false)}
                  className="meridian-btn-icon w-6 h-6 shrink-0"
                  aria-label="Close object tree"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {symbolDrawings.length > 0 && (
                <div
                  className="px-2.5 py-2 border-b shrink-0"
                  style={{ borderColor: 'var(--border-color)' }}
                >
                  <div
                    className="flex items-center gap-1.5 h-7 px-2 rounded-lg border focus-within:border-[var(--accent-primary)] transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-color)',
                    }}
                  >
                    <Search className="w-3 h-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      value={objectTreeQuery}
                      onChange={(e) => setObjectTreeQuery(e.target.value)}
                      placeholder="Search objects..."
                      className="w-full bg-transparent text-[10.5px] focus:outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />
                    {objectTreeQuery && (
                      <button
                        type="button"
                        onClick={() => setObjectTreeQuery('')}
                        className="p-0.5 rounded hover:bg-[var(--bg-surface-hover)] shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                        aria-label="Clear object search"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div
                className="flex-1 min-h-0 overflow-y-auto divide-y"
                style={{ borderColor: 'var(--border-color)' }}
              >
                {symbolDrawings.length === 0 ? (
                  <div
                    className="px-3 py-6 text-center text-[10.5px] leading-relaxed"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    No drawing objects on {pane.symbol} yet.
                    <br />
                    Pick a drawing tool to add one.
                  </div>
                ) : filteredDrawings.length === 0 ? (
                  <div
                    className="px-3 py-6 text-center text-[10.5px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    No objects match &ldquo;{objectTreeQuery}&rdquo;.
                  </div>
                ) : (
                  filteredDrawings.map((d) => {
                    const hidden = d.visible === false;
                    const title = d.name || d.text || getDrawingToolLabel(d.tool);
                    return (
                      <div
                        key={d.id}
                        className="group/obj flex items-center justify-between gap-2 pl-2.5 pr-1.5 py-2 transition-colors hover:bg-[var(--bg-surface-hover)]"
                        style={{
                          borderColor: 'var(--border-color)',
                          backgroundColor: hidden ? 'var(--bg-surface)' : undefined,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (!onUpdateDrawing) return;
                            setObjectTreeSettingsId(d.id);
                            setObjectTreeOpen(false);
                          }}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left"
                          title={onUpdateDrawing ? 'Click to rename or edit object settings' : title}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: d.color,
                              opacity: hidden ? 0.35 : 1,
                              boxShadow: '0 0 0 1.5px var(--bg-panel)',
                            }}
                          />
                          <span className="min-w-0">
                            <span
                              className={`block truncate text-[11.5px] font-medium leading-tight ${
                                hidden ? 'line-through opacity-50' : ''
                              }`}
                            >
                              {title}
                            </span>
                            <span
                              className="block truncate text-[9.5px] leading-tight mt-0.5"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {getDrawingToolLabel(d.tool)}
                              {d.locked ? ' · Locked' : ''}
                            </span>
                          </span>
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {onUpdateDrawing && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setObjectTreeSettingsId(d.id);
                                  setObjectTreeOpen(false);
                                }}
                                className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-panel)]"
                                style={{ color: 'var(--text-secondary)' }}
                                title="Rename & drawing settings"
                                aria-label="Rename and edit drawing settings"
                              >
                                <Settings className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateDrawing(d.id, { visible: hidden })}
                                className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-panel)]"
                                style={{ color: hidden ? 'var(--text-muted)' : 'var(--text-secondary)' }}
                                title={hidden ? 'Show drawing' : 'Hide drawing'}
                                aria-label={hidden ? 'Show drawing' : 'Hide drawing'}
                              >
                                {hidden ? (
                                  <EyeOff className="w-3.5 h-3.5" />
                                ) : (
                                  <Eye className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onUpdateDrawing(d.id, { locked: !d.locked })}
                                className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-panel)]"
                                style={{
                                  color: d.locked ? 'var(--accent-primary)' : 'var(--text-secondary)',
                                }}
                                title={d.locked ? 'Unlock drawing' : 'Lock drawing'}
                                aria-label={d.locked ? 'Unlock drawing' : 'Lock drawing'}
                              >
                                {d.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                              </button>
                            </>
                          )}
                          {onRemoveDrawing && (
                            <button
                              type="button"
                              onClick={() => onRemoveDrawing(d.id)}
                              className="w-7 h-7 rounded-lg flex items-center justify-center transition-colors hover:bg-[var(--bg-panel)]"
                              style={{ color: 'var(--bearish)' }}
                              title="Delete drawing"
                              aria-label="Delete drawing"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
              {symbolDrawings.length > 0 && (
                <div
                  className="px-2.5 py-1.5 border-t flex items-center justify-between gap-2 shrink-0"
                  style={{
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-muted)',
                  }}
                >
                  {onClearPaneDrawings ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (!confirmClearObjects) {
                          setConfirmClearObjects(true);
                          window.setTimeout(() => setConfirmClearObjects(false), 2500);
                          return;
                        }
                        setConfirmClearObjects(false);
                        onClearPaneDrawings();
                      }}
                      className="text-[9.5px] font-semibold px-2 h-6 rounded-md border transition-colors flex items-center gap-1"
                      style={{
                        borderColor: confirmClearObjects
                          ? 'var(--bearish)'
                          : 'var(--border-color)',
                        backgroundColor: confirmClearObjects
                          ? 'var(--bearish-soft)'
                          : 'transparent',
                        color: confirmClearObjects ? 'var(--bearish)' : 'var(--text-secondary)',
                      }}
                      title="Clear all drawings on this chart"
                    >
                      <Trash2 className="w-3 h-3" />
                      {confirmClearObjects ? 'Confirm clear?' : 'Clear all'}
                    </button>
                  ) : (
                    <span>Tap an object to rename or edit</span>
                  )}
                  <span className="font-mono-tabular shrink-0">
                    {filteredDrawings.length}/{symbolDrawings.length}
                  </span>
                </div>
              )}
            </div>
          );
        })()}

        {/* Translucent Floating Desktop On-Chart OHLC Readout + Indicator & Comparison Overlay */}
        {!compactMobile &&
          (Boolean(readout) ||
            visibleOverlayIndicators.length > 0 ||
            visibleOverlayComparisons.length > 0) && (
          <div
            className="pointer-events-none absolute z-25 flex flex-col items-start gap-0.5 max-w-[60%]"
            style={{
              top: showDesktopPriceHeader ? (floatingTopBar ? 162 : 66) : 8,
              left: showDesktopPriceHeader ? (floatingTopBar ? 76 : 12) : 8,
            }}
          >
            {readout && (() => {
              const barBullish = readout.close >= readout.open;
              const barColor = barBullish ? resolvedColors.bullish : resolvedColors.bearish;
              return (
                <div
                  className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded px-1.5 py-0.5 font-mono-tabular text-[11px] leading-tight"
                  style={{
                    backgroundColor: hexToRgba(resolvedColors.chartBg, 0.78),
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {pane.symbol}
                  </span>
                  <span>
                    <span style={{ color: 'var(--text-muted)' }}>O</span>{' '}
                    <span style={{ color: barColor }}>
                      {formatPrice(readout.open, instrument.precision)}
                    </span>
                  </span>
                  <span>
                    <span style={{ color: 'var(--text-muted)' }}>H</span>{' '}
                    <span style={{ color: barColor }}>
                      {formatPrice(readout.high, instrument.precision)}
                    </span>
                  </span>
                  <span>
                    <span style={{ color: 'var(--text-muted)' }}>L</span>{' '}
                    <span style={{ color: barColor }}>
                      {formatPrice(readout.low, instrument.precision)}
                    </span>
                  </span>
                  <span>
                    <span style={{ color: 'var(--text-muted)' }}>C</span>{' '}
                    <span className="font-semibold" style={{ color: barColor }}>
                      {formatPrice(readout.close, instrument.precision)}
                    </span>
                  </span>
                  <span>
                    <span style={{ color: 'var(--text-muted)' }}>V</span>{' '}
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {formatCompactVolume(readout.volume)}
                    </span>
                  </span>
                </div>
              );
            })()}
            {visibleOverlayIndicators.map((ind) => {
              const liveReadout = readout?.indicatorValues.find((v) => v.uid === ind.uid);
              const paramSummary = Object.values(ind.params).join(', ');
              const hiddenByTf =
                ind.visibleTimeframes &&
                ind.visibleTimeframes.length > 0 &&
                !ind.visibleTimeframes.includes(pane.timeframe);
              const isDimmed = !ind.visible || Boolean(hiddenByTf);
              const isHoveredInd = hoveredIndicatorUid === ind.uid;
              return (
                <div
                  key={ind.uid}
                  className={`pointer-events-auto group/ind inline-flex items-center gap-1 font-mono-tabular px-1.5 py-0.5 rounded text-[11px] transition-colors hover:bg-[var(--bg-surface-hover)] ${isDimmed ? 'opacity-55' : ''}`}
                  style={{
                    backgroundColor: isHoveredInd
                      ? 'var(--accent-soft)'
                      : hexToRgba(resolvedColors.chartBg, 0.78),
                    boxShadow: isHoveredInd ? `0 0 0 1px ${ind.color}` : 'none',
                  }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenIndicatorSettings?.(ind.uid);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 cursor-pointer"
                    title={`Click to open ${ind.name} settings`}
                    aria-label={`Open ${ind.name} settings`}
                  >
                    <span
                      className="inline-block w-2 h-0.5 rounded-full"
                      style={{ backgroundColor: ind.color }}
                    />
                    <span
                      className={`group-hover/ind:text-[var(--text-primary)] ${isDimmed ? 'line-through' : ''}`}
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {ind.name}
                      {paramSummary ? `(${paramSummary})` : ''}
                    </span>
                    {liveReadout && !isDimmed && (
                      <span className="font-medium ml-0.5" style={{ color: ind.color }}>
                        {liveReadout.value}
                      </span>
                    )}
                  </button>
                  <div
                    className="inline-flex items-center gap-0.5 ml-1 pl-1 border-l opacity-70 transition-opacity group-hover/ind:opacity-100"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    {onUpdateIndicator && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateIndicator(ind.uid, { visible: !ind.visible });
                        }}
                        className="p-1 rounded hover:bg-[var(--bg-panel)] transition-colors"
                        style={{ color: 'var(--text-secondary)' }}
                        title={ind.visible ? 'Hide indicator' : 'Show indicator'}
                        aria-label={ind.visible ? `Hide ${ind.name}` : `Show ${ind.name}`}
                      >
                        {ind.visible ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenIndicatorSettings?.(ind.uid);
                      }}
                      className="p-1 rounded hover:bg-[var(--bg-panel)] transition-colors"
                      style={{ color: 'var(--text-secondary)' }}
                      title={`${ind.name} settings`}
                      aria-label={`Open ${ind.name} settings`}
                    >
                      <Settings className="w-3 h-3" />
                    </button>
                    {onRemoveIndicator && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveIndicator(ind.uid);
                        }}
                        className="p-1 rounded hover:bg-[var(--bg-panel)] transition-colors"
                        style={{ color: 'var(--bearish)' }}
                        title={`Remove ${ind.name}`}
                        aria-label={`Remove ${ind.name}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {visibleOverlayComparisons.map((comp) => (
              <span key={comp.symbol} className="inline-flex items-center gap-1 font-mono-tabular">
                <span
                  className="inline-block w-2 h-0.5 rounded-full"
                  style={{ backgroundColor: comp.color }}
                />
                <span style={{ color: comp.color }}>vs {comp.symbol} (%)</span>
              </span>
            ))}
          </div>
        )}

        {/* Crisp Hover Point Indicator when hovering an Indicator Line before Double-Clicking */}
        {hoveredIndicatorDot && activeTool === 'cursor' && !isPanningChart && (
          <div
            className="pointer-events-none absolute z-25"
            style={{
              left: hoveredIndicatorDot.x - 8,
              top: hoveredIndicatorDot.y - 8,
            }}
          >
            <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true">
              <circle cx={8} cy={8} r={7} fill={hoveredIndicatorDot.color} fillOpacity={0.22} />
              <circle
                cx={8}
                cy={8}
                r={4}
                fill="#ffffff"
                stroke={hoveredIndicatorDot.color}
                strokeWidth={2}
              />
            </svg>
          </div>
        )}

        {/* TradingView-Style Two-Line Price Scale Countdown Badge & Auto / Log Corner Toggles */}
        {chartRef.current && (() => {
          const chart = chartRef.current;
          const series = mainSeriesRef.current;
          let paneH = 0;
          let leftW = 0;
          let rightW = 0;
          let timeH = 0;
          try {
            paneH = chart.paneSize(0).height;
            leftW = chart.priceScale('left').width();
            rightW = chart.priceScale('right').width();
            timeH = chart.timeScale().height();
          } catch {
            return null;
          }
          const isLeft = chartSettings.priceScalePosition === 'left';
          const scaleW = isLeft ? leftW : rightW;
          if (paneH <= 0 || scaleW <= 0) return null;

          let liveY: number | null = null;
          if (series && latestMarketPrice > 0 && countdownText) {
            try {
              const coord = series.priceToCoordinate(latestMarketPrice);
              if (coord !== null && Number.isFinite(coord)) liveY = Number(coord);
            } catch {
              liveY = null;
            }
          }
          const latestBar = bars[bars.length - 1];
          const liveBull = latestBar ? latestBar.close >= latestBar.open : isBarBullish;
          const badgeColor = liveBull ? resolvedColors.bullish : resolvedColors.bearish;
          const countdownTop =
            liveY !== null
              ? Math.max(2, Math.min(paneH - 18, liveY + 9))
              : null;

          return (
            <>
              {countdownText && countdownTop !== null && (
                <div
                  className="pointer-events-none absolute z-15 flex items-center justify-center font-mono-tabular text-[10px] font-semibold text-white rounded-b-[3px]"
                  style={{
                    top: countdownTop,
                    ...(isLeft ? { left: 1, width: Math.max(44, scaleW - 2) } : { right: 1, width: Math.max(44, scaleW - 2) }),
                    height: 15,
                    backgroundColor: badgeColor,
                  }}
                  title="Time remaining in current candle"
                >
                  {countdownText}
                </div>
              )}

              {onUpdateChartSettings && timeH > 0 && (compactMobile || isFullscreen) && (
                <div
                  className="absolute z-20 flex items-center gap-0.5"
                  style={{
                    bottom: 2,
                    ...(isLeft ? { left: 2 } : { right: 2 }),
                  }}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => onUpdateChartSettings({ autoScale: !chartSettings.autoScale })}
                    className="h-[18px] px-1.5 rounded text-[10px] font-mono-tabular font-bold transition-colors"
                    style={{
                      backgroundColor: chartSettings.autoScale ? 'var(--accent-soft)' : 'transparent',
                      color: chartSettings.autoScale ? 'var(--accent-primary)' : 'var(--text-muted)',
                    }}
                    title="Toggle Auto-fit price scale (or double-tap axis)"
                  >
                    A
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateChartSettings({
                        priceScaleMode:
                          chartSettings.priceScaleMode === 'logarithmic' ? 'normal' : 'logarithmic',
                      })
                    }
                    className="h-[18px] px-1 rounded text-[10px] font-mono-tabular font-bold transition-colors"
                    style={{
                      backgroundColor:
                        chartSettings.priceScaleMode === 'logarithmic'
                          ? 'var(--accent-soft)'
                          : 'transparent',
                      color:
                        chartSettings.priceScaleMode === 'logarithmic'
                          ? 'var(--accent-primary)'
                          : 'var(--text-muted)',
                    }}
                    title="Toggle Logarithmic price scale"
                  >
                    L
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateChartSettings({
                        priceScaleMode:
                          chartSettings.priceScaleMode === 'percentage' ? 'normal' : 'percentage',
                      })
                    }
                    className="h-[18px] px-1 rounded text-[10px] font-mono-tabular font-bold transition-colors"
                    style={{
                      backgroundColor:
                        chartSettings.priceScaleMode === 'percentage'
                          ? 'var(--accent-soft)'
                          : 'transparent',
                      color:
                        chartSettings.priceScaleMode === 'percentage'
                          ? 'var(--accent-primary)'
                          : 'var(--text-muted)',
                    }}
                    title="Toggle Percentage price scale"
                  >
                    %
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateChartSettings({
                        priceScaleMode:
                          chartSettings.priceScaleMode === 'indexed-to-100' ? 'normal' : 'indexed-to-100',
                      })
                    }
                    className="h-[18px] px-1 rounded text-[10px] font-mono-tabular font-bold transition-colors"
                    style={{
                      backgroundColor:
                        chartSettings.priceScaleMode === 'indexed-to-100'
                          ? 'var(--accent-soft)'
                          : 'transparent',
                      color:
                        chartSettings.priceScaleMode === 'indexed-to-100'
                          ? 'var(--accent-primary)'
                          : 'var(--text-muted)',
                    }}
                    title="Toggle Indexed to 100 price scale"
                  >
                    100
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateChartSettings({
                        invertScale: !chartSettings.invertScale,
                      })
                    }
                    className="h-[18px] px-1 rounded text-[10px] font-mono-tabular font-bold transition-colors"
                    style={{
                      backgroundColor: chartSettings.invertScale
                        ? 'var(--accent-soft)'
                        : 'transparent',
                      color: chartSettings.invertScale
                        ? 'var(--accent-primary)'
                        : 'var(--text-muted)',
                    }}
                    title="Invert price scale"
                  >
                    Inv
                  </button>
                </div>
              )}
            </>
          );
        })()}

        {/* TradingView-Style Interactive TP / Entry / SL Bracket System */}
        {activeBracket && showTradeOverlay && onPlacePaperTrade && (
          <TradingBracketOverlay
            chart={chartRef.current}
            mainSeries={mainSeriesRef.current}
            bracket={activeBracket}
            symbol={pane.symbol}
            precision={instrument.precision}
            tickSize={instrument.tickSize}
            priceScalePosition={chartSettings.priceScalePosition}
            chartBg={resolvedColors.chartBg}
            compactMobile={compactMobile}
            accountEquity={paperEquity}
            onChangeSide={flipPlannedSide}
            onUpdateTakeProfit={(nextTp) => {
              if (activeBracket.mode === 'open' && activeBracket.tradeId) {
                onUpdatePaperTrade?.(activeBracket.tradeId, { takeProfit: nextTp });
              } else {
                setPlannedBracket((prev) => (prev ? { ...prev, takeProfit: nextTp } : prev));
              }
            }}
            onUpdateStopLoss={(nextSl) => {
              if (activeBracket.mode === 'open' && activeBracket.tradeId) {
                onUpdatePaperTrade?.(activeBracket.tradeId, { stopLoss: nextSl });
              } else {
                setPlannedBracket((prev) => (prev ? { ...prev, stopLoss: nextSl } : prev));
              }
            }}
            onUpdateNotional={(nextNotional) => setQuickNotional(nextNotional)}
            onExecutePlannedOrder={(setupNote) => {
              if (!plannedBracket) return;
              placeQuickOrder(plannedBracket.side, {
                sl: plannedBracket.stopLoss,
                tp: plannedBracket.takeProfit,
                notional: quickNotional,
                note: setupNote,
              });
              setPlannedBracket(null);
            }}
            onPartialClose={
              activeBracket.mode === 'open' && activeBracket.tradeId && onPartialClosePaperTrade
                ? () => onPartialClosePaperTrade(activeBracket.tradeId!, latestMarketPrice, 0.5)
                : undefined
            }
            onHideOverlay={() => toggleTradeOverlay(false)}
            onCloseBracket={() => {
              if (activeBracket.mode === 'open' && activeBracket.tradeId) {
                onClosePaperTrade?.(activeBracket.tradeId, latestMarketPrice);
              } else {
                setPlannedBracket(null);
                if (compactMobile) setShowTradeDock(false);
              }
            }}
          />
        )}

        {/* Sleek TradingView-Style One-Click Buy / Sell Quick Trade Pills (when not planning bracket on mobile) */}
        {showTradeDock && !plannedBracket && !compactMobile && onPlacePaperTrade && latestMarketPrice > 0 && (
          <div
            className="absolute z-25 flex flex-col gap-1 items-end"
            style={{
              top: floatingTopBar ? 106 : 8,
              right: chartSettings.priceScalePosition === 'left' ? 12 : 76,
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center gap-1 p-0.5 rounded-md border shadow-sm text-[11px]"
              style={{
                backgroundColor: hexToRgba(resolvedColors.chartBg, 0.94),
                borderColor: 'var(--border-color)',
              }}
            >
              <button
                type="button"
                onClick={() => openBracketPlanner('short')}
                className="h-7 px-2 rounded-sm font-mono-tabular font-semibold text-white transition-opacity hover:opacity-90 whitespace-nowrap flex flex-col items-center justify-center leading-none"
                style={{ backgroundColor: resolvedColors.bearish }}
                title="Preview & drag SL / TP bracket on chart before confirming Sell"
              >
                <span className="text-[9px] opacity-85 font-medium">Sell</span>
                <span className="text-[10.5px]">{formatPrice(latestMarketPrice, instrument.precision)}</span>
              </button>
              <select
                value={quickNotional}
                onChange={(e) => setQuickNotional(Number(e.target.value))}
                className="h-7 px-1 rounded-sm border font-mono-tabular text-[10px] bg-transparent focus:outline-none"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
                aria-label="Quick order size USD"
              >
                <option value={500}>$500</option>
                <option value={1000}>$1k</option>
                <option value={2500}>$2.5k</option>
                <option value={5000}>$5k</option>
                <option value={10000}>$10k</option>
              </select>
              <button
                type="button"
                onClick={() => openBracketPlanner('long')}
                className="h-7 px-1.5 rounded-sm border text-[9.5px] font-semibold whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
                style={{
                  borderColor: 'var(--border-color)',
                  color: 'var(--accent-primary)',
                }}
                title="Preview & drag interactive SL / TP bracket on chart before placing order"
              >
                SL/TP
              </button>
              <button
                type="button"
                onClick={() => openBracketPlanner('long')}
                className="h-7 px-2 rounded-sm font-mono-tabular font-semibold text-white transition-opacity hover:opacity-90 whitespace-nowrap flex flex-col items-center justify-center leading-none"
                style={{ backgroundColor: resolvedColors.bullish }}
                title="Preview & drag SL / TP bracket on chart before confirming Buy"
              >
                <span className="text-[9px] opacity-85 font-medium">Buy</span>
                <span className="text-[10.5px]">{formatPrice(latestMarketPrice, instrument.precision)}</span>
              </button>
            </div>
          </div>
        )}

        {/* Interactive Drag Handle Pill with Live $ & % P&L for Alert, SL, or TP Line */}
        {activeLineOverlay && activeTool === 'cursor' && (
          <div
            className="absolute z-25 flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border shadow-sm text-[10px] font-mono-tabular cursor-ns-resize touch-none select-none"
            style={{
              top: Math.max(floatingTopBar ? 110 : 6, activeLineOverlay.y - 11),
              right: chartSettings.priceScalePosition === 'left' ? 12 : 76,
              backgroundColor: 'var(--bg-panel)',
              borderColor: activeLineOverlay.color,
              color: 'var(--text-primary)',
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onPointerDown={(e) => {
              e.stopPropagation();
              e.preventDefault();
              const targetItem = draggableLinesRef.current.find(
                (it) => it.id === activeLineOverlay.id && it.kind === activeLineOverlay.kind
              );
              if (targetItem) {
                try {
                  chartRef.current?.applyOptions({
                    handleScroll: false,
                    handleScale: false,
                  });
                } catch {
                  // Ignore
                }
                dragLineMetaRef.current = {
                  kind: targetItem.kind,
                  id: targetItem.id,
                  side: targetItem.side,
                  entryPrice: targetItem.entryPrice,
                  qty: targetItem.qty,
                  color: targetItem.color,
                  label: targetItem.label,
                  price: targetItem.price,
                  y: activeLineOverlay.y,
                  line: targetItem.line,
                };
                setDraggingLine({
                  kind: targetItem.kind,
                  id: targetItem.id,
                  price: targetItem.price,
                  y: activeLineOverlay.y,
                  label: targetItem.label,
                  color: targetItem.color,
                  pnlText: formatLinePnl(targetItem),
                });
              }
            }}
          >
            <span className="font-semibold" style={{ color: activeLineOverlay.color }}>
              {draggingLine ? 'Moving ' : 'Drag '}
              {activeLineOverlay.label}
            </span>
            <span>{formatPrice(activeLineOverlay.price, instrument.precision)}</span>
            {activeLineOverlay.pnlText && (
              <span className="font-semibold" style={{ color: activeLineOverlay.color }}>
                {activeLineOverlay.pnlText}
              </span>
            )}
            {!draggingLine && (
              <button
                type="button"
                onClick={() => {
                  if (activeLineOverlay.kind === 'alert') {
                    onDeleteAlert?.(activeLineOverlay.id);
                  } else if (activeLineOverlay.kind === 'sl') {
                    onUpdatePaperTrade?.(activeLineOverlay.id, { stopLoss: undefined });
                  } else if (activeLineOverlay.kind === 'tp') {
                    onUpdatePaperTrade?.(activeLineOverlay.id, { takeProfit: undefined });
                  }
                  setHoveredLine(null);
                }}
                className="p-0.5 rounded hover:bg-[var(--bg-surface-hover)]"
                style={{ color: 'var(--text-muted)' }}
                title={`Remove ${activeLineOverlay.label}`}
                aria-label={`Remove ${activeLineOverlay.label}`}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* Intraday Trading Session Killzone Overlay (Asia / London / New York UTC) */}
        {chartSettings.showSessions &&
          timeframeSec < 86400 &&
          chartRef.current &&
          bars.length > 0 &&
          (() => {
            const chart = chartRef.current;
            const ts = chart.timeScale();
            let paneW = 0;
            let paneH = 0;
            let leftOffset = 0;
            try {
              const sz = chart.paneSize(0);
              paneW = sz.width;
              paneH = sz.height;
              leftOffset = chart.priceScale('left').width();
            } catch {
              return null;
            }
            if (paneW <= 0 || paneH <= 0) return null;
            const firstT = bars[0].time;
            const lastT = bars[bars.length - 1].time;
            const startDay = Math.floor(firstT / 86400) * 86400;
            const endDay = Math.floor(lastT / 86400) * 86400;
            const sessions: { startH: number; endH: number; label: string; color: string }[] = [
              { startH: 0, endH: 8, label: 'Asia', color: 'rgba(217, 119, 6, 0.08)' },
              { startH: 8, endH: 16, label: 'London', color: 'rgba(245, 158, 11, 0.08)' },
              { startH: 13.5, endH: 20, label: 'NY', color: 'rgba(16, 185, 129, 0.08)' },
            ];
            const rects: React.ReactNode[] = [];
            for (let day = startDay; day <= endDay; day += 86400) {
              for (const ses of sessions) {
                const sT = day + Math.floor(ses.startH * 3600);
                const eT = day + Math.floor(ses.endH * 3600);
                if (eT < firstT || sT > lastT) continue;
                const x1 = ts.timeToCoordinate(Math.max(sT, firstT) as Time);
                const x2 = ts.timeToCoordinate(Math.min(eT, lastT) as Time);
                if (x1 === null || x2 === null) continue;
                const rx = Math.min(x1, x2);
                const rw = Math.abs(x2 - x1);
                if (rw < 4) continue;
                rects.push(
                  <g key={`${day}-${ses.label}`}>
                    <rect x={rx} y={0} width={rw} height={paneH} fill={ses.color} />
                    <text
                      x={rx + 4}
                      y={12}
                      fontSize={9}
                      fontFamily="var(--font-mono)"
                      fill="var(--text-muted)"
                    >
                      {ses.label}
                    </text>
                  </g>
                );
              }
            }
            return (
              <svg
                width={paneW}
                height={paneH}
                className="pointer-events-none"
                style={{ position: 'absolute', top: 0, left: leftOffset, zIndex: 4 }}
              >
                {rects}
              </svg>
            );
          })()}

        {/* Synchronized Multi-Chart Crosshair Hairline */}
        {chartSettings.syncCrosshair &&
          syncedCrosshairTime !== null &&
          chartRef.current &&
          hoveredTimeRef.current === null &&
          (() => {
            try {
              const x = chartRef.current.timeScale().timeToCoordinate(syncedCrosshairTime as Time);
              const sz = chartRef.current.paneSize(0);
              const leftOffset = chartRef.current.priceScale('left').width();
              if (x === null || x < 0 || x > sz.width) return null;
              return (
                <div
                  className="pointer-events-none"
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: leftOffset + x,
                    width: 1,
                    borderLeft: `1px dashed ${resolvedColors.crosshair}`,
                    opacity: 0.75,
                    zIndex: 15,
                  }}
                />
              );
            } catch {
              return null;
            }
          })()}

        <DrawingLayer
          chart={chartRef.current}
          mainSeries={mainSeriesRef.current}
          bars={bars}
          timeframeSeconds={timeframeSec}
          precision={instrument.precision}
          paneId={pane.id}
          symbol={pane.symbol}
          activeTool={activeTool}
          magnetMode={chartSettings.magnetMode}
          snapMode={chartSettings.snapMode || (chartSettings.magnetMode ? 'weak' : 'off')}
          angleSnap={Boolean(chartSettings.angleSnap)}
          drawings={drawings}
          drawingColor={drawingColor}
          drawingLineWidth={drawingLineWidth}
          drawingLineStyle={drawingLineStyle}
          drawingsVisible={drawingsVisible}
          onAddDrawing={onAddDrawing}
          onUpdateDrawing={onUpdateDrawing}
          onRemoveDrawing={onRemoveDrawing}
          onRequestTextInput={handleDrawingRequestTextInput}
          onEditDrawingText={onEditDrawingText}
          onToolComplete={onToolComplete}
          onExecutePositionDrawing={
            onPlacePaperTrade ? handleExecutePositionDrawing : undefined
          }
          onCreateAlert={onAddAlert}
          getLatestMarketPrice={getLatestMarketPrice}
          viewportSyncBusRef={viewportSyncBusRef}
          renderTick={0}
          floatingTopBar={floatingTopBar}
          compactMobile={compactMobile}
          aimMode={chartSettings.drawingAimMode !== false}
        />

        {/* Interactive Horizontal Price Guideline for Context Menu */}
        {contextMenu && mainSeriesRef.current && (() => {
          let lineY: number | null = null;
          try {
            lineY = mainSeriesRef.current.priceToCoordinate(contextMenu.price);
          } catch {
            lineY = null;
          }
          if (lineY === null || lineY < 0) return null;
          const isRightScale = chartSettings.priceScalePosition === 'right';
          return (
            <div
              className="pointer-events-none absolute left-0 right-0 z-35"
              style={{ top: lineY }}
            >
              {/* Dashed Guideline */}
              <div
                className="w-full border-t border-dashed"
                style={{ borderColor: 'var(--accent-primary)', opacity: 0.8 }}
              />
              {/* Draggable Price Tag Pill on the Line */}
              <div
                className={`pointer-events-auto absolute -top-3.5 ${
                  isRightScale ? 'right-2' : 'left-2'
                } flex items-center gap-1 px-2 py-0.5 rounded shadow-lg border text-[10px] font-mono-tabular font-bold cursor-ns-resize touch-none select-none active:scale-105 transition-transform`}
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  borderColor: 'var(--accent-primary)',
                  color: '#ffffff',
                }}
                onPointerDown={handlePriceGuidelinePointerDown}
                onPointerMove={handlePriceGuidelinePointerMove}
                onPointerUp={handlePriceGuidelinePointerUp}
                onPointerCancel={handlePriceGuidelinePointerUp}
                title="Drag up/down to adjust target price level"
              >
                <TvGripDotsIcon className="w-3 h-3 opacity-80" />
                <span>{formatPrice(contextMenu.price, instrument.precision)}</span>
                <span className="text-[8px] opacity-80 font-normal">↕ Drag</span>
              </div>
            </div>
          );
        })()}

        {/* Right-Click / Touch Long-Press Chart Context Menu & Draggable Price Tag Card */}
        {contextMenu && (
          <div
            ref={contextMenuRef}
            className="absolute z-40 rounded-lg border shadow-lg text-xs select-none transition-shadow"
            style={{
              left: contextMenu.x,
              top: contextMenu.y,
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary)',
              maxWidth: 'calc(100% - 16px)',
            }}
            onPointerDown={(e) => e.stopPropagation()}
            onContextMenu={(e) => e.preventDefault()}
          >
            {/* Draggable Header with Grip & Collapse Toggle */}
            <div
              className="flex items-center justify-between px-2.5 py-1.5 border-b font-mono-tabular text-[11px] gap-2 select-none"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
            >
              <div
                className="flex items-center gap-1.5 cursor-grab active:cursor-grabbing touch-none flex-1 -ml-1 pl-1 py-0.5 rounded hover:bg-[var(--bg-surface-hover)]"
                onPointerDown={handleContextMenuGripPointerDown}
                onPointerMove={handleContextMenuGripPointerMove}
                onPointerUp={handleContextMenuGripPointerUp}
                onPointerCancel={handleContextMenuGripPointerUp}
                title="Drag to reposition price tag window anywhere on chart"
              >
                <TvGripDotsIcon className="w-3 h-3.5 opacity-70 shrink-0" />
                <span className="font-semibold text-accent-primary truncate">
                  Price {formatPrice(contextMenu.price, instrument.precision)}
                </span>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsContextMenuCollapsed((v) => !v)}
                  className="p-1 rounded hover:bg-[var(--bg-surface-hover)] text-text-secondary hover:text-text-primary transition-colors"
                  title={isContextMenuCollapsed ? 'Expand options' : 'Collapse'}
                  aria-label={isContextMenuCollapsed ? 'Expand options' : 'Collapse'}
                >
                  {isContextMenuCollapsed ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronUp className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setContextMenu(null)}
                  className="p-1 rounded hover:bg-[var(--bg-surface-hover)] text-text-secondary hover:text-text-primary transition-colors"
                  aria-label="Close chart menu"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {isContextMenuCollapsed ? (
              /* Collapsed Quick Actions Pill */
              <div className="flex items-center gap-1.5 px-2 py-1.5 overflow-x-auto">
                {onAddAlert && (
                  <button
                    type="button"
                    onClick={() => {
                      const cond = contextMenu.price >= latestMarketPrice ? 'above' : 'below';
                      onAddAlert(pane.symbol, cond, contextMenu.price);
                      setContextMenu(null);
                    }}
                    className="px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap active:scale-95 transition-transform"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                  >
                    + Alert
                  </button>
                )}
                {onPlacePaperTrade && latestMarketPrice > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        placeQuickOrder('long');
                        setContextMenu(null);
                      }}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold text-white whitespace-nowrap active:scale-95 transition-transform"
                      style={{ backgroundColor: resolvedColors.bullish }}
                    >
                      Buy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        placeQuickOrder('short');
                        setContextMenu(null);
                      }}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold text-white whitespace-nowrap active:scale-95 transition-transform"
                      style={{ backgroundColor: resolvedColors.bearish }}
                    >
                      Sell
                    </button>
                  </>
                )}
              </div>
            ) : (
              /* Full Action Menu */
              <div className="py-1 w-56">
                {onAddAlert && (
                  <button
                    type="button"
                    onClick={() => {
                      const cond = contextMenu.price >= latestMarketPrice ? 'above' : 'below';
                      onAddAlert(pane.symbol, cond, contextMenu.price);
                      setContextMenu(null);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                  >
                    <Bell className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    <span className="truncate">
                      Alert {contextMenu.price >= latestMarketPrice ? '≥' : '≤'}{' '}
                      {formatPrice(contextMenu.price, instrument.precision)}
                    </span>
                  </button>
                )}

                {onPlacePaperTrade && latestMarketPrice > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        placeQuickOrder('long');
                        setContextMenu(null);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                    >
                      <TrendingUp
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: resolvedColors.bullish }}
                      />
                      <span>Buy / Long Market (${quickNotional})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        placeQuickOrder('short');
                        setContextMenu(null);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                    >
                      <TrendingDown
                        className="w-3.5 h-3.5 shrink-0"
                        style={{ color: resolvedColors.bearish }}
                      />
                      <span>Sell / Short Market (${quickNotional})</span>
                    </button>
                  </>
                )}

                {primaryOpenTrade && onUpdatePaperTrade && (
                  <>
                    {(primaryOpenTrade.side === 'long'
                      ? contextMenu.price < primaryOpenTrade.entryPrice
                      : contextMenu.price > primaryOpenTrade.entryPrice) && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdatePaperTrade(primaryOpenTrade.id, { stopLoss: contextMenu.price });
                          setContextMenu(null);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" style={{ color: resolvedColors.bearish }} />
                        <span>Move SL to {formatPrice(contextMenu.price, instrument.precision)}</span>
                      </button>
                    )}
                    {(primaryOpenTrade.side === 'long'
                      ? contextMenu.price > primaryOpenTrade.entryPrice
                      : contextMenu.price < primaryOpenTrade.entryPrice) && (
                      <button
                        type="button"
                        onClick={() => {
                          onUpdatePaperTrade(primaryOpenTrade.id, { takeProfit: contextMenu.price });
                          setContextMenu(null);
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                      >
                        <Check className="w-3.5 h-3.5 shrink-0" style={{ color: resolvedColors.bullish }} />
                        <span>Move TP to {formatPrice(contextMenu.price, instrument.precision)}</span>
                      </button>
                    )}
                  </>
                )}

                {(fullBarsRef.current.length >= 10 || bars.length >= 10) && (
                  <button
                    type="button"
                    onClick={() => {
                      enterReplayAtCount(Math.max(5, contextMenu.barIndex + 1));
                      setContextMenu(null);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left border-t hover:bg-[var(--bg-surface-hover)]"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    <SkipForward className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    <span>Start Bar Replay Here</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard
                      ?.writeText(formatPrice(contextMenu.price, instrument.precision))
                      .catch(() => {});
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                >
                  <Copy className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                  <span>Copy Price</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleZoom('fit');
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--bg-surface-hover)]"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
                  <span>Reset Chart View</span>
                </button>
              </div>
            )}
          </div>
        )}

        {replayActive && (
          <div
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border shadow-lg text-xs max-w-[95%]"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setReplayPlaying((p) => !p)}
              className="h-7 px-2 rounded flex items-center gap-1 font-medium text-white"
              style={{ backgroundColor: 'var(--accent-primary)' }}
              title={replayPlaying ? 'Pause replay' : 'Play replay'}
            >
              {replayPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={stepReplayForward}
              disabled={replayIndex >= fullBarsRef.current.length}
              className="h-7 px-2 rounded border hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
              style={{ borderColor: 'var(--border-color)' }}
              title="Step forward 1 candle"
            >
              <StepForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                setReplaySpeed((sp) => (sp === 1 ? 2 : sp === 2 ? 5 : 1))
              }
              className="h-7 px-2 rounded border font-mono-tabular font-semibold"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
              title="Replay speed"
            >
              {replaySpeed}x
            </button>
            <input
              type="range"
              min={5}
              max={Math.max(5, fullBarsRef.current.length)}
              value={Math.min(Math.max(5, replayIndex), Math.max(5, fullBarsRef.current.length))}
              onChange={(e) => scrubReplayTo(Number(e.target.value))}
              className="w-24 sm:w-32 accent-[var(--accent-primary)] cursor-pointer"
              aria-label="Scrub replay candle position"
              title="Scrub replay candle position"
            />
            <span className="font-mono-tabular text-[11px] px-1" style={{ color: 'var(--text-secondary)' }}>
              {replayIndex}/{fullBarsRef.current.length}
            </span>
            {onPlacePaperTrade && latestMarketPrice > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => placeQuickOrder('long')}
                  className="h-7 px-2 rounded font-semibold text-white text-[11px] whitespace-nowrap"
                  style={{ backgroundColor: resolvedColors.bullish }}
                  title="Buy / Long at current replay candle"
                >
                  Buy
                </button>
                <button
                  type="button"
                  onClick={() => placeQuickOrder('short')}
                  className="h-7 px-2 rounded font-semibold text-white text-[11px] whitespace-nowrap"
                  style={{ backgroundColor: resolvedColors.bearish }}
                  title="Sell / Short at current replay candle"
                >
                  Sell
                </button>
              </>
            )}
            <button
              type="button"
              onClick={enterOrExitReplay}
              className="h-7 w-7 rounded flex items-center justify-center hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-muted)' }}
              title="Exit Bar Replay"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {loading && (
          <div
            className="absolute inset-0 flex items-center justify-center z-30"
            style={{ backgroundColor: hexToRgba(resolvedColors.chartBg, 0.72) }}
          >
            <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              <span
                className="w-3.5 h-3.5 border-2 border-t-transparent rounded-full animate-spin"
                style={{ borderColor: 'var(--accent-primary)', borderTopColor: 'transparent' }}
              />
              Loading {pane.symbol} ({pane.timeframe})...
            </div>
          </div>
        )}

        {errorMsg && bars.length === 0 && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 z-30 p-4 text-center"
            style={{ backgroundColor: resolvedColors.chartBg }}
          >
            <p className="text-xs font-medium max-w-sm" style={{ color: 'var(--bearish)' }}>
              {errorMsg}
            </p>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setRetryNonce((n) => n + 1);
              }}
              className="h-7 px-3 rounded border text-xs font-medium hover:bg-[var(--bg-surface-hover)]"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            >
              Retry Connection
            </button>
          </div>
        )}

        {errorMsg && bars.length > 0 && (
          <div
            className="meridian-floating-rail absolute left-1/2 -translate-x-1/2 z-30 px-3.5 py-2 rounded-full flex items-center gap-2.5 text-xs font-mono-tabular"
            style={{
              top: floatingTopBar ? 114 : 40,
              color: 'var(--text-primary)',
            }}
          >
            <span className="text-[11px]" style={{ color: 'var(--bearish)' }}>
              {errorMsg}
            </span>
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setRetryNonce((n) => n + 1);
              }}
              className="h-6 px-2 rounded border text-[11px] font-medium hover:bg-[var(--bg-surface-hover)]"
              style={{ borderColor: 'var(--border-color)' }}
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="p-1 rounded hover:bg-[var(--bg-surface-hover)] text-[var(--text-muted)]"
              aria-label="Dismiss error notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <ShareChartModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        pane={pane}
        onDownloadSnapshot={handleTakeSnapshot}
      />

      {objectTreeSettingsId &&
        onUpdateDrawing &&
        (() => {
          const target = drawings.find((d) => d.id === objectTreeSettingsId);
          if (!target) return null;
          return createPortal(
            <DrawingSettingsModal
              drawing={target}
              precision={instrument.precision}
              onUpdate={onUpdateDrawing}
              onRemove={(id) => {
                onRemoveDrawing(id);
                setObjectTreeSettingsId(null);
              }}
              onClose={() => setObjectTreeSettingsId(null)}
              snapMode={
                chartSettings.snapMode || (chartSettings.magnetMode ? 'weak' : 'off')
              }
              angleSnap={Boolean(chartSettings.angleSnap)}
              onSetSnapMode={
                onUpdateChartSettings
                  ? (mode) =>
                      onUpdateChartSettings({ snapMode: mode, magnetMode: mode !== 'off' })
                  : undefined
              }
              onToggleAngleSnap={
                onUpdateChartSettings
                  ? () =>
                      onUpdateChartSettings({ angleSnap: !chartSettings.angleSnap })
                  : undefined
              }
            />,
            document.body
          );
        })()}
    </div>
  );
};

export const ChartPane = React.memo(ChartPaneInner);
