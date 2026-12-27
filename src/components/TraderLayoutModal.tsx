import React, { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Clock,
  FolderOpen,
  LayoutGrid,
  Link2,
  Trash2,
  X,
} from 'lucide-react';
import {
  ChartLayoutMode,
  ChartPaneState,
  IndicatorConfig,
  SavedWorkspaceLayout,
} from '../types/market';
import { createIndicatorInstance } from '../utils/indicators';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

export interface TraderLayoutPresetPayload {
  name: string;
  layoutMode: ChartLayoutMode;
  panes: ChartPaneState[];
  syncCrosshair?: boolean;
  syncSymbol?: boolean;
  syncTimeframe?: boolean;
  syncDrawings?: boolean;
  syncDateRange?: boolean;
  syncReplay?: boolean;
}

interface TraderLayoutModalProps {
  layoutMode: ChartLayoutMode;
  panes: ChartPaneState[];
  activePane: ChartPaneState;
  savedLayouts: SavedWorkspaceLayout[];
  syncCrosshair: boolean;
  syncSymbol: boolean;
  syncTimeframe: boolean;
  syncDrawings: boolean;
  syncDateRange: boolean;
  syncReplay: boolean;
  onSelectLayoutMode: (mode: ChartLayoutMode) => void;
  onApplyPreset: (preset: TraderLayoutPresetPayload) => void;
  onToggleSyncCrosshair: () => void;
  onToggleSyncSymbol: () => void;
  onToggleSyncTimeframe: () => void;
  onToggleSyncDrawings: () => void;
  onToggleSyncDateRange: () => void;
  onToggleSyncReplay: () => void;
  onSaveLayout: (name: string) => void;
  onRestoreLayout: (layout: SavedWorkspaceLayout) => void;
  onDeleteLayout: (id: string) => void;
  onClose: () => void;
}

interface PresetDef {
  id: string;
  name: string;
  tag: string;
  description: string;
  layoutMode: ChartLayoutMode;
  build: (activeSymbol: string) => TraderLayoutPresetPayload;
}

function makeInd(
  id: Parameters<typeof createIndicatorInstance>[0],
  color: string | undefined,
  params?: Record<string, number>
): IndicatorConfig {
  const base = createIndicatorInstance(id, color);
  if (!params) return base;
  return { ...base, params: { ...base.params, ...params } };
}

function makePane(
  idx: number,
  symbol: string,
  timeframe: ChartPaneState['timeframe'],
  indicators: IndicatorConfig[],
  chartType: ChartPaneState['chartType'] = 'candlestick'
): ChartPaneState {
  return {
    id: `pane-${idx + 1}`,
    symbol,
    timeframe,
    chartType,
    indicators,
    comparisons: [],
  };
}

const GRID_OPTIONS: {
  mode: ChartLayoutMode;
  label: string;
  desc: string;
  cells: string;
}[] = [
  { mode: '1x1', label: 'Single', desc: '1 chart', cells: 'grid-cols-1 grid-rows-1' },
  { mode: '1x2', label: '2 Columns', desc: 'Side by side', cells: 'grid-cols-2 grid-rows-1' },
  { mode: '2x1', label: '2 Rows', desc: 'Top & bottom', cells: 'grid-cols-1 grid-rows-2' },
  { mode: '2x2', label: '4-Chart Grid', desc: 'Quad desk', cells: 'grid-cols-2 grid-rows-2' },
  { mode: '2x3', label: '6-Chart Grid', desc: 'Hex desk', cells: 'grid-cols-2 lg:grid-cols-3 grid-rows-3 lg:grid-rows-2' },
  { mode: '2x4', label: '8-Chart Grid', desc: 'Master wall', cells: 'grid-cols-2 lg:grid-cols-4 grid-rows-4 lg:grid-rows-2' },
];

