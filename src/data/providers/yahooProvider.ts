import { AssetClass, ConnectionStatus, OHLCVBar, Timeframe } from '../../types/market';
import {
  bucketTimeSec,
  fetchDirectCnbcChart,
  fetchDirectFrankfurterFx,
  fetchDirectKrakenFxOrGold,
  toKrakenFxOrGoldPair,
} from './fallbackMarketData';
import { HistoricalFetchParams, HistoricalFetchResponse, IMarketDataProvider } from './types';

export interface YahooQuotePayload {
  symbol: string;
  yahooSymbol: string;
  last: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  change: number;
  changePercent: number;
  volume: number;
  sparkline?: number[];
  exchangeName?: string;
  marketStatus?: 'open' | 'closed';
  lastMarketTime?: number;
}

export interface YahooSearchResult {
  yahooSymbol: string;
  symbol: string;
  name: string;
  assetClass: AssetClass;
  exchange: string;
}

export interface YahooStreamTick {
  id: string;
  price: number;
  timeSec: number;
  dayVolume?: number;
  changePercent?: number;
  change?: number;
}

export function getTimeframeBucketTime(tsSec: number, tf: Timeframe): number {
  return bucketTimeSec(tsSec, tf);
}

class YahooProviderImpl implements IMarketDataProvider {
  public readonly id = 'yahoo-finance';
  public readonly name = 'Yahoo Finance / Interbank FX Proxy';
  public readonly assetClasses: AssetClass[] = ['stocks', 'forex', 'indices', 'commodities'];
  public readonly requiresBackendProxy = true;
  public readonly description =
    'Server-proxied equities, indices, commodities, and multi-feed FX (Kraken Spot FX / Twelve Data / Yahoo / CNBC).';

  private streamStatus: ConnectionStatus = 'disconnected';
  private statusListeners = new Set<(s: ConnectionStatus) => void>();
  private eventSource: EventSource | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private streamSymbols = new Set<string>();
  private tickSubs = new Map<string, Set<(tick: YahooStreamTick) => void>>();
  private quoteCache = new Map<string, YahooQuotePayload>();

  public getConnectionStatus(): ConnectionStatus {
    return this.streamStatus;
  }

  public onConnectionStatusChange(cb: (s: ConnectionStatus) => void): () => void {
    this.statusListeners.add(cb);
    cb(this.streamStatus);
    return () => this.statusListeners.delete(cb);
  }

  public getCachedQuote(yahooSymbol: string): YahooQuotePayload | undefined {
    return this.quoteCache.get(yahooSymbol.trim().toUpperCase());
  }

  private setStatus(next: ConnectionStatus): void {
    if (this.streamStatus === next) return;
    this.streamStatus = next;
    this.statusListeners.forEach((cb) => cb(next));
  }

