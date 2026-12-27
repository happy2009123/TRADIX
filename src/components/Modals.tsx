import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Cloud,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  GitCompare,
  Layers,
  LogOut,
  Monitor,
  Plus,
  Search,
  Smartphone,
  Tablet,
  Trash2,
  Type as TypeIcon,
  Upload,
  User as UserIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { isAlertSoundEnabled, setAlertSoundEnabled } from '../utils/alertAudio';
import {
  firebaseProjectId,
  getAuthProviderKind,
  type User as FirebaseUser,
} from '../firebase';
import type { UserSessionRecord } from '../utils/cloudSync';
import {
  AssetClass,
  ChartPaneState,
  ChartTemplate,
  CompareSymbolConfig,
  ConnectionStatus,
  IndicatorConfig,
  PriceAlert,
  SavedWorkspaceLayout,
  UserProfilePrefs,
} from '../types/market';
import {
  ASSET_CLASS_LABELS,
  formatCompactVolume,
  formatPrice,
  getInstrumentBySymbol,
} from '../data/instruments';
import { marketAdapter } from '../data/marketAdapter';
import {
  createIndicatorInstance,
  INDICATOR_CATALOG,
} from '../utils/indicators';
import { INDICATOR_DEFAULT_PALETTE } from '../theme/themePresets';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';
export { SettingsModal } from './SettingsModal';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  onClose: () => void;
  widthClass?: string;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({
  title,
  subtitle,
  icon,
  onClose,
  widthClass = 'max-w-2xl',
  children,
}) => {
  const mountedAtRef = useRef<number>(Date.now());
  const swipe = useSwipeDownToClose({ onClose });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && Date.now() - mountedAtRef.current > 80) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        ref={swipe.panelRef}
        className={`meridian-modal-enter w-full ${widthClass} max-h-[92dvh] sm:max-h-[86vh] flex flex-col rounded-2xl border overflow-hidden`}
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-modal)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          {...swipe.swipeHandlers}
          className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 sm:py-3.5 border-b shrink-0 touch-none cursor-grab active:cursor-grabbing select-none"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {icon && (
              <span className="shrink-0" style={{ color: 'var(--text-secondary)' }}>
                {icon}
              </span>
            )}
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold leading-tight truncate">{title}</h2>
              {subtitle && (
                <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="meridian-btn-icon w-8 h-8 shrink-0"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-5">{children}</div>
      </div>
    </div>
  );
};

// 1. Symbol Search Modal
interface SymbolSearchModalProps {
  activeSymbol: string;
  watchlistSymbols: string[];
  initialQuery?: string;
  onSelectSymbol: (symbol: string) => void;
  onAddToWatchlist: (symbol: string) => void;
  onClose: () => void;
}