const TRADER_PRESETS: PresetDef[] = [
  {
    id: 'scalper-desk',
    name: 'Scalper Desk',
    tag: '1m + 5m',
    description: 'EMA 9/21, VWAP, RSI & Volume synced across dual columns.',
    layoutMode: '1x2',
    build: (sym) => ({
      name: 'Scalper Desk',
      layoutMode: '1x2',
      syncCrosshair: true,
      syncSymbol: true,
      panes: [
        makePane(0, sym, '1m', [
          makeInd('ema', '#f59e0b', { period: 9 }),
          makeInd('ema', '#b45309', { period: 21 }),
          makeInd('vwap', '#c2410c'),
          makeInd('rsi', '#c2410c', { period: 14 }),
          makeInd('volume', '#78716c'),
        ]),
        makePane(1, sym, '5m', [
          makeInd('ema', '#f59e0b', { period: 9 }),
          makeInd('ema', '#b45309', { period: 21 }),
          makeInd('vwap', '#c2410c'),
          makeInd('rsi', '#c2410c', { period: 14 }),
          makeInd('volume', '#78716c'),
        ]),
        makePane(2, sym, '15m', []),
        makePane(3, sym, '1h', []),
      ],
    }),
  },
  {
    id: 'swing-multi-tf',
    name: 'Swing Multi-TF',
    tag: '15m / 1h / 4h / 1D',
    description: '4-timeframe top-down alignment with EMA 50, SMA 200 & RSI.',
    layoutMode: '2x2',
    build: (sym) => ({
      name: 'Swing Multi-TF',
      layoutMode: '2x2',
      syncCrosshair: true,
      syncSymbol: true,
      panes: (['15m', '1h', '4h', '1D'] as const).map((tf, i) =>
        makePane(i, sym, tf, [
          makeInd('ema', '#d97706', { period: 50 }),
          makeInd('sma', '#b45309', { period: 200 }),
          makeInd('rsi', '#c2410c', { period: 14 }),
        ])
      ),
    }),
  },
  {
    id: 'forex-majors',
    name: 'Forex Majors Desk',
    tag: 'FX 4-Pack',
    description: 'EURUSD, GBPUSD, USDJPY & XAUUSD on 15m with EMA 20 & BB.',
    layoutMode: '2x2',
    build: () => ({
      name: 'Forex Majors Desk',
      layoutMode: '2x2',
      syncCrosshair: true,
      syncSymbol: false,
      panes: ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD'].map((pair, i) =>
        makePane(i, pair, '15m', [
          makeInd('ema', '#d97706', { period: 20 }),
          makeInd('bb', '#c2410c', { period: 20, stdDev: 2 }),
        ])
      ),
    }),
  },
  {
    id: 'crypto-momentum',
    name: 'Crypto Momentum',
    tag: 'BTC + ETH',
    description: 'Dual crypto momentum desk with Supertrend, MACD & Volume.',
    layoutMode: '1x2',
    build: () => ({
      name: 'Crypto Momentum',
      layoutMode: '1x2',
      syncCrosshair: true,
      syncSymbol: false,
      panes: [
        makePane(0, 'BTC', '15m', [
          makeInd('supertrend', '#15803d', { period: 10, multiplier: 3 }),
          makeInd('macd', '#b45309', { fast: 12, slow: 26, signal: 9 }),
          makeInd('volume', '#78716c'),
        ]),
        makePane(1, 'ETH', '15m', [
          makeInd('supertrend', '#15803d', { period: 10, multiplier: 3 }),
          makeInd('macd', '#b45309', { fast: 12, slow: 26, signal: 9 }),
          makeInd('volume', '#78716c'),
        ]),
        makePane(2, 'SOL', '15m', []),
        makePane(3, 'XRP', '15m', []),
      ],
    }),
  },
  {
    id: 'clean-price-action',
    name: 'Clean Price Action',
    tag: 'Naked Chart',
    description: 'Single distraction-free 1h chart with zero indicators.',
    layoutMode: '1x1',
    build: (sym) => ({
      name: 'Clean Price Action',
      layoutMode: '1x1',
      syncCrosshair: false,
      syncSymbol: false,
      panes: [
        makePane(0, sym, '1h', []),
        makePane(1, sym, '4h', []),
        makePane(2, sym, '15m', []),
        makePane(3, sym, '1D', []),
      ],
    }),
  },
  {
    id: 'trend-momentum-pro',
    name: 'Trend + Momentum Pro',
    tag: '15m + 4h',
    description: 'Stacked rows pairing EMA 20/50, BB, RSI & MACD.',
    layoutMode: '2x1',
    build: (sym) => ({
      name: 'Trend + Momentum Pro',
      layoutMode: '2x1',
      syncCrosshair: true,
      syncSymbol: true,
      panes: (['15m', '4h'] as const)
        .map((tf, i) =>
          makePane(i, sym, tf, [
            makeInd('ema', '#f59e0b', { period: 20 }),
            makeInd('ema', '#b45309', { period: 50 }),
            makeInd('bb', '#c2410c', { period: 20, stdDev: 2 }),
            makeInd('rsi', '#c2410c', { period: 14 }),
            makeInd('macd', '#a16207', { fast: 12, slow: 26, signal: 9 }),
          ])
        )
        .concat([makePane(2, sym, '1h', []), makePane(3, sym, '1D', [])]),
    }),
  },
];

