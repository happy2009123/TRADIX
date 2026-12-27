import express from 'express';
import { createMt5Router } from './mt5Routes.ts';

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

export interface OHLCVBar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface YahooTick {
  yahooSymbol: string;
  price: number;
  timeSec: number;
  change?: number;
  changePercent?: number;
  dayVolume?: number;
}

interface YahooChartFetchSpec {
  yahooInterval: string;
  targetBucketSec: number;
  windowSec: number;
  needsAggregation: boolean;
}

const TIMEFRAME_SPECS: Record<Timeframe, YahooChartFetchSpec> = {
  '1m': { yahooInterval: '1m', targetBucketSec: 60, windowSec: 5 * 86400, needsAggregation: false },
  '2m': { yahooInterval: '1m', targetBucketSec: 120, windowSec: 6 * 86400, needsAggregation: true },
  '3m': { yahooInterval: '1m', targetBucketSec: 180, windowSec: 6 * 86400, needsAggregation: true },
  '5m': { yahooInterval: '5m', targetBucketSec: 300, windowSec: 25 * 86400, needsAggregation: false },
  '10m': { yahooInterval: '5m', targetBucketSec: 600, windowSec: 35 * 86400, needsAggregation: true },
  '15m': { yahooInterval: '15m', targetBucketSec: 900, windowSec: 45 * 86400, needsAggregation: false },
  '20m': { yahooInterval: '5m', targetBucketSec: 1200, windowSec: 45 * 86400, needsAggregation: true },
  '30m': { yahooInterval: '30m', targetBucketSec: 1800, windowSec: 55 * 86400, needsAggregation: false },
  '45m': { yahooInterval: '15m', targetBucketSec: 2700, windowSec: 55 * 86400, needsAggregation: true },
  '1h': { yahooInterval: '1h', targetBucketSec: 3600, windowSec: 180 * 86400, needsAggregation: false },
  '2h': { yahooInterval: '1h', targetBucketSec: 7200, windowSec: 300 * 86400, needsAggregation: true },
  '3h': { yahooInterval: '1h', targetBucketSec: 10800, windowSec: 360 * 86400, needsAggregation: true },
  '4h': { yahooInterval: '1h', targetBucketSec: 14400, windowSec: 480 * 86400, needsAggregation: true },
  '6h': { yahooInterval: '1h', targetBucketSec: 21600, windowSec: 600 * 86400, needsAggregation: true },
  '8h': { yahooInterval: '1h', targetBucketSec: 28800, windowSec: 680 * 86400, needsAggregation: true },
  '12h': { yahooInterval: '1h', targetBucketSec: 43200, windowSec: 720 * 86400, needsAggregation: true },
  '1D': { yahooInterval: '1d', targetBucketSec: 86400, windowSec: 1200 * 86400, needsAggregation: false },
  '2D': { yahooInterval: '1d', targetBucketSec: 172800, windowSec: 1800 * 86400, needsAggregation: true },
  '3D': { yahooInterval: '1d', targetBucketSec: 259200, windowSec: 2100 * 86400, needsAggregation: true },
  '4D': { yahooInterval: '1d', targetBucketSec: 345600, windowSec: 2400 * 86400, needsAggregation: true },
  '5D': { yahooInterval: '1d', targetBucketSec: 432000, windowSec: 2700 * 86400, needsAggregation: true },
  '1W': { yahooInterval: '1wk', targetBucketSec: 604800, windowSec: 4200 * 86400, needsAggregation: false },
  '2W': { yahooInterval: '1wk', targetBucketSec: 1209600, windowSec: 5200 * 86400, needsAggregation: true },
  '1M': { yahooInterval: '1mo', targetBucketSec: 2592000, windowSec: 8500 * 86400, needsAggregation: false },
  '3M': { yahooInterval: '1mo', targetBucketSec: 7776000, windowSec: 10000 * 86400, needsAggregation: true },
  '6M': { yahooInterval: '1mo', targetBucketSec: 15552000, windowSec: 11000 * 86400, needsAggregation: true },
  '12M': { yahooInterval: '1mo', targetBucketSec: 31536000, windowSec: 12000 * 86400, needsAggregation: true },
};

const YAHOO_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json,text/plain,*/*',
  'Accept-Language': 'en-US,en;q=0.9',
  Referer: 'https://finance.yahoo.com/',
  Origin: 'https://finance.yahoo.com',
};

const YAHOO_SYMBOL_ALIASES: Record<string, string> = {
  '^SSEC': '000001.SS',
  ETHUSD: 'ETH-USD',
  BTCUSD: 'BTC-USD',
  SOLUSD: 'SOL-USD',
  XRPUSD: 'XRP-USD',
  DOGEUSD: 'DOGE-USD',
  ADAUSD: 'ADA-USD',
  BNBUSD: 'BNB-USD',
  LTCUSD: 'LTC-USD',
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
};

const RANGE_FALLBACK_BY_TF: Record<Timeframe, string> = {
  '1m': '7d',
  '2m': '7d',
  '3m': '7d',
  '5m': '1mo',
  '10m': '1mo',
  '15m': '1mo',
  '20m': '1mo',
  '30m': '1mo',
  '45m': '1mo',
  '1h': '6mo',
  '2h': '6mo',
  '3h': '6mo',
  '4h': '6mo',
  '6h': '2y',
  '8h': '2y',
  '12h': '2y',
  '1D': '5y',
  '2D': '5y',
  '3D': '5y',
  '4D': '5y',
  '5D': '5y',
  '1W': '10y',
  '2W': '10y',
  '1M': 'max',
  '3M': 'max',
  '6M': 'max',
  '12M': 'max',
};

const INDEX_FUTURES_SET = new Set(['ES=F', 'NQ=F', 'YM=F', 'RTY=F', 'NIY=F', 'NKD=F', 'FESX=F']);

const TWELVE_DATA_BASE_URL = 'https://api.twelvedata.com';

const TWELVE_DATA_INTERVAL_BY_TF: Record<Timeframe, string> = {
  '1m': '1min',
  '2m': '1min',
  '3m': '1min',
  '5m': '5min',
  '10m': '5min',
  '15m': '15min',
  '20m': '5min',
  '30m': '30min',
  '45m': '45min',
  '1h': '1h',
  '2h': '2h',
  '3h': '1h',
  '4h': '4h',
  '6h': '1h',
  '8h': '8h',
  '12h': '1h',
  '1D': '1day',
  '2D': '1day',
  '3D': '1day',
  '4D': '1day',
  '5D': '1day',
  '1W': '1week',
  '2W': '1week',
  '1M': '1month',
  '3M': '1month',
  '6M': '1month',
  '12M': '1month',
};

const DAILY_OR_HIGHER_TF = new Set<Timeframe>([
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
]);

function getTwelveDataApiKey(): string {
  return (process.env.TWELVE_DATA_API_KEY || '').trim();
}

function toTwelveDataFxSymbol(yahooSymbol: string): string | null {
  const upper = yahooSymbol.trim().toUpperCase();
  if (!/^[A-Z]{6}=X$/.test(upper)) return null;
  return `${upper.slice(0, 3)}/${upper.slice(3, 6)}`;
}

/**
 * Standard global interbank FX session hours (UTC):
 * Open Sunday 22:00 UTC through Friday 22:00 UTC; closed on weekends.
 */
function isInterbankFxMarketOpen(nowMs = Date.now()): boolean {
  const d = new Date(nowMs);
  const day = d.getUTCDay(); // 0=Sun .. 5=Fri .. 6=Sat
  const hour = d.getUTCHours();
  if (day === 6) return false;
  if (day === 5 && hour >= 22) return false;
  if (day === 0 && hour < 22) return false;
  return true;
}

function getLastInterbankFxCloseSec(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  const day = d.getUTCDay();
  const hour = d.getUTCHours();
  let daysBack = 0;
  if (day === 6) daysBack = 1;
  else if (day === 0 && hour < 22) daysBack = 2;
  else if (day === 5 && hour >= 22) daysBack = 0;
  else if (day > 0 && day < 5) daysBack = day + 2;
  else if (day === 5 && hour < 22) daysBack = 7;

  const target = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() - daysBack,
    21,
    59,
    59
  );
  return Math.floor(target / 1000);
}

