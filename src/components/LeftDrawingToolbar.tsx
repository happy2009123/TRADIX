import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Star,
  Sun,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { ChartCustomSettings, DrawingTool, ThemeMode, ThemeTokens } from '../types/market';
import {
  DRAWING_TOOL_MAP,
  getDrawingToolLabel,
  TRADINGVIEW_TOOL_GROUPS,
} from '../data/drawingTools';
import {
  getSavedToolStyle,
  resetToolStyleDefault,
  subscribeToolStyleDefaults,
} from '../utils/drawingToolStyles';
import { TvGripDotsIcon, TvMagnetIcon, TvTrendAngleIcon } from './TradingViewIcons';

export type DrawingLineStyle = 'solid' | 'dashed' | 'dotted';

interface LeftDrawingToolbarProps {
  activeTool: DrawingTool;
  onSelectTool: (tool: DrawingTool) => void;
  magnetMode: boolean;
  snapMode?: 'off' | 'weak' | 'strong';
  onSetSnapMode?: (mode: 'off' | 'weak' | 'strong') => void;
  onToggleMagnet: () => void;
  angleSnap?: boolean;
  onToggleAngleSnap?: () => void;
  stayInDrawingMode: boolean;
  onToggleStayInDrawingMode: () => void;
  drawingsVisible: boolean;
  onToggleDrawingsVisible: () => void;
  drawingColor: string;
  onChangeDrawingColor: (color: string) => void;
  drawingLineWidth: number;
  onChangeDrawingLineWidth: (width: number) => void;
  drawingLineStyle: DrawingLineStyle;
  onChangeDrawingLineStyle: (style: DrawingLineStyle) => void;
  onApplyDrawingStyleToAll?: (patch: {
    color?: string;
    lineWidth?: number;
    lineStyle?: DrawingLineStyle;
  }) => void;
  onClearPaneDrawings: () => void;
  onClearPaneIndicators?: () => void;
  onClearAllPaneObjects?: () => void;
  drawingCount: number;
  indicatorCount?: number;
  themeMode: ThemeMode;
  effectiveMode: 'light' | 'dark';
  themeTokens: ThemeTokens;
  chartSettings: ChartCustomSettings;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onUpdateChartSettings: (patch: Partial<ChartCustomSettings>) => void;
  onResetChartColors: () => void;
  topOffsetClass?: string;
  floating?: boolean;
}

const TOOL_GROUPS = TRADINGVIEW_TOOL_GROUPS;
const LAST_GROUP_STORAGE_KEY = 'meridian_last_group_tools_v1';
const FAVORITES_STORAGE_KEY = 'meridian_favorite_drawing_tools_v1';
const FAVORITES_OPEN_KEY = 'meridian_favorites_bar_open_v1';

const DEFAULT_LAST_BY_GROUP: Record<string, DrawingTool> = {
  cursor: 'cursor',
  lines: 'trendline',
  fib: 'fibonacci',
  trading: 'long-position',
  shapes: 'rectangle',
  patterns: 'xabcd',
  text: 'text',
};

const DEFAULT_FAVORITE_TOOLS: DrawingTool[] = [
  'trendline',
  'hline',
  'fibonacci',
  'rectangle',
  'long-position',
];

const DRAWING_COLORS = [
  '#c2410c',
  '#a16207',
  '#0b8a4b',
  '#ea580c',
  '#eab308',
  '#d97706',
  '#d92d3b',
  '#be123c',
  '#78716c',
  '#1c1917',
];

const BG_SWATCHES_LIGHT = ['#fdfcfa', '#ffffff', '#f5f3ef', '#faf8f5'];
const BG_SWATCHES_DARK = ['#13100e', '#14110f', '#0e0c0a', '#1a1613'];
const BULL_SWATCHES = ['#0b8a4b', '#0f8a4d', '#18b26b', '#c2410c'];
const BEAR_SWATCHES = ['#d92d3b', '#ef4444', '#dc2626', '#d97706'];

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 175;
}

function loadLastSelectedByGroup(): Record<string, DrawingTool> {
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(LAST_GROUP_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return { ...DEFAULT_LAST_BY_GROUP, ...parsed };
        }
      }
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_LAST_BY_GROUP };
}

function loadFavoriteTools(): DrawingTool[] {
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (id): id is DrawingTool => typeof id === 'string' && Boolean(DRAWING_TOOL_MAP[id as DrawingTool])
          );
        }
      }
    }
  } catch {
    // ignore
  }
  return [...DEFAULT_FAVORITE_TOOLS];
}

function loadFavoritesBarOpen(): boolean {
  try {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem(FAVORITES_OPEN_KEY) === '1';
    }
  } catch {
    // ignore
  }
  return false;
}

type OpenPopover =
  | null
  | { kind: 'group'; id: string; anchorTop: number; anchorBottom: number; left: number }
  | { kind: 'magnet'; anchorTop: number; anchorBottom: number; left: number }
  | { kind: 'style'; anchorTop: number; anchorBottom: number; left: number }
  | { kind: 'delete'; anchorTop: number; anchorBottom: number; left: number }
  | { kind: 'chartColors'; anchorTop: number; anchorBottom: number; left: number };

