import {
  AssetClass,
  ConnectionStatus,
  DataSourceMode,
  Instrument,
  InstrumentQuote,
  MarketSeriesResult,
  OHLCVBar,
  ProviderSummary,
  Timeframe,
} from '../types/market';
import {
  getDynamicInstruments,
  getInstrumentBySymbol,
  INSTRUMENTS,
  registerDynamicInstruments,
} from './instruments';
import { coinbaseProvider, toCoinbaseProductId } from './providers/coinbaseProvider';
import { bucketTimeSec } from './providers/fallbackMarketData';
import { FUTURE_PROVIDERS } from './providers/futureProviders';
import {
  HL_NEEDS_AGG,
  hyperliquidProvider,
  normalizeHyperliquidCoin,
} from './providers/hyperliquidProvider';
import { yahooProvider } from './providers/yahooProvider';

export const TF_SECONDS_MAP: Record<Timeframe, number> = {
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

export interface SubscribeUpdatesParams {
  symbol: string;
  timeframe: Timeframe;
  providerId?: string;
  getLatestBar?: () => OHLCVBar | undefined;
  onBarUpdate: (bar: OHLCVBar, source: DataSourceMode) => void;
}

class MarketAdapter {
  private dailyQuotes = new Map<string, InstrumentQuote>();
  private universeListeners = new Set<() => void>();
  private activeSubCount = 0;
  private ensurePromise: Promise<void> | null = null;
  private lastEnsureAt = 0;

  private resolveProviderId(inst: Instrument): string {
    if (inst.providerId) return inst.providerId;
    if (inst.symbol.toUpperCase().endsWith('-SPOT')) return 'coinbase';
    if (inst.assetClass === 'crypto' && !inst.yahooSymbol) return 'hyperliquid';
    return 'yahoo-finance';
  }

  private getProviderName(providerId: string): string {
    switch (providerId) {
      case 'hyperliquid':
        return hyperliquidProvider.name;
      case 'coinbase':
        return coinbaseProvider.name;
      case 'yahoo-finance':
        return yahooProvider.name;
      default:
        return providerId;
    }
  }

  public getHyperliquidConnectionStatus(): ConnectionStatus {
    return hyperliquidProvider.getConnectionStatus();
  }

  public getConnectionStatusForSymbol(symbol: string): ConnectionStatus {
    const inst = getInstrumentBySymbol(symbol);
    const pid = this.resolveProviderId(inst);
    if (pid === 'coinbase') return coinbaseProvider.getConnectionStatus();
    if (pid === 'yahoo-finance') return yahooProvider.getConnectionStatus();
    return hyperliquidProvider.getConnectionStatus();
  }

  public onConnectionStatusChange(cb: (status: ConnectionStatus) => void): () => void {
    return hyperliquidProvider.onConnectionStatusChange(cb);
  }

  public onConnectionStatusChangeForSymbol(
    symbol: string,
    cb: (status: ConnectionStatus) => void
  ): () => void {
    const inst = getInstrumentBySymbol(symbol);
    const pid = this.resolveProviderId(inst);
    if (pid === 'coinbase') return coinbaseProvider.onConnectionStatusChange(cb);
    if (pid === 'yahoo-finance') return yahooProvider.onConnectionStatusChange(cb);
    return hyperliquidProvider.onConnectionStatusChange(cb);
  }

  public onUniverseUpdate(cb: () => void): () => void {
    this.universeListeners.add(cb);
    return () => this.universeListeners.delete(cb);
  }

  public getActiveSubscriptionsCount(): number {
    return this.activeSubCount;
  }

  public getProviders(): ProviderSummary[] {
    const all = [...INSTRUMENTS, ...getDynamicInstruments()];
    const countFor = (pid: string) =>
      all.filter((i) => this.resolveProviderId(i) === pid).length;

    const hlStatus = hyperliquidProvider.getConnectionStatus();
    const cbStatus = coinbaseProvider.getConnectionStatus();
    const yhStatus = yahooProvider.getConnectionStatus();

    const active: ProviderSummary[] = [
      {
        id: hyperliquidProvider.id,
        name: hyperliquidProvider.name,
        assetClasses: hyperliquidProvider.assetClasses,
        status: 'connected',
        wsStatus: hlStatus,
        requiresBackendProxy: false,
        description: hyperliquidProvider.description,
        instrumentCount: countFor('hyperliquid'),
      },
      {
        id: coinbaseProvider.id,
        name: coinbaseProvider.name,
        assetClasses: coinbaseProvider.assetClasses,
        status: 'connected',
        wsStatus: cbStatus,
        requiresBackendProxy: false,
        description: coinbaseProvider.description,
        instrumentCount: countFor('coinbase'),
      },
      {
        id: yahooProvider.id,
        name: yahooProvider.name,
        assetClasses: yahooProvider.assetClasses,
        status: 'connected',
        wsStatus: yhStatus,
        requiresBackendProxy: true,
        description: yahooProvider.description,
        instrumentCount: countFor('yahoo-finance'),
      },
    ];

    const future: ProviderSummary[] = FUTURE_PROVIDERS.map((fp) => ({
      id: fp.id,
      name: fp.name,
      assetClasses: fp.assetClasses,
      status: 'unconfigured',
      wsStatus: 'disconnected',
      requiresBackendProxy: fp.requiresBackendProxy,
      description: fp.description,
      instrumentCount: 0,
    }));

    return [...active, ...future];
  }

  public async ensureProviderInstruments(): Promise<void> {
    if (this.ensurePromise) return this.ensurePromise;
    if (Date.now() - this.lastEnsureAt < 60_000) return;

    this.ensurePromise = (async () => {
      try {
        const hlItems = await hyperliquidProvider.fetchUniverseInstruments();
        if (hlItems.length > 0) {
          registerDynamicInstruments(hlItems);
          for (const item of hlItems) {
            if (item.basePrice > 0) {
              const prevClose = item.prevDayPx && item.prevDayPx > 0 ? item.prevDayPx : item.basePrice;
              const change = item.basePrice - prevClose;
              const changePercent = prevClose !== 0 ? (change / prevClose) * 100 : 0;
              this.setDailyQuote(item.symbol, {
                symbol: item.symbol,
                last: item.basePrice,
                open: prevClose,
                high: Math.max(item.basePrice, prevClose),
                low: Math.min(item.basePrice, prevClose),
                prevClose,
                change,
                changePercent,
                volume: item.dayVolume24h ?? 0,
                sparkline: [],
                source: 'live',
                marketStatus: 'open',
              });
            }
          }
          this.universeListeners.forEach((fn) => fn());
        }
        this.lastEnsureAt = Date.now();
      } finally {
        this.ensurePromise = null;
      }
    })();

    return this.ensurePromise;
  }

  public searchConnectedInstruments(
    query: string,
    assetFilter: AssetClass | 'all' = 'all'
  ): Instrument[] {
    const q = query.trim().toLowerCase();
    const seen = new Set<string>();
    const combined: Instrument[] = [];
    for (const item of [...INSTRUMENTS, ...getDynamicInstruments()]) {
      const key = item.symbol.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      if (assetFilter !== 'all' && item.assetClass !== assetFilter) continue;
      if (
        !q ||
        item.symbol.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.exchange.toLowerCase().includes(q) ||
        (item.yahooSymbol && item.yahooSymbol.toLowerCase().includes(q))
      ) {
        combined.push(item);
      }
    }
    return combined.slice(0, 120);
  }

  public async searchGlobalInstruments(
    query: string,
    assetFilter: AssetClass | 'all' = 'all'
  ): Promise<Instrument[]> {
    const q = query.trim();
    if (!q || assetFilter === 'crypto') return [];
    const results = await yahooProvider.searchSymbols(q);
    const mapped: Instrument[] = results
      .filter((r) => assetFilter === 'all' || r.assetClass === assetFilter)
      .map((r) => {
        const isFx = r.assetClass === 'forex';
        const isJpy = r.yahooSymbol.toUpperCase().includes('JPY');
        const precision = isFx ? (isJpy ? 3 : 5) : 2;
        return {
          symbol: r.symbol,
          name: r.name,
          assetClass: r.assetClass,
          exchange: r.exchange,
          currency: isJpy ? 'JPY' : 'USD',
          precision,
          tickSize: Math.pow(10, -precision),
          basePrice: 0,
          volatility: isFx ? 0.005 : 0.02,
          avgVolume: 0,
          tradingSession: isFx ? 'Sun 22:00 – Fri 22:00 UTC' : 'Regular Market Hours',
          description: `${r.name} (${r.yahooSymbol})`,
          providerId: 'yahoo-finance',
          yahooSymbol: r.yahooSymbol,
        };
      });
    if (mapped.length > 0) {
      registerDynamicInstruments(mapped);
    }
    return mapped;
  }

  private setDailyQuote(symbol: string, quote: InstrumentQuote): void {
    const key = symbol.trim().toUpperCase();
    const existing = this.dailyQuotes.get(key);
    this.dailyQuotes.set(
      key,
      existing
        ? {
            ...existing,
            ...quote,
            sparkline: quote.sparkline?.length ? quote.sparkline : existing.sparkline,
          }
        : quote
    );
  }

  public getDailyQuote(symbol: string): InstrumentQuote {
    const key = symbol.trim().toUpperCase();
    const cached = this.dailyQuotes.get(key);
    if (cached && cached.last > 0) return cached;

    const inst = getInstrumentBySymbol(symbol);
    const pid = this.resolveProviderId(inst);

    if (pid === 'coinbase') {
      const snap = coinbaseProvider.getTickerSnapshot(inst.coin || inst.symbol);
      if (snap && snap.price > 0) {
        const change = snap.price - snap.open24h;
        const changePercent = snap.open24h !== 0 ? (change / snap.open24h) * 100 : 0;
        return {
          symbol: inst.symbol,
          last: snap.price,
          open: snap.open24h,
          high: snap.high24h,
          low: snap.low24h,
          prevClose: snap.open24h,
          change,
          changePercent,
          volume: snap.volume24h,
          sparkline: [],
          source: 'live',
          marketStatus: 'open',
          lastMarketTime: snap.timeSec,
        };
      }
    } else if (pid === 'hyperliquid') {
      const mid = hyperliquidProvider.getLatestMid(inst.coin || inst.symbol);
      if (mid && mid > 0) {
        const prevClose = inst.prevDayPx && inst.prevDayPx > 0 ? inst.prevDayPx : mid;
        const change = mid - prevClose;
        const changePercent = prevClose !== 0 ? (change / prevClose) * 100 : 0;
        return {
          symbol: inst.symbol,
          last: mid,
          open: prevClose,
          high: Math.max(mid, prevClose),
          low: Math.min(mid, prevClose),
          prevClose,
          change,
          changePercent,
          volume: inst.dayVolume24h ?? 0,
          sparkline: [],
          source: 'live',
          marketStatus: 'open',
        };
      }
    } else {
      const ySym = (inst.yahooSymbol || inst.symbol).toUpperCase();
      const yq = yahooProvider.getCachedQuote(ySym);
      if (yq && yq.last > 0) {
        return {
          symbol: inst.symbol,
          last: yq.last,
          open: yq.open,
          high: yq.high,
          low: yq.low,
          prevClose: yq.prevClose,
          change: yq.change,
          changePercent: yq.changePercent,
          volume: yq.volume,
          sparkline: yq.sparkline ?? [],
          source: 'live',
          marketStatus: yq.marketStatus,
          lastMarketTime: yq.lastMarketTime,
        };
      }
    }

    return {
      symbol: inst.symbol,
      last: inst.basePrice || 0,
      open: inst.basePrice || 0,
      high: inst.basePrice || 0,
      low: inst.basePrice || 0,
      prevClose: inst.prevDayPx || inst.basePrice || 0,
      change: 0,
      changePercent: 0,
      volume: inst.dayVolume24h || 0,
      sparkline: [],
      source: 'historical',
    };
  }

  public getQuoteFromBars(
    symbol: string,
    bars: OHLCVBar[],
    source: DataSourceMode
  ): InstrumentQuote {
    const daily = this.getDailyQuote(symbol);
    if (!bars || bars.length === 0) return daily;

    const last = bars[bars.length - 1];
    const prev = bars.length > 1 ? bars[bars.length - 2] : last;
    const sparkline = bars.slice(-24).map((b) => b.close);

    if (
      daily.last > 0 &&
      daily.prevClose > 0 &&
      Math.abs(daily.prevClose - daily.last) / daily.last < 0.5
    ) {
      const change = last.close - daily.prevClose;
      const changePercent = daily.prevClose !== 0 ? (change / daily.prevClose) * 100 : 0;
      return {
        ...daily,
        symbol,
        last: last.close,
        high: Math.max(daily.high || last.high, last.high),
        low: daily.low > 0 ? Math.min(daily.low, last.low) : last.low,
        change,
        changePercent,
        sparkline,
        source,
        lastMarketTime: last.time,
      };
    }

    const prevClose = prev.close > 0 ? prev.close : last.open;
    const change = last.close - prevClose;
    const changePercent = prevClose !== 0 ? (change / prevClose) * 100 : 0;
    return {
      symbol,
      last: last.close,
      open: last.open,
      high: last.high,
      low: last.low,
      prevClose,
      change,
      changePercent,
      volume: last.volume,
      sparkline,
      source,
      lastMarketTime: last.time,
    };
  }

  public async getHistoricalOHLCV(
    symbol: string,
    timeframe: Timeframe,
    opts: { count?: number; endTimeSec?: number; forceRefresh?: boolean } = {}
  ): Promise<MarketSeriesResult> {
    const inst = getInstrumentBySymbol(symbol);
    const providerId = this.resolveProviderId(inst);
    const count = opts.count ?? 400;

    const params = {
      symbol: inst.symbol,
      coin: inst.coin,
      yahooSymbol: inst.yahooSymbol || inst.symbol,
      timeframe,
      count,
      endTimeSec: opts.endTimeSec,
      forceRefresh: opts.forceRefresh,
    };

    const res =
      providerId === 'coinbase'
        ? await coinbaseProvider.fetchHistoricalOHLCV(params)
        : providerId === 'hyperliquid'
          ? await hyperliquidProvider.fetchHistoricalOHLCV(params)
          : await yahooProvider.fetchHistoricalOHLCV(params);

    if (res.bars.length > 0 && !opts.endTimeSec) {
      const last = res.bars[res.bars.length - 1];
      const existing = this.dailyQuotes.get(inst.symbol.toUpperCase());
      const prevClose =
        res.previousDailyClose && res.previousDailyClose > 0
          ? res.previousDailyClose
          : existing?.prevClose && existing.prevClose > 0
            ? existing.prevClose
            : timeframe === '1D' && res.bars.length > 1
              ? res.bars[res.bars.length - 2].close
              : last.open;
      const change = last.close - prevClose;
      const changePercent = prevClose !== 0 ? (change / prevClose) * 100 : 0;
      this.setDailyQuote(inst.symbol, {
        symbol: inst.symbol,
        last: last.close,
        open: timeframe === '1D' ? last.open : existing?.open || last.open,
        high: timeframe === '1D' ? last.high : existing?.high || last.high,
        low: timeframe === '1D' ? last.low : existing?.low || last.low,
        prevClose,
        change,
        changePercent,
        volume: existing?.volume || last.volume,
        sparkline: res.bars.slice(-24).map((b) => b.close),
        source: 'live',
        marketStatus: res.marketStatus,
        lastMarketTime: res.lastMarketTime ?? last.time,
      });
    }

    return {
      symbol: inst.symbol,
      timeframe,
      bars: res.bars,
      source: 'live',
      providerId,
      providerName: res.exchangeName || this.getProviderName(providerId),
      lastUpdated: Date.now(),
      hasMoreHistory: res.hasMoreHistory,
      marketStatus: res.marketStatus,
      lastMarketTime: res.lastMarketTime,
      note: res.note,
    };
  }

  public subscribeUpdates(params: SubscribeUpdatesParams): () => void {
    const inst = getInstrumentBySymbol(params.symbol);
    const providerId = params.providerId || this.resolveProviderId(inst);
    this.activeSubCount += 1;

    const applyPriceTick = (price: number, timeSec: number, vol?: number) => {
      const latest = params.getLatestBar?.();
      const bucket = bucketTimeSec(timeSec, params.timeframe);
      if (!latest || bucket > latest.time) {
        params.onBarUpdate(
          {
            time: bucket,
            open: latest ? latest.close : price,
            high: price,
            low: price,
            close: price,
            volume: vol ?? 0,
          },
          'live'
        );
      } else if (bucket === latest.time) {
        params.onBarUpdate(
          {
            time: latest.time,
            open: latest.open,
            high: Math.max(latest.high, price),
            low: Math.min(latest.low, price),
            close: price,
            volume: vol !== undefined ? Math.max(latest.volume, vol) : latest.volume,
          },
          'live'
        );
      }
    };

    let innerUnsub = () => {};

    if (providerId === 'coinbase') {
      const productId = toCoinbaseProductId(inst.coin || inst.symbol);
      innerUnsub = coinbaseProvider.subscribeTicker(productId, (snap) => {
        applyPriceTick(snap.price, snap.timeSec);
      });
    } else if (providerId === 'hyperliquid') {
      const coin = normalizeHyperliquidCoin(inst.coin || inst.symbol);
      const needsAgg = HL_NEEDS_AGG.has(params.timeframe);
      const unsubCandle = hyperliquidProvider.subscribeCandle(coin, params.timeframe, (bar) => {
        if (needsAgg) {
          applyPriceTick(bar.close, bar.time);
        } else {
          const bucket = bucketTimeSec(bar.time, params.timeframe);
          params.onBarUpdate({ ...bar, time: bucket }, 'live');
        }
      });
      const unsubMids = hyperliquidProvider.subscribeAllMids((mids) => {
        const px = mids[coin];
        if (px && px > 0) {
          applyPriceTick(px, Math.floor(Date.now() / 1000));
        }
      });
      innerUnsub = () => {
        unsubCandle();
        unsubMids();
      };
    } else {
      const ySym = inst.yahooSymbol || inst.symbol;
      innerUnsub = yahooProvider.subscribeTicks(ySym, (tick) => {
        applyPriceTick(tick.price, tick.timeSec);
      });
    }

    return () => {
      this.activeSubCount = Math.max(0, this.activeSubCount - 1);
      innerUnsub();
    };
  }

  public subscribeWatchlistPrices(
    onTick: () => void,
    symbols: string[]
  ): () => void {
    const clean = Array.from(new Set(symbols.map((s) => s.trim()).filter(Boolean)));
    const hlSymbols: string[] = [];
    const cbSymbols: string[] = [];
    const yahooSymbols: string[] = [];

    for (const sym of clean) {
      const inst = getInstrumentBySymbol(sym);
      const pid = this.resolveProviderId(inst);
      if (pid === 'coinbase') cbSymbols.push(sym);
      else if (pid === 'hyperliquid') hlSymbols.push(sym);
      else yahooSymbols.push(inst.yahooSymbol || sym);
    }

    const unsubs: Array<() => void> = [];

    if (hlSymbols.length > 0) {
      const coinToSym = new Map<string, string[]>();
      for (const s of hlSymbols) {
        const inst = getInstrumentBySymbol(s);
        const coin = normalizeHyperliquidCoin(inst.coin || s);
        const arr = coinToSym.get(coin) || [];
        arr.push(s);
        coinToSym.set(coin, arr);
      }
      unsubs.push(
        hyperliquidProvider.subscribeAllMids((mids) => {
          let changed = false;
          for (const [coin, syms] of coinToSym.entries()) {
            const px = mids[coin];
            if (!px || px <= 0) continue;
            for (const sym of syms) {
              const prev = this.dailyQuotes.get(sym.toUpperCase());
              const prevClose = prev?.prevClose && prev.prevClose > 0 ? prev.prevClose : px;
              const change = px - prevClose;
              const changePercent = prevClose !== 0 ? (change / prevClose) * 100 : 0;
              this.setDailyQuote(sym, {
                symbol: sym,
                last: px,
                open: prev?.open || prevClose,
                high: Math.max(prev?.high || px, px),
                low: prev?.low && prev.low > 0 ? Math.min(prev.low, px) : px,
                prevClose,
                change,
                changePercent,
                volume: prev?.volume || 0,
                sparkline: prev?.sparkline || [],
                source: 'live',
                marketStatus: 'open',
              });
              changed = true;
            }
          }
          if (changed) onTick();
        })
      );
    }

    for (const sym of cbSymbols) {
      const inst = getInstrumentBySymbol(sym);
      unsubs.push(
        coinbaseProvider.subscribeTicker(inst.coin || sym, (snap) => {
          const change = snap.price - snap.open24h;
          const changePercent = snap.open24h !== 0 ? (change / snap.open24h) * 100 : 0;
          this.setDailyQuote(sym, {
            symbol: sym,
            last: snap.price,
            open: snap.open24h,
            high: snap.high24h,
            low: snap.low24h,
            prevClose: snap.open24h,
            change,
            changePercent,
            volume: snap.volume24h,
            sparkline: this.dailyQuotes.get(sym.toUpperCase())?.sparkline || [],
            source: 'live',
            marketStatus: 'open',
            lastMarketTime: snap.timeSec,
          });
          onTick();
        })
      );
    }

    if (yahooSymbols.length > 0) {
      const yahooToDisplay = new Map<string, string[]>();
      for (const s of clean) {
        const inst = getInstrumentBySymbol(s);
        if (this.resolveProviderId(inst) !== 'yahoo-finance') continue;
        const yKey = (inst.yahooSymbol || s).toUpperCase();
        const arr = yahooToDisplay.get(yKey) || [];
        arr.push(s);
        yahooToDisplay.set(yKey, arr);
      }

      const loadYahooQuotes = () => {
        void yahooProvider.fetchQuotes(yahooSymbols).then((quotes) => {
          if (!quotes.length) return;
          for (const q of quotes) {
            const key = (q.yahooSymbol || q.symbol || '').toUpperCase();
            const displaySyms = yahooToDisplay.get(key) || [q.symbol];
            for (const sym of displaySyms) {
              this.setDailyQuote(sym, {
                symbol: sym,
                last: q.last,
                open: q.open,
                high: q.high,
                low: q.low,
                prevClose: q.prevClose,
                change: q.change,
                changePercent: q.changePercent,
                volume: q.volume,
                sparkline: q.sparkline ?? this.dailyQuotes.get(sym.toUpperCase())?.sparkline ?? [],
                source: 'live',
                marketStatus: q.marketStatus,
                lastMarketTime: q.lastMarketTime,
              });
            }
          }
          onTick();
        });
      };

      loadYahooQuotes();
      const pollId = setInterval(loadYahooQuotes, 25_000);
      unsubs.push(() => clearInterval(pollId));

      for (const ySym of yahooSymbols.slice(0, 12)) {
        unsubs.push(
          yahooProvider.subscribeTicks(ySym, (tick) => {
            const displaySyms = yahooToDisplay.get(ySym.toUpperCase()) || [ySym];
            for (const sym of displaySyms) {
              const prev = this.dailyQuotes.get(sym.toUpperCase());
              const prevClose = prev?.prevClose && prev.prevClose > 0 ? prev.prevClose : tick.price;
              const change = tick.change ?? tick.price - prevClose;
              const changePercent =
                tick.changePercent ?? (prevClose !== 0 ? (change / prevClose) * 100 : 0);
              this.setDailyQuote(sym, {
                symbol: sym,
                last: tick.price,
                open: prev?.open || prevClose,
                high: Math.max(prev?.high || tick.price, tick.price),
                low: prev?.low && prev.low > 0 ? Math.min(prev.low, tick.price) : tick.price,
                prevClose,
                change,
                changePercent,
                volume: tick.dayVolume ?? prev?.volume ?? 0,
                sparkline: prev?.sparkline || [],
                source: 'live',
                marketStatus: 'open',
                lastMarketTime: tick.timeSec,
              });
            }
            onTick();
          })
        );
      }
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }
}

export const marketAdapter = new MarketAdapter();