function getLayoutPaneCount(mode: ChartLayoutMode): number {
  switch (mode) {
    case '1x1':
      return 1;
    case '1x2':
    case '2x1':
      return 2;
    case '2x2':
      return 4;
    case '2x3':
      return 6;
    case '2x4':
      return 8;
    default:
      return 1;
  }
}

const LayoutMiniGrid: React.FC<{ mode: ChartLayoutMode; active: boolean }> = ({
  mode,
  active,
}) => {
  const count = getLayoutPaneCount(mode);
  const gridClass =
    mode === '1x1'
      ? 'grid-cols-1 grid-rows-1'
      : mode === '1x2'
        ? 'grid-cols-2 grid-rows-1'
        : mode === '2x1'
          ? 'grid-cols-1 grid-rows-2'
          : mode === '2x3'
            ? 'grid-cols-3 grid-rows-2'
            : mode === '2x4'
              ? 'grid-cols-4 grid-rows-2'
              : 'grid-cols-2 grid-rows-2';

  return (
    <div
      className={`grid ${gridClass} gap-1 w-full h-10 p-1.5 rounded-lg border transition-colors`}
      style={{
        borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-panel)',
      }}
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-[3px]"
          style={{
            backgroundColor: active ? 'var(--accent-primary)' : 'var(--text-muted)',
            opacity: active ? 0.78 : 0.35,
          }}
        />
      ))}
    </div>
  );
};

