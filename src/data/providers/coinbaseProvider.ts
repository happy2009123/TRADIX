import { ConnectionStatus, OHLCVBar, Timeframe } from '../../types/market';
import { aggregateBarsByTimeframe, fetchCryptoFallbackBars } from './fallbackMarketData';
import { HistoricalFetchParams, HistoricalFetchResponse, IMarketDataProvider } from './types';

export interface CoinbaseTickerSnapshot {
  productId: string;
  price: number;
  open24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  timeSec: number;
}

const COINBASE_REST = 'https://api.exchange.coinbase.com';
const COINBASE_WS = 'wss://ws-feed.exchange.coinbase.com';

const CB_GRANULARITY: Record<Timeframe, { sec: number; agg: boolean }> = {
  '1m': { sec: 60, agg: false },
  '2m': { sec: 60, agg: true },
  '3m': { sec: 60, agg: true },
  '5m': { sec: 300, agg: false },
  '10m': { sec: 300, agg: true },
  '15m': { sec: 900, agg: false },
  '20m': { sec: 300, agg: true },
  '30m': { sec: 900, agg: true },
  '45m': { sec: 900, agg: true },
  '1h': { sec: 3600, agg: false },
  '2h': { sec: 3600, agg: true },
  '3h': { sec: 3600, agg: true },
  '4h': { sec: 3600, agg: true },
  '6h': { sec: 21600, agg: false },
  '8h': { sec: 3600, agg: true },
  '12h': { sec: 21600, agg: true },
  '1D': { sec: 86400, agg: false },
  '2D': { sec: 86400, agg: true },
  '3D': { sec: 86400, agg: true },
  '4D': { sec: 86400, agg: true },
  '5D': { sec: 86400, agg: true },
  '1W': { sec: 86400, agg: true },
  '2W': { sec: 86400, agg: true },
  '1M': { sec: 86400, agg: true },
  '3M': { sec: 86400, agg: true },
  '6M': { sec: 86400, agg: true },
  '12M': { sec: 86400, agg: true },
};

export function toCoinbaseProductId(symbolOrCoin: string): string {
  const upper = (symbolOrCoin || 'BTC-USD').trim().toUpperCase();
  if (upper.endsWith('-SPOT')) return `${upper.slice(0, -5)}-USD`;
  if (upper.includes('-')) return upper;
  const match = /^([A-Z0-9]{2,10})(USDT|USDC|USD)$/.exec(upper);
  if (match) return `${match[1]}-USD`;
  return `${upper}-USD`;
}

class CoinbaseProviderImpl implements IMarketDataProvider {
  public readonly id = 'coinbase';
  public readonly name = 'Coinbase Exchange (Spot)';
  public readonly assetClasses = ['crypto' as const];
  public readonly requiresBackendProxy = false;
  public readonly description = 'Real-time spot crypto candles & ticker WebSocket from Coinbase Exchange.';

  private ws: WebSocket | null = null;
  private wsStatus: ConnectionStatus = 'disconnected';
  private statusListeners = new Set<(s: ConnectionStatus) => void>();
  private tickerSubs = new Map<string, Set<(snap: CoinbaseTickerSnapshot) => void>>();
  private tickerSnapshots = new Map<string, CoinbaseTickerSnapshot>();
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

