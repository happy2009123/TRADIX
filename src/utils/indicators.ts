import { IndicatorConfig, IndicatorId, IndicatorPriceSource, OHLCVBar } from '../types/market';

export interface IndicatorParamSchema {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export interface IndicatorCatalogEntry {
  id: IndicatorId;
  shortName: string;
  name: string;
  category: 'overlay' | 'oscillator';
  description: string;
  defaultColor: string;
  defaultSecondaryColor?: string;
  defaultTertiaryColor?: string;
  params: IndicatorParamSchema[];
}

export const INDICATOR_CATALOG: IndicatorCatalogEntry[] = [
  {
    id: 'sma',
    shortName: 'SMA',
    name: 'Simple Moving Average',
    category: 'overlay',
    description: 'Arithmetic mean of closing prices over N periods.',
    defaultColor: '#b45309',
    params: [{ key: 'period', label: 'Period', min: 2, max: 500, step: 1, defaultValue: 20 }],
  },
  {
    id: 'ema',
    shortName: 'EMA',
    name: 'Exponential Moving Average',
    category: 'overlay',
    description: 'Weighted moving average giving greater emphasis to recent bars.',
    defaultColor: '#d97706',
    params: [{ key: 'period', label: 'Period', min: 2, max: 500, step: 1, defaultValue: 50 }],
  },
  {
    id: 'bb',
    shortName: 'BB',
    name: 'Bollinger Bands',
    category: 'overlay',
    description: 'Volatility envelope set at standard deviations around an SMA basis.',
    defaultColor: '#c2410c',
    defaultSecondaryColor: '#78716c',
    params: [
      { key: 'period', label: 'Period', min: 5, max: 200, step: 1, defaultValue: 20 },
      { key: 'stdDev', label: 'Std Dev', min: 0.5, max: 5, step: 0.1, defaultValue: 2 },
    ],
  },
  {
    id: 'vwap',
    shortName: 'VWAP',
    name: 'Volume Weighted Average Price',
    category: 'overlay',
    description: 'Session cumulative average price weighted by traded volume.',
    defaultColor: '#c2410c',
    params: [{ key: 'anchorBars', label: 'Session Window', min: 10, max: 500, step: 5, defaultValue: 60 }],
  },
  {
    id: 'supertrend',
    shortName: 'Supertrend',
    name: 'Supertrend',
    category: 'overlay',
    description: 'ATR-derived dynamic trailing trend support and resistance band.',
    defaultColor: '#15803d',
    defaultSecondaryColor: '#b91c1c',
    params: [
      { key: 'period', label: 'ATR Period', min: 3, max: 100, step: 1, defaultValue: 10 },
      { key: 'multiplier', label: 'Multiplier', min: 0.5, max: 10, step: 0.1, defaultValue: 3 },
    ],
  },
  {
    id: 'volume',
    shortName: 'Volume',
    name: 'Volume Histogram',
    category: 'overlay',
    description: 'Bar-by-bar traded volume colored by directional close.',
    defaultColor: '#78716c',
    params: [{ key: 'maPeriod', label: 'Volume MA', min: 5, max: 100, step: 1, defaultValue: 20 }],
  },
  {
    id: 'rsi',
    shortName: 'RSI',
    name: 'Relative Strength Index',
    category: 'oscillator',
    description: 'Momentum oscillator measuring speed and magnitude of price changes (0–100).',
    defaultColor: '#c2410c',
    params: [{ key: 'period', label: 'Length', min: 2, max: 100, step: 1, defaultValue: 14 }],
  },
  {
    id: 'macd',
    shortName: 'MACD',
    name: 'Moving Average Convergence Divergence',
    category: 'oscillator',
    description: 'Trend-following momentum indicator comparing fast and slow EMAs.',
    defaultColor: '#b45309',
    defaultSecondaryColor: '#ea580c',
    defaultTertiaryColor: '#78716c',
    params: [
      { key: 'fast', label: 'Fast EMA', min: 2, max: 100, step: 1, defaultValue: 12 },
      { key: 'slow', label: 'Slow EMA', min: 5, max: 200, step: 1, defaultValue: 26 },
      { key: 'signal', label: 'Signal', min: 2, max: 50, step: 1, defaultValue: 9 },
    ],
  },
  {
    id: 'atr',
    shortName: 'ATR',
    name: 'Average True Range',
    category: 'oscillator',
    description: 'Volatility metric capturing average true bar range over N periods.',
    defaultColor: '#be123c',
    params: [{ key: 'period', label: 'Period', min: 2, max: 100, step: 1, defaultValue: 14 }],
  },
  {
    id: 'stochrsi',
    shortName: 'Stoch RSI',
    name: 'Stochastic RSI',
    category: 'oscillator',
    description: 'Stochastic oscillator applied to RSI values for sensitive momentum readings.',
    defaultColor: '#a16207',
    defaultSecondaryColor: '#ea580c',
    params: [
      { key: 'rsiPeriod', label: 'RSI Length', min: 2, max: 50, step: 1, defaultValue: 14 },
      { key: 'stochPeriod', label: 'Stoch Length', min: 2, max: 50, step: 1, defaultValue: 14 },
      { key: 'kSmooth', label: 'K Smooth', min: 1, max: 15, step: 1, defaultValue: 3 },
      { key: 'dSmooth', label: 'D Smooth', min: 1, max: 15, step: 1, defaultValue: 3 },
    ],
  },
  {
    id: 'ichimoku',
    shortName: 'Ichimoku',
    name: 'Ichimoku Cloud',
    category: 'overlay',
    description: 'Japanese trend system with Tenkan, Kijun, and Senkou Span A/B cloud.',
    defaultColor: '#c2410c',
    defaultSecondaryColor: '#ea580c',
    defaultTertiaryColor: '#15803d',
    params: [
      { key: 'conversion', label: 'Conversion', min: 3, max: 50, step: 1, defaultValue: 9 },
      { key: 'base', label: 'Base', min: 5, max: 100, step: 1, defaultValue: 26 },
      { key: 'spanB', label: 'Span B', min: 10, max: 200, step: 1, defaultValue: 52 },
    ],
  },
  {
    id: 'pivots',
    shortName: 'Pivots',
    name: 'Classic Pivot Points',
    category: 'overlay',
    description: 'Daily/session Pivot, R1/R2 resistance, and S1/S2 support levels.',
    defaultColor: '#a16207',
    defaultSecondaryColor: '#f23645',
    defaultTertiaryColor: '#0f8a4d',
    params: [{ key: 'lookback', label: 'Session Bars', min: 10, max: 500, step: 10, defaultValue: 96 }],
  },
  {
    id: 'adx',
    shortName: 'ADX',
    name: 'Average Directional Index',
    category: 'oscillator',
    description: 'Measures trend strength (ADX) alongside +DI and -DI direction lines.',
    defaultColor: '#f59e0b',
    defaultSecondaryColor: '#0f8a4d',
    defaultTertiaryColor: '#f23645',
    params: [{ key: 'period', label: 'Period', min: 2, max: 100, step: 1, defaultValue: 14 }],
  },
  {
    id: 'obv',
    shortName: 'OBV',
    name: 'On-Balance Volume',
    category: 'oscillator',
    description: 'Cumulative volume flow linking volume surges to directional price closes.',
    defaultColor: '#d97706',
    params: [],
  },
  {
    id: 'wma',
    shortName: 'WMA',
    name: 'Weighted Moving Average',
    category: 'overlay',
    description: 'Linearly weighted moving average putting greater weight on recent bars.',
    defaultColor: '#a16207',
    params: [{ key: 'period', label: 'Period', min: 2, max: 200, step: 1, defaultValue: 20 }],
  },
  {
    id: 'hma',
    shortName: 'HMA',
    name: 'Hull Moving Average',
    category: 'overlay',
    description: 'Fast, smooth moving average with almost zero lag.',
    defaultColor: '#16a34a',
    params: [{ key: 'period', label: 'Period', min: 2, max: 200, step: 1, defaultValue: 20 }],
  },
  {
    id: 'vwma',
    shortName: 'VWMA',
    name: 'Volume Weighted Moving Average',
    category: 'overlay',
    description: 'Moving average weighted by volume on each bar.',
    defaultColor: '#78716c',
    params: [{ key: 'period', label: 'Period', min: 2, max: 200, step: 1, defaultValue: 20 }],
  },
  {
    id: 'dema',
    shortName: 'DEMA',
    name: 'Double Exponential Moving Average',
    category: 'overlay',
    description: 'Double EMA calculation reducing lag of traditional EMAs.',
    defaultColor: '#e11d48',
    params: [{ key: 'period', label: 'Period', min: 2, max: 200, step: 1, defaultValue: 20 }],
  },
  {
    id: 'keltner',
    shortName: 'Keltner',
    name: 'Keltner Channels',
    category: 'overlay',
    description: 'Volatility-based envelope using EMA and Average True Range (ATR).',
    defaultColor: '#ea580c',
    defaultSecondaryColor: '#78716c',
    params: [
      { key: 'period', label: 'EMA Period', min: 5, max: 200, step: 1, defaultValue: 20 },
      { key: 'multiplier', label: 'ATR Multiplier', min: 0.5, max: 5, step: 0.1, defaultValue: 2 },
      { key: 'atrPeriod', label: 'ATR Period', min: 2, max: 100, step: 1, defaultValue: 10 },
    ],
  },
  {
    id: 'donchian',
    shortName: 'Donchian',
    name: 'Donchian Channels',
    category: 'overlay',
    description: 'Highest high and lowest low price channels over N periods.',
    defaultColor: '#f97316',
    defaultSecondaryColor: '#78716c',
    params: [{ key: 'period', label: 'Period', min: 5, max: 200, step: 1, defaultValue: 20 }],
  },
  {
    id: 'psar',
    shortName: 'PSAR',
    name: 'Parabolic SAR',
    category: 'overlay',
    description: 'Trailing stop and reverse dots following price trends.',
    defaultColor: '#eab308',
    params: [
      { key: 'step', label: 'Step (Acceleration)', min: 0.005, max: 0.1, step: 0.005, defaultValue: 0.02 },
      { key: 'maxStep', label: 'Max Step', min: 0.05, max: 0.5, step: 0.01, defaultValue: 0.2 },
    ],
  },
  {
    id: 'anchored-vwap',
    shortName: 'Anchored VWAP',
    name: 'Anchored VWAP',
    category: 'overlay',
    description: 'Cumulative volume-weighted average price starting from a selected point in time.',
    defaultColor: '#e11d48',
    params: [],
  },
  {
    id: 'zigzag',
    shortName: 'ZigZag',
    name: 'ZigZag',
    category: 'overlay',
    description: 'Filters out noise by connecting major swing highs and lows.',
    defaultColor: '#a16207',
    params: [{ key: 'deviationPct', label: 'Deviation %', min: 0.5, max: 20, step: 0.5, defaultValue: 3 }],
  },
  {
    id: 'stoch',
    shortName: 'Stochastic',
    name: 'Stochastic Oscillator',
    category: 'oscillator',
    description: 'Compares closing price to price range over a given time period.',
    defaultColor: '#b45309',
    defaultSecondaryColor: '#ea580c',
    params: [
      { key: 'kPeriod', label: '%K Length', min: 2, max: 100, step: 1, defaultValue: 14 },
      { key: 'dPeriod', label: '%D Smoothing', min: 1, max: 20, step: 1, defaultValue: 3 },
      { key: 'smooth', label: 'Slowing', min: 1, max: 20, step: 1, defaultValue: 3 },
    ],
  },
  {
    id: 'cci',
    shortName: 'CCI',
    name: 'Commodity Channel Index',
    category: 'oscillator',
    description: 'Versatile momentum indicator tracking statistical deviation from average.',
    defaultColor: '#84a80c',
    params: [{ key: 'period', label: 'Period', min: 5, max: 100, step: 1, defaultValue: 20 }],
  },
  {
    id: 'willr',
    shortName: 'Williams %R',
    name: 'Williams %R',
    category: 'oscillator',
    description: 'Momentum indicator measuring overbought and oversold levels (-100 to 0).',
    defaultColor: '#d97706',
    params: [{ key: 'period', label: 'Period', min: 5, max: 100, step: 1, defaultValue: 14 }],
  },
  {
    id: 'mfi',
    shortName: 'MFI',
    name: 'Money Flow Index',
    category: 'oscillator',
    description: 'Volume-weighted RSI measuring buying and selling pressure.',
    defaultColor: '#a16207',
    params: [{ key: 'period', label: 'Period', min: 5, max: 100, step: 1, defaultValue: 14 }],
  },
  {
    id: 'cmf',
    shortName: 'CMF',
    name: 'Chaikin Money Flow',
    category: 'oscillator',
    description: 'Measures institutional accumulation and distribution over a specific period.',
    defaultColor: '#16a34a',
    params: [{ key: 'period', label: 'Period', min: 5, max: 100, step: 1, defaultValue: 20 }],
  },
  {
    id: 'aroon',
    shortName: 'Aroon',
    name: 'Aroon Oscillator',
    category: 'oscillator',
    description: 'Identifies whether price is trending and measures trend strength.',
    defaultColor: '#15803d',
    defaultSecondaryColor: '#dc2626',
    params: [{ key: 'period', label: 'Period', min: 5, max: 100, step: 1, defaultValue: 14 }],
  },
  {
    id: 'roc',
    shortName: 'ROC',
    name: 'Rate of Change',
    category: 'oscillator',
    description: 'Pure momentum oscillator calculating percentage change from N bars ago.',
    defaultColor: '#f59e0b',
    params: [{ key: 'period', label: 'Period', min: 1, max: 100, step: 1, defaultValue: 9 }],
  },
  {
    id: 'ao',
    shortName: 'AO',
    name: 'Awesome Oscillator',
    category: 'oscillator',
    description: 'Market momentum measured by 34-period and 5-period SMAs of bar midpoints.',
    defaultColor: '#16a34a',
    params: [],
  },
  {
    id: 'trix',
    shortName: 'TRIX',
    name: 'TRIX',
    category: 'oscillator',
    description: 'Triple-smoothed exponential moving average rate of change.',
    defaultColor: '#a16207',
    params: [{ key: 'period', label: 'Period', min: 2, max: 100, step: 1, defaultValue: 15 }],
  },
];

export function createIndicatorInstance(id: IndicatorId, customColor?: string): IndicatorConfig {
  const entry = INDICATOR_CATALOG.find((item) => item.id === id)!;
  const params: Record<string, number> = {};
  for (const p of entry.params) {
    params[p.key] = p.defaultValue;
  }
  return {
    uid: `${id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    id,
    name: entry.shortName,
    category: entry.category,
    visible: true,
    color: customColor || entry.defaultColor,
    secondaryColor: entry.defaultSecondaryColor,
    tertiaryColor: entry.defaultTertiaryColor,
    lineWidth: 2,
    params,
  };
}

export interface TimeValuePoint {
  time: number;
  value: number;
}

export function calculateHeikinAshi(bars: OHLCVBar[]): OHLCVBar[] {
  if (bars.length === 0) return [];
  const result: OHLCVBar[] = [];
  let prevOpen = (bars[0].open + bars[0].close) / 2;
  let prevClose = (bars[0].open + bars[0].high + bars[0].low + bars[0].close) / 4;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const haClose = (b.open + b.high + b.low + b.close) / 4;
    const haOpen = i === 0 ? prevOpen : (prevOpen + prevClose) / 2;
    const haHigh = Math.max(b.high, haOpen, haClose);
    const haLow = Math.min(b.low, haOpen, haClose);

    result.push({
      time: b.time,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
      volume: b.volume,
    });

    prevOpen = haOpen;
    prevClose = haClose;
  }
  return result;
}

export function getBarSourceValue(
  bar: OHLCVBar,
  source: IndicatorPriceSource = 'close'
): number {
  switch (source) {
    case 'open':
      return bar.open;
    case 'high':
      return bar.high;
    case 'low':
      return bar.low;
    case 'hl2':
      return (bar.high + bar.low) / 2;
    case 'hlc3':
      return (bar.high + bar.low + bar.close) / 3;
    case 'ohlc4':
      return (bar.open + bar.high + bar.low + bar.close) / 4;
    default:
      return bar.close;
  }
}

export function calculateSMA(
  bars: OHLCVBar[],
  period: number,
  source: IndicatorPriceSource = 'close'
): TimeValuePoint[] {
  const out: TimeValuePoint[] = [];
  if (period < 1 || bars.length < period) return out;
  let sum = 0;
  for (let i = 0; i < bars.length; i++) {
    sum += getBarSourceValue(bars[i], source);
    if (i >= period) sum -= getBarSourceValue(bars[i - period], source);
    if (i >= period - 1) {
      out.push({ time: bars[i].time, value: sum / period });
    }
  }
  return out;
}

export function calculateEMAFromValues(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += values[i];
  }
  let ema = sum / period;
  out[period - 1] = ema;
  const k = 2 / (period + 1);
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

export function calculateEMA(
  bars: OHLCVBar[],
  period: number,
  source: IndicatorPriceSource = 'close'
): TimeValuePoint[] {
  const values = bars.map((b) => getBarSourceValue(b, source));
  const emaVals = calculateEMAFromValues(values, period);
  const out: TimeValuePoint[] = [];
  for (let i = 0; i < bars.length; i++) {
    const val = emaVals[i];
    if (val !== null) {
      out.push({ time: bars[i].time, value: val });
    }
  }
  return out;
}

export function calculateBollingerBands(
  bars: OHLCVBar[],
  period: number,
  stdDev: number,
  source: IndicatorPriceSource = 'close'
): { upper: TimeValuePoint[]; basis: TimeValuePoint[]; lower: TimeValuePoint[] } {
  const upper: TimeValuePoint[] = [];
  const basis: TimeValuePoint[] = [];
  const lower: TimeValuePoint[] = [];
  if (bars.length < period) return { upper, basis, lower };

  for (let i = period - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      sum += getBarSourceValue(bars[j], source);
    }
    const mean = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = bars[j].close - mean;
      sq += diff * diff;
    }
    const sd = Math.sqrt(sq / period);
    const time = bars[i].time;
    basis.push({ time, value: mean });
    upper.push({ time, value: mean + stdDev * sd });
    lower.push({ time, value: mean - stdDev * sd });
  }
  return { upper, basis, lower };
}

export function calculateVWAP(bars: OHLCVBar[], anchorBars = 60): TimeValuePoint[] {
  const out: TimeValuePoint[] = [];
  let cumPV = 0;
  let cumVol = 0;
  for (let i = 0; i < bars.length; i++) {
    if (anchorBars > 0 && i % anchorBars === 0) {
      cumPV = 0;
      cumVol = 0;
    }
    const typical = (bars[i].high + bars[i].low + bars[i].close) / 3;
    cumPV += typical * bars[i].volume;
    cumVol += bars[i].volume;
    if (cumVol > 0) {
      out.push({ time: bars[i].time, value: cumPV / cumVol });
    }
  }
  return out;
}

export function calculateATR(bars: OHLCVBar[], period: number): TimeValuePoint[] {
  const out: TimeValuePoint[] = [];
  if (bars.length < period + 1) return out;
  const trs: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    if (i === 0) {
      trs.push(bars[i].high - bars[i].low);
    } else {
      const prevClose = bars[i - 1].close;
      trs.push(
        Math.max(
          bars[i].high - bars[i].low,
          Math.abs(bars[i].high - prevClose),
          Math.abs(bars[i].low - prevClose)
        )
      );
    }
  }

  let sum = 0;
  for (let i = 0; i < period; i++) sum += trs[i];
  let atr = sum / period;
  out.push({ time: bars[period - 1].time, value: atr });

  for (let i = period; i < bars.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    out.push({ time: bars[i].time, value: atr });
  }
  return out;
}

export function calculateSupertrend(
  bars: OHLCVBar[],
  period: number,
  multiplier: number,
  upColor: string,
  downColor: string
): { time: number; value: number; color: string }[] {
  const out: { time: number; value: number; color: string }[] = [];
  if (bars.length < period + 2) return out;

  const atrPoints = calculateATR(bars, period);
  const atrByTime = new Map(atrPoints.map((p) => [p.time, p.value]));

  let prevFinalUpper = 0;
  let prevFinalLower = 0;
  let prevTrendUp = true;

  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const atr = atrByTime.get(b.time);
    if (atr === undefined) continue;

    const hl2 = (b.high + b.low) / 2;
    const basicUpper = hl2 + multiplier * atr;
    const basicLower = hl2 - multiplier * atr;

    const prevClose = i > 0 ? bars[i - 1].close : b.close;
    const finalUpper =
      prevFinalUpper === 0 || basicUpper < prevFinalUpper || prevClose > prevFinalUpper
        ? basicUpper
        : prevFinalUpper;
    const finalLower =
      prevFinalLower === 0 || basicLower > prevFinalLower || prevClose < prevFinalLower
        ? basicLower
        : prevFinalLower;

    let trendUp: boolean = prevTrendUp;
    if (prevTrendUp && b.close < finalLower) {
      trendUp = false;
    } else if (!prevTrendUp && b.close > finalUpper) {
      trendUp = true;
    }

    const value = trendUp ? finalLower : finalUpper;
    out.push({
      time: b.time,
      value,
      color: trendUp ? upColor : downColor,
    });

    prevFinalUpper = finalUpper;
    prevFinalLower = finalLower;
    prevTrendUp = trendUp;
  }

  return out;
}

export function calculateRSI(
  bars: OHLCVBar[],
  period: number,
  source: IndicatorPriceSource = 'close'
): TimeValuePoint[] {
  const out: TimeValuePoint[] = [];
  if (bars.length <= period) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = getBarSourceValue(bars[i], source) - getBarSourceValue(bars[i - 1], source);
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;

  const firstRS = avgLoss === 0 ? 100 : avgGain / avgLoss;
  const firstRSI = avgLoss === 0 ? 100 : 100 - 100 / (1 + firstRS);
  out.push({ time: bars[period].time, value: firstRSI });

  for (let i = period + 1; i < bars.length; i++) {
    const diff = getBarSourceValue(bars[i], source) - getBarSourceValue(bars[i - 1], source);
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    const rsi = avgLoss === 0 ? 100 : 100 - 100 / (1 + rs);
    out.push({ time: bars[i].time, value: rsi });
  }
  return out;
}

export function calculateMACD(
  bars: OHLCVBar[],
  fast: number,
  slow: number,
  signal: number,
  source: IndicatorPriceSource = 'close'
): { macd: TimeValuePoint[]; signal: TimeValuePoint[]; histogram: { time: number; value: number; color: string }[] } {
  const values = bars.map((b) => getBarSourceValue(b, source));
  const fastEma = calculateEMAFromValues(values, fast);
  const slowEma = calculateEMAFromValues(values, slow);

  const macdRaw: number[] = [];
  const macdTimes: number[] = [];

  for (let i = 0; i < bars.length; i++) {
    if (fastEma[i] !== null && slowEma[i] !== null) {
      macdRaw.push((fastEma[i] as number) - (slowEma[i] as number));
      macdTimes.push(bars[i].time);
    }
  }

  const signalVals = calculateEMAFromValues(macdRaw, signal);
  const macd: TimeValuePoint[] = [];
  const signalPts: TimeValuePoint[] = [];
  const histogram: { time: number; value: number; color: string }[] = [];

  for (let i = 0; i < macdRaw.length; i++) {
    const time = macdTimes[i];
    const mVal = macdRaw[i];
    macd.push({ time, value: mVal });
    const sVal = signalVals[i];
    if (sVal !== null) {
      signalPts.push({ time, value: sVal });
      const hist = mVal - sVal;
      histogram.push({
        time,
        value: hist,
        color: hist >= 0 ? 'rgba(21, 128, 61, 0.55)' : 'rgba(185, 28, 28, 0.55)',
      });
    }
  }

  return { macd, signal: signalPts, histogram };
}

export function calculateStochRSI(
  bars: OHLCVBar[],
  rsiPeriod: number,
  stochPeriod: number,
  kSmooth: number,
  dSmooth: number
): { k: TimeValuePoint[]; d: TimeValuePoint[] } {
  const rsiPts = calculateRSI(bars, rsiPeriod);
  if (rsiPts.length < stochPeriod) return { k: [], d: [] };

  const rawK: number[] = [];
  const rawTimes: number[] = [];

  for (let i = stochPeriod - 1; i < rsiPts.length; i++) {
    let minRsi = Infinity;
    let maxRsi = -Infinity;
    for (let j = i - stochPeriod + 1; j <= i; j++) {
      if (rsiPts[j].value < minRsi) minRsi = rsiPts[j].value;
      if (rsiPts[j].value > maxRsi) maxRsi = rsiPts[j].value;
    }
    const denom = maxRsi - minRsi;
    const val = denom === 0 ? 50 : ((rsiPts[i].value - minRsi) / denom) * 100;
    rawK.push(val);
    rawTimes.push(rsiPts[i].time);
  }

  // Smooth K
  const kPts: TimeValuePoint[] = [];
  const kVals: number[] = [];
  for (let i = kSmooth - 1; i < rawK.length; i++) {
    let sum = 0;
    for (let j = i - kSmooth + 1; j <= i; j++) sum += rawK[j];
    const v = sum / kSmooth;
    kVals.push(v);
    kPts.push({ time: rawTimes[i], value: v });
  }

  // Smooth D
  const dPts: TimeValuePoint[] = [];
  for (let i = dSmooth - 1; i < kVals.length; i++) {
    let sum = 0;
    for (let j = i - dSmooth + 1; j <= i; j++) sum += kVals[j];
    dPts.push({ time: kPts[i].time, value: sum / dSmooth });
  }

  return { k: kPts, d: dPts };
}

export function calculateIchimoku(
  bars: OHLCVBar[],
  convPeriod = 9,
  basePeriod = 26,
  spanBPeriod = 52
): {
  tenkan: TimeValuePoint[];
  kijun: TimeValuePoint[];
  spanA: TimeValuePoint[];
  spanB: TimeValuePoint[];
} {
  const donchianMid = (endIdx: number, len: number): number | null => {
    if (endIdx < len - 1) return null;
    let hi = -Infinity;
    let lo = Infinity;
    for (let i = endIdx - len + 1; i <= endIdx; i++) {
      if (bars[i].high > hi) hi = bars[i].high;
      if (bars[i].low < lo) lo = bars[i].low;
    }
    return (hi + lo) / 2;
  };

  const tenkan: TimeValuePoint[] = [];
  const kijun: TimeValuePoint[] = [];
  const spanA: TimeValuePoint[] = [];
  const spanB: TimeValuePoint[] = [];

  for (let i = 0; i < bars.length; i++) {
    const t = donchianMid(i, convPeriod);
    const k = donchianMid(i, basePeriod);
    const sb = donchianMid(i, spanBPeriod);
    const time = bars[i].time;
    if (t !== null) tenkan.push({ time, value: t });
    if (k !== null) kijun.push({ time, value: k });
    if (t !== null && k !== null) spanA.push({ time, value: (t + k) / 2 });
    if (sb !== null) spanB.push({ time, value: sb });
  }

  return { tenkan, kijun, spanA, spanB };
}

export function calculateClassicPivots(
  bars: OHLCVBar[],
  lookback = 96
): { pp: number; r1: number; r2: number; s1: number; s2: number } | null {
  if (bars.length < 2) return null;
  const start = Math.max(0, bars.length - Math.max(10, lookback) - 1);
  const end = Math.max(start + 1, bars.length - 1);
  let hi = -Infinity;
  let lo = Infinity;
  for (let i = start; i < end; i++) {
    if (bars[i].high > hi) hi = bars[i].high;
    if (bars[i].low < lo) lo = bars[i].low;
  }
  const close = bars[end - 1].close;
  const pp = (hi + lo + close) / 3;
  const r1 = 2 * pp - lo;
  const s1 = 2 * pp - hi;
  const r2 = pp + (hi - lo);
  const s2 = pp - (hi - lo);
  return { pp, r1, r2, s1, s2 };
}

export function calculateADX(
  bars: OHLCVBar[],
  period = 14
): { adx: TimeValuePoint[]; plusDI: TimeValuePoint[]; minusDI: TimeValuePoint[] } {
  if (bars.length < period * 2 + 1) return { adx: [], plusDI: [], minusDI: [] };
  const trs: number[] = [];
  const plusDMs: number[] = [];
  const minusDMs: number[] = [];

  for (let i = 1; i < bars.length; i++) {
    const cur = bars[i];
    const prev = bars[i - 1];
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );
    const upMove = cur.high - prev.high;
    const downMove = prev.low - cur.low;
    const pDM = upMove > downMove && upMove > 0 ? upMove : 0;
    const mDM = downMove > upMove && downMove > 0 ? downMove : 0;
    trs.push(tr);
    plusDMs.push(pDM);
    minusDMs.push(mDM);
  }

  let sTR = 0;
  let sPDM = 0;
  let sMDM = 0;
  for (let i = 0; i < period; i++) {
    sTR += trs[i];
    sPDM += plusDMs[i];
    sMDM += minusDMs[i];
  }

  const plusDI: TimeValuePoint[] = [];
  const minusDI: TimeValuePoint[] = [];
  const dxList: { time: number; dx: number }[] = [];

  const pushDI = (barIdx: number) => {
    const pdi = sTR === 0 ? 0 : (100 * sPDM) / sTR;
    const mdi = sTR === 0 ? 0 : (100 * sMDM) / sTR;
    const time = bars[barIdx].time;
    plusDI.push({ time, value: pdi });
    minusDI.push({ time, value: mdi });
    const denom = pdi + mdi;
    dxList.push({ time, dx: denom === 0 ? 0 : (100 * Math.abs(pdi - mdi)) / denom });
  };

  pushDI(period);
  for (let i = period; i < trs.length; i++) {
    sTR = sTR - sTR / period + trs[i];
    sPDM = sPDM - sPDM / period + plusDMs[i];
    sMDM = sMDM - sMDM / period + minusDMs[i];
    pushDI(i + 1);
  }

  const adx: TimeValuePoint[] = [];
  if (dxList.length >= period) {
    let adxVal = 0;
    for (let i = 0; i < period; i++) adxVal += dxList[i].dx;
    adxVal /= period;
    adx.push({ time: dxList[period - 1].time, value: adxVal });
    for (let i = period; i < dxList.length; i++) {
      adxVal = (adxVal * (period - 1) + dxList[i].dx) / period;
      adx.push({ time: dxList[i].time, value: adxVal });
    }
  }

  return { adx, plusDI, minusDI };
}

export function calculateOBV(bars: OHLCVBar[]): TimeValuePoint[] {
  if (bars.length === 0) return [];
  const out: TimeValuePoint[] = [{ time: bars[0].time, value: 0 }];
  let obv = 0;
  for (let i = 1; i < bars.length; i++) {
    if (bars[i].close > bars[i - 1].close) obv += bars[i].volume;
    else if (bars[i].close < bars[i - 1].close) obv -= bars[i].volume;
    out.push({ time: bars[i].time, value: obv });
  }
  return out;
}

export function calculateWMAFromValues(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  const weightSum = (period * (period + 1)) / 2;
  for (let i = period - 1; i < values.length; i++) {
    let sum = 0;
    for (let w = 1; w <= period; w++) {
      sum += values[i - period + w] * w;
    }
    out[i] = sum / weightSum;
  }
  return out;
}

export function calculateWMA(
  bars: OHLCVBar[],
  period: number,
  src: IndicatorPriceSource = 'close'
): TimeValuePoint[] {
  if (bars.length < period || period <= 0) return [];
  const vals = bars.map((b) => getBarSourceValue(b, src));
  const raw = calculateWMAFromValues(vals, period);
  const out: TimeValuePoint[] = [];
  for (let i = 0; i < bars.length; i++) {
    const v = raw[i];
    if (v !== null) out.push({ time: bars[i].time, value: v });
  }
  return out;
}

export function calculateHMA(
  bars: OHLCVBar[],
  period: number,
  src: IndicatorPriceSource = 'close'
): TimeValuePoint[] {
  if (bars.length < period || period <= 1) return [];
  const vals = bars.map((b) => getBarSourceValue(b, src));
  const halfPeriod = Math.max(1, Math.floor(period / 2));
  const sqrtPeriod = Math.max(1, Math.floor(Math.sqrt(period)));

  const halfWma = calculateWMAFromValues(vals, halfPeriod);
  const fullWma = calculateWMAFromValues(vals, period);

  const diffSeries: number[] = [];
  for (let i = 0; i < vals.length; i++) {
    const h = halfWma[i];
    const f = fullWma[i];
    if (h !== null && f !== null) {
      diffSeries.push(2 * h - f);
    } else {
      diffSeries.push(vals[i]);
    }
  }

  const hmaVals = calculateWMAFromValues(diffSeries, sqrtPeriod);
  const out: TimeValuePoint[] = [];
  for (let i = 0; i < bars.length; i++) {
    const v = hmaVals[i];
    if (v !== null && i >= period - 1) {
      out.push({ time: bars[i].time, value: v });
    }
  }
  return out;
}

export function calculateVWMA(bars: OHLCVBar[], period: number): TimeValuePoint[] {
  if (bars.length < period || period <= 0) return [];
  const out: TimeValuePoint[] = [];
  let pvSum = 0;
  let vSum = 0;
  for (let i = 0; i < bars.length; i++) {
    const pv = bars[i].close * bars[i].volume;
    pvSum += pv;
    vSum += bars[i].volume;
    if (i >= period) {
      pvSum -= bars[i - period].close * bars[i - period].volume;
      vSum -= bars[i - period].volume;
    }
    if (i >= period - 1 && vSum > 0) {
      out.push({ time: bars[i].time, value: pvSum / vSum });
    }
  }
  return out;
}

export function calculateDEMA(
  bars: OHLCVBar[],
  period: number,
  src: IndicatorPriceSource = 'close'
): TimeValuePoint[] {
  if (bars.length < period || period <= 0) return [];
  const vals = bars.map((b) => getBarSourceValue(b, src));
  const ema1 = calculateEMAFromValues(vals, period);
  const cleanEma1 = ema1.map((v, i) => (v !== null ? v : vals[i]));
  const ema2 = calculateEMAFromValues(cleanEma1, period);
  const out: TimeValuePoint[] = [];
  for (let i = 0; i < bars.length; i++) {
    const e1 = ema1[i];
    const e2 = ema2[i];
    if (e1 !== null && e2 !== null) {
      out.push({ time: bars[i].time, value: 2 * e1 - e2 });
    }
  }
  return out;
}

export function calculateKeltnerChannels(
  bars: OHLCVBar[],
  period = 20,
  multiplier = 2,
  atrPeriod = 10
): {
  upper: TimeValuePoint[];
  basis: TimeValuePoint[];
  lower: TimeValuePoint[];
} {
  const basis = calculateEMA(bars, period, 'close');
  const atr = calculateATR(bars, atrPeriod);
  const atrMap = new Map<number, number>();
  for (const a of atr) atrMap.set(a.time, a.value);

  const upper: TimeValuePoint[] = [];
  const lower: TimeValuePoint[] = [];
  const validBasis: TimeValuePoint[] = [];

  for (const b of basis) {
    const aVal = atrMap.get(b.time);
    if (aVal !== undefined) {
      validBasis.push(b);
      upper.push({ time: b.time, value: b.value + multiplier * aVal });
      lower.push({ time: b.time, value: b.value - multiplier * aVal });
    }
  }
  return { upper, basis: validBasis, lower };
}

export function calculateDonchianChannels(
  bars: OHLCVBar[],
  period = 20
): {
  upper: TimeValuePoint[];
  basis: TimeValuePoint[];
  lower: TimeValuePoint[];
} {
  if (bars.length < period || period <= 0) return { upper: [], basis: [], lower: [] };
  const upper: TimeValuePoint[] = [];
  const basis: TimeValuePoint[] = [];
  const lower: TimeValuePoint[] = [];

  for (let i = period - 1; i < bars.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let k = i - period + 1; k <= i; k++) {
      if (bars[k].high > hh) hh = bars[k].high;
      if (bars[k].low < ll) ll = bars[k].low;
    }
    const mid = (hh + ll) / 2;
    upper.push({ time: bars[i].time, value: hh });
    basis.push({ time: bars[i].time, value: mid });
    lower.push({ time: bars[i].time, value: ll });
  }
  return { upper, basis, lower };
}

export function calculatePSAR(bars: OHLCVBar[], step = 0.02, maxStep = 0.2): TimeValuePoint[] {
  if (bars.length < 2) return [];
  const out: TimeValuePoint[] = [];
  let isUp = bars[1].close >= bars[0].close;
  let ep = isUp ? Math.max(bars[0].high, bars[1].high) : Math.min(bars[0].low, bars[1].low);
  let sar = isUp ? Math.min(bars[0].low, bars[1].low) : Math.max(bars[0].high, bars[1].high);
  let af = step;

  out.push({ time: bars[0].time, value: sar });

  for (let i = 1; i < bars.length; i++) {
    const prevSar = sar;
    sar = prevSar + af * (ep - prevSar);

    if (isUp) {
      if (i >= 2) sar = Math.min(sar, bars[i - 1].low, bars[i - 2].low);
      else sar = Math.min(sar, bars[i - 1].low);

      if (bars[i].low < sar) {
        isUp = false;
        sar = ep;
        ep = bars[i].low;
        af = step;
      } else {
        if (bars[i].high > ep) {
          ep = bars[i].high;
          af = Math.min(maxStep, af + step);
        }
      }
    } else {
      if (i >= 2) sar = Math.max(sar, bars[i - 1].high, bars[i - 2].high);
      else sar = Math.max(sar, bars[i - 1].high);

      if (bars[i].high > sar) {
        isUp = true;
        sar = ep;
        ep = bars[i].high;
        af = step;
      } else {
        if (bars[i].low < ep) {
          ep = bars[i].low;
          af = Math.min(maxStep, af + step);
        }
      }
    }
    out.push({ time: bars[i].time, value: sar });
  }
  return out;
}

export function calculateAnchoredVWAP(
  bars: OHLCVBar[],
  anchorTimeSec?: number
): TimeValuePoint[] {
  if (bars.length === 0) return [];
  const anchor = anchorTimeSec ?? bars[0].time;
  const out: TimeValuePoint[] = [];
  let cumVol = 0;
  let cumPv = 0;

  for (const b of bars) {
    if (b.time >= anchor) {
      const typical = (b.high + b.low + b.close) / 3;
      cumVol += b.volume;
      cumPv += typical * b.volume;
      out.push({
        time: b.time,
        value: cumVol > 0 ? cumPv / cumVol : typical,
      });
    }
  }
  return out;
}

export function calculateZigZag(bars: OHLCVBar[], deviationPct = 3): TimeValuePoint[] {
  if (bars.length < 2) return [];
  const dev = Math.max(0.001, deviationPct / 100);
  const out: TimeValuePoint[] = [{ time: bars[0].time, value: bars[0].close }];
  let lastPivotPrice = bars[0].close;
  let trend: 1 | -1 = 1;

  for (let i = 1; i < bars.length; i++) {
    const high = bars[i].high;
    const low = bars[i].low;
    if (trend === 1) {
      if (high > lastPivotPrice) {
        lastPivotPrice = high;
        out[out.length - 1] = { time: bars[i].time, value: high };
      } else if (lastPivotPrice * (1 - dev) >= low) {
        trend = -1;
        lastPivotPrice = low;
        out.push({ time: bars[i].time, value: low });
      }
    } else {
      if (low < lastPivotPrice) {
        lastPivotPrice = low;
        out[out.length - 1] = { time: bars[i].time, value: low };
      } else if (lastPivotPrice * (1 + dev) <= high) {
        trend = 1;
        lastPivotPrice = high;
        out.push({ time: bars[i].time, value: high });
      }
    }
  }
  if (out[out.length - 1].time !== bars[bars.length - 1].time) {
    out.push({ time: bars[bars.length - 1].time, value: bars[bars.length - 1].close });
  }
  return out;
}

export function calculateStochastic(
  bars: OHLCVBar[],
  kPeriod = 14,
  dPeriod = 3,
  smooth = 3
): {
  k: TimeValuePoint[];
  d: TimeValuePoint[];
} {
  if (bars.length < kPeriod) return { k: [], d: [] };
  const rawFastK: number[] = [];
  const times: number[] = [];

  for (let i = kPeriod - 1; i < bars.length; i++) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = i - kPeriod + 1; j <= i; j++) {
      if (bars[j].high > highest) highest = bars[j].high;
      if (bars[j].low < lowest) lowest = bars[j].low;
    }
    const range = highest - lowest;
    const fk = range > 0 ? ((bars[i].close - lowest) / range) * 100 : 50;
    rawFastK.push(fk);
    times.push(bars[i].time);
  }

  const smoothedK: number[] = [];
  for (let i = 0; i < rawFastK.length; i++) {
    if (i < smooth - 1) {
      let sum = 0;
      for (let s = 0; s <= i; s++) sum += rawFastK[s];
      smoothedK.push(sum / (i + 1));
    } else {
      let sum = 0;
      for (let s = i - smooth + 1; s <= i; s++) sum += rawFastK[s];
      smoothedK.push(sum / smooth);
    }
  }

  const kPoints: TimeValuePoint[] = [];
  const dPoints: TimeValuePoint[] = [];
  for (let i = 0; i < smoothedK.length; i++) {
    kPoints.push({ time: times[i], value: smoothedK[i] });
    if (i >= dPeriod - 1) {
      let dSum = 0;
      for (let j = i - dPeriod + 1; j <= i; j++) dSum += smoothedK[j];
      dPoints.push({ time: times[i], value: dSum / dPeriod });
    }
  }
  return { k: kPoints, d: dPoints };
}

export function calculateCCI(bars: OHLCVBar[], period = 20): TimeValuePoint[] {
  if (bars.length < period || period <= 0) return [];
  const out: TimeValuePoint[] = [];
  const tpList = bars.map((b) => (b.high + b.low + b.close) / 3);

  for (let i = period - 1; i < bars.length; i++) {
    let tpSum = 0;
    for (let k = i - period + 1; k <= i; k++) tpSum += tpList[k];
    const ma = tpSum / period;

    let mdSum = 0;
    for (let k = i - period + 1; k <= i; k++) mdSum += Math.abs(tpList[k] - ma);
    const md = mdSum / period;

    const cci = md > 0 ? (tpList[i] - ma) / (0.015 * md) : 0;
    out.push({ time: bars[i].time, value: cci });
  }
  return out;
}

export function calculateWilliamsR(bars: OHLCVBar[], period = 14): TimeValuePoint[] {
  if (bars.length < period || period <= 0) return [];
  const out: TimeValuePoint[] = [];
  for (let i = period - 1; i < bars.length; i++) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let k = i - period + 1; k <= i; k++) {
      if (bars[k].high > highest) highest = bars[k].high;
      if (bars[k].low < lowest) lowest = bars[k].low;
    }
    const range = highest - lowest;
    const wr = range > 0 ? ((highest - bars[i].close) / range) * -100 : -50;
    out.push({ time: bars[i].time, value: wr });
  }
  return out;
}

export function calculateMFI(bars: OHLCVBar[], period = 14): TimeValuePoint[] {
  if (bars.length < period + 1 || period <= 0) return [];
  const out: TimeValuePoint[] = [];
  const typical = bars.map((b) => (b.high + b.low + b.close) / 3);
  const rawMoneyFlow = bars.map((b, i) => typical[i] * b.volume);

  for (let i = period; i < bars.length; i++) {
    let posFlow = 0;
    let negFlow = 0;
    for (let k = i - period + 1; k <= i; k++) {
      if (typical[k] > typical[k - 1]) posFlow += rawMoneyFlow[k];
      else if (typical[k] < typical[k - 1]) negFlow += rawMoneyFlow[k];
    }
    const mfi = negFlow === 0 ? 100 : 100 - 100 / (1 + posFlow / negFlow);
    out.push({ time: bars[i].time, value: mfi });
  }
  return out;
}

export function calculateCMF(bars: OHLCVBar[], period = 20): TimeValuePoint[] {
  if (bars.length < period || period <= 0) return [];
  const out: TimeValuePoint[] = [];
  const mfvList = bars.map((b) => {
    const range = b.high - b.low;
    const mult = range > 0 ? (b.close - b.low - (b.high - b.close)) / range : 0;
    return mult * b.volume;
  });

  for (let i = period - 1; i < bars.length; i++) {
    let mfvSum = 0;
    let volSum = 0;
    for (let k = i - period + 1; k <= i; k++) {
      mfvSum += mfvList[k];
      volSum += bars[k].volume;
    }
    const cmf = volSum > 0 ? mfvSum / volSum : 0;
    out.push({ time: bars[i].time, value: cmf });
  }
  return out;
}

export function calculateAroon(
  bars: OHLCVBar[],
  period = 14
): {
  up: TimeValuePoint[];
  down: TimeValuePoint[];
  oscillator: TimeValuePoint[];
} {
  if (bars.length < period + 1 || period <= 0) {
    return { up: [], down: [], oscillator: [] };
  }
  const up: TimeValuePoint[] = [];
  const down: TimeValuePoint[] = [];
  const oscillator: TimeValuePoint[] = [];

  for (let i = period; i < bars.length; i++) {
    let highestIdx = i;
    let lowestIdx = i;
    let highest = -Infinity;
    let lowest = Infinity;
    for (let k = i - period; k <= i; k++) {
      if (bars[k].high >= highest) {
        highest = bars[k].high;
        highestIdx = k;
      }
      if (bars[k].low <= lowest) {
        lowest = bars[k].low;
        lowestIdx = k;
      }
    }
    const upVal = ((period - (i - highestIdx)) / period) * 100;
    const downVal = ((period - (i - lowestIdx)) / period) * 100;
    up.push({ time: bars[i].time, value: upVal });
    down.push({ time: bars[i].time, value: downVal });
    oscillator.push({ time: bars[i].time, value: upVal - downVal });
  }
  return { up, down, oscillator };
}

export function calculateROC(
  bars: OHLCVBar[],
  period = 9,
  src: IndicatorPriceSource = 'close'
): TimeValuePoint[] {
  if (bars.length <= period || period <= 0) return [];
  const out: TimeValuePoint[] = [];
  const vals = bars.map((b) => getBarSourceValue(b, src));
  for (let i = period; i < bars.length; i++) {
    const prev = vals[i - period];
    const curr = vals[i];
    const roc = prev !== 0 ? ((curr - prev) / prev) * 100 : 0;
    out.push({ time: bars[i].time, value: roc });
  }
  return out;
}

export function calculateAwesomeOscillator(bars: OHLCVBar[]): TimeValuePoint[] {
  if (bars.length < 34) return [];
  const midpoints = bars.map((b) => (b.high + b.low) / 2);
  const out: TimeValuePoint[] = [];
  for (let i = 33; i < bars.length; i++) {
    let fastSum = 0;
    for (let k = i - 4; k <= i; k++) fastSum += midpoints[k];
    let slowSum = 0;
    for (let k = i - 33; k <= i; k++) slowSum += midpoints[k];
    out.push({ time: bars[i].time, value: fastSum / 5 - slowSum / 34 });
  }
  return out;
}

export function calculateTRIX(bars: OHLCVBar[], period = 15): TimeValuePoint[] {
  if (bars.length < period * 3 || period <= 0) return [];
  const closes = bars.map((b) => b.close);
  const ema1 = calculateEMAFromValues(closes, period);
  const clean1 = ema1.map((v, i) => (v !== null ? v : closes[i]));
  const ema2 = calculateEMAFromValues(clean1, period);
  const clean2 = ema2.map((v, i) => (v !== null ? v : clean1[i]));
  const ema3 = calculateEMAFromValues(clean2, period);

  const out: TimeValuePoint[] = [];
  for (let i = 1; i < bars.length; i++) {
    const curr = ema3[i];
    const prev = ema3[i - 1];
    if (curr !== null && prev !== null && prev !== 0) {
      out.push({ time: bars[i].time, value: ((curr - prev) / prev) * 10000 });
    }
  }
  return out;
}

export function calculateRenko(bars: OHLCVBar[], brickSizeOverride?: number): OHLCVBar[] {
  if (bars.length === 0) return [];
  let brickSize = brickSizeOverride;
  if (!brickSize || brickSize <= 0) {
    const atrPts = calculateATR(bars, 14);
    brickSize = atrPts[atrPts.length - 1]?.value || bars[0].close * 0.01;
    if (brickSize <= 0) brickSize = 1;
  }

  const renko: OHLCVBar[] = [];
  let currentOpen = bars[0].close;
  let currentClose = bars[0].close;

  for (const b of bars) {
    let diff = b.close - currentClose;
    while (Math.abs(diff) >= brickSize) {
      const isUp = diff > 0;
      const nextOpen = isUp ? currentClose : currentClose;
      const nextClose = isUp ? nextOpen + brickSize : nextOpen - brickSize;
      renko.push({
        time: b.time,
        open: nextOpen,
        high: Math.max(nextOpen, nextClose),
        low: Math.min(nextOpen, nextClose),
        close: nextClose,
        volume: b.volume / Math.max(1, Math.round(Math.abs(diff) / brickSize)),
      });
      currentOpen = nextOpen;
      currentClose = nextClose;
      diff = b.close - currentClose;
    }
  }
  return renko.length > 0 ? renko : bars;
}

export interface VolumeProfileBin {
  price: number;
  totalVolume: number;
  upVolume: number;
  downVolume: number;
}

export interface VolumeProfileResult {
  bins: VolumeProfileBin[];
  pocPrice: number;
  vahPrice: number;
  valPrice: number;
  maxVolume: number;
  totalVolume: number;
}

export function calculateVolumeProfile(bars: OHLCVBar[], rowCount = 28): VolumeProfileResult | null {
  if (bars.length === 0) return null;
  let minPrice = Infinity;
  let maxPrice = -Infinity;
  let totalVolume = 0;

  for (const b of bars) {
    if (b.low < minPrice) minPrice = b.low;
    if (b.high > maxPrice) maxPrice = b.high;
    totalVolume += b.volume;
  }
  if (!Number.isFinite(minPrice) || !Number.isFinite(maxPrice) || minPrice >= maxPrice) return null;

  const binStep = (maxPrice - minPrice) / rowCount;
  const bins: VolumeProfileBin[] = Array.from({ length: rowCount }, (_, i) => ({
    price: minPrice + (i + 0.5) * binStep,
    totalVolume: 0,
    upVolume: 0,
    downVolume: 0,
  }));

  for (const b of bars) {
    const isUp = b.close >= b.open;
    const startIdx = Math.max(0, Math.min(rowCount - 1, Math.floor((b.low - minPrice) / binStep)));
    const endIdx = Math.max(0, Math.min(rowCount - 1, Math.floor((b.high - minPrice) / binStep)));
    const count = Math.max(1, endIdx - startIdx + 1);
    const volPerBin = b.volume / count;

    for (let k = startIdx; k <= endIdx; k++) {
      bins[k].totalVolume += volPerBin;
      if (isUp) bins[k].upVolume += volPerBin;
      else bins[k].downVolume += volPerBin;
    }
  }

  let pocIdx = 0;
  let maxVolume = 0;
  for (let i = 0; i < bins.length; i++) {
    if (bins[i].totalVolume > maxVolume) {
      maxVolume = bins[i].totalVolume;
      pocIdx = i;
    }
  }
  const pocPrice = bins[pocIdx].price;

  const targetVA = totalVolume * 0.7;
  let vaVol = bins[pocIdx].totalVolume;
  let lowIdx = pocIdx;
  let highIdx = pocIdx;

  while (vaVol < targetVA && (lowIdx > 0 || highIdx < bins.length - 1)) {
    const nextLowVol = lowIdx > 0 ? bins[lowIdx - 1].totalVolume : -1;
    const nextHighVol = highIdx < bins.length - 1 ? bins[highIdx + 1].totalVolume : -1;
    if (nextHighVol >= nextLowVol && highIdx < bins.length - 1) {
      highIdx++;
      vaVol += bins[highIdx].totalVolume;
    } else if (lowIdx > 0) {
      lowIdx--;
      vaVol += bins[lowIdx].totalVolume;
    } else if (highIdx < bins.length - 1) {
      highIdx++;
      vaVol += bins[highIdx].totalVolume;
    }
  }

  return {
    bins,
    pocPrice,
    vahPrice: bins[highIdx].price,
    valPrice: bins[lowIdx].price,
    maxVolume,
    totalVolume,
  };
}

export function computeIndicatorPrimarySeries(
  ind: IndicatorConfig,
  allIndicators: IndicatorConfig[],
  bars: OHLCVBar[],
  visitedUids = new Set<string>()
): { time: number; value: number }[] {
  if (visitedUids.has(ind.uid) || visitedUids.size > 8) {
    return bars.map((b) => ({ time: b.time, value: b.close }));
  }
  visitedUids.add(ind.uid);

  let sourceBars = bars;
  if (ind.sourceUid) {
    const parentInd = allIndicators.find((i) => i.uid === ind.sourceUid);
    if (parentInd) {
      const parentPts = computeIndicatorPrimarySeries(parentInd, allIndicators, bars, visitedUids);
      const parentMap = new Map<number, number>();
      for (const p of parentPts) parentMap.set(p.time, p.value);
      sourceBars = bars.map((b) => {
        const val = parentMap.get(b.time) ?? b.close;
        return { ...b, open: val, high: val, low: val, close: val };
      });
    }
  }

  const p = ind.params.period ?? 20;
  const src = ind.source || 'close';

  switch (ind.id) {
    case 'sma':
      return calculateSMA(sourceBars, p, src);
    case 'ema':
      return calculateEMA(sourceBars, p, src);
    case 'wma':
      return calculateWMA(sourceBars, p, src);
    case 'hma':
      return calculateHMA(sourceBars, p, src);
    case 'vwma':
      return calculateVWMA(sourceBars, p);
    case 'dema':
      return calculateDEMA(sourceBars, p, src);
    case 'rsi':
      return calculateRSI(sourceBars, p, src);
    case 'macd':
      return calculateMACD(
        sourceBars,
        ind.params.fast ?? 12,
        ind.params.slow ?? 26,
        ind.params.signal ?? 9,
        src
      ).macd;
    case 'atr':
      return calculateATR(sourceBars, p);
    case 'vwap':
      return calculateVWAP(sourceBars, ind.params.anchorBars ?? 60);
    case 'anchored-vwap':
      return calculateAnchoredVWAP(sourceBars, ind.anchorTime);
    case 'zigzag':
      return calculateZigZag(sourceBars, ind.params.deviationPct ?? 3);
    case 'roc':
      return calculateROC(sourceBars, ind.params.period ?? 9, src);
    default:
      return sourceBars.map((b) => ({ time: b.time, value: b.close }));
  }
}
