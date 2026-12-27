import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Eye,
  EyeOff,
  Layers,
  LayoutGrid,
  Magnet,
  Monitor,
  Moon,
  Palette,
  Redo2,
  RotateCcw,
  Star,
  Sun,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { ChartCustomSettings, DrawingTool, ThemeMode, ThemeTokens } from '../types/market';
import { DRAWING_TOOL_MAP, TRADINGVIEW_TOOL_GROUPS } from '../data/drawingTools';
import { DrawingLineStyle } from './LeftDrawingToolbar';
import {
  TvCursorIcon,
  TvEraserIcon,
  TvFibonacciIcon,
  TvGripDotsIcon,
  TvHLineIcon,
  TvLongPositionIcon,
  TvMeasureIcon,
  TvRectangleIcon,
  TvShortPositionIcon,
  TvTextIcon,
  TvTrendAngleIcon,
  TvTrendlineIcon,
} from './TradingViewIcons';

interface FloatingChartToolbarProps {
  visible: boolean;
  onClose: () => void;
  activeTool: DrawingTool;
  onSelectTool: (tool: DrawingTool) => void;
  drawingColor: string;
  onChangeDrawingColor: (color: string) => void;
  drawingLineWidth: number;
  onChangeDrawingLineWidth: (w: number) => void;
  drawingLineStyle: DrawingLineStyle;
  onChangeDrawingLineStyle: (s: DrawingLineStyle) => void;
  drawingsVisible: boolean;
  onToggleDrawingsVisible: () => void;
  themeMode: ThemeMode;
  effectiveMode: 'light' | 'dark';
  themeTokens: ThemeTokens;
  chartSettings: ChartCustomSettings;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onUpdateChartSettings: (patch: Partial<ChartCustomSettings>) => void;
  onResetChartColors: () => void;
  onToggleMagnet?: () => void;
  snapMode?: 'off' | 'weak' | 'strong';
  magnetMode?: boolean;
  angleSnap?: boolean;
  onSetSnapMode?: (mode: 'off' | 'weak' | 'strong') => void;
  onToggleAngleSnap?: () => void;
  onApplyDrawingStyleToAll?: (patch: {
    color?: string;
    lineWidth?: number;
    lineStyle?: DrawingLineStyle;
  }) => void;
  drawingCount?: number;
  indicatorCount?: number;
  onClearPaneDrawings?: () => void;
  onClearPaneIndicators?: () => void;
  onClearAllPaneObjects?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}

const QUICK_FLOAT_TOOLS: {
  id: DrawingTool;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'cursor', label: 'Cursor', Icon: TvCursorIcon },
  { id: 'trendline', label: 'Trend Line', Icon: TvTrendlineIcon },
  { id: 'hline', label: 'Horizontal Line', Icon: TvHLineIcon },
  { id: 'fibonacci', label: 'Fib Retracement', Icon: TvFibonacciIcon },
  { id: 'long-position', label: 'Long Position', Icon: TvLongPositionIcon },
  { id: 'short-position', label: 'Short Position', Icon: TvShortPositionIcon },
  { id: 'rectangle', label: 'Rectangle', Icon: TvRectangleIcon },
  { id: 'text', label: 'Text', Icon: TvTextIcon },
  { id: 'measure', label: 'Measure', Icon: TvMeasureIcon },
  { id: 'eraser', label: 'Eraser', Icon: TvEraserIcon },
];

const QUICK_DRAW_COLORS = ['#c2410c', '#0b8a4b', '#d97706', '#d92d3b', '#a16207', '#1c1917'];
const QUICK_BG_LIGHT = ['#fdfcfa', '#ffffff', '#f5f3ef'];
const QUICK_BG_DARK = ['#13100e', '#14110f', '#1a1613'];

const FLOAT_FAVORITES_KEY = 'meridian_favorite_drawing_tools_v1';
const DEFAULT_FLOAT_FAVORITES: DrawingTool[] = [
  'trendline',
  'hline',
  'fibonacci',
  'rectangle',
  'text',
];

function loadFloatFavorites(): DrawingTool[] {
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(FLOAT_FAVORITES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (id): id is DrawingTool =>
              typeof id === 'string' && Boolean(DRAWING_TOOL_MAP[id as DrawingTool])
          );
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return [...DEFAULT_FLOAT_FAVORITES];
}

