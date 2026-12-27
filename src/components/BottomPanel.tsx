import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  Bell,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Info,
  Layers,
  Link2,
  Lock,
  Maximize,
  Minimize,
  PenTool,
  Plus,
  Search,
  Settings,
  Trash2,
  Unlock,
} from 'lucide-react';
import { DrawingSettingsModal } from './DrawingSettingsModal';
import {
  ChartCustomSettings,
  ConnectionStatus,
  ChartPaneState,
  DataSourceMode,
  DrawingObject,
  IndicatorConfig,
  OHLCVBar,
} from '../types/market';
import {
  ASSET_CLASS_LABELS,
  formatCompactVolume,
  formatPrice,
  getInstrumentBySymbol,
} from '../data/instruments';
import { getDrawingToolLabel } from '../data/drawingTools';
import { marketAdapter } from '../data/marketAdapter';
import { INDICATOR_CATALOG } from '../utils/indicators';
import { DateRangeCommand } from './ChartPane';

export type BottomTab = 'indicators' | 'drawings' | 'sessions' | 'daterange' | 'info';

interface BottomPanelProps {
  activePane: ChartPaneState;
  activeBars: OHLCVBar[];
  activeSource: DataSourceMode;
  activeProvider: string;
  activeMarketStatus?: 'open' | 'closed';
  drawings: DrawingObject[];
  openPositionsCount?: number;
  pendingOrdersCount?: number;
  mt5Connected?: boolean;
  mt5PositionsCount?: number;
  onOpenMt5?: () => void;
  chartSettings?: ChartCustomSettings;
  isFullscreen?: boolean;
  onUpdateChartSettings?: (patch: Partial<ChartCustomSettings>) => void;
  onToggleFullscreen?: () => void;
  onOpenPaperTrading?: () => void;
  onOpenAddIndicator: () => void;
  onOpenIndicatorSettings?: (uid: string) => void;
  onUpdateIndicator: (uid: string, patch: Partial<IndicatorConfig>) => void;
  onRemoveIndicator: (uid: string) => void;
  onToggleDrawingVisibility: (id: string) => void;
  onToggleDrawingLock?: (id: string) => void;
  onUpdateDrawing?: (id: string, patch: Partial<DrawingObject>) => void;
  onUpdateDrawingColor: (id: string, color: string) => void;
  onRemoveDrawing: (id: string) => void;
  onClearDrawings: () => void;
  onAddAlert?: (symbol: string, condition: 'above' | 'below', targetPrice: number, note?: string) => void;
  onJumpDateRange: (cmd: Omit<DateRangeCommand, 'id'>) => void;
}

function getLocalUtcLabel(): string {
  try {
    const offsetMin = -new Date().getTimezoneOffset();
    if (offsetMin === 0) return 'UTC';
    const sign = offsetMin >= 0 ? '+' : '-';
    const abs = Math.abs(offsetMin);
    const hrs = Math.floor(abs / 60);
    const mins = abs % 60;
    return mins > 0 ? `UTC${sign}${hrs}:${String(mins).padStart(2, '0')}` : `UTC${sign}${hrs}`;
  } catch {
    return 'UTC';
  }
}

interface SessionStatus {
  city: string;
  exchange: string;
  hoursUtc: string;
  isOpen: boolean;
}

function getGlobalSessions(now: Date): SessionStatus[] {
  const day = now.getUTCDay();
  const isWeekend = day === 0 || day === 6;
  const hour = now.getUTCHours() + now.getUTCMinutes() / 60;

  return [
    {
      city: 'Sydney',
      exchange: 'ASX',
      hoursUtc: '22:00 – 06:00 UTC',
      isOpen: !isWeekend && (hour >= 22 || hour < 6),
    },
    {
      city: 'Tokyo',
      exchange: 'TSE',
      hoursUtc: '00:00 – 06:00 UTC',
      isOpen: !isWeekend && hour >= 0 && hour < 6,
    },
    {
      city: 'London',
      exchange: 'LSE',
      hoursUtc: '08:00 – 16:30 UTC',
      isOpen: !isWeekend && hour >= 8 && hour < 16.5,
    },
    {
      city: 'New York',
      exchange: 'NYSE / NASDAQ',
      hoursUtc: '14:30 – 21:00 UTC',
      isOpen: !isWeekend && hour >= 14.5 && hour < 21,
    },
  ];
}