  public async fetchHistoricalOHLCV(
    params: HistoricalFetchParams
  ): Promise<HistoricalFetchResponse> {
    const yahooSymbol = (params.yahooSymbol || params.symbol).trim();
    const qs = new URLSearchParams({
      yahooSymbol,
      timeframe: params.timeframe,
      limit: String(Math.min(Math.max(50, params.count), 600)),
    });
    if (params.endTimeSec && Number.isFinite(params.endTimeSec) && params.endTimeSec > 0) {
      qs.set('endTimeSec', String(Math.floor(params.endTimeSec)));
    }
    if (params.forceRefresh) {
      qs.set('refresh', '1');
    }

    try {
      const res = await fetch(`/api/market/chart?${qs.toString()}`);
      if (res.ok) {
        const payload = (await res.json()) as {
          bars?: OHLCVBar[];
          hasMore?: boolean;
          marketStatus?: 'open' | 'closed';
          lastMarketTime?: number;
          meta?: {
            previousDailyClose?: number;
            chartPreviousClose?: number;
            exchangeName?: string;
            regularMarketTime?: number;
          };
          note?: string;
        };
        if (Array.isArray(payload.bars) && payload.bars.length > 0) {
          return {
            bars: payload.bars,
            hasMoreHistory: Boolean(payload.hasMore),
            marketStatus: payload.marketStatus,
            lastMarketTime:
              payload.lastMarketTime ??
              payload.meta?.regularMarketTime ??
              payload.bars[payload.bars.length - 1].time,
            previousDailyClose:
              payload.meta?.previousDailyClose ?? payload.meta?.chartPreviousClose,
            exchangeName: payload.meta?.exchangeName,
            note: payload.note,
          };
        }
      }
    } catch {
      // fall through to direct client-side public fallbacks
    }

    if (toKrakenFxOrGoldPair(yahooSymbol)) {
      try {
        const krakenBars = await fetchDirectKrakenFxOrGold(yahooSymbol, params.timeframe);
        if (krakenBars.length > 0) {
          return {
            bars: krakenBars,
            hasMoreHistory: false,
            marketStatus: 'open',
            lastMarketTime: krakenBars[krakenBars.length - 1].time,
            exchangeName: 'Kraken FX Spot',
            note: 'Loaded directly from Kraken Spot.',
          };
        }
      } catch {
        // continue
      }
    }

    try {
      const cnbcBars = await fetchDirectCnbcChart(yahooSymbol, params.timeframe);
      if (cnbcBars.length > 0) {
        return {
          bars: cnbcBars,
          hasMoreHistory: false,
          marketStatus: 'closed',
          lastMarketTime: cnbcBars[cnbcBars.length - 1].time,
          exchangeName: 'CNBC',
          note: 'Loaded directly from CNBC fallback.',
        };
      }
    } catch {
      // continue
    }

    if (yahooSymbol.toUpperCase().endsWith('=X')) {
      try {
        const fxBars = await fetchDirectFrankfurterFx(yahooSymbol, params.timeframe);
        if (fxBars.length > 0) {
          return {
            bars: fxBars,
            hasMoreHistory: false,
            marketStatus: 'closed',
            lastMarketTime: fxBars[fxBars.length - 1].time,
            exchangeName: 'ECB / Frankfurter',
            note: 'Daily reference rates fallback.',
          };
        }
      } catch {
        // continue
      }
    }

    throw new Error(`Unable to load chart data for ${yahooSymbol}`);
  }

