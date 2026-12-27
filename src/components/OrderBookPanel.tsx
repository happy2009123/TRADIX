import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, RefreshCw, X } from 'lucide-react';
import { formatPrice } from '../data/instruments';
import { marketAdapter } from '../data/marketAdapter';

interface OrderBookPanelProps {
  symbol: string;
  precision: number;
  tickSize: number;
  onClose: () => void;
  onPlacePaperTrade?: (params: {
    symbol: string;
    side: 'long' | 'short';
    notionalUsd: number;
    entryPrice: number;
    note?: string;
  }) => void;
}

interface BookLevel {
  price: number;
  size: number;
  total: number;
}

export const OrderBookPanel: React.FC<OrderBookPanelProps> = ({
  symbol,
  precision,
  tickSize,
  onClose,
  onPlacePaperTrade,
}) => {
  const [bids, setBids] = useState<BookLevel[]>([]);
  const [asks, setAsks] = useState<BookLevel[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<number>(Date.now());
  const [isCryptoL2, setIsCryptoL2] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;
    const cleanSym = symbol.replace(/-SPOT$/, '').toUpperCase();
    const isCb = symbol.endsWith('-SPOT') || symbol === 'BTC-USD' || symbol === 'ETH-USD';

    let backoffUntil = 0;
    const fetchBook = async () => {
      if (document.visibilityState === 'hidden' || Date.now() < backoffUntil) return;
      try {
        if (isCb || symbol.includes('-SPOT')) {
          setIsCryptoL2(true);
          const cbId = symbol.includes('-') ? symbol : `${cleanSym}-USD`;
          const res = await fetch(`https://api.exchange.coinbase.com/products/${cbId}/book?level=2`);
          if (res.status === 429) {
            backoffUntil = Date.now() + 15000;
            return;
          }
          if (!res.ok) throw new Error('Coinbase L2 book unavailable');
          const json = (await res.json()) as {
            bids?: [string, string, number][];
            asks?: [string, string, number][];
          };
          if (cancelled) return;
          const rawBids = (json.bids || []).slice(0, 15).map(([p, s]) => ({ price: Number(p), size: Number(s) }));
          const rawAsks = (json.asks || []).slice(0, 15).map(([p, s]) => ({ price: Number(p), size: Number(s) }));
          
          let cumBid = 0;
          const processedBids = rawBids.map((b) => {
            cumBid += b.size;
            return { ...b, total: cumBid };
          });
          let cumAsk = 0;
          const processedAsks = rawAsks.map((a) => {
            cumAsk += a.size;
            return { ...a, total: cumAsk };
          });
          setBids(processedBids);
          setAsks(processedAsks.reverse());
          setLoading(false);
          setLastUpdate(Date.now());
          setErrorMsg(null);
        } else {
          // Hyperliquid perpetual book
          setIsCryptoL2(true);
          const res = await fetch('https://api.hyperliquid.xyz/info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: 'l2Book', coin: cleanSym }),
          });
          if (res.status === 429) {
            backoffUntil = Date.now() + 15000;
            return;
          }
          if (!res.ok) throw new Error('Hyperliquid L2 book unavailable');
          const json = (await res.json()) as {
            levels?: [Array<{ px: string; sz: string; n: number }>, Array<{ px: string; sz: string; n: number }>];
          };
          if (cancelled) return;
          const rawBids = (json.levels?.[0] || []).slice(0, 15).map((l) => ({ price: Number(l.px), size: Number(l.sz) }));
          const rawAsks = (json.levels?.[1] || []).slice(0, 15).map((l) => ({ price: Number(l.px), size: Number(l.sz) }));

          let cumBid = 0;
          const processedBids = rawBids.map((b) => {
            cumBid += b.size;
            return { ...b, total: cumBid };
          });
          let cumAsk = 0;
          const processedAsks = rawAsks.map((a) => {
            cumAsk += a.size;
            return { ...a, total: cumAsk };
          });
          setBids(processedBids);
          setAsks(processedAsks);
          setLoading(false);
          setLastUpdate(Date.now());
          setErrorMsg(null);
        }
      } catch {
        if (cancelled) return;
        setIsCryptoL2(false);
        setLoading(false);
        setErrorMsg('Live L2 DOM order book is active for crypto perpetuals & spot pairs.');
      }
    };

    fetchBook();
    const timer = setInterval(fetchBook, 6000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [symbol]);

  const bestBid = bids[bids.length - 1]?.price || bids[0]?.price || 0;
  const bestAsk = asks[0]?.price || 0;
  const spread = bestAsk > 0 && bestBid > 0 ? bestAsk - bestBid : 0;
  const midPrice = bestAsk > 0 && bestBid > 0 ? (bestAsk + bestBid) / 2 : bestBid || bestAsk || 100;
  const maxBidTotal = bids[bids.length - 1]?.total || 1;
  const maxAskTotal = asks[asks.length - 1]?.total || 1;
  const maxTotal = Math.max(maxBidTotal, maxAskTotal, 1);

  return (
    <div
      className="meridian-floating-rail meridian-popover-enter absolute top-[112px] right-3.5 z-40 w-80 rounded-2xl flex flex-col overflow-hidden text-xs select-none"
      style={{
        color: 'var(--text-primary)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      role="region"
      aria-label={`${symbol} order book`}
    >
      <div
        className="flex items-center justify-between px-4 py-3 border-b"
        style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-bold tracking-tight truncate">{symbol}</span>
          <span
            className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
          >
            L2 DOM
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="meridian-btn-icon w-7 h-7"
          aria-label="Close Order Book"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Column Headers */}
      <div
        className="grid grid-cols-3 px-3 py-1.5 text-[11px] font-medium border-b"
        style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)', backgroundColor: 'var(--bg-sidebar)' }}
      >
        <span>Price</span>
        <span className="text-right">Size</span>
        <span className="text-right">Total</span>
      </div>

      {loading ? (
        <div className="p-3 flex flex-col gap-1.5" aria-busy="true" aria-label={`Loading L2 depth for ${symbol}`}>
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-5 rounded-sm opacity-45"
              style={{ backgroundColor: 'var(--bg-surface)' }}
            />
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-col max-h-48 overflow-y-auto font-mono-tabular">
            {asks.slice().reverse().map((ask, i) => {
              const pct = Math.min(100, (ask.total / maxTotal) * 100);
              return (
                <button
                  key={`ask-${i}`}
                  type="button"
                  onClick={() =>
                    onPlacePaperTrade?.({
                      symbol,
                      side: 'short',
                      notionalUsd: 1000,
                      entryPrice: ask.price,
                      note: 'DOM limit short',
                    })
                  }
                  className="relative grid grid-cols-3 items-center px-3 py-1 text-left cursor-pointer hover:bg-[var(--bearish-soft)] transition-colors"
                >
                  <div
                    className="absolute right-0 top-0 bottom-0 opacity-18 pointer-events-none"
                    style={{ width: `${pct}%`, backgroundColor: 'var(--bearish)' }}
                  />
                  <span className="z-10 font-medium" style={{ color: 'var(--bearish)' }}>
                    {formatPrice(ask.price, precision)}
                  </span>
                  <span className="z-10 text-right" style={{ color: 'var(--text-secondary)' }}>
                    {ask.size.toFixed(4)}
                  </span>
                  <span className="z-10 text-right text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {ask.total.toFixed(2)}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            className="flex items-center justify-between px-3 py-2 border-y font-mono-tabular text-[11px] font-medium"
            style={{
              backgroundColor: 'var(--bg-sidebar)',
              borderColor: 'var(--border-color)',
            }}
          >
            <div className="flex items-center gap-1.5">
              <span style={{ color: 'var(--text-muted)' }}>Spread</span>
              <span style={{ color: 'var(--text-primary)' }}>
                {spread > 0 ? formatPrice(spread, precision) : '0.00'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span style={{ color: 'var(--text-muted)' }}>Mid</span>
              <span className="font-semibold" style={{ color: 'var(--accent-primary)' }}>
                {formatPrice(midPrice, precision)}
              </span>
            </div>
          </div>

          <div className="flex flex-col max-h-48 overflow-y-auto font-mono-tabular">
            {bids.map((bid, i) => {
              const pct = Math.min(100, (bid.total / maxTotal) * 100);
              return (
                <button
                  key={`bid-${i}`}
                  type="button"
                  onClick={() =>
                    onPlacePaperTrade?.({
                      symbol,
                      side: 'long',
                      notionalUsd: 1000,
                      entryPrice: bid.price,
                      note: 'DOM limit long',
                    })
                  }
                  className="relative grid grid-cols-3 items-center px-3 py-1 text-left cursor-pointer hover:bg-[var(--bullish-soft)] transition-colors"
                >
                  <div
                    className="absolute right-0 top-0 bottom-0 opacity-18 pointer-events-none"
                    style={{ width: `${pct}%`, backgroundColor: 'var(--bullish)' }}
                  />
                  <span className="z-10 font-medium" style={{ color: 'var(--bullish)' }}>
                    {formatPrice(bid.price, precision)}
                  </span>
                  <span className="z-10 text-right" style={{ color: 'var(--text-secondary)' }}>
                    {bid.size.toFixed(4)}
                  </span>
                  <span className="z-10 text-right text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {bid.total.toFixed(2)}
                  </span>
                </button>
              );
            })}
          </div>

          {errorMsg && (
            <div
              className="px-3 py-2 text-[11px] border-t text-center"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
            >
              {errorMsg}
            </div>
          )}
        </>
      )}
    </div>
  );
};