  public getTickerSnapshot(symbolOrProductId: string): CoinbaseTickerSnapshot | undefined {
    return this.tickerSnapshots.get(toCoinbaseProductId(symbolOrProductId));
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.wsStatus === next) return;
    this.wsStatus = next;
    this.statusListeners.forEach((cb) => cb(next));
  }

  public async fetchHistoricalOHLCV(
    params: HistoricalFetchParams
  ): Promise<HistoricalFetchResponse> {
    const productId = toCoinbaseProductId(params.coin || params.symbol);
    const spec = CB_GRANULARITY[params.timeframe] || { sec: 3600, agg: false };
    const endSec = params.endTimeSec ? Math.floor(params.endTimeSec) : Math.floor(Date.now() / 1000);
    const maxWindowCandles = 300;
    const rawLimitNeeded = Math.min(params.count * (spec.agg ? 2 : 1), maxWindowCandles);
    const startSec = endSec - rawLimitNeeded * spec.sec;

    try {
      const startIso = new Date(startSec * 1000).toISOString();
      const endIso = new Date(endSec * 1000).toISOString();
      const url = `${COINBASE_REST}/products/${encodeURIComponent(productId)}/candles?granularity=${spec.sec}&start=${encodeURIComponent(startIso)}&end=${encodeURIComponent(endIso)}`;
      const res = await fetch(url);
      if (res.ok) {
        const rows = (await res.json()) as number[][];
        if (Array.isArray(rows) && rows.length > 0) {
          const parsed: OHLCVBar[] = [];
          for (const row of rows) {
            if (!Array.isArray(row) || row.length < 6) continue;
            const time = Math.floor(Number(row[0]));
            const low = Number(row[1]);
            const high = Number(row[2]);
            const open = Number(row[3]);
            const close = Number(row[4]);
            const volume = Number(row[5]);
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
          const finalBars = spec.agg ? aggregateBarsByTimeframe(parsed, params.timeframe) : parsed;
          if (finalBars.length > 0) {
            const last = finalBars[finalBars.length - 1];
            return {
              bars: finalBars,
              hasMoreHistory: parsed.length >= 25,
              marketStatus: 'open',
              lastMarketTime: last.time,
              exchangeName: 'Coinbase Spot',
            };
          }
        }
      }
    } catch {
      // fall through to Binance/Kraken fallback
    }

    const fallbackBars = await fetchCryptoFallbackBars(productId, params.timeframe, params.count);
    if (fallbackBars.length > 0) {
      return {
        bars: fallbackBars,
        hasMoreHistory: false,
        marketStatus: 'open',
        lastMarketTime: fallbackBars[fallbackBars.length - 1].time,
        exchangeName: 'Spot Fallback',
        note: 'Loaded from public spot fallback.',
      };
    }

    throw new Error(`Unable to fetch Coinbase Spot bars for ${productId}`);
  }

  public subscribeTicker(
    symbolOrProductId: string,
    cb: (snap: CoinbaseTickerSnapshot) => void
  ): () => void {
    const productId = toCoinbaseProductId(symbolOrProductId);
    let set = this.tickerSubs.get(productId);
    const isNewProduct = !set;
    if (!set) {
      set = new Set();
      this.tickerSubs.set(productId, set);
    }
    set.add(cb);

    const existing = this.tickerSnapshots.get(productId);
    if (existing) cb(existing);

    this.ensureConnected();
    if (isNewProduct && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendSubscribe([productId]);
    }

    return () => {
      const listeners = this.tickerSubs.get(productId);
      if (!listeners) return;
      listeners.delete(cb);
      if (listeners.size === 0) {
        this.tickerSubs.delete(productId);
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          try {
            this.ws.send(
              JSON.stringify({ type: 'unsubscribe', product_ids: [productId], channels: ['ticker'] })
            );
          } catch {
            // ignore
          }
        }
      }
    };
  }

  private sendSubscribe(productIds: string[]): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || productIds.length === 0) return;
    try {
      this.ws.send(
        JSON.stringify({ type: 'subscribe', product_ids: productIds, channels: ['ticker'] })
      );
    } catch {
      // ignore
    }
  }

  private ensureConnected(): void {
    if (typeof WebSocket === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.manuallyClosed = false;
    this.setStatus('connecting');
    try {
      const ws = new WebSocket(COINBASE_WS);
      this.ws = ws;
      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.setStatus('connected');
        const allIds = Array.from(this.tickerSubs.keys());
        if (allIds.length > 0) this.sendSubscribe(allIds);
      };
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(String(evt.data || '{}')) as Record<string, unknown>;
          if (msg.type !== 'ticker') return;
          const productId = String(msg.product_id || '').toUpperCase();
          const price = Number(msg.price);
          if (!productId || !Number.isFinite(price) || price <= 0) return;
          const snap: CoinbaseTickerSnapshot = {
            productId,
            price,
            open24h: Number(msg.open_24h) || price,
            high24h: Number(msg.high_24h) || price,
            low24h: Number(msg.low_24h) || price,
            volume24h: Number(msg.volume_24h) || 0,
            timeSec: msg.time ? Math.floor(new Date(String(msg.time)).getTime() / 1000) : Math.floor(Date.now() / 1000),
          };
          this.tickerSnapshots.set(productId, snap);
          this.tickerSubs.get(productId)?.forEach((fn) => fn(snap));
        } catch {
          // ignore malformed messages
        }
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        if (this.manuallyClosed || this.tickerSubs.size === 0) {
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

export const coinbaseProvider = new CoinbaseProviderImpl();
