import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  FolderPlus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { DataSourceMode, InstrumentQuote, OHLCVBar, WatchlistGroup } from '../types/market';
import {
  ASSET_CLASS_LABELS,
  formatCompactVolume,
  formatPrice,
  getInstrumentBySymbol,
} from '../data/instruments';
import { marketAdapter } from '../data/marketAdapter';

interface RightWatchlistSidebarProps {
  watchlists: WatchlistGroup[];
  activeWatchlistId: string;
  activeSymbol: string;
  activeBars: OHLCVBar[];
  activeSource: DataSourceMode;
  onSelectWatchlist: (id: string) => void;
  onCreateWatchlist: (name: string) => void;
  onDeleteWatchlist: (id: string) => void;
  onSelectSymbol: (symbol: string) => void;
  onAddSymbolToWatchlist: (symbol: string) => void;
  onRemoveSymbolFromWatchlist: (symbol: string) => void;
  onReorderWatchlistSymbols: (symbols: string[]) => void;
  onOpenSymbolSearch: () => void;
  topOffsetClass?: string;
}

const MiniSparkline: React.FC<{ values: number[]; positive: boolean }> = React.memo(({
  values,
  positive,
}) => {
  if (values.length < 2) return <div className="w-12 h-5" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 48;
  const h = 18;
  const points = values
    .map((v, idx) => {
      const x = (idx / (values.length - 1)) * w;
      const y = h - ((v - min) / span) * (h - 2) - 1;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0" aria-hidden="true">
      <polyline
        fill="none"
        stroke={positive ? 'var(--bullish)' : 'var(--bearish)'}
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
});

const RightWatchlistSidebarInner: React.FC<RightWatchlistSidebarProps> = ({
  watchlists,
  activeWatchlistId,
  activeSymbol,
  activeBars,
  activeSource,
  onSelectWatchlist,
  onCreateWatchlist,
  onDeleteWatchlist,
  onSelectSymbol,
  onAddSymbolToWatchlist,
  onRemoveSymbolFromWatchlist,
  onReorderWatchlistSymbols,
  topOffsetClass = 'mt-1.5',
}) => {
  const [filterText, setFilterText] = useState('');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddQuery, setQuickAddQuery] = useState('');
  const [newListMode, setNewListMode] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [sortMode, setSortMode] = useState<'custom' | 'gainers' | 'losers' | 'volatility'>('custom');
  const [marketTick, setMarketTick] = useState(0);

  const activeWatchlist = useMemo(
    () => watchlists.find((w) => w.id === activeWatchlistId) || watchlists[0],
    [watchlists, activeWatchlistId]
  );

  useEffect(() => {
    const unsubPrices = marketAdapter.subscribeWatchlistPrices(
      () => {
        setMarketTick((t) => t + 1);
      },
      activeWatchlist.symbols
    );
    const unsubUniverse = marketAdapter.onUniverseUpdate(() => {
      setMarketTick((t) => t + 1);
    });
    return () => {
      unsubPrices();
      unsubUniverse();
    };
  }, [activeWatchlist.symbols]);

  const quotesBySymbol = useMemo(() => {
    const map: Record<string, InstrumentQuote> = {};
    for (const sym of activeWatchlist.symbols) {
      if (sym === activeSymbol && activeBars.length > 0) {
        map[sym] = marketAdapter.getQuoteFromBars(sym, activeBars, activeSource);
      } else {
        map[sym] = marketAdapter.getDailyQuote(sym);
      }
    }
    return map;
  }, [activeWatchlist.symbols, activeSymbol, activeBars, activeSource, marketTick]);

  const filteredSymbols = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = !q
      ? [...activeWatchlist.symbols]
      : activeWatchlist.symbols.filter((sym) => {
          const inst = getInstrumentBySymbol(sym);
          return sym.toLowerCase().includes(q) || inst.name.toLowerCase().includes(q);
        });
    if (sortMode === 'gainers') {
      list.sort(
        (a, b) => (quotesBySymbol[b]?.changePercent ?? 0) - (quotesBySymbol[a]?.changePercent ?? 0)
      );
    } else if (sortMode === 'losers') {
      list.sort(
        (a, b) => (quotesBySymbol[a]?.changePercent ?? 0) - (quotesBySymbol[b]?.changePercent ?? 0)
      );
    } else if (sortMode === 'volatility') {
      list.sort((a, b) => {
        const qa = quotesBySymbol[a];
        const qb = quotesBySymbol[b];
        const va = qa && qa.last > 0 ? ((qa.high - qa.low) / qa.last) * 100 : 0;
        const vb = qb && qb.last > 0 ? ((qb.high - qb.low) / qb.last) * 100 : 0;
        return vb - va;
      });
    }
    return list;
  }, [activeWatchlist.symbols, filterText, sortMode, quotesBySymbol]);

  const addSearchResults = useMemo(() => {
    if (!quickAddOpen) return [];
    return marketAdapter
      .searchConnectedInstruments(quickAddQuery)
      .filter((inst) => !activeWatchlist.symbols.includes(inst.symbol))
      .slice(0, 8);
  }, [quickAddOpen, quickAddQuery, activeWatchlist.symbols, marketTick]);

  const activeInstrument = useMemo(
    () => getInstrumentBySymbol(activeSymbol),
    [activeSymbol, marketTick]
  );
  const activeQuote = useMemo(() => {
    if (activeBars.length > 0) {
      return marketAdapter.getQuoteFromBars(activeSymbol, activeBars, activeSource);
    }
    return marketAdapter.getDailyQuote(activeSymbol);
  }, [activeSymbol, activeBars, activeSource, marketTick]);

  const moveSymbol = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= activeWatchlist.symbols.length) return;
    const next = [...activeWatchlist.symbols];
    const [removed] = next.splice(index, 1);
    next.splice(target, 0, removed);
    onReorderWatchlistSymbols(next);
  };

  const handleDrop = (dropIdx: number) => {
    if (dragIdx === null || dragIdx === dropIdx) {
      setDragIdx(null);
      return;
    }
    const next = [...activeWatchlist.symbols];
    const [moved] = next.splice(dragIdx, 1);
    next.splice(dropIdx, 0, moved);
    onReorderWatchlistSymbols(next);
    setDragIdx(null);
  };

  const activePositive = activeQuote.change >= 0;

  return (
    <aside
      className={`meridian-capsule meridian-popover-enter hidden md:flex flex-col w-72 mr-3.5 mb-1.5 ${topOffsetClass} rounded-[22px] shrink-0 select-none overflow-hidden`}
      aria-label="Watchlist and symbol details"
    >
      {/* Watchlist Selector Header */}
      <div
        className="flex items-center justify-between gap-2 px-3 py-2 border-b"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <div className="relative flex-1 min-w-0">
          <select
            value={activeWatchlist.id}
            onChange={(e) => onSelectWatchlist(e.target.value)}
            className="w-full appearance-none bg-transparent pr-6 text-xs font-semibold focus:outline-none cursor-pointer truncate"
            style={{ color: 'var(--text-primary)' }}
            aria-label="Select watchlist"
          >
            {watchlists.map((wl) => (
              <option
                key={wl.id}
                value={wl.id}
                style={{ backgroundColor: 'var(--bg-panel)', color: 'var(--text-primary)' }}
              >
                {wl.name} ({wl.symbols.length})
              </option>
            ))}
          </select>
          <ChevronDown
            className="w-3.5 h-3.5 absolute right-0.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--text-secondary)' }}
          />
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setQuickAddOpen((v) => !v);
              setNewListMode(false);
            }}
            className="meridian-btn-icon w-7 h-7"
            style={{
              backgroundColor: quickAddOpen ? 'var(--accent-soft)' : undefined,
              color: quickAddOpen ? 'var(--accent-primary)' : undefined,
            }}
            title="Add symbol to watchlist"
            aria-label="Add symbol to watchlist"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setNewListMode((v) => !v);
              setQuickAddOpen(false);
            }}
            className="meridian-btn-icon w-7 h-7"
            style={{
              backgroundColor: newListMode ? 'var(--accent-soft)' : undefined,
              color: newListMode ? 'var(--accent-primary)' : undefined,
            }}
            title="New watchlist"
            aria-label="Create new watchlist"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
          {watchlists.length > 1 && (
            <button
              type="button"
              onClick={() => onDeleteWatchlist(activeWatchlist.id)}
              className="meridian-btn-icon w-7 h-7 hover:!text-[var(--bearish)]"
              title="Delete current watchlist"
              aria-label="Delete current watchlist"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Create New Watchlist Inline Form */}
      {newListMode && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (newListName.trim()) {
              onCreateWatchlist(newListName.trim());
              setNewListName('');
              setNewListMode(false);
            }
          }}
          className="flex items-center gap-1.5 px-3 py-2 border-b"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-panel)' }}
        >
          <input
            type="text"
            value={newListName}
            onChange={(e) => setNewListName(e.target.value)}
            placeholder="Watchlist name..."
            className="flex-1 min-w-0 h-7 px-2 text-xs rounded border focus:outline-none"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary)',
            }}
            autoFocus
          />
          <button
            type="submit"
            className="meridian-btn-primary h-7 px-3 rounded-full text-xs font-semibold shrink-0"
          >
            Add
          </button>
        </form>
      )}

      {/* Quick Add Symbol Drawer */}
      {quickAddOpen && (
        <div
          className="p-2 border-b"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-panel)' }}
        >
          <div className="flex items-center gap-1.5 mb-1.5">
            <input
              type="text"
              value={quickAddQuery}
              onChange={(e) => setQuickAddQuery(e.target.value)}
              placeholder="Search symbol to add..."
              className="flex-1 min-w-0 h-7 px-2 text-xs rounded border focus:outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
              autoFocus
            />
            <button
              type="button"
              onClick={() => setQuickAddOpen(false)}
              className="p-1 rounded hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="max-h-36 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-color)' }}>
            {addSearchResults.length === 0 ? (
              <p className="text-[11px] py-2 text-center" style={{ color: 'var(--text-muted)' }}>
                No matching symbols left to add.
              </p>
            ) : (
              addSearchResults.map((inst) => (
                <button
                  key={inst.symbol}
                  type="button"
                  onClick={() => {
                    onAddSymbolToWatchlist(inst.symbol);
                    setQuickAddQuery('');
                  }}
                  className="w-full flex items-center justify-between px-1.5 py-1.5 text-left text-xs hover:bg-[var(--bg-surface-hover)] transition-colors"
                >
                  <div className="min-w-0">
                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {inst.symbol}
                    </span>
                    <span className="ml-1.5 text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                      {inst.exchange}
                    </span>
                  </div>
                  <Plus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Filter Watchlist Input */}
      <div className="px-3 py-1.5 border-b" style={{ borderColor: 'var(--border-color)' }}>
        <div
          className="flex items-center gap-1.5 h-7 px-2 rounded border"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-color)',
          }}
        >
          <Search className="w-3 h-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter watchlist..."
            className="w-full bg-transparent text-xs focus:outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        {/* Momentum Scanner Sort Tabs */}
        <div className="grid grid-cols-4 gap-1 mt-1.5">
          {([
            { id: 'custom', label: 'Custom' },
            { id: 'gainers', label: 'Gainers' },
            { id: 'losers', label: 'Losers' },
            { id: 'volatility', label: 'Volatile' },
          ] as const).map((mode) => {
            const active = sortMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setSortMode(mode.id)}
                className={`meridian-pressable h-6 rounded-full text-[10px] font-medium whitespace-nowrap ${
                  active ? 'meridian-pill-active font-semibold' : 'hover:bg-[var(--bg-surface-hover)]'
                }`}
                style={
                  !active
                    ? {
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-secondary)',
                      }
                    : undefined
                }
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Column Headers */}
      <div
        className="grid grid-cols-[1fr_48px_72px] gap-1 px-3 py-1.5 text-[11px] font-medium border-b"
        style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
      >
        <span>Symbol</span>
        <span className="text-center">Trend</span>
        <span className="text-right">Last / Chg</span>
      </div>

      {/* Watchlist Symbol Rows */}
      <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-color)' }}>
        {filteredSymbols.length === 0 ? (
          <div className="p-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
            No symbols match "{filterText}".
          </div>
        ) : (
          filteredSymbols.map((sym, idx) => {
            const inst = getInstrumentBySymbol(sym);
            const q = quotesBySymbol[sym];
            const isSelected = sym === activeSymbol;
            const positive = q.change >= 0;

            const hasPrice = q.last > 0;
            const rangePct = hasPrice ? ((q.high - q.low) / q.last) * 100 : 0;
            const isClosed = q.marketStatus === 'closed';
            const cryptoTag =
              inst.assetClass === 'crypto'
                ? inst.providerId === 'coinbase-spot' || inst.exchange === 'COINBASE'
                  ? 'SPOT'
                  : 'PERP'
                : null;

            return (
              <div
                key={sym}
                draggable={!filterText && sortMode === 'custom'}
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(idx)}
                onClick={() => onSelectSymbol(sym)}
                className="group relative grid grid-cols-[1fr_48px_72px] items-center gap-1 px-3 py-2 cursor-pointer transition-colors hover:bg-[var(--bg-surface-hover)]"
                style={{
                  backgroundColor: isSelected ? 'var(--accent-soft)' : undefined,
                }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="text-xs font-semibold truncate"
                      style={{
                        color: isSelected ? 'var(--accent-primary)' : 'var(--text-primary)',
                      }}
                    >
                      {sym}
                    </span>
                    {cryptoTag && (
                      <span
                        className="text-[10px] font-medium px-1 rounded"
                        style={{
                          backgroundColor: 'var(--bg-surface-active)',
                          color: 'var(--text-muted)',
                        }}
                      >
                        {cryptoTag}
                      </span>
                    )}
                    {isClosed && (
                      <span
                        className="text-[10px] font-medium px-1 rounded"
                        style={{
                          backgroundColor: 'var(--bg-surface-active)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        Closed
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] truncate flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                    {sortMode === 'volatility' && hasPrice ? (
                      <>
                        <span>Range {rangePct.toFixed(2)}%</span>
                        <span>{inst.exchange}</span>
                      </>
                    ) : (
                      <>
                        <span>{inst.exchange}</span>
                        <span>{ASSET_CLASS_LABELS[inst.assetClass]}</span>
                      </>
                    )}
                  </div>
                </div>

                <MiniSparkline values={q.sparkline} positive={positive} />

                <div className="text-right font-mono-tabular">
                  <div className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                    {hasPrice ? formatPrice(q.last, inst.precision) : '—'}
                  </div>
                  <div
                    className="text-[10px] font-medium"
                    style={{
                      color: !hasPrice
                        ? 'var(--text-muted)'
                        : positive
                          ? 'var(--bullish)'
                          : 'var(--bearish)',
                    }}
                  >
                    {hasPrice ? `${positive ? '+' : ''}${q.changePercent.toFixed(2)}%` : '—'}
                  </div>
                </div>

                {/* Hover reorder / remove actions */}
                {!filterText && sortMode === 'custom' && (
                  <div
                    className="hidden group-hover:flex items-center gap-0.5 absolute right-1.5 top-1 px-1 py-0.5 rounded border shadow-sm"
                    style={{
                      backgroundColor: 'var(--bg-panel)',
                      borderColor: 'var(--border-color)',
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => moveSymbol(idx, -1)}
                      disabled={idx === 0}
                      className="p-0.5 disabled:opacity-30 hover:text-[var(--text-primary)]"
                      style={{ color: 'var(--text-secondary)' }}
                      title="Move up"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveSymbol(idx, 1)}
                      disabled={idx === activeWatchlist.symbols.length - 1}
                      className="p-0.5 disabled:opacity-30 hover:text-[var(--text-primary)]"
                      style={{ color: 'var(--text-secondary)' }}
                      title="Move down"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveSymbolFromWatchlist(sym)}
                      className="p-0.5 hover:text-[var(--bearish)]"
                      style={{ color: 'var(--text-secondary)' }}
                      title="Remove from watchlist"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Selected Symbol Details Panel */}
      <div
        className="border-t p-3 shrink-0"
        style={{
          borderColor: 'var(--border-color)',
          backgroundColor: 'var(--bg-panel)',
        }}
      >
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                {activeInstrument.symbol}
              </span>
              <span className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                {activeInstrument.exchange}
              </span>
            </div>
            <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {activeInstrument.name}
            </div>
          </div>
          <span className="text-[11px] font-medium shrink-0" style={{ color: 'var(--text-muted)' }}>
            {activeInstrument.currency}
          </span>
        </div>

        <div className="flex items-baseline gap-2 mb-2.5 font-mono-tabular">
          <span className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
            {formatPrice(activeQuote.last, activeInstrument.precision)}
          </span>
          <span
            className="text-xs font-semibold"
            style={{ color: activePositive ? 'var(--bullish)' : 'var(--bearish)' }}
          >
            {activePositive ? '+' : ''}
            {formatPrice(activeQuote.change, activeInstrument.precision)} ({activePositive ? '+' : ''}
            {activeQuote.changePercent.toFixed(2)}%)
          </span>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-muted)' }}>Open</span>
            <span className="font-mono-tabular" style={{ color: 'var(--text-primary)' }}>
              {formatPrice(activeQuote.open, activeInstrument.precision)}
            </span>
          </div>
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-muted)' }}>Prev Close</span>
            <span className="font-mono-tabular" style={{ color: 'var(--text-primary)' }}>
              {formatPrice(activeQuote.prevClose, activeInstrument.precision)}
            </span>
          </div>
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-muted)' }}>Range High</span>
            <span className="font-mono-tabular" style={{ color: 'var(--text-primary)' }}>
              {formatPrice(activeQuote.high, activeInstrument.precision)}
            </span>
          </div>
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-muted)' }}>Range Low</span>
            <span className="font-mono-tabular" style={{ color: 'var(--text-primary)' }}>
              {formatPrice(activeQuote.low, activeInstrument.precision)}
            </span>
          </div>
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-muted)' }}>Volume</span>
            <span className="font-mono-tabular" style={{ color: 'var(--text-primary)' }}>
              {formatCompactVolume(activeQuote.volume)}
            </span>
          </div>
          <div className="flex justify-between">
            <span style={{ color: 'var(--text-muted)' }}>Source</span>
            <span
              className="font-medium"
              style={{
                color: activeQuote.source === 'live' ? 'var(--bullish)' : 'var(--text-primary)',
              }}
            >
              {activeQuote.source === 'live' ? 'Live' : 'Historical'}
            </span>
          </div>
          {activeInstrument.fundingRate !== undefined && (
            <div className="flex justify-between">
              <span style={{ color: 'var(--text-muted)' }}>Funding (1h)</span>
              <span className="font-mono-tabular" style={{ color: 'var(--text-primary)' }}>
                {(activeInstrument.fundingRate * 100).toFixed(4)}%
              </span>
            </div>
          )}
          {activeInstrument.maxLeverage !== undefined && (
            <div className="flex justify-between">
              <span style={{ color: 'var(--text-muted)' }}>Max Leverage</span>
              <span className="font-mono-tabular" style={{ color: 'var(--text-primary)' }}>
                {activeInstrument.maxLeverage}x
              </span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};

export const RightWatchlistSidebar = React.memo(RightWatchlistSidebarInner);
