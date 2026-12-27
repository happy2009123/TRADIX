import { OHLCVBar, Timeframe } from '../../types/market';

export const DAILY_OR_HIGHER_TF = new Set<Timeframe>([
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

// Keep in parity with SERVER_KRAKEN_FX_GOLD_MAP in server/marketApp.ts
export const KRAKEN_FX_GOLD_MAP: Record<string, string> = {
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

const CNBC_SYMBOL_MAP: Record<string, string> = {
  '^GSPC': '.SPX',
  '^NDX': '.NDX',
  '^DJI': '.DJI',
  '^VIX': '.VIX',
  'DX-Y.NYB': '.DXY',
  '^NSEI': '.NSEI',
  'EURUSD=X': 'EUR=',
  'GBPUSD=X': 'GBP=',
  'USDJPY=X': 'JPY=',
  'AUDUSD=X': 'AUD=',
  'USDCAD=X': 'CAD=',
  'USDCHF=X': 'CHF=',
  'NZDUSD=X': 'NZD=',
  'EURGBP=X': 'EURGBP=',
  'EURJPY=X': 'EURJPY=',
  'GBPJPY=X': 'GBPJPY=',
  'AUDJPY=X': 'AUDJPY=',
  'EURCHF=X': 'EURCHF=',
  'EURCAD=X': 'EURCAD=',
  'EURAUD=X': 'EURAUD=',
  'INR=X': 'INR=',
  'CNH=X': 'CNH=',
  'GC=F': '@GC.1',
  'SI=F': '@SI.1',
  'CL=F': '@CL.1',
  'BZ=F': '@LCO.1',
  'NG=F': '@NG.1',
};

const TF_BUCKET_SECONDS: Record<Timeframe, number> = {
  '1m': 60,
  '2m': 120,
  '3m': 180,
  '5m': 300,
  '10m': 600,
  '15m': 900,
  '20m': 1200,
  '30m': 1800,
  '45m': 2700,
  '1h': 3600,
  '2h': 7200,
  '3h': 10800,
  '4h': 14400,
  '6h': 21600,
  '8h': 28800,
  '12h': 43200,
  '1D': 86400,
  '2D': 172800,
  '3D': 259200,
  '4D': 345600,
  '5D': 432000,
  '1W': 604800,
  '2W': 1209600,
  '1M': 2592000,
  '3M': 7776000,
  '6M': 15552000,
  '12M': 31536000,
};

export function bucketTimeSec(tsSec: number, tf: Timeframe): number {
  const safeTs = Math.floor(tsSec);
  if (tf === '1W') {
    const d = new Date(safeTs * 1000);
    const day = d.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day;
    return Math.floor(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diff) / 1000
    );
  }
  if (tf === '2W') {
    const d = new Date(safeTs * 1000);
    const day = d.getUTCDay();
    const diff = day === 0 ? -6 : 1 - day;
    const mondayMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + diff);
    const epochMondayMs = Date.UTC(1970, 0, 5);
    const twoWeekMs = 14 * 86400 * 1000;
    const idx = Math.floor((mondayMs - epochMondayMs) / twoWeekMs);
    return Math.floor((epochMondayMs + idx * twoWeekMs) / 1000);
  }
  if (tf === '1M') {
    const d = new Date(safeTs * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000);
  }
  if (tf === '3M') {
    const d = new Date(safeTs * 1000);
    const qMonth = Math.floor(d.getUTCMonth() / 3) * 3;
    return Math.floor(Date.UTC(d.getUTCFullYear(), qMonth, 1) / 1000);
  }
  if (tf === '6M') {
    const d = new Date(safeTs * 1000);
    const hMonth = d.getUTCMonth() < 6 ? 0 : 6;
    return Math.floor(Date.UTC(d.getUTCFullYear(), hMonth, 1) / 1000);
  }
  if (tf === '12M') {
    const d = new Date(safeTs * 1000);
    return Math.floor(Date.UTC(d.getUTCFullYear(), 0, 1) / 1000);
  }
  const sec = TF_BUCKET_SECONDS[tf] || 86400;
  return Math.floor(safeTs / sec) * sec;
}

export function aggregateBarsByTimeframe(bars: OHLCVBar[], tf: Timeframe): OHLCVBar[] {
  if (!bars.length) return [];
  const sorted = [...bars].sort((a, b) => a.time - b.time);
  const map = new Map<number, OHLCVBar>();
  for (const b of sorted) {
    if (
      !Number.isFinite(b.time) ||
      !Number.isFinite(b.open) ||
      !Number.isFinite(b.high) ||
      !Number.isFinite(b.low) ||
      !Number.isFinite(b.close)
    ) {
      continue;
    }
    const bucket = bucketTimeSec(b.time, tf);
    const prev = map.get(bucket);
    if (!prev) {
      map.set(bucket, {
        time: bucket,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: Number.isFinite(b.volume) ? b.volume : 0,
      });
    } else {
      prev.high = Math.max(prev.high, b.high);
      prev.low = Math.min(prev.low, b.low);
      prev.close = b.close;
      prev.volume += Number.isFinite(b.volume) ? b.volume : 0;
    }
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

export function toCnbcSymbol(yahooSymbol: string): string {
  const raw = yahooSymbol.trim();
  const upper = raw.toUpperCase();
  if (CNBC_SYMBOL_MAP[upper]) return CNBC_SYMBOL_MAP[upper];
  if (upper.endsWith('=X')) {
    return `${upper.slice(0, -2)}=`;
  }
  if (upper.endsWith('=F')) {
    return `@${upper.slice(0, -2)}.1`;
  }
  if (upper.startsWith('^')) {
    return `.${upper.slice(1)}`;
  }
  return upper;
}

export function normalizeCnbcBars(payload: unknown): OHLCVBar[] {
  if (!payload || typeof payload !== 'object') return [];
  const data = payload as {
    barData?: {
      priceBars?: Array<Record<string, unknown>>;
    };
  };
  const rawBars = data.barData?.priceBars;
  if (!Array.isArray(rawBars)) return [];
  const out: OHLCVBar[] = [];
  for (const row of rawBars) {
    const rawTs = Number(row.tradeTimeinMills ?? row.tradeTimeInMills ?? 0);
    let time = rawTs > 1_000_000_000_000 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
    if (!time && typeof row.tradeTime === 'string') {
      const s = row.tradeTime;
      const m = /^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?$/.exec(s);
      if (m) {
        time = Math.floor(
          Date.UTC(
            Number(m[1]),
            Number(m[2]) - 1,
            Number(m[3]),
            Number(m[4] || 0),
            Number(m[5] || 0),
            Number(m[6] || 0)
          ) / 1000
        );
      }
    }
    const open = Number(row.open);
    const high = Number(row.high);
    const low = Number(row.low);
    const close = Number(row.close);
    const volume = Number(row.volume ?? 0);
    if (
      time > 0 &&
      Number.isFinite(open) &&
      Number.isFinite(high) &&
      Number.isFinite(low) &&
      Number.isFinite(close) &&
      open > 0 &&
      close > 0
    ) {
      out.push({
        time,
        open,
        high: Math.max(high, open, close),
        low: Math.min(low, open, close),
        close,
        volume: Number.isFinite(volume) && volume > 0 ? volume : 0,
      });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

export async function fetchDirectCnbcChart(
  yahooSymbol: string,
  tf: Timeframe
): Promise<OHLCVBar[]> {
  const cnbcSym = toCnbcSymbol(yahooSymbol);
  const timeRange = DAILY_OR_HIGHER_TF.has(tf)
    ? tf === '1D'
      ? '1Y'
      : '5Y'
    : tf === '1m' || tf === '2m' || tf === '3m' || tf === '5m'
      ? '5D'
      : '1M';
  const interval = DAILY_OR_HIGHER_TF.has(tf)
    ? tf === '1W' || tf === '2W'
      ? '1W'
      : '1D'
    : tf === '1m'
      ? '1m'
      : tf === '5m'
        ? '5m'
        : tf === '15m'
          ? '15m'
          : '1H';
  const url = `https://ts-api.cnbc.com/harmony/app/charts/${timeRange}/${interval}/${encodeURIComponent(cnbcSym)}.json`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  const bars = normalizeCnbcBars(json);
  return bars.length > 0 ? aggregateBarsByTimeframe(bars, tf) : [];
}

export function normalizeBinanceKlines(payload: unknown): OHLCVBar[] {
  if (!Array.isArray(payload)) return [];
  const out: OHLCVBar[] = [];
  for (const row of payload) {
    if (!Array.isArray(row) || row.length < 6) continue;
    const rawTs = Number(row[0]);
    const time = rawTs > 1_000_000_000_000 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
    const open = Number(row[1]);
    const high = Number(row[2]);
    const low = Number(row[3]);
    const close = Number(row[4]);
    const volume = Number(row[5]);
    if (
      time > 0 &&
      Number.isFinite(open) &&
      Number.isFinite(high) &&
      Number.isFinite(low) &&
      Number.isFinite(close) &&
      open > 0 &&
      close > 0
    ) {
      out.push({
        time,
        open,
        high: Math.max(high, open, close),
        low: Math.min(low, open, close),
        close,
        volume: Number.isFinite(volume) && volume > 0 ? volume : 0,
      });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

export function toKrakenFxOrGoldPair(yahooSymbol: string): string | null {
  return KRAKEN_FX_GOLD_MAP[yahooSymbol.trim().toUpperCase()] ?? null;
}

export function normalizeKrakenOhlc(payload: unknown): OHLCVBar[] {
  if (!payload || typeof payload !== 'object') return [];
  const data = payload as { result?: Record<string, unknown> };
  if (!data.result || typeof data.result !== 'object') return [];
  const seriesKey = Object.keys(data.result).find(
    (k) => k !== 'last' && Array.isArray(data.result?.[k])
  );
  if (!seriesKey) return [];
  const rows = data.result[seriesKey] as unknown[];
  const out: OHLCVBar[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 7) continue;
    const time = Math.floor(Number(row[0]));
    const open = Number(row[1]);
    const high = Number(row[2]);
    const low = Number(row[3]);
    const close = Number(row[4]);
    const volume = Number(row[6]);
    if (
      time > 0 &&
      Number.isFinite(open) &&
      Number.isFinite(high) &&
      Number.isFinite(low) &&
      Number.isFinite(close) &&
      open > 0 &&
      close > 0
    ) {
      out.push({
        time,
        open,
        high: Math.max(high, open, close),
        low: Math.min(low, open, close),
        close,
        volume: Number.isFinite(volume) && volume > 0 ? volume : 0,
      });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

const KRAKEN_INTERVAL_MAP: Record<Timeframe, { interval: number; agg: boolean }> = {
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
  '1M': { interval: 21600, agg: true },
  '3M': { interval: 21600, agg: true },
  '6M': { interval: 21600, agg: true },
  '12M': { interval: 21600, agg: true },
};

export async function fetchDirectKrakenFxOrGold(
  yahooSymbol: string,
  tf: Timeframe
): Promise<OHLCVBar[]> {
  const pair = toKrakenFxOrGoldPair(yahooSymbol);
  if (!pair) return [];
  const spec = KRAKEN_INTERVAL_MAP[tf] || { interval: 1440, agg: false };
  const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(pair)}&interval=${spec.interval}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = await res.json();
  const bars = normalizeKrakenOhlc(json);
  if (bars.length === 0) return [];
  return spec.agg ? aggregateBarsByTimeframe(bars, tf) : bars;
}

export async function fetchDirectFrankfurterFx(
  yahooSymbol: string,
  tf: Timeframe
): Promise<OHLCVBar[]> {
  const upper = yahooSymbol.trim().toUpperCase().replace(/=X$/, '');
  if (!/^[A-Z]{6}$/.test(upper)) return [];
  const base = upper.slice(0, 3);
  const quote = upper.slice(3, 6);
  const end = new Date();
  const start = new Date(end.getTime() - (DAILY_OR_HIGHER_TF.has(tf) ? 365 * 2 : 90) * 86400 * 1000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const url = `https://api.frankfurter.app/${fmt(start)}..${fmt(end)}?from=${encodeURIComponent(base)}&to=${encodeURIComponent(quote)}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const json = (await res.json()) as { rates?: Record<string, Record<string, number>> };
  if (!json.rates) return [];
  const dates = Object.keys(json.rates).sort();
  const rawBars: OHLCVBar[] = [];
  let prevClose = 0;
  for (const dateStr of dates) {
    const rate = Number(json.rates[dateStr]?.[quote]);
    if (!Number.isFinite(rate) || rate <= 0) continue;
    const ts = Math.floor(new Date(`${dateStr}T00:00:00Z`).getTime() / 1000);
    const open = prevClose > 0 ? prevClose : rate;
    rawBars.push({
      time: ts,
      open,
      high: Math.max(open, rate),
      low: Math.min(open, rate),
      close: rate,
      volume: 0,
    });
    prevClose = rate;
  }
  return rawBars.length > 0 ? aggregateBarsByTimeframe(rawBars, tf) : [];
}

const BINANCE_INTERVAL_MAP: Record<Timeframe, string> = {
  '1m': '1m',
  '2m': '1m',
  '3m': '3m',
  '5m': '5m',
  '10m': '5m',
  '15m': '15m',
  '20m': '5m',
  '30m': '30m',
  '45m': '15m',
  '1h': '1h',
  '2h': '2h',
  '3h': '1h',
  '4h': '4h',
  '6h': '6h',
  '8h': '8h',
  '12h': '12h',
  '1D': '1d',
  '2D': '1d',
  '3D': '3d',
  '4D': '1d',
  '5D': '1d',
  '1W': '1w',
  '2W': '1w',
  '1M': '1M',
  '3M': '1M',
  '6M': '1M',
  '12M': '1M',
};

export async function fetchCryptoFallbackBars(
  baseCoin: string,
  tf: Timeframe,
  limit = 300
): Promise<OHLCVBar[]> {
  const cleanCoin = baseCoin
    .trim()
    .toUpperCase()
    .replace(/-SPOT$/, '')
    .replace(/-USD$/, '')
    .replace(/USDT$/, '')
    .replace(/USDC$/, '')
    .replace(/USD$/, '');
  if (!cleanCoin || !/^[A-Z0-9]{1,12}$/.test(cleanCoin)) return [];
  const interval = BINANCE_INTERVAL_MAP[tf] || '1h';
  const safeLimit = Math.min(Math.max(20, limit), 1000);

  try {
    const pair = `${cleanCoin}USDT`;
    const url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(pair)}&interval=${interval}&limit=${safeLimit}`;
    const res = await fetch(url);
    if (res.ok) {
      const json = await res.json();
      const bars = normalizeBinanceKlines(json);
      if (bars.length > 0) return aggregateBarsByTimeframe(bars, tf);
    }
  } catch {
    // fall through to Kraken
  }

  try {
    const krakenPair =
      cleanCoin === 'BTC' ? 'XXBTZUSD' : cleanCoin === 'ETH' ? 'XETHZUSD' : `${cleanCoin}USD`;
    const spec = KRAKEN_INTERVAL_MAP[tf] || { interval: 60, agg: false };
    const url = `https://api.kraken.com/0/public/OHLC?pair=${encodeURIComponent(krakenPair)}&interval=${spec.interval}`;
    const res = await fetch(url);
    if (res.ok) {
      const json = await res.json();
      const bars = normalizeKrakenOhlc(json);
      if (bars.length > 0) return aggregateBarsByTimeframe(bars, tf);
    }
  } catch {
    // ignore
  }

  return [];
}