export const SymbolSearchModal: React.FC<SymbolSearchModalProps> = ({
  activeSymbol,
  watchlistSymbols,
  initialQuery = '',
  onSelectSymbol,
  onAddToWatchlist,
  onClose,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [assetFilter, setAssetFilter] = useState<AssetClass | 'all'>('all');
  const [universeTick, setUniverseTick] = useState(0);
  const [remoteResults, setRemoteResults] = useState<ReturnType<typeof marketAdapter.searchConnectedInstruments> | null>(null);
  const [searchingRemote, setSearchingRemote] = useState(false);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    const len = el.value.length;
    try {
      el.setSelectionRange(len, len);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void marketAdapter.ensureProviderInstruments();
    return marketAdapter.onUniverseUpdate(() => setUniverseTick((t) => t + 1));
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q || assetFilter === 'crypto') {
      setRemoteResults(null);
      setSearchingRemote(false);
      return;
    }
    let cancelled = false;
    setSearchingRemote(true);
    const timer = window.setTimeout(() => {
      marketAdapter
        .searchGlobalInstruments(q, assetFilter)
        .then((list) => {
          if (!cancelled) {
            setRemoteResults(list);
            setSearchingRemote(false);
          }
        })
        .catch(() => {
          if (!cancelled) setSearchingRemote(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, assetFilter]);

  const localResults = useMemo(
    () => marketAdapter.searchConnectedInstruments(query, assetFilter),
    [query, assetFilter, universeTick]
  );

  const watchlistUpperSet = useMemo(
    () => new Set(watchlistSymbols.map((s) => s.toUpperCase())),
    [watchlistSymbols]
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const seen = new Set<string>();
    const combined: typeof localResults = [];
    for (const item of [...localResults, ...(remoteResults ?? [])]) {
      const key = item.symbol.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(item);
    }

    const scoreItem = (inst: (typeof localResults)[number]): number => {
      const upper = inst.symbol.toUpperCase();
      const isWatched = watchlistUpperSet.has(upper);
      const isActive = upper === activeSymbol.toUpperCase();

      if (!q) {
        if (isActive) return 2000;
        if (isWatched) return 1000;
        return 0;
      }

      const sym = inst.symbol.toLowerCase();
      const base = sym.replace(/[-/_=].*$/, '');
      const name = inst.name.toLowerCase();
      let score = 0;

      if (sym === q) score = 1000;
      else if (base === q) score = 920;
      else if (sym.startsWith(q)) score = 780 - Math.min(80, sym.length - q.length);
      else if (name.startsWith(q)) score = 640;
      else if (name.includes(` ${q}`)) score = 580;
      else if (sym.includes(q)) score = 460;
      else if (name.includes(q)) score = 340;
      else score = 180;

      if (isWatched) score += 90;
      if (isActive) score += 25;
      return score;
    };

    return combined
      .map((inst, idx) => ({ inst, score: scoreItem(inst), idx }))
      .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
      .map((entry) => entry.inst);
  }, [localResults, remoteResults, query, watchlistUpperSet, activeSymbol]);

  return (
    <ModalShell
      title="Symbol Search"
      subtitle="Jump directly to any crypto, equity, FX, index, or commodity ticker"
      icon={<Search className="w-4 h-4" />}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        <div
          className="flex items-center gap-2.5 h-10 px-3.5 rounded-xl border transition-colors focus-within:border-[var(--accent-primary)]"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (assetFilter !== 'all') setAssetFilter('all');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results.length > 0) {
                e.preventDefault();
                onSelectSymbol(results[0].symbol);
                onClose();
              }
            }}
            placeholder="Start typing AAPL, BTC, EURUSD, GOLD, NIFTY..."
            className="w-full bg-transparent text-sm focus:outline-none"
            autoFocus
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="meridian-btn-icon w-6 h-6 shrink-0"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          {searchingRemote && (
            <span className="text-[10px] font-medium shrink-0" style={{ color: 'var(--accent-primary)' }}>
              Searching...
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(['all', 'stocks', 'crypto', 'forex', 'indices', 'commodities'] as const).map((cat) => {
            const active = assetFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setAssetFilter(cat)}
                className={`meridian-pressable h-7 px-3 rounded-full text-xs font-medium shrink-0 whitespace-nowrap ${
                  active ? 'meridian-pill-active font-semibold' : 'hover:bg-[var(--bg-surface-hover)]'
                }`}
                style={!active ? { color: 'var(--text-secondary)' } : undefined}
              >
                {cat === 'all' ? 'All Markets' : ASSET_CLASS_LABELS[cat]}
              </button>
            );
          })}
        </div>

        <div
          className="divide-y border rounded-xl max-h-80 overflow-y-auto overflow-hidden"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
        >
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              No instruments match &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.map((inst) => {
              const quote = marketAdapter.getDailyQuote(inst.symbol);
              const inWatchlist = watchlistSymbols.includes(inst.symbol);
              const isSelected = inst.symbol === activeSymbol;
              const positive = quote.change >= 0;

              return (
                <div
                  key={`${inst.symbol}-${inst.assetClass}`}
                  onClick={() => {
                    onSelectSymbol(inst.symbol);
                    onClose();
                  }}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer hover:bg-[var(--bg-surface-hover)] transition-colors"
                  style={{
                    backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                    borderColor: 'var(--border-color)',
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className="text-xs font-bold"
                        style={{ color: isSelected ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                      >
                        {inst.symbol}
                      </span>
                      <span className="text-xs truncate" style={{ color: 'var(--text-secondary)' }}>
                        {inst.name}
                      </span>
                      {inst.maxLeverage ? (
                        <span
                          className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-full"
                          style={{ backgroundColor: 'var(--bg-panel)', color: 'var(--text-muted)' }}
                        >
                          {inst.maxLeverage}x
                        </span>
                      ) : null}
                    </div>
                    <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {ASSET_CLASS_LABELS[inst.assetClass]} · {inst.exchange} · {inst.currency}
                      {inst.dayVolume24h ? ` · 24h Vol $${formatCompactVolume(inst.dayVolume24h)}` : ''}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right font-mono-tabular">
                      <div className="text-xs font-semibold">
                        {quote.last > 0 ? formatPrice(quote.last, inst.precision) : '—'}
                      </div>
                      <div
                        className="text-[11px] font-medium"
                        style={{
                          color:
                            quote.last <= 0
                              ? 'var(--text-muted)'
                              : positive
                                ? 'var(--bullish)'
                                : 'var(--bearish)',
                        }}
                      >
                        {quote.last > 0
                          ? `${positive ? '+' : ''}${quote.changePercent.toFixed(2)}%`
                          : '—'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddToWatchlist(inst.symbol);
                      }}
                      disabled={inWatchlist}
                      className={`h-7 px-3 rounded-full text-[11px] font-semibold disabled:opacity-45 shrink-0 ${
                        inWatchlist ? 'meridian-btn-secondary' : 'meridian-btn-soft'
                      }`}
                    >
                      {inWatchlist ? 'Watchlisted' : '+ Watchlist'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </ModalShell>
  );
};

// 2. Indicator Library Modal
interface IndicatorModalProps {
  activeIndicators: IndicatorConfig[];
  onAddIndicator: (ind: IndicatorConfig) => void;
  onUpdateIndicator: (uid: string, patch: Partial<IndicatorConfig>) => void;
  onRemoveIndicator: (uid: string) => void;
  onOpenScriptEditor?: () => void;
  onClose: () => void;
}

export const IndicatorModal: React.FC<IndicatorModalProps> = ({
  activeIndicators,
  onAddIndicator,
  onUpdateIndicator,
  onRemoveIndicator,
  onOpenScriptEditor,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'library' | 'active'>('library');
  const [catFilter, setCatFilter] = useState<'all' | 'overlay' | 'oscillator'>('all');

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INDICATOR_CATALOG.filter((item) => {
      if (catFilter !== 'all' && item.category !== catFilter) return false;
      if (!q) return true;
      return (
        item.shortName.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [query, catFilter]);

  return (
    <ModalShell
      title="Technical Indicators"
      subtitle="Add price overlays and oscillator studies or customize active inputs"
      icon={<Activity className="w-4 h-4" />}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3.5">
        <div
          className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`meridian-pressable h-8 px-3.5 rounded-full text-xs font-medium ${
                tab === 'library' ? 'meridian-pill-active font-semibold' : 'hover:bg-[var(--bg-surface-hover)]'
              }`}
              style={tab !== 'library' ? { color: 'var(--text-secondary)' } : undefined}
            >
              Library ({INDICATOR_CATALOG.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('active')}
              className={`meridian-pressable h-8 px-3.5 rounded-full text-xs font-medium ${
                tab === 'active' ? 'meridian-pill-active font-semibold' : 'hover:bg-[var(--bg-surface-hover)]'
              }`}
              style={tab !== 'active' ? { color: 'var(--text-secondary)' } : undefined}
            >
              Applied ({activeIndicators.length})
            </button>
          </div>
          {onOpenScriptEditor && (
            <button
              type="button"
              onClick={onOpenScriptEditor}
              className="meridian-btn-soft flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-semibold shrink-0"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>MeridianScript</span>
            </button>
          )}
        </div>

        {tab === 'library' ? (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div
                className="flex-1 flex items-center gap-2 h-9 px-3 rounded-xl border focus-within:border-[var(--accent-primary)] transition-colors"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
              >
                <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search SMA, EMA, RSI, MACD, Bollinger, VWAP, Supertrend..."
                  className="w-full bg-transparent text-xs focus:outline-none"
                  autoFocus
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="meridian-btn-icon w-5 h-5"
                    aria-label="Clear indicator search"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'overlay', label: 'Overlays' },
                    { id: 'oscillator', label: 'Sub-panes' },
                  ] as const
                ).map((c) => {
                  const active = catFilter === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCatFilter(c.id)}
                      className={`meridian-pressable h-8 px-2.5 rounded-full text-[11px] font-medium ${
                        active ? 'meridian-pill-active font-semibold' : 'hover:bg-[var(--bg-surface-hover)]'
                      }`}
                      style={!active ? { color: 'var(--text-secondary)' } : undefined}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              className="divide-y border rounded-xl max-h-80 overflow-y-auto overflow-hidden"
              style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
            >
              {filteredCatalog.length === 0 ? (
                <div className="py-10 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  No indicators match &ldquo;{query}&rdquo;.
                </div>
              ) : (
                filteredCatalog.map((item) => {
                  const count = activeIndicators.filter((a) => a.id === item.id).length;
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-[var(--bg-surface-hover)] transition-colors"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold">{item.shortName}</span>
                          <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                            {item.name}
                          </span>
                          <span
                            className="text-[10px] font-medium px-2 py-0.5 rounded-full"
                            style={{
                              backgroundColor: 'var(--bg-panel)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {item.category === 'overlay' ? 'Overlay' : 'Sub-pane'}
                          </span>
                        </div>
                        <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                          {item.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const color =
                            INDICATOR_DEFAULT_PALETTE[
                              activeIndicators.length % INDICATOR_DEFAULT_PALETTE.length
                            ];
                          onAddIndicator(
                            createIndicatorInstance(
                              item.id,
                              item.id === 'supertrend' || item.id === 'volume' ? undefined : color
                            )
                          );
                        }}
                        className="meridian-btn-primary h-7 px-3 rounded-full text-[11px] font-semibold shrink-0 flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add{count > 0 ? ` (${count})` : ''}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-col gap-2.5 max-h-80 overflow-y-auto pr-0.5">
            {activeIndicators.length === 0 ? (
              <div
                className="py-10 text-center text-xs rounded-xl border border-dashed"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
              >
                No active indicators on this chart. Switch to Library to add studies.
              </div>
            ) : (
              activeIndicators.map((ind) => {
                const schema = INDICATOR_CATALOG.find((c) => c.id === ind.id);
                return (
                  <div
                    key={ind.uid}
                    className="p-3.5 rounded-xl border flex flex-col gap-2.5"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="color"
                          value={ind.color}
                          onChange={(e) => onUpdateIndicator(ind.uid, { color: e.target.value })}
                          className="w-6 h-6 rounded-lg cursor-pointer border bg-transparent p-0 shrink-0"
                          style={{ borderColor: 'var(--border-color)' }}
                        />
                        <span className="text-xs font-semibold truncate">{ind.name}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateIndicator(ind.uid, { visible: !ind.visible })}
                          className="meridian-btn-icon w-7 h-7"
                          title={ind.visible ? 'Hide study' : 'Show study'}
                        >
                          {ind.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveIndicator(ind.uid)}
                          className="meridian-btn-icon w-7 h-7 hover:!text-[var(--bearish)]"
                          title="Remove study"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      {schema?.params.map((p) => (
                        <label key={p.key} className="flex items-center gap-1.5">
                          <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            {p.label}
                          </span>
                          <input
                            type="number"
                            min={p.min}
                            max={p.max}
                            step={p.step}
                            value={ind.params[p.key] ?? p.defaultValue}
                            onChange={(e) =>
                              onUpdateIndicator(ind.uid, {
                                params: { ...ind.params, [p.key]: Number(e.target.value) },
                              })
                            }
                            className="w-16 h-7 px-2 rounded-lg border text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                            style={{
                              backgroundColor: 'var(--bg-panel)',
                              borderColor: 'var(--border-color)',
                            }}
                          />
                        </label>
                      ))}
                      <label className="flex items-center gap-1.5">
                        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Width
                        </span>
                        <select
                          value={ind.lineWidth}
                          onChange={(e) =>
                            onUpdateIndicator(ind.uid, { lineWidth: Number(e.target.value) })
                          }
                          className="h-7 px-2 rounded-lg border text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                          style={{
                            backgroundColor: 'var(--bg-panel)',
                            borderColor: 'var(--border-color)',
                          }}
                        >
                          <option value={1}>1px</option>
                          <option value={2}>2px</option>
                          <option value={3}>3px</option>
                          <option value={4}>4px</option>
                        </select>
                      </label>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </ModalShell>
  );
};

// 3. Compare Symbols Modal
interface CompareModalProps {
  primarySymbol: string;
  comparisons: CompareSymbolConfig[];
  onAddComparison: (symbol: string) => void;
  onToggleComparison: (symbol: string) => void;
  onRemoveComparison: (symbol: string) => void;
  onClose: () => void;
}

export const CompareModal: React.FC<CompareModalProps> = ({
  primarySymbol,
  comparisons,
  onAddComparison,
  onToggleComparison,
  onRemoveComparison,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const instruments = useMemo(
    () =>
      marketAdapter
        .searchConnectedInstruments(query)
        .filter((i) => i.symbol !== primarySymbol)
        .slice(0, 14),
    [query, primarySymbol]
  );

  return (
    <ModalShell
      title="Compare Symbols"
      subtitle={`Overlay percentage-normalized series against ${primarySymbol}`}
      icon={<GitCompare className="w-4 h-4" />}
      onClose={onClose}
      widthClass="max-w-lg"
    >
      <div className="flex flex-col gap-3.5">
        {comparisons.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Active Comparisons ({comparisons.length})
            </div>
            <div
              className="divide-y border rounded-xl overflow-hidden"
              style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
            >
              {comparisons.map((c) => {
                const inst = getInstrumentBySymbol(c.symbol);
                return (
                  <div
                    key={c.symbol}
                    className="flex items-center justify-between px-3.5 py-2 text-xs"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: c.color }} />
                      <span className="font-semibold">{c.symbol}</span>
                      <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                        {inst.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleComparison(c.symbol)}
                        className="meridian-btn-icon w-7 h-7"
                      >
                        {c.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveComparison(c.symbol)}
                        className="meridian-btn-icon w-7 h-7 hover:!text-[var(--bearish)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div
          className="flex items-center gap-2 h-9 px-3 rounded-xl border focus-within:border-[var(--accent-primary)] transition-colors"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
        >
          <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbol to overlay..."
            className="w-full bg-transparent text-xs focus:outline-none"
            autoFocus
          />
        </div>

        <div
          className="divide-y border rounded-xl max-h-64 overflow-y-auto overflow-hidden"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
        >
          {instruments.map((inst) => {
            const added = comparisons.some((c) => c.symbol === inst.symbol);
            return (
              <div
                key={inst.symbol}
                className="flex items-center justify-between px-3.5 py-2 text-xs hover:bg-[var(--bg-surface-hover)] transition-colors"
                style={{ borderColor: 'var(--border-color)' }}
              >
                <div className="min-w-0 pr-2">
                  <span className="font-semibold">{inst.symbol}</span>
                  <span className="ml-2 truncate" style={{ color: 'var(--text-secondary)' }}>
                    {inst.name}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={added}
                  onClick={() => onAddComparison(inst.symbol)}
                  className={`h-7 px-3 rounded-full text-[11px] font-semibold disabled:opacity-45 shrink-0 ${
                    added ? 'meridian-btn-secondary' : 'meridian-btn-soft'
                  }`}
                >
                  {added ? 'Added' : 'Compare'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </ModalShell>
  );
};

// 4. Theme & Chart Customization Settings Modal is defined in ./SettingsModal.tsx and re-exported above.

// 5. Templates & Workspace Layouts Modal
interface ProIndicatorPreset {
  id: string;
  name: string;
  subtitle: string;
  build: () => IndicatorConfig[];
}

const PRO_INDICATOR_PRESETS: ProIndicatorPreset[] = [
  {
    id: 'scalp-ema-vwap',
    name: 'Scalp EMA 9/21 + VWAP',
    subtitle: 'Fast intraday pullbacks & VWAP value',
    build: () => {
      const ema9 = createIndicatorInstance('ema', '#b45309');
      ema9.params = { period: 9 };
      const ema21 = createIndicatorInstance('ema', '#f59e0b');
      ema21.params = { period: 21 };
      const vwap = createIndicatorInstance('vwap', '#c2410c');
      return [ema9, ema21, vwap];
    },
  },
  {
    id: 'momentum-rsi-macd',
    name: 'Momentum RSI + MACD',
    subtitle: 'Oscillator confluence & trend impulse',
    build: () => [
      createIndicatorInstance('rsi', '#b45309'),
      createIndicatorInstance('macd', '#b45309'),
    ],
  },
  {
    id: 'reversion-bb-rsi',
    name: 'Mean Reversion BB + RSI',
    subtitle: 'Volatility extremes & oversold bounces',
    build: () => [
      createIndicatorInstance('bb', '#c2410c'),
      createIndicatorInstance('rsi', '#b45309'),
    ],
  },
  {
    id: 'trend-supertrend-ema200',
    name: 'Trend Supertrend + EMA 200',
    subtitle: 'ATR trailing regime & macro filter',
    build: () => {
      const st = createIndicatorInstance('supertrend', '#15803d');
      const ema200 = createIndicatorInstance('ema', '#e11d48');
      ema200.params = { period: 200 };
      return [st, ema200];
    },
  },
];

interface TemplatesModalProps {
  activePane: ChartPaneState;
  templates: ChartTemplate[];
  savedLayouts: SavedWorkspaceLayout[];
  onSaveTemplate: (name: string) => void;
  onApplyTemplate: (tpl: ChartTemplate) => void;
  onApplyPresetIndicators?: (indicators: IndicatorConfig[], presetName: string) => void;
  onDeleteTemplate: (id: string) => void;
  onSaveLayout: (name: string) => void;
  onRestoreLayout: (layout: SavedWorkspaceLayout) => void;
  onDeleteLayout: (id: string) => void;
  onClose: () => void;
}

export const TemplatesModal: React.FC<TemplatesModalProps> = ({
  activePane,
  templates,
  savedLayouts,
  onSaveTemplate,
  onApplyTemplate,
  onApplyPresetIndicators,
  onDeleteTemplate,
  onSaveLayout,
  onRestoreLayout,
  onDeleteLayout,
  onClose,
}) => {
  const [tplName, setTplName] = useState('');
  const [layoutName, setLayoutName] = useState('');

  return (
    <ModalShell
      title="Templates & Saved Layouts"
      subtitle="Apply 1-click indicator stacks or save and restore your templates and workspaces"
      icon={<Layers className="w-4 h-4" />}
      onClose={onClose}
    >
      {onApplyPresetIndicators && (
        <div className="mb-5 pb-4 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold">Pro Indicator Presets</span>
            <span
              className="text-[10px] font-mono-tabular px-2 py-0.5 rounded-full"
              style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' }}
            >
              Applies to {activePane.symbol}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PRO_INDICATOR_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onApplyPresetIndicators(preset.build(), preset.name);
                  onClose();
                }}
                className="meridian-pressable flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl border text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-surface-hover)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-color)',
                }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{preset.name}</div>
                  <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {preset.subtitle}
                  </div>
                </div>
                <span
                  className="h-6 px-2.5 rounded-full text-[11px] font-semibold flex items-center shrink-0"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                >
                  Apply
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Chart Templates */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Chart Templates</span>
            <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
              {templates.length}
            </span>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (tplName.trim()) {
                onSaveTemplate(tplName.trim());
                setTplName('');
              }
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              placeholder={`Save ${activePane.symbol} canvas + ${activePane.indicators.length} studies...`}
              className="flex-1 min-w-0 h-9 px-3 rounded-xl border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
            />
            <button
              type="submit"
              disabled={!tplName.trim()}
              className="meridian-btn-primary h-9 px-3.5 rounded-full text-xs font-semibold shrink-0 disabled:opacity-45"
            >
              Save
            </button>
          </form>

          <div
            className="divide-y border rounded-xl max-h-60 overflow-y-auto overflow-hidden"
            style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
          >
            {templates.length === 0 ? (
              <div className="p-5 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No saved templates yet.
              </div>
            ) : (
              templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-[var(--bg-surface-hover)] transition-colors"
                  style={{ borderColor: 'var(--border-color)' }}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{tpl.name}</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {tpl.symbol ? `${tpl.symbol} · ` : ''}
                      {tpl.chartType} · {tpl.timeframe} · {tpl.indicators.length} studies
                      {tpl.drawings && tpl.drawings.length > 0
                        ? ` · ${tpl.drawings.length} drawings`
                        : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyTemplate(tpl);
                        onClose();
                      }}
                      className="meridian-btn-soft h-7 px-2.5 rounded-full text-[11px] font-semibold"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTemplate(tpl.id)}
                      className="meridian-btn-icon w-7 h-7 hover:!text-[var(--bearish)]"
                      aria-label={`Delete ${tpl.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Full Workspace Layouts */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Workspace Layouts &amp; Drawings</span>
            <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
              {savedLayouts.length}
            </span>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (layoutName.trim()) {
                onSaveLayout(layoutName.trim());
                setLayoutName('');
              }
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={layoutName}
              onChange={(e) => setLayoutName(e.target.value)}
              placeholder="Layout name (e.g. Swing Desk)..."
              className="flex-1 min-w-0 h-9 px-3 rounded-xl border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
            />
            <button
              type="submit"
              disabled={!layoutName.trim()}
              className="meridian-btn-primary h-9 px-3.5 rounded-full text-xs font-semibold shrink-0 disabled:opacity-45"
            >
              Save
            </button>
          </form>

          <div
            className="divide-y border rounded-xl max-h-60 overflow-y-auto overflow-hidden"
            style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
          >
            {savedLayouts.length === 0 ? (
              <div className="p-5 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No saved workspace layouts yet.
              </div>
            ) : (
              savedLayouts.map((ly) => (
                <div
                  key={ly.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-[var(--bg-surface-hover)] transition-colors"
                  style={{ borderColor: 'var(--border-color)' }}
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{ly.name}</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {ly.layoutMode} · {ly.drawings.length} drawings ·{' '}
                      {new Date(ly.updatedAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreLayout(ly);
                        onClose();
                      }}
                      className="meridian-btn-soft h-7 px-2.5 rounded-full text-[11px] font-semibold"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteLayout(ly.id)}
                      className="meridian-btn-icon w-7 h-7 hover:!text-[var(--bearish)]"
                      aria-label={`Delete ${ly.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};

// 6. Profile & Market Data Adapter Modal
interface ProfileModalProps {
  profile: UserProfilePrefs;
  authUser?: FirebaseUser | null;
  cloudSyncing?: boolean;
  cloudError?: string | null;
  userSessions?: UserSessionRecord[];
  activeSessionId?: string | null;
  onRevokeSession?: (sessionId: string) => void;
  onOpenLogin?: () => void;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
  onUpdateProfile: (patch: Partial<UserProfilePrefs>) => void;
  onExportWorkspace: () => void;
  onImportWorkspace: (jsonText: string) => boolean;
  onResetWorkspace: () => void;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  authUser = null,
  cloudSyncing = false,
  cloudError = null,
  userSessions = [],
  activeSessionId = null,
  onRevokeSession,
  onOpenLogin,
  onSignInGoogle,
  onSignOutGoogle,
  onUpdateProfile,
  onExportWorkspace,
  onImportWorkspace,
  onResetWorkspace,
  onClose,
}) => {
  const [importError, setImportError] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);
  const [wsStatus, setWsStatus] = useState<ConnectionStatus>(() =>
    marketAdapter.getHyperliquidConnectionStatus()
  );

  useEffect(() => {
    return marketAdapter.onConnectionStatusChange(setWsStatus);
  }, []);

  const providers = useMemo(() => marketAdapter.getProviders(), [wsStatus]);

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = onImportWorkspace(String(reader.result || ''));
      if (!ok) {
        setImportError('Invalid workspace JSON file.');
      } else {
        setImportError(null);
        onClose();
      }
    };
    reader.readAsText(file);
  };

  return (
    <ModalShell
      title="Workspace Profile & Cloud Sync"
      subtitle="Sync watchlists, drawings, alerts & paper trades across devices and manage live feeds"
      icon={<UserIcon className="w-4 h-4" />}
      onClose={onClose}
      widthClass="max-w-lg"
    >
      <div className="flex flex-col gap-4 text-xs">
        {/* Cross-Device Cloud Sync */}
        <div
          className="p-3.5 rounded-2xl border flex flex-col gap-2.5"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <Cloud className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
              <div className="min-w-0">
                <div className="font-semibold truncate">
                  {authUser
                    ? `Signed in as ${authUser.email || authUser.displayName || 'Cloud Account'}`
                    : 'Cross-Device Cloud Sync'}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  {authUser
                    ? (() => {
                        const kind = getAuthProviderKind(authUser);
                        const providerLabel =
                          kind === 'google'
                            ? 'Google'
                            : kind === 'multi'
                              ? 'Google & Email'
                              : 'Email & Password';
                        const verifyLabel = authUser.emailVerified
                          ? 'Verified'
                          : 'Verification pending';
                        return cloudSyncing
                          ? `${providerLabel} · Syncing workspace to cloud...`
                          : `${providerLabel} · ${verifyLabel} · Sync active`;
                      })()
                    : 'Sign in with Email or Google to sync your workspace across devices.'}
                </div>
              </div>
            </div>

            {authUser ? (
              onSignOutGoogle && (
                <button
                  type="button"
                  onClick={onSignOutGoogle}
                  className="meridian-btn-secondary flex items-center gap-1 h-8 px-3 rounded-full text-[11px] font-semibold shrink-0"
                >
                  <LogOut className="w-3 h-3" />
                  Sign out
                </button>
              )
            ) : (
              (onOpenLogin || onSignInGoogle) && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onOpenLogin) onOpenLogin();
                    else onSignInGoogle?.();
                  }}
                  className="meridian-btn-primary h-8 px-3.5 rounded-full text-[11px] font-semibold shrink-0"
                >
                  Sign in / Create account
                </button>
              )
            )}
          </div>
          {cloudError && (
            <div className="flex flex-col gap-1.5 text-[11px]" style={{ color: 'var(--bearish)' }}>
              <div>{cloudError}</div>
              {/not authorized|unauthorized-domain/i.test(cloudError) &&
                typeof window !== 'undefined' &&
                window.location?.hostname && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(window.location.hostname).catch(() => {});
                        setCopiedHost(true);
                        window.setTimeout(() => setCopiedHost(false), 2000);
                      }}
                      className="meridian-btn-secondary h-7 px-2.5 rounded-full text-[10px] font-medium flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedHost ? 'Copied domain' : 'Copy domain'}
                    </button>
                    {firebaseProjectId && (
                      <a
                        href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`}
                        target="_blank"
                        rel="noreferrer"
                        className="meridian-btn-soft h-7 px-2.5 rounded-full text-[10px] font-semibold flex items-center gap-1"
                      >
                        Firebase Auth Settings
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}
            </div>
          )}
        </div>

        {authUser && authUser.emailVerified && (
          <div className="flex flex-col gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-color)' }}>
            <div className="flex items-center justify-between">
              <span className="font-semibold">Active Sessions &amp; Devices</span>
              <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
                {userSessions.filter((s) => s.status === 'active').length} active
              </span>
            </div>
            <div
              className="divide-y border rounded-xl overflow-hidden"
              style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
            >
              {userSessions.length === 0 ? (
                <div className="px-3.5 py-2.5 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  Current device session will appear here after sync completes.
                </div>
              ) : (
                userSessions.slice(0, 6).map((sess) => {
                  const isCurrent = sess.sessionId === activeSessionId;
                  const PlatformIcon =
                    sess.platform === 'mobile'
                      ? Smartphone
                      : sess.platform === 'tablet'
                        ? Tablet
                        : Monitor;
                  const seenLabel =
                    sess.lastSeenAtMs > 0
                      ? new Date(sess.lastSeenAtMs).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Just now';
                  const statusLabel =
                    sess.status === 'active'
                      ? isCurrent
                        ? 'This device'
                        : 'Active'
                      : sess.status === 'revoked'
                        ? 'Revoked'
                        : 'Signed out';

                  return (
                    <div
                      key={sess.sessionId}
                      className="flex items-center justify-between gap-2 px-3.5 py-2"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PlatformIcon
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: isCurrent ? 'var(--accent-primary)' : 'var(--text-secondary)' }}
                        />
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{sess.deviceLabel}</div>
                          <div
                            className="text-[11px] font-mono-tabular truncate"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {sess.authProvider === 'google'
                              ? 'Google'
                              : sess.authProvider === 'multi'
                                ? 'Linked'
                                : 'Email'}
                            {' · '}
                            {seenLabel}
                            {' · '}
                            <span
                              style={{
                                color:
                                  sess.status === 'active'
                                    ? isCurrent
                                      ? 'var(--accent-primary)'
                                      : 'var(--bullish)'
                                    : 'var(--text-muted)',
                              }}
                            >
                              {statusLabel}
                            </span>
                          </div>
                        </div>
                      </div>

                      {sess.status === 'active' && !isCurrent && onRevokeSession && (
                        <button
                          type="button"
                          onClick={() => onRevokeSession(sess.sessionId)}
                          className="meridian-btn-secondary h-7 px-2.5 rounded-full text-[11px] font-medium shrink-0 hover:!bg-[var(--bearish-soft)]"
                          style={{ color: 'var(--bearish)' }}
                        >
                          Revoke
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              Display Name
            </span>
            <input
              type="text"
              value={profile.displayName}
              onChange={(e) => onUpdateProfile({ displayName: e.target.value })}
              className="h-9 px-3 rounded-xl border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              Desk / Role
            </span>
            <input
              type="text"
              value={profile.workspaceRole}
              onChange={(e) => onUpdateProfile({ workspaceRole: e.target.value })}
              className="h-9 px-3 rounded-xl border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
            />
          </label>
        </div>

        <div className="flex flex-col gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center justify-between">
            <span className="font-semibold">Connected Market Data Providers</span>
            <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
              Active Streams: {marketAdapter.getActiveSubscriptionsCount()}
            </span>
          </div>
          <div
            className="divide-y border rounded-xl overflow-hidden"
            style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
          >
            {providers.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between px-3.5 py-2.5"
                style={{ borderColor: 'var(--border-color)' }}
              >
                <div className="min-w-0 pr-2">
                  <div className="font-semibold truncate">
                    {p.name}
                    {p.instrumentCount > 0 ? ` (${p.instrumentCount})` : ''}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                    {p.assetClasses.map((c) => ASSET_CLASS_LABELS[c]).join(', ')} · Stream: {p.wsStatus}
                  </div>
                </div>
                <span
                  className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full shrink-0"
                  style={{ backgroundColor: 'var(--bullish-soft)', color: 'var(--bullish)' }}
                >
                  Connected
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-color)' }}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onExportWorkspace}
              className="meridian-btn-secondary flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5" />
              Export Config
            </button>
            <label
              className="meridian-btn-secondary flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Config
              <input type="file" accept="application/json" onChange={handleFileImport} className="hidden" />
            </label>
          </div>

          <button
            type="button"
            onClick={() => {
              onResetWorkspace();
              onClose();
            }}
            className="meridian-btn-secondary h-8 px-3.5 rounded-full text-xs font-semibold hover:!bg-[var(--bearish-soft)]"
            style={{ color: 'var(--bearish)' }}
          >
            Reset Workspace
          </button>
        </div>
        {importError && (
          <p className="text-[11px]" style={{ color: 'var(--bearish)' }}>
            {importError}
          </p>
        )}
      </div>
    </ModalShell>
  );
};

// 7. Text Annotation Input Modal
interface TextAnnotationModalProps {
  initialText?: string;
  title?: string;
  confirmLabel?: string;
  onConfirm: (text: string) => void;
  onCancel: () => void;
}

export const TextAnnotationModal: React.FC<TextAnnotationModalProps> = ({
  initialText = '',
  title = 'Add Chart Annotation',
  confirmLabel = 'Place Annotation',
  onConfirm,
  onCancel,
}) => {
  const [text, setText] = useState(initialText);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setText(initialText);
  }, [initialText]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (initialText) {
      el.select();
    }
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [initialText]);

  return (
    <ModalShell
      title={title}
      icon={<TypeIcon className="w-4 h-4" />}
      onClose={onCancel}
      widthClass="max-w-sm"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = text.trim();
          if (trimmed) onConfirm(trimmed);
        }}
        className="flex flex-col gap-3.5"
      >
        <input
          ref={inputRef}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Enter annotation note..."
          className="h-10 px-3.5 rounded-xl border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-color)',
            color: 'var(--text-primary)',
          }}
          autoFocus
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="meridian-btn-secondary h-8 px-3.5 rounded-full text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!text.trim()}
            className="meridian-btn-primary h-8 px-4 rounded-full text-xs font-semibold disabled:opacity-40"
          >
            {confirmLabel}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

// 8. Price Alerts Modal
interface AlertsModalProps {
  activeSymbol: string;
  currentPrice?: number;
  alerts: PriceAlert[];
  onAddAlert: (
    symbol: string,
    condition: 'above' | 'below',
    targetPrice: number,
    note?: string,
    webhookUrl?: string
  ) => void;
  onToggleAlert: (id: string) => void;
  onDeleteAlert: (id: string) => void;
  onClose: () => void;
}

export const AlertsModal: React.FC<AlertsModalProps> = ({
  activeSymbol,
  currentPrice,
  alerts,
  onAddAlert,
  onToggleAlert,
  onDeleteAlert,
  onClose,
}) => {
  const inst = getInstrumentBySymbol(activeSymbol);
  const [condition, setCondition] = useState<'above' | 'below'>('above');
  const [priceInput, setPriceInput] = useState(() =>
    currentPrice && currentPrice > 0 ? currentPrice.toFixed(inst.precision) : ''
  );
  const [note, setNote] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [notifPermission, setNotifPermission] = useState<'granted' | 'denied' | 'default' | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isAlertSoundEnabled());

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setAlertSoundEnabled(next);
  };

  const handleEnableNotifications = () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    Notification.requestPermission()
      .then((perm) => setNotifPermission(perm))
      .catch(() => {});
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(priceInput);
    if (!Number.isFinite(target) || target <= 0) return;
    onAddAlert(
      activeSymbol,
      condition,
      target,
      note.trim() || undefined,
      webhookUrl.trim() || undefined
    );
    setNote('');
    setWebhookUrl('');
  };

  return (
    <ModalShell
      title="Price Alerts"
      subtitle={`Create live alerts rendered on the chart for ${activeSymbol}${
        currentPrice && currentPrice > 0 ? ` · Last ${formatPrice(currentPrice, inst.precision)}` : ''
      }`}
      icon={<Bell className="w-4 h-4" />}
      onClose={onClose}
      widthClass="max-w-lg"
    >
      <div className="flex flex-col gap-4 text-xs">
        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-3 p-4 rounded-2xl border"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">New Alert · {activeSymbol}</span>
            {currentPrice && currentPrice > 0 ? (
              <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Last {formatPrice(currentPrice, inst.precision)}
              </span>
            ) : null}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                Condition
              </span>
              <div
                className="grid grid-cols-2 gap-1 p-1 rounded-xl border h-9"
                style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-panel)' }}
              >
                {(['above', 'below'] as const).map((c) => {
                  const active = condition === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCondition(c)}
                      className="meridian-pressable rounded-lg text-[11px] font-semibold transition-colors"
                      style={{
                        backgroundColor: active
                          ? c === 'above'
                            ? 'var(--bullish-soft)'
                            : 'var(--bearish-soft)'
                          : 'transparent',
                        color: active
                          ? c === 'above'
                            ? 'var(--bullish)'
                            : 'var(--bearish)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      {c === 'above' ? 'Crosses Above' : 'Crosses Below'}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                Target Price
              </span>
              <input
                type="number"
                step="any"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                placeholder={currentPrice ? String(currentPrice) : 'Enter target price'}
                className="h-9 px-3 rounded-xl border text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                required
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note (e.g. Breakout level)"
              className="flex-1 min-w-0 h-9 px-3 rounded-xl border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
              style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
            />
            <button
              type="submit"
              className="meridian-btn-primary h-9 px-4 rounded-full text-xs font-semibold shrink-0"
            >
              Create Alert
            </button>
          </div>
          <input
            type="url"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="Optional webhook URL (Discord, Slack, or bot HTTPS endpoint)"
            className="w-full h-9 px-3 rounded-xl border text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
          />
        </form>

        {/* Browser Notification Permission & Sound Control */}
        <div
          className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-[11px]"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
        >
          <span style={{ color: 'var(--text-secondary)' }}>
            {notifPermission === 'granted'
              ? 'Browser notifications enabled · Missed highs/lows are auto-checked on return.'
              : notifPermission === 'denied'
                ? 'Browser notifications blocked · In-app catch-up alerts remain active.'
                : 'Auto-checks missed highs/lows when you reopen the chart.'}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              className="meridian-btn-secondary flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-medium"
              style={{
                color: soundEnabled ? 'var(--accent-primary)' : 'var(--text-muted)',
              }}
              title={soundEnabled ? 'Mute alert chime' : 'Enable alert chime'}
            >
              {soundEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
              <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
            </button>
            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={handleEnableNotifications}
                className="meridian-btn-primary h-7 px-3 rounded-full text-[11px] font-semibold shrink-0"
              >
                Enable Alerts
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
            All Alerts ({alerts.length})
          </div>
          <div
            className="divide-y border rounded-xl max-h-64 overflow-y-auto overflow-hidden"
            style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
          >
            {alerts.length === 0 ? (
              <div className="py-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                No price alerts configured yet.
              </div>
            ) : (
              alerts.map((alert) => {
                const aInst = getInstrumentBySymbol(alert.symbol);
                return (
                  <div
                    key={alert.id}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 hover:bg-[var(--bg-surface-hover)] transition-colors"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold">{alert.symbol}</span>
                        <span
                          className="text-[11px] font-semibold"
                          style={{
                            color: alert.condition === 'above' ? 'var(--bullish)' : 'var(--bearish)',
                          }}
                        >
                          {alert.condition === 'above' ? 'Above' : 'Below'}{' '}
                          <span className="font-mono-tabular">
                            {formatPrice(alert.targetPrice, aInst.precision)}
                          </span>
                        </span>
                        {alert.triggeredAt ? (
                          <span
                            className="text-[10px] font-medium px-2 py-0.5 rounded-full"
                            style={{ backgroundColor: 'var(--bg-panel)', color: 'var(--text-muted)' }}
                          >
                            Triggered
                          </span>
                        ) : !alert.active ? (
                          <span
                            className="text-[10px] font-medium px-2 py-0.5 rounded-full"
                            style={{ backgroundColor: 'var(--bg-panel)', color: 'var(--text-muted)' }}
                          >
                            Paused
                          </span>
                        ) : (
                          <span
                            className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                          >
                            Active
                          </span>
                        )}
                      </div>
                      {alert.note && (
                        <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                          {alert.note}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleAlert(alert.id)}
                        className="meridian-btn-secondary h-7 px-2.5 rounded-full text-[11px] font-medium"
                      >
                        {alert.active ? 'Pause' : alert.triggeredAt ? 'Re-arm' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAlert(alert.id)}
                        className="meridian-btn-icon w-7 h-7 hover:!text-[var(--bearish)]"
                        aria-label="Delete alert"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </ModalShell>
  );
};