function parseTwelveDataUtcSec(datetime: string): number {
  const s = datetime.trim();
  if (!s) return 0;
  const iso = s.includes(' ') ? `${s.replace(' ', 'T')}Z` : `${s}T00:00:00Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
}

function formatTwelveDataUtcEnd(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

const TWELVE_DATA_STALE_TTL_MS = 30 * 60 * 1000;
const twelveDataLastGoodCache = new Map<
  string,
  { payload: Record<string, unknown>; fetchedAt: number }
>();
const twelveDataRequestTimestamps: number[] = [];
const TWELVE_DATA_MAX_RPM = 7;
let twelveDataCooldownUntil = 0;

function canSpendTwelveDataCredit(): boolean {
  const now = Date.now();
  if (now < twelveDataCooldownUntil) return false;
  while (twelveDataRequestTimestamps.length > 0 && now - twelveDataRequestTimestamps[0] > 60_000) {
    twelveDataRequestTimestamps.shift();
  }
  return twelveDataRequestTimestamps.length < TWELVE_DATA_MAX_RPM;
}

function recordTwelveDataCredit(): void {
  const now = Date.now();
  twelveDataRequestTimestamps.push(now);
  while (twelveDataRequestTimestamps.length > 0 && now - twelveDataRequestTimestamps[0] > 60_000) {
    twelveDataRequestTimestamps.shift();
  }
}

function getTwelveDataChartTtlMs(tf: Timeframe, isPagination: boolean): number {
  if (!isInterbankFxMarketOpen()) return 30 * 60 * 1000;
  if (isPagination) return 300000;
  if (tf === '1m' || tf === '3m' || tf === '5m') return 120000;
  if (tf === '15m' || tf === '30m' || tf === '1h') return 300000;
  return 900000;
}

const FINER_AGGREGATION_SOURCES: Partial<Record<Timeframe, Timeframe[]>> = {
  '3m': ['1m'],
  '5m': ['1m'],
  '15m': ['5m', '1m'],
  '30m': ['15m', '5m', '1m'],
  '1h': ['30m', '15m', '5m'],
  '2h': ['1h', '30m', '15m'],
  '4h': ['2h', '1h', '30m'],
  '1D': ['4h', '1h'],
};

function tryAggregateCachedTwelveDataChart(params: {
  yahooSymbol: string;
  tf: Timeframe;
  spec: YahooChartFetchSpec;
  limit: number;
  maxAgeMs: number;
}): Record<string, unknown> | null {
  const sources = FINER_AGGREGATION_SOURCES[params.tf];
  if (!sources) return null;
  const now = Date.now();

  for (const srcTf of sources) {
    for (const [key, entry] of twelveDataLastGoodCache.entries()) {
      if (!key.startsWith(`${params.yahooSymbol}:${srcTf}:latest:`)) continue;
      if (now - entry.fetchedAt > params.maxAgeMs) continue;
      const srcBars = Array.isArray(entry.payload.bars) ? (entry.payload.bars as OHLCVBar[]) : [];
      if (srcBars.length < 30) continue;

      const buckets = new Map<number, OHLCVBar>();
      for (const b of srcBars) {
        const bt = getBucketTime(b.time, params.tf, params.spec.targetBucketSec);
        const existing = buckets.get(bt);
        if (!existing) {
          buckets.set(bt, { ...b, time: bt });
        } else {
          existing.high = Math.max(existing.high, b.high);
          existing.low = Math.min(existing.low, b.low);
          existing.close = b.close;
          existing.volume += b.volume;
        }
      }

      let bars = Array.from(buckets.values()).sort((a, b) => a.time - b.time);
      if (bars.length < 40) continue;
      if (bars.length > params.limit) bars = bars.slice(-params.limit);

      const firstBar = bars[0];
      const lastBar = bars[bars.length - 1];
      const marketStatus: 'open' | 'closed' = isInterbankFxMarketOpen() ? 'open' : 'closed';
      return {
        yahooSymbol: params.yahooSymbol,
        timeframe: params.tf,
        bars,
        marketStatus,
        lastMarketTime: lastBar.time,
        meta: {
          regularMarketPrice: lastBar.close,
          regularMarketTime: lastBar.time,
          chartPreviousClose: firstBar.open,
          currency: params.yahooSymbol.toUpperCase().slice(3, 6) || 'USD',
          exchangeName: 'Interbank FX',
          symbol: params.yahooSymbol,
          shortName: params.yahooSymbol.replace('=X', ''),
          instrumentType: 'CURRENCY',
          priceHint: params.yahooSymbol.toUpperCase().includes('JPY') ? 3 : 5,
          marketStatus,
        },
        hasMore: true,
      };
    }
  }
  return null;
}

async function fetchTwelveDataFxChart(params: {
  yahooSymbol: string;
  tf: Timeframe;
  spec: YahooChartFetchSpec;
  limit: number;
  endTimeSec?: number;
}): Promise<{ bars: OHLCVBar[]; lastBarTime: number; marketStatus: 'open' | 'closed' } | null> {
  const apiKey = getTwelveDataApiKey();
  const tdSymbol = toTwelveDataFxSymbol(params.yahooSymbol);
  if (!apiKey || !tdSymbol) return null;

  const interval = TWELVE_DATA_INTERVAL_BY_TF[params.tf];
  if (!interval) return null;

  const isIntraday = !DAILY_OR_HIGHER_TF.has(params.tf);
  const isMultiDayIntraday =
    params.tf === '15m' ||
    params.tf === '30m' ||
    params.tf === '45m' ||
    params.tf === '1h' ||
    params.tf === '2h' ||
    params.tf === '3h' ||
    params.tf === '4h' ||
    params.tf === '6h' ||
    params.tf === '8h' ||
    params.tf === '12h';

  const rawOutputSize = params.spec.needsAggregation
    ? Math.min(Math.max(params.limit * 3, 240), 1200)
    : isMultiDayIntraday
      ? Math.min(Math.max(Math.ceil(params.limit * 1.5), 180), 800)
      : Math.min(Math.max(params.limit, 120), 500);

  const query = new URLSearchParams({
    symbol: tdSymbol,
    interval,
    outputsize: String(rawOutputSize),
    timezone: 'UTC',
    apikey: apiKey,
  });

  const hasCustomEnd = Boolean(
    params.endTimeSec && Number.isFinite(params.endTimeSec) && params.endTimeSec > 0
  );
  let effectiveEndSec = hasCustomEnd ? Math.floor(params.endTimeSec!) : Math.floor(Date.now() / 1000);
  if ((isIntraday || params.tf === '1D') && !isInterbankFxMarketOpen(effectiveEndSec * 1000)) {
    effectiveEndSec = getLastInterbankFxCloseSec(effectiveEndSec * 1000);
    query.set('end_date', formatTwelveDataUtcEnd(effectiveEndSec));
  } else if (hasCustomEnd) {
    query.set('end_date', formatTwelveDataUtcEnd(effectiveEndSec));
  }

  if (!canSpendTwelveDataCredit()) return null;
  recordTwelveDataCredit();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${TWELVE_DATA_BASE_URL}/time_series?${query.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (res.status === 429) {
      twelveDataCooldownUntil = Date.now() + 20000;
      return null;
    }
    if (!res.ok) return null;
    const json = (await res.json()) as {
      status?: string;
      code?: number;
      values?: Array<{
        datetime?: string;
        open?: string;
        high?: string;
        low?: string;
        close?: string;
        volume?: string;
      }>;
    };
    if (json.code === 429) {
      twelveDataCooldownUntil = Date.now() + 20000;
      return null;
    }
    if (json.status === 'error' || !Array.isArray(json.values) || json.values.length === 0) {
      return null;
    }

    const rawBars: OHLCVBar[] = [];
    for (const row of json.values) {
      const t = row.datetime ? parseTwelveDataUtcSec(row.datetime) : 0;
      const o = Number(row.open);
      const h = Number(row.high);
      const l = Number(row.low);
      const c = Number(row.close);
      const v = row.volume ? Number(row.volume) : 0;
      if (
        !Number.isFinite(t) ||
        t <= 0 ||
        !Number.isFinite(o) ||
        !Number.isFinite(h) ||
        !Number.isFinite(l) ||
        !Number.isFinite(c) ||
        o <= 0 ||
        h <= 0 ||
        l <= 0 ||
        c <= 0
      ) {
        continue;
      }

      if (isIntraday && !isInterbankFxMarketOpen(t * 1000)) {
        continue;
      }
      if (params.tf === '1D') {
        const day = new Date(t * 1000).getUTCDay();
        if (day === 6 || day === 0) continue;
      }

      rawBars.push({
        time: t,
        open: o,
        high: Math.max(h, o, c),
        low: Math.min(l, o, c),
        close: c,
        volume: Number.isFinite(v) && v >= 0 ? v : 0,
      });
    }

    if (rawBars.length === 0) return null;
    rawBars.sort((a, b) => a.time - b.time);

    const shouldAggregate = params.spec.needsAggregation || !isIntraday;
    const buckets = new Map<number, OHLCVBar>();
    for (const b of rawBars) {
      const bucketTime = shouldAggregate
        ? getBucketTime(b.time, params.tf, params.spec.targetBucketSec)
        : b.time;
      const existing = buckets.get(bucketTime);
      if (!existing) {
        buckets.set(bucketTime, { ...b, time: bucketTime });
      } else {
        existing.high = Math.max(existing.high, b.high);
        existing.low = Math.min(existing.low, b.low);
        existing.close = b.close;
        existing.volume += b.volume;
      }
    }

    let bars = Array.from(buckets.values()).sort((a, b) => a.time - b.time);
    if (bars.length > params.limit) {
      bars = bars.slice(-params.limit);
    }

    const lastBarTime = bars[bars.length - 1]?.time ?? 0;
    const marketStatus: 'open' | 'closed' = isInterbankFxMarketOpen() ? 'open' : 'closed';
    return { bars, lastBarTime, marketStatus };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

const SERVER_KRAKEN_FX_GOLD_MAP: Record<string, string> = {
  'EURUSD=X': 'EURUSD',
  'GBPUSD=X': 'GBPUSD',
  'USDJPY=X': 'USDJPY',
  'AUDUSD=X': 'AUDUSD',
  'USDCAD=X': 'USDCAD',
  'USDCHF=X': 'USDCHF',
  'EURGBP=X': 'EURGBP',
  'EURJPY=X': 'EURJPY',
  'EURCHF=X': 'EURCHF',
  'EURCAD=X': 'EURCAD',
  'EURAUD=X': 'EURAUD',
  'AUDJPY=X': 'AUDJPY',
  'GC=F': 'PAXGUSD',
};

const SERVER_KRAKEN_KEY_TO_YAHOO: Record<string, string> = {
  ZEURZUSD: 'EURUSD=X',
  EURUSD: 'EURUSD=X',
  ZGBPZUSD: 'GBPUSD=X',
  GBPUSD: 'GBPUSD=X',
  ZUSDZJPY: 'USDJPY=X',
  USDJPY: 'USDJPY=X',
  AUDUSD: 'AUDUSD=X',
  ZUSDZCAD: 'USDCAD=X',
  USDCAD: 'USDCAD=X',
  USDCHF: 'USDCHF=X',
  EURGBP: 'EURGBP=X',
  EURJPY: 'EURJPY=X',
  EURCHF: 'EURCHF=X',
  EURCAD: 'EURCAD=X',
  EURAUD: 'EURAUD=X',
  AUDJPY: 'AUDJPY=X',
};

// Pairs where Kraken Spot FX consistently has deep liquidity & 5-decimal ticks vs Yahoo quantized FX
const SERVER_KRAKEN_PREFERRED_FX = new Set<string>([
  'EURUSD=X',
  'GBPUSD=X',
  'AUDUSD=X',
  'USDCAD=X',
]);

interface CandleHealthMetrics {
  sampleCount: number;
  flatRatio: number;
  dojiRatio: number;
  zeroWickRatio: number;
  score: number;
}

function evaluateCandleHealth(bars: OHLCVBar[]): CandleHealthMetrics {
  const sample = bars.slice(-100);
  const n = sample.length;
  if (n === 0) {
    return { sampleCount: 0, flatRatio: 1, dojiRatio: 1, zeroWickRatio: 1, score: 100 };
  }
  let flatCount = 0;
  let dojiCount = 0;
  let zeroWickCount = 0;
  for (const b of sample) {
    if (b.high === b.low) flatCount += 1;
    if (Math.abs(b.open - b.close) <= 1e-12) dojiCount += 1;
    if (
      b.high > b.low &&
      b.high === Math.max(b.open, b.close) &&
      b.low === Math.min(b.open, b.close)
    ) {
      zeroWickCount += 1;
    }
  }
  const flatRatio = flatCount / n;
  const dojiRatio = dojiCount / n;
  const zeroWickRatio = zeroWickCount / n;
  const score = flatRatio * 4 + dojiRatio * 1.5 + zeroWickRatio * 0.5;
  return { sampleCount: n, flatRatio, dojiRatio, zeroWickRatio, score };
}

interface KrakenFxQuoteSnapshot {
  last: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  volume: number;
  timeSec: number;
  fetchedAt: number;
}

async function fetchKrakenFxTickers(
  yahooSymbols: string[]
): Promise<Map<string, KrakenFxQuoteSnapshot>> {
  const out = new Map<string, KrakenFxQuoteSnapshot>();
  const pairs = Array.from(
    new Set(
      yahooSymbols
        .map((s) => s.trim().toUpperCase())
        .filter((s) => s.endsWith('=X') && SERVER_KRAKEN_FX_GOLD_MAP[s])
        .map((s) => SERVER_KRAKEN_FX_GOLD_MAP[s])
    )
  );
  if (pairs.length === 0) return out;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(
      `https://api.kraken.com/0/public/Ticker?pair=${encodeURIComponent(pairs.join(','))}`,
      { headers: { Accept: 'application/json' }, signal: controller.signal }
    );
    if (!res.ok) return out;
    const json = (await res.json().catch(() => null)) as {
      error?: string[];
      result?: Record<
        string,
        {
          c?: [string, string];
          v?: [string, string];
          l?: [string, string];
          h?: [string, string];
          o?: string;
        }
      >;
    } | null;
    if (!json || (Array.isArray(json.error) && json.error.length > 0) || !json.result) {
      return out;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const nowMs = Date.now();
    for (const [rawKey, item] of Object.entries(json.result)) {
      const ySym = SERVER_KRAKEN_KEY_TO_YAHOO[rawKey];
      if (!ySym) continue;
      const last = Number(item?.c?.[0]);
      if (!Number.isFinite(last) || last <= 0) continue;
      const open = Number(item?.o || last);
      const high = Number(item?.h?.[0] || last);
      const low = Number(item?.l?.[0] || last);
      const volume = Number(item?.v?.[0] || 0);
      out.set(ySym, {
        last,
        open: Number.isFinite(open) && open > 0 ? open : last,
        high: Number.isFinite(high) && high > 0 ? Math.max(high, last, open) : last,
        low: Number.isFinite(low) && low > 0 ? Math.min(low, last, open) : last,
        prevClose: Number.isFinite(open) && open > 0 ? open : last,
        volume: Number.isFinite(volume) && volume >= 0 ? volume : 0,
        timeSec: nowSec,
        fetchedAt: nowMs,
      });
    }
  } catch {
    // Ignore transient Kraken ticker failures
  } finally {
    clearTimeout(timeout);
  }
  return out;
}

const SERVER_KRAKEN_INTERVAL_MAP: Record<Timeframe, { interval: number; agg: boolean }> = {
  '1m': { interval: 1, agg: false },
  '2m': { interval: 1, agg: true },
  '3m': { interval: 1, agg: true },
  '5m': { interval: 5, agg: false },
  '10m': { interval: 5, agg: true },
  '15m': { interval: 15, agg: false },
  '20m': { interval: 5, agg: true },
  '30m': { interval: 30, agg: false },
  '45m': { interval: 15, agg: true },
  '1h': { interval: 60, agg: false },
  '2h': { interval: 60, agg: true },
  '3h': { interval: 60, agg: true },
  '4h': { interval: 240, agg: false },
  '6h': { interval: 240, agg: true },
  '8h': { interval: 240, agg: true },
  '12h': { interval: 240, agg: true },
  '1D': { interval: 1440, agg: false },
  '2D': { interval: 1440, agg: true },
  '3D': { interval: 1440, agg: true },
  '4D': { interval: 1440, agg: true },
  '5D': { interval: 1440, agg: true },
  '1W': { interval: 10080, agg: false },
  '2W': { interval: 10080, agg: true },
  '1M': { interval: 1440, agg: true },
  '3M': { interval: 10080, agg: true },
  '6M': { interval: 10080, agg: true },
  '12M': { interval: 10080, agg: true },
};

async function fetchKrakenFxOrGoldBars(
  yahooSymbol: string,
  tf: Timeframe,
  spec: YahooChartFetchSpec,
  limit: number,
  endTimeSec?: number
): Promise<OHLCVBar[] | null> {
  const pair = SERVER_KRAKEN_FX_GOLD_MAP[yahooSymbol.toUpperCase()];
  if (!pair) return null;
  const kSpec = SERVER_KRAKEN_INTERVAL_MAP[tf];
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(pair)}&interval=${kSpec.interval}`,
      { headers: { Accept: 'application/json' }, signal: controller.signal }
    );
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as {
      error?: string[];
      result?: Record<string, unknown>;
    } | null;
    if (!json || (Array.isArray(json.error) && json.error.length > 0) || !json.result) {
      return null;
    }
    const key = Object.keys(json.result).find((k) => k !== 'last');
    if (!key || !Array.isArray(json.result[key])) return null;
    const rawRows = json.result[key] as unknown[];
    const buckets = new Map<number, OHLCVBar>();
    const isDailyOrHigher = DAILY_OR_HIGHER_TF.has(tf);

    for (const row of rawRows) {
      if (!Array.isArray(row) || row.length < 7) continue;
      const tSec = Math.floor(Number(row[0]));
      const o = Number(row[1]);
      const h = Number(row[2]);
      const l = Number(row[3]);
      const c = Number(row[4]);
      const v = Number(row[6] ?? 0);
      if (!Number.isFinite(tSec) || tSec <= 0 || !Number.isFinite(o) || o <= 0 || !Number.isFinite(c) || c <= 0) {
        continue;
      }
      if (endTimeSec && tSec > endTimeSec) continue;
      const bt = kSpec.agg || isDailyOrHigher ? getBucketTime(tSec, tf, spec.targetBucketSec) : tSec;
      const ex = buckets.get(bt);
      if (!ex) {
        buckets.set(bt, {
          time: bt,
          open: o,
          high: Math.max(h, o, c),
          low: Math.min(l, o, c),
          close: c,
          volume: Number.isFinite(v) && v >= 0 ? v : 0,
        });
      } else {
        ex.high = Math.max(ex.high, h, o, c);
        ex.low = Math.min(ex.low, l, o, c);
        ex.close = c;
        ex.volume += Number.isFinite(v) && v >= 0 ? v : 0;
      }
    }
    const bars = Array.from(buckets.values()).sort((a, b) => a.time - b.time);
    return bars.length > 0 ? bars.slice(-limit) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// Keyless ECB/Frankfurter FX daily fallback when Twelve Data and Yahoo are both unavailable
async function fetchFrankfurterFxBars(
  yahooSymbol: string,
  daysBack = 365
): Promise<OHLCVBar[] | null> {
  const tdSymbol = toTwelveDataFxSymbol(yahooSymbol);
  if (!tdSymbol) return null;
  const [base, quote] = tdSymbol.split('/');
  if (!base || !quote) return null;

  const end = new Date();
  const start = new Date(end.getTime() - daysBack * 86400 * 1000);
  const startStr = start.toISOString().slice(0, 10);
  const endStr = end.toISOString().slice(0, 10);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `https://api.frankfurter.dev/v1/${encodeURIComponent(startStr)}..${encodeURIComponent(endStr)}?base=${encodeURIComponent(base)}&symbols=${encodeURIComponent(quote)}`,
      { headers: { Accept: 'application/json' }, signal: controller.signal }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      rates?: Record<string, Record<string, number>>;
    };
    const entries = Object.entries(json.rates || {}).sort(([a], [b]) => a.localeCompare(b));
    if (entries.length === 0) return null;

    const bars: OHLCVBar[] = [];
    let prevClose = 0;
    for (const [dateStr, rateMap] of entries) {
      const rate = Number(rateMap?.[quote]);
      const ms = Date.parse(`${dateStr}T00:00:00Z`);
      if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(ms)) continue;
      const open = prevClose > 0 ? prevClose : rate;
      prevClose = rate;
      bars.push({
        time: Math.floor(ms / 1000),
        open,
        high: Math.max(open, rate),
        low: Math.min(open, rate),
        close: rate,
        volume: 0,
      });
    }
    return bars.length > 0 ? bars : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// CNBC Harmony Bars fallback — works reliably from cloud/Vercel IPs with zero API keys