export const FloatingChartToolbar: React.FC<FloatingChartToolbarProps> = ({
  visible,
  onClose,
  activeTool,
  onSelectTool,
  drawingColor,
  onChangeDrawingColor,
  drawingLineWidth,
  onChangeDrawingLineWidth,
  drawingLineStyle,
  onChangeDrawingLineStyle,
  drawingsVisible,
  onToggleDrawingsVisible,
  themeMode,
  effectiveMode,
  themeTokens,
  chartSettings,
  onChangeThemeMode,
  onUpdateChartSettings,
  onResetChartColors,
  onToggleMagnet,
  snapMode,
  magnetMode = false,
  angleSnap = false,
  onSetSnapMode,
  onToggleAngleSnap,
  onApplyDrawingStyleToAll,
  drawingCount = 0,
  indicatorCount = 0,
  onClearPaneDrawings,
  onClearPaneIndicators,
  onClearAllPaneObjects,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
}) => {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [subPanel, setSubPanel] = useState<
    null | 'allTools' | 'style' | 'colors' | 'favorites' | 'delete'
  >(null);
  const [confirmDeleteAction, setConfirmDeleteAction] = useState<
    'drawings' | 'indicators' | 'all' | null
  >(null);

  useEffect(() => {
    if (subPanel !== 'delete') setConfirmDeleteAction(null);
  }, [subPanel]);
  const [favoriteTools, setFavoriteTools] = useState<DrawingTool[]>(loadFloatFavorites);

  const toggleFavoriteTool = (toolId: DrawingTool) => {
    setFavoriteTools((prev) => {
      const exists = prev.includes(toolId);
      const next = exists ? prev.filter((id) => id !== toolId) : [...prev, toolId];
      try {
        window.localStorage.setItem(FLOAT_FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const resolvedSnapMode: 'off' | 'weak' | 'strong' =
    snapMode ?? (magnetMode || chartSettings.magnetMode ? 'weak' : 'off');
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  // Keep toolbar on the left side by default so the right price scale and latest live candle stay completely clear on mobile
  useEffect(() => {
    if (!visible) return;
    const handleResize = () => {
      const parent = barRef.current?.parentElement;
      const bar = barRef.current;
      if (!parent || !bar || pos === null) return;
      const pr = parent.getBoundingClientRect();
      const br = bar.getBoundingClientRect();
      const maxX = Math.max(4, pr.width - br.width - 72);
      if (pos.x > maxX) {
        setPos((prev) => (prev ? { ...prev, x: maxX } : null));
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [visible, pos]);

  const handleGripPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const bar = barRef.current;
    const parent = bar?.parentElement;
    if (!bar || !parent) return;
    const parentRect = parent.getBoundingClientRect();
    const barRect = bar.getBoundingClientRect();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: barRect.left - parentRect.left,
      origY: barRect.top - parentRect.top,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleGripPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || !barRef.current?.parentElement) return;
    const parentRect = barRef.current.parentElement.getBoundingClientRect();
    const barRect = barRef.current.getBoundingClientRect();
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const nextX = Math.min(
      Math.max(4, dragRef.current.origX + dx),
      Math.max(4, parentRect.width - barRect.width - 4)
    );
    const nextY = Math.min(
      Math.max(4, dragRef.current.origY + dy),
      Math.max(4, parentRect.height - Math.min(barRect.height, 260) - 4)
    );
    setPos({ x: nextX, y: nextY });
  };

  const handleGripPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  if (!visible) return null;

  const activeBg =
    (chartSettings.useCustomChartColors && chartSettings.chartBgOverride) || themeTokens.chartBg;
  const activeBull =
    (chartSettings.useCustomChartColors && chartSettings.bullishOverride) ||
    themeTokens.bullishColor;
  const activeBear =
    (chartSettings.useCustomChartColors && chartSettings.bearishOverride) ||
    themeTokens.bearishColor;

  const openLeftSide = pos ? pos.x > 190 : false;

  const isExtraToolActive =
    activeTool !== 'cursor' &&
    !QUICK_FLOAT_TOOLS.some((t) => t.id === activeTool) &&
    Boolean(DRAWING_TOOL_MAP[activeTool]);

  const popoverPanel = subPanel ? (
    <div
      className={`${
        subPanel === 'allTools' || subPanel === 'favorites' || subPanel === 'delete'
          ? 'w-[292px] max-w-[calc(100vw-72px)] max-h-[calc(100%-4px)] overflow-y-auto overscroll-contain touch-pan-y p-3'
          : 'w-60 max-w-[calc(100vw-72px)] max-h-[calc(100%-4px)] overflow-y-auto overscroll-contain p-3'
      } rounded-xl border shadow-xl flex flex-col gap-2.5 text-xs shrink-0`}
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-color)',
        boxShadow: 'var(--shadow-popover)',
        WebkitOverflowScrolling: 'touch',
      }}
      onTouchStart={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {subPanel === 'favorites' ? (
        <div className="flex flex-col gap-2">
          <div
            className="flex items-center justify-between border-b pb-1.5"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <span
              className="font-semibold text-[11px] flex items-center gap-1.5"
              style={{ color: 'var(--text-primary)' }}
            >
              <Star className="w-3.5 h-3.5" style={{ color: '#d97706' }} fill="currentColor" />
              Favorite Tools ({favoriteTools.length})
            </span>
            <button
              type="button"
              onClick={() => setSubPanel('allTools')}
              className="text-[10px] font-semibold"
              style={{ color: 'var(--accent-primary)' }}
            >
              Edit
            </button>
          </div>
          {favoriteTools.length === 0 ? (
            <div
              className="rounded-lg border border-dashed p-3 text-center text-[10.5px] leading-relaxed"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
            >
              No favorites yet. Open <strong>All Tools</strong> and tap the star beside a tool to
              pin it here for fast access.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-1">
              {favoriteTools.map((toolId) => {
                const item = DRAWING_TOOL_MAP[toolId];
                if (!item) return null;
                const Icon = item.Icon;
                const active = activeTool === item.id;
                return (
                  <div
                    key={item.id}
                    className="flex items-center gap-0.5 rounded-lg border transition-colors"
                    style={{
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectTool(item.id);
                        setSubPanel(null);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-1.5 px-2 py-2 text-left text-[11px]"
                      style={{
                        color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                      }}
                      title={item.label}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleFavoriteTool(item.id)}
                      className="w-6 h-7 flex items-center justify-center shrink-0"
                      style={{ color: '#d97706' }}
                      title="Remove from favorites"
                      aria-label={`Remove ${item.label} from favorites`}
                    >
                      <Star className="w-3 h-3" fill="currentColor" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : subPanel === 'allTools' ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between border-b pb-1.5" style={{ borderColor: 'var(--border-color)' }}>
            <span className="font-semibold text-[11px]" style={{ color: 'var(--text-primary)' }}>
              All TradingView Tools
            </span>
            <button
              type="button"
              onClick={() => setSubPanel(null)}
              className="p-0.5 rounded hover:bg-[var(--bg-surface-hover)]"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Close all tools menu"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div
            className="rounded-lg border px-2 py-1.5 text-[10px] leading-snug"
            style={{
              borderColor: 'var(--border-color)',
              backgroundColor: 'var(--bg-app)',
              color: 'var(--text-secondary)',
            }}
          >
            Tap the star beside any tool to pin it to Favorites.
          </div>
          {TRADINGVIEW_TOOL_GROUPS.filter(
            (g) => g.groupId !== 'cursor' && g.groupId !== 'measure' && g.groupId !== 'eraser'
          ).map((group) => (
            <div key={group.groupId} className="flex flex-col gap-1">
              <span
                className="text-[10.5px] font-semibold uppercase tracking-wide"
                style={{ color: 'var(--text-muted)' }}
              >
                {group.label}
              </span>
              <div className="flex flex-col gap-1">
                {group.items.map((item) => {
                  const Icon = item.Icon;
                  const active = activeTool === item.id;
                  const isFavorite = favoriteTools.includes(item.id);
                  return (
                    <div
                      key={item.id}
                      className="flex items-center gap-0.5 rounded-lg border transition-colors"
                      style={{
                        borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTool(item.id);
                          setSubPanel(null);
                        }}
                        className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-2 text-left text-[11px]"
                        style={{
                          color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                        }}
                        title={item.label}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFavoriteTool(item.id)}
                        className="w-7 h-8 flex items-center justify-center shrink-0"
                        style={{
                          color: isFavorite ? '#d97706' : 'var(--text-muted)',
                          opacity: isFavorite ? 1 : 0.7,
                        }}
                        title={isFavorite ? 'Remove from favorites' : 'Pin to favorites'}
                        aria-label={
                          isFavorite
                            ? `Remove ${item.label} from favorites`
                            : `Pin ${item.label} to favorites`
                        }
                        aria-pressed={isFavorite}
                      >
                        <Star className="w-3.5 h-3.5" fill={isFavorite ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {(drawingCount + indicatorCount > 0 || onClearPaneDrawings || onClearPaneIndicators) && (
            <button
              type="button"
              onClick={() => setSubPanel('delete')}
              className="flex items-center justify-center gap-1.5 h-9 rounded-lg border text-[11px] font-semibold"
              style={{
                borderColor: 'var(--border-color)',
                color: 'var(--bearish)',
                backgroundColor: 'var(--bg-app)',
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete / clear chart objects ({drawingCount + indicatorCount})
            </button>
          )}
        </div>
      ) : subPanel === 'delete' ? (
        <div className="flex flex-col gap-2">
          <div
            className="flex items-center justify-between gap-2 border-b pb-1.5"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <div className="min-w-0">
              <div className="font-semibold text-[11px] flex items-center gap-1.5" style={{ color: 'var(--text-primary)' }}>
                <Trash2 className="w-3.5 h-3.5" style={{ color: 'var(--bearish)' }} />
                Delete from chart
              </div>
              <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Active chart only · tap twice to confirm
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubPanel(null)}
              className="meridian-btn-icon w-7 h-7 shrink-0"
              aria-label="Close delete menu"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {(
            [
              {
                key: 'drawings' as const,
                title: 'Delete all drawings',
                count: drawingCount,
                Icon: Trash2,
                action: onClearPaneDrawings,
                available: drawingCount > 0 && Boolean(onClearPaneDrawings),
              },
              {
                key: 'indicators' as const,
                title: 'Delete all indicators',
                count: indicatorCount,
                Icon: Activity,
                action: onClearPaneIndicators,
                available: indicatorCount > 0 && Boolean(onClearPaneIndicators),
              },
              {
                key: 'all' as const,
                title: 'Delete drawings & indicators',
                count: drawingCount + indicatorCount,
                Icon: Layers,
                action:
                  onClearAllPaneObjects ||
                  (() => {
                    onClearPaneDrawings?.();
                    onClearPaneIndicators?.();
                  }),
                available:
                  drawingCount + indicatorCount > 0 &&
                  Boolean(onClearAllPaneObjects || onClearPaneIndicators || onClearPaneDrawings),
              },
            ]
          ).map((item, idx) => {
            const confirming = confirmDeleteAction === item.key;
            const Icon = item.Icon;
            return (
              <button
                key={item.key}
                type="button"
                disabled={!item.available}
                onClick={() => {
                  if (!item.available) return;
                  if (!confirming) {
                    setConfirmDeleteAction(item.key);
                    return;
                  }
                  setConfirmDeleteAction(null);
                  setSubPanel(null);
                  item.action?.();
                }}
                className="meridian-pressable w-full min-h-[44px] px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 text-left disabled:opacity-40"
                style={{
                  borderColor: confirming ? 'var(--bearish)' : 'var(--border-color)',
                  backgroundColor: confirming ? 'var(--bearish-soft)' : 'var(--bg-app)',
                  color: confirming ? 'var(--bearish)' : 'var(--text-primary)',
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: confirming ? 'var(--bearish)' : 'var(--bg-surface)',
                      color: confirming ? '#ffffff' : 'var(--bearish)',
                    }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11px] font-semibold leading-tight">
                      {confirming
                        ? `Confirm delete ${item.key === 'all' ? 'both' : item.key}?`
                        : item.title}
                    </span>
                    <span
                      className="block text-[10px] font-mono-tabular mt-0.5"
                      style={{ color: confirming ? 'var(--bearish)' : 'var(--text-muted)' }}
                    >
                      {item.count} {item.count === 1 ? 'object' : 'objects'}
                      {idx === 2 && item.count > 0 ? ' total' : ''}
                    </span>
                  </span>
                </span>
                <span
                  className="text-[10px] font-semibold shrink-0"
                  style={{ color: confirming ? 'var(--bearish)' : 'var(--text-muted)' }}
                >
                  {confirming ? 'Tap again' : item.count > 0 ? 'Delete' : 'Empty'}
                </span>
              </button>
            );
          })}
        </div>
      ) : subPanel === 'style' ? (
        <>
          <div
            className="flex items-center justify-between border-b pb-1.5"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <span className="font-semibold text-[11px]" style={{ color: 'var(--text-primary)' }}>
              Stroke Style
            </span>
            <label
              className="relative h-6 px-2 rounded-full border text-[10px] font-mono-tabular flex items-center gap-1.5 cursor-pointer overflow-hidden"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-secondary)',
              }}
            >
              <span
                className="w-3 h-3 rounded-full border"
                style={{ backgroundColor: drawingColor, borderColor: 'var(--border-color)' }}
              />
              <span className="uppercase">{drawingColor}</span>
              <input
                type="color"
                value={drawingColor}
                onChange={(e) => onChangeDrawingColor(e.target.value)}
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                aria-label="Custom drawing color"
              />
            </label>
          </div>
          <div className="grid grid-cols-6 gap-1">
            {QUICK_DRAW_COLORS.map((c) => {
              const active = drawingColor.toLowerCase() === c.toLowerCase();
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChangeDrawingColor(c)}
                  className="h-6 rounded-md border"
                  style={{
                    backgroundColor: c,
                    borderColor: active ? 'var(--text-primary)' : 'transparent',
                    borderWidth: active ? '2px' : '1px',
                  }}
                  aria-label={`Select color ${c}`}
                />
              );
            })}
          </div>
          <div>
            <div className="text-[10px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Thickness
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[1, 1.75, 2.5, 4].map((w) => {
                const active = Math.abs(drawingLineWidth - w) < 0.2;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onChangeDrawingLineWidth(w)}
                    className="h-7 rounded-md border flex items-center justify-center"
                    style={{
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                    }}
                    title={`${w}px`}
                  >
                    <span
                      className="w-5 rounded-full"
                      style={{ height: `${Math.max(1, Math.min(4, w))}px`, backgroundColor: 'currentColor' }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              Line Style
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(['solid', 'dashed', 'dotted'] as const).map((s) => {
                const active = drawingLineStyle === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onChangeDrawingLineStyle(s)}
                    className="h-7 rounded-md border text-[10px] capitalize"
                    style={{
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                      color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>
          {onApplyDrawingStyleToAll && (
            <button
              type="button"
              onClick={() =>
                onApplyDrawingStyleToAll({
                  color: drawingColor,
                  lineWidth: drawingLineWidth,
                  lineStyle: drawingLineStyle,
                })
              }
              className="meridian-btn-secondary w-full h-8 rounded-lg text-[11px] font-semibold"
            >
              Apply style to all tools
            </button>
          )}
          {(onSetSnapMode || onToggleMagnet || onToggleAngleSnap) && (
            <div
              className="flex flex-col gap-2 pt-2 border-t"
              style={{ borderColor: 'var(--border-color)' }}
            >
              <span className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                Drawing Aids
              </span>
              {onSetSnapMode ? (
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'off', label: 'Off' },
                      { id: 'weak', label: 'Weak' },
                      { id: 'strong', label: 'Strong' },
                    ] as const
                  ).map((opt) => {
                    const active = resolvedSnapMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSetSnapMode(opt.id)}
                        className="h-8 rounded-lg border text-[10.5px] font-semibold flex items-center justify-center gap-1"
                        style={{
                          borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                          color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                        }}
                        title={
                          opt.id === 'off'
                            ? 'Magnet off'
                            : opt.id === 'weak'
                              ? 'Weak magnet — snaps near OHLC'
                              : 'Strong magnet — always snaps to OHLC'
                        }
                      >
                        {opt.id !== 'off' && <Magnet className="w-3 h-3" />}
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                onToggleMagnet && (
                  <button
                    type="button"
                    onClick={onToggleMagnet}
                    className="h-8 rounded-lg border text-[10.5px] font-semibold flex items-center justify-center gap-1.5"
                    style={{
                      borderColor:
                        resolvedSnapMode !== 'off' ? 'var(--accent-primary)' : 'var(--border-color)',
                      backgroundColor:
                        resolvedSnapMode !== 'off' ? 'var(--accent-soft)' : 'var(--bg-app)',
                      color:
                        resolvedSnapMode !== 'off'
                          ? 'var(--accent-primary)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    <Magnet className="w-3.5 h-3.5" />
                    Magnet {resolvedSnapMode === 'off' ? 'Off' : 'On'}
                  </button>
                )
              )}
              {onToggleAngleSnap && (
                <button
                  type="button"
                  onClick={onToggleAngleSnap}
                  className="h-8 rounded-lg border text-[10.5px] font-semibold flex items-center justify-center gap-1.5"
                  style={{
                    borderColor: angleSnap ? 'var(--accent-primary)' : 'var(--border-color)',
                    backgroundColor: angleSnap ? 'var(--accent-soft)' : 'var(--bg-app)',
                    color: angleSnap ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                  title="Snap lines to 0°, 45°, and 90° angles automatically"
                  aria-pressed={angleSnap}
                >
                  <TvTrendAngleIcon className="w-3.5 h-3.5" />
                  <span>Angle / Straight Line Lock {angleSnap ? 'On' : 'Off'}</span>
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          <div
            className="flex items-center justify-between border-b pb-1.5"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <span className="font-semibold text-[11px]">Chart Colors</span>
            <button
              type="button"
              onClick={onResetChartColors}
              className="flex items-center gap-0.5 text-[10px]"
              style={{ color: 'var(--accent-primary)' }}
            >
              <RotateCcw className="w-2.5 h-2.5" /> Reset
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { mode: 'light', label: 'Light', Icon: Sun },
                { mode: 'dark', label: 'Dark', Icon: Moon },
                { mode: 'system', label: 'Auto', Icon: Monitor },
              ] as const
            ).map(({ mode, label, Icon }) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeThemeMode(mode)}
                className="h-6 rounded border flex items-center justify-center gap-1 text-[10px]"
                style={{
                  borderColor:
                    themeMode === mode ? 'var(--accent-primary)' : 'var(--border-color)',
                  backgroundColor:
                    themeMode === mode ? 'var(--accent-soft)' : 'var(--bg-app)',
                  color:
                    themeMode === mode ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="w-2.5 h-2.5" />
                {label}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between text-[10px]">
            <span style={{ color: 'var(--text-secondary)' }}>Background</span>
            <div className="flex items-center gap-1">
              {(effectiveMode === 'dark' ? QUICK_BG_DARK : QUICK_BG_LIGHT).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() =>
                    onUpdateChartSettings({ useCustomChartColors: true, chartBgOverride: c })
                  }
                  className="w-4 h-4 rounded-sm border"
                  style={{ backgroundColor: c, borderColor: 'var(--border-color)' }}
                />
              ))}
              <input
                type="color"
                value={activeBg}
                onChange={(e) =>
                  onUpdateChartSettings({
                    useCustomChartColors: true,
                    chartBgOverride: e.target.value,
                  })
                }
                className="w-5 h-4 rounded border bg-transparent p-0"
                style={{ borderColor: 'var(--border-color)' }}
              />
            </div>
          </div>
          <div className="flex items-center justify-between text-[10px]">
            <span style={{ color: 'var(--text-secondary)' }}>Bullish Candle</span>
            <input
              type="color"
              value={activeBull}
              onChange={(e) =>
                onUpdateChartSettings({
                  useCustomChartColors: true,
                  bullishOverride: e.target.value,
                })
              }
              className="w-6 h-4 rounded border bg-transparent p-0"
              style={{ borderColor: 'var(--border-color)' }}
            />
          </div>
          <div className="flex items-center justify-between text-[10px]">
            <span style={{ color: 'var(--text-secondary)' }}>Bearish Candle</span>
            <input
              type="color"
              value={activeBear}
              onChange={(e) =>
                onUpdateChartSettings({
                  useCustomChartColors: true,
                  bearishOverride: e.target.value,
                })
              }
              className="w-6 h-4 rounded border bg-transparent p-0"
              style={{ borderColor: 'var(--border-color)' }}
            />
          </div>
        </>
      )}
    </div>
  ) : null;

  return (
    <div
      ref={barRef}
      style={{
        position: 'absolute',
        left: pos ? `${pos.x}px` : '8px',
        top: pos ? `${pos.y}px` : '28px',
        bottom: pos ? undefined : '8px',
        maxHeight: pos ? `calc(100% - ${Math.max(8, Math.round(pos.y) + 8)}px)` : 'calc(100% - 36px)',
        zIndex: 35,
      }}
      className="flex items-stretch gap-1.5 select-none pointer-events-auto min-h-0"
      onTouchStart={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Side Popover on left side when toolbar sits near the right/price scale */}
      {openLeftSide && <div className="flex items-start min-h-0 max-h-full">{popoverPanel}</div>}

      {/* Draggable Vertical Tool Pill (TradingView mobile-style on-chart toolbar) */}
      <div
        className="flex flex-col items-center w-12 rounded-2xl border overflow-hidden shrink-0 min-h-0 max-h-full"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
        }}
      >
        {/* Pinned Top Drag Grip Handle - TradingView 6-Dots Style */}
        <div
          onPointerDown={handleGripPointerDown}
          onPointerMove={handleGripPointerMove}
          onPointerUp={handleGripPointerUp}
          className="w-full h-7 flex items-center justify-center cursor-grab active:cursor-grabbing border-b touch-none shrink-0 hover:bg-[var(--bg-surface-hover)] transition-colors"
          style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
          title="Drag toolbar (Hold & drag)"
        >
          <TvGripDotsIcon className="w-4 h-4 opacity-75" />
        </div>

        {/* Scrollable Drawing Tool Stack (flex-1 min-h-0 ensures ZERO clipped half-icons) */}
        <div
          className="flex-1 min-h-0 flex flex-col items-center gap-0.5 py-1 overflow-y-auto overscroll-contain touch-pan-y w-full px-1 no-scrollbar"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {QUICK_FLOAT_TOOLS.map(({ id, label, Icon }) => {
            const active = activeTool === id;
            const isFavorite = favoriteTools.includes(id);
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  onSelectTool(id);
                  setSubPanel(null);
                }}
                className="group relative w-10 h-9 rounded-lg flex items-center justify-center shrink-0 transition-transform hover:scale-105 active:scale-95"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                }}
                title={label}
                aria-label={label}
              >
                <Icon className="w-[22px] h-[22px]" />
                {active && (
                  <span
                    className="absolute left-0.5 top-1/2 -translate-y-1/2 w-0.5 h-4 rounded-full"
                    style={{ backgroundColor: 'var(--accent-primary)' }}
                  />
                )}
                {isFavorite && (
                  <Star
                    className="absolute top-1 right-1 w-2.5 h-2.5 pointer-events-none"
                    style={{ color: '#d97706' }}
                    fill="currentColor"
                  />
                )}
                {/* Floating Tooltip Bubble */}
                <div
                  className="absolute left-full ml-2 px-2 py-1 rounded shadow-md text-[10px] font-medium whitespace-nowrap opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 hidden sm:block"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  {label}
                </div>
              </button>
            );
          })}

          <div
            className="w-6 h-px my-0.5 shrink-0"
            style={{ backgroundColor: 'var(--border-color)' }}
          />

          {/* Drawing Stroke Color / Style & Drawing Aids */}
          <button
            type="button"
            onClick={() => setSubPanel((s) => (s === 'style' ? null : 'style'))}
            className="w-9 h-8 rounded-md flex items-center justify-center shrink-0"
            style={{
              backgroundColor: subPanel === 'style' ? 'var(--accent-soft)' : 'transparent',
            }}
            title="Stroke style, magnet & angle lock"
            aria-label="Stroke style, magnet and angle lock"
          >
            <span
              className="w-5 h-5 rounded-sm border"
              style={{ backgroundColor: drawingColor, borderColor: 'var(--border-color)' }}
            />
          </button>

          {/* Favorite Tools */}
          <button
            type="button"
            onClick={() => setSubPanel((s) => (s === 'favorites' ? null : 'favorites'))}
            className="w-9 h-8 rounded-md flex items-center justify-center shrink-0"
            style={{
              backgroundColor: subPanel === 'favorites' ? 'var(--accent-soft)' : 'transparent',
              color: subPanel === 'favorites' ? 'var(--accent-primary)' : '#d97706',
            }}
            title={`Favorite tools (${favoriteTools.length})`}
            aria-label="Favorite drawing tools"
          >
            <Star
              className="w-[18px] h-[18px]"
              fill={favoriteTools.length > 0 ? 'currentColor' : 'none'}
            />
          </button>

          {/* Chart Coloring Palette */}
          <button
            type="button"
            onClick={() => setSubPanel((s) => (s === 'colors' ? null : 'colors'))}
            className="w-9 h-8 rounded-md flex items-center justify-center shrink-0"
            style={{
              backgroundColor: subPanel === 'colors' ? 'var(--accent-soft)' : 'transparent',
              color:
                subPanel === 'colors' || chartSettings.useCustomChartColors
                  ? 'var(--accent-primary)'
                  : 'var(--text-primary)',
            }}
            title="Chart colors"
            aria-label="Chart colors"
          >
            <Palette className="w-5 h-5" />
          </button>

          {/* Magnet Snap Mode & Angle Lock */}
          {(onSetSnapMode || onToggleMagnet) && (
            <button
              type="button"
              onClick={() => {
                if (onSetSnapMode) {
                  setSubPanel((s) => (s === 'style' ? null : 'style'));
                } else if (onToggleMagnet) {
                  onToggleMagnet();
                }
              }}
              className="relative w-9 h-8 rounded-md flex items-center justify-center shrink-0"
              style={{
                backgroundColor: resolvedSnapMode !== 'off' ? 'var(--accent-soft)' : 'transparent',
                color:
                  resolvedSnapMode !== 'off'
                    ? 'var(--accent-primary)'
                    : 'var(--text-secondary)',
              }}
              title={
                resolvedSnapMode === 'strong'
                  ? 'Strong Magnet (always snaps to OHLC) — tap for mode options'
                  : resolvedSnapMode === 'weak'
                    ? 'Weak Magnet (snaps near OHLC) — tap for mode options'
                    : 'Magnet off — tap for Weak / Strong options'
              }
              aria-label="Magnet snap mode Weak or Strong"
            >
              <Magnet className="w-5 h-5" />
              {resolvedSnapMode !== 'off' && (
                <span
                  className="absolute right-0.5 bottom-0.5 px-1 rounded text-[7px] font-bold leading-tight"
                  style={{ backgroundColor: 'var(--accent-primary)', color: '#ffffff' }}
                >
                  {resolvedSnapMode === 'strong' ? 'S' : 'W'}
                </span>
              )}
            </button>
          )}

          {onToggleAngleSnap && (
            <button
              type="button"
              onClick={onToggleAngleSnap}
              className="w-9 h-8 rounded-md flex items-center justify-center shrink-0"
              style={{
                backgroundColor: angleSnap ? 'var(--accent-soft)' : 'transparent',
                color: angleSnap ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
              title={
                angleSnap
                  ? 'Angle / straight-line lock: On'
                  : 'Angle / straight-line lock: Off'
              }
              aria-label="Toggle straight and 45 degree angle lock"
              aria-pressed={angleSnap}
            >
              <TvTrendAngleIcon className="w-5 h-5" />
            </button>
          )}

          {/* Quick Undo / Redo */}
          {onUndo && (
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="w-9 h-8 rounded-md flex items-center justify-center shrink-0 disabled:opacity-30"
              style={{ color: 'var(--text-secondary)' }}
              title="Undo"
              aria-label="Undo drawing"
            >
              <Undo2 className="w-5 h-5" />
            </button>
          )}
          {onRedo && (
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="w-9 h-8 rounded-md flex items-center justify-center shrink-0 disabled:opacity-30"
              style={{ color: 'var(--text-secondary)' }}
              title="Redo"
              aria-label="Redo drawing"
            >
              <Redo2 className="w-5 h-5" />
            </button>
          )}

          {/* Show / Hide Drawings */}
          <button
            type="button"
            onClick={onToggleDrawingsVisible}
            className="w-9 h-8 rounded-md flex items-center justify-center shrink-0"
            style={{
              color: !drawingsVisible ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
            title={drawingsVisible ? 'Hide drawings' : 'Show drawings'}
            aria-label={drawingsVisible ? 'Hide drawings' : 'Show drawings'}
          >
            {drawingsVisible ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
        </div>

        {/* Pinned Bottom Footer: All TradingView Tools & Close (ALWAYS reachable) */}
        <div
          className="w-full flex flex-col items-center gap-0.5 py-1 border-t shrink-0"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-panel)' }}
        >
          <button
            type="button"
            onClick={() => setSubPanel((s) => (s === 'allTools' ? null : 'allTools'))}
            className="w-10 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor:
                subPanel === 'allTools' || isExtraToolActive ? 'var(--accent-soft)' : 'transparent',
              color:
                subPanel === 'allTools' || isExtraToolActive
                  ? 'var(--accent-primary)'
                  : 'var(--text-secondary)',
            }}
            title="All TradingView Tools"
            aria-label="All TradingView drawing and trading tools"
          >
            <LayoutGrid className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setSubPanel((s) => (s === 'delete' ? null : 'delete'))}
            className="relative w-10 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: subPanel === 'delete' ? 'var(--bearish-soft)' : 'transparent',
              color: subPanel === 'delete' ? 'var(--bearish)' : 'var(--text-secondary)',
            }}
            title="Delete drawings, indicators, or both"
            aria-label="Delete drawings, indicators, or both"
            aria-expanded={subPanel === 'delete'}
          >
            <Trash2 className="w-5 h-5" />
            {drawingCount + indicatorCount > 0 && (
              <span
                className="absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full text-[8px] font-bold font-mono-tabular flex items-center justify-center text-white"
                style={{ backgroundColor: 'var(--bearish)' }}
              >
                {drawingCount + indicatorCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setSubPanel(null);
              onClose();
            }}
            className="w-10 h-8 rounded-lg flex items-center justify-center shrink-0 hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-muted)' }}
            title="Hide toolbar"
            aria-label="Hide floating toolbar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Side Popover on right side if toolbar dragged toward the left edge */}
      {!openLeftSide && <div className="flex items-start min-h-0 max-h-full">{popoverPanel}</div>}
    </div>
  );
};