  public async fetchQuotes(yahooSymbols: string[]): Promise<YahooQuotePayload[]> {
    const clean = Array.from(
      new Set(yahooSymbols.map((s) => s.trim()).filter(Boolean))
    ).slice(0, 40);
    if (clean.length === 0) return [];
    try {
      const res = await fetch(
        `/api/market/quotes?symbols=${encodeURIComponent(clean.join(','))}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { quotes?: YahooQuotePayload[] };
      const list = Array.isArray(data.quotes) ? data.quotes : [];
      for (const q of list) {
        const key = (q.yahooSymbol || q.symbol || '').trim().toUpperCase();
        if (key && Number.isFinite(q.last) && q.last > 0) {
          this.quoteCache.set(key, q);
        }
      }
      return list;
    } catch {
      return [];
    }
  }

  public async searchSymbols(query: string): Promise<YahooSearchResult[]> {
    const q = query.trim();
    if (!q) return [];
    try {
      const res = await fetch(`/api/market/search?q=${encodeURIComponent(q)}`);
      if (!res.ok) return [];
      const data = (await res.json()) as { results?: YahooSearchResult[] };
      return Array.isArray(data.results) ? data.results : [];
    } catch {
      return [];
    }
  }

  public subscribeTicks(
    yahooSymbol: string,
    cb: (tick: YahooStreamTick) => void
  ): () => void {
    const key = yahooSymbol.trim().toUpperCase();
    let set = this.tickSubs.get(key);
    if (!set) {
      set = new Set();
      this.tickSubs.set(key, set);
    }
    set.add(cb);

    if (!this.streamSymbols.has(key)) {
      this.streamSymbols.add(key);
      this.restartStream();
    }

    return () => {
      const listeners = this.tickSubs.get(key);
      if (!listeners) return;
      listeners.delete(cb);
      if (listeners.size === 0) {
        this.tickSubs.delete(key);
        this.streamSymbols.delete(key);
        if (this.streamSymbols.size === 0) {
          this.teardownStream();
        } else {
          this.restartStream();
        }
      }
    };
  }

  private teardownStream(): void {
    if (this.eventSource) {
      try {
        this.eventSource.close();
      } catch {
        // ignore
      }
      this.eventSource = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.setStatus('disconnected');
  }

  private startPollingFallback(): void {
    if (this.pollTimer) return;
    const poll = () => {
      const syms = Array.from(this.streamSymbols);
      if (syms.length === 0) return;
      void this.fetchQuotes(syms).then((quotes) => {
        for (const q of quotes) {
          const key = (q.yahooSymbol || q.symbol || '').trim().toUpperCase();
          const listeners = this.tickSubs.get(key);
          if (!listeners || !Number.isFinite(q.last) || q.last <= 0) continue;
          const tick: YahooStreamTick = {
            id: key,
            price: q.last,
            timeSec: q.lastMarketTime || Math.floor(Date.now() / 1000),
            dayVolume: q.volume,
            change: q.change,
            changePercent: q.changePercent,
          };
          listeners.forEach((fn) => fn(tick));
        }
      });
    };
    poll();
    this.pollTimer = setInterval(poll, 15_000);
  }

  private restartStream(): void {
    if (typeof window === 'undefined') return;
    const syms = Array.from(this.streamSymbols).slice(0, 40);
    if (this.eventSource) {
      try {
        this.eventSource.close();
      } catch {
        // ignore
      }
      this.eventSource = null;
    }
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (syms.length === 0) {
      this.setStatus('disconnected');
      return;
    }
    if (typeof EventSource === 'undefined') {
      this.setStatus('connected');
      this.startPollingFallback();
      return;
    }
    this.setStatus('connecting');
    try {
      const es = new EventSource(
        `/api/market/stream?symbols=${encodeURIComponent(syms.join(','))}`
      );
      this.eventSource = es;
      es.onopen = () => {
        if (this.eventSource !== es) return;
        this.setStatus('connected');
      };
      es.onmessage = (evt) => {
        if (this.eventSource !== es) return;
        try {
          const msg = JSON.parse(String(evt.data || '{}')) as {
            type?: string;
            mode?: string;
            id?: string;
            price?: number;
            timeSec?: number;
            time?: number;
            dayVolume?: number;
            change?: number;
            changePercent?: number;
          };
          if (msg.type === 'connected') {
            this.setStatus('connected');
            if (msg.mode === 'polling') {
              es.close();
              this.eventSource = null;
              this.startPollingFallback();
            }
            return;
          }
          if (msg.type === 'tick' && msg.id && Number.isFinite(msg.price) && (msg.price as number) > 0) {
            const key = msg.id.trim().toUpperCase();
            const tick: YahooStreamTick = {
              id: key,
              price: msg.price as number,
              timeSec: msg.timeSec || msg.time || Math.floor(Date.now() / 1000),
              dayVolume: msg.dayVolume,
              change: msg.change,
              changePercent: msg.changePercent,
            };
            const cached = this.quoteCache.get(key);
            if (cached) {
              const prevClose = cached.prevClose || tick.price;
              const change = tick.change ?? tick.price - prevClose;
              const changePercent =
                tick.changePercent ?? (prevClose !== 0 ? (change / prevClose) * 100 : 0);
              this.quoteCache.set(key, {
                ...cached,
                last: tick.price,
                high: Math.max(cached.high || tick.price, tick.price),
                low: cached.low > 0 ? Math.min(cached.low, tick.price) : tick.price,
                change,
                changePercent,
                volume: tick.dayVolume ?? cached.volume,
                lastMarketTime: tick.timeSec,
              });
            }
            this.tickSubs.get(key)?.forEach((fn) => fn(tick));
          }
        } catch {
          // ignore malformed SSE messages
        }
      };
      es.onerror = () => {
        if (this.eventSource !== es) return;
        this.setStatus('reconnecting');
        this.startPollingFallback();
      };
    } catch {
      this.setStatus('error');
      this.startPollingFallback();
    }
  }
}

export const yahooProvider = new YahooProviderImpl();
