export type AssetClass = 'stocks' | 'crypto' | 'forex' | 'indices' | 'commodities';

export type Timeframe =
  | '1m'
  | '2m'
  | '3m'
  | '5m'
  | '10m'
  | '15m'
  | '20m'
  | '30m'
  | '45m'
  | '1h'
  | '2h'
  | '3h'
  | '4h'
  | '6h'
  | '8h'
  | '12h'
  | '1D'
  | '2D'
  | '3D'
  | '4D'
  | '5D'
  | '1W'
  | '2W'
  | '1M'
  | '3M'
  | '6M'
  | '12M';

export type ChartType =
  | 'candlestick'
  | 'hollow-candlestick'
  | 'heikin-ashi'
  | 'bar'
  | 'line'
  | 'area'
  | 'hlc-area'
  | 'baseline'
  | 'renko'
  | 'volume';

export type ChartLayoutMode = '1x1' | '1x2' | '2x1' | '2x2' | '2x3' | '2x4';

export type ThemeMode = 'light' | 'dark' | 'system';

export type DrawingTool =
  | 'cursor'
  | 'crosshair'
  // Trend Line Tools
  | 'trendline'
  | 'ray'
  | 'info-line'
  | 'extended-line'
  | 'trend-angle'
  | 'hline'
  | 'hray'
  | 'vline'
  | 'cross-line'
  | 'channel'
  | 'disjoint-channel'
  // Gann & Fibonacci Tools
  | 'fibonacci'
  | 'fib-extension'
  | 'fib-channel'
  | 'pitchfork'
  | 'gann-box'
  // Projection & Trading Tools
  | 'long-position'
  | 'short-position'
  | 'forecast'
  | 'price-range'
  | 'date-range'
  | 'date-price-range'
  // Brushes & Geometric Shapes
  | 'brush'
  | 'highlighter'
  | 'rectangle'
  | 'rotated-rectangle'
  | 'ellipse'
  | 'triangle'
  | 'arc'
  | 'polyline'
  // Harmonic & Elliott Wave Patterns
  | 'xabcd'
  | 'abcd'
  | 'head-shoulders'
  | 'elliott-impulse'
  | 'elliott-correction'
  // Text & Annotations
  | 'text'
  | 'note'
  | 'callout'
  | 'price-label'
  | 'arrow'
  | 'arrow-mark-up'
  | 'arrow-mark-down'
  | 'flag'
  // Utilities
  | 'measure'
  | 'eraser';

export type IndicatorId =
  | 'sma'
  | 'ema'
  | 'wma'
  | 'hma'
  | 'vwma'
  | 'dema'
  | 'rsi'
  | 'macd'
  | 'bb'
  | 'keltner'
  | 'donchian'
  | 'psar'
  | 'vwap'
  | 'anchored-vwap'
  | 'atr'
  | 'stoch'
  | 'stochrsi'
  | 'cci'
  | 'willr'
  | 'mfi'
  | 'cmf'
  | 'aroon'
  | 'roc'
  | 'ao'
  | 'trix'
  | 'zigzag'
  | 'volume'
  | 'supertrend'
  | 'ichimoku'
  | 'pivots'
  | 'adx'
  | 'obv'
  | 'script';

export interface Instrument {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  exchange: string;
  currency: string;
  precision: number;
  tickSize: number;
  basePrice: number;
  volatility: number;
  avgVolume: number;
  tradingSession: string;
  description: string;
  providerId?: string;
  coin?: string;
  maxLeverage?: number;
  fundingRate?: number;
  openInterest?: number;
  dayVolume24h?: number;
  prevDayPx?: number;
  yahooSymbol?: string;
  liveSymbolHint?: string;
}