const CNBC_INDEX_MAP: Record<string, string> = {
  '^GSPC': '.SPX',
  '^NDX': '.NDX',
  '^IXIC': '.IXIC',
  '^DJI': '.DJI',
  '^GDAXI': '.GDAXI',
  '^RUT': '.RUT',
  '^VIX': '.VIX',
  '^NSEI': '.NSEI',
  '^NSEBANK': '.NSEBANK',
  '^BSESN': '.BSESN',
  '^FTSE': '.FTSE',
  '^FCHI': '.FCHI',
  '^STOXX50E': '.STOXX50E',
  '^SSMI': '.SSMI',
  '^IBEX': '.IBEX',
  '^N225': '.N225',
  '^HSI': '.HSI',
  '^KS11': '.KS11',
  '^AXJO': '.AXJO',
  '000001.SS': '.SSEC',
  '^SSEC': '.SSEC',
  '^TWII': '.TWII',
  '^GSPTSE': '.GSPTSE',
  '^BVSP': '.BVSP',
  'DX-Y.NYB': '.DXY',
  '^TNX': 'US10Y',
};

const CNBC_FUTURE_MAP: Record<string, string> = {
  'GC=F': '@GC.1',
  'SI=F': '@SI.1',
  'CL=F': '@CL.1',
  'BZ=F': '@LCO.1',
  'NG=F': '@NG.1',
  'HG=F': '@HG.1',
  'ES=F': '@ES.1',
  'NQ=F': '@NQ.1',
  'YM=F': '@YM.1',
  'RTY=F': '@RTY.1',
};

const CNBC_SUFFIX_MAP: Record<string, string> = {
  '.NS': '-IN',
  '.BO': '-IN',
  '.L': '-GB',
  '.HK': '-HK',
  '.T': '-JP',
  '.DE': '-DE',
  '.PA': '-FR',
  '.TO': '-CA',
  '.AX': '-AU',
  '.SW': '-CH',
  '.SS': '-CN',
  '.SZ': '-CN',
  '.KS': '-KR',
  '.TW': '-TW',
  '.SA': '-BR',
};

function toCnbcSymbol(yahooSymbol: string): string | null {
  const upper = yahooSymbol.trim().toUpperCase();
  if (!upper) return null;
  if (CNBC_INDEX_MAP[upper]) return CNBC_INDEX_MAP[upper];
  if (CNBC_FUTURE_MAP[upper]) return CNBC_FUTURE_MAP[upper];
  if (upper.endsWith('=X')) {
    const pair = upper.slice(0, -2);
    if (pair.length === 6) {
      if (pair.endsWith('USD')) return `${pair.slice(0, 3)}=`;
      if (pair.startsWith('USD')) return `${pair.slice(3, 6)}=`;
      return `${pair}=`;
    }
  }
  if (upper.startsWith('^')) {
    return `.${upper.slice(1)}`;
  }
  for (const [ySuffix, cSuffix] of Object.entries(CNBC_SUFFIX_MAP)) {
    if (upper.endsWith(ySuffix)) {
      return `${upper.slice(0, -ySuffix.length)}${cSuffix}`;
    }
  }
  if (/^[A-Z0-9.\-]{1,12}$/.test(upper)) {
    return upper;
  }
  return null;
}

function formatCnbcTimestamp(epochSec: number): string {
  const d = new Date(epochSec * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    String(d.getUTCFullYear()) +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds())
  );
}

const CNBC_INTERVAL_MAP: Record<Timeframe, { code: string; windowSec: number; agg: boolean }> = {
  '1m': { code: '1M', windowSec: 5 * 86400, agg: false },
  '2m': { code: '1M', windowSec: 6 * 86400, agg: true },
  '3m': { code: '1M', windowSec: 6 * 86400, agg: true },
  '5m': { code: '5M', windowSec: 18 * 86400, agg: false },
  '10m': { code: '5M', windowSec: 28 * 86400, agg: true },
  '15m': { code: '15M', windowSec: 35 * 86400, agg: false },
  '20m': { code: '5M', windowSec: 35 * 86400, agg: true },
  '30m': { code: '30M', windowSec: 50 * 86400, agg: false },
  '45m': { code: '15M', windowSec: 60 * 86400, agg: true },
  '1h': { code: '1H', windowSec: 120 * 86400, agg: false },
  '2h': { code: '1H', windowSec: 200 * 86400, agg: true },
  '3h': { code: '1H', windowSec: 260 * 86400, agg: true },
  '4h': { code: '1H', windowSec: 340 * 86400, agg: true },
  '6h': { code: '1H', windowSec: 420 * 86400, agg: true },
  '8h': { code: '1H', windowSec: 480 * 86400, agg: true },
  '12h': { code: '1H', windowSec: 540 * 86400, agg: true },
  '1D': { code: '1D', windowSec: 900 * 86400, agg: false },
  '2D': { code: '1D', windowSec: 1200 * 86400, agg: true },
  '3D': { code: '1D', windowSec: 1500 * 86400, agg: true },
  '4D': { code: '1D', windowSec: 1800 * 86400, agg: true },
  '5D': { code: '1D', windowSec: 2100 * 86400, agg: true },
  '1W': { code: '1W', windowSec: 2800 * 86400, agg: false },
  '2W': { code: '1W', windowSec: 3600 * 86400, agg: true },
  '1M': { code: '1MO', windowSec: 6500 * 86400, agg: false },
  '3M': { code: '1MO', windowSec: 7500 * 86400, agg: true },
  '6M': { code: '1MO', windowSec: 8500 * 86400, agg: true },
  '12M': { code: '1MO', windowSec: 9000 * 86400, agg: true },
};

