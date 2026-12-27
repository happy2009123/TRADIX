import { ConnectionStatus, Instrument, OHLCVBar, Timeframe } from '../../types/market';
import { aggregateBarsByTimeframe, fetchCryptoFallbackBars } from './fallbackMarketData';
import { HistoricalFetchParams, HistoricalFetchResponse, IMarketDataProvider } from './types';

const HL_REST = 'https://api.hyperliquid.xyz/info';
const HL_WS = 'wss://api.hyperliquid.xyz/ws';

export const HL_BASE_INTERVAL: Record<Timeframe, string> = {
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
  '6h': '2h',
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

export const HL_NEEDS_AGG = new Set<Timeframe>([
  '2m',
  '10m',
  '20m',
  '45m',
  '3h',
  '6h',
  '2D',
  '4D',
  '5D',
  '2W',
  '3M',
  '6M',
  '12M',
]);

const HL_INTERVAL_SEC: Record<string, number> = {
  '1m': 60,
  '3m': 180,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '2h': 7200,
  '4h': 14400,
  '8h': 28800,
  '12h': 43200,
  '1d': 86400,
  '3d': 259200,
  '1w': 604800,
  '1M': 2592000,
};

export function normalizeHyperliquidCoin(symbolOrCoin: string): string {
  return (symbolOrCoin || 'BTC')
    .trim()
    .toUpperCase()
    .replace(/-PERP$/, '')
    .replace(/-SPOT$/, '')
    .replace(/-USD$/, '')
    .replace(/USDT$/, '')
    .replace(/USDC$/, '');
}

export function aggregateHLCandles(bars: OHLCVBar[], tf: Timeframe): OHLCVBar[] {
  return aggregateBarsByTimeframe(bars, tf);
}

interface HLUniverseMeta {
  universe?: Array<{ name: string; szDecimals: number; maxLeverage?: number }>;
}

interface HLAssetCtx {
  funding?: string;
  openInterest?: string;
  prevDayPx?: string;
  dayNtlVlm?: string;
  markPx?: string;
  midPx?: string;
}

class HyperliquidProviderImpl implements IMarketDataProvider {
  public readonly id = 'hyperliquid';
  public readonly name = 'Hyperliquid L1 (Perps)';
  public readonly assetClasses = ['crypto' as const];
  public readonly requiresBackendProxy = false;
  public readonly description = 'Real-time perpetual futures candles, mid prices, and metadata from Hyperliquid L1.';

  private ws: WebSocket | null = null;
  private wsStatus: ConnectionStatus = 'disconnected';
  private statusListeners = new Set<(s: ConnectionStatus) => void>();
  private allMidsSubs = new Set<(mids: Record<string, number>) => void>();
  private candleSubs = new Map<string, Set<(bar: OHLCVBar) => void>>();
  private latestMids = new Map<string, number>();
  private metaCache: { items: Instrument[]; fetchedAt: number } | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private manuallyClosed = false;

  public getConnectionStatus(): ConnectionStatus {
    return this.wsStatus;
  }

  public onConnectionStatusChange(cb: (s: ConnectionStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.wsStatus);
    return () => this.statusListeners.delete(cb);
  }

  public getLatestMid(coin: string): number | undefined {
    return this.latestMids.get(normalizeHyperliquidCoin(coin));
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.wsStatus === next) return;
    this.wsStatus = next;
    this.statusListeners.forEach((cb) => cb(next));
  }

  public async fetchUniverseInstruments(): Promise<Instrument[]> {
    if (this.metaCache && Date.now() - this.metaCache.fetchedAt < 60_000) {
      return this.metaCache.items;
    }
    try {
      const res = await fetch(HL_REST, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'metaAndAssetCtxs' }),
      });
      if (!res.ok) return this.metaCache?.items ?? [];
      const data = (await res.json()) as [HLUniverseMeta, HLAssetCtx[]];
      const universe = Array.isArray(data?.[0]?.universe) ? data[0].universe : [];
      const ctxs = Array.isArray(data?.[1]) ? data[1] : [];
      const items: Instrument[] = [];
      for (let i = 0; i < universe.length; i++) {
        const u = universe[i];
        const ctx = ctxs[i] || {};
        if (!u?.name) continue;
        const markPx = Number(ctx.markPx ?? ctx.midPx ?? 0);
        const prevDayPx = Number(ctx.prevDayPx ?? markPx);
        const dayNtlVlm = Number(ctx.dayNtlVlm ?? 0);
        const precision =
          markPx >= 10000
            ? 1
            : markPx >= 100
              ? 2
              : markPx >= 10
                ? 3
                : markPx >= 1
                  ? 4
                  : markPx > 0
                    ? 5
                    : Math.min(6, Math.max(2, u.szDecimals));
        if (markPx > 0) this.latestMids.set(u.name.toUpperCase(), markPx);
        items.push({
          symbol: u.name,
          name: `${u.name} Perpetual`,
          assetClass: 'crypto',
          exchange: 'Hyperliquid',
          currency: 'USD',
          precision,
          tickSize: Math.pow(10, -precision),
          basePrice: markPx > 0 ? markPx : 0,
          volatility: 0.04,
          avgVolume: dayNtlVlm,
          tradingSession: '24/7',
          description: `${u.name} perpetual futures contract on Hyperliquid L1.`,
          providerId: 'hyperliquid',
          coin: u.name,
          maxLeverage: u.maxLeverage,
          fundingRate: Number(ctx.funding ?? 0),
          openInterest: Number(ctx.openInterest ?? 0),
          dayVolume24h: dayNtlVlm,
          prevDayPx: prevDayPx > 0 ? prevDayPx : undefined,
        });
      }
      this.metaCache = { items, fetchedAt: Date.now() };
      return items;
    } catch {
      return this.metaCache?.items ?? [];
    }
  }

  public async fetchHistoricalOHLCV(
    params: HistoricalFetchParams
  ): Promise<HistoricalFetchResponse> {
    const coin = normalizeHyperliquidCoin(params.coin || params.symbol);
    const baseInterval = HL_BASE_INTERVAL[params.timeframe] || '1h';
    const baseSec = HL_INTERVAL_SEC[baseInterval] || 3600;
    const needsAgg = HL_NEEDS_AGG.has(params.timeframe);
    const endTimeMs = params.endTimeSec
      ? Math.floor(params.endTimeSec * 1000)
      : Date.now();
    const fetchBars = Math.min(Math.max(120, params.count * (needsAgg ? 3 : 1)), 1200);
    const startTimeMs = Math.max(0, endTimeMs - fetchBars * baseSec * 1000);

    try {
      const res = await fetch(HL_REST, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'candleSnapshot',
          req: {
            coin,
            interval: baseInterval,
            startTime: startTimeMs,
            endTime: endTimeMs,
          },
        }),
      });
      if (res.ok) {
        const rows = (await res.json()) as Array<{
          t: number;
          o: string;
          h: string;
          l: string;
          c: string;
          v: string;
        }>;
        if (Array.isArray(rows) && rows.length > 0) {
          const parsed: OHLCVBar[] = [];
          for (const r of rows) {
            const time = Math.floor(Number(r.t) / 1000);
            const open = Number(r.o);
            const high = Number(r.h);
            const low = Number(r.l);
            const close = Number(r.c);
            const volume = Number(r.v);
            if (time > 0 && open > 0 && close > 0) {
              parsed.push({
                time,
                open,
                high: Math.max(high, open, close),
                low: Math.min(low, open, close),
                close,
                volume: Number.isFinite(volume) && volume > 0 ? volume : 0,
              });
            }
          }
          parsed.sort((a, b) => a.time - b.time);
          const finalBars = needsAgg ? aggregateHLCandles(parsed, params.timeframe) : parsed;
          if (finalBars.length > 0) {
            return {
              bars: finalBars,
              hasMoreHistory: parsed.length >= 25,
              marketStatus: 'open',
              lastMarketTime: finalBars[finalBars.length - 1].time,
              exchangeName: 'Hyperliquid',
            };
          }
        }
      }
    } catch {
      // fall through to Binance/Kraken spot fallback
    }

    const fallbackBars = await fetchCryptoFallbackBars(coin, params.timeframe, params.count);
    if (fallbackBars.length > 0) {
      return {
        bars: fallbackBars,
        hasMoreHistory: false,
        marketStatus: 'open',
        lastMarketTime: fallbackBars[fallbackBars.length - 1].time,
        exchangeName: 'Crypto Fallback',
        note: 'Loaded from public spot fallback.',
      };
    }

    throw new Error(`Unable to fetch Hyperliquid candles for ${coin}`);
  }

  public subscribeAllMids(cb: (mids: Record<string, number>) => void): () => void {
    this.allMidsSubs.add(cb);
    this.ensureConnected();
    this.sendJson({ method: 'subscribe', subscription: { type: 'allMids' } });
    return () => {
      this.allMidsSubs.delete(cb);
      if (this.allMidsSubs.size === 0 && this.candleSubs.size === 0) {
        this.closeIfIdle();
      }
    };
  }

  public subscribeCandle(
    coinOrSymbol: string,
    tf: Timeframe,
    cb: (bar: OHLCVBar) => void
  ): () => void {
    const coin = normalizeHyperliquidCoin(coinOrSymbol);
    const interval = HL_BASE_INTERVAL[tf] || '1m';
    const key = `${coin}:${interval}`;
    let set = this.candleSubs.get(key);
    const isNew = !set;
    if (!set) {
      set = new Set();
      this.candleSubs.set(key, set);
    }
    set.add(cb);
    this.ensureConnected();
    if (isNew) {
      this.sendJson({
        method: 'subscribe',
        subscription: { type: 'candle', coin, interval },
      });
    }
    return () => {
      const listeners = this.candleSubs.get(key);
      if (!listeners) return;
      listeners.delete(cb);
      if (listeners.size === 0) {
        this.candleSubs.delete(key);
        this.sendJson({
          method: 'unsubscribe',
          subscription: { type: 'candle', coin, interval },
        });
      }
      if (this.allMidsSubs.size === 0 && this.candleSubs.size === 0) {
        this.closeIfIdle();
      }
    };
  }

  private sendJson(payload: unknown): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify(payload));
    } catch {
      // ignore
    }
  }

  private closeIfIdle(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.manuallyClosed = true;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  private ensureConnected(): void {
    if (typeof WebSocket === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.manuallyClosed = false;
    this.setStatus('connecting');
    try {
      const ws = new WebSocket(HL_WS);
      this.ws = ws;
      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.setStatus('connected');
        if (this.allMidsSubs.size > 0) {
          this.sendJson({ method: 'subscribe', subscription: { type: 'allMids' } });
        }
        for (const key of this.candleSubs.keys()) {
          const [coin, interval] = key.split(':');
          this.sendJson({
            method: 'subscribe',
            subscription: { type: 'candle', coin, interval },
          });
        }
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data || '{}')) as {
            channel?: string;
            data?: Record<string, unknown>;
          };
          if (msg.channel === 'allMids' && msg.data && typeof msg.data.mids === 'object') {
            const rawMids = msg.data.mids as Record<string, string>;
            const parsed: Record<string, number> = {};
            for (const [k, v] of Object.entries(rawMids)) {
              const n = Number(v);
              if (Number.isFinite(n) && n > 0) {
                const upper = k.toUpperCase();
                this.latestMids.set(upper, n);
                parsed[upper] = n;
              }
            }
            this.allMidsSubs.forEach((fn) => fn(parsed));
          } else if (msg.channel === 'candle' && msg.data) {
            const d = msg.data;
            const coin = String(d.s || '').toUpperCase();
            const interval = String(d.i || '');
            const key = `${coin}:${interval}`;
            const listeners = this.candleSubs.get(key);
            if (!listeners || listeners.size === 0) return;
            const time = Math.floor(Number(d.t) / 1000);
            const open = Number(d.o);
            const high = Number(d.h);
            const low = Number(d.l);
            const close = Number(d.c);
            const volume = Number(d.v);
            if (time > 0 && open > 0 && close > 0) {
              const bar: OHLCVBar = {
                time,
                open,
                high: Math.max(high, open, close),
                low: Math.min(low, open, close),
                close,
                volume: Number.isFinite(volume) && volume > 0 ? volume : 0,
              };
              listeners.forEach((fn) => fn(bar));
            }
          }
        } catch {
          // ignore malformed messages
        }
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        if (this.manuallyClosed || (this.allMidsSubs.size === 0 && this.candleSubs.size === 0)) {
          this.setStatus('disconnected');
          return;
        }
        this.setStatus('reconnecting');
        if (!this.reconnectTimer) {
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.ensureConnected();
          }, 3000);
        }
      };
      ws.onerror = () => {
        if (this.ws !== ws) return;
        this.setStatus('error');
      };
    } catch {
      this.setStatus('error');
    }
  }
}

export const hyperliquidProvider = new HyperliquidProviderImpl();