const BottomPanelInner: React.FC<BottomPanelProps> = ({
  activePane,
  activeBars,
  activeSource,
  activeProvider,
  activeMarketStatus,
  drawings,
  openPositionsCount = 0,
  pendingOrdersCount = 0,
  mt5Connected = false,
  mt5PositionsCount = 0,
  onOpenMt5,
  chartSettings,
  isFullscreen = false,
  onUpdateChartSettings,
  onToggleFullscreen,
  onOpenPaperTrading,
  onOpenAddIndicator,
  onOpenIndicatorSettings,
  onUpdateIndicator,
  onRemoveIndicator,
  onToggleDrawingVisibility,
  onToggleDrawingLock,
  onUpdateDrawing,
  onUpdateDrawingColor,
  onRemoveDrawing,
  onClearDrawings,
  onAddAlert,
  onJumpDateRange,
}) => {
  const [settingsDrawingId, setSettingsDrawingId] = useState<string | null>(null);
  const [drawingQuery, setDrawingQuery] = useState('');
  const [confirmClearDrawings, setConfirmClearDrawings] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined'
        ? window.localStorage.getItem('meridian_bottom_collapsed') !== 'false'
        : true;
    } catch {
      return true;
    }
  });
  const [height, setHeight] = useState(188);

  useEffect(() => {
    try {
      window.localStorage.setItem('meridian_bottom_collapsed', String(collapsed));
    } catch {
      // Ignore storage write error
    }
  }, [collapsed]);
  const [activeTab, setActiveTab] = useState<BottomTab>('indicators');
  const [now, setNow] = useState(() => new Date());
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [wsStatus, setWsStatus] = useState<ConnectionStatus>(() =>
    marketAdapter.getConnectionStatusForSymbol(activePane.symbol)
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    setWsStatus(marketAdapter.getConnectionStatusForSymbol(activePane.symbol));
    const unsubWs = marketAdapter.onConnectionStatusChangeForSymbol(activePane.symbol, setWsStatus);
    return () => {
      window.clearInterval(timer);
      unsubWs();
    };
  }, [activePane.symbol]);

  const handleResizeMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = height;

    const onMouseMove = (moveEv: MouseEvent) => {
      const delta = startY - moveEv.clientY;
      const clamped = Math.min(380, Math.max(110, startHeight + delta));
      setHeight(clamped);
      if (collapsed) setCollapsed(false);
    };
    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseup', onMouseUp);
    };
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseup', onMouseUp);
  };

  const paneDrawings = useMemo(
    () => drawings.filter((d) => d.paneId === activePane.id && d.symbol === activePane.symbol),
    [drawings, activePane.id, activePane.symbol]
  );
  const filteredPaneDrawings = useMemo(() => {
    const q = drawingQuery.trim().toLowerCase();
    if (!q) return paneDrawings;
    return paneDrawings.filter((d) => {
      const label = (d.name || d.text || getDrawingToolLabel(d.tool)).toLowerCase();
      return label.includes(q) || getDrawingToolLabel(d.tool).toLowerCase().includes(q);
    });
  }, [paneDrawings, drawingQuery]);

  const sessions = useMemo(() => getGlobalSessions(now), [now]);
  const inst = useMemo(() => getInstrumentBySymbol(activePane.symbol), [activePane.symbol]);

  const stats = useMemo(() => {
    if (activeBars.length === 0) return null;
    const first = activeBars[0];
    const last = activeBars[activeBars.length - 1];
    const periodHigh = Math.max(...activeBars.map((b) => b.high));
    const periodLow = Math.min(...activeBars.map((b) => b.low));
    const totalVol = activeBars.reduce((acc, b) => acc + b.volume, 0);
    return {
      barCount: activeBars.length,
      startDate: new Date(first.time * 1000).toLocaleDateString('en-US'),
      endDate: new Date(last.time * 1000).toLocaleDateString('en-US'),
      periodHigh,
      periodLow,
      avgVol: totalVol / activeBars.length,
    };
  }, [activeBars]);

  const triggerPresetRange = (preset: '1D' | '5D' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | 'ALL') => {
    if (activeBars.length === 0) return;
    if (preset === 'ALL') {
      onJumpDateRange({ fromTime: activeBars[0].time, toTime: activeBars[activeBars.length - 1].time, fitAll: true });
      return;
    }
    const lastTime = activeBars[activeBars.length - 1].time;
    const daySec = 86400;
    let fromTime = lastTime - 30 * daySec;
    if (preset === '1D') fromTime = lastTime - daySec;
    else if (preset === '5D') fromTime = lastTime - 5 * daySec;
    else if (preset === '1M') fromTime = lastTime - 30 * daySec;
    else if (preset === '3M') fromTime = lastTime - 90 * daySec;
    else if (preset === '6M') fromTime = lastTime - 180 * daySec;
    else if (preset === '1Y') fromTime = lastTime - 365 * daySec;
    else if (preset === 'YTD') {
      const d = new Date(lastTime * 1000);
      fromTime = Math.floor(new Date(d.getUTCFullYear(), 0, 1).getTime() / 1000);
    }
    onJumpDateRange({ fromTime: Math.max(activeBars[0].time, fromTime), toTime: lastTime });
  };

  const tabs: { id: BottomTab; label: string; count?: number; Icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'indicators', label: 'Indicators', count: activePane.indicators.length, Icon: Layers },
    { id: 'drawings', label: 'Object Tree', count: paneDrawings.length, Icon: PenTool },
    { id: 'sessions', label: 'Sessions', Icon: Clock },
    { id: 'daterange', label: 'Date Range', Icon: Clock },
    { id: 'info', label: 'Chart Info', Icon: Info },
  ];

  const tzLabel = chartSettings?.timezone === 'utc' ? 'UTC' : getLocalUtcLabel();
  const isPct = chartSettings?.priceScaleMode === 'percentage';
  const isLog = chartSettings?.priceScaleMode === 'logarithmic';
  const isAuto = chartSettings?.autoScale !== false;

  return (
    <section
      className="hidden md:flex flex-col px-3.5 pb-2.5 pt-1 shrink-0 select-none z-20"
      aria-label="Trading and chart controls dock"
    >
      {/* Expandable Workspace Drawer above the floating capsule */}
      {!collapsed && (
        <div
          className="meridian-capsule rounded-2xl mb-2 flex flex-col overflow-hidden"
          style={{ height: `${height}px` }}
        >
          {/* Top Resize Drag Handle */}
          <div
            onMouseDown={handleResizeMouseDown}
            className="h-1.5 w-full cursor-row-resize hover:bg-[var(--accent-soft)] transition-colors shrink-0"
            title="Drag to resize panel"
          />

          {/* Drawer Sub-Tabs */}
          <div
            className="flex items-center justify-between px-3 h-9 border-b shrink-0"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {tabs.map(({ id, label, count, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className="flex items-center gap-1.5 h-7 px-2.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                      color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                    {count !== undefined && (
                      <span className="text-[11px] font-mono-tabular opacity-80">{count}</span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="p-1 rounded-full hover:bg-[var(--bg-surface-hover)] transition-colors"
              style={{ color: 'var(--text-secondary)' }}
              title="Collapse drawer"
              aria-label="Collapse drawer"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2.5">
          {activeTab === 'indicators' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Active indicators on {activePane.symbol} ({activePane.timeframe})
                </span>
                <button
                  type="button"
                  onClick={onOpenAddIndicator}
                  className="meridian-btn-primary flex items-center gap-1 h-7 px-3 rounded-full text-xs font-semibold"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Indicator
                </button>
              </div>

              {activePane.indicators.length === 0 ? (
                <div className="py-4 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  No indicators applied to this chart pane.
                </div>
              ) : (
                <div className="divide-y border rounded" style={{ borderColor: 'var(--border-color)' }}>
                  {activePane.indicators.map((ind) => {
                    const schema = INDICATOR_CATALOG.find((c) => c.id === ind.id);
                    return (
                      <div
                        key={ind.uid}
                        className="flex flex-wrap items-center justify-between gap-3 px-3 py-1.5 text-xs"
                        style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="color"
                            value={ind.color}
                            onChange={(e) => onUpdateIndicator(ind.uid, { color: e.target.value })}
                            className="w-5 h-5 rounded cursor-pointer border-0 bg-transparent p-0"
                            title="Indicator color"
                          />
                          <button
                            type="button"
                            onClick={() => onOpenIndicatorSettings?.(ind.uid)}
                            className="font-semibold hover:underline cursor-pointer"
                            style={{ color: 'var(--text-primary)' }}
                            title={`Open ${ind.name} settings`}
                          >
                            {ind.name}
                          </button>
                          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                            {ind.category === 'overlay' ? 'Overlay' : 'Sub-pane'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          {schema?.params.map((p) => (
                            <label key={p.key} className="flex items-center gap-1.5 text-[11px]">
                              <span style={{ color: 'var(--text-secondary)' }}>{p.label}</span>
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
                                className="w-14 h-6 px-1.5 rounded border text-xs font-mono-tabular focus:outline-none"
                                style={{
                                  backgroundColor: 'var(--bg-app)',
                                  borderColor: 'var(--border-color)',
                                  color: 'var(--text-primary)',
                                }}
                              />
                            </label>
                          ))}

                          <label className="flex items-center gap-1.5 text-[11px]">
                            <span style={{ color: 'var(--text-secondary)' }}>Width</span>
                            <select
                              value={ind.lineWidth}
                              onChange={(e) =>
                                onUpdateIndicator(ind.uid, { lineWidth: Number(e.target.value) })
                              }
                              className="h-6 px-1.5 rounded border text-xs font-mono-tabular focus:outline-none"
                              style={{
                                backgroundColor: 'var(--bg-app)',
                                borderColor: 'var(--border-color)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <option value={1}>1px</option>
                              <option value={2}>2px</option>
                              <option value={3}>3px</option>
                              <option value={4}>4px</option>
                            </select>
                          </label>

                          <button
                            type="button"
                            onClick={() => onUpdateIndicator(ind.uid, { visible: !ind.visible })}
                            className="p-1 rounded hover:bg-[var(--bg-surface-hover)]"
                            style={{ color: 'var(--text-secondary)' }}
                            title={ind.visible ? 'Hide indicator' : 'Show indicator'}
                          >
                            {ind.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>

                          <button
                            type="button"
                            onClick={() => onRemoveIndicator(ind.uid)}
                            className="p-1 rounded hover:bg-[var(--bg-surface-hover)] hover:text-[var(--bearish)]"
                            style={{ color: 'var(--text-secondary)' }}
                            title="Remove indicator"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'drawings' && (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="text-xs font-semibold flex items-center gap-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <PenTool className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                  Object Tree · {activePane.symbol}
                  <span
                    className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-full"
                    style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
                  >
                    {paneDrawings.length}
                  </span>
                </span>
                <div className="flex items-center gap-2">
                  {paneDrawings.length > 0 && (
                    <div
                      className="flex items-center gap-1.5 h-7 px-2 rounded-lg border focus-within:border-[var(--accent-primary)] transition-colors"
                      style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderColor: 'var(--border-color)',
                      }}
                    >
                      <Search className="w-3 h-3 shrink-0" style={{ color: 'var(--text-muted)' }} />
                      <input
                        type="text"
                        value={drawingQuery}
                        onChange={(e) => setDrawingQuery(e.target.value)}
                        placeholder="Search objects..."
                        className="w-32 bg-transparent text-[11px] focus:outline-none"
                      />
                    </div>
                  )}
                  {paneDrawings.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!confirmClearDrawings) {
                          setConfirmClearDrawings(true);
                          window.setTimeout(() => setConfirmClearDrawings(false), 2500);
                          return;
                        }
                        setConfirmClearDrawings(false);
                        onClearDrawings();
                      }}
                      className="h-7 px-2.5 rounded-lg border text-[11px] font-semibold hover:bg-[var(--bg-surface-hover)] transition-colors"
                      style={{
                        borderColor: confirmClearDrawings
                          ? 'var(--bearish)'
                          : 'var(--border-color)',
                        color: 'var(--bearish)',
                        backgroundColor: confirmClearDrawings ? 'var(--bearish-soft)' : undefined,
                      }}
                      title="Clear all drawing objects on this chart"
                    >
                      {confirmClearDrawings ? 'Confirm clear?' : 'Clear All'}
                    </button>
                  )}
                </div>
              </div>

              {paneDrawings.length === 0 ? (
                <div
                  className="py-4 text-center text-xs rounded-xl border border-dashed"
                  style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
                >
                  No drawing objects yet. Select a tool from the left toolbar to annotate the chart.
                </div>
              ) : filteredPaneDrawings.length === 0 ? (
                <div
                  className="py-4 text-center text-xs rounded-xl border border-dashed"
                  style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
                >
                  No objects match &ldquo;{drawingQuery}&rdquo;.
                </div>
              ) : (
                <div
                  className="divide-y border rounded-xl overflow-hidden"
                  style={{
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'var(--bg-panel)',
                  }}
                >
                  {filteredPaneDrawings
                    .map((d) => {
                    const lastClose = activeBars[activeBars.length - 1]?.close || 0;
                    const alertable =
                      d.tool === 'hline' ||
                      d.tool === 'hray' ||
                      d.tool === 'cross-line' ||
                      d.tool === 'trendline' ||
                      d.tool === 'extended-line' ||
                      d.tool === 'info-line' ||
                      d.tool === 'long-position' ||
                      d.tool === 'short-position';
                    return (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-3 px-3 py-1.5 text-xs"
                        style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <input
                            type="color"
                            value={d.color}
                            onChange={(e) => onUpdateDrawingColor(d.id, e.target.value)}
                            className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
                            title="Drawing color"
                          />
                          <button
                            type="button"
                            onClick={() => onUpdateDrawing && setSettingsDrawingId(d.id)}
                            className={`font-semibold truncate ${onUpdateDrawing ? 'hover:underline cursor-pointer' : ''}`}
                            style={{ color: 'var(--text-primary)' }}
                            title={onUpdateDrawing ? 'Click to rename or edit tool settings' : undefined}
                          >
                            {d.name || getDrawingToolLabel(d.tool)}
                          </button>
                          {d.name && (
                            <span className="text-[10px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                              {getDrawingToolLabel(d.tool)}
                            </span>
                          )}
                          {d.locked && (
                            <span className="text-[10px] font-medium" style={{ color: 'var(--accent-primary)' }}>
                              Locked
                            </span>
                          )}
                          {d.text && (
                            <span className="truncate text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                              "{d.text}"
                            </span>
                          )}
                          <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
                            @ {formatPrice(d.points[0]?.price ?? 0, inst.precision)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          {alertable && onAddAlert && (
                            <button
                              type="button"
                              onClick={() => {
                                let p = d.points[0]?.price ?? 0;
                                if (
                                  (d.tool === 'trendline' ||
                                    d.tool === 'extended-line' ||
                                    d.tool === 'info-line') &&
                                  d.points.length >= 2 &&
                                  activeBars.length > 0
                                ) {
                                  const dt = d.points[1].time - d.points[0].time;
                                  const lastT = activeBars[activeBars.length - 1].time;
                                  if (Math.abs(dt) > 0) {
                                    p = d.points[0].price + ((d.points[1].price - d.points[0].price) / dt) * (lastT - d.points[0].time);
                                  }
                                }
                                if (p <= 0 || !Number.isFinite(p)) return;
                                const rounded = Number(p.toFixed(inst.precision));
                                onAddAlert(
                                  activePane.symbol,
                                  lastClose > 0 && rounded < lastClose ? 'below' : 'above',
                                  rounded,
                                  d.text || `From ${getDrawingToolLabel(d.tool)}`
                                );
                              }}
                              className="p-1 rounded hover:bg-[var(--bg-surface-hover)]"
                              style={{ color: 'var(--accent-primary)' }}
                              title="Create price alert from object"
                            >
                              <Bell className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {onToggleDrawingLock && (
                            <button
                              type="button"
                              onClick={() => onToggleDrawingLock(d.id)}
                              className="p-1 rounded hover:bg-[var(--bg-surface-hover)]"
                              style={{
                                color: d.locked ? 'var(--accent-primary)' : 'var(--text-secondary)',
                              }}
                              title={d.locked ? 'Unlock object' : 'Lock object'}
                            >
                              {d.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onToggleDrawingVisibility(d.id)}
                            className="p-1 rounded hover:bg-[var(--bg-surface-hover)]"
                            style={{ color: 'var(--text-secondary)' }}
                            title={d.visible ? 'Hide object' : 'Show object'}
                          >
                            {d.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          </button>
                          {onUpdateDrawing && (
                            <button
                              type="button"
                              onClick={() => setSettingsDrawingId(d.id)}
                              className="p-1 rounded hover:bg-[var(--bg-surface-hover)]"
                              style={{ color: 'var(--text-secondary)' }}
                              title="Tool name & settings"
                              aria-label="Tool settings"
                            >
                              <Settings className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onRemoveDrawing(d.id)}
                            className="p-1 rounded hover:bg-[var(--bg-surface-hover)] hover:text-[var(--bearish)]"
                            style={{ color: 'var(--text-secondary)' }}
                            title="Delete object"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {settingsDrawingId && onUpdateDrawing && typeof document !== 'undefined' && (() => {
                    const targetDrw = paneDrawings.find((dr) => dr.id === settingsDrawingId);
                    if (!targetDrw) return null;
                    return createPortal(
                      <DrawingSettingsModal
                        drawing={targetDrw}
                        precision={inst.precision}
                        onUpdate={onUpdateDrawing}
                        onRemove={onRemoveDrawing}
                        onClose={() => setSettingsDrawingId(null)}
                        snapMode={
                          chartSettings?.snapMode ||
                          (chartSettings?.magnetMode ? 'weak' : 'off')
                        }
                        angleSnap={Boolean(chartSettings?.angleSnap)}
                        onSetSnapMode={
                          onUpdateChartSettings
                            ? (mode) =>
                                onUpdateChartSettings({
                                  snapMode: mode,
                                  magnetMode: mode !== 'off',
                                })
                            : undefined
                        }
                        onToggleAngleSnap={
                          onUpdateChartSettings
                            ? () =>
                                onUpdateChartSettings({
                                  angleSnap: !chartSettings?.angleSnap,
                                })
                            : undefined
                        }
                      />,
                      document.body
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {activeTab === 'sessions' && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {sessions.map((s) => (
                <div
                  key={s.city}
                  className="p-2.5 rounded border flex flex-col gap-1"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--border-color)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {s.city} ({s.exchange})
                    </span>
                    <span
                      className="text-[11px] font-medium"
                      style={{ color: s.isOpen ? 'var(--bullish)' : 'var(--text-muted)' }}
                    >
                      {s.isOpen ? 'Open' : 'Closed'}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
                    {s.hoursUtc}
                  </span>
                </div>
              ))}
              <div
                className="col-span-2 lg:col-span-4 px-2.5 py-1.5 rounded border flex items-center justify-between text-xs"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                <span style={{ color: 'var(--text-secondary)' }}>
                  Active Instrument Schedule ({inst.symbol})
                </span>
                <span className="font-mono-tabular font-medium" style={{ color: 'var(--text-primary)' }}>
                  {inst.exchange} · {inst.tradingSession}
                </span>
              </div>
            </div>
          )}

          {activeTab === 'daterange' && (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium mr-2" style={{ color: 'var(--text-secondary)' }}>
                  Quick Jump:
                </span>
                {(['1D', '5D', '1M', '3M', '6M', 'YTD', '1Y', 'ALL'] as const).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => triggerPresetRange(preset)}
                    className="h-7 px-3 rounded border text-xs font-mono-tabular font-medium hover:bg-[var(--bg-surface-hover)] transition-colors"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-panel)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!customFrom || !customTo) return;
                  const fromTime = Math.floor(new Date(customFrom).getTime() / 1000);
                  const toTime = Math.floor(new Date(customTo).getTime() / 1000) + 86399;
                  if (Number.isFinite(fromTime) && Number.isFinite(toTime) && toTime > fromTime) {
                    onJumpDateRange({ fromTime, toTime });
                  }
                }}
                className="flex items-center gap-2"
              >
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Custom:
                </span>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="h-7 px-2 rounded border text-xs font-mono-tabular"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>to</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="h-7 px-2 rounded border text-xs font-mono-tabular"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--border-color)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  className="h-7 px-3 rounded text-xs font-medium text-white"
                  style={{ backgroundColor: 'var(--accent-primary)' }}
                >
                  Apply
                </button>
              </form>
            </div>
          )}

          {activeTab === 'info' && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div
                className="p-2.5 rounded border"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                <div className="text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  Instrument
                </div>
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {inst.symbol} · {inst.name}
                </div>
                <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {ASSET_CLASS_LABELS[inst.assetClass]} · {inst.exchange} · {inst.currency}
                </div>
              </div>

              <div
                className="p-2.5 rounded border"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                <div className="text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  Data Source Transparency
                </div>
                <div
                  className="font-semibold"
                  style={{
                    color:
                      activeMarketStatus === 'closed' && activeSource !== 'live'
                        ? 'var(--text-primary)'
                        : activeSource === 'live' || wsStatus === 'connected'
                          ? 'var(--bullish)'
                          : wsStatus === 'reconnecting'
                            ? '#d97706'
                            : 'var(--text-primary)',
                  }}
                >
                  {activeMarketStatus === 'closed' && activeSource !== 'live'
                    ? 'Market Closed · Last Close'
                    : activeSource === 'live' || wsStatus === 'connected'
                      ? 'Live Market Feed'
                      : wsStatus === 'reconnecting'
                        ? 'Live Feed · Reconnecting'
                        : 'Historical Market Data'}
                </div>
                <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                  {activeProvider} · Stream: {wsStatus}
                </div>
              </div>

              <div
                className="p-2.5 rounded border"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                <div className="text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  Loaded Window ({stats?.barCount ?? 0} bars)
                </div>
                <div className="font-mono-tabular font-medium" style={{ color: 'var(--text-primary)' }}>
                  {stats ? `${stats.startDate} – ${stats.endDate}` : '—'}
                </div>
                <div className="text-[11px] font-mono-tabular mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  {stats
                    ? `H: ${formatPrice(stats.periodHigh, inst.precision)} · L: ${formatPrice(stats.periodLow, inst.precision)}`
                    : '—'}
                </div>
              </div>

              <div
                className="p-2.5 rounded border"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                <div className="text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  Contract Specs &amp; Shortcuts
                </div>
                <div className="font-mono-tabular" style={{ color: 'var(--text-primary)' }}>
                  Tick: {inst.tickSize} · Avg Vol: {stats ? formatCompactVolume(stats.avgVol) : '—'}
                </div>
                <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Ctrl+K Search · Ctrl+Z Undo · Esc Cursor
                </div>
              </div>
            </div>
          )}
          </div>
        </div>
      )}

      {/* Floating Bottom Trading & Scale Capsule (Matched to Reference) */}
      <div className="meridian-capsule rounded-full h-11 px-2 flex items-center justify-between gap-2">
        {/* Left: Positions pill + Orders + Trades + History */}
        <div className="flex items-center gap-1 lg:gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => onOpenPaperTrading?.()}
            className="meridian-pill-active meridian-pressable h-8 px-3.5 rounded-full text-xs font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>Positions</span>
            <span
              className="min-w-[18px] h-[18px] px-1.5 rounded-full text-[11px] font-mono-tabular font-semibold inline-flex items-center justify-center"
              style={{ backgroundColor: 'rgba(255, 255, 255, 0.22)', color: '#ffffff' }}
            >
              {openPositionsCount}
            </span>
          </button>

          <span className="h-5 w-px mx-0.5 shrink-0" style={{ backgroundColor: 'var(--border-color)' }} />

          <button
            type="button"
            onClick={() => onOpenPaperTrading?.()}
            className="meridian-pressable h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-primary)' }} />
            <span>Orders</span>
            <span
              className="min-w-[18px] h-[18px] px-1.5 rounded-full text-[11px] font-mono-tabular font-semibold inline-flex items-center justify-center"
              style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
            >
              {pendingOrdersCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenPaperTrading?.()}
            className="meridian-pressable h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-primary)' }}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-primary)' }} />
            <span>Trades</span>
          </button>

          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="meridian-pressable h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: !collapsed ? 'var(--accent-soft)' : 'transparent',
              color: !collapsed ? 'var(--accent-primary)' : 'var(--text-primary)',
            }}
            aria-expanded={!collapsed}
            title="Toggle indicators, object tree, sessions, and chart info drawer"
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>History</span>
            {collapsed ? (
              <ChevronUp className="w-3 h-3 opacity-60" />
            ) : (
              <ChevronDown className="w-3 h-3 opacity-80" />
            )}
          </button>

          {onOpenMt5 && (
            <button
              type="button"
              onClick={() => onOpenMt5()}
              className="meridian-pressable h-8 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[var(--bg-surface-hover)]"
              style={{
                backgroundColor: mt5Connected ? 'var(--bullish-soft)' : 'transparent',
                color: mt5Connected ? 'var(--bullish)' : 'var(--text-primary)',
              }}
              title={mt5Connected ? 'MetaTrader 5 Connected' : 'Open MetaTrader 5 Broker Terminal'}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span>MT5</span>
              {mt5Connected && (
                <span className="text-[11px] font-mono-tabular font-semibold">
                  {mt5PositionsCount}
                </span>
              )}
            </button>
          )}
        </div>

        {/* Right: Timezone Pill + % / log / auto + Fullscreen */}
        <div className="flex items-center gap-1 lg:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              onUpdateChartSettings?.({
                timezone: chartSettings?.timezone === 'utc' ? 'local' : 'utc',
              })
            }
            className="meridian-pressable h-7 px-3 rounded-full text-xs font-mono-tabular font-medium flex items-center gap-1.5 whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--text-primary)',
            }}
            title="Toggle Local vs UTC timezone"
          >
            <span>{tzLabel}</span>
            <ChevronDown className="w-3 h-3" style={{ color: 'var(--text-secondary)' }} />
          </button>

          <span className="h-5 w-px mx-0.5 shrink-0" style={{ backgroundColor: 'var(--border-color)' }} />

          <button
            type="button"
            onClick={() =>
              onUpdateChartSettings?.({
                priceScaleMode: isPct ? 'normal' : 'percentage',
              })
            }
            className="meridian-pressable h-7 px-2 rounded-full text-xs font-semibold transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: isPct ? 'var(--accent-soft)' : 'transparent',
              color: isPct ? 'var(--accent-primary)' : 'var(--text-primary)',
            }}
            title="Percentage price scale"
            aria-pressed={isPct}
          >
            %
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateChartSettings?.({
                priceScaleMode: isLog ? 'normal' : 'logarithmic',
              })
            }
            className="meridian-pressable h-7 px-2.5 rounded-full text-xs font-semibold transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: isLog ? 'var(--accent-soft)' : 'transparent',
              color: isLog ? 'var(--accent-primary)' : 'var(--text-primary)',
            }}
            title="Logarithmic price scale"
            aria-pressed={isLog}
          >
            log
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateChartSettings?.({
                autoScale: !isAuto,
              })
            }
            className="meridian-pressable h-7 px-2.5 rounded-full text-xs font-semibold transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: isAuto ? 'var(--accent-soft)' : 'transparent',
              color: isAuto ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
            title="Auto-fit price scale"
            aria-pressed={isAuto}
          >
            auto
          </button>

          <button
            type="button"
            onClick={() => onToggleFullscreen?.()}
            className="meridian-btn-icon w-8 h-8"
            style={{
              backgroundColor: isFullscreen ? 'var(--accent-soft)' : 'transparent',
              color: isFullscreen ? 'var(--accent-primary)' : 'var(--text-primary)',
            }}
            title={isFullscreen ? 'Exit fullview (Esc)' : 'Fullview chart'}
            aria-label={isFullscreen ? 'Exit fullview' : 'Fullview chart'}
            aria-pressed={isFullscreen}
          >
            {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>
    </section>
  );
};

export const BottomPanel = React.memo(BottomPanelInner);