export const TraderLayoutModal: React.FC<TraderLayoutModalProps> = ({
  layoutMode,
  panes,
  activePane,
  savedLayouts,
  syncCrosshair,
  syncSymbol,
  syncTimeframe,
  syncDrawings,
  syncDateRange,
  syncReplay,
  onSelectLayoutMode,
  onApplyPreset,
  onToggleSyncCrosshair,
  onToggleSyncSymbol,
  onToggleSyncTimeframe,
  onToggleSyncDrawings,
  onToggleSyncDateRange,
  onToggleSyncReplay,
  onSaveLayout,
  onRestoreLayout,
  onDeleteLayout,
  onClose,
}) => {
  const [layoutName, setLayoutName] = useState('');
  const [justSaved, setJustSaved] = useState(false);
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

  const handleSave = () => {
    const trimmed = layoutName.trim();
    if (!trimmed) return;
    onSaveLayout(trimmed);
    setLayoutName('');
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  };

  const formatDate = (ts: number) => {
    try {
      return new Date(ts).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return '';
    }
  };

  const stopBubble = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
      onMouseDown={onClose}
      onTouchStart={onClose}
    >
      <div
        ref={swipe.panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Trader Layouts"
        onMouseDown={stopBubble}
        onPointerDown={stopBubble}
        onTouchStart={stopBubble}
        className="meridian-modal-enter w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-modal)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Header */}
        <div
          {...swipe.swipeHandlers}
          className="flex items-center justify-between gap-3 px-5 py-3.5 border-b shrink-0 touch-none cursor-grab active:cursor-grabbing select-none"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <LayoutGrid className="w-4 h-4 shrink-0" style={{ color: 'var(--text-secondary)' }} />
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold leading-tight truncate">
                Trader Layouts &amp; Presets
              </h2>
              <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                Switch chart grids, load ready-made trading desks, or save your setup
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="meridian-btn-icon w-8 h-8 shrink-0"
            aria-label="Close layouts dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* 1. Grid Layout Picker */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                Chart Grid Layout
              </h3>
              <span
                className="text-[11px] font-mono-tabular px-2 py-0.5 rounded-full"
                style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-muted)' }}
              >
                Active: {layoutMode}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {GRID_OPTIONS.map((opt) => {
                const active = layoutMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => onSelectLayoutMode(opt.mode)}
                    className="meridian-pressable flex flex-col gap-1.5 p-2.5 rounded-xl border text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                    style={{
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    }}
                  >
                    <LayoutMiniGrid mode={opt.mode} active={active} />
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className="text-xs font-semibold truncate"
                        style={{ color: active ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                      >
                        {opt.label}
                      </span>
                      {active && (
                        <Check
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--accent-primary)' }}
                        />
                      )}
                    </div>
                    <span className="text-[10px] -mt-1" style={{ color: 'var(--text-secondary)' }}>
                      {opt.desc}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Multi-Chart Sync */}
          <section
            className="rounded-2xl border p-3.5 space-y-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-color)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                <h3 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Multi-Chart Sync
                </h3>
              </div>
              <span
                className="text-[10px] font-mono-tabular font-semibold px-2 py-0.5 rounded-full"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
              >
                {[syncCrosshair, syncSymbol, syncTimeframe, syncDrawings, syncDateRange, syncReplay].filter(Boolean).length}/6 active
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {[
                {
                  key: 'crosshair',
                  label: 'Crosshair',
                  desc: 'Mirror cursor time across panes',
                  value: syncCrosshair,
                  onToggle: onToggleSyncCrosshair,
                },
                {
                  key: 'symbol',
                  label: 'Symbol',
                  desc: 'Change ticker in all panes',
                  value: syncSymbol,
                  onToggle: onToggleSyncSymbol,
                },
                {
                  key: 'timeframe',
                  label: 'Timeframe',
                  desc: 'Switch intervals together',
                  value: syncTimeframe,
                  onToggle: onToggleSyncTimeframe,
                },
                {
                  key: 'drawings',
                  label: 'Drawings',
                  desc: 'Share annotations across panes',
                  value: syncDrawings,
                  onToggle: onToggleSyncDrawings,
                },
                {
                  key: 'daterange',
                  label: 'Date Range',
                  desc: 'Jump visible range in sync',
                  value: syncDateRange,
                  onToggle: onToggleSyncDateRange,
                },
                {
                  key: 'replay',
                  label: 'Bar Replay',
                  desc: 'Step replay across all panes',
                  value: syncReplay,
                  onToggle: onToggleSyncReplay,
                },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="switch"
                  aria-checked={item.value}
                  onClick={item.onToggle}
                  className="meridian-pressable flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                  style={{
                    borderColor: item.value ? 'var(--accent-primary)' : 'var(--border-color)',
                    backgroundColor: item.value ? 'var(--accent-soft)' : 'var(--bg-panel)',
                  }}
                >
                  <span className="min-w-0">
                    <span
                      className="block text-[11.5px] font-semibold leading-tight truncate"
                      style={{ color: item.value ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                    >
                      {item.label}
                    </span>
                    <span
                      className="block text-[10px] leading-snug mt-0.5"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {item.desc}
                    </span>
                  </span>
                  <span
                    className="relative inline-flex items-center w-8 h-4.5 h-[18px] rounded-full p-0.5 transition-colors shrink-0"
                    style={{
                      backgroundColor: item.value ? 'var(--accent-primary)' : 'var(--border-strong)',
                      justifyContent: item.value ? 'flex-end' : 'flex-start',
                    }}
                  >
                    <span className="w-3.5 h-3.5 rounded-full bg-white shadow-sm" />
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* 3. Trader Workspace Presets */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
              Trader Workspace Presets
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {TRADER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    onApplyPreset(preset.build(activePane.symbol));
                    onClose();
                  }}
                  className="meridian-pressable flex flex-col gap-1.5 p-3.5 rounded-xl border text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-surface-hover)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-color)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-xs font-semibold truncate">{preset.name}</span>
                    <span
                      className="text-[10px] font-mono-tabular px-2 py-0.5 rounded-full shrink-0 font-semibold"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-primary)',
                      }}
                    >
                      {preset.tag}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                    {preset.description}
                  </p>
                  <div className="flex items-center gap-2 pt-0.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    <span className="font-mono-tabular font-semibold">{preset.layoutMode}</span>
                    <span>· Click to apply</span>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* 4. Saved Named Layouts */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                <h3 className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                  Saved Layouts ({savedLayouts.length})
                </h3>
              </div>
              <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
                {layoutMode} ({panes.length} panes)
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={layoutName}
                maxLength={40}
                onChange={(e) => setLayoutName(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') handleSave();
                }}
                placeholder="e.g. London Session Setup"
                className="select-text flex-1 h-9 px-3 rounded-xl border text-xs outline-none focus:border-[var(--accent-primary)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                onClick={handleSave}
                disabled={!layoutName.trim()}
                className="meridian-btn-primary flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-semibold disabled:opacity-40 shrink-0"
              >
                {justSaved ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    <span>Save Current</span>
                  </>
                )}
              </button>
            </div>

            {savedLayouts.length === 0 ? (
              <div
                className="rounded-xl border border-dashed px-3 py-5 text-center text-xs"
                style={{
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-muted)',
                }}
              >
                No custom layouts saved yet. Name your current chart setup above to save it.
              </div>
            ) : (
              <div className="space-y-1.5">
                {savedLayouts.map((ly) => {
                  const visibleCount = getLayoutPaneCount(ly.layoutMode);
                  return (
                    <div
                      key={ly.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-color)',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-semibold truncate">{ly.name}</span>
                          <span
                            className="text-[10px] font-mono-tabular px-2 py-0.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: 'var(--bg-panel)',
                              color: 'var(--text-secondary)',
                              border: '1px solid var(--border-color)',
                            }}
                          >
                            {ly.layoutMode}
                          </span>
                        </div>
                        <div
                          className="flex items-center gap-2 text-[10px] mt-0.5"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <span>
                            {Math.min(visibleCount, ly.panes.length)} chart
                            {Math.min(visibleCount, ly.panes.length) === 1 ? '' : 's'}
                          </span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            {formatDate(ly.updatedAt)}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            onRestoreLayout(ly);
                            onClose();
                          }}
                          className="meridian-btn-soft h-7 px-3 rounded-full text-[11px] font-semibold"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteLayout(ly.id)}
                          className="meridian-btn-icon w-7 h-7 hover:!text-[var(--bearish)]"
                          title={`Delete ${ly.name}`}
                          aria-label={`Delete ${ly.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-end px-5 py-3 border-t shrink-0"
          style={{
            borderColor: 'var(--border-color)',
            backgroundColor: 'var(--bg-sidebar)',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            className="meridian-btn-primary h-8 px-5 rounded-full text-xs font-semibold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