async function fetchCnbcChart(params: {
  yahooSymbol: string;
  tf: Timeframe;
  spec: YahooChartFetchSpec;
  limit: number;
  endTimeSec?: number;
}): Promise<{
  bars: OHLCVBar[];
  name?: string;
  exchange?: string;
  marketStatus: 'open' | 'closed';
  lastBarTime: number;
} | null> {
  const cnbcSym = toCnbcSymbol(params.yahooSymbol);
  if (!cnbcSym) return null;

  const cSpec = CNBC_INTERVAL_MAP[params.tf];
  const endSec = params.endTimeSec && params.endTimeSec > 0
    ? Math.floor(params.endTimeSec)
    : Math.floor(Date.now() / 1000) + 86400;
  const startSec = Math.max(0, endSec - cSpec.windowSec);
  const tz = params.yahooSymbol.toUpperCase().endsWith('=X') ? 'UTC' : 'EST5EDT';

  const url = `https://ts-api.cnbc.com/harmony/app/bars/${encodeURIComponent(
    cnbcSym
  )}/${cSpec.code}/${formatCnbcTimestamp(startSec)}/${formatCnbcTimestamp(endSec)}/adjusted/${tz}.json`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': YAHOO_HEADERS['User-Agent'],
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as {
      barData?: {
        companyName?: string;
        exchange?: { name?: string; display?: string } | null;
        priceBars?: Array<{
          open?: string | number;
          high?: string | number;
          low?: string | number;
          close?: string | number;
          volume?: string | number;
          tradeTimeinMills?: number;
        }>;
      };
    } | null;

    const rawList = json?.barData?.priceBars;
    if (!Array.isArray(rawList) || rawList.length === 0) return null;

    const isDailyOrHigher = DAILY_OR_HIGHER_TF.has(params.tf);
    const buckets = new Map<number, OHLCVBar>();

    for (const row of rawList) {
      const tMs = Number(row.tradeTimeinMills);
      const o = Number(row.open);
      const h = Number(row.high);
      const l = Number(row.low);
      const c = Number(row.close);
      const v = Number(row.volume ?? 0);
      if (
        !Number.isFinite(tMs) ||
        tMs <= 0 ||
        !Number.isFinite(o) ||
        !Number.isFinite(h) ||
        !Number.isFinite(l) ||
        !Number.isFinite(c) ||
        o <= 0 ||
        h <= 0 ||
        l <= 0 ||
        c <= 0
      ) {
        continue;
      }

      const rawSec = Math.floor(tMs / 1000);
      if (params.endTimeSec && rawSec > params.endTimeSec) continue;
      const bucketTime =
        cSpec.agg || isDailyOrHigher
          ? getBucketTime(rawSec, params.tf, params.spec.targetBucketSec)
          : rawSec;

      const existing = buckets.get(bucketTime);
      if (!existing) {
        buckets.set(bucketTime, {
          time: bucketTime,
          open: o,
          high: Math.max(h, o, c),
          low: Math.min(l, o, c),
          close: c,
          volume: Number.isFinite(v) && v >= 0 ? v : 0,
        });
      } else {
        existing.high = Math.max(existing.high, h, o, c);
        existing.low = Math.min(existing.low, l, o, c);
        existing.close = c;
        existing.volume += Number.isFinite(v) && v >= 0 ? v : 0;
      }
    }

    let bars = Array.from(buckets.values()).sort((a, b) => a.time - b.time);
    if (bars.length === 0) return null;
    if (bars.length > params.limit) bars = bars.slice(-params.limit);

    const lastBarTime = bars[bars.length - 1].time;
    const isFx = params.yahooSymbol.toUpperCase().endsWith('=X');
    const day = new Date().getUTCDay();
    const marketStatus: 'open' | 'closed' = isFx
      ? isInterbankFxMarketOpen()
        ? 'open'
        : 'closed'
      : day === 0 || day === 6
        ? 'closed'
        : 'open';

    return {
      bars,
      name: json?.barData?.companyName,
      exchange: json?.barData?.exchange?.display || json?.barData?.exchange?.name,
      marketStatus,
      lastBarTime,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// Keyless Nasdaq daily historical fallback for US stocks/ETFs when both Yahoo and CNBC are unavailable
async function fetchNasdaqStockDailyBars(symbol: string, limit = 250): Promise<OHLCVBar[] | null> {
  const clean = symbol.trim().toUpperCase();
  if (!/^[A-Z0-9.\-]{1,8}$/.test(clean) || clean.startsWith('^') || clean.includes('=')) {
    return null;
  }
  const end = new Date();
  const start = new Date(end.getTime() - 730 * 86400 * 1000);
  const url = `https://api.nasdaq.com/api/quote/${encodeURIComponent(
    clean
  )}/historical?assetclass=stocks&fromdate=${start.toISOString().slice(0, 10)}&limit=${Math.min(limit, 500)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': YAHOO_HEADERS['User-Agent'],
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as {
      data?: {
        tradesTable?: {
          rows?: Array<{
            date?: string;
            close?: string;
            open?: string;
            high?: string;
            low?: string;
            volume?: string;
          }>;
        };
      };
    } | null;
    const rows = json?.data?.tradesTable?.rows;
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const num = (s?: string) => Number(String(s || '').replace(/[$,]/g, ''));
    const parsed: OHLCVBar[] = [];
    for (const r of rows) {
      if (!r.date) continue;
      const parts = r.date.split('/');
      if (parts.length !== 3) continue;
      const iso = `${parts[2]}-${parts[0].padStart(2, '0')}-${parts[1].padStart(2, '0')}T00:00:00Z`;
      const ms = Date.parse(iso);
      const o = num(r.open);
      const h = num(r.high);
      const l = num(r.low);
      const c = num(r.close);
      const v = num(r.volume);
      if (!Number.isFinite(ms) || o <= 0 || h <= 0 || l <= 0 || c <= 0) continue;
      parsed.push({
        time: Math.floor(ms / 1000),
        open: o,
        high: Math.max(h, o, c),
        low: Math.min(l, o, c),
        close: c,
        volume: Number.isFinite(v) && v >= 0 ? v : 0,
      });
    }
    parsed.sort((a, b) => a.time - b.time);
    return parsed.length > 0 ? parsed : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// Yahoo Cookie + Crumb cache for cloud/serverless IPs (Vercel/AWS/GCP)
interface YahooAuthSession {
  cookie: string;
  crumb: string;
  fetchedAt: number;
}

let cachedYahooAuth: YahooAuthSession | null = null;
let inFlightYahooAuth: Promise<YahooAuthSession | null> | null = null;
const YAHOO_AUTH_TTL_MS = 25 * 60 * 1000;

async function getYahooAuth(forceRefresh = false): Promise<YahooAuthSession | null> {
  if (
    !forceRefresh &&
    cachedYahooAuth &&
    Date.now() - cachedYahooAuth.fetchedAt < YAHOO_AUTH_TTL_MS
  ) {
    return cachedYahooAuth;
  }
  if (inFlightYahooAuth) return inFlightYahooAuth;

  inFlightYahooAuth = (async () => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    try {
      let cookie = '';
      for (const seedUrl of ['https://fc.yahoo.com', 'https://finance.yahoo.com']) {
        try {
          const cookieRes = await fetch(seedUrl, {
            redirect: 'manual',
            headers: { 'User-Agent': YAHOO_HEADERS['User-Agent'] },
            signal: controller.signal,
          });
          const rawCookies =
            typeof cookieRes.headers.getSetCookie === 'function'
              ? cookieRes.headers.getSetCookie()
              : (cookieRes.headers.get('set-cookie') || '').split(/,(?=\s*[A-Za-z0-9_\-]+=)/);

          cookie = rawCookies
            .map((c) => c.split(';')[0]?.trim())
            .filter(Boolean)
            .join('; ');
          if (cookie) break;
        } catch {
          // Try next seed URL
        }
      }

      if (cookie) {
        try {
          const crumbRes = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
            headers: {
              ...YAHOO_HEADERS,
              Cookie: cookie,
            },
            signal: controller.signal,
          });
          if (crumbRes.ok) {
            const crumb = (await crumbRes.text()).trim();
            if (crumb && !crumb.startsWith('<')) {
              const session: YahooAuthSession = { cookie, crumb, fetchedAt: Date.now() };
              cachedYahooAuth = session;
              return session;
            }
          }
        } catch {
          // Fallback session without crumb
        }
        const fallbackSession: YahooAuthSession = { cookie, crumb: '', fetchedAt: Date.now() };
        cachedYahooAuth = fallbackSession;
        return fallbackSession;
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
      inFlightYahooAuth = null;
    }
  })();

  return inFlightYahooAuth;
}

const MAX_YAHOO_CONCURRENCY = 6;
let activeYahooRequests = 0;
const yahooWaitQueue: Array<() => void> = [];

async function withYahooSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeYahooRequests >= MAX_YAHOO_CONCURRENCY) {
    await new Promise<void>((resolve) => yahooWaitQueue.push(resolve));
  }
  activeYahooRequests += 1;
  try {
    return await fn();
  } finally {
    activeYahooRequests -= 1;
    const next = yahooWaitQueue.shift();
    if (next) next();
  }
}

function appendCrumb(pathname: string, crumb?: string): string {
  if (!crumb) return pathname;
  const sep = pathname.includes('?') ? '&' : '?';
  return `${pathname}${sep}crumb=${encodeURIComponent(crumb)}`;
}

async function fetchYahooJson(pathname: string): Promise<Record<string, unknown>> {
  return withYahooSlot(async () => {
    const hosts = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
    let lastError: Error | null = null;
    let auth = cachedYahooAuth && Date.now() - cachedYahooAuth.fetchedAt < YAHOO_AUTH_TTL_MS
      ? cachedYahooAuth
      : null;
    let refreshedAuth = false;
    const maxAttempts = process.env.VERCEL ? 2 : 3;
    const perAttemptTimeoutMs = process.env.VERCEL ? 3500 : 6000;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const host = hosts[attempt % hosts.length];
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), perAttemptTimeoutMs);
      try {
        const targetPath = appendCrumb(pathname, auth?.crumb);
        const headers: Record<string, string> = { ...YAHOO_HEADERS };
        if (auth?.cookie) {
          headers.Cookie = auth.cookie;
        }

        const res = await fetch(`${host}${targetPath}`, {
          headers,
          signal: controller.signal,
        });

        if (res.status === 401 || res.status === 403) {
          lastError = new Error(`Upstream HTTP ${res.status}`);
          if (!refreshedAuth) {
            refreshedAuth = true;
            auth = await getYahooAuth(true);
            if (auth) continue;
          }
          await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
          continue;
        }

        if (!res.ok) {
          lastError = new Error(`Upstream HTTP ${res.status}`);
          if (res.status === 429) {
            if (!refreshedAuth) {
              refreshedAuth = true;
              auth = await getYahooAuth(true);
            }
            await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
            continue;
          }
          if (res.status >= 500) {
            await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
            continue;
          }
          if (attempt >= 1) break;
          continue;
        }

        const text = await res.text();
        if (!text || text.trimStart().startsWith('<')) {
          lastError = new Error('Unexpected non-JSON market response');
          if (!refreshedAuth) {
            refreshedAuth = true;
            auth = await getYahooAuth(true);
          }
          continue;
        }

        return JSON.parse(text) as Record<string, unknown>;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error('Upstream fetch error');
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
      } finally {
        clearTimeout(timeout);
      }
    }

    throw lastError || new Error('Market data upstream unreachable');
  });
}

async function fetchYahooSparkQuotes(symbols: string[]): Promise<Map<string, Record<string, unknown>>> {
  const out = new Map<string, Record<string, unknown>>();
  if (symbols.length === 0) return out;
  try {
    const payload = await fetchYahooJson(
      `/v7/finance/spark?symbols=${encodeURIComponent(symbols.join(','))}&range=1mo&interval=1d`
    );
    const spark = payload.spark as {
      result?: Array<{
        symbol?: string;
        response?: Array<{
          meta?: Record<string, unknown>;
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              open?: Array<number | null>;
              high?: Array<number | null>;
              low?: Array<number | null>;
              close?: Array<number | null>;
              volume?: Array<number | null>;
            }>;
          };
        }>;
      }>;
    } | undefined;

    for (const item of spark?.result || []) {
      const sym = String(item.symbol || '').trim();
      const firstResp = item.response?.[0];
      if (!sym || !firstResp) continue;
      const parsed = parseYahooChartResult({ chart: { result: [firstResp] } });
      if (parsed.bars.length === 0 && !parsed.meta.regularMarketPrice) continue;
      const latestBar = parsed.bars[parsed.bars.length - 1];
      const prevBar = parsed.bars.length > 1 ? parsed.bars[parsed.bars.length - 2] : latestBar;
      const metaPrice = Number(parsed.meta.regularMarketPrice);
      const last = Number.isFinite(metaPrice) && metaPrice > 0 ? metaPrice : latestBar?.close ?? 0;
      if (last <= 0) continue;
      // Only trust chartPreviousClose when there are no bars AND it matches previousClose;
      // otherwise spark?range=1mo returns the 1-month-ago price as chartPreviousClose.
      const prevCloseMeta = Number(
        parsed.meta.previousClose ?? (parsed.bars.length === 0 ? 0 : parsed.meta.chartPreviousClose)
      );
      const prevClose =
        prevBar && prevBar !== latestBar
          ? prevBar.close
          : Number.isFinite(prevCloseMeta) && prevCloseMeta > 0
            ? prevCloseMeta
            : latestBar?.open ?? last;
      const change = last - prevClose;
      const changePercent = prevClose !== 0 ? (change / prevClose) * 100 : 0;
      const yahooStatus = resolveYahooMarketStatus(parsed.meta);
      const isFx = Boolean(toTwelveDataFxSymbol(sym));
      out.set(sym.toUpperCase(), {
        yahooSymbol: sym,
        last,
        open: latestBar?.open ?? last,
        high: latestBar?.high ?? last,
        low: latestBar?.low ?? last,
        prevClose,
        change,
        changePercent,
        volume: latestBar?.volume ?? Number(parsed.meta.regularMarketVolume || 0),
        sparkline: parsed.bars.slice(-24).map((b) => b.close),
        currency: parsed.meta.currency,
        exchangeName: parsed.meta.fullExchangeName || parsed.meta.exchangeName,
        name: parsed.meta.shortName || parsed.meta.longName || sym,
        marketStatus: isFx ? (isInterbankFxMarketOpen() ? 'open' : 'closed') : yahooStatus.marketStatus,
        lastMarketTime: yahooStatus.lastMarketTime ?? latestBar?.time,
      });
    }
  } catch {
    // Spark batch fallback is best-effort
  }
  return out;
}

async function fetchYahooBatchQuotes(symbols: string[]): Promise<Map<string, Record<string, unknown>>> {
  const out = new Map<string, Record<string, unknown>>();
  if (symbols.length === 0) return out;
  try {
    const auth = await getYahooAuth(false);
    if (!auth) return out;
    const payload = await fetchYahooJson(
      `/v7/finance/quote?symbols=${encodeURIComponent(symbols.join(','))}`
    );
    const qr = payload.quoteResponse as { result?: Array<Record<string, unknown>> } | undefined;
    for (const item of qr?.result || []) {
      const sym = String(item.symbol || '').trim();
      if (sym) out.set(sym.toUpperCase(), item);
    }
  } catch {
    // Batch quote fallback is best-effort
  }
  return out;
}

function getBucketTime(timeSec: number, tf: Timeframe, bucketSec: number): number {
  if (tf === '12M') {
    const d = new Date(timeSec * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), 0, 1) / 1000);
  }
  if (tf === '6M') {
    const d = new Date(timeSec * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() < 6 ? 0 : 6, 1) / 1000);
  }
  if (tf === '3M') {
    const d = new Date(timeSec * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1) / 1000);
  }
  if (tf === '1M') {
    const d = new Date(timeSec * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000);
  }
  if (tf === '2W') {
    const dayNum = Math.floor(timeSec / 86400);
    const weeksSinceEpochMonday = Math.floor((dayNum - 4) / 7);
    const twoWeekMondayDayNum = Math.floor(weeksSinceEpochMonday / 2) * 14 + 4;
    return twoWeekMondayDayNum * 86400;
  }
  if (tf === '1W') {
    const d = new Date(timeSec * 1000);
    const dow = d.getUTCDay();
    const daysSinceMonday = (dow + 6) % 7;
    return Math.floor(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - daysSinceMonday) / 1000
    );
  }
  if (tf === '1D') {
    const d = new Date(timeSec * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000);
  }
  return Math.floor(timeSec / bucketSec) * bucketSec;
}

function isFlatZeroVolSnapshot(bar: OHLCVBar): boolean {
  return (
    bar.volume === 0 &&
    bar.open === bar.high &&
    bar.high === bar.low &&
    bar.low === bar.close
  );
}

function isAlignedTimestamp(timeSec: number, tf: Timeframe, bucketSec: number): boolean {
  if (DAILY_OR_HIGHER_TF.has(tf)) {
    return timeSec % 3600 === 0;
  }
  return timeSec % bucketSec === 0;
}

interface YahooChartMeta {
  regularMarketTime?: unknown;
  instrumentType?: unknown;
  currentTradingPeriod?: {
    regular?: { start?: number; end?: number };
    post?: { start?: number; end?: number };
  };
}

function getMedianPositiveRange(bars: OHLCVBar[]): number {
  const ranges: number[] = [];
  for (const b of bars) {
    const r = b.high - b.low;
    if (r > 0 && Number.isFinite(r)) ranges.push(r);
  }
  if (ranges.length === 0) return 0;
  ranges.sort((a, b) => a - b);
  return ranges[Math.floor(ranges.length / 2)];
}

function repairStuckAnchorBars(bars: OHLCVBar[], bucketSec: number): OHLCVBar[] {
  if (bars.length < 3) return bars;
  const medianRange = getMedianPositiveRange(bars);
  const maxStepSec = bucketSec * 3;
  const out = bars.map((b) => ({ ...b }));

  let i = 1;
  while (i < out.length) {
    const anchor = out[i].open;
    const isAnchorRunStart =
      out[i].time - out[i - 1].time <= maxStepSec &&
      (anchor === out[i].high || anchor === out[i].low) &&
      i + 1 < out.length &&
      out[i + 1].time - out[i].time <= maxStepSec &&
      out[i + 1].open === anchor &&
      (anchor === out[i + 1].high || anchor === out[i + 1].low);

    if (!isAnchorRunStart) {
      i += 1;
      continue;
    }

    let end = i + 1;
    while (
      end + 1 < out.length &&
      out[end + 1].time - out[end].time <= maxStepSec &&
      out[end + 1].open === anchor &&
      (anchor === out[end + 1].high || anchor === out[end + 1].low)
    ) {
      end += 1;
    }

    const prevClose = out[i - 1].close;
    const gap = Math.abs(anchor - prevClose);
    const threshold = Math.max(prevClose * 0.0005, medianRange * 2, 0.01);

    if (gap > threshold) {
      let pinnedHighCount = 0;
      let pinnedLowCount = 0;
      for (let k = i; k <= end; k++) {
        if (out[k].high === anchor && anchor > out[k].close) pinnedHighCount += 1;
        if (out[k].low === anchor && anchor < out[k].close) pinnedLowCount += 1;
      }

      const isPinnedHigh = pinnedHighCount > pinnedLowCount;
      const isPinnedLow = pinnedLowCount > pinnedHighCount;

      if (isPinnedHigh || isPinnedLow) {
        const leadIn = out[i - 1];
        if (isPinnedHigh && leadIn.high === anchor) {
          const cleanBodyMax = Math.max(leadIn.open, leadIn.close);
          if (anchor - cleanBodyMax > threshold) {
            leadIn.high = cleanBodyMax;
          }
        } else if (isPinnedLow && leadIn.low === anchor) {
          const cleanBodyMin = Math.min(leadIn.open, leadIn.close);
          if (cleanBodyMin - anchor > threshold) {
            leadIn.low = cleanBodyMin;
          }
        }

        for (let k = i; k <= end; k++) {
          const bar = out[k];
          const newOpen = out[k - 1].close;
          bar.open = newOpen;
          if (isPinnedHigh && bar.high === anchor) {
            bar.high = Math.max(newOpen, bar.close);
          } else if (isPinnedLow && bar.low === anchor) {
            bar.low = Math.min(newOpen, bar.close);
          }
          bar.high = Math.max(bar.high, bar.open, bar.close);
          bar.low = Math.min(bar.low, bar.open, bar.close);
        }
      }
    }

    i = end + 1;
  }

  return out;
}

function normalizeBarsByTimeframe(
  rawBars: OHLCVBar[],
  tf: Timeframe,
  spec: YahooChartFetchSpec,
  meta?: YahooChartMeta
): OHLCVBar[] {
  if (rawBars.length === 0) return [];

  const isIntraday = !DAILY_OR_HIGHER_TF.has(tf);
  const rawBucketSec =
    spec.yahooInterval === '1m'
      ? 60
      : spec.yahooInterval === '5m'
        ? 300
        : spec.yahooInterval === '15m'
          ? 900
          : spec.yahooInterval === '30m'
            ? 1800
            : spec.yahooInterval === '1h'
              ? 3600
              : spec.targetBucketSec;

  const regEndRaw = Number(meta?.currentTradingPeriod?.regular?.end || 0);
  const regEnd = Number.isFinite(regEndRaw) && regEndRaw > 0 ? Math.floor(regEndRaw) : 0;
  const postEndRaw = Number(meta?.currentTradingPeriod?.post?.end || 0);
  const postEnd = Number.isFinite(postEndRaw) && postEndRaw > 0 ? Math.floor(postEndRaw) : 0;
  const regTimeRaw = Number(meta?.regularMarketTime || 0);
  const regTime = Number.isFinite(regTimeRaw) && regTimeRaw > 0 ? Math.floor(regTimeRaw) : 0;
  const instrumentType = String(meta?.instrumentType || '').toUpperCase();
  const isIndex = instrumentType === 'INDEX';
  const isCurrency = instrumentType === 'CURRENCY';

  let cleaned = [...rawBars];
  while (cleaned.length > 1) {
    const tail = cleaned[cleaned.length - 1];
    const prev = cleaned[cleaned.length - 2];
    if (!isFlatZeroVolSnapshot(tail)) break;

    const unaligned = !isAlignedTimestamp(tail.time, tf, spec.targetBucketSec);
    const atRegClose = isIntraday && regEnd > 0 && tail.time === regEnd;
    const atRegTime = isIntraday && regTime > 0 && tail.time === regTime;
    const pastPostClose = isIntraday && postEnd > 0 && tail.time >= postEnd;
    const afterRegCloseGap =
      isIntraday && regEnd > 0 && tail.time > regEnd && (isIndex || tail.open !== prev.close);
    const frozenFxTail = isIntraday && isCurrency && tail.close === prev.close;

    if (unaligned || atRegClose || atRegTime || pastPostClose || afterRegCloseGap || frozenFxTail) {
      cleaned.pop();
    } else {
      break;
    }
  }

  if (isIntraday) {
    cleaned = repairStuckAnchorBars(cleaned, rawBucketSec);
  }

  const buckets = new Map<number, OHLCVBar>();
  const isDuplicateMergeInterval = !spec.needsAggregation && (tf === '1W' || tf === '1M');

  for (const b of cleaned) {
    const bucketTime = getBucketTime(b.time, tf, spec.targetBucketSec);
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, {
        time: bucketTime,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume,
      });
    } else if (isDuplicateMergeInterval) {
      existing.high = Math.max(existing.high, b.high);
      existing.low = Math.min(existing.low, b.low);
      existing.close = b.close;
      existing.volume = Math.max(existing.volume, b.volume);
    } else {
      existing.high = Math.max(existing.high, b.high);
      existing.low = Math.min(existing.low, b.low);
      existing.close = b.close;
      existing.volume += b.volume;
    }
  }

  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

async function patchBsenseClosingBuckets(
  yahooSymbol: string,
  bars: OHLCVBar[],
  tf: Timeframe,
  spec: YahooChartFetchSpec
): Promise<OHLCVBar[]> {
  if (
    yahooSymbol.toUpperCase() !== '^BSESN' ||
    bars.length === 0 ||
    (tf !== '15m' && tf !== '30m' && tf !== '1h' && tf !== '2h' && tf !== '4h')
  ) {
    return bars;
  }

  try {
    const clean5mSpec: YahooChartFetchSpec = {
      yahooInterval: '5m',
      targetBucketSec: 300,
      windowSec: 60 * 86400,
      needsAggregation: false,
    };
    const payload = await fetchYahooJson(
      `/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=5m&range=1mo&includePrePost=true`
    );
    const parsed = parseYahooChartResult(payload);
    const clean5m = normalizeBarsByTimeframe(
      parsed.bars,
      '5m',
      clean5mSpec,
      parsed.meta as YahooChartMeta
    );
    if (clean5m.length === 0) return bars;

    const rebuilt = new Map<number, OHLCVBar>();
    for (const b of clean5m) {
      const bucketTime = getBucketTime(b.time, tf, spec.targetBucketSec);
      const ex = rebuilt.get(bucketTime);
      if (!ex) {
        rebuilt.set(bucketTime, { ...b, time: bucketTime });
      } else {
        ex.high = Math.max(ex.high, b.high);
        ex.low = Math.min(ex.low, b.low);
        ex.close = b.close;
        ex.volume += b.volume;
      }
    }

    return bars.map((bar) => {
      const replacement = rebuilt.get(bar.time);
      if (!replacement) return bar;
      const origRange = bar.high - bar.low;
      const cleanRange = replacement.high - replacement.low;
      if (cleanRange >= 0 && origRange > cleanRange * 1.5 && origRange - cleanRange > bar.close * 0.0005) {
        return {
          ...bar,
          open: replacement.open,
          high: replacement.high,
          low: replacement.low,
          close: replacement.close,
        };
      }
      return bar;
    });
  } catch {
    return bars;
  }
}

function resolveYahooMarketStatus(meta: Record<string, unknown>): {
  marketStatus: 'open' | 'closed';
  lastMarketTime?: number;
} {
  const regTimeRaw = Number(meta.regularMarketTime);
  const lastMarketTime =
    Number.isFinite(regTimeRaw) && regTimeRaw > 0 ? Math.floor(regTimeRaw) : undefined;
  const instrumentType = String(meta.instrumentType || '').toUpperCase();

  if (instrumentType === 'CRYPTOCURRENCY') {
    return { marketStatus: 'open', lastMarketTime };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const ctp = meta.currentTradingPeriod as
    | {
        pre?: { start?: number; end?: number };
        regular?: { start?: number; end?: number };
        post?: { start?: number; end?: number };
      }
    | undefined;

  if (ctp) {
    const periods = [ctp.pre, ctp.regular, ctp.post];
    const inSession = periods.some(
      (p) =>
        typeof p?.start === 'number' &&
        typeof p?.end === 'number' &&
        p.end > p.start &&
        nowSec >= p.start &&
        nowSec <= p.end
    );
    return { marketStatus: inSession ? 'open' : 'closed', lastMarketTime };
  }

  const day = new Date(nowSec * 1000).getUTCDay();
  const isWeekend = day === 0 || day === 6;
  return { marketStatus: isWeekend ? 'closed' : 'open', lastMarketTime };
}

function parseYahooChartResult(payload: Record<string, unknown>): {
  bars: OHLCVBar[];
  meta: Record<string, unknown>;
} {
  const chart = payload.chart as {
    result?: Array<{
      meta?: Record<string, unknown>;
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: { description?: string; code?: string };
  };

  if (chart?.error) {
    throw new Error(chart.error.description || chart.error.code || 'Yahoo chart error');
  }

  const first = chart?.result?.[0];
  if (!first) {
    return { bars: [], meta: {} };
  }

  const timestamps = first.timestamp || [];
  const quote = first.indicators?.quote?.[0];
  if (!quote || timestamps.length === 0) {
    return { bars: [], meta: first.meta || {} };
  }

  const opens = quote.open || [];
  const highs = quote.high || [];
  const lows = quote.low || [];
  const closes = quote.close || [];
  const volumes = quote.volume || [];

  const byTime = new Map<number, OHLCVBar>();

  for (let i = 0; i < timestamps.length; i++) {
    const t = Number(timestamps[i]);
    const o = Number(opens[i]);
    const h = Number(highs[i]);
    const l = Number(lows[i]);
    const c = Number(closes[i]);
    const vRaw = volumes[i];
    const v = vRaw === null || vRaw === undefined ? 0 : Number(vRaw);

    if (
      !Number.isFinite(t) ||
      t <= 0 ||
      !Number.isFinite(o) ||
      !Number.isFinite(h) ||
      !Number.isFinite(l) ||
      !Number.isFinite(c) ||
      o <= 0 ||
      h <= 0 ||
      l <= 0 ||
      c <= 0
    ) {
      continue;
    }

    const timeSec = Math.floor(t);
    byTime.set(timeSec, {
      time: timeSec,
      open: o,
      high: Math.max(h, o, c),
      low: Math.min(l, o, c),
      close: c,
      volume: Number.isFinite(v) && v >= 0 ? v : 0,
    });
  }

  const bars = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  return { bars, meta: first.meta || {} };
}

function decodeYahooPricingProtobuf(base64Payload: string): YahooTick | null {
  try {
    const buf = Buffer.from(base64Payload, 'base64');
    if (buf.length === 0) return null;

    let idx = 0;
    const readVarint = (): bigint => {
      let result = 0n;
      let shift = 0n;
      while (idx < buf.length) {
        const byte = BigInt(buf[idx++]);
        result |= (byte & 0x7fn) << shift;
        if ((byte & 0x80n) === 0n) break;
        shift += 7n;
      }
      return result;
    };

    const decodeZigzag = (u: bigint): number => Number((u >> 1n) ^ -(u & 1n));

    let id = '';
    let price = 0;
    let timeMs = Date.now();
    let change: number | undefined;
    let changePercent: number | undefined;
    let dayVolume: number | undefined;

    while (idx < buf.length) {
      const tag = Number(readVarint());
      const field = tag >> 3;
      const wire = tag & 7;

      if (wire === 0) {
        const val = readVarint();
        if (field === 3) {
          const decoded = decodeZigzag(val);
          if (decoded > 0) timeMs = decoded;
        } else if (field === 9) {
          const decoded = decodeZigzag(val);
          if (decoded >= 0) dayVolume = decoded;
        }
      } else if (wire === 1) {
        if (idx + 8 > buf.length) break;
        idx += 8;
      } else if (wire === 2) {
        const len = Number(readVarint());
        if (len < 0 || idx + len > buf.length) break;
        const slice = buf.subarray(idx, idx + len);
        idx += len;
        if (field === 1) {
          id = slice.toString('utf8');
        }
      } else if (wire === 5) {
        if (idx + 4 > buf.length) break;
        const val = buf.readFloatLE(idx);
        idx += 4;
        if (field === 2 && Number.isFinite(val)) price = val;
        else if (field === 8 && Number.isFinite(val)) changePercent = val;
        else if (field === 12 && Number.isFinite(val)) change = val;
      } else {
        break;
      }
    }

    if (!id || !Number.isFinite(price) || price <= 0) return null;
    const timeSec = timeMs > 1e12 ? Math.floor(timeMs / 1000) : Math.floor(timeMs);

    return {
      yahooSymbol: id,
      price,
      timeSec,
      change,
      changePercent,
      dayVolume,
    };
  } catch {
    return null;
  }
}

class YahooStreamerHub {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private symbolListeners = new Map<string, Set<(tick: YahooTick) => void>>();

  subscribe(yahooSymbol: string, cb: (tick: YahooTick) => void): () => void {
    let listeners = this.symbolListeners.get(yahooSymbol);
    const isNew = !listeners;
    if (!listeners) {
      listeners = new Set();
      this.symbolListeners.set(yahooSymbol, listeners);
    }
    listeners.add(cb);

    this.ensureConnected();
    if (isNew && this.ws?.readyState === WebSocket.OPEN) {
      this.sendSubscribe([yahooSymbol]);
    }

    return () => {
      const current = this.symbolListeners.get(yahooSymbol);
      if (!current) return;
      current.delete(cb);
      if (current.size === 0) {
        this.symbolListeners.delete(yahooSymbol);
        if (this.ws?.readyState === WebSocket.OPEN) {
          this.sendUnsubscribe([yahooSymbol]);
        }
      }
      if (this.symbolListeners.size === 0) {
        this.closeIfIdle();
      }
    };
  }

  private ensureConnected(): void {
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    try {
      const socket = new WebSocket('wss://streamer.finance.yahoo.com/');
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.reconnectAttempt = 0;
        const symbols = Array.from(this.symbolListeners.keys());
        if (symbols.length > 0) {
          this.sendSubscribe(symbols);
        }
      };

      socket.onmessage = (event) => {
        if (this.ws !== socket) return;
        const tick = decodeYahooPricingProtobuf(String(event.data));
        if (!tick) return;
        const listeners = this.symbolListeners.get(tick.yahooSymbol);
        if (listeners) {
          listeners.forEach((cb) => cb(tick));
        }
      };

      socket.onerror = () => {
        // Close event handles reconnect cleanly
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.ws = null;
        if (this.symbolListeners.size > 0) {
          const delay = Math.min(25000, 1000 * Math.pow(2, this.reconnectAttempt));
          this.reconnectAttempt += 1;
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (this.symbolListeners.size > 0) {
              this.ensureConnected();
            }
          }, delay);
        }
      };
    } catch {
      // Ignore immediate failure
    }
  }

  private sendSubscribe(symbols: string[]): void {
    if (this.ws?.readyState === WebSocket.OPEN && symbols.length > 0) {
      try {
        this.ws.send(JSON.stringify({ subscribe: symbols }));
      } catch {
        // Ignore transient write errors
      }
    }
  }

  private sendUnsubscribe(symbols: string[]): void {
    if (this.ws?.readyState === WebSocket.OPEN && symbols.length > 0) {
      try {
        this.ws.send(JSON.stringify({ unsubscribe: symbols }));
      } catch {
        // Ignore transient write errors
      }
    }
  }

  private closeIfIdle(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
  }
}

const yahooStreamer = new YahooStreamerHub();
const quoteCache = new Map<string, { data: Record<string, unknown>; fetchedAt: number }>();
const chartCache = new Map<string, { payload: Record<string, unknown>; fetchedAt: number }>();
const twelveDataLatestQuoteMap = new Map<
  string,
  { last: number; open: number; high: number; low: number; timeSec: number; fetchedAt: number }
>();
const krakenLatestQuoteMap = new Map<string, KrakenFxQuoteSnapshot>();
const KRAKEN_QUOTE_TTL_MS = 15_000;
const krakenDailyPrevCloseMap = new Map<string, { prevClose: number; fetchedAt: number }>();
const inFlightCharts = new Map<string, Promise<Record<string, unknown>>>();
const inFlightQuotes = new Map<string, Promise<Record<string, unknown> | null>>();

export function normalizeVercelApiUrl(rawUrl: string, originalHeader?: string): string {
  try {
    const parsed = new URL(rawUrl || '/', 'http://localhost');
    const routeParam = parsed.searchParams.get('__vercel_path');
    if (routeParam !== null) {
      parsed.searchParams.delete('__vercel_path');
      const cleaned = routeParam.replace(/^\/+/, '');
      parsed.pathname = cleaned ? `/api/${cleaned}` : '/api';
      const qs = parsed.searchParams.toString();
      return qs ? `${parsed.pathname}?${qs}` : parsed.pathname;
    }
    if (
      typeof originalHeader === 'string' &&
      originalHeader.startsWith('/api/') &&
      (parsed.pathname === '/api/index' || parsed.pathname === '/api')
    ) {
      return originalHeader;
    }
  } catch {
    // Fall back to rawUrl
  }
  return rawUrl;
}

export function createMarketApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '32kb' }));

  // Defensive URL restoration if Vercel rewrites /api/* -> /api/index
  app.use((req, res, next) => {
    const origUrl =
      typeof req.headers['x-vercel-original-url'] === 'string'
        ? req.headers['x-vercel-original-url']
        : undefined;
    req.url = normalizeVercelApiUrl(req.url || '/', origUrl);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, time: Date.now(), serverless: Boolean(process.env.VERCEL) });
  });

  const mt5Router = createMt5Router();
  app.use('/api/mt5', mt5Router);
  app.use('/mt5', mt5Router);

  app.get('/api/market/chart', async (req, res) => {
    const rawSymbol = String(req.query.yahooSymbol || '').trim();
    const yahooSymbol = YAHOO_SYMBOL_ALIASES[rawSymbol.toUpperCase()] || rawSymbol;
    const rawTf = String(req.query.timeframe || '1D').trim();
    const tf: Timeframe = Object.prototype.hasOwnProperty.call(TIMEFRAME_SPECS, rawTf)
      ? (rawTf as Timeframe)
      : '1D';
    const endTimeRaw = req.query.endTimeSec ? Number(req.query.endTimeSec) : undefined;
    const limit = Math.min(Math.max(1, Number(req.query.limit || 320) || 320), 600);

    if (!yahooSymbol || !/^[A-Za-z0-9.^=\-_]{1,24}$/.test(yahooSymbol)) {
      res.status(400).json({ error: 'Invalid symbol parameter' });
      return;
    }

    const spec = TIMEFRAME_SPECS[tf];
    const isPagination = Boolean(endTimeRaw && Number.isFinite(endTimeRaw) && endTimeRaw > 0);
    const cacheKey = `${yahooSymbol}:${tf}:${isPagination ? Math.floor(endTimeRaw! / 60) : 'latest'}:${limit}`;
    const isFxSymbol = Boolean(toTwelveDataFxSymbol(yahooSymbol));
    const cacheTtlMs =
      isFxSymbol && getTwelveDataApiKey()
        ? getTwelveDataChartTtlMs(tf, isPagination)
        : isPagination
          ? 120000
          : 45000;
    const cached = chartCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < cacheTtlMs) {
      res.json(cached.payload);
      return;
    }

    let pending = inFlightCharts.get(cacheKey);
    if (!pending) {
      const period2 = isPagination ? Math.floor(endTimeRaw!) : Math.floor(Date.now() / 1000);
      const period1 = Math.max(0, period2 - spec.windowSec);

      pending = (async () => {
        if (isFxSymbol && getTwelveDataApiKey()) {
          if (!isPagination) {
            const freshAgg = tryAggregateCachedTwelveDataChart({
              yahooSymbol,
              tf,
              spec,
              limit,
              maxAgeMs: cacheTtlMs,
            });
            if (freshAgg) {
              chartCache.set(cacheKey, { payload: freshAgg, fetchedAt: Date.now() });
              return freshAgg;
            }
          }

          const tdResult = await fetchTwelveDataFxChart({
            yahooSymbol,
            tf,
            spec,
            limit,
            endTimeSec: isPagination ? Math.floor(endTimeRaw!) : undefined,
          });
          if (tdResult && tdResult.bars.length > 0) {
            const lastBar = tdResult.bars[tdResult.bars.length - 1];
            const firstBar = tdResult.bars[0];
            const cachedDailyPrev = Number(
              (quoteCache.get(yahooSymbol)?.data as { prevClose?: unknown } | undefined)?.prevClose || 0
            );
            const prevDailyClose =
              cachedDailyPrev > 0
                ? cachedDailyPrev
                : tf === '1D' && tdResult.bars.length > 1
                  ? tdResult.bars[tdResult.bars.length - 2].close
                  : undefined;
            const tdPayload: Record<string, unknown> = {
              yahooSymbol,
              timeframe: tf,
              bars: tdResult.bars,
              marketStatus: tdResult.marketStatus,
              lastMarketTime: tdResult.lastBarTime,
              meta: {
                regularMarketPrice: lastBar.close,
                regularMarketTime: tdResult.lastBarTime,
                chartPreviousClose: prevDailyClose ?? firstBar.open,
                previousDailyClose: prevDailyClose,
                currency: yahooSymbol.toUpperCase().slice(3, 6) || 'USD',
                exchangeName: 'Interbank FX',
                symbol: yahooSymbol,
                shortName: yahooSymbol.replace('=X', ''),
                instrumentType: 'CURRENCY',
                priceHint: yahooSymbol.toUpperCase().includes('JPY') ? 3 : 5,
                marketStatus: tdResult.marketStatus,
              },
              hasMore: tdResult.bars.length >= Math.min(limit, 100),
            };
            if (chartCache.size > 200) {
              const oldestKey = chartCache.keys().next().value;
              if (oldestKey) chartCache.delete(oldestKey);
            }
            if (twelveDataLastGoodCache.size > 200) {
              const oldestKey = twelveDataLastGoodCache.keys().next().value;
              if (oldestKey) twelveDataLastGoodCache.delete(oldestKey);
            }
            const nowMs = Date.now();
            chartCache.set(cacheKey, { payload: tdPayload, fetchedAt: nowMs });
            twelveDataLastGoodCache.set(cacheKey, { payload: tdPayload, fetchedAt: nowMs });
            if (!isPagination) {
              twelveDataLatestQuoteMap.set(yahooSymbol.toUpperCase(), {
                last: lastBar.close,
                open: firstBar.open,
                high: Math.max(...tdResult.bars.map((b) => b.high)),
                low: Math.min(...tdResult.bars.map((b) => b.low)),
                timeSec: tdResult.lastBarTime,
                fetchedAt: nowMs,
              });
            }
            return tdPayload;
          }

          const staleTd = twelveDataLastGoodCache.get(cacheKey);
          if (staleTd && Date.now() - staleTd.fetchedAt < TWELVE_DATA_STALE_TTL_MS) {
            return staleTd.payload;
          }
          if (!isPagination) {
            const staleAgg = tryAggregateCachedTwelveDataChart({
              yahooSymbol,
              tf,
              spec,
              limit,
              maxAgeMs: TWELVE_DATA_STALE_TTL_MS,
            });
            if (staleAgg) {
              return staleAgg;
            }
          }
        }

        const urlPath = `/v8/finance/chart/${encodeURIComponent(
          yahooSymbol
        )}?interval=${encodeURIComponent(
          spec.yahooInterval
        )}&period1=${period1}&period2=${period2}&includePrePost=false&events=div%2Csplits`;

        let payload: Record<string, unknown> | null = null;
        let parsed: { bars: OHLCVBar[]; meta: Record<string, unknown> } = { bars: [], meta: {} };
        let bars: OHLCVBar[] = [];
        let yahooError: unknown = null;

        try {
          payload = await fetchYahooJson(urlPath);
          parsed = parseYahooChartResult(payload);
          bars = normalizeBarsByTimeframe(parsed.bars, tf, spec, parsed.meta as YahooChartMeta);

          if (bars.length === 0 && !isPagination) {
            const fallbackRange = RANGE_FALLBACK_BY_TF[tf] || '1mo';
            const fallbackPath = `/v8/finance/chart/${encodeURIComponent(
              yahooSymbol
            )}?interval=${encodeURIComponent(spec.yahooInterval)}&range=${encodeURIComponent(
              fallbackRange
            )}&includePrePost=false&events=div%2Csplits`;
            payload = await fetchYahooJson(fallbackPath);
            parsed = parseYahooChartResult(payload);
            bars = normalizeBarsByTimeframe(parsed.bars, tf, spec, parsed.meta as YahooChartMeta);
          }
        } catch (err) {
          yahooError = err;
        }

        // CNBC Harmony fallback when Yahoo is blocked/rate-limited (common on Vercel IPs) or returns empty
        if (bars.length === 0) {
          const cnbcRes = await fetchCnbcChart({
            yahooSymbol,
            tf,
            spec,
            limit,
            endTimeSec: isPagination ? Math.floor(endTimeRaw!) : undefined,
          });
          if (cnbcRes && cnbcRes.bars.length > 0) {
            const lastBar = cnbcRes.bars[cnbcRes.bars.length - 1];
            const firstBar = cnbcRes.bars[0];
            const cachedDailyPrev = Number(
              (quoteCache.get(yahooSymbol)?.data as { prevClose?: unknown } | undefined)?.prevClose || 0
            );
            const prevDailyClose =
              cachedDailyPrev > 0
                ? cachedDailyPrev
                : tf === '1D' && cnbcRes.bars.length > 1
                  ? cnbcRes.bars[cnbcRes.bars.length - 2].close
                  : undefined;
            const cnbcPayload: Record<string, unknown> = {
              yahooSymbol,
              timeframe: tf,
              bars: cnbcRes.bars,
              marketStatus: cnbcRes.marketStatus,
              lastMarketTime: cnbcRes.lastBarTime,
              meta: {
                regularMarketPrice: lastBar.close,
                regularMarketTime: cnbcRes.lastBarTime,
                chartPreviousClose: prevDailyClose ?? firstBar.open,
                previousDailyClose: prevDailyClose,
                currency: isFxSymbol ? yahooSymbol.toUpperCase().slice(3, 6) || 'USD' : 'USD',
                exchangeName: cnbcRes.exchange || 'Global Markets',
                symbol: yahooSymbol,
                shortName: cnbcRes.name || yahooSymbol,
                instrumentType: isFxSymbol ? 'CURRENCY' : yahooSymbol.startsWith('^') ? 'INDEX' : 'EQUITY',
                priceHint: isFxSymbol ? (yahooSymbol.toUpperCase().includes('JPY') ? 3 : 5) : 2,
                marketStatus: cnbcRes.marketStatus,
              },
              hasMore: cnbcRes.bars.length >= 40 && !isPagination,
            };
            if (chartCache.size > 200) {
              const oldestKey = chartCache.keys().next().value;
              if (oldestKey) chartCache.delete(oldestKey);
            }
            chartCache.set(cacheKey, { payload: cnbcPayload, fetchedAt: Date.now() });
            return cnbcPayload;
          }
        }

        // Keyless Nasdaq daily fallback for US stocks/ETFs when Yahoo and CNBC both fail
        if (bars.length === 0 && !isPagination && !isFxSymbol && !yahooSymbol.startsWith('^') && !yahooSymbol.includes('=')) {
          const nasdaqBars = await fetchNasdaqStockDailyBars(yahooSymbol, limit);
          if (nasdaqBars && nasdaqBars.length > 0) {
            const normalizedNdq =
              DAILY_OR_HIGHER_TF.has(tf) && tf !== '1D'
                ? normalizeBarsByTimeframe(nasdaqBars, tf, spec, { instrumentType: 'EQUITY' })
                : nasdaqBars;
            const trimmed = normalizedNdq.slice(-limit);
            const lastBar = trimmed[trimmed.length - 1];
            const prevDailyClose =
              nasdaqBars.length > 1 ? nasdaqBars[nasdaqBars.length - 2].close : trimmed[0].open;
            const day = new Date().getUTCDay();
            const mktStatus: 'open' | 'closed' = day === 0 || day === 6 ? 'closed' : 'open';
            const ndqPayload: Record<string, unknown> = {
              yahooSymbol,
              timeframe: tf,
              bars: trimmed,
              marketStatus: mktStatus,
              lastMarketTime: lastBar.time,
              meta: {
                regularMarketPrice: lastBar.close,
                regularMarketTime: lastBar.time,
                chartPreviousClose: prevDailyClose,
                previousDailyClose: prevDailyClose,
                currency: 'USD',
                exchangeName: 'NASDAQ/US Equities',
                symbol: yahooSymbol,
                shortName: yahooSymbol,
                instrumentType: 'EQUITY',
                priceHint: 2,
                marketStatus: mktStatus,
              },
              hasMore: false,
            };
            chartCache.set(cacheKey, { payload: ndqPayload, fetchedAt: Date.now() });
            return ndqPayload;
          }
        }

        // Keyless Kraken public OHLC upgrade/fallback for FX pairs & Gold (supports 1m..1W).
        // Prefer Kraken over Yahoo whenever Yahoo FX candles are empty OR noticeably flatter/quantized
        // (Yahoo EURUSD=X 1m is 100% flat and 5m moves in ~1.1-pip inverted staircase steps).
        const upperYahoo = yahooSymbol.toUpperCase();
        const hasKrakenMapping = Boolean(SERVER_KRAKEN_FX_GOLD_MAP[upperYahoo]);
        const isYahooFxCandidate = isFxSymbol && hasKrakenMapping;
        const yahooHealth = isYahooFxCandidate && bars.length > 0 ? evaluateCandleHealth(bars) : null;
        const shouldCheckKraken =
          (bars.length === 0 && (isFxSymbol || upperYahoo === 'GC=F') && hasKrakenMapping) ||
          (isYahooFxCandidate &&
            !isPagination &&
            (SERVER_KRAKEN_PREFERRED_FX.has(upperYahoo) ||
              (yahooHealth !== null &&
                (yahooHealth.flatRatio > 0.02 ||
                  yahooHealth.dojiRatio > 0.14 ||
                  yahooHealth.zeroWickRatio > 0.15))));

        if (shouldCheckKraken) {
          const krakenBars = await fetchKrakenFxOrGoldBars(
            yahooSymbol,
            tf,
            spec,
            limit,
            isPagination ? Math.floor(endTimeRaw!) : undefined
          );
          if (krakenBars && krakenBars.length > 0) {
            const krakenHealth = evaluateCandleHealth(krakenBars);
            const yahooUsable = bars.length > 0 && yahooHealth !== null;
            const krakenBeatsYahoo =
              !yahooUsable ||
              (krakenBars.length >= Math.min(bars.length, 20) &&
                (SERVER_KRAKEN_PREFERRED_FX.has(upperYahoo)
                  ? krakenHealth.flatRatio <= yahooHealth.flatRatio + 0.01 &&
                    krakenHealth.score <= yahooHealth.score + 0.15
                  : krakenHealth.score < yahooHealth.score - 0.05));

            if (krakenBeatsYahoo) {
              const lastBar = krakenBars[krakenBars.length - 1];
              const firstBar = krakenBars[0];
              let prevDailyClose: number | undefined;
              if (tf === '1D' && krakenBars.length > 1) {
                prevDailyClose = krakenBars[krakenBars.length - 2].close;
                krakenDailyPrevCloseMap.set(upperYahoo, {
                  prevClose: prevDailyClose,
                  fetchedAt: Date.now(),
                });
              } else {
                const cachedPrev = krakenDailyPrevCloseMap.get(upperYahoo);
                if (cachedPrev && Date.now() - cachedPrev.fetchedAt < 30 * 60 * 1000) {
                  prevDailyClose = cachedPrev.prevClose;
                }
              }

              const nowSec = Math.floor(Date.now() / 1000);
              const mktStatus: 'open' | 'closed' =
                nowSec - lastBar.time < 900 || isInterbankFxMarketOpen() ? 'open' : 'closed';

              if (!isPagination && isFxSymbol) {
                const prevCloseForSnap = prevDailyClose ?? lastBar.open;
                krakenLatestQuoteMap.set(upperYahoo, {
                  last: lastBar.close,
                  open: tf === '1D' ? lastBar.open : prevCloseForSnap,
                  high: tf === '1D' ? lastBar.high : Math.max(prevCloseForSnap, lastBar.high),
                  low: tf === '1D' ? lastBar.low : Math.min(prevCloseForSnap, lastBar.low),
                  prevClose: prevCloseForSnap,
                  volume: lastBar.volume,
                  timeSec: lastBar.time,
                  fetchedAt: Date.now(),
                });
              }

              const kPayload: Record<string, unknown> = {
                yahooSymbol,
                timeframe: tf,
                bars: krakenBars,
                marketStatus: mktStatus,
                lastMarketTime: lastBar.time,
                meta: {
                  regularMarketPrice: lastBar.close,
                  regularMarketTime: lastBar.time,
                  chartPreviousClose: prevDailyClose ?? firstBar.open,
                  previousDailyClose: prevDailyClose,
                  currency: isFxSymbol ? upperYahoo.slice(3, 6) || 'USD' : 'USD',
                  exchangeName: isFxSymbol ? 'Kraken FX Spot' : 'Global Metals Spot',
                  symbol: yahooSymbol,
                  shortName: yahooSymbol.replace('=X', ''),
                  instrumentType: isFxSymbol ? 'CURRENCY' : 'FUTURE',
                  priceHint: upperYahoo.includes('JPY') ? 3 : isFxSymbol ? 5 : 2,
                  marketStatus: mktStatus,
                },
                hasMore: false,
              };
              chartCache.set(cacheKey, { payload: kPayload, fetchedAt: Date.now() });
              return kPayload;
            }
          }
        }

        // Keyless ECB/Frankfurter FX daily fallback if Yahoo, Twelve Data, CNBC, and Kraken are all unavailable
        if (bars.length === 0 && isFxSymbol && !isPagination) {
          const fxDaily = await fetchFrankfurterFxBars(
            yahooSymbol,
            DAILY_OR_HIGHER_TF.has(tf) && tf !== '1D' ? 1800 : 365
          );
          if (fxDaily && fxDaily.length > 0) {
            const normalizedFx =
              DAILY_OR_HIGHER_TF.has(tf) && tf !== '1D'
                ? normalizeBarsByTimeframe(fxDaily, tf, spec, { instrumentType: 'CURRENCY' })
                : fxDaily;
            const trimmed = normalizedFx.slice(-limit);
            const lastBar = trimmed[trimmed.length - 1];
            const prevDailyClose =
              fxDaily.length > 1 ? fxDaily[fxDaily.length - 2].close : trimmed[0].open;
            const fxStatus: 'open' | 'closed' = isInterbankFxMarketOpen() ? 'open' : 'closed';
            const fxPayload: Record<string, unknown> = {
              yahooSymbol,
              timeframe: tf,
              bars: trimmed,
              marketStatus: fxStatus,
              lastMarketTime: lastBar.time,
              meta: {
                regularMarketPrice: lastBar.close,
                regularMarketTime: lastBar.time,
                chartPreviousClose: prevDailyClose,
                previousDailyClose: prevDailyClose,
                currency: yahooSymbol.toUpperCase().slice(3, 6) || 'USD',
                exchangeName: 'Interbank FX Reference',
                symbol: yahooSymbol,
                shortName: yahooSymbol.replace('=X', ''),
                instrumentType: 'CURRENCY',
                priceHint: yahooSymbol.toUpperCase().includes('JPY') ? 3 : 5,
                marketStatus: fxStatus,
              },
              hasMore: false,
            };
            chartCache.set(cacheKey, { payload: fxPayload, fetchedAt: Date.now() });
            return fxPayload;
          }
        }

        if (yahooError && bars.length === 0) {
          throw yahooError;
        }

        if (!isPagination && bars.length > 0) {
          bars = await patchBsenseClosingBuckets(yahooSymbol, bars, tf, spec);
        }

        if (bars.length > limit) {
          bars = bars.slice(-limit);
        }

        const firstTradeDate = Number(parsed.meta.firstTradeDate || 0);
        const oldestLoaded = bars[0]?.time ?? period2;
        const nowSec = Math.floor(Date.now() / 1000);
        const maxIntradayBack = nowSec - 6.5 * 86400;
        const canPaginateMore =
          bars.length > 5 &&
          ((tf === '1m' || tf === '3m')
            ? oldestLoaded > maxIntradayBack
            : firstTradeDate <= 0 || oldestLoaded > firstTradeDate + spec.targetBucketSec * 2);

        const { marketStatus, lastMarketTime } = resolveYahooMarketStatus(parsed.meta);
        const cachedDailyPrev = Number(
          (quoteCache.get(yahooSymbol)?.data as { prevClose?: unknown } | undefined)?.prevClose || 0
        );
        const metaPreviousClose = Number(parsed.meta.previousClose || 0);
        const previousDailyClose =
          metaPreviousClose > 0
            ? metaPreviousClose
            : cachedDailyPrev > 0
              ? cachedDailyPrev
              : tf === '1D' && bars.length > 1
                ? bars[bars.length - 2].close
                : undefined;

        const responsePayload: Record<string, unknown> = {
          yahooSymbol,
          timeframe: tf,
          bars,
          marketStatus,
          lastMarketTime,
          meta: {
            regularMarketPrice: parsed.meta.regularMarketPrice,
            regularMarketTime: lastMarketTime,
            chartPreviousClose: previousDailyClose ?? parsed.meta.chartPreviousClose,
            previousDailyClose,
            currency: parsed.meta.currency,
            exchangeName: parsed.meta.fullExchangeName || parsed.meta.exchangeName,
            symbol: parsed.meta.symbol,
            shortName: parsed.meta.shortName || parsed.meta.longName,
            instrumentType: parsed.meta.instrumentType,
            priceHint: parsed.meta.priceHint,
            marketStatus,
          },
          hasMore: canPaginateMore,
        };

        if (bars.length > 0) {
          if (chartCache.size > 200) {
            const oldestKey = chartCache.keys().next().value;
            if (oldestKey) chartCache.delete(oldestKey);
          }
          chartCache.set(cacheKey, { payload: responsePayload, fetchedAt: Date.now() });
        }
        return responsePayload;
      })().finally(() => {
        inFlightCharts.delete(cacheKey);
      });
      inFlightCharts.set(cacheKey, pending);
    }

    try {
      const responsePayload = await pending;
      res.json(responsePayload);
    } catch (err) {
      if (cached) {
        res.json(cached.payload);
        return;
      }
      const message = err instanceof Error ? err.message : 'Failed to load market chart';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/market/quotes', async (req, res) => {
    const raw = String(req.query.symbols || '').trim();
    if (!raw) {
      res.json({ quotes: [] });
      return;
    }

    const symbols = Array.from(
      new Set(
        raw
          .split(',')
          .map((s) => s.trim())
          .map((s) => YAHOO_SYMBOL_ALIASES[s.toUpperCase()] || s)
          .filter((s) => /^[A-Za-z0-9.^=\-_]{1,24}$/.test(s))
      )
    ).slice(0, 30);

    // Fast path: 1 single batch /v7/finance/spark request for uncached symbols instead of 20+ individual chart calls
    const results: Array<Record<string, unknown> | null> = symbols.map((sym) => {
      const cached = quoteCache.get(sym);
      return cached && Date.now() - cached.fetchedAt < 15000 ? cached.data : null;
    });

    const uncachedSymbols = symbols.filter((_, i) => !results[i]);
    if (uncachedSymbols.length > 0) {
      const sparkMap = await fetchYahooSparkQuotes(uncachedSymbols);
      for (let i = 0; i < symbols.length; i++) {
        if (results[i]) continue;
        const sym = symbols[i];
        const hit = sparkMap.get(sym.toUpperCase());
        if (hit) {
          quoteCache.set(sym, { data: hit, fetchedAt: Date.now() });
          results[i] = hit;
        }
      }
    }

    // Secondary individual chart fetch only for up to 6 remaining misses (prevents Vercel 10s timeouts)
    const remainingAfterSpark = symbols.filter((_, i) => !results[i]).slice(0, 6);
    if (remainingAfterSpark.length > 0) {
      await Promise.all(
        remainingAfterSpark.map(async (sym) => {
          const idx = symbols.indexOf(sym);
          if (idx === -1) return;
          let pending = inFlightQuotes.get(sym);
          if (!pending) {
            pending = (async () => {
              try {
                const payload = await fetchYahooJson(
                  `/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=1mo&includePrePost=true`
                );
                const { bars, meta } = parseYahooChartResult(payload);
                const latestBar = bars[bars.length - 1];
                const prevBar = bars.length > 1 ? bars[bars.length - 2] : latestBar;

                const metaPrice = Number(meta.regularMarketPrice);
                const last =
                  Number.isFinite(metaPrice) && metaPrice > 0 ? metaPrice : latestBar?.close ?? 0;
                const prevCloseMeta = Number(meta.chartPreviousClose ?? meta.previousClose);
                const prevClose =
                  prevBar && prevBar !== latestBar
                    ? prevBar.close
                    : Number.isFinite(prevCloseMeta) && prevCloseMeta > 0
                      ? prevCloseMeta
                      : latestBar?.open ?? last;

                const change = last - prevClose;
                const changePercent = prevClose !== 0 ? (change / prevClose) * 100 : 0;
                const yahooStatus = resolveYahooMarketStatus(meta);
                const sparkline = bars.slice(-24).map((b) => b.close);
                const tdSnap = twelveDataLatestQuoteMap.get(sym.toUpperCase());
                const isFx = Boolean(toTwelveDataFxSymbol(sym));
                const useTdSnap =
                  isFx &&
                  tdSnap &&
                  (!isInterbankFxMarketOpen() || Date.now() - tdSnap.fetchedAt < TWELVE_DATA_STALE_TTL_MS);

                const finalLast = useTdSnap ? tdSnap.last : last;
                const finalChange = finalLast - prevClose;
                const finalChangePercent = prevClose !== 0 ? (finalChange / prevClose) * 100 : 0;
                if (useTdSnap && sparkline.length > 0) {
                  sparkline[sparkline.length - 1] = tdSnap.last;
                }

                const quote: Record<string, unknown> = {
                  yahooSymbol: sym,
                  last: finalLast,
                  open: useTdSnap ? tdSnap.open : latestBar?.open ?? finalLast,
                  high: useTdSnap ? tdSnap.high : latestBar?.high ?? finalLast,
                  low: useTdSnap ? tdSnap.low : latestBar?.low ?? finalLast,
                  prevClose,
                  change: finalChange,
                  changePercent: finalChangePercent,
                  volume: latestBar?.volume ?? Number(meta.regularMarketVolume || 0),
                  sparkline,
                  currency: meta.currency,
                  exchangeName: useTdSnap ? 'Interbank FX' : meta.fullExchangeName || meta.exchangeName,
                  name: meta.shortName || meta.longName || sym,
                  marketStatus: isFx
                    ? isInterbankFxMarketOpen()
                      ? 'open'
                      : 'closed'
                    : yahooStatus.marketStatus,
                  lastMarketTime: useTdSnap ? tdSnap.timeSec : yahooStatus.lastMarketTime,
                };
                quoteCache.set(sym, { data: quote, fetchedAt: Date.now() });
                return quote;
              } catch {
                return null;
              }
            })().finally(() => {
              inFlightQuotes.delete(sym);
            });
            inFlightQuotes.set(sym, pending);
          }
          const resolved = await pending;
          if (resolved) results[idx] = resolved;
        })
      );
    }

    // Fallback for any symbol still missing: 1 batch /v7/finance/quote call + CNBC/Frankfurter
    const missingSymbols = symbols.filter((_, i) => !results[i]);
    if (missingSymbols.length > 0) {
      const batchMap = await fetchYahooBatchQuotes(missingSymbols);
      for (let i = 0; i < symbols.length; i++) {
        if (results[i]) continue;
        const sym = symbols[i];
        const item = batchMap.get(sym.toUpperCase());
        if (item) {
          const last = Number(item.regularMarketPrice || 0);
          if (Number.isFinite(last) && last > 0) {
            const prevClose = Number(item.regularMarketPreviousClose || last);
            const change = Number(item.regularMarketChange ?? last - prevClose);
            const changePercent = Number(
              item.regularMarketChangePercent ?? (prevClose !== 0 ? (change / prevClose) * 100 : 0)
            );
            const isFx = Boolean(toTwelveDataFxSymbol(sym));
            const marketState = String(item.marketState || '').toUpperCase();
            const q: Record<string, unknown> = {
              yahooSymbol: sym,
              last,
              open: Number(item.regularMarketOpen || last),
              high: Number(item.regularMarketDayHigh || last),
              low: Number(item.regularMarketDayLow || last),
              prevClose,
              change,
              changePercent,
              volume: Number(item.regularMarketVolume || 0),
              sparkline: [prevClose, last],
              currency: item.currency,
              exchangeName: item.fullExchangeName || item.exchange,
              name: item.shortName || item.longName || sym,
              marketStatus: isFx
                ? isInterbankFxMarketOpen()
                  ? 'open'
                  : 'closed'
                : marketState === 'REGULAR' || marketState === 'PRE' || marketState === 'POST'
                  ? 'open'
                  : 'closed',
              lastMarketTime: Number(item.regularMarketTime || Math.floor(Date.now() / 1000)),
            };
            quoteCache.set(sym, { data: q, fetchedAt: Date.now() });
            results[i] = q;
            continue;
          }
        }

        // CNBC fallback for missing stock/index/commodity/FX quotes
        const cnbcFallback = await fetchCnbcChart({
          yahooSymbol: sym,
          tf: '1D',
          spec: TIMEFRAME_SPECS['1D'],
          limit: 24,
        });
        if (cnbcFallback && cnbcFallback.bars.length > 0) {
          const latest = cnbcFallback.bars[cnbcFallback.bars.length - 1];
          const prev = cnbcFallback.bars.length > 1 ? cnbcFallback.bars[cnbcFallback.bars.length - 2] : latest;
          const change = latest.close - prev.close;
          const changePercent = prev.close !== 0 ? (change / prev.close) * 100 : 0;
          const q: Record<string, unknown> = {
            yahooSymbol: sym,
            last: latest.close,
            open: latest.open,
            high: latest.high,
            low: latest.low,
            prevClose: prev.close,
            change,
            changePercent,
            volume: latest.volume,
            sparkline: cnbcFallback.bars.slice(-24).map((b) => b.close),
            currency: 'USD',
            exchangeName: cnbcFallback.exchange || 'Global Markets',
            name: cnbcFallback.name || sym,
            marketStatus: cnbcFallback.marketStatus,
            lastMarketTime: latest.time,
          };
          quoteCache.set(sym, { data: q, fetchedAt: Date.now() });
          results[i] = q;
          continue;
        }

        // Last-resort Frankfurter FX daily quote fallback
        if (toTwelveDataFxSymbol(sym)) {
          const fxBars = await fetchFrankfurterFxBars(sym, 30);
          if (fxBars && fxBars.length > 0) {
            const latest = fxBars[fxBars.length - 1];
            const prev = fxBars.length > 1 ? fxBars[fxBars.length - 2] : latest;
            const change = latest.close - prev.close;
            const changePercent = prev.close !== 0 ? (change / prev.close) * 100 : 0;
            const q: Record<string, unknown> = {
              yahooSymbol: sym,
              last: latest.close,
              open: latest.open,
              high: latest.high,
              low: latest.low,
              prevClose: prev.close,
              change,
              changePercent,
              volume: 0,
              sparkline: fxBars.slice(-24).map((b) => b.close),
              currency: sym.toUpperCase().slice(3, 6) || 'USD',
              exchangeName: 'Interbank FX Reference',
              name: sym.replace('=X', ''),
              marketStatus: isInterbankFxMarketOpen() ? 'open' : 'closed',
              lastMarketTime: latest.time,
            };
            quoteCache.set(sym, { data: q, fetchedAt: Date.now() });
            results[i] = q;
          }
        }
      }
    }

    // Refresh live Kraken Spot FX quotes for preferred FX pairs when Twelve Data is not active
    const krakenRefreshSymbols = !getTwelveDataApiKey()
      ? symbols.filter((s) => {
          const upper = s.toUpperCase();
          if (!SERVER_KRAKEN_PREFERRED_FX.has(upper)) return false;
          const cached = krakenLatestQuoteMap.get(upper);
          return !cached || Date.now() - cached.fetchedAt >= KRAKEN_QUOTE_TTL_MS;
        })
      : [];
    if (krakenRefreshSymbols.length > 0) {
      const freshKraken = await fetchKrakenFxTickers(krakenRefreshSymbols);
      freshKraken.forEach((snap, ySym) => {
        krakenLatestQuoteMap.set(ySym, snap);
      });
    }

    const mergedQuotes = results.filter(Boolean).map((q) => {
      const sym = String((q as { yahooSymbol?: string }).yahooSymbol || '').toUpperCase();
      const tdSnap = twelveDataLatestQuoteMap.get(sym);
      const isFx = Boolean(toTwelveDataFxSymbol(sym));
      if (
        isFx &&
        tdSnap &&
        (!isInterbankFxMarketOpen() || Date.now() - tdSnap.fetchedAt < TWELVE_DATA_STALE_TTL_MS)
      ) {
        const prevClose = Number((q as { prevClose?: number }).prevClose || tdSnap.last);
        const change = tdSnap.last - prevClose;
        const changePercent = prevClose !== 0 ? (change / prevClose) * 100 : 0;
        return {
          ...(q as Record<string, unknown>),
          last: tdSnap.last,
          change,
          changePercent,
          exchangeName: 'Interbank FX',
          marketStatus: isInterbankFxMarketOpen() ? 'open' : 'closed',
          lastMarketTime: tdSnap.timeSec,
        };
      }
      if (isFx && SERVER_KRAKEN_PREFERRED_FX.has(sym)) {
        const kSnap = krakenLatestQuoteMap.get(sym);
        if (kSnap && kSnap.last > 0 && Date.now() - kSnap.fetchedAt < 5 * 60 * 1000) {
          const prevClose = kSnap.open > 0 ? kSnap.open : kSnap.prevClose;
          const change = kSnap.last - prevClose;
          const changePercent = prevClose !== 0 ? (change / prevClose) * 100 : 0;
          return {
            ...(q as Record<string, unknown>),
            last: kSnap.last,
            open: kSnap.open,
            high: kSnap.high,
            low: kSnap.low,
            prevClose,
            change,
            changePercent,
            volume: kSnap.volume > 0 ? kSnap.volume : (q as { volume?: number }).volume || 0,
            exchangeName: 'Kraken FX Spot',
            marketStatus:
              Math.floor(Date.now() / 1000) - kSnap.timeSec < 900 || isInterbankFxMarketOpen()
                ? 'open'
                : 'closed',
            lastMarketTime: kSnap.timeSec,
          };
        }
      }
      return q;
    });

    res.json({ quotes: mergedQuotes });
  });

  app.get('/api/market/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ results: [] });
      return;
    }

    try {
      const payload = await fetchYahooJson(
        `/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=18&newsCount=0`
      );
      const quotes = Array.isArray(payload.quotes) ? payload.quotes : [];
      const mapped = quotes
        .filter((item: Record<string, unknown>) => {
          const qt = String(item.quoteType || '').toUpperCase();
          const sym = String(item.symbol || '').trim();
          if (!sym || /^0P/i.test(sym) || !/^[A-Za-z0-9.^=\-_]{1,24}$/.test(sym)) {
            return false;
          }
          return (
            qt === 'EQUITY' ||
            qt === 'ETF' ||
            qt === 'CURRENCY' ||
            qt === 'INDEX' ||
            qt === 'FUTURE'
          );
        })
        .map((item: Record<string, unknown>) => {
          const qt = String(item.quoteType || '').toUpperCase();
          const rawYahooSym = String(item.symbol || '');
          const yahooSym = YAHOO_SYMBOL_ALIASES[rawYahooSym.toUpperCase()] || rawYahooSym;
          const assetClass =
            qt === 'CURRENCY'
              ? 'forex'
              : qt === 'INDEX' || (qt === 'FUTURE' && INDEX_FUTURES_SET.has(yahooSym.toUpperCase()))
                ? 'indices'
                : qt === 'FUTURE'
                  ? 'commodities'
                  : 'stocks';
          return {
            yahooSymbol: yahooSym,
            symbol: yahooSym.replace(/=X$/i, ''),
            name: String(item.shortname || item.longname || yahooSym),
            assetClass,
            exchange: String(item.exchDisp || item.exchange || qt),
          };
        });

      res.json({ results: mapped });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Search failed';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/market/stream', (req, res) => {
    const raw = String(req.query.symbols || '').trim();
    const symbols = Array.from(
      new Set(
        raw
          .split(',')
          .map((s) => s.trim())
          .filter((s) => /^[A-Za-z0-9.^=\-_]{1,24}$/.test(s))
      )
    ).slice(0, 40);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    // On Vercel serverless functions, signal client to switch to REST live polling instead of holding open SSE
    if (process.env.VERCEL) {
      res.write(`data: ${JSON.stringify({ type: 'connected', mode: 'polling', symbols })}\n\n`);
      res.end();
      return;
    }

    res.write(`data: ${JSON.stringify({ type: 'connected', mode: 'stream', symbols })}\n\n`);

    const unsubs = symbols.map((sym) =>
      yahooStreamer.subscribe(sym, (tick) => {
        if (toTwelveDataFxSymbol(sym) && !isInterbankFxMarketOpen()) {
          return;
        }
        res.write(`data: ${JSON.stringify({ type: 'tick', ...tick })}\n\n`);
      })
    );

    const keepalive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(keepalive);
      unsubs.forEach((u) => u());
    });
  });

  app.post('/api/market/check-triggers', async (req, res) => {
    const rawChecks: unknown[] = Array.isArray(req.body?.checks) ? req.body.checks : [];
    const checks: Array<{ yahooSymbol: string; sinceMs: number }> = rawChecks
      .slice(0, 12)
      .map((item: unknown): { yahooSymbol: string; sinceMs: number } => {
        const obj = item as { yahooSymbol?: unknown; sinceMs?: unknown };
        const rawSym = String(obj?.yahooSymbol || '').trim();
        const yahooSymbol = YAHOO_SYMBOL_ALIASES[rawSym.toUpperCase()] || rawSym;
        const sinceMs = Number(obj?.sinceMs || 0);
        return { yahooSymbol, sinceMs };
      })
      .filter(
        (c: { yahooSymbol: string; sinceMs: number }) =>
          Boolean(c.yahooSymbol) &&
          /^[A-Za-z0-9.^=\-_]{1,24}$/.test(c.yahooSymbol) &&
          Number.isFinite(c.sinceMs) &&
          c.sinceMs > 0
      );

    const ranges: Record<
      string,
      { minLow: number; maxHigh: number; lastClose: number; latestBarTimeMs: number }
    > = {};

    await Promise.all(
      checks.map(async ({ yahooSymbol, sinceMs }: { yahooSymbol: string; sinceMs: number }) => {
        const sinceSec = Math.floor(sinceMs / 1000);
        const nowSec = Math.floor(Date.now() / 1000);
        const ageSec = Math.max(60, nowSec - sinceSec);
        const tf: Timeframe = ageSec > 10 * 86400 ? '1h' : '5m';
        const spec = TIMEFRAME_SPECS[tf];

        try {
          let bars: OHLCVBar[] = [];
          const cachedKeyPrefix = `${yahooSymbol}:${tf}:latest:`;
          for (const [k, v] of chartCache.entries()) {
            if (k.startsWith(cachedKeyPrefix) && Date.now() - v.fetchedAt < 60000) {
              const cachedBars = (v.payload as { bars?: OHLCVBar[] }).bars;
              if (Array.isArray(cachedBars) && cachedBars.length > 0) {
                bars = cachedBars;
                break;
              }
            }
          }

          if (bars.length === 0) {
            if (toTwelveDataFxSymbol(yahooSymbol) && getTwelveDataApiKey()) {
              const tdRes = await fetchTwelveDataFxChart({
                yahooSymbol,
                tf,
                spec,
                limit: 180,
              });
              if (tdRes && tdRes.bars.length > 0) {
                bars = tdRes.bars;
              }
            }
            if (bars.length === 0) {
              try {
                const period1 = Math.max(0, sinceSec - spec.targetBucketSec * 2);
                const payload = await fetchYahooJson(
                  `/v8/finance/chart/${encodeURIComponent(yahooSymbol)}?interval=${encodeURIComponent(
                    spec.yahooInterval
                  )}&period1=${period1}&period2=${nowSec}&includePrePost=false`
                );
                const parsed = parseYahooChartResult(payload);
                bars = normalizeBarsByTimeframe(parsed.bars, tf, spec, parsed.meta as YahooChartMeta);
              } catch {
                const cnbcCheck = await fetchCnbcChart({
                  yahooSymbol,
                  tf,
                  spec,
                  limit: 180,
                });
                if (cnbcCheck && cnbcCheck.bars.length > 0) {
                  bars = cnbcCheck.bars;
                }
              }
            }
          }

          const relevant = bars.filter((b) => b.time >= sinceSec - spec.targetBucketSec);
          const scan = relevant.length > 0 ? relevant : bars.slice(-1);
          if (scan.length > 0) {
            let minLow = Infinity;
            let maxHigh = -Infinity;
            for (const b of scan) {
              if (b.low < minLow) minLow = b.low;
              if (b.high > maxHigh) maxHigh = b.high;
            }
            const last = scan[scan.length - 1];
            ranges[yahooSymbol] = {
              minLow,
              maxHigh,
              lastClose: last.close,
              latestBarTimeMs: last.time * 1000,
            };
          }
        } catch {
          // Ignore single-symbol transient check error
        }
      })
    );

    res.json({ ranges });
  });

  // SSRF-safe optional webhook relay for price alerts (Discord, Slack, bots, etc.)
  app.post('/api/alerts/webhook', express.json({ limit: '16kb' }), async (req, res) => {
    const rawUrl = String((req.body as { url?: unknown })?.url ?? '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'Webhook URL is required.' });
      return;
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid webhook URL.' });
      return;
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      res.status(400).json({ error: 'Only http/https webhook URLs are allowed.' });
      return;
    }
    const host = parsed.hostname.toLowerCase();
    const isPrivateHost =
      host === 'localhost' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === '0.0.0.0';
    if (isPrivateHost) {
      res.status(400).json({ error: 'Private or loopback webhook hosts are blocked.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const forwardPayload = {
      content: typeof body.content === 'string' ? body.content.slice(0, 500) : undefined,
      text: typeof body.text === 'string' ? body.text.slice(0, 500) : undefined,
      event: typeof body.event === 'string' ? body.event.slice(0, 40) : 'price_alert',
      symbol: typeof body.symbol === 'string' ? body.symbol.slice(0, 24) : undefined,
      condition: body.condition === 'below' ? 'below' : 'above',
      targetPrice: Number(body.targetPrice) || 0,
      currentPrice: Number(body.currentPrice) || 0,
      note: typeof body.note === 'string' ? body.note.slice(0, 200) : undefined,
      triggeredAt: typeof body.triggeredAt === 'string' ? body.triggeredAt : new Date().toISOString(),
    };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const upstream = await fetch(parsed.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(forwardPayload),
        signal: controller.signal,
      });
      res.status(upstream.ok ? 200 : 502).json({
        ok: upstream.ok,
        status: upstream.status,
      });
    } catch {
      res.status(502).json({ ok: false, error: 'Webhook delivery failed or timed out.' });
    } finally {
      clearTimeout(timeout);
    }
  });

  // Real corporate events (dividends & splits) from Yahoo Finance chart API
  app.get('/api/market/events', async (req, res) => {
    const rawSym = String(req.query.symbol ?? '').trim().toUpperCase();
    if (!rawSym || !/^[A-Z0-9^.=_-]{1,24}$/.test(rawSym)) {
      res.status(400).json({ events: [] });
      return;
    }
    const mappedSym = YAHOO_SYMBOL_ALIASES[rawSym] || rawSym;
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(mappedSym)}?range=2y&interval=1d&events=div%2Csplit`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const upstream = await fetch(url, { headers: YAHOO_HEADERS, signal: controller.signal });
      if (!upstream.ok) {
        res.json({ events: [] });
        return;
      }
      const json = (await upstream.json()) as {
        chart?: {
          result?: Array<{
            events?: {
              dividends?: Record<string, { amount?: number; date?: number }>;
              splits?: Record<string, { date?: number; numerator?: number; denominator?: number; splitRatio?: string }>;
            };
          }>;
        };
      };
      const ev = json?.chart?.result?.[0]?.events;
      const out: Array<{ time: number; kind: 'dividend' | 'split'; label: string; detail: string }> = [];
      if (ev?.dividends) {
        for (const item of Object.values(ev.dividends)) {
          const t = Number(item?.date);
          const amt = Number(item?.amount);
          if (Number.isFinite(t) && t > 0 && Number.isFinite(amt)) {
            out.push({
              time: t,
              kind: 'dividend',
              label: 'D',
              detail: `Dividend: $${amt.toFixed(3)}`,
            });
          }
        }
      }
      if (ev?.splits) {
        for (const item of Object.values(ev.splits)) {
          const t = Number(item?.date);
          const ratio =
            item?.splitRatio ||
            (item?.numerator && item?.denominator ? `${item.numerator}:${item.denominator}` : 'Split');
          if (Number.isFinite(t) && t > 0) {
            out.push({
              time: t,
              kind: 'split',
              label: 'S',
              detail: `Stock Split: ${ratio}`,
            });
          }
        }
      }
      out.sort((a, b) => a.time - b.time);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json({ events: out.slice(-40) });
    } catch {
      res.json({ events: [] });
    } finally {
      clearTimeout(timeout);
    }
  });

  return app;
}