export const LeftDrawingToolbar: React.FC<LeftDrawingToolbarProps> = ({
  activeTool,
  onSelectTool,
  magnetMode,
  snapMode,
  onSetSnapMode,
  onToggleMagnet,
  angleSnap = false,
  onToggleAngleSnap,
  stayInDrawingMode,
  onToggleStayInDrawingMode,
  drawingsVisible,
  onToggleDrawingsVisible,
  drawingColor,
  onChangeDrawingColor,
  drawingLineWidth,
  onChangeDrawingLineWidth,
  drawingLineStyle,
  onChangeDrawingLineStyle,
  onApplyDrawingStyleToAll,
  onClearPaneDrawings,
  onClearPaneIndicators,
  onClearAllPaneObjects,
  drawingCount,
  indicatorCount = 0,
  themeMode,
  effectiveMode,
  themeTokens,
  chartSettings,
  onChangeThemeMode,
  onUpdateChartSettings,
  onResetChartColors,
  topOffsetClass = 'mt-1.5',
  floating = false,
}) => {
  const railRef = useRef<HTMLElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const [popoverTop, setPopoverTop] = useState<number>(112);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteAction, setConfirmDeleteAction] = useState<
    'drawings' | 'indicators' | 'all' | null
  >(null);
  const [styleScope, setStyleScope] = useState<'active' | 'all'>('active');
  const [appliedAllFeedback, setAppliedAllFeedback] = useState(false);
  const [styleTick, setStyleTick] = useState(0);

  const [lastSelectedByGroup, setLastSelectedByGroup] = useState<Record<string, DrawingTool>>(
    loadLastSelectedByGroup
  );
  const [favoriteTools, setFavoriteTools] = useState<DrawingTool[]>(loadFavoriteTools);
  const [favoritesBarOpen, setFavoritesBarOpen] = useState<boolean>(loadFavoritesBarOpen);
  const [favoritesBarPos, setFavoritesBarPos] = useState<{ x: number; y: number } | null>(null);
  const favDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const favBarRef = useRef<HTMLDivElement | null>(null);

  // Subscribe to per-tool remembered color/style updates so dots stay synced live
  useEffect(() => {
    return subscribeToolStyleDefaults(() => setStyleTick((t) => t + 1));
  }, []);

  // Keep lastSelectedByGroup synced whenever activeTool changes (via keyboard shortcut, favorites, etc.)
  useEffect(() => {
    const matchingGroup = TOOL_GROUPS.find(
      (g) => g.items.length > 1 && g.items.some((i) => i.id === activeTool)
    );
    if (!matchingGroup) return;
    setLastSelectedByGroup((prev) => {
      if (prev[matchingGroup.groupId] === activeTool) return prev;
      const next = { ...prev, [matchingGroup.groupId]: activeTool };
      try {
        window.localStorage.setItem(LAST_GROUP_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, [activeTool]);

  useEffect(() => {
    if (openPopover?.kind !== 'style') {
      setConfirmClear(false);
    }
    if (openPopover?.kind !== 'delete') {
      setConfirmDeleteAction(null);
    }
  }, [openPopover]);

  useEffect(() => {
    if (!openPopover) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target) || railRef.current?.contains(target)) {
        return;
      }
      setOpenPopover(null);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenPopover(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [openPopover]);

  // Dynamically measure open popover height and clamp it cleanly inside the viewport (below TopNav)
  useLayoutEffect(() => {
    if (!openPopover) return;
    const computePosition = () => {
      const minTop = floating ? 110 : 12;
      const el = popoverRef.current;
      const measuredH = el ? el.getBoundingClientRect().height : 320;
      const maxTop = Math.max(minTop, window.innerHeight - measuredH - 12);
      const preferBottom =
        openPopover.kind === 'style' ||
        openPopover.kind === 'chartColors' ||
        openPopover.kind === 'magnet' ||
        openPopover.kind === 'delete';
      const idealTop = preferBottom
        ? openPopover.anchorBottom - measuredH
        : openPopover.anchorTop - 4;
      setPopoverTop(Math.max(minTop, Math.min(idealTop, maxTop)));
    };
    computePosition();
    window.addEventListener('resize', computePosition);
    return () => window.removeEventListener('resize', computePosition);
  }, [openPopover, floating, confirmClear, confirmDeleteAction]);

  const openAnchoredPopover = (
    el: HTMLElement,
    kind: 'group' | 'magnet' | 'style' | 'delete' | 'chartColors',
    id?: string
  ) => {
    const rect = el.getBoundingClientRect();
    const railRect = railRef.current?.getBoundingClientRect();
    const left = (railRect ? railRect.right : rect.right) + 8;

    setOpenPopover((curr) => {
      if (
        curr &&
        curr.kind === kind &&
        (kind !== 'group' || (curr.kind === 'group' && curr.id === id))
      ) {
        return null;
      }
      if (kind === 'group' && id) {
        return { kind: 'group', id, anchorTop: rect.top, anchorBottom: rect.bottom, left };
      }
      if (kind === 'magnet') {
        return { kind: 'magnet', anchorTop: rect.top, anchorBottom: rect.bottom, left };
      }
      if (kind === 'style') {
        return { kind: 'style', anchorTop: rect.top, anchorBottom: rect.bottom, left };
      }
      if (kind === 'delete') {
        return { kind: 'delete', anchorTop: rect.top, anchorBottom: rect.bottom, left };
      }
      return { kind: 'chartColors', anchorTop: rect.top, anchorBottom: rect.bottom, left };
    });
  };

  const toggleFavoriteTool = (toolId: DrawingTool) => {
    setFavoriteTools((prev) => {
      const exists = prev.includes(toolId);
      const next = exists ? prev.filter((id) => id !== toolId) : [...prev, toolId];
      try {
        window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      // If user pins their first favorite, open the favorites bar automatically so they see it
      if (!exists && !favoritesBarOpen) {
        setFavoritesBarOpen(true);
        try {
          window.localStorage.setItem(FAVORITES_OPEN_KEY, '1');
        } catch {
          // ignore
        }
      }
      return next;
    });
  };

  const toggleFavoritesBar = () => {
    setFavoritesBarOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(FAVORITES_OPEN_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleFavBarPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const barEl = favBarRef.current;
    if (!barEl) return;
    const rect = barEl.getBoundingClientRect();
    favDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: favoritesBarPos ? favoritesBarPos.x : rect.left,
      origY: favoritesBarPos ? favoritesBarPos.y : rect.top,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleFavBarPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!favDragRef.current || !favBarRef.current) return;
    const rect = favBarRef.current.getBoundingClientRect();
    const dx = e.clientX - favDragRef.current.startX;
    const dy = e.clientY - favDragRef.current.startY;
    const minTop = floating ? 110 : 12;
    const nextX = Math.max(68, Math.min(window.innerWidth - rect.width - 12, favDragRef.current.origX + dx));
    const nextY = Math.max(minTop, Math.min(window.innerHeight - rect.height - 12, favDragRef.current.origY + dy));
    setFavoritesBarPos({ x: nextX, y: nextY });
  };

  const handleFavBarPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!favDragRef.current) return;
    favDragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  };

  const activeChartBg =
    (chartSettings.useCustomChartColors && chartSettings.chartBgOverride) || themeTokens.chartBg;
  const activeBullColor =
    (chartSettings.useCustomChartColors && chartSettings.bullishOverride) || themeTokens.bullishColor;
  const activeBearColor =
    (chartSettings.useCustomChartColors && chartSettings.bearishOverride) || themeTokens.bearishColor;
  const activeGridColor =
    (chartSettings.useCustomChartColors && chartSettings.gridlineOverride) || themeTokens.gridlineColor;
  const activeCrosshairColor =
    (chartSettings.useCustomChartColors && chartSettings.crosshairOverride) || themeTokens.crosshairColor;

  const updateColorOverride = (
    key: 'chartBgOverride' | 'bullishOverride' | 'bearishOverride' | 'gridlineOverride' | 'crosshairOverride',
    value: string
  ) => {
    onUpdateChartSettings({
      useCustomChartColors: true,
      [key]: value,
    });
  };

  const bgSwatches = effectiveMode === 'dark' ? BG_SWATCHES_DARK : BG_SWATCHES_LIGHT;
  const activeGroupDef =
    openPopover?.kind === 'group'
      ? TOOL_GROUPS.find((g) => g.groupId === openPopover.id)
      : undefined;

  const isStyleableActiveTool =
    activeTool !== 'cursor' &&
    activeTool !== 'crosshair' &&
    activeTool !== 'eraser' &&
    activeTool !== 'measure';

  const resolvedSnapMode: 'off' | 'weak' | 'strong' =
    snapMode ?? (magnetMode ? 'weak' : 'off');
  const effectiveStyleScope: 'active' | 'all' =
    isStyleableActiveTool ? styleScope : 'all';

  const applyColorChoice = (color: string) => {
    if (effectiveStyleScope === 'all' && onApplyDrawingStyleToAll) {
      onApplyDrawingStyleToAll({ color });
    } else {
      onChangeDrawingColor(color);
    }
  };

  const applyWidthChoice = (width: number) => {
    if (effectiveStyleScope === 'all' && onApplyDrawingStyleToAll) {
      onApplyDrawingStyleToAll({ lineWidth: width });
    } else {
      onChangeDrawingLineWidth(width);
    }
  };

  const applyLineStyleChoice = (style: DrawingLineStyle) => {
    if (effectiveStyleScope === 'all' && onApplyDrawingStyleToAll) {
      onApplyDrawingStyleToAll({ lineStyle: style });
    } else {
      onChangeDrawingLineStyle(style);
    }
  };

  const activeStyleTitle =
    effectiveStyleScope === 'active' && isStyleableActiveTool
      ? `${getDrawingToolLabel(activeTool)} style`
      : 'All drawing tools style';

  const previewDash =
    drawingLineStyle === 'dashed'
      ? '6 4'
      : drawingLineStyle === 'dotted'
        ? '2 4'
        : undefined;

  void styleTick;

  return (
    <>
      <aside
        ref={railRef}
        className={`${
          floating
            ? 'meridian-floating-rail hidden md:flex flex-col items-center w-[52px] py-2 rounded-2xl select-none max-h-full overflow-hidden pointer-events-auto'
            : `meridian-capsule hidden md:flex flex-col items-center w-[50px] py-2 ml-3 mb-1.5 ${topOffsetClass} rounded-2xl shrink-0 select-none z-20 self-stretch overflow-hidden`
        }`}
        aria-label="Drawing and chart styling tools"
      >
        {/* Top Tool Groups */}
        <div className="flex flex-col items-center gap-1 w-full px-1.5 overflow-y-auto no-scrollbar flex-1 min-h-0">
          {TOOL_GROUPS.map((group, idx) => {
            const hasMultiple = group.items.length > 1;
            const currentId = lastSelectedByGroup[group.groupId] || group.items[0].id;
            const currentItem = group.items.find((i) => i.id === currentId) || group.items[0];
            const Icon = currentItem.Icon;
            const isActive = group.items.some((i) => i.id === activeTool);
            const isMenuOpen = openPopover?.kind === 'group' && openPopover.id === group.groupId;
            const showDividerAfter = idx === 0 || idx === 6;

            return (
              <React.Fragment key={group.groupId}>
                <div className="relative flex items-center justify-center w-full group/rail">
                  <button
                    type="button"
                    onClick={(e) => {
                      if (hasMultiple && isActive) {
                        openAnchoredPopover(e.currentTarget, 'group', group.groupId);
                      } else if (!hasMultiple && isActive) {
                        openAnchoredPopover(e.currentTarget, 'group', group.groupId);
                      } else {
                        onSelectTool(currentItem.id);
                        setOpenPopover(null);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      openAnchoredPopover(e.currentTarget, 'group', group.groupId);
                    }}
                    className="meridian-pressable relative w-9 h-9 rounded-xl flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)] shrink-0"
                    style={{
                      backgroundColor: isActive || isMenuOpen ? 'var(--accent-soft)' : 'transparent',
                      color: isActive || isMenuOpen ? 'var(--accent-primary)' : 'var(--text-primary)',
                    }}
                    title={
                      hasMultiple
                        ? `${currentItem.label}${currentItem.shortcut ? ` (${currentItem.shortcut})` : ''} — click arrow or right-click for ${group.items.length} tools`
                        : `${currentItem.label}${currentItem.shortcut ? ` (${currentItem.shortcut})` : ''}${isActive ? ' — click again to favorite or customize' : ''}`
                    }
                    aria-label={currentItem.label}
                    aria-pressed={isActive}
                    aria-haspopup="menu"
                    aria-expanded={isMenuOpen}
                  >
                    <Icon className="w-[19px] h-[19px]" />

                    {favoriteTools.includes(currentItem.id) && (
                      <Star
                        className="absolute top-0.5 right-0.5 w-2.5 h-2.5 pointer-events-none"
                        style={{ color: '#d97706' }}
                        fill="currentColor"
                      />
                    )}

                    {/* Subtle always-visible corner triangle signaling nested tools */}
                    {hasMultiple && (
                      <svg
                        width="5"
                        height="5"
                        viewBox="0 0 5 5"
                        aria-hidden="true"
                        className="absolute right-1 bottom-1 pointer-events-none transition-opacity group-hover/rail:opacity-0"
                        style={{
                          color: isActive || isMenuOpen ? 'var(--accent-primary)' : 'var(--text-muted)',
                          opacity: isActive || isMenuOpen ? 0.85 : 0.48,
                        }}
                      >
                        <path d="M5 0V5H0L5 0Z" fill="currentColor" />
                      </svg>
                    )}
                  </button>

                  {/* Full-height right-edge flyout trigger on hover */}
                  {hasMultiple && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openAnchoredPopover(
                          e.currentTarget.parentElement || e.currentTarget,
                          'group',
                          group.groupId
                        );
                      }}
                      className="absolute -right-1 top-0.5 bottom-0.5 w-3.5 flex items-center justify-center rounded-md opacity-0 group-hover/rail:opacity-100 focus-visible:opacity-100 hover:bg-[var(--bg-surface-hover)] transition-opacity"
                      style={{
                        color: isActive || isMenuOpen ? 'var(--accent-primary)' : 'var(--text-secondary)',
                      }}
                      title={`Browse all ${group.items.length} ${group.label.toLowerCase()}`}
                      aria-label={`More ${group.label}`}
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {showDividerAfter && (
                  <div
                    className="w-6 h-px my-0.5 shrink-0"
                    style={{ backgroundColor: 'var(--border-color)' }}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Bottom Utility & Style Stack */}
        <div
          className="mt-auto flex flex-col items-center gap-1 w-full px-1.5 pt-2 border-t shrink-0"
          style={{ borderColor: 'var(--border-color)' }}
        >
          {/* Live Stroke Color & Width Button */}
          <button
            type="button"
            onClick={(e) => openAnchoredPopover(e.currentTarget, 'style')}
            className="meridian-pressable w-9 h-9 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: openPopover?.kind === 'style' ? 'var(--accent-soft)' : 'transparent',
            }}
            title={`${activeStyleTitle} · ${drawingLineWidth}px ${drawingLineStyle}`}
            aria-label="Drawing stroke color and style"
            aria-expanded={openPopover?.kind === 'style'}
          >
            <span
              className="w-4 h-4 rounded-full border shrink-0"
              style={{
                backgroundColor: drawingColor,
                borderColor: isLightHex(drawingColor) ? 'var(--border-strong)' : 'rgba(28, 25, 23,0.16)',
              }}
            />
            <span
              className="w-4 rounded-full shrink-0"
              style={{
                height: `${Math.max(1.5, Math.min(3, drawingLineWidth))}px`,
                backgroundColor: drawingColor,
              }}
            />
          </button>

          {/* Magnet Snap Popover (Off / Weak / Strong) */}
          <button
            type="button"
            onClick={(e) => {
              if (onSetSnapMode) {
                openAnchoredPopover(e.currentTarget, 'magnet');
              } else {
                onToggleMagnet();
              }
            }}
            onContextMenu={(e) => {
              if (!onSetSnapMode) return;
              e.preventDefault();
              openAnchoredPopover(e.currentTarget, 'magnet');
            }}
            className="meridian-pressable relative w-9 h-9 rounded-xl flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor:
                resolvedSnapMode !== 'off' || openPopover?.kind === 'magnet'
                  ? 'var(--accent-soft)'
                  : 'transparent',
              color:
                resolvedSnapMode !== 'off' || openPopover?.kind === 'magnet'
                  ? 'var(--accent-primary)'
                  : 'var(--text-primary)',
            }}
            title={
              resolvedSnapMode === 'strong'
                ? 'Strong Magnet (Always snaps to OHLC) · Click to switch'
                : resolvedSnapMode === 'weak'
                  ? 'Weak Magnet (Snaps near OHLC) · Click to switch'
                  : 'Magnet mode: Off (Click for Weak / Strong Magnet)'
            }
            aria-label="Magnet snap mode"
            aria-pressed={resolvedSnapMode !== 'off'}
            aria-expanded={openPopover?.kind === 'magnet'}
          >
            <TvMagnetIcon className="w-[18px] h-[18px]" />
            {resolvedSnapMode !== 'off' && (
              <span
                className="absolute right-0.5 bottom-0.5 px-1 rounded text-[8px] font-bold leading-tight font-mono-tabular"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: '#ffffff',
                }}
              >
                {resolvedSnapMode === 'strong' ? 'S' : 'W'}
              </span>
            )}
          </button>

          {/* Angle / Straight-Line Lock Toggle (0° / 45° / 90°) */}
          {onToggleAngleSnap && (
            <button
              type="button"
              onClick={onToggleAngleSnap}
              className="meridian-pressable w-9 h-9 rounded-xl flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
              style={{
                backgroundColor: angleSnap ? 'var(--accent-soft)' : 'transparent',
                color: angleSnap ? 'var(--accent-primary)' : 'var(--text-primary)',
              }}
              title={
                angleSnap
                  ? 'Straight / 45° Angle Lock: On (lines snap straight automatically)'
                  : 'Straight / 45° Angle Lock: Off (or hold Shift while drawing)'
              }
              aria-label="Toggle straight and 45 degree angle lock"
              aria-pressed={angleSnap}
            >
              <TvTrendAngleIcon className="w-[18px] h-[18px]" />
            </button>
          )}

          {/* Stay in Drawing Mode Toggle */}
          <button
            type="button"
            onClick={onToggleStayInDrawingMode}
            className="meridian-pressable w-9 h-9 rounded-xl flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: stayInDrawingMode ? 'var(--accent-soft)' : 'transparent',
              color: stayInDrawingMode ? 'var(--accent-primary)' : 'var(--text-primary)',
            }}
            title={
              stayInDrawingMode
                ? 'Stay in drawing mode: On (Alt+Shift+L)'
                : 'Stay in drawing mode: Off (Alt+Shift+L)'
            }
            aria-label="Stay in drawing mode"
            aria-pressed={stayInDrawingMode}
          >
            {stayInDrawingMode ? (
              <Lock className="w-[16px] h-[16px]" />
            ) : (
              <Unlock className="w-[16px] h-[16px]" />
            )}
          </button>

          {/* Hide / Show All Drawings */}
          <button
            type="button"
            onClick={onToggleDrawingsVisible}
            className="meridian-pressable relative w-9 h-9 rounded-xl flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: !drawingsVisible ? 'var(--accent-soft)' : 'transparent',
              color: !drawingsVisible ? 'var(--accent-primary)' : 'var(--text-primary)',
            }}
            title={
              drawingsVisible
                ? `Hide all drawings (${drawingCount}) · Alt+Shift+H`
                : `Show all drawings (${drawingCount}) · Alt+Shift+H`
            }
            aria-label={drawingsVisible ? 'Hide all drawings' : 'Show all drawings'}
            aria-pressed={!drawingsVisible}
          >
            {drawingsVisible ? (
              <Eye className="w-[17px] h-[17px]" />
            ) : (
              <EyeOff className="w-[17px] h-[17px]" />
            )}
          </button>

          {/* Delete Menu: Drawings / Indicators / Both */}
          <button
            type="button"
            onClick={(e) => openAnchoredPopover(e.currentTarget, 'delete')}
            className="meridian-pressable relative w-9 h-9 rounded-xl flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: openPopover?.kind === 'delete' ? 'var(--bearish-soft)' : 'transparent',
              color:
                openPopover?.kind === 'delete'
                  ? 'var(--bearish)'
                  : drawingCount + indicatorCount > 0
                    ? 'var(--text-secondary)'
                    : 'var(--text-muted)',
            }}
            title="Delete drawings, indicators, or both"
            aria-label="Delete drawings, indicators, or both"
            aria-expanded={openPopover?.kind === 'delete'}
          >
            <Trash2 className="w-[17px] h-[17px]" />
            {drawingCount + indicatorCount > 0 && (
              <span
                className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full text-[8px] font-bold font-mono-tabular flex items-center justify-center text-white"
                style={{ backgroundColor: 'var(--bearish)' }}
              >
                {drawingCount + indicatorCount}
              </span>
            )}
          </button>

          {/* Chart Appearance Palette */}
          <button
            type="button"
            onClick={(e) => openAnchoredPopover(e.currentTarget, 'chartColors')}
            className="meridian-pressable w-9 h-9 rounded-xl flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor:
                openPopover?.kind === 'chartColors' ? 'var(--accent-soft)' : 'transparent',
              color:
                openPopover?.kind === 'chartColors' || chartSettings.useCustomChartColors
                  ? 'var(--accent-primary)'
                  : 'var(--text-primary)',
            }}
            title="Chart colors & appearance"
            aria-label="Chart color palette"
            aria-expanded={openPopover?.kind === 'chartColors'}
          >
            <Palette className="w-[17px] h-[17px]" />
          </button>

          {/* Toggle Floating Favorite Drawing Tools Bar */}
          <button
            type="button"
            onClick={toggleFavoritesBar}
            className="meridian-pressable w-9 h-9 rounded-xl flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: favoritesBarOpen ? 'var(--accent-soft)' : 'transparent',
              color: favoritesBarOpen ? 'var(--accent-primary)' : 'var(--text-secondary)',
            }}
            title={
              favoritesBarOpen
                ? 'Hide favorite tools bar'
                : `Show favorite tools bar (${favoriteTools.length} starred)`
            }
            aria-label="Toggle favorite drawing tools bar"
            aria-pressed={favoritesBarOpen}
          >
            <Star
              className="w-[16px] h-[16px]"
              fill={favoritesBarOpen ? 'currentColor' : 'none'}
            />
          </button>
        </div>
      </aside>

      {/* Optional Floating Favorite Tools Bar */}
      {favoritesBarOpen && favoriteTools.length > 0 && (
        <div
          ref={favBarRef}
          className="meridian-floating-rail meridian-popover-enter fixed z-30 hidden md:flex items-center h-10 px-1.5 rounded-full gap-0.5 select-none pointer-events-auto"
          style={
            favoritesBarPos
              ? { left: favoritesBarPos.x, top: favoritesBarPos.y }
              : { left: 74, top: floating ? 112 : 16 }
          }
          aria-label="Favorite drawing tools"
        >
          <div
            className="flex items-center justify-center w-6 h-7 rounded-full cursor-grab active:cursor-grabbing hover:bg-[var(--bg-surface-hover)] touch-none shrink-0"
            style={{ color: 'var(--text-muted)' }}
            onPointerDown={handleFavBarPointerDown}
            onPointerMove={handleFavBarPointerMove}
            onPointerUp={handleFavBarPointerUp}
            onPointerCancel={handleFavBarPointerUp}
            onDoubleClick={() => setFavoritesBarPos(null)}
            title="Drag favorites bar (Double-click to reset)"
          >
            <TvGripDotsIcon className="w-3.5 h-4 opacity-80" />
          </div>

          {favoriteTools.map((toolId) => {
            const item = DRAWING_TOOL_MAP[toolId];
            if (!item) return null;
            const Icon = item.Icon;
            const active = activeTool === item.id;
            const savedColor = getSavedToolStyle(item.id).color;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTool(item.id)}
                className="meridian-pressable relative w-8 h-8 rounded-full flex items-center justify-center transition-colors hover:bg-[var(--bg-surface-hover)] shrink-0"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                }}
                title={`${item.label}${item.shortcut ? ` (${item.shortcut})` : ''}`}
                aria-label={item.label}
                aria-pressed={active}
              >
                <Icon className="w-[17px] h-[17px]" />
                {savedColor && (
                  <span
                    className="absolute bottom-0.5 w-2.5 h-[2px] rounded-full"
                    style={{ backgroundColor: savedColor }}
                  />
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={toggleFavoritesBar}
            className="meridian-btn-icon w-7 h-7 shrink-0 ml-0.5"
            title="Hide favorites bar"
            aria-label="Hide favorites bar"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Flyout Popover: Tool Group Submenu */}
      {openPopover?.kind === 'group' && activeGroupDef && (
        <div
          ref={popoverRef}
          className="meridian-floating-rail meridian-popover-enter fixed z-50 w-72 max-h-[calc(100vh-124px)] overflow-y-auto rounded-2xl flex flex-col"
          style={{
            left: openPopover.left,
            top: popoverTop,
            color: 'var(--text-primary)',
          }}
          role="menu"
          aria-label={activeGroupDef.label}
        >
          {/* Group Header */}
          <div
            className="sticky top-0 z-10 flex items-center justify-between gap-2 px-3.5 py-2.5 border-b"
            style={{
              backgroundColor: 'var(--bg-sidebar)',
              borderColor: 'var(--border-color)',
            }}
          >
            <span className="text-xs font-semibold truncate">{activeGroupDef.label}</span>
            <span
              className="text-[11px] font-mono-tabular shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
              {activeGroupDef.items.length} tools
            </span>
          </div>

          <div className="p-1.5 flex flex-col gap-0.5">
            {activeGroupDef.items.map((item, idx) => {
              const Icon = item.Icon;
              const active = activeTool === item.id;
              const isStarred = favoriteTools.includes(item.id);
              const savedStyle = getSavedToolStyle(item.id);
              const prevSection = idx > 0 ? activeGroupDef.items[idx - 1].section : undefined;
              const showSectionHeader = item.section && item.section !== prevSection;

              return (
                <React.Fragment key={`${activeGroupDef.groupId}-${item.id}`}>
                  {showSectionHeader && (
                    <div
                      className={`px-2.5 pt-2 pb-1 text-[11px] font-medium ${
                        idx > 0 ? 'mt-1 border-t' : ''
                      }`}
                      style={{
                        color: 'var(--text-muted)',
                        borderColor: 'var(--border-color)',
                      }}
                    >
                      {item.section}
                    </div>
                  )}

                  <div
                    className="group/item flex items-center gap-1 rounded-xl transition-colors hover:bg-[var(--bg-surface-hover)] pr-1"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                    }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onSelectTool(item.id);
                        setLastSelectedByGroup((prev) => {
                          const next = { ...prev, [activeGroupDef.groupId]: item.id };
                          try {
                            window.localStorage.setItem(
                              LAST_GROUP_STORAGE_KEY,
                              JSON.stringify(next)
                            );
                          } catch {
                            // ignore
                          }
                          return next;
                        });
                        setOpenPopover(null);
                      }}
                      className="flex-1 min-w-0 flex items-center justify-between gap-2 pl-2 pr-1 py-1.5 text-left"
                      style={{
                        color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                      }}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: active ? 'var(--bg-panel)' : 'transparent',
                          }}
                        >
                          <Icon className="w-[18px] h-[18px]" />
                        </span>
                        <span className="min-w-0 flex flex-col">
                          <span className="text-[12.5px] font-medium leading-tight truncate">
                            {item.label}
                          </span>
                          {item.hint && (
                            <span
                              className="text-[10.5px] leading-tight mt-0.5"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {item.hint}
                            </span>
                          )}
                        </span>
                      </span>

                      <span className="flex items-center gap-1.5 shrink-0">
                        {savedStyle.color && (
                          <span
                            className="w-2 h-2 rounded-full border shrink-0"
                            style={{
                              backgroundColor: savedStyle.color,
                              borderColor: isLightHex(savedStyle.color)
                                ? 'var(--border-strong)'
                                : 'transparent',
                            }}
                            title={`Saved color ${savedStyle.color}`}
                          />
                        )}
                        {item.shortcut && (
                          <kbd
                            className="px-1.5 py-0.5 rounded-md border text-[10px] font-mono-tabular leading-none"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-color)',
                              color: 'var(--text-secondary)',
                            }}
                          >
                            {item.shortcut}
                          </kbd>
                        )}
                        {active && (
                          <Check
                            className="w-3.5 h-3.5 shrink-0"
                            style={{ color: 'var(--accent-primary)' }}
                          />
                        )}
                      </span>
                    </button>

                    {/* Always-visible Favorite Star Toggle */}
                    {item.id !== 'cursor' && item.id !== 'crosshair' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavoriteTool(item.id);
                        }}
                        className="meridian-pressable w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors hover:bg-[var(--bg-panel)]"
                        style={{
                          color: isStarred ? '#d97706' : 'var(--text-muted)',
                          opacity: isStarred ? 1 : 0.65,
                        }}
                        title={isStarred ? 'Remove from favorites' : 'Pin to favorites bar'}
                        aria-label={
                          isStarred
                            ? `Remove ${item.label} from favorites`
                            : `Pin ${item.label} to favorites`
                        }
                        aria-pressed={isStarred}
                      >
                        <Star
                          className="w-3.5 h-3.5"
                          fill={isStarred ? 'currentColor' : 'none'}
                        />
                      </button>
                    )}
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      )}

      {/* Flyout Popover: Weak / Strong Magnet Picker */}
      {openPopover?.kind === 'magnet' && onSetSnapMode && (
        <div
          ref={popoverRef}
          className="meridian-popover-enter meridian-floating-rail fixed z-50 w-64 p-2 rounded-2xl border flex flex-col gap-1"
          style={{
            left: openPopover.left,
            top: popoverTop,
            borderColor: 'var(--border-color)',
            color: 'var(--text-primary)',
          }}
        >
          <div
            className="px-2.5 py-1.5 text-xs font-semibold border-b mb-0.5 flex items-center justify-between"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <span>Magnet Mode</span>
            <span className="text-[10px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
              Alt+M / Ctrl
            </span>
          </div>
          {(
            [
              {
                id: 'weak' as const,
                badge: 'W',
                title: 'Weak Magnet',
                desc: 'Snaps to candle OHLC when cursor is near',
              },
              {
                id: 'strong' as const,
                badge: 'S',
                title: 'Strong Magnet',
                desc: 'Always locks vertically to nearest OHLC',
              },
              {
                id: 'off' as const,
                badge: 'Off',
                title: 'Magnet Off',
                desc: 'Free placement anywhere on canvas',
              },
            ] as const
          ).map((opt) => {
            const active = resolvedSnapMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onSetSnapMode(opt.id);
                  setOpenPopover(null);
                }}
                className="meridian-pressable flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-6 h-6 rounded-lg text-[10px] font-bold font-mono-tabular flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: active ? 'var(--accent-primary)' : 'var(--bg-surface)',
                      color: active ? '#ffffff' : 'var(--text-secondary)',
                    }}
                  >
                    {opt.badge}
                  </span>
                  <div className="min-w-0">
                    <div
                      className="text-xs font-semibold leading-tight"
                      style={{ color: active ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                    >
                      {opt.title}
                    </div>
                    <div className="text-[10.5px] leading-snug mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      {opt.desc}
                    </div>
                  </div>
                </div>
                {active && (
                  <Check className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Flyout Popover: Drawing Stroke Color, Thickness & Style */}
      {openPopover?.kind === 'style' && (
        <div
          ref={popoverRef}
          className="meridian-popover-enter meridian-floating-rail fixed z-50 w-72 p-3.5 rounded-2xl border flex flex-col gap-3 max-h-[calc(100vh-124px)] overflow-y-auto"
          style={{
            left: openPopover.left,
            top: popoverTop,
            borderColor: 'var(--border-color)',
            color: 'var(--text-primary)',
          }}
        >
          <div
            className="flex items-center justify-between gap-2 pb-2 border-b"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <span className="text-xs font-semibold truncate">{activeStyleTitle}</span>
            <button
              type="button"
              onClick={() => {
                if (isStyleableActiveTool) resetToolStyleDefault(activeTool);
                applyColorChoice('#c2410c');
                applyWidthChoice(2);
                applyLineStyleChoice('solid');
              }}
              className="meridian-btn-soft flex items-center gap-1 h-6 px-2 rounded-full text-[10px] font-semibold shrink-0"
              title="Reset stroke defaults"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>

          {/* Scope Toggle: Active Tool vs All Tools */}
          {isStyleableActiveTool && onApplyDrawingStyleToAll && (
            <div
              className="grid grid-cols-2 gap-0.5 p-0.5 rounded-xl border text-[11px]"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
            >
              <button
                type="button"
                onClick={() => setStyleScope('active')}
                className="meridian-pressable h-7 rounded-lg font-medium truncate px-2 transition-colors"
                style={{
                  backgroundColor: effectiveStyleScope === 'active' ? 'var(--bg-panel)' : 'transparent',
                  color: effectiveStyleScope === 'active' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  fontWeight: effectiveStyleScope === 'active' ? 600 : 500,
                }}
              >
                {getDrawingToolLabel(activeTool)}
              </button>
              <button
                type="button"
                onClick={() => setStyleScope('all')}
                className="meridian-pressable h-7 rounded-lg font-medium truncate px-2 transition-colors"
                style={{
                  backgroundColor: effectiveStyleScope === 'all' ? 'var(--bg-panel)' : 'transparent',
                  color: effectiveStyleScope === 'all' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  fontWeight: effectiveStyleScope === 'all' ? 600 : 500,
                }}
              >
                All tools
              </button>
            </div>
          )}

          {/* Live Stroke Preview */}
          <div
            className="h-10 px-3 rounded-xl border flex items-center justify-between gap-2"
            style={{
              backgroundColor: 'var(--bg-chart)',
              borderColor: 'var(--border-color)',
            }}
          >
            <svg width="100%" height="14" viewBox="0 0 160 14" preserveAspectRatio="none" aria-hidden="true">
              <line
                x1="4"
                y1="7"
                x2="156"
                y2="7"
                stroke={drawingColor}
                strokeWidth={drawingLineWidth}
                strokeLinecap="round"
                strokeDasharray={previewDash}
              />
            </svg>
            <span
              className="text-[10.5px] font-mono-tabular shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              {drawingLineWidth}px · {drawingLineStyle}
            </span>
          </div>

          {/* Color Swatches + Spectrum Picker */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                Stroke color
              </span>
              <label
                className="relative h-6 px-2 rounded-full border text-[10px] font-mono-tabular flex items-center gap-1.5 cursor-pointer overflow-hidden"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-secondary)',
                }}
              >
                <span
                  className="w-3 h-3 rounded-full border"
                  style={{
                    backgroundColor: drawingColor,
                    borderColor: isLightHex(drawingColor) ? 'var(--border-strong)' : 'transparent',
                  }}
                />
                <span className="uppercase">{drawingColor}</span>
                <input
                  type="color"
                  value={drawingColor}
                  onInput={(e) => applyColorChoice((e.target as HTMLInputElement).value)}
                  onChange={(e) => applyColorChoice(e.target.value)}
                  className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                  aria-label="Custom drawing color"
                />
              </label>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {DRAWING_COLORS.map((c) => {
                const active = drawingColor.toLowerCase() === c.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => applyColorChoice(c)}
                    className="meridian-pressable h-7 rounded-lg border flex items-center justify-center transition-transform hover:scale-105"
                    style={{
                      backgroundColor: c,
                      borderColor: active
                        ? 'var(--text-primary)'
                        : isLightHex(c)
                          ? 'var(--border-strong)'
                          : 'transparent',
                      borderWidth: active ? '2px' : '1px',
                    }}
                    aria-label={`Select drawing color ${c}`}
                  >
                    {active && (
                      <Check
                        className="w-3.5 h-3.5"
                        style={{ color: isLightHex(c) ? '#1c1917' : '#ffffff' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Thickness */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              Thickness
            </span>
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((w) => {
                const active = Math.abs(drawingLineWidth - w) < 0.35;
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => applyWidthChoice(w)}
                    className="meridian-pressable h-9 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                      color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                    }}
                    title={`${w}px`}
                    aria-label={`Line width ${w}px`}
                  >
                    <span
                      className="w-5 rounded-full"
                      style={{ height: `${w}px`, backgroundColor: 'currentColor' }}
                    />
                    <span className="text-[9.5px] font-mono-tabular leading-none">{w}px</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Line Style */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
              Line style
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'solid', label: 'Solid', dash: undefined },
                  { id: 'dashed', label: 'Dashed', dash: '5 3' },
                  { id: 'dotted', label: 'Dotted', dash: '1.5 3' },
                ] as const
              ).map((st) => {
                const active = drawingLineStyle === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => applyLineStyleChoice(st.id)}
                    className="meridian-pressable h-9 px-1 rounded-xl border flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors"
                    style={{
                      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                      color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <svg width="24" height="6" viewBox="0 0 24 6" aria-hidden="true">
                      <line
                        x1="1"
                        y1="3"
                        x2="23"
                        y2="3"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeDasharray={st.dash}
                      />
                    </svg>
                    <span className="leading-none">{st.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Assist Toggles (Straight Angle Lock + Magnet) */}
          <div className="grid grid-cols-2 gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-color)' }}>
            {onToggleAngleSnap && (
              <button
                type="button"
                onClick={onToggleAngleSnap}
                className="meridian-pressable h-8 px-2.5 rounded-xl border text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                style={{
                  backgroundColor: angleSnap ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: angleSnap ? 'var(--accent-primary)' : 'var(--border-color)',
                  color: angleSnap ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                <TvTrendAngleIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Angle Lock</span>
              </button>
            )}
            {onSetSnapMode && (
              <button
                type="button"
                onClick={() => {
                  const next =
                    resolvedSnapMode === 'off'
                      ? 'weak'
                      : resolvedSnapMode === 'weak'
                        ? 'strong'
                        : 'off';
                  onSetSnapMode(next);
                }}
                className="meridian-pressable h-8 px-2.5 rounded-xl border text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                style={{
                  backgroundColor: resolvedSnapMode !== 'off' ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  borderColor: resolvedSnapMode !== 'off' ? 'var(--accent-primary)' : 'var(--border-color)',
                  color: resolvedSnapMode !== 'off' ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                <TvMagnetIcon className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {resolvedSnapMode === 'strong'
                    ? 'Strong Mag'
                    : resolvedSnapMode === 'weak'
                      ? 'Weak Mag'
                      : 'Magnet Off'}
                </span>
              </button>
            )}
          </div>

          {/* Apply to All Tools CTA + Safe 2-click Clear Drawings */}
          <div className="flex flex-col gap-1.5 pt-2 border-t" style={{ borderColor: 'var(--border-color)' }}>
            {onApplyDrawingStyleToAll && isStyleableActiveTool && effectiveStyleScope === 'active' && (
              <button
                type="button"
                onClick={() => {
                  onApplyDrawingStyleToAll({
                    color: drawingColor,
                    lineWidth: drawingLineWidth,
                    lineStyle: drawingLineStyle,
                  });
                  setAppliedAllFeedback(true);
                  window.setTimeout(() => setAppliedAllFeedback(false), 1500);
                }}
                className="meridian-btn-secondary w-full h-8 px-3 rounded-full text-[11px] font-semibold flex items-center justify-center gap-1.5"
              >
                {appliedAllFeedback ? (
                  <>
                    <Check className="w-3.5 h-3.5" style={{ color: 'var(--bullish)' }} />
                    <span>Applied to all tools</span>
                  </>
                ) : (
                  <span>Apply style to all tools</span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (drawingCount === 0) return;
                if (!confirmClear) {
                  setConfirmClear(true);
                  return;
                }
                onClearPaneDrawings();
                setConfirmClear(false);
                setOpenPopover(null);
              }}
              disabled={drawingCount === 0}
              className="meridian-pressable w-full h-8 px-3 rounded-full border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40"
              style={{
                borderColor: confirmClear ? 'var(--bearish)' : 'var(--border-color)',
                backgroundColor: confirmClear ? 'var(--bearish-soft)' : 'transparent',
                color: 'var(--bearish)',
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {confirmClear
                  ? `Confirm clear (${drawingCount})`
                  : `Clear drawings (${drawingCount})`}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Flyout Popover: Delete / Clear Chart Objects */}
      {openPopover?.kind === 'delete' && (
        <div
          ref={popoverRef}
          className="meridian-popover-enter meridian-floating-rail fixed z-50 w-72 p-3.5 rounded-2xl border flex flex-col gap-2.5 max-h-[calc(100vh-124px)] overflow-y-auto"
          style={{
            left: openPopover.left,
            top: popoverTop,
            borderColor: 'var(--border-color)',
            color: 'var(--text-primary)',
          }}
          role="menu"
          aria-label="Delete menu"
        >
          <div
            className="flex items-center justify-between gap-2 border-b pb-2"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5" style={{ color: 'var(--bearish)' }} />
                <span>Delete from chart</span>
              </div>
              <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Active chart only · drawings undoable
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpenPopover(null)}
              className="meridian-btn-icon w-6 h-6 shrink-0"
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
                available: drawingCount > 0,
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
                    onClearPaneDrawings();
                    onClearPaneIndicators?.();
                  }),
                available:
                  drawingCount + indicatorCount > 0 &&
                  Boolean(onClearAllPaneObjects || onClearPaneIndicators),
              },
            ]
          ).map((item, idx) => {
            const confirming = confirmDeleteAction === item.key;
            const Icon = item.Icon;
            return (
              <button
                key={item.key}
                type="button"
                role="menuitem"
                disabled={!item.available}
                onClick={() => {
                  if (!item.available) return;
                  if (!confirming) {
                    setConfirmDeleteAction(item.key);
                    return;
                  }
                  setConfirmDeleteAction(null);
                  setOpenPopover(null);
                  item.action?.();
                }}
                className="meridian-pressable w-full min-h-[44px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  borderColor: confirming ? 'var(--bearish)' : 'var(--border-color)',
                  backgroundColor: confirming ? 'var(--bearish-soft)' : 'var(--bg-panel)',
                  color: confirming ? 'var(--bearish)' : 'var(--text-primary)',
                }}
              >
                <span className="flex items-center gap-2.5 min-w-0">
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
                    <span className="block text-xs font-semibold leading-tight truncate">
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
      )}

      {/* Flyout Popover: Quick Chart Appearance (Background, Candles, Grid, Crosshair, Theme) */}
      {openPopover?.kind === 'chartColors' && (
        <div
          ref={popoverRef}
          className="meridian-popover-enter meridian-floating-rail fixed z-50 w-64 p-3.5 rounded-2xl border flex flex-col gap-3 max-h-[calc(100vh-124px)] overflow-y-auto"
          style={{
            left: openPopover.left,
            top: popoverTop,
            borderColor: 'var(--border-color)',
            color: 'var(--text-primary)',
          }}
        >
          <div
            className="flex items-center justify-between border-b pb-2"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <span className="text-xs font-semibold">Chart Appearance</span>
            <button
              type="button"
              onClick={onResetChartColors}
              className="meridian-btn-soft flex items-center gap-1 h-6 px-2 rounded-full text-[10px] font-semibold"
              title="Reset chart colors to theme default"
            >
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>

          {/* Segmented Theme Switch */}
          <div
            className="grid grid-cols-3 gap-0.5 p-0.5 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
          >
            {(
              [
                { mode: 'light', label: 'Light', Icon: Sun },
                { mode: 'dark', label: 'Dark', Icon: Moon },
                { mode: 'system', label: 'System', Icon: Monitor },
              ] as const
            ).map(({ mode, label, Icon }) => {
              const active = themeMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeThemeMode(mode)}
                  className="meridian-pressable h-7 rounded-lg flex items-center justify-center gap-1 text-[11px] font-medium transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--bg-panel)' : 'transparent',
                    color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  <Icon className="w-3 h-3" />
                  {label}
                </button>
              );
            })}
          </div>

          {/* Chart Background */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span style={{ color: 'var(--text-secondary)' }}>Canvas background</span>
              <input
                type="color"
                value={activeChartBg}
                onChange={(e) => updateColorOverride('chartBgOverride', e.target.value)}
                className="w-5 h-4 rounded border cursor-pointer bg-transparent p-0"
                style={{ borderColor: 'var(--border-color)' }}
                aria-label="Chart background color"
              />
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {bgSwatches.map((c) => {
                const active = activeChartBg.toLowerCase() === c.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => updateColorOverride('chartBgOverride', c)}
                    className="meridian-pressable h-6 rounded-lg border flex items-center justify-center"
                    style={{
                      backgroundColor: c,
                      borderColor: active ? 'var(--accent-primary)' : 'var(--border-strong)',
                      borderWidth: active ? '2px' : '1px',
                    }}
                    aria-label={`Background ${c}`}
                  >
                    {active && (
                      <Check
                        className="w-3 h-3"
                        style={{ color: isLightHex(c) ? '#1c1917' : '#ffffff' }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bullish Candles */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span style={{ color: 'var(--text-secondary)' }}>Bullish candles</span>
              <input
                type="color"
                value={activeBullColor}
                onChange={(e) => updateColorOverride('bullishOverride', e.target.value)}
                className="w-5 h-4 rounded border cursor-pointer bg-transparent p-0"
                style={{ borderColor: 'var(--border-color)' }}
                aria-label="Bullish candle color"
              />
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {BULL_SWATCHES.map((c) => {
                const active = activeBullColor.toLowerCase() === c.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => updateColorOverride('bullishOverride', c)}
                    className="meridian-pressable h-6 rounded-lg border flex items-center justify-center"
                    style={{
                      backgroundColor: c,
                      borderColor: active ? 'var(--text-primary)' : 'transparent',
                      borderWidth: active ? '2px' : '1px',
                    }}
                    aria-label={`Bullish color ${c}`}
                  >
                    {active && <Check className="w-3 h-3 text-white" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bearish Candles */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span style={{ color: 'var(--text-secondary)' }}>Bearish candles</span>
              <input
                type="color"
                value={activeBearColor}
                onChange={(e) => updateColorOverride('bearishOverride', e.target.value)}
                className="w-5 h-4 rounded border cursor-pointer bg-transparent p-0"
                style={{ borderColor: 'var(--border-color)' }}
                aria-label="Bearish candle color"
              />
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {BEAR_SWATCHES.map((c) => {
                const active = activeBearColor.toLowerCase() === c.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => updateColorOverride('bearishOverride', c)}
                    className="meridian-pressable h-6 rounded-lg border flex items-center justify-center"
                    style={{
                      backgroundColor: c,
                      borderColor: active ? 'var(--text-primary)' : 'transparent',
                      borderWidth: active ? '2px' : '1px',
                    }}
                    aria-label={`Bearish color ${c}`}
                  >
                    {active && <Check className="w-3 h-3 text-white" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Gridlines & Crosshair */}
          <div
            className="grid grid-cols-2 gap-2 pt-2 border-t"
            style={{ borderColor: 'var(--border-color)' }}
          >
            <label className="flex items-center justify-between text-[11px] cursor-pointer">
              <span style={{ color: 'var(--text-secondary)' }}>Grid</span>
              <input
                type="color"
                value={activeGridColor}
                onChange={(e) => updateColorOverride('gridlineOverride', e.target.value)}
                className="w-5 h-4 rounded border cursor-pointer bg-transparent p-0"
                style={{ borderColor: 'var(--border-color)' }}
              />
            </label>
            <label className="flex items-center justify-between text-[11px] cursor-pointer">
              <span style={{ color: 'var(--text-secondary)' }}>Crosshair</span>
              <input
                type="color"
                value={activeCrosshairColor}
                onChange={(e) => updateColorOverride('crosshairOverride', e.target.value)}
                className="w-5 h-4 rounded border cursor-pointer bg-transparent p-0"
                style={{ borderColor: 'var(--border-color)' }}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() =>
                onUpdateChartSettings({
                  showHorizontalGrid: !chartSettings.showHorizontalGrid,
                })
              }
              className="meridian-pressable h-7 px-2.5 rounded-full border text-[11px] font-medium transition-colors"
              style={{
                backgroundColor: chartSettings.showHorizontalGrid
                  ? 'var(--accent-soft)'
                  : 'var(--bg-surface)',
                borderColor: chartSettings.showHorizontalGrid
                  ? 'var(--accent-primary)'
                  : 'var(--border-color)',
                color: chartSettings.showHorizontalGrid
                  ? 'var(--accent-primary)'
                  : 'var(--text-secondary)',
              }}
            >
              H-Grid
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateChartSettings({
                  showVerticalGrid: !chartSettings.showVerticalGrid,
                })
              }
              className="meridian-pressable h-7 px-2.5 rounded-full border text-[11px] font-medium transition-colors"
              style={{
                backgroundColor: chartSettings.showVerticalGrid
                  ? 'var(--accent-soft)'
                  : 'var(--bg-surface)',
                borderColor: chartSettings.showVerticalGrid
                  ? 'var(--accent-primary)'
                  : 'var(--border-color)',
                color: chartSettings.showVerticalGrid
                  ? 'var(--accent-primary)'
                  : 'var(--text-secondary)',
              }}
            >
              V-Grid
            </button>
          </div>
        </div>
      )}
    </>
  );
};