export interface OHLCVBar {
  time: number; // UNIX seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type DataSourceMode = 'live' | 'historical';

export type ConnectionStatus =
  | 'connected'
  | 'connecting'
  | 'reconnecting'
  | 'disconnected'
  | 'error';

export interface ProviderSummary {
  id: string;
  name: string;
  assetClasses: AssetClass[];
  status: 'connected' | 'unconfigured' | 'error';
  wsStatus: ConnectionStatus;
  requiresBackendProxy: boolean;
  description: string;
  instrumentCount: number;
}

export interface MarketSeriesResult {
  symbol: string;
  timeframe: Timeframe;
  bars: OHLCVBar[];
  source: DataSourceMode;
  providerId: string;
  providerName: string;
  lastUpdated: number;
  hasMoreHistory?: boolean;
  marketStatus?: 'open' | 'closed';
  lastMarketTime?: number;
  note?: string;
}

export interface InstrumentQuote {
  symbol: string;
  last: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  change: number;
  changePercent: number;
  volume: number;
  sparkline: number[];
  source: DataSourceMode;
  marketStatus?: 'open' | 'closed';
  lastMarketTime?: number;
}

export type IndicatorPriceSource = 'close' | 'open' | 'high' | 'low' | 'hl2' | 'hlc3' | 'ohlc4';

export interface IndicatorConfig {
  uid: string;
  id: IndicatorId;
  name: string;
  category: 'overlay' | 'oscillator';
  visible: boolean;
  color: string;
  secondaryColor?: string;
  tertiaryColor?: string;
  lineWidth: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  opacity?: number;
  source?: IndicatorPriceSource;
  /** Optional UID of another indicator on the same pane to nest this indicator on top of */
  sourceUid?: string;
  /** Anchor UNIX timestamp (seconds) for Anchored VWAP */
  anchorTime?: number;
  showPriceLine?: boolean;
  showInLegend?: boolean;
  precision?: 'auto' | 0 | 1 | 2 | 3 | 4 | 5;
  visibleTimeframes?: Timeframe[];
  upperLevel?: number;
  lowerLevel?: number;
  params: Record<string, number>;
  scriptCode?: string;
  scriptName?: string;
  scriptPane?: 'overlay' | 'oscillator';
}

export interface CompareSymbolConfig {
  symbol: string;
  color: string;
  visible: boolean;
}

export interface DrawingPoint {
  time: number;
  price: number;
}

export type DrawingLabelPosition =
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'left'
  | 'middle'
  | 'right'
  | 'bottom-left'
  | 'bottom'
  | 'bottom-right';

export interface DrawingFibLevel {
  ratio: number;
  color?: string;
  enabled: boolean;
}

export interface DrawingObject {
  id: string;
  paneId: string;
  symbol: string;
  tool: Exclude<DrawingTool, 'cursor' | 'crosshair' | 'eraser' | 'measure'>;
  points: DrawingPoint[];
  color: string;
  lineWidth: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  text?: string;
  /** Optional custom name/title shown on the chart, Object Tree, and Drawings list */
  name?: string;
  /** Show custom name/label badge on the chart (defaults to true when name is set) */
  showLabel?: boolean;
  /** Anchor position for the on-chart custom name label */
  labelPosition?: DrawingLabelPosition;
  /** Show anchor price value alongside the custom name label */
  showPrice?: boolean;
  /** Optional background fill color for shapes, channels, fibs, patterns */
  fillColor?: string;
  /** Optional fill opacity (0 to 1) */
  fillOpacity?: number;
  /** Toggle background fill rendering (defaults to true) */
  showBackground?: boolean;
  /** Optional font size for text annotations and labels */
  fontSize?: number;
  /** Extend line/ray/channel to the left edge */
  extendLeft?: boolean;
  /** Extend line/ray/channel to the right edge */
  extendRight?: boolean;
  /** Optional custom Fibonacci levels for fib retracement/extension/channel tools */
  fibLevels?: DrawingFibLevel[];
  visible: boolean;
  locked?: boolean;
  createdAt: number;
  accountSize?: number;
  riskPercent?: number;
}

export interface ThemeTokens {
  appBg: string;
  sidebarBg: string;
  chartBg: string;
  panelBg: string;
  borderColor: string;
  textPrimary: string;
  textSecondary: string;
  bullishColor: string;
  bearishColor: string;
  gridlineColor: string;
  crosshairColor: string;
  volumeUpColor: string;
  volumeDownColor: string;
  accentColor: string;
}

export interface ChartCustomSettings {
  useCustomChartColors: boolean;
  chartBgOverride?: string;
  bullishOverride?: string;
  bearishOverride?: string;
  candleBodyVisible?: boolean;
  candleBorderVisible?: boolean;
  candleWickVisible?: boolean;
  candleBorderUpColor?: string;
  candleBorderDownColor?: string;
  candleWickUpColor?: string;
  candleWickDownColor?: string;
  gridlineOverride?: string;
  crosshairOverride?: string;
  priceLineOverride?: string;
  showHorizontalGrid: boolean;
  showVerticalGrid: boolean;
  priceScaleMode: 'normal' | 'logarithmic' | 'percentage' | 'indexed-to-100';
  priceScalePosition: 'right' | 'left';
  invertScale?: boolean;
  showPriceLine: boolean;
  showTimeScaleSeconds: boolean;
  autoScale: boolean;
  magnetMode: boolean;
  snapMode?: 'off' | 'weak' | 'strong';
  angleSnap?: boolean;
  timezone: 'local' | 'utc';
  showSessions?: boolean;
  showVolumeProfile?: boolean;
  showEvents?: boolean;
  showOhlcReadout?: boolean;
  showIndicatorLegend?: boolean;
  showDrawingShortcuts?: boolean;
  showTradeButton?: boolean;
  drawingAimMode?: boolean;
  extendedHours?: boolean;
  syncCrosshair?: boolean;
  syncSymbol?: boolean;
  syncDrawings?: boolean;
  syncDateRange?: boolean;
  syncTimeframe?: boolean;
  syncReplay?: boolean;
}

export interface ChartPaneState {
  id: string;
  symbol: string;
  timeframe: Timeframe;
  chartType: ChartType;
  indicators: IndicatorConfig[];
  comparisons: CompareSymbolConfig[];
}

export interface WatchlistGroup {
  id: string;
  name: string;
  symbols: string[];
}

export interface ChartTemplate {
  id: string;
  name: string;
  createdAt: number;
  chartType: ChartType;
  timeframe: Timeframe;
  indicators: IndicatorConfig[];
  chartSettings: ChartCustomSettings;
  symbol?: string;
  drawings?: DrawingObject[];
}

export interface SavedWorkspaceLayout {
  id: string;
  name: string;
  updatedAt: number;
  layoutMode: ChartLayoutMode;
  panes: ChartPaneState[];
  drawings: DrawingObject[];
}

export interface UserProfilePrefs {
  displayName: string;
  workspaceRole: string;
  confirmBeforeClearDrawings: boolean;
}

export interface PriceAlert {
  id: string;
  symbol: string;
  condition: 'above' | 'below';
  targetPrice: number;
  kind?: 'price' | 'drawing' | 'indicator';
  drawingId?: string;
  indicatorUid?: string;
  indicatorThreshold?: number;
  webhookUrl?: string;
  browserNotify?: boolean;
  note?: string;
  active: boolean;
  triggeredAt?: number;
  createdAt: number;
}

export interface PaperTrade {
  id: string;
  symbol: string;
  side: 'long' | 'short';
  entryPrice: number;
  qty: number;
  notionalUsd: number;
  stopLoss?: number;
  takeProfit?: number;
  note?: string;
  status: 'open' | 'closed';
  exitPrice?: number;
  exitReason?: 'manual' | 'sl' | 'tp';
  realizedPnl?: number;
  openedAt: number;
  closedAt?: number;
}

export interface PaperAccount {
  startingBalance: number;
  balance: number;
  trades: PaperTrade[];
}
