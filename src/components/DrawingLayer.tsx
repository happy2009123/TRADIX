import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IChartApi, ISeriesApi, Logical, SeriesType, Time } from 'lightweight-charts';
import {
  Bell,
  Bookmark,
  Check,
  Copy,
  Lock,
  PaintBucket,
  Pencil,
  Settings,
  Tag,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  DrawingLabelPosition,
  DrawingObject,
  DrawingPoint,
  DrawingTool,
  OHLCVBar,
} from '../types/market';
import { formatPrice } from '../data/instruments';
import { getDrawingToolLabel } from '../data/drawingTools';
import { estimateTextAnnotationWidth } from '../utils/chartHelpers';
import {
  resolveToolStyleDefaults,
  saveToolStyleDefault,
} from '../utils/drawingToolStyles';
import {
  deleteDrawingTemplate,
  DrawingTemplate,
  extractDrawingTemplatePatch,
  getTemplatesForTool,
  onDrawingTemplatesChange,
  saveDrawingTemplate,
} from '../utils/drawingTemplates';
import { TvGripDotsIcon } from './TradingViewIcons';
import { DrawingSettingsModal } from './DrawingSettingsModal';
import { LabelPlacementPicker } from './LabelPlacementPicker';

interface DrawingLayerProps {
  chart: IChartApi | null;
  mainSeries: ISeriesApi<SeriesType> | null;
  bars: OHLCVBar[];
  timeframeSeconds: number;
  precision: number;
  paneId: string;
  symbol: string;
  activeTool: DrawingTool;
  magnetMode: boolean;
  snapMode?: 'off' | 'weak' | 'strong';
  angleSnap?: boolean;
  drawings: DrawingObject[];
  drawingColor: string;
  drawingLineWidth?: number;
  drawingLineStyle?: 'solid' | 'dashed' | 'dotted';
  drawingsVisible?: boolean;
  onAddDrawing: (drawing: DrawingObject) => void;
  onUpdateDrawing?: (id: string, patch: Partial<DrawingObject>) => void;
  onRemoveDrawing: (id: string) => void;
  onRequestTextInput: (
    point: DrawingPoint,
    tool?: 'text' | 'note' | 'callout',
    points?: DrawingPoint[]
  ) => void;
  onEditDrawingText?: (drawing: DrawingObject) => void;
  onToolComplete: () => void;
  onExecutePositionDrawing?: (
    side: 'long' | 'short',
    entryPrice: number,
    tp: number,
    sl: number,
    notionalUsd: number
  ) => void;
  onCreateAlert?: (
    symbol: string,
    condition: 'above' | 'below',
    targetPrice: number,
    note?: string
  ) => void;
  latestMarketPrice?: number;
  getLatestMarketPrice?: () => number;
  viewportSyncBusRef?: React.MutableRefObject<Set<() => void>>;
  renderTick?: number;
  floatingTopBar?: boolean;
  compactMobile?: boolean;
  /** When true, a drawing tool waits for a tap/click placement with a crosshair guide instead of drag-to-draw. */
  aimMode?: boolean;
}

const QUICK_EDIT_COLORS = [
  '#1c1917',
  '#57534e',
  '#78716c',
  '#ffffff',
  '#c2410c',
  '#a16207',
  '#b45309',
  '#0b8a4b',
  '#eab308',
  '#f97316',
  '#d92d3b',
  '#be123c',
];
const SELECTION_ACCENT = '#c2410c';
const EXTENDABLE_LINE_TOOLS = new Set<DrawingObject['tool']>([
  'trendline',
  'ray',
  'info-line',
  'extended-line',
  'trend-angle',
  'channel',
  'arrow',
]);

function isLightSwatchHex(hex: string): boolean {
  const c = hex.replace('#', '');
  if (c.length !== 6) return false;
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 180;
}

interface ScreenPoint {
  x: number;
  y: number;
}

type BoxHandleRole = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
type PositionHandleRole = 'pos-entry' | 'pos-tp' | 'pos-sl' | 'pos-right-tp' | 'pos-right-sl';

type DragEditState =
  | {
      drawingId: string;
      mode: 'point';
      pointIndex: number;
      origPoints: DrawingPoint[];
      origScreenPoints: ScreenPoint[];
      startPoint: DrawingPoint;
      startScreen: ScreenPoint;
      livePoints: DrawingPoint[];
    }
  | {
      drawingId: string;
      mode: 'move';
      origPoints: DrawingPoint[];
      origScreenPoints: ScreenPoint[];
      startPoint: DrawingPoint;
      startScreen: ScreenPoint;
      livePoints: DrawingPoint[];
    }
  | {
      drawingId: string;
      mode: 'box';
      role: BoxHandleRole;
      origBox: { leftTime: number; rightTime: number; topPrice: number; bottomPrice: number };
      origPoints: DrawingPoint[];
      origScreenPoints: ScreenPoint[];
      startPoint: DrawingPoint;
      startScreen: ScreenPoint;
      livePoints: DrawingPoint[];
    }
  | {
      drawingId: string;
      mode: 'position';
      role: PositionHandleRole;
      isLong: boolean;
      origPoints: DrawingPoint[];
      origScreenPoints: ScreenPoint[];
      startPoint: DrawingPoint;
      startScreen: ScreenPoint;
      livePoints: DrawingPoint[];
    };

const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const FIB_EXT_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618];
const FIB_CHANNEL_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618];

const getRequiredPointCount = (tool: DrawingTool): number | null => {
  switch (tool) {
    case 'channel':
    case 'disjoint-channel':
    case 'fib-extension':
    case 'fib-channel':
    case 'pitchfork':
    case 'rotated-rectangle':
    case 'triangle':
    case 'arc':
      return 3;
    case 'abcd':
    case 'elliott-correction':
      return 4;
    case 'xabcd':
      return 5;
    case 'elliott-impulse':
      return 6;
    case 'head-shoulders':
      return 7;
    case 'trendline':
    case 'ray':
    case 'info-line':
    case 'extended-line':
    case 'trend-angle':
    case 'arrow':
    case 'rectangle':
    case 'ellipse':
    case 'fibonacci':
    case 'gann-box':
    case 'forecast':
    case 'price-range':
    case 'date-range':
    case 'date-price-range':
    case 'callout':
    case 'measure':
      return 2;
    default:
      return null;
  }
};

const isFreehandTool = (tool: DrawingTool): tool is 'brush' | 'highlighter' =>
  tool === 'brush' || tool === 'highlighter';

const isSingleTapPromptTool = (tool: DrawingTool): tool is 'text' | 'note' =>
  tool === 'text' || tool === 'note';

type SingleTapInstantTool =
  | 'hline'
  | 'hray'
  | 'vline'
  | 'cross-line'
  | 'price-label'
  | 'arrow-mark-up'
  | 'arrow-mark-down'
  | 'flag';

const isSingleTapInstantTool = (tool: DrawingTool): tool is SingleTapInstantTool =>
  tool === 'hline' ||
  tool === 'hray' ||
  tool === 'vline' ||
  tool === 'cross-line' ||
  tool === 'price-label' ||
  tool === 'arrow-mark-up' ||
  tool === 'arrow-mark-down' ||
  tool === 'flag';

const formatDurationShort = (seconds: number): string => {
  const abs = Math.max(0, Math.round(Math.abs(seconds)));
  if (abs < 3600) return `${Math.max(1, Math.round(abs / 60))}m`;
  if (abs < 86400) return `${(abs / 3600).toFixed(abs % 3600 === 0 ? 0 : 1)}h`;
  return `${(abs / 86400).toFixed(abs % 86400 === 0 ? 0 : 1)}d`;
};

const formatAxisTimestamp = (unixSeconds: number, timeframeSeconds: number): string => {
  const date = new Date(Math.round(unixSeconds) * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (timeframeSeconds >= 86400) {
    return `${days[date.getDay()]} ${pad(date.getDate())} ${months[date.getMonth()]}`;
  }
  return `${pad(date.getDate())} ${months[date.getMonth()]} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const AREA_LABEL_TOOLS = new Set<DrawingObject['tool']>([
  'rectangle',
  'rotated-rectangle',
  'ellipse',
  'triangle',
  'arc',
  'channel',
  'disjoint-channel',
  'fibonacci',
  'fib-extension',
  'fib-channel',
  'gann-box',
  'long-position',
  'short-position',
  'price-range',
  'date-range',
  'date-price-range',
]);

const SLOPED_LINE_LABEL_TOOLS = new Set<DrawingObject['tool']>([
  'trendline',
  'ray',
  'info-line',
  'extended-line',
  'trend-angle',
  'arrow',
]);

const getDefaultLabelPosition = (tool: DrawingObject['tool']): DrawingLabelPosition => {
  if (AREA_LABEL_TOOLS.has(tool)) return 'middle';
  if (SLOPED_LINE_LABEL_TOOLS.has(tool)) return 'top-right';
  return 'top';
};

const splitLabelPosition = (
  pos: DrawingLabelPosition
): { v: 'top' | 'middle' | 'bottom'; h: 'left' | 'center' | 'right' } => {
  switch (pos) {
    case 'top-left':
      return { v: 'top', h: 'left' };
    case 'top':
      return { v: 'top', h: 'center' };
    case 'top-right':
      return { v: 'top', h: 'right' };
    case 'left':
      return { v: 'middle', h: 'left' };
    case 'middle':
      return { v: 'middle', h: 'center' };
    case 'right':
      return { v: 'middle', h: 'right' };
    case 'bottom-left':
      return { v: 'bottom', h: 'left' };
    case 'bottom':
      return { v: 'bottom', h: 'center' };
    case 'bottom-right':
      return { v: 'bottom', h: 'right' };
  }
};

interface ComputedLabelLayout {
  x: number;
  y: number;
  angleDeg: number;
  anchor: 'start' | 'middle' | 'end';
  transform: string;
  isOnLineMiddle: boolean;
}

const computeDrawingLabelLayout = (
  tool: DrawingObject['tool'],
  posRaw: DrawingLabelPosition | undefined,
  screens: ScreenPoint[],
  fontSize: number,
  paneWidth: number,
  paneHeight: number
): ComputedLabelLayout => {
  const pos = posRaw || getDefaultLabelPosition(tool);
  const { v, h } = splitLabelPosition(pos);
  const isHoriz = tool === 'hline' || tool === 'hray' || tool === 'cross-line';

  // Sloped line tools: ride cleanly along the line angle & stay right-side up
  if (SLOPED_LINE_LABEL_TOOLS.has(tool) && screens.length >= 2) {
    const pA = screens[0].x <= screens[1].x ? screens[0] : screens[1];
    const pB = screens[0].x <= screens[1].x ? screens[1] : screens[0];
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const len = Math.hypot(dx, dy);
    if (len > 2) {
      const angleRad = Math.atan2(dy, dx);
      const angleDeg = (angleRad * 180) / Math.PI;
      // Perpendicular normal pointing visually upward on screen (-Y)
      const nx = Math.sin(angleRad);
      const ny = -Math.cos(angleRad);
      const t = h === 'left' ? 0.05 : h === 'right' ? 0.95 : 0.5;
      const anchor: 'start' | 'middle' | 'end' =
        h === 'left' ? 'start' : h === 'right' ? 'end' : 'middle';
      const gap = fontSize * 0.62 + 5;
      const perp = v === 'top' ? gap : v === 'bottom' ? -gap : 0;
      const x = pA.x + dx * t + nx * perp;
      const y = pA.y + dy * t + ny * perp;
      return {
        x,
        y,
        angleDeg,
        anchor,
        transform: `translate(${x.toFixed(1)}, ${y.toFixed(1)}) rotate(${angleDeg.toFixed(2)})`,
        isOnLineMiddle: v === 'middle',
      };
    }
  }

  // Horizontal line tools
  if (isHoriz && screens.length >= 1) {
    const ly = screens[0].y;
    const yOffset = v === 'top' ? -(fontSize * 0.62 + 5) : v === 'bottom' ? fontSize * 0.62 + 6 : 0;
    const y = Math.max(fontSize, Math.min(paneHeight - fontSize, ly + yOffset));
    const anchor: 'start' | 'middle' | 'end' =
      h === 'left' ? 'start' : h === 'right' ? 'end' : 'middle';
    const x =
      h === 'left'
        ? Math.max(12, Math.min(paneWidth - 80, tool === 'hray' ? screens[0].x + 8 : 14))
        : h === 'right'
          ? Math.max(60, paneWidth - 14)
          : Math.max(60, Math.min(paneWidth - 60, paneWidth / 2));
    return {
      x,
      y,
      angleDeg: 0,
      anchor,
      transform: `translate(${x.toFixed(1)}, ${y.toFixed(1)})`,
      isOnLineMiddle: v === 'middle',
    };
  }

  // Area / Shape / Multi-point tools: TradingView-style inside box placement
  const minX = Math.min(...screens.map((s) => s.x));
  const maxX = Math.max(...screens.map((s) => s.x));
  const minY = Math.min(...screens.map((s) => s.y));
  const maxY = Math.max(...screens.map((s) => s.y));
  const w = maxX - minX;
  const hBox = maxY - minY;
  const padX = Math.min(12, Math.max(5, w * 0.08));
  const padY = Math.min(12, Math.max(5, hBox * 0.12));

  const anchor: 'start' | 'middle' | 'end' =
    h === 'left' ? 'start' : h === 'right' ? 'end' : 'middle';
  const x = h === 'left' ? minX + padX : h === 'right' ? maxX - padX : (minX + maxX) / 2;

  const isCompact = hBox < fontSize * 1.9;
  let y: number;
  if (v === 'middle') {
    y = (minY + maxY) / 2;
  } else if (v === 'top') {
    y = isCompact ? minY - fontSize * 0.6 - 5 : minY + padY + fontSize * 0.45;
  } else {
    y = isCompact ? maxY + fontSize * 0.6 + 6 : maxY - padY - fontSize * 0.45;
  }

  return {
    x,
    y,
    angleDeg: 0,
    anchor,
    transform: `translate(${x.toFixed(1)}, ${y.toFixed(1)})`,
    isOnLineMiddle: false,
  };
};

const DrawingLayerInner: React.FC<DrawingLayerProps> = ({
  chart,
  mainSeries,
  bars,
  timeframeSeconds,
  precision,
  paneId,
  symbol,
  activeTool,
  magnetMode,
  snapMode,
  angleSnap = false,
  drawings,
  drawingColor,
  drawingLineWidth = 1.75,
  drawingLineStyle = 'solid',
  drawingsVisible = true,
  onAddDrawing,
  onUpdateDrawing,
  onRemoveDrawing,
  onRequestTextInput,
  onEditDrawingText,
  onToolComplete,
  onExecutePositionDrawing,
  onCreateAlert,
  latestMarketPrice = 0,
  getLatestMarketPrice,
  viewportSyncBusRef,
  renderTick = 0,
  floatingTopBar = false,
  compactMobile = false,
  aimMode = true,
}) => {
  const getToolDefaultStyle = useCallback(
    (tool: DrawingTool | DrawingObject['tool']) =>
      resolveToolStyleDefaults(tool, {
        color: drawingColor,
        lineWidth: drawingLineWidth,
        lineStyle: drawingLineStyle,
      }),
    [drawingColor, drawingLineWidth, drawingLineStyle]
  );

  const activeDraftStyle = getToolDefaultStyle(activeTool);
  const [, setViewportTick] = useState(0);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const selectedHandlesGroupRef = useRef<SVGGElement | null>(null);
  const axisPriceBandRef = useRef<HTMLDivElement | null>(null);
  const axisTimeBandRef = useRef<HTMLDivElement | null>(null);
  const axisTopPricePillRef = useRef<HTMLDivElement | null>(null);
  const axisBotPricePillRef = useRef<HTMLDivElement | null>(null);
  const axisLeftTimePillRef = useRef<HTMLDivElement | null>(null);
  const axisRightTimePillRef = useRef<HTMLDivElement | null>(null);

  const [paneBox, setPaneBox] = useState<{
    width: number;
    height: number;
    leftOffset: number;
    rightScaleWidth: number;
    timeScaleHeight: number;
  }>({
    width: 0,
    height: 0,
    leftOffset: 0,
    rightScaleWidth: 0,
    timeScaleHeight: 0,
  });
  const [draftPoints, setDraftPoints] = useState<DrawingPoint[]>([]);
  const draftStart = draftPoints[0] ?? null;
  const [draftCurrent, setDraftCurrent] = useState<DrawingPoint | null>(null);
  const [hoverIndicator, setHoverIndicator] = useState<{
    x: number;
    y: number;
    point: DrawingPoint;
    isTouch?: boolean;
    magnetActive?: boolean;
    snapLabel?: string | null;
  } | null>(null);
  const justCreatedIdRef = useRef<string | null>(null);
  const prevDrawingIdsRef = useRef<Set<string>>(new Set(drawings.map((d) => d.id)));
  const prevSymbolRef = useRef<string>(symbol);
  const clipboardDrawingRef = useRef<DrawingObject | null>(null);
  const modifiersRef = useRef<{ ctrl: boolean; shift: boolean }>({ ctrl: false, shift: false });
  const dragModifiersRef = useRef<{ ctrl: boolean; shift: boolean }>({ ctrl: false, shift: false });
  const [dragHud, setDragHud] = useState<{
    x: number;
    y: number;
    magnetActive: boolean;
    snapLabel: string | null;
  } | null>(null);
  const [brushPoints, setBrushPoints] = useState<DrawingPoint[]>([]);
  const isBrushingRef = useRef(false);
  const brushPointsRef = useRef<DrawingPoint[]>([]);
  const [measureBox, setMeasureBox] = useState<{ start: DrawingPoint; end: DrawingPoint } | null>(
    null
  );
  const [hoveredDrawingId, setHoveredDrawingId] = useState<string | null>(null);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [isDraggingEdit, setIsDraggingEdit] = useState(false);

  const dragEditRef = useRef<DragEditState | null>(null);
  const dragLiveCoordsRef = useRef<ScreenPoint | null>(null);
  const dragLiveDeltaRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const captureElemRef = useRef<{ el: Element; pointerId: number } | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    id: string;
    points: DrawingPoint[];
    screenPoints?: ScreenPoint[];
  } | null>(null);
  const pointerDownScreenRef = useRef<{ x: number; y: number } | null>(null);
  const pendingTextPressRef = useRef<{
    x: number;
    y: number;
    clientX: number;
    clientY: number;
    pt: DrawingPoint;
    tool: 'text' | 'note';
  } | null>(null);
  const lastShapeInteractionRef = useRef<number>(0);
  const magnifierWrapRef = useRef<HTMLDivElement | null>(null);
  const magnifierCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const magnifierPriceRef = useRef<HTMLDivElement | null>(null);
  const lastDrawingTapRef = useRef<{
    id: string;
    time: number;
    x: number;
    y: number;
  } | null>(null);

  // RAF throttling refs for smooth 60fps pointer updates
  const moveRafRef = useRef<number | null>(null);
  const pendingDragPreviewRef = useRef<{
    id: string;
    points: DrawingPoint[];
    screenPoints?: ScreenPoint[];
  } | null>(null);
  const pendingDraftMoveRef = useRef<{
    x: number;
    y: number;
    point: DrawingPoint;
    isTouch: boolean;
    magnetActive?: boolean;
    snapLabel?: string | null;
    updateDraft: boolean;
    updateMeasure: boolean;
    brushFlush: boolean;
  } | null>(null);
  const windowDragCleanupRef = useRef<(() => void) | null>(null);

  const [editToolbarPos, setEditToolbarPos] = useState<{ x: number; y: number } | null>(null);
  const [editSubPopover, setEditSubPopover] = useState<
    null | 'color' | 'fill' | 'style' | 'name' | 'templates' | 'settings'
  >(null);
  const [nameDraft, setNameDraft] = useState<string>('');
  const [templateNameDraft, setTemplateNameDraft] = useState<string>('');
  const [templateJustSaved, setTemplateJustSaved] = useState<boolean>(false);
  const [templateTick, setTemplateTick] = useState<number>(0);
  const [settingsModalDrawingId, setSettingsModalDrawingId] = useState<string | null>(null);

  // Touch double-tap on a drawing opens its settings (single tap keeps selection)
  const handleDrawingTapForDoubleTap = useCallback(
    (drawingId: string, ev: React.PointerEvent) => {
      if (ev.pointerType !== 'touch') return false;
      const now = performance.now();
      const prev = lastDrawingTapRef.current;
      if (
        prev &&
        prev.id === drawingId &&
        now - prev.time < 360 &&
        Math.hypot(ev.clientX - prev.x, ev.clientY - prev.y) < 30
      ) {
        lastDrawingTapRef.current = null;
        if (!onUpdateDrawing) return false;
        setSelectedDrawingId(drawingId);
        setSettingsModalDrawingId(drawingId);
        return true;
      }
      lastDrawingTapRef.current = { id: drawingId, time: now, x: ev.clientX, y: ev.clientY };
      return false;
    },
    [onUpdateDrawing]
  );

  useEffect(() => {
    return onDrawingTemplatesChange(() => setTemplateTick((t) => t + 1));
  }, []);
  const editToolbarRef = useRef<HTMLDivElement | null>(null);
  const editToolbarDragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const chartScrollLockedRef = useRef(false);

  const setChartInteractionLock = useCallback(
    (locked: boolean) => {
      if (!chart || chartScrollLockedRef.current === locked) return;
      chartScrollLockedRef.current = locked;
      try {
        chart.applyOptions(
          locked
            ? {
                handleScroll: false,
                handleScale: false,
              }
            : {
                handleScroll: {
                  mouseWheel: true,
                  pressedMouseMove: true,
                  horzTouchDrag: true,
                  vertTouchDrag: true,
                },
                handleScale: {
                  axisPressedMouseMove: {
                    time: true,
                    price: true,
                  },
                  axisDoubleClickReset: {
                    time: true,
                    price: false,
                  },
                  mouseWheel: true,
                  pinch: true,
                },
              }
        );
      } catch {
        // Ignore disposed chart
      }
    },
    [chart]
  );

  // Ensure chart scroll lock, window listeners, and pending animation frames are cleaned up on unmount
  useEffect(() => {
    return () => {
      if (moveRafRef.current !== null) {
        window.cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
      windowDragCleanupRef.current?.();
      windowDragCleanupRef.current = null;
      setChartInteractionLock(false);
    };
  }, [setChartInteractionLock]);

  const handleEditToolbarGripPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.preventDefault();
    const bar = editToolbarRef.current;
    const parent = bar?.parentElement;
    if (!bar || !parent) return;

    const parentRect = parent.getBoundingClientRect();
    const barRect = bar.getBoundingClientRect();

    editToolbarDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: barRect.left - parentRect.left,
      origY: barRect.top - parentRect.top,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleEditToolbarGripPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!editToolbarDragRef.current || !editToolbarRef.current?.parentElement) return;
    e.stopPropagation();

    const parentRect = editToolbarRef.current.parentElement.getBoundingClientRect();
    const barRect = editToolbarRef.current.getBoundingClientRect();
    const dx = e.clientX - editToolbarDragRef.current.startX;
    const dy = e.clientY - editToolbarDragRef.current.startY;

    const maxX = Math.max(4, parentRect.width - barRect.width - 4);
    const maxY = Math.max(4, parentRect.height - barRect.height - 4);

    const nextX = Math.min(Math.max(4, editToolbarDragRef.current.origX + dx), maxX);
    const nextY = Math.min(Math.max(4, editToolbarDragRef.current.origY + dy), maxY);

    setEditToolbarPos({ x: nextX, y: nextY });
  };

  const handleEditToolbarGripPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (editToolbarDragRef.current) {
      e.stopPropagation();
      editToolbarDragRef.current = null;
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    if (editToolbarPos === null) return;
    const handleResize = () => {
      const bar = editToolbarRef.current;
      const parent = bar?.parentElement;
      if (!bar || !parent || !editToolbarPos) return;
      const parentRect = parent.getBoundingClientRect();
      const barRect = bar.getBoundingClientRect();
      const maxX = Math.max(4, parentRect.width - barRect.width - 4);
      const maxY = Math.max(4, parentRect.height - barRect.height - 4);
      if (editToolbarPos.x > maxX || editToolbarPos.y > maxY) {
        setEditToolbarPos({
          x: Math.min(editToolbarPos.x, maxX),
          y: Math.min(editToolbarPos.y, maxY),
        });
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [editToolbarPos]);

  const hasActiveDrawingsRef = useRef(false);
  hasActiveDrawingsRef.current =
    activeTool !== 'cursor' ||
    (drawingsVisible &&
      drawings.some((d) => d.visible && d.paneId === paneId && d.symbol === symbol));
  const mainSeriesRef = useRef(mainSeries);
  mainSeriesRef.current = mainSeries;

  // Subscribe ONCE to chart viewport changes and drive rAF-throttled local redraws
  // without forcing the parent ChartPane to re-render on every frame.
  useEffect(() => {
    if (!chart) return;
    const ts = chart.timeScale();
    const syncSize = () => {
      try {
        const size = chart.paneSize(0);
        const leftScaleWidth = chart.priceScale('left').width();
        const rightScaleWidth = chart.priceScale('right').width();
        const timeScaleHeight = chart.timeScale().height();
        const w = Math.max(0, size.width);
        const h = Math.max(0, size.height);
        setPaneBox((prev) =>
          prev.width === w &&
          prev.height === h &&
          prev.leftOffset === leftScaleWidth &&
          prev.rightScaleWidth === rightScaleWidth &&
          prev.timeScaleHeight === timeScaleHeight
            ? prev
            : {
                width: w,
                height: h,
                leftOffset: leftScaleWidth,
                rightScaleWidth,
                timeScaleHeight,
              }
        );
      } catch {
        // Ignore if chart disposed
      }
    };
    syncSize();

    let rafId: number | null = null;
    let lastPriceTop: number | null = null;
    let lastPriceBot: number | null = null;

    const capturePriceBounds = () => {
      const s = mainSeriesRef.current;
      if (!s) return { top: null, bot: null };
      try {
        const h = Math.max(10, chart.paneSize(0).height);
        return {
          top: s.coordinateToPrice(0),
          bot: s.coordinateToPrice(h),
        };
      } catch {
        return { top: null, bot: null };
      }
    };

    const scheduleViewportSync = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        syncSize();
        if (hasActiveDrawingsRef.current) {
          const b = capturePriceBounds();
          lastPriceTop = b.top;
          lastPriceBot = b.bot;
          setViewportTick((t) => (t + 1) % 100000);
        }
      });
    };

    const handleVerticalDragCheck = () => {
      if (!hasActiveDrawingsRef.current || rafId !== null) return;
      const b = capturePriceBounds();
      if (b.top !== lastPriceTop || b.bot !== lastPriceBot) {
        scheduleViewportSync();
      }
    };

    const chartEl = chart.chartElement();
    const onPointerMovePassive = (e: PointerEvent) => {
      if (e.buttons !== 0) handleVerticalDragCheck();
    };
    const onTouchMovePassive = () => {
      handleVerticalDragCheck();
    };

    ts.subscribeVisibleLogicalRangeChange(scheduleViewportSync);
    const bus = viewportSyncBusRef?.current;
    if (bus) bus.add(scheduleViewportSync);
    chartEl?.addEventListener('pointermove', onPointerMovePassive, { passive: true });
    chartEl?.addEventListener('touchmove', onTouchMovePassive, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      try {
        ts.unsubscribeVisibleLogicalRangeChange(scheduleViewportSync);
      } catch {
        // Ignore
      }
      if (bus) bus.delete(scheduleViewportSync);
      chartEl?.removeEventListener('pointermove', onPointerMovePassive);
      chartEl?.removeEventListener('touchmove', onTouchMovePassive);
    };
  }, [chart, viewportSyncBusRef]);

  // Keep optional external renderTick prop reactive without churning listeners
  useEffect(() => {
    if (renderTick > 0) {
      setViewportTick((t) => (t + 1) % 100000);
    }
  }, [renderTick]);

  // Track live Ctrl/Cmd & Shift modifier keys globally for instant magnet/angle feedback
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      modifiersRef.current = { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };
    };
    const onKeyUp = (e: KeyboardEvent) => {
      modifiersRef.current = { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey };
    };
    const onBlur = () => {
      modifiersRef.current = { ctrl: false, shift: false };
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Auto-select newly added external drawings (e.g. Text / Note / Callout from TextAnnotationModal)
  useEffect(() => {
    const prevIds = prevDrawingIdsRef.current;
    const nextIds = new Set(drawings.map((d) => d.id));
    let newlyAddedForPane: DrawingObject | null = null;
    for (const d of drawings) {
      if (!prevIds.has(d.id) && d.paneId === paneId && d.symbol === symbol) {
        newlyAddedForPane = d;
      }
    }
    prevDrawingIdsRef.current = nextIds;
    if (newlyAddedForPane && activeTool === 'cursor') {
      lastShapeInteractionRef.current = Date.now();
      setSelectedDrawingId(newlyAddedForPane.id);
    }
  }, [drawings, paneId, symbol, activeTool]);

  // Clear draft and unlock chart if tool or symbol changes (preserve auto-selection right after drawing!)
  useEffect(() => {
    const symbolChanged = prevSymbolRef.current !== symbol;
    prevSymbolRef.current = symbol;

    setDraftPoints([]);
    setDraftCurrent(null);
    setHoverIndicator(null);
    setBrushPoints([]);
    brushPointsRef.current = [];
    isBrushingRef.current = false;
    setDragPreview(null);
    setIsDraggingEdit(false);
    setDragHud(null);
    dragEditRef.current = null;
    pendingTextPressRef.current = null;
    setChartInteractionLock(false);

    if (symbolChanged) {
      justCreatedIdRef.current = null;
      setSelectedDrawingId(null);
    } else if (activeTool === 'cursor' && justCreatedIdRef.current) {
      const keepId = justCreatedIdRef.current;
      justCreatedIdRef.current = null;
      lastShapeInteractionRef.current = Date.now();
      setSelectedDrawingId(keepId);
    } else {
      justCreatedIdRef.current = null;
      setSelectedDrawingId(null);
    }

    if (activeTool !== 'measure') {
      setMeasureBox(null);
    }
  }, [activeTool, symbol, setChartInteractionLock]);

  const commitPolylineDraft = useCallback(
    (ptsToCommit: DrawingPoint[]) => {
      // Deduplicate nearly identical consecutive points (e.g. from double-click)
      const cleaned: DrawingPoint[] = [];
      for (const p of ptsToCommit) {
        const prev = cleaned[cleaned.length - 1];
        if (!prev || prev.time !== p.time || prev.price !== p.price) {
          cleaned.push(p);
        }
      }
      setDraftPoints([]);
      setDraftCurrent(null);
      setHoverIndicator(null);
      if (cleaned.length >= 2) {
        const id = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const style = getToolDefaultStyle('polyline');
        onAddDrawing({
          id,
          paneId,
          symbol,
          tool: 'polyline',
          points: cleaned,
          color: style.color,
          lineWidth: style.lineWidth,
          lineStyle: style.lineStyle,
          visible: true,
          createdAt: Date.now(),
        });
        justCreatedIdRef.current = id;
        lastShapeInteractionRef.current = Date.now();
        setSelectedDrawingId(id);
        onToolComplete();
      }
    },
    [getToolDefaultStyle, onAddDrawing, onToolComplete, paneId, symbol]
  );

  // Allow Escape to cancel active multi-point draft, or Enter to finish polyline
  useEffect(() => {
    if (draftPoints.length === 0) return;
    const onDraftKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDraftPoints([]);
        setDraftCurrent(null);
      } else if (e.key === 'Enter' && activeTool === 'polyline' && draftPoints.length >= 2) {
        e.preventDefault();
        commitPolylineDraft(draftPoints);
      }
    };
    window.addEventListener('keydown', onDraftKey);
    return () => window.removeEventListener('keydown', onDraftKey);
  }, [activeTool, commitPolylineDraft, draftPoints]);

  // Deselect active drawing cleanly when clicking anywhere outside the drawing & its floating toolbar
  useEffect(() => {
    if (activeTool !== 'cursor' || !selectedDrawingId) return;

    const shouldIgnoreDeselect = () => {
      if (Date.now() - lastShapeInteractionRef.current < 200) return true;
      if (dragEditRef.current) return true;
      if (settingsModalDrawingId !== null) return true;
      return false;
    };

    const handleGlobalPointerDown = (ev: PointerEvent) => {
      if (shouldIgnoreDeselect()) return;
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      if (editToolbarRef.current?.contains(target)) return;
      if (selectedHandlesGroupRef.current?.contains(target)) return;
      if (target.closest('[role="dialog"]')) return;
      if (target.closest(`[data-drawing-id="${selectedDrawingId}"]`)) return;
      if (target.closest(`[data-label-id="${selectedDrawingId}"]`)) return;
      // Clicking another drawing will switch selection via its own handler
      if (target.closest('[data-drawing-id]')) return;
      setSelectedDrawingId(null);
    };

    const handleChartTap = () => {
      if (shouldIgnoreDeselect()) return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') return;
      if (editSubPopover !== null) return;
      setSelectedDrawingId(null);
    };

    document.addEventListener('pointerdown', handleGlobalPointerDown, { capture: true });
    chart?.subscribeClick(handleChartTap);
    return () => {
      document.removeEventListener('pointerdown', handleGlobalPointerDown, { capture: true });
      try {
        chart?.unsubscribeClick(handleChartTap);
      } catch {
        // ignore if disposed
      }
    };
  }, [chart, activeTool, selectedDrawingId, editSubPopover, settingsModalDrawingId]);

  useEffect(() => {
    setEditSubPopover(null);
  }, [selectedDrawingId]);

  // Selected drawing keyboard shortcuts: Delete, Duplicate (Ctrl+D), Copy/Paste (Ctrl+C/V), Lock (Ctrl+L), Arrow Nudge
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName;
      const isInput =
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        activeTag === 'SELECT' ||
        Boolean((document.activeElement as HTMLElement | null)?.isContentEditable);
      if (isInput) return;

      const mod = e.ctrlKey || e.metaKey;

      // Ctrl/Cmd + V: Paste copied drawing onto active chart
      if (mod && e.key.toLowerCase() === 'v' && clipboardDrawingRef.current) {
        e.preventDefault();
        const src = clipboardDrawingRef.current;
        const offset = Math.max(timeframeSeconds * 4, 1);
        const cloneId = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const cloned: DrawingObject = {
          ...src,
          id: cloneId,
          paneId,
          symbol,
          locked: false,
          createdAt: Date.now(),
          points: src.points.map((pt) => ({ time: pt.time + offset, price: pt.price })),
        };
        clipboardDrawingRef.current = cloned;
        onAddDrawing(cloned);
        justCreatedIdRef.current = cloneId;
        lastShapeInteractionRef.current = Date.now();
        setSelectedDrawingId(cloneId);
        return;
      }

      if (!selectedDrawingId) return;
      const targetDrawing = drawings.find((d) => d.id === selectedDrawingId);
      if (!targetDrawing) return;

      if (e.key === 'Escape') {
        setSelectedDrawingId(null);
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onRemoveDrawing(selectedDrawingId);
        setSelectedDrawingId(null);
        return;
      }

      if (mod && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        clipboardDrawingRef.current = targetDrawing;
        return;
      }

      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const offset = Math.max(timeframeSeconds * 4, 1);
        const cloneId = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        onAddDrawing({
          ...targetDrawing,
          id: cloneId,
          locked: false,
          createdAt: Date.now(),
          points: targetDrawing.points.map((pt) => ({ time: pt.time + offset, price: pt.price })),
        });
        justCreatedIdRef.current = cloneId;
        lastShapeInteractionRef.current = Date.now();
        setSelectedDrawingId(cloneId);
        return;
      }

      if (mod && e.key.toLowerCase() === 'l' && onUpdateDrawing) {
        e.preventDefault();
        onUpdateDrawing(selectedDrawingId, { locked: !targetDrawing.locked });
        return;
      }

      // Precision arrow-key nudging (Shift for 5x step)
      if (
        !mod &&
        !e.altKey &&
        !targetDrawing.locked &&
        onUpdateDrawing &&
        (e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown')
      ) {
        e.preventDefault();
        const mult = e.shiftKey ? 5 : 1;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          const dt = (e.key === 'ArrowRight' ? 1 : -1) * timeframeSeconds * mult;
          onUpdateDrawing(selectedDrawingId, {
            points: targetDrawing.points.map((pt) => ({ time: pt.time + dt, price: pt.price })),
          });
        } else {
          let priceStep = Math.pow(10, -precision) * 2;
          if (mainSeries && paneBox.height > 20) {
            try {
              const pTop = mainSeries.coordinateToPrice(0);
              const pBot = mainSeries.coordinateToPrice(paneBox.height);
              if (pTop !== null && pBot !== null) {
                const span = Math.abs(Number(pTop) - Number(pBot));
                if (Number.isFinite(span) && span > 0) {
                  priceStep = (span / paneBox.height) * 2;
                }
              }
            } catch {
              // keep fallback step
            }
          }
          const dp = (e.key === 'ArrowUp' ? 1 : -1) * priceStep * mult;
          onUpdateDrawing(selectedDrawingId, {
            points: targetDrawing.points.map((pt) => ({
              time: pt.time,
              price: Number((pt.price + dp).toFixed(precision)),
            })),
          });
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    selectedDrawingId,
    drawings,
    onRemoveDrawing,
    onAddDrawing,
    onUpdateDrawing,
    timeframeSeconds,
    paneId,
    symbol,
    mainSeries,
    paneBox.height,
    precision,
  ]);

  const getTimeScaleAffine = useCallback(() => {
    if (!chart || bars.length === 0) return null;
    const ts = chart.timeScale();
    const probeX = Math.max(12, paneBox.width * 0.5);
    const probeLogical = ts.coordinateToLogical(probeX);
    const iRef =
      probeLogical !== null
        ? Math.max(0, Math.min(bars.length - 1, Math.round(probeLogical)))
        : Math.max(0, bars.length - 1);
    const xRef = ts.logicalToCoordinate(iRef as Logical);
    if (xRef === null) return null;

    let spacing = 8;
    const xNext = ts.logicalToCoordinate((iRef + 1) as Logical);
    if (xNext !== null && Math.abs(xNext - xRef) > 0.05) {
      spacing = xNext - xRef;
    } else {
      const xPrev = ts.logicalToCoordinate((iRef - 1) as Logical);
      if (xPrev !== null && Math.abs(xRef - xPrev) > 0.05) {
        spacing = xRef - xPrev;
      }
    }
    return { ts, iRef, xRef, spacing };
  }, [chart, bars, paneBox.width]);

  // Compute time-scale affine transform once per render so rendering dozens of
  // drawings or long polylines/brush paths avoids hundreds of chart API calls.
  const renderAffine = paneBox.width > 0 ? getTimeScaleAffine() : null;

  const timeToX = useCallback(
    (time: number): number | null => {
      if (!chart || bars.length === 0) return null;
      const affine = renderAffine || getTimeScaleAffine();
      if (!affine) return null;
      const { iRef, xRef, spacing } = affine;

      let exactLogical: number;
      const lastIdx = bars.length - 1;
      if (time >= bars[lastIdx].time) {
        exactLogical = lastIdx + (time - bars[lastIdx].time) / timeframeSeconds;
      } else if (time <= bars[0].time) {
        exactLogical = (time - bars[0].time) / timeframeSeconds;
      } else {
        let lo = 0;
        let hi = lastIdx;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (bars[mid].time <= time) lo = mid;
          else hi = mid;
        }
        const span = bars[lo + 1].time - bars[lo].time;
        const frac = span > 0 ? (time - bars[lo].time) / span : 0;
        exactLogical = lo + frac;
      }

      return xRef + (exactLogical - iRef) * spacing;
    },
    [chart, bars, timeframeSeconds, renderAffine, getTimeScaleAffine]
  );

  const xToTime = useCallback(
    (x: number): number | null => {
      if (!chart || bars.length === 0) return null;
      const affine = getTimeScaleAffine();
      if (!affine) return null;
      const { iRef, xRef, spacing } = affine;

      const exactLogical = iRef + (x - xRef) / spacing;
      const lastIdx = bars.length - 1;
      if (exactLogical >= lastIdx) {
        return bars[lastIdx].time + (exactLogical - lastIdx) * timeframeSeconds;
      }
      if (exactLogical <= 0) {
        return bars[0].time + exactLogical * timeframeSeconds;
      }
      const i0 = Math.floor(exactLogical);
      const i1 = Math.min(lastIdx, i0 + 1);
      const frac = exactLogical - i0;
      return bars[i0].time + (bars[i1].time - bars[i0].time) * frac;
    },
    [chart, bars, timeframeSeconds, getTimeScaleAffine]
  );

  const yToPrice = useCallback(
    (y: number): number | null => {
      if (!mainSeries) return null;
      const direct = mainSeries.coordinateToPrice(y);
      if (direct !== null) return Number(direct);
      const pTop = mainSeries.coordinateToPrice(0);
      const h = Math.max(10, paneBox.height || 200);
      const pBot = mainSeries.coordinateToPrice(h);
      if (pTop === null || pBot === null) return null;
      return Number(pTop) + ((Number(pBot) - Number(pTop)) * y) / h;
    },
    [mainSeries, paneBox.height]
  );

  const pointToScreen = useCallback(
    (pt: DrawingPoint): ScreenPoint | null => {
      if (!mainSeries) return null;
      const x = timeToX(pt.time);
      const y = mainSeries.priceToCoordinate(pt.price);
      if (x === null || y === null) return null;
      return { x, y };
    },
    [mainSeries, timeToX]
  );

  const resolvedSnapMode: 'off' | 'weak' | 'strong' =
    snapMode ?? (magnetMode ? 'weak' : 'off');
  const isMagnetEnabled = resolvedSnapMode !== 'off';

  const screenToPoint = useCallback(
    (
      x: number,
      y: number,
      allowMagnet = isMagnetEnabled,
      clampToPane = true
    ): DrawingPoint | null => {
      if (!mainSeries || !chart) return null;
      const targetX = clampToPane ? Math.max(0, Math.min(paneBox.width || x, x)) : x;
      const targetY = clampToPane ? Math.max(0, Math.min(paneBox.height || y, y)) : y;
      const time = xToTime(targetX);
      let price = yToPrice(targetY);
      if (time === null || price === null) return null;

      let snappedTime = time;
      if (allowMagnet && bars.length > 0) {
        let nearest = bars[0];
        const lastIdx = bars.length - 1;
        if (time >= bars[lastIdx].time) {
          nearest = bars[lastIdx];
        } else if (time > bars[0].time) {
          let lo = 0;
          let hi = lastIdx;
          while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (bars[mid].time <= time) lo = mid;
            else hi = mid;
          }
          nearest =
            Math.abs(bars[hi].time - time) < Math.abs(bars[lo].time - time)
              ? bars[hi]
              : bars[lo];
        }
        const candidates = [nearest.open, nearest.high, nearest.low, nearest.close];
        let bestPrice = candidates[0];
        let bestScreenDist = Infinity;
        for (const c of candidates) {
          const cy = mainSeries.priceToCoordinate(c);
          if (cy !== null && Math.abs(cy - targetY) < bestScreenDist) {
            bestScreenDist = Math.abs(cy - targetY);
            bestPrice = c;
          }
        }
        const isStrong = resolvedSnapMode === 'strong';
        if (isStrong || bestScreenDist < 28) {
          price = bestPrice;
          const candleX = timeToX(nearest.time);
          if (isStrong || (candleX !== null && Math.abs(candleX - targetX) < 28)) {
            snappedTime = nearest.time;
          }
        }
      }

      return { time: snappedTime, price: Number(price) };
    },
    [
      mainSeries,
      chart,
      xToTime,
      yToPrice,
      timeToX,
      isMagnetEnabled,
      resolvedSnapMode,
      bars,
      paneBox.width,
      paneBox.height,
    ]
  );

  // Shift constraint helper: snaps lines to 45° increments (0°/45°/90°/...) and boxes to 1:1 square/circle
  const applyShiftConstraint = useCallback(
    (
      anchor: ScreenPoint,
      raw: ScreenPoint,
      tool: DrawingTool | 'measure'
    ): { x: number; y: number; label: string } => {
      const dx = raw.x - anchor.x;
      const dy = raw.y - anchor.y;
      if (Math.hypot(dx, dy) < 1) {
        return { x: raw.x, y: raw.y, label: '0°' };
      }

      if (tool === 'rectangle' || tool === 'ellipse' || tool === 'gann-box') {
        const size = Math.max(Math.abs(dx), Math.abs(dy));
        return {
          x: anchor.x + (dx >= 0 ? size : -size),
          y: anchor.y + (dy >= 0 ? size : -size),
          label: '1:1',
        };
      }

      // Snap angle in screen space to 45° increments (pixel-exact horizontal/vertical lock)
      const angleRad = Math.atan2(dy, dx);
      const stepIdx = Math.round(angleRad / (Math.PI / 4));
      const snappedRad = stepIdx * (Math.PI / 4);
      const dist = Math.hypot(dx, dy);
      const normIdx = ((stepIdx % 8) + 8) % 8;

      let sx: number;
      let sy: number;
      if (normIdx === 0 || normIdx === 4) {
        sx = anchor.x + (normIdx === 0 ? dist : -dist);
        sy = anchor.y;
      } else if (normIdx === 2 || normIdx === 6) {
        sx = anchor.x;
        sy = anchor.y + (normIdx === 2 ? dist : -dist);
      } else {
        sx = anchor.x + Math.cos(snappedRad) * dist;
        sy = anchor.y + Math.sin(snappedRad) * dist;
      }

      // Display intuitive chart-space angle (+up, -down)
      const degMap = ['0°', '-45°', '-90°', '-135°', '180°', '135°', '90°', '45°'];
      return { x: sx, y: sy, label: degMap[normIdx] || '0°' };
    },
    []
  );

  const clientToLocalCoords = useCallback((clientX: number, clientY: number, clamp = true) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const rawX = clientX - rect.left;
    const rawY = clientY - rect.top;
    if (!clamp) return { x: rawX, y: rawY };
    return {
      x: Math.max(0, Math.min(rect.width, rawX)),
      y: Math.max(0, Math.min(rect.height, rawY)),
    };
  }, []);

  // Magnifier lens shown while dragging drawing edge points / handles
  const hideMagnifier = useCallback(() => {
    if (magnifierWrapRef.current) {
      magnifierWrapRef.current.style.display = 'none';
    }
  }, []);

  const updateMagnifier = useCallback(
    (clientX: number, clientY: number, localX: number, localY: number) => {
      const wrapEl = magnifierWrapRef.current;
      if (!wrapEl) return;
      const SIZE = 116;
      const ZOOM = 2.4;
      const MARGIN = 8;
      let left = clientX + 22;
      if (left + SIZE > window.innerWidth - MARGIN) left = clientX - SIZE - 22;
      left = Math.max(MARGIN, Math.min(window.innerWidth - SIZE - MARGIN, left));
      let top = clientY - SIZE - 36;
      if (top < MARGIN + 48) top = clientY + 36;
      top = Math.max(MARGIN, Math.min(window.innerHeight - SIZE - 40, top));
      wrapEl.style.left = `${Math.round(left)}px`;
      wrapEl.style.top = `${Math.round(top)}px`;
      wrapEl.style.display = 'block';

      const canvas = magnifierCanvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const px = Math.round(SIZE * dpr);
        if (canvas.width !== px) {
          canvas.width = px;
          canvas.height = px;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, px, px);
          try {
            const chartEl = (
              chart as unknown as { chartElement?: () => HTMLElement } | null
            )?.chartElement?.();
            if (chartEl) {
              const canvases = Array.from(chartEl.querySelectorAll('canvas'));
              let best: HTMLCanvasElement | null = null;
              let bestArea = 0;
              for (const c of canvases) {
                const r = c.getBoundingClientRect();
                if (r.width < 40 || r.height < 40) continue;
                const area = r.width * r.height;
                if (area > bestArea) {
                  bestArea = area;
                  best = c;
                }
              }
              if (best) {
                const sr = best.getBoundingClientRect();
                const scaleX = best.width / sr.width;
                const scaleY = best.height / sr.height;
                const cropCss = SIZE / 2 / ZOOM;
                const sx = (clientX - sr.left - cropCss) * scaleX;
                const sy = (clientY - sr.top - cropCss) * scaleY;
                const sw = cropCss * 2 * scaleX;
                const sh = cropCss * 2 * scaleY;
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(best, sx, sy, sw, sh, 0, 0, px, px);
              }
            }
          } catch {
            // ignore canvas copy errors
          }
          // Crosshair + center marker
          ctx.strokeStyle = 'rgba(194, 65, 12, 0.9)';
          ctx.lineWidth = Math.max(1, dpr);
          ctx.beginPath();
          ctx.moveTo(px / 2, 0);
          ctx.lineTo(px / 2, px);
          ctx.moveTo(0, px / 2);
          ctx.lineTo(px, px / 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(px / 2, px / 2, 4 * dpr, 0, Math.PI * 2);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#c2410c';
          ctx.lineWidth = 2 * dpr;
          ctx.stroke();
        }
      }
      const priceEl = magnifierPriceRef.current;
      if (priceEl) {
        const pt = screenToPoint(localX, localY, false, false);
        priceEl.textContent = pt ? formatPrice(pt.price, precision) : '';
      }
    },
    [chart, precision, screenToPoint]
  );

  const flushScheduledMove = useCallback(() => {
    moveRafRef.current = null;
    if (pendingDragPreviewRef.current) {
      setDragPreview(pendingDragPreviewRef.current);
      pendingDragPreviewRef.current = null;
    }
    const dm = pendingDraftMoveRef.current;
    if (dm) {
      pendingDraftMoveRef.current = null;
      setHoverIndicator({
        x: dm.x,
        y: dm.y,
        point: dm.point,
        isTouch: dm.isTouch,
        magnetActive: dm.magnetActive,
        snapLabel: dm.snapLabel,
      });
      if (dm.brushFlush) {
        setBrushPoints([...brushPointsRef.current]);
      }
      if (dm.updateDraft) {
        setDraftCurrent(dm.point);
      }
      if (dm.updateMeasure && draftStart) {
        setMeasureBox({ start: draftStart, end: dm.point });
      }
    }
  }, [draftStart]);

  const scheduleRafFlush = useCallback(() => {
    if (moveRafRef.current !== null) return;
    moveRafRef.current = window.requestAnimationFrame(flushScheduledMove);
  }, [flushScheduledMove]);

  const isInteractiveDrawingMode =
    activeTool !== 'cursor' && activeTool !== 'crosshair';

  const isAimTapPlacement =
    aimMode &&
    isInteractiveDrawingMode &&
    !isFreehandTool(activeTool) &&
    !isSingleTapPromptTool(activeTool) &&
    activeTool !== 'long-position' &&
    activeTool !== 'short-position' &&
    activeTool !== 'polyline';

  const constrainDragCoords = useCallback(
    (
      drag: DragEditState,
      rawCoords: ScreenPoint,
      mods: { ctrl: boolean; shift: boolean }
    ): { coords: ScreenPoint; magnetActive: boolean; snapLabel: string | null } => {
      const effectiveMagnet = isMagnetEnabled !== mods.ctrl;
      const effectiveAngle = angleSnap !== mods.shift;
      let coords = rawCoords;
      let snapLabel: string | null = null;

      if (drag.mode === 'move') {
        if (mods.shift) {
          const dx = rawCoords.x - drag.startScreen.x;
          const dy = rawCoords.y - drag.startScreen.y;
          if (Math.abs(dx) >= Math.abs(dy)) {
            coords = { x: rawCoords.x, y: drag.startScreen.y };
            snapLabel = '0° H-Lock';
          } else {
            coords = { x: drag.startScreen.x, y: rawCoords.y };
            snapLabel = '90° V-Lock';
          }
        }
        return { coords, magnetActive: false, snapLabel };
      }

      const targetDrawing = drawings.find((d) => d.id === drag.drawingId);
      const tool = targetDrawing?.tool || 'trendline';

      if (effectiveAngle) {
        if (drag.mode === 'point' && drag.origScreenPoints.length >= 2) {
          const anchorIdx =
            drag.pointIndex === 0 ? 1 : drag.pointIndex - 1;
          const anchorScreen = drag.origScreenPoints[anchorIdx];
          if (anchorScreen) {
            const snapped = applyShiftConstraint(anchorScreen, rawCoords, tool);
            coords = { x: snapped.x, y: snapped.y };
            snapLabel = snapped.label;
          }
        } else if (
          drag.mode === 'box' &&
          drag.origScreenPoints.length >= 2 &&
          (drag.role === 'nw' || drag.role === 'ne' || drag.role === 'se' || drag.role === 'sw')
        ) {
          const [s0, s1] = drag.origScreenPoints;
          const leftX = Math.min(s0.x, s1.x);
          const rightX = Math.max(s0.x, s1.x);
          const topY = Math.min(s0.y, s1.y);
          const botY = Math.max(s0.y, s1.y);
          const anchorScreen: ScreenPoint = {
            x: drag.role.includes('w') ? rightX : leftX,
            y: drag.role.includes('n') ? botY : topY,
          };
          const snapped = applyShiftConstraint(anchorScreen, rawCoords, 'rectangle');
          coords = { x: snapped.x, y: snapped.y };
          snapLabel = snapped.label;
        }
      }

      if (effectiveMagnet && !effectiveAngle) {
        const snappedPt = screenToPoint(coords.x, coords.y, true, false);
        if (snappedPt) {
          const sp = pointToScreen(snappedPt);
          if (sp) coords = sp;
        }
      }

      return { coords, magnetActive: effectiveMagnet && !effectiveAngle, snapLabel };
    },
    [angleSnap, applyShiftConstraint, drawings, isMagnetEnabled, pointToScreen, screenToPoint]
  );

  const applyDragInScreenAndData = useCallback(
    (
      drag: DragEditState,
      coords: ScreenPoint,
      effectiveMagnet = magnetMode
    ): { points: DrawingPoint[]; screenPoints: ScreenPoint[]; indicatorPoint: DrawingPoint } => {
      const dx = coords.x - drag.startScreen.x;
      const dy = coords.y - drag.startScreen.y;

      if (drag.mode === 'move') {
        const nextScreenPoints = drag.origScreenPoints.map((sp) => ({
          x: sp.x + dx,
          y: sp.y + dy,
        }));
        const nextPoints = nextScreenPoints.map((sp, i) => {
          const converted = screenToPoint(sp.x, sp.y, false, false);
          return converted || drag.origPoints[i];
        });
        const indPt =
          screenToPoint(coords.x, coords.y, false, false) || drag.startPoint;
        return { points: nextPoints, screenPoints: nextScreenPoints, indicatorPoint: indPt };
      }

      const pt = screenToPoint(coords.x, coords.y, effectiveMagnet, false) || drag.startPoint;

      if (drag.mode === 'box') {
        const { role, origBox } = drag;
        const nextLeft = role.includes('w') ? pt.time : origBox.leftTime;
        const nextRight = role.includes('e') ? pt.time : origBox.rightTime;
        const nextTop = role.includes('n') ? pt.price : origBox.topPrice;
        const nextBottom = role.includes('s') ? pt.price : origBox.bottomPrice;
        const nextPoints = [
          { time: nextLeft, price: nextTop },
          { time: nextRight, price: nextBottom },
        ];
        const nextScreenPoints = nextPoints.map(
          (p, idx) => pointToScreen(p) || drag.origScreenPoints[idx] || coords
        );
        return { points: nextPoints, screenPoints: nextScreenPoints, indicatorPoint: pt };
      }

      if (drag.mode === 'position') {
        const [origEntry, origTp, origSl] = drag.origPoints;
        const minSpan = Math.max(timeframeSeconds * 2, 1);
        const freePrice = Math.max(0, pt.price);
        let nextPoints: DrawingPoint[];

        if (drag.role === 'pos-tp') {
          nextPoints = [origEntry, { time: origTp.time, price: freePrice }, origSl];
        } else if (drag.role === 'pos-sl') {
          nextPoints = [origEntry, origTp, { time: origSl.time, price: freePrice }];
        } else if (drag.role === 'pos-right-tp') {
          const nextRight = Math.max(origEntry.time + minSpan, pt.time);
          nextPoints = [
            origEntry,
            { time: nextRight, price: freePrice },
            { time: nextRight, price: origSl.price },
          ];
        } else if (drag.role === 'pos-right-sl') {
          const nextRight = Math.max(origEntry.time + minSpan, pt.time);
          nextPoints = [
            origEntry,
            { time: nextRight, price: origTp.price },
            { time: nextRight, price: freePrice },
          ];
        } else {
          const nextLeft = Math.min(origTp.time - minSpan, pt.time);
          nextPoints = [{ time: nextLeft, price: freePrice }, origTp, origSl];
        }

        const nextScreenPoints = nextPoints.map(
          (p, idx) => pointToScreen(p) || drag.origScreenPoints[idx] || coords
        );
        return { points: nextPoints, screenPoints: nextScreenPoints, indicatorPoint: pt };
      }

      // Standard vertex point drag
      const nextPoints = drag.origPoints.map((op, i) => (i === drag.pointIndex ? pt : op));
      const nextScreenPoints = nextPoints.map((p, idx) => {
        if (idx === drag.pointIndex && !effectiveMagnet) return coords;
        return pointToScreen(p) || drag.origScreenPoints[idx] || coords;
      });
      return { points: nextPoints, screenPoints: nextScreenPoints, indicatorPoint: pt };
    },
    [screenToPoint, pointToScreen, magnetMode, precision, timeframeSeconds]
  );

  const updateAxisDomDirectly = useCallback(
    (screenPts: ScreenPoint[]) => {
      if (screenPts.length < 2) return;
      const minX = Math.min(...screenPts.map((s) => s.x));
      const maxX = Math.max(...screenPts.map((s) => s.x));
      const minY = Math.min(...screenPts.map((s) => s.y));
      const maxY = Math.max(...screenPts.map((s) => s.y));

      const cMinX = Math.max(0, Math.min(paneBox.width, minX));
      const cMaxX = Math.max(0, Math.min(paneBox.width, maxX));
      const cMinY = Math.max(0, Math.min(paneBox.height, minY));
      const cMaxY = Math.max(0, Math.min(paneBox.height, maxY));

      if (axisPriceBandRef.current) {
        axisPriceBandRef.current.style.top = `${cMinY}px`;
        axisPriceBandRef.current.style.height = `${Math.max(2, cMaxY - cMinY)}px`;
      }
      if (axisTimeBandRef.current) {
        axisTimeBandRef.current.style.left = `${cMinX}px`;
        axisTimeBandRef.current.style.width = `${Math.max(2, cMaxX - cMinX)}px`;
      }

      const topPrice = yToPrice(minY);
      const botPrice = yToPrice(maxY);
      if (axisTopPricePillRef.current && topPrice !== null) {
        const py = Math.max(2, Math.min(paneBox.height - 20, minY - 9));
        axisTopPricePillRef.current.style.top = `${py}px`;
        axisTopPricePillRef.current.textContent = formatPrice(topPrice, precision);
      }
      if (axisBotPricePillRef.current && botPrice !== null) {
        const py = Math.max(2, Math.min(paneBox.height - 20, maxY - 9));
        axisBotPricePillRef.current.style.top = `${py}px`;
        axisBotPricePillRef.current.textContent = formatPrice(botPrice, precision);
        axisBotPricePillRef.current.style.display =
          Math.abs(maxY - minY) < 20 ? 'none' : 'flex';
      }

      const leftTime = xToTime(minX);
      const rightTime = xToTime(maxX);
      if (axisLeftTimePillRef.current && leftTime !== null) {
        const txt = formatAxisTimestamp(leftTime, timeframeSeconds);
        const w = Math.max(76, txt.length * 5.8 + 12);
        const px = Math.max(2, Math.min(paneBox.width - w - 2, minX - w / 2));
        axisLeftTimePillRef.current.style.left = `${px}px`;
        axisLeftTimePillRef.current.style.width = `${w}px`;
        axisLeftTimePillRef.current.textContent = txt;
      }
      if (axisRightTimePillRef.current && rightTime !== null) {
        const txt = formatAxisTimestamp(rightTime, timeframeSeconds);
        const w = Math.max(76, txt.length * 5.8 + 12);
        const px = Math.max(2, Math.min(paneBox.width - w - 2, maxX - w / 2));
        axisRightTimePillRef.current.style.left = `${px}px`;
        axisRightTimePillRef.current.style.width = `${w}px`;
        axisRightTimePillRef.current.textContent = txt;
        axisRightTimePillRef.current.style.display =
          Math.abs(maxX - minX) < w + 6 ? 'none' : 'flex';
      }
    },
    [paneBox.height, paneBox.width, precision, timeframeSeconds, xToTime, yToPrice]
  );

  const applyImperativeDomDrag = useCallback(
    (drag: DragEditState, coords: ScreenPoint) => {
      const svg = svgRef.current;
      if (!svg) return;
      const dx = coords.x - drag.startScreen.x;
      const dy = coords.y - drag.startScreen.y;
      dragLiveDeltaRef.current = { dx, dy };
      dragLiveCoordsRef.current = coords;

      if (drag.mode === 'move') {
        const shapeEl = svg.querySelector<SVGGElement>(`[data-drawing-id="${drag.drawingId}"]`);
        const labelEl = svg.querySelector<SVGGElement>(`[data-label-id="${drag.drawingId}"]`);
        const tr = `translate3d(${dx}px, ${dy}px, 0)`;
        if (shapeEl) shapeEl.style.transform = tr;
        if (labelEl) labelEl.style.transform = tr;
        if (selectedHandlesGroupRef.current) selectedHandlesGroupRef.current.style.transform = tr;

        const shiftedScreens = drag.origScreenPoints.map((sp) => ({
          x: sp.x + dx,
          y: sp.y + dy,
        }));
        updateAxisDomDirectly(shiftedScreens);
        return;
      }

      if (drag.mode === 'box') {
        const [s0, s1] = drag.origScreenPoints;
        const origLeftX = Math.min(s0.x, s1.x);
        const origRightX = Math.max(s0.x, s1.x);
        const origTopY = Math.min(s0.y, s1.y);
        const origBotY = Math.max(s0.y, s1.y);

        const nextLeftRaw = drag.role.includes('w') ? coords.x : origLeftX;
        const nextRightRaw = drag.role.includes('e') ? coords.x : origRightX;
        const nextTopRaw = drag.role.includes('n') ? coords.y : origTopY;
        const nextBotRaw = drag.role.includes('s') ? coords.y : origBotY;

        const rx = Math.min(nextLeftRaw, nextRightRaw);
        const ry = Math.min(nextTopRaw, nextBotRaw);
        const rw = Math.max(1, Math.abs(nextRightRaw - nextLeftRaw));
        const rh = Math.max(1, Math.abs(nextBotRaw - nextTopRaw));

        const shapeEl = svg.querySelector(`[data-box-shape="${drag.drawingId}"]`);
        if (shapeEl) {
          if (shapeEl.tagName.toLowerCase() === 'rect') {
            shapeEl.setAttribute('x', String(rx));
            shapeEl.setAttribute('y', String(ry));
            shapeEl.setAttribute('width', String(rw));
            shapeEl.setAttribute('height', String(rh));
          } else if (shapeEl.tagName.toLowerCase() === 'ellipse') {
            const cx = rx + rw / 2;
            const cy = ry + rh / 2;
            shapeEl.setAttribute('cx', String(cx));
            shapeEl.setAttribute('cy', String(cy));
            shapeEl.setAttribute('rx', String(Math.max(1, rw / 2)));
            shapeEl.setAttribute('ry', String(Math.max(1, rh / 2)));
            const boundsEl = svg.querySelector(`[data-ellipse-bounds="${drag.drawingId}"]`);
            if (boundsEl) {
              boundsEl.setAttribute('x', String(rx));
              boundsEl.setAttribute('y', String(ry));
              boundsEl.setAttribute('width', String(rw));
              boundsEl.setAttribute('height', String(rh));
            }
          }
        }

        const midX = rx + rw / 2;
        const midY = ry + rh / 2;
        const handleCoords: Record<BoxHandleRole, ScreenPoint> = {
          nw: { x: rx, y: ry },
          n: { x: midX, y: ry },
          ne: { x: rx + rw, y: ry },
          e: { x: rx + rw, y: midY },
          se: { x: rx + rw, y: ry + rh },
          s: { x: midX, y: ry + rh },
          sw: { x: rx, y: ry + rh },
          w: { x: rx, y: midY },
        };
        const handlesRoot = selectedHandlesGroupRef.current;
        if (handlesRoot) {
          (Object.keys(handleCoords) as BoxHandleRole[]).forEach((role) => {
            const g = handlesRoot.querySelector(`[data-handle-role="${role}"]`);
            if (!g) return;
            const pt = handleCoords[role];
            g.querySelectorAll('circle').forEach((c) => {
              c.setAttribute('cx', String(pt.x));
              c.setAttribute('cy', String(pt.y));
            });
          });
        }

        const targetDrawing = drawings.find((d) => d.id === drag.drawingId);
        const labelEl = svg.querySelector<SVGGElement>(`[data-label-layout="${drag.drawingId}"]`);
        if (targetDrawing && labelEl) {
          const lLayout = computeDrawingLabelLayout(
            targetDrawing.tool,
            targetDrawing.labelPosition,
            [
              { x: rx, y: ry },
              { x: rx + rw, y: ry + rh },
            ],
            targetDrawing.fontSize || 13,
            paneBox.width,
            paneBox.height
          );
          labelEl.setAttribute('transform', lLayout.transform);
          labelEl.querySelectorAll('text').forEach((t) => {
            t.setAttribute('text-anchor', lLayout.anchor);
          });
        }

        updateAxisDomDirectly([
          { x: rx, y: ry },
          { x: rx + rw, y: ry + rh },
        ]);
        return;
      }

      if (drag.mode === 'point') {
        const targetDrawing = drawings.find((d) => d.id === drag.drawingId);
        const tool = targetDrawing?.tool;
        if (tool === 'trendline' || tool === 'arrow' || tool === 'ray' || tool === 'channel') {
          const updatedScreens = drag.origScreenPoints.map((sp, i) =>
            i === drag.pointIndex ? coords : sp
          );
          const p1 = updatedScreens[0];
          const p2 = updatedScreens[1];
          if (p1 && p2) {
            if (tool === 'trendline') {
              svg.querySelectorAll(`[data-line-id="${drag.drawingId}"]`).forEach((ln) => {
                ln.setAttribute('x1', String(p1.x));
                ln.setAttribute('y1', String(p1.y));
                ln.setAttribute('x2', String(p2.x));
                ln.setAttribute('y2', String(p2.y));
              });
            } else if (tool === 'arrow') {
              svg.querySelectorAll(`[data-line-id="${drag.drawingId}"]`).forEach((ln) => {
                ln.setAttribute('x1', String(p1.x));
                ln.setAttribute('y1', String(p1.y));
                ln.setAttribute('x2', String(p2.x));
                ln.setAttribute('y2', String(p2.y));
              });
              const head = svg.querySelector(`[data-arrow-head="${drag.drawingId}"]`);
              if (head) {
                const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
                const headLen = 10 + (targetDrawing?.lineWidth || 1.75);
                const hx1 = p2.x - headLen * Math.cos(angle - Math.PI / 6);
                const hy1 = p2.y - headLen * Math.sin(angle - Math.PI / 6);
                const hx2 = p2.x - headLen * Math.cos(angle + Math.PI / 6);
                const hy2 = p2.y - headLen * Math.sin(angle + Math.PI / 6);
                head.setAttribute('points', `${p2.x},${p2.y} ${hx1},${hy1} ${hx2},${hy2}`);
              }
            } else if (tool === 'ray') {
              const len = Math.hypot(p2.x - p1.x, p2.y - p1.y);
              let ex = p2.x;
              let ey = p2.y;
              if (len > 1) {
                const scale = (Math.max(paneBox.width, paneBox.height) * 2) / len;
                ex = p1.x + (p2.x - p1.x) * scale;
                ey = p1.y + (p2.y - p1.y) * scale;
              }
              svg.querySelectorAll(`[data-line-id="${drag.drawingId}"]`).forEach((ln) => {
                ln.setAttribute('x1', String(p1.x));
                ln.setAttribute('y1', String(p1.y));
                ln.setAttribute('x2', String(ex));
                ln.setAttribute('y2', String(ey));
              });
            } else if (tool === 'channel') {
              const p3 = updatedScreens[2];
              let cdy = -44;
              if (p3) {
                const dx12 = p2.x - p1.x;
                const baseAtP3 =
                  Math.abs(dx12) > 0.5 ? p1.y + ((p2.y - p1.y) / dx12) * (p3.x - p1.x) : p1.y;
                cdy = p3.y - baseAtP3;
              }
              const poly = svg.querySelector(`[data-channel-poly="${drag.drawingId}"]`);
              if (poly) {
                poly.setAttribute(
                  'points',
                  `${p1.x},${p1.y} ${p2.x},${p2.y} ${p2.x},${p2.y + cdy} ${p1.x},${p1.y + cdy}`
                );
              }
              svg.querySelectorAll(`[data-channel-l1="${drag.drawingId}"]`).forEach((ln) => {
                ln.setAttribute('x1', String(p1.x));
                ln.setAttribute('y1', String(p1.y));
                ln.setAttribute('x2', String(p2.x));
                ln.setAttribute('y2', String(p2.y));
              });
              svg.querySelectorAll(`[data-channel-l2="${drag.drawingId}"]`).forEach((ln) => {
                ln.setAttribute('x1', String(p1.x));
                ln.setAttribute('y1', String(p1.y + cdy));
                ln.setAttribute('x2', String(p2.x));
                ln.setAttribute('y2', String(p2.y + cdy));
              });
              const midLn = svg.querySelector(`[data-channel-mid="${drag.drawingId}"]`);
              if (midLn) {
                midLn.setAttribute('x1', String(p1.x));
                midLn.setAttribute('y1', String(p1.y + cdy / 2));
                midLn.setAttribute('x2', String(p2.x));
                midLn.setAttribute('y2', String(p2.y + cdy / 2));
              }
            }
          }
          const handlesRoot = selectedHandlesGroupRef.current;
          if (handlesRoot) {
            const g = handlesRoot.querySelector(`[data-handle-idx="${drag.pointIndex}"]`);
            if (g) {
              g.querySelectorAll('circle').forEach((c) => {
                c.setAttribute('cx', String(coords.x));
                c.setAttribute('cy', String(coords.y));
              });
            }
          }
          const labelEl = svg.querySelector<SVGGElement>(`[data-label-layout="${drag.drawingId}"]`);
          if (targetDrawing && labelEl) {
            const lLayout = computeDrawingLabelLayout(
              targetDrawing.tool,
              targetDrawing.labelPosition,
              updatedScreens,
              targetDrawing.fontSize || 12,
              paneBox.width,
              paneBox.height
            );
            labelEl.setAttribute('transform', lLayout.transform);
            labelEl.querySelectorAll('text').forEach((t) => {
              t.setAttribute('text-anchor', lLayout.anchor);
            });
          }
          updateAxisDomDirectly(updatedScreens);
          return;
        }
      }

      // Fallback for Position / Fib / HLine / VLine vertex handles -> rAF React preview
      const effMag = (magnetMode !== dragModifiersRef.current.ctrl) && !dragModifiersRef.current.shift;
      const result = applyDragInScreenAndData(drag, coords, effMag);
      drag.livePoints = result.points;
      pendingDragPreviewRef.current = {
        id: drag.drawingId,
        points: result.points,
        screenPoints: result.screenPoints,
      };
      setDragPreview(pendingDragPreviewRef.current);
      pendingDragPreviewRef.current = null;
    },
    [
      applyDragInScreenAndData,
      drawings,
      magnetMode,
      paneBox.height,
      paneBox.width,
      updateAxisDomDirectly,
    ]
  );

  const finishActiveDrag = useCallback(() => {
    windowDragCleanupRef.current?.();
    windowDragCleanupRef.current = null;
    if (moveRafRef.current !== null) {
      window.cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = null;
    }
    pendingDragPreviewRef.current = null;
    pendingDraftMoveRef.current = null;

    if (captureElemRef.current) {
      try {
        captureElemRef.current.el.releasePointerCapture?.(captureElemRef.current.pointerId);
      } catch {
        // ignore
      }
      captureElemRef.current = null;
    }

    const drag = dragEditRef.current;
    dragEditRef.current = null;
    const { dx, dy } = dragLiveDeltaRef.current;
    const finalCoords = dragLiveCoordsRef.current;
    dragLiveDeltaRef.current = { dx: 0, dy: 0 };
    dragLiveCoordsRef.current = null;

    if (drag && svgRef.current) {
      const shapeEl = svgRef.current.querySelector<SVGGElement>(`[data-drawing-id="${drag.drawingId}"]`);
      if (shapeEl) shapeEl.style.transform = '';
      const labelEl = svgRef.current.querySelector<SVGGElement>(`[data-label-id="${drag.drawingId}"]`);
      if (labelEl) labelEl.style.transform = '';
    }
    if (selectedHandlesGroupRef.current) {
      selectedHandlesGroupRef.current.style.transform = '';
    }

    lastShapeInteractionRef.current = Date.now();
    hideMagnifier();
    setIsDraggingEdit(false);
    setChartInteractionLock(false);
    setHoverIndicator(null);
    setDragHud(null);
    setDragPreview(null);

    if (svgRef.current) {
      svgRef.current.style.pointerEvents =
        isInteractiveDrawingMode && activeTool !== 'eraser' ? 'all' : 'none';
      svgRef.current.style.touchAction =
        isInteractiveDrawingMode && activeTool !== 'eraser' ? 'none' : 'auto';
    }

    if (drag && onUpdateDrawing) {
      let committedPoints = drag.livePoints;
      if (drag.mode === 'move') {
        committedPoints = drag.origScreenPoints.map((sp, i) => {
          const converted = screenToPoint(sp.x + dx, sp.y + dy, false, false);
          return converted || drag.origPoints[i];
        });
      } else if (
        (drag.mode === 'box' || drag.mode === 'point' || drag.mode === 'position') &&
        finalCoords
      ) {
        const effMag =
          (magnetMode !== dragModifiersRef.current.ctrl) && !dragModifiersRef.current.shift;
        const result = applyDragInScreenAndData(drag, finalCoords, effMag);
        committedPoints = result.points;
      }
      onUpdateDrawing(drag.drawingId, { points: committedPoints });
    }
  }, [
    activeTool,
    applyDragInScreenAndData,
    hideMagnifier,
    isInteractiveDrawingMode,
    magnetMode,
    onUpdateDrawing,
    screenToPoint,
    setChartInteractionLock,
  ]);

  const startDrawingEditDrag = useCallback(
    (ev: React.PointerEvent, nextDrag: DragEditState) => {
      ev.stopPropagation();
      ev.preventDefault();
      windowDragCleanupRef.current?.();
      lastShapeInteractionRef.current = Date.now();
      dragEditRef.current = nextDrag;
      dragLiveDeltaRef.current = { dx: 0, dy: 0 };
      dragLiveCoordsRef.current = nextDrag.startScreen;
      setEditSubPopover(null);
      setIsDraggingEdit(true);
      setChartInteractionLock(true);
      updateMagnifier(ev.clientX, ev.clientY, nextDrag.startScreen.x, nextDrag.startScreen.y);

      // Capture on the exact interactive element whose touchAction is already 'none'
      try {
        ev.currentTarget.setPointerCapture?.(ev.pointerId);
        captureElemRef.current = { el: ev.currentTarget, pointerId: ev.pointerId };
      } catch {
        captureElemRef.current = null;
      }

      if (svgRef.current) {
        svgRef.current.style.pointerEvents = 'all';
        svgRef.current.style.touchAction = 'none';
      }

      let latestClient: { x: number; y: number } | null = null;
      let dragRafId: number | null = null;
      dragModifiersRef.current = {
        ctrl: ev.ctrlKey || ev.metaKey || modifiersRef.current.ctrl,
        shift: ev.shiftKey || modifiersRef.current.shift,
      };

      const flushDragFrame = () => {
        dragRafId = null;
        const activeDrag = dragEditRef.current;
        if (!activeDrag || !latestClient) return;
        const rawCoords = clientToLocalCoords(latestClient.x, latestClient.y, false);
        if (!rawCoords) return;
        const constrained = constrainDragCoords(activeDrag, rawCoords, dragModifiersRef.current);
        applyImperativeDomDrag(activeDrag, constrained.coords);
        updateMagnifier(latestClient.x, latestClient.y, constrained.coords.x, constrained.coords.y);
        if (constrained.magnetActive || constrained.snapLabel) {
          setDragHud({
            x: constrained.coords.x,
            y: constrained.coords.y,
            magnetActive: constrained.magnetActive,
            snapLabel: constrained.snapLabel,
          });
        } else {
          setDragHud((prev) => (prev ? null : prev));
        }
      };

      const onWindowMove = (wev: PointerEvent) => {
        if (!dragEditRef.current) return;
        wev.preventDefault();
        dragModifiersRef.current = {
          ctrl: wev.ctrlKey || wev.metaKey,
          shift: wev.shiftKey,
        };
        latestClient = { x: wev.clientX, y: wev.clientY };
        if (dragRafId === null) {
          dragRafId = window.requestAnimationFrame(flushDragFrame);
        }
      };

      const onWindowModifierKey = (kev: KeyboardEvent) => {
        if (!dragEditRef.current) return;
        dragModifiersRef.current = {
          ctrl: kev.ctrlKey || kev.metaKey,
          shift: kev.shiftKey,
        };
        if (latestClient && dragRafId === null) {
          dragRafId = window.requestAnimationFrame(flushDragFrame);
        }
      };

      const onWindowTouchMove = (tev: TouchEvent) => {
        if (!dragEditRef.current) return;
        tev.preventDefault();
        if (tev.touches.length > 0) {
          latestClient = { x: tev.touches[0].clientX, y: tev.touches[0].clientY };
          if (dragRafId === null) {
            dragRafId = window.requestAnimationFrame(flushDragFrame);
          }
        }
      };

      const onWindowEnd = () => {
        if (dragRafId !== null) {
          window.cancelAnimationFrame(dragRafId);
          dragRafId = null;
        }
        if (latestClient && dragEditRef.current) {
          const rawCoords = clientToLocalCoords(latestClient.x, latestClient.y, false);
          if (rawCoords) {
            const constrained = constrainDragCoords(
              dragEditRef.current,
              rawCoords,
              dragModifiersRef.current
            );
            dragLiveDeltaRef.current = {
              dx: constrained.coords.x - dragEditRef.current.startScreen.x,
              dy: constrained.coords.y - dragEditRef.current.startScreen.y,
            };
            dragLiveCoordsRef.current = constrained.coords;
          }
        }
        finishActiveDrag();
      };

      window.addEventListener('pointermove', onWindowMove, { passive: false });
      window.addEventListener('keydown', onWindowModifierKey);
      window.addEventListener('keyup', onWindowModifierKey);
      window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
      window.addEventListener('pointerup', onWindowEnd);
      window.addEventListener('pointercancel', onWindowEnd);
      window.addEventListener('touchend', onWindowEnd);
      window.addEventListener('touchcancel', onWindowEnd);
      windowDragCleanupRef.current = () => {
        if (dragRafId !== null) {
          window.cancelAnimationFrame(dragRafId);
          dragRafId = null;
        }
        window.removeEventListener('pointermove', onWindowMove);
        window.removeEventListener('keydown', onWindowModifierKey);
        window.removeEventListener('keyup', onWindowModifierKey);
        window.removeEventListener('touchmove', onWindowTouchMove);
        window.removeEventListener('pointerup', onWindowEnd);
        window.removeEventListener('pointercancel', onWindowEnd);
        window.removeEventListener('touchend', onWindowEnd);
        window.removeEventListener('touchcancel', onWindowEnd);
      };
    },
    [
      applyImperativeDomDrag,
      clientToLocalCoords,
      constrainDragCoords,
      finishActiveDrag,
      setChartInteractionLock,
      updateMagnifier,
    ]
  );

  const resolveConstrainedDraftPoint = useCallback(
    (
      rawX: number,
      rawY: number,
      ctrlHeld: boolean,
      shiftHeld: boolean,
      anchorPt: DrawingPoint | null,
      tool: DrawingTool
    ): { x: number; y: number; pt: DrawingPoint; magnetActive: boolean; snapLabel: string | null } | null => {
      const freehand = isFreehandTool(tool);
      const effectiveAngle = angleSnap !== shiftHeld;
      let x = rawX;
      let y = rawY;
      let snapLabel: string | null = null;

      if (effectiveAngle && anchorPt && !freehand) {
        const anchorScreen = pointToScreen(anchorPt);
        if (anchorScreen) {
          const snapped = applyShiftConstraint(anchorScreen, { x: rawX, y: rawY }, tool);
          x = snapped.x;
          y = snapped.y;
          snapLabel = snapped.label;
        }
      }

      const effectiveMagnet = !freehand && !snapLabel && (isMagnetEnabled !== ctrlHeld);
      const pt = screenToPoint(x, y, effectiveMagnet);
      if (!pt) return null;
      const snappedScreen = effectiveMagnet ? pointToScreen(pt) : null;
      return {
        x: snappedScreen ? snappedScreen.x : x,
        y: snappedScreen ? snappedScreen.y : y,
        pt,
        magnetActive: effectiveMagnet,
        snapLabel,
      };
    },
    [angleSnap, applyShiftConstraint, isMagnetEnabled, pointToScreen, screenToPoint]
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isInteractiveDrawingMode || !svgRef.current) return;
    if (activeTool === 'eraser') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const coords = clientToLocalCoords(e.clientX, e.clientY);
    if (!coords) return;
    pointerDownScreenRef.current = { x: coords.x, y: coords.y };
    updateMagnifier(e.clientX, e.clientY, coords.x, coords.y);
    const anchorPt = draftPoints.length > 0 ? draftPoints[draftPoints.length - 1] : null;
    const resolved = resolveConstrainedDraftPoint(
      coords.x,
      coords.y,
      e.ctrlKey || e.metaKey,
      e.shiftKey,
      anchorPt,
      activeTool
    );
    if (!resolved) return;
    const { x, y, pt, magnetActive, snapLabel } = resolved;
    setHoverIndicator({
      x,
      y,
      point: pt,
      isTouch: e.pointerType === 'touch',
      magnetActive,
      snapLabel,
    });

    if (isSingleTapInstantTool(activeTool)) {
      const id = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const fallbackColor =
        activeTool === 'arrow-mark-up'
          ? '#0f8a4d'
          : activeTool === 'arrow-mark-down'
            ? '#f23645'
            : drawingColor;
      const style = resolveToolStyleDefaults(activeTool, {
        color: fallbackColor,
        lineWidth: drawingLineWidth,
        lineStyle: drawingLineStyle,
      });
      onAddDrawing({
        id,
        paneId,
        symbol,
        tool: activeTool,
        points: [pt],
        color: style.color,
        lineWidth: style.lineWidth,
        lineStyle: style.lineStyle,
        visible: true,
        createdAt: Date.now(),
      });
      setHoverIndicator(null);
      justCreatedIdRef.current = id;
      lastShapeInteractionRef.current = Date.now();
      setSelectedDrawingId(id);
      onToolComplete();
      return;
    }

    if (activeTool === 'long-position' || activeTool === 'short-position') {
      const isLong = activeTool === 'long-position';
      const rightTime = pt.time + timeframeSeconds * 10;
      const minStep = Math.pow(10, -precision) * 2;
      let rewardDist = Math.max(minStep, pt.price * 0.003);
      let riskDist = Math.max(minStep, pt.price * 0.002);
      if (mainSeries && paneBox.height > 80) {
        try {
          const pTop = mainSeries.coordinateToPrice(0);
          const pBot = mainSeries.coordinateToPrice(paneBox.height);
          if (pTop !== null && pBot !== null) {
            const span = Math.abs(Number(pTop) - Number(pBot));
            if (Number.isFinite(span) && span > minStep * 2) {
              const tpPx = Math.max(40, Math.min(paneBox.height * 0.14, 92));
              const slPx = Math.max(28, Math.min(paneBox.height * 0.09, 62));
              rewardDist = Math.max(minStep, (span * tpPx) / paneBox.height);
              riskDist = Math.max(minStep, (span * slPx) / paneBox.height);
            }
          }
        } catch {
          // Use compact fallback distances
        }
      }
      const tpPrice = Number(
        (isLong ? pt.price + rewardDist : pt.price - rewardDist).toFixed(precision)
      );
      const slPrice = Number(
        (isLong ? pt.price - riskDist : pt.price + riskDist).toFixed(precision)
      );
      const id = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      onAddDrawing({
        id,
        paneId,
        symbol,
        tool: activeTool,
        points: [pt, { time: rightTime, price: tpPrice }, { time: rightTime, price: slPrice }],
        color: isLong ? '#0f8a4d' : '#f23645',
        lineWidth: 1.5,
        lineStyle: 'solid',
        visible: true,
        createdAt: Date.now(),
        accountSize: 10000,
        riskPercent: 1,
      });
      justCreatedIdRef.current = id;
      lastShapeInteractionRef.current = Date.now();
      setSelectedDrawingId(id);
      setHoverIndicator(null);
      onToolComplete();
      return;
    }

    if (isFreehandTool(activeTool)) {
      isBrushingRef.current = true;
      setChartInteractionLock(true);
      brushPointsRef.current = [pt];
      setBrushPoints([pt]);
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    if (isSingleTapPromptTool(activeTool)) {
      e.stopPropagation();
      pendingTextPressRef.current = {
        x,
        y,
        clientX: e.clientX,
        clientY: e.clientY,
        pt,
        tool: activeTool as 'text' | 'note',
      };
      return;
    }

    if (activeTool === 'measure') {
      if (draftPoints.length === 0) {
        setDraftPoints([pt]);
        setDraftCurrent(pt);
        setMeasureBox({ start: pt, end: pt });
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {
          // ignore
        }
      } else {
        setMeasureBox({ start: draftPoints[0], end: pt });
        setDraftPoints([]);
        setDraftCurrent(null);
      }
      return;
    }

    if (activeTool === 'polyline') {
      setDraftPoints((prev) => [...prev, pt]);
      setDraftCurrent(pt);
      return;
    }

    const requiredCount = getRequiredPointCount(activeTool) ?? 2;
    const nextPts = [...draftPoints, pt];
    if (nextPts.length < requiredCount) {
      setDraftPoints(nextPts);
      setDraftCurrent(pt);
      if (draftPoints.length === 0) {
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {
          // ignore
        }
      }
      return;
    }

    if (activeTool === 'callout') {
      setDraftPoints([]);
      setDraftCurrent(null);
      setHoverIndicator(null);
      onRequestTextInput(nextPts[0], 'callout', nextPts);
      return;
    }

    const id = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const style = getToolDefaultStyle(activeTool);
    onAddDrawing({
      id,
      paneId,
      symbol,
      tool: activeTool,
      points: nextPts,
      color: style.color,
      lineWidth: style.lineWidth,
      lineStyle: style.lineStyle,
      ...(style.fillColor ? { fillColor: style.fillColor } : {}),
      ...(typeof style.fillOpacity === 'number' ? { fillOpacity: style.fillOpacity } : {}),
      ...(typeof style.showBackground === 'boolean' ? { showBackground: style.showBackground } : {}),
      visible: true,
      createdAt: Date.now(),
    });
    setDraftPoints([]);
    setDraftCurrent(null);
    setHoverIndicator(null);
    justCreatedIdRef.current = id;
    lastShapeInteractionRef.current = Date.now();
    setSelectedDrawingId(id);
    onToolComplete();
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const coords = clientToLocalCoords(e.clientX, e.clientY);
    if (!coords) return;
    const anchorPt = draftPoints.length > 0 ? draftPoints[draftPoints.length - 1] : null;
    const resolved = resolveConstrainedDraftPoint(
      coords.x,
      coords.y,
      e.ctrlKey || e.metaKey,
      e.shiftKey,
      anchorPt,
      activeTool
    );
    if (!resolved) return;
    const { x: aimX, y: aimY, pt, magnetActive, snapLabel } = resolved;
    const freehand = isFreehandTool(activeTool);
    const isTouch = e.pointerType === 'touch';

    if (
      isInteractiveDrawingMode &&
      activeTool !== 'eraser' &&
      (isTouch || e.pointerType === 'pen' || e.buttons > 0 || draftPoints.length > 0)
    ) {
      updateMagnifier(e.clientX, e.clientY, aimX, aimY);
    }

    if (freehand && isBrushingRef.current) {
      const prevArr = brushPointsRef.current;
      const last = prevArr[prevArr.length - 1];
      let shouldAppend = true;
      if (last) {
        const lastScreen = pointToScreen(last);
        if (lastScreen && Math.hypot(coords.x - lastScreen.x, coords.y - lastScreen.y) < 3) {
          shouldAppend = false;
        }
      }
      if (shouldAppend) {
        brushPointsRef.current = [...prevArr, pt];
      }
      pendingDraftMoveRef.current = {
        x: aimX,
        y: aimY,
        point: pt,
        isTouch,
        magnetActive: false,
        snapLabel: null,
        updateDraft: false,
        updateMeasure: false,
        brushFlush: shouldAppend,
      };
      scheduleRafFlush();
      return;
    }

    pendingDraftMoveRef.current = {
      x: aimX,
      y: aimY,
      point: pt,
      isTouch,
      magnetActive,
      snapLabel,
      updateDraft: draftPoints.length > 0,
      updateMeasure: Boolean(draftStart && activeTool === 'measure'),
      brushFlush: false,
    };
    scheduleRafFlush();
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    hideMagnifier();
    if (isFreehandTool(activeTool) && isBrushingRef.current) {
      isBrushingRef.current = false;
      setChartInteractionLock(false);
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
      const finalBrush = brushPointsRef.current;
      brushPointsRef.current = [];
      setBrushPoints([]);
      setHoverIndicator(null);
      if (finalBrush.length >= 2) {
        const id = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const style = getToolDefaultStyle(activeTool);
        onAddDrawing({
          id,
          paneId,
          symbol,
          tool: activeTool,
          points: finalBrush,
          color: style.color,
          lineWidth: style.lineWidth,
          lineStyle: style.lineStyle,
          visible: true,
          createdAt: Date.now(),
        });
        justCreatedIdRef.current = id;
        lastShapeInteractionRef.current = Date.now();
        setSelectedDrawingId(id);
        onToolComplete();
      }
      return;
    }

    if (draftPoints.length === 0 || !svgRef.current || !pointerDownScreenRef.current) return;
    const coords = clientToLocalCoords(e.clientX, e.clientY);
    if (!coords) return;
    const dragDist = Math.hypot(
      coords.x - pointerDownScreenRef.current.x,
      coords.y - pointerDownScreenRef.current.y
    );
    pointerDownScreenRef.current = null;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }

    // Crosshair aim mode places points only on tap/click, never on drag release.
    if (isAimTapPlacement) {
      const anchorPt = draftPoints[draftPoints.length - 1] ?? null;
      const resolved = resolveConstrainedDraftPoint(
        coords.x,
        coords.y,
        e.ctrlKey || e.metaKey,
        e.shiftKey,
        anchorPt,
        activeTool
      );
      if (resolved) setDraftCurrent(resolved.pt);
      return;
    }

    // If user dragged >= 10px from initial anchor, advance/finish smoothly
    if (dragDist >= 10) {
      const anchorPt = draftPoints[draftPoints.length - 1] ?? null;
      const resolved = resolveConstrainedDraftPoint(
        coords.x,
        coords.y,
        e.ctrlKey || e.metaKey,
        e.shiftKey,
        anchorPt,
        activeTool
      );
      if (!resolved) return;
      const { pt } = resolved;
      if (activeTool === 'measure') {
        setMeasureBox({ start: draftPoints[0], end: pt });
        setDraftPoints([]);
        setDraftCurrent(null);
        return;
      }
      const requiredCount = getRequiredPointCount(activeTool);
      if (requiredCount === 2) {
        const finalPts = [draftPoints[0], pt];
        setDraftPoints([]);
        setDraftCurrent(null);
        setHoverIndicator(null);
        if (activeTool === 'callout') {
          onRequestTextInput(finalPts[0], 'callout', finalPts);
          return;
        }
        const id = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const style = getToolDefaultStyle(activeTool);
        onAddDrawing({
          id,
          paneId,
          symbol,
          tool: activeTool as DrawingObject['tool'],
          points: finalPts,
          color: style.color,
          lineWidth: style.lineWidth,
          lineStyle: style.lineStyle,
          ...(style.fillColor ? { fillColor: style.fillColor } : {}),
          ...(typeof style.fillOpacity === 'number' ? { fillOpacity: style.fillOpacity } : {}),
          ...(typeof style.showBackground === 'boolean' ? { showBackground: style.showBackground } : {}),
          visible: true,
          createdAt: Date.now(),
        });
        justCreatedIdRef.current = id;
        lastShapeInteractionRef.current = Date.now();
        setSelectedDrawingId(id);
        onToolComplete();
      } else if (requiredCount && requiredCount >= 3 && draftPoints.length === 1) {
        setDraftPoints([draftPoints[0], pt]);
        setDraftCurrent(pt);
      }
    }
  };

  const getDashArray = (
    style: DrawingObject['lineStyle'],
    _isDraft: boolean
  ): string | undefined => {
    if (style === 'dashed') return '6 4';
    if (style === 'dotted') return '2 4';
    return undefined;
  };

  const renderShape = (
    key: string,
    tool: DrawingObject['tool'] | 'measure',
    points: DrawingPoint[],
    color: string,
    lineWidth: number,
    lineStyle?: DrawingObject['lineStyle'],
    text?: string,
    isDraft = false,
    drawingId?: string,
    meta?: { accountSize?: number; riskPercent?: number }
  ) => {
    if (points.length === 0) return null;
    const dashArray = getDashArray(lineStyle, isDraft);

    const isEraserHover = activeTool === 'eraser' && drawingId && hoveredDrawingId === drawingId;
    const isCursorHover =
      activeTool === 'cursor' &&
      drawingId &&
      hoveredDrawingId === drawingId &&
      selectedDrawingId !== drawingId;
    const isSelected = Boolean(drawingId && selectedDrawingId === drawingId);
    const stroke = isEraserHover ? '#ef4444' : color;
    const sw = isEraserHover
      ? lineWidth + 1.5
      : isSelected || isCursorHover
        ? lineWidth + 0.65
        : lineWidth;
    const canInteract = Boolean(drawingId && (activeTool === 'eraser' || activeTool === 'cursor'));

    const commonClickProps = canInteract && drawingId
      ? {
          style: {
            cursor: activeTool === 'eraser' ? 'pointer' : isSelected ? 'move' : 'pointer',
            pointerEvents: 'stroke' as const,
            touchAction: 'none' as const,
          },
          onMouseEnter: () => setHoveredDrawingId(drawingId),
          onMouseLeave: () =>
            setHoveredDrawingId((curr) => (curr === drawingId ? null : curr)),
          onPointerDown: (ev: React.PointerEvent) => {
            lastShapeInteractionRef.current = Date.now();
            if (activeTool === 'cursor') {
              ev.stopPropagation();
              if (handleDrawingTapForDoubleTap(drawingId, ev)) {
                ev.preventDefault();
                return;
              }
              setSelectedDrawingId(drawingId);
              const dObj = drawings.find((d) => d.id === drawingId);
              if (dObj && !dObj.locked && onUpdateDrawing) {
                const coords = clientToLocalCoords(ev.clientX, ev.clientY, false);
                const sp = coords ? screenToPoint(coords.x, coords.y, false, false) : null;
                const origScreens = dObj.points.map((pt) => pointToScreen(pt));
                if (coords && sp && origScreens.every((s): s is ScreenPoint => s !== null)) {
                  startDrawingEditDrag(ev, {
                    drawingId,
                    mode: 'move',
                    origPoints: dObj.points.map((pt) => ({ ...pt })),
                    origScreenPoints: origScreens,
                    startPoint: sp,
                    startScreen: coords,
                    livePoints: dObj.points.map((pt) => ({ ...pt })),
                  });
                }
              }
            } else if (activeTool === 'eraser') {
              ev.stopPropagation();
            }
          },
          onClick: (ev: React.MouseEvent) => {
            ev.stopPropagation();
            lastShapeInteractionRef.current = Date.now();
            if (activeTool === 'eraser') {
              onRemoveDrawing(drawingId);
              if (selectedDrawingId === drawingId) setSelectedDrawingId(null);
            } else if (activeTool === 'cursor') {
              setSelectedDrawingId(drawingId);
            }
          },
          onDoubleClick: (ev: React.MouseEvent) => {
            if (activeTool !== 'cursor' || !onUpdateDrawing) return;
            ev.stopPropagation();
            setSelectedDrawingId(drawingId);
            setSettingsModalDrawingId(drawingId);
          },
        }
      : {};

    const resolvePt = (idx: number): ScreenPoint | null => {
      if (
        drawingId &&
        dragPreview &&
        dragPreview.id === drawingId &&
        dragPreview.screenPoints &&
        dragPreview.screenPoints[idx]
      ) {
        return dragPreview.screenPoints[idx];
      }
      return points[idx] ? pointToScreen(points[idx]) : null;
    };

    if (tool === 'brush' || tool === 'highlighter') {
      const pts = points
        .map((_, idx) => resolvePt(idx))
        .filter((sp): sp is ScreenPoint => sp !== null);
      if (pts.length < 2) return null;
      const pointsStr = pts.map((sp) => `${sp.x.toFixed(1)},${sp.y.toFixed(1)}`).join(' ');
      const isHighlighter = tool === 'highlighter';
      const strokeW = isHighlighter ? Math.max(12, sw * 5) : sw;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <polyline
            points={pointsStr}
            fill="none"
            stroke={stroke}
            strokeWidth={strokeW}
            strokeOpacity={isHighlighter ? 0.35 : 1}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={isHighlighter ? undefined : dashArray}
          />
          <polyline
            points={pointsStr}
            fill="none"
            stroke="transparent"
            strokeWidth={Math.max(28, strokeW + 10)}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...commonClickProps}
          />
        </g>
      );
    }

    if (tool === 'polyline') {
      const pts = points
        .map((_, idx) => resolvePt(idx))
        .filter((sp): sp is ScreenPoint => sp !== null);
      if (pts.length < 2) return null;
      const pointsStr = pts.map((sp) => `${sp.x.toFixed(1)},${sp.y.toFixed(1)}`).join(' ');
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      const angle = Math.atan2(last.y - prev.y, last.x - prev.x);
      const headLen = 9 + sw;
      const hx1 = last.x - headLen * Math.cos(angle - Math.PI / 6);
      const hy1 = last.y - headLen * Math.sin(angle - Math.PI / 6);
      const hx2 = last.x - headLen * Math.cos(angle + Math.PI / 6);
      const hy2 = last.y - headLen * Math.sin(angle + Math.PI / 6);
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <polyline
            points={pointsStr}
            fill="none"
            stroke={stroke}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={dashArray}
          />
          <polygon
            points={`${last.x},${last.y} ${hx1},${hy1} ${hx2},${hy2}`}
            fill={stroke}
            {...commonClickProps}
          />
          <polyline
            points={pointsStr}
            fill="none"
            stroke="transparent"
            strokeWidth={28}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...commonClickProps}
          />
          {isDraft &&
            pts.map((pt, i) => (
              <circle key={i} cx={pt.x} cy={pt.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
            ))}
        </g>
      );
    }

    const p1 = resolvePt(0);
    if (!p1) return null;
    const p2 = points[1] ? resolvePt(1) : null;

    if (tool === 'hline' || tool === 'hray') {
      const xStart = tool === 'hray' ? p1.x : 0;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <line
            x1={xStart}
            y1={p1.y}
            x2={paneBox.width}
            y2={p1.y}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={dashArray}
          />
          <line
            x1={xStart}
            y1={p1.y}
            x2={paneBox.width}
            y2={p1.y}
            stroke="transparent"
            strokeWidth={32}
            {...commonClickProps}
          />
          {tool === 'hray' && (isSelected || isDraft) && (
            <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={stroke} strokeWidth={1.75} />
          )}
          <rect
            x={Math.max(4, paneBox.width - 78)}
            y={p1.y - 10}
            width={74}
            height={18}
            rx={3}
            fill={stroke}
            opacity={0.92}
            style={{ pointerEvents: 'none' }}
          />
          <text
            x={Math.max(41, paneBox.width - 41)}
            y={p1.y + 3}
            textAnchor="middle"
            fontSize={10}
            fontFamily="var(--font-mono)"
            fill="#ffffff"
            style={{ pointerEvents: 'none' }}
          >
            {formatPrice(points[0].price, precision)}
          </text>
        </g>
      );
    }

    if (tool === 'vline') {
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <line
            x1={p1.x}
            y1={0}
            x2={p1.x}
            y2={paneBox.height}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={lineStyle === 'solid' ? undefined : dashArray || '4 4'}
          />
          <line
            x1={p1.x}
            y1={0}
            x2={p1.x}
            y2={paneBox.height}
            stroke="transparent"
            strokeWidth={32}
            {...commonClickProps}
          />
        </g>
      );
    }

    if (tool === 'cross-line') {
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <line
            x1={0}
            y1={p1.y}
            x2={paneBox.width}
            y2={p1.y}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={lineStyle === 'solid' ? undefined : dashArray || '4 4'}
          />
          <line
            x1={p1.x}
            y1={0}
            x2={p1.x}
            y2={paneBox.height}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={lineStyle === 'solid' ? undefined : dashArray || '4 4'}
          />
          <line x1={0} y1={p1.y} x2={paneBox.width} y2={p1.y} stroke="transparent" strokeWidth={28} {...commonClickProps} />
          <line x1={p1.x} y1={0} x2={p1.x} y2={paneBox.height} stroke="transparent" strokeWidth={28} {...commonClickProps} />
          <rect
            x={Math.max(4, paneBox.width - 78)}
            y={p1.y - 10}
            width={74}
            height={18}
            rx={3}
            fill={stroke}
            opacity={0.92}
            style={{ pointerEvents: 'none' }}
          />
          <text
            x={Math.max(41, paneBox.width - 41)}
            y={p1.y + 3}
            textAnchor="middle"
            fontSize={10}
            fontFamily="var(--font-mono)"
            fill="#ffffff"
            style={{ pointerEvents: 'none' }}
          >
            {formatPrice(points[0].price, precision)}
          </text>
        </g>
      );
    }

    if (tool === 'price-label') {
      const priceText = formatPrice(points[0].price, precision);
      const badgeW = Math.max(66, priceText.length * 6.8 + 18);
      const badgeX = p1.x + 12;
      const badgeY = p1.y - 11;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <path
            d={`M ${p1.x} ${p1.y} L ${badgeX} ${badgeY + 4} V ${badgeY} H ${badgeX + badgeW} V ${badgeY + 22} H ${badgeX} V ${badgeY + 18} Z`}
            fill={stroke}
            stroke={isSelected ? SELECTION_ACCENT : '#ffffff'}
            strokeWidth={isSelected ? 1.5 : 0.8}
            {...commonClickProps}
            style={{
              cursor: activeTool === 'eraser' ? 'pointer' : activeTool === 'cursor' ? 'move' : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
          <circle cx={p1.x} cy={p1.y} r={3.5} fill="#ffffff" stroke={stroke} strokeWidth={1.75} style={{ pointerEvents: 'none' }} />
          <text
            x={badgeX + badgeW / 2}
            y={badgeY + 11}
            dominantBaseline="central"
            textAnchor="middle"
            fontSize={11}
            fontWeight={600}
            fontFamily="var(--font-mono)"
            fill="#ffffff"
            style={{ pointerEvents: 'none' }}
          >
            {priceText}
          </text>
        </g>
      );
    }

    if (tool === 'arrow-mark-up' || tool === 'arrow-mark-down') {
      const isUp = tool === 'arrow-mark-up';
      const arrowPath = isUp
        ? `M ${p1.x} ${p1.y - 10} L ${p1.x - 8} ${p1.y + 2} H ${p1.x - 3} V ${p1.y + 11} H ${p1.x + 3} V ${p1.y + 2} H ${p1.x + 8} Z`
        : `M ${p1.x} ${p1.y + 10} L ${p1.x - 8} ${p1.y - 2} H ${p1.x - 3} V ${p1.y - 11} H ${p1.x + 3} V ${p1.y - 2} H ${p1.x + 8} Z`;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <path
            d={arrowPath}
            fill={stroke}
            stroke={isSelected ? SELECTION_ACCENT : '#ffffff'}
            strokeWidth={isSelected ? 1.5 : 0.75}
            {...commonClickProps}
            style={{
              cursor: activeTool === 'eraser' ? 'pointer' : activeTool === 'cursor' ? 'move' : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
        </g>
      );
    }

    if (tool === 'flag') {
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <rect
            x={p1.x - 6}
            y={p1.y - 24}
            width={26}
            height={28}
            fill="transparent"
            {...commonClickProps}
            style={{
              cursor: activeTool === 'eraser' ? 'pointer' : activeTool === 'cursor' ? 'move' : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
          <line x1={p1.x} y1={p1.y} x2={p1.x} y2={p1.y - 20} stroke={stroke} strokeWidth={2} style={{ pointerEvents: 'none' }} />
          <path
            d={`M ${p1.x} ${p1.y - 20} L ${p1.x + 16} ${p1.y - 15} L ${p1.x} ${p1.y - 9} Z`}
            fill={stroke}
            stroke={isSelected ? SELECTION_ACCENT : stroke}
            strokeWidth={1}
            style={{ pointerEvents: 'none' }}
          />
          <circle cx={p1.x} cy={p1.y} r={3} fill="#ffffff" stroke={stroke} strokeWidth={1.5} style={{ pointerEvents: 'none' }} />
        </g>
      );
    }

    if (tool === 'text' || tool === 'note') {
      const isNote = tool === 'note';
      const dObj = drawingId ? drawings.find((dr) => dr.id === drawingId) : undefined;
      const fSize = dObj?.fontSize || (isNote ? 12 : 14);
      const labelText = text || (isNote ? 'Sticky note' : 'Text');
      const boxWidth = Math.max(36, estimateTextAnnotationWidth(labelText, fSize) + (isNote ? 16 : 12));
      const boxHeight = fSize + 12;
      return (
        <g
          key={key}
          data-drawing-id={drawingId}
          style={{
            cursor: activeTool === 'eraser' ? 'pointer' : activeTool === 'cursor' ? 'move' : 'default',
            pointerEvents: activeTool === 'eraser' || activeTool === 'cursor' ? 'all' : 'none',
            touchAction: 'none',
            willChange: isSelected ? 'transform' : undefined,
          }}
          onMouseEnter={
            activeTool === 'eraser' && drawingId ? () => setHoveredDrawingId(drawingId) : undefined
          }
          onMouseLeave={activeTool === 'eraser' ? () => setHoveredDrawingId(null) : undefined}
          onTouchStart={(ev) => {
            if ((activeTool === 'cursor' || activeTool === 'eraser') && drawingId) {
              ev.stopPropagation();
            }
          }}
          onPointerDown={(ev) => {
            lastShapeInteractionRef.current = Date.now();
            if (activeTool === 'cursor' && drawingId) {
              ev.stopPropagation();
              if (selectedDrawingId !== drawingId) setSelectedDrawingId(drawingId);
              if (dObj && !dObj.locked && onUpdateDrawing) {
                const coords = clientToLocalCoords(ev.clientX, ev.clientY, false);
                const sp = coords ? screenToPoint(coords.x, coords.y, false, false) : null;
                const origScreens = dObj.points.map((pt) => pointToScreen(pt));
                if (coords && sp && origScreens.every((s): s is ScreenPoint => s !== null)) {
                  startDrawingEditDrag(ev, {
                    drawingId,
                    mode: 'move',
                    origPoints: dObj.points.map((pt) => ({ ...pt })),
                    origScreenPoints: origScreens,
                    startPoint: sp,
                    startScreen: coords,
                    livePoints: dObj.points.map((pt) => ({ ...pt })),
                  });
                }
              }
            } else if (activeTool === 'eraser' && drawingId) {
              ev.stopPropagation();
            }
          }}
          onClick={(ev) => {
            if (!drawingId) return;
            ev.stopPropagation();
            lastShapeInteractionRef.current = Date.now();
            if (activeTool === 'eraser') {
              onRemoveDrawing(drawingId);
              if (selectedDrawingId === drawingId) setSelectedDrawingId(null);
            } else if (activeTool === 'cursor') {
              setSelectedDrawingId(drawingId);
            }
          }}
          onDoubleClick={(ev) => {
            if (!drawingId || activeTool !== 'cursor' || !onEditDrawingText) return;
            ev.stopPropagation();
            if (dObj && !dObj.locked) {
              onEditDrawingText(dObj);
            }
          }}
        >
          {/* Generous invisible hit area for effortless touch/mouse dragging */}
          <rect
            x={p1.x - 10}
            y={p1.y - boxHeight / 2 - 8}
            width={boxWidth + 16}
            height={boxHeight + 16}
            rx={6}
            fill="transparent"
          />
          {isNote ? (
            <>
              <rect
                x={p1.x - 4}
                y={p1.y - boxHeight / 2}
                width={boxWidth}
                height={boxHeight}
                rx={5}
                fill={stroke}
                fillOpacity={0.14}
                stroke={isSelected ? SELECTION_ACCENT : stroke}
                strokeWidth={isSelected ? 1.5 : 1}
              />
              <circle cx={p1.x + 6} cy={p1.y} r={2.5} fill={stroke} />
            </>
          ) : (
            isSelected && (
              <rect
                x={p1.x - 6}
                y={p1.y - boxHeight / 2}
                width={boxWidth}
                height={boxHeight}
                rx={4}
                fill="none"
                stroke={SELECTION_ACCENT}
                strokeWidth={1}
                strokeDasharray="3 2"
              />
            )
          )}
          <text
            x={p1.x + (isNote ? 14 : 2)}
            y={p1.y}
            dominantBaseline="central"
            fontSize={fSize}
            fontWeight={isNote ? 500 : 600}
            fontFamily="var(--font-sans)"
            fill={isEraserHover ? '#ef4444' : isNote ? 'var(--text-primary)' : stroke}
            stroke={isNote ? 'none' : 'var(--bg-app)'}
            strokeWidth={isNote ? 0 : 2.5}
            strokeLinejoin="round"
            style={isNote ? undefined : { paintOrder: 'stroke' }}
          >
            {labelText}
          </text>
        </g>
      );
    }

    if (!p2) return null;

    if (tool === 'trendline') {
      const dObj = drawingId ? drawings.find((dr) => dr.id === drawingId) : undefined;
      let lx1 = p1.x;
      let ly1 = p1.y;
      let lx2 = p2.x;
      let ly2 = p2.y;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      if (Math.abs(dx) > 0.5 && (dObj?.extendLeft || dObj?.extendRight)) {
        const slope = dy / dx;
        if (dObj.extendLeft) {
          const targetX = dx > 0 ? 0 : paneBox.width;
          lx1 = targetX;
          ly1 = p1.y + slope * (targetX - p1.x);
        }
        if (dObj.extendRight) {
          const targetX = dx > 0 ? paneBox.width : 0;
          lx2 = targetX;
          ly2 = p2.y + slope * (targetX - p2.x);
        }
      }
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <line
            data-line-id={drawingId}
            x1={lx1}
            y1={ly1}
            x2={lx2}
            y2={ly2}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={dashArray}
          />
          <line
            data-line-id={drawingId}
            x1={lx1}
            y1={ly1}
            x2={lx2}
            y2={ly2}
            stroke="transparent"
            strokeWidth={32}
            {...commonClickProps}
          />
          {isDraft && (
            <>
              <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              <circle cx={p2.x} cy={p2.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
            </>
          )}
        </g>
      );
    }

    if (tool === 'arrow') {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const angle = Math.atan2(dy, dx);
      const headLen = 10 + sw;
      const hx1 = p2.x - headLen * Math.cos(angle - Math.PI / 6);
      const hy1 = p2.y - headLen * Math.sin(angle - Math.PI / 6);
      const hx2 = p2.x - headLen * Math.cos(angle + Math.PI / 6);
      const hy2 = p2.y - headLen * Math.sin(angle + Math.PI / 6);
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <line
            data-line-id={drawingId}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={dashArray}
          />
          <polygon
            data-arrow-head={drawingId}
            points={`${p2.x},${p2.y} ${hx1},${hy1} ${hx2},${hy2}`}
            fill={stroke}
            {...commonClickProps}
          />
          <line
            data-line-id={drawingId}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke="transparent"
            strokeWidth={32}
            {...commonClickProps}
          />
          {isDraft && (
            <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
          )}
        </g>
      );
    }

    if (tool === 'ray') {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      let ex = p2.x;
      let ey = p2.y;
      if (len > 1) {
        const scale = (Math.max(paneBox.width, paneBox.height) * 2) / len;
        ex = p1.x + dx * scale;
        ey = p1.y + dy * scale;
      }
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <line
            data-line-id={drawingId}
            x1={p1.x}
            y1={p1.y}
            x2={ex}
            y2={ey}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={dashArray}
          />
          <line
            data-line-id={drawingId}
            x1={p1.x}
            y1={p1.y}
            x2={ex}
            y2={ey}
            stroke="transparent"
            strokeWidth={32}
            {...commonClickProps}
          />
          {isDraft && (
            <>
              <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              <circle cx={p2.x} cy={p2.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
            </>
          )}
        </g>
      );
    }

    if (tool === 'extended-line') {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy);
      let sx = p1.x;
      let sy = p1.y;
      let ex = p2.x;
      let ey = p2.y;
      if (len > 1) {
        const scale = (Math.max(paneBox.width, paneBox.height) * 2.5) / len;
        sx = p1.x - dx * scale;
        sy = p1.y - dy * scale;
        ex = p1.x + dx * scale;
        ey = p1.y + dy * scale;
      }
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <line x1={sx} y1={sy} x2={ex} y2={ey} stroke={stroke} strokeWidth={sw} strokeDasharray={dashArray} />
          <line x1={sx} y1={sy} x2={ex} y2={ey} stroke="transparent" strokeWidth={32} {...commonClickProps} />
          {isDraft && (
            <>
              <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              <circle cx={p2.x} cy={p2.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
            </>
          )}
        </g>
      );
    }

    if (tool === 'info-line') {
      const delta = points[1].price - points[0].price;
      const pct = points[0].price !== 0 ? (delta / points[0].price) * 100 : 0;
      const barCount = Math.round(Math.abs(points[1].time - points[0].time) / timeframeSeconds);
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const infoTxt = `${delta >= 0 ? '+' : ''}${formatPrice(delta, precision)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%) · ${barCount}b`;
      const boxW = Math.max(128, infoTxt.length * 6.2 + 16);
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={stroke} strokeWidth={sw} strokeDasharray={dashArray} />
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="transparent" strokeWidth={32} {...commonClickProps} />
          <rect
            x={Math.max(4, Math.min(paneBox.width - boxW - 4, midX - boxW / 2))}
            y={Math.max(4, Math.min(paneBox.height - 24, midY - 26))}
            width={boxW}
            height={20}
            rx={4}
            fill="var(--bg-panel)"
            stroke={stroke}
            strokeWidth={1}
            style={{ pointerEvents: 'none' }}
          />
          <text
            x={Math.max(4, Math.min(paneBox.width - boxW - 4, midX - boxW / 2)) + boxW / 2}
            y={Math.max(4, Math.min(paneBox.height - 24, midY - 26)) + 13}
            textAnchor="middle"
            fontSize={10}
            fontFamily="var(--font-mono)"
            fontWeight={600}
            fill="var(--text-primary)"
            style={{ pointerEvents: 'none' }}
          >
            {infoTxt}
          </text>
          {isDraft && (
            <>
              <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              <circle cx={p2.x} cy={p2.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
            </>
          )}
        </g>
      );
    }

    if (tool === 'trend-angle') {
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy);
      const deg = (Math.atan2(-dy, dx) * 180) / Math.PI;
      const arcR = Math.min(34, Math.max(14, dist * 0.45));
      const endAngle = Math.atan2(dy, dx);
      const arcEx = p1.x + arcR * Math.cos(endAngle);
      const arcEy = p1.y + arcR * Math.sin(endAngle);
      const sweepFlag = dy < 0 ? 0 : 1;
      const baseLen = Math.max(arcR + 14, Math.abs(dx));
      const baseX2 = dx >= 0 ? p1.x + baseLen : p1.x - baseLen;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <line x1={p1.x} y1={p1.y} x2={baseX2} y2={p1.y} stroke={stroke} strokeOpacity={0.5} strokeWidth={1} strokeDasharray="3 3" style={{ pointerEvents: 'none' }} />
          {dist > 4 && (
            <path
              d={`M ${p1.x + (dx >= 0 ? arcR : -arcR)} ${p1.y} A ${arcR} ${arcR} 0 0 ${dx >= 0 ? sweepFlag : 1 - sweepFlag} ${arcEx} ${arcEy}`}
              fill="none"
              stroke={stroke}
              strokeOpacity={0.65}
              strokeWidth={1.25}
              style={{ pointerEvents: 'none' }}
            />
          )}
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={stroke} strokeWidth={sw} strokeDasharray={dashArray} />
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="transparent" strokeWidth={32} {...commonClickProps} />
          <rect
            x={p1.x + (dx >= 0 ? 10 : -56)}
            y={p1.y + (dy <= 0 ? -22 : 8)}
            width={48}
            height={16}
            rx={3}
            fill="var(--bg-panel)"
            stroke={stroke}
            strokeWidth={0.9}
            style={{ pointerEvents: 'none' }}
          />
          <text
            x={p1.x + (dx >= 0 ? 34 : -32)}
            y={p1.y + (dy <= 0 ? -11 : 19)}
            textAnchor="middle"
            fontSize={10}
            fontFamily="var(--font-mono)"
            fontWeight={600}
            fill={stroke}
            style={{ pointerEvents: 'none' }}
          >
            {deg.toFixed(1)}°
          </text>
          {isDraft && (
            <>
              <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              <circle cx={p2.x} cy={p2.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
            </>
          )}
        </g>
      );
    }

    if (tool === 'callout') {
      const labelText = text || 'Callout';
      const boxW = Math.max(64, estimateTextAnnotationWidth(labelText, 11) + 8);
      const boxH = 24;
      const bx = p2.x - boxW / 2;
      const by = p2.y - boxH / 2;
      return (
        <g
          key={key}
          data-drawing-id={drawingId}
          style={{
            cursor: activeTool === 'eraser' ? 'pointer' : activeTool === 'cursor' ? 'move' : 'default',
            pointerEvents: canInteract ? 'all' : 'none',
            touchAction: 'none',
            willChange: isSelected ? 'transform' : undefined,
          }}
          {...commonClickProps}
          onDoubleClick={(ev) => {
            if (!drawingId || activeTool !== 'cursor' || !onEditDrawingText) return;
            ev.stopPropagation();
            const dObj = drawings.find((d) => d.id === drawingId);
            if (dObj && !dObj.locked) {
              onEditDrawingText(dObj);
            }
          }}
        >
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={stroke} strokeWidth={sw} strokeDasharray={dashArray} />
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="transparent" strokeWidth={24} />
          <circle cx={p1.x} cy={p1.y} r={3.5} fill="#ffffff" stroke={stroke} strokeWidth={1.75} />
          <rect
            x={bx}
            y={by}
            width={boxW}
            height={boxH}
            rx={4}
            fill="var(--bg-panel)"
            stroke={isSelected ? SELECTION_ACCENT : stroke}
            strokeWidth={isSelected ? 1.5 : 1}
          />
          <text
            x={p2.x}
            y={p2.y}
            dominantBaseline="central"
            textAnchor="middle"
            fontSize={11}
            fontWeight={500}
            fontFamily="var(--font-sans)"
            fill={isEraserHover ? '#ef4444' : 'var(--text-primary)'}
          >
            {labelText}
          </text>
        </g>
      );
    }

    if (tool === 'channel') {
      const p3 = points[2] ? resolvePt(2) : null;
      let dy = -44;
      if (p3) {
        const dx12 = p2.x - p1.x;
        const baseAtP3 =
          Math.abs(dx12) > 0.5 ? p1.y + ((p2.y - p1.y) / dx12) * (p3.x - p1.x) : p1.y;
        dy = p3.y - baseAtP3;
      }
      const dObj = drawingId ? drawings.find((dr) => dr.id === drawingId) : undefined;
      const chFill = dObj?.showBackground === false ? 'none' : dObj?.fillColor || stroke;
      const chFillOpacity =
        dObj?.showBackground === false
          ? 0
          : dObj?.fillOpacity !== undefined
            ? dObj.fillOpacity
            : isSelected
              ? 0.16
              : 0.1;
      const polyPts = `${p1.x},${p1.y} ${p2.x},${p2.y} ${p2.x},${p2.y + dy} ${p1.x},${p1.y + dy}`;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <polygon
            data-channel-poly={drawingId}
            points={polyPts}
            fill={chFill}
            fillOpacity={chFillOpacity}
            {...commonClickProps}
            style={{
              cursor:
                activeTool === 'eraser'
                  ? 'pointer'
                  : activeTool === 'cursor'
                    ? isSelected
                      ? 'move'
                      : 'pointer'
                    : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
          <line data-channel-l1={drawingId} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={stroke} strokeWidth={sw} strokeDasharray={dashArray} />
          <line data-channel-l1={drawingId} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="transparent" strokeWidth={24} {...commonClickProps} />
          <line data-channel-l2={drawingId} x1={p1.x} y1={p1.y + dy} x2={p2.x} y2={p2.y + dy} stroke={stroke} strokeWidth={sw} strokeDasharray={dashArray} />
          <line data-channel-l2={drawingId} x1={p1.x} y1={p1.y + dy} x2={p2.x} y2={p2.y + dy} stroke="transparent" strokeWidth={24} {...commonClickProps} />
          <line
            data-channel-mid={drawingId}
            x1={p1.x}
            y1={p1.y + dy / 2}
            x2={p2.x}
            y2={p2.y + dy / 2}
            stroke={stroke}
            strokeWidth={1}
            strokeDasharray="4 4"
            strokeOpacity={0.75}
            style={{ pointerEvents: 'none' }}
          />
          {isDraft && (
            <>
              <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              <circle cx={p2.x} cy={p2.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              {p3 && <circle cx={p3.x} cy={p3.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />}
            </>
          )}
        </g>
      );
    }

    if (tool === 'rectangle') {
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.min(p1.y, p2.y);
      const rw = Math.max(1, Math.abs(p2.x - p1.x));
      const rh = Math.max(1, Math.abs(p2.y - p1.y));
      const dObj = drawingId ? drawings.find((dr) => dr.id === drawingId) : undefined;
      const rectFill = dObj?.showBackground === false ? 'none' : dObj?.fillColor || stroke;
      const rectFillOpacity =
        dObj?.showBackground === false
          ? 0
          : dObj?.fillOpacity !== undefined
            ? dObj.fillOpacity
            : isSelected
              ? 0.16
              : 0.11;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <rect
            data-box-shape={drawingId}
            x={rx}
            y={ry}
            width={rw}
            height={rh}
            fill={rectFill}
            fillOpacity={rectFillOpacity}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={dashArray}
            {...commonClickProps}
            style={{
              cursor:
                activeTool === 'eraser'
                  ? 'pointer'
                  : activeTool === 'cursor'
                    ? isSelected
                      ? 'move'
                      : 'pointer'
                    : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
          {isDraft && (
            <>
              <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              <circle cx={p2.x} cy={p2.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
            </>
          )}
        </g>
      );
    }

    if (tool === 'ellipse') {
      const cx = (p1.x + p2.x) / 2;
      const cy = (p1.y + p2.y) / 2;
      const rx = Math.max(1, Math.abs(p2.x - p1.x) / 2);
      const ry = Math.max(1, Math.abs(p2.y - p1.y) / 2);
      const dObj = drawingId ? drawings.find((dr) => dr.id === drawingId) : undefined;
      const elFill = dObj?.showBackground === false ? 'none' : dObj?.fillColor || stroke;
      const elFillOpacity =
        dObj?.showBackground === false
          ? 0
          : dObj?.fillOpacity !== undefined
            ? dObj.fillOpacity
            : isSelected
              ? 0.16
              : 0.11;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          {isSelected && (
            <rect
              data-ellipse-bounds={drawingId}
              x={cx - rx}
              y={cy - ry}
              width={rx * 2}
              height={ry * 2}
              fill="none"
              stroke={SELECTION_ACCENT}
              strokeOpacity={0.35}
              strokeWidth={1}
              strokeDasharray="3 3"
              style={{ pointerEvents: 'none' }}
            />
          )}
          <ellipse
            data-box-shape={drawingId}
            cx={cx}
            cy={cy}
            rx={rx}
            ry={ry}
            fill={elFill}
            fillOpacity={elFillOpacity}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={dashArray}
            {...commonClickProps}
            style={{
              cursor:
                activeTool === 'eraser'
                  ? 'pointer'
                  : activeTool === 'cursor'
                    ? isSelected
                      ? 'move'
                      : 'pointer'
                    : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
          {isDraft && (
            <>
              <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              <circle cx={p2.x} cy={p2.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
            </>
          )}
        </g>
      );
    }

    if (tool === 'fibonacci') {
      const leftX = Math.min(p1.x, p2.x);
      const rightX = Math.max(p1.x, p2.x, leftX + 120);
      const topY = Math.min(p1.y, p2.y);
      const bottomY = Math.max(p1.y, p2.y);
      const priceStart = points[0].price;
      const priceEnd = points[1].price;
      const priceDiff = priceEnd - priceStart;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <rect
            x={leftX}
            y={topY}
            width={Math.max(24, rightX - leftX)}
            height={Math.max(24, bottomY - topY)}
            fill="transparent"
            {...commonClickProps}
            style={{
              cursor:
                activeTool === 'eraser'
                  ? 'pointer'
                  : activeTool === 'cursor'
                    ? isSelected
                      ? 'move'
                      : 'pointer'
                    : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
          <line
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke={stroke}
            strokeWidth={1}
            strokeDasharray="3 3"
            style={{ pointerEvents: 'none' }}
          />
          {FIB_LEVELS.map((lvl) => {
            const levelPrice = priceEnd - priceDiff * lvl;
            const ly = mainSeries?.priceToCoordinate(levelPrice);
            if (ly === null || ly === undefined) return null;
            return (
              <g key={lvl}>
                <line
                  x1={leftX}
                  y1={ly}
                  x2={rightX}
                  y2={ly}
                  stroke={stroke}
                  strokeWidth={lvl === 0 || lvl === 0.5 || lvl === 0.618 || lvl === 1 ? 1.4 : 1}
                  strokeOpacity={lvl === 0 || lvl === 1 ? 0.9 : 0.65}
                />
                <line
                  x1={leftX}
                  y1={ly}
                  x2={rightX}
                  y2={ly}
                  stroke="transparent"
                  strokeWidth={22}
                  {...commonClickProps}
                />
                <text
                  x={leftX + 4}
                  y={ly - 3}
                  fontSize={10}
                  fontFamily="var(--font-mono)"
                  fill={stroke}
                  style={{ pointerEvents: 'none' }}
                >
                  {(lvl * 100).toFixed(1)}% ({formatPrice(levelPrice, precision)})
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    if (tool === 'disjoint-channel') {
      const p3 = points[2] ? resolvePt(2) : null;
      const dyOpp = p3 ? p3.y - p1.y : -44;
      const endOppY = p1.y + dyOpp - (p2.y - p1.y);
      const polyPts = `${p1.x},${p1.y} ${p2.x},${p2.y} ${p2.x},${endOppY} ${p1.x},${p1.y + dyOpp}`;
      const dObj = drawingId ? drawings.find((dr) => dr.id === drawingId) : undefined;
      const dcFill = dObj?.showBackground === false ? 'none' : dObj?.fillColor || stroke;
      const dcFillOp =
        dObj?.showBackground === false
          ? 0
          : dObj?.fillOpacity !== undefined
            ? dObj.fillOpacity
            : isSelected
              ? 0.16
              : 0.1;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <polygon
            points={polyPts}
            fill={dcFill}
            fillOpacity={dcFillOp}
            {...commonClickProps}
            style={{
              cursor: activeTool === 'eraser' ? 'pointer' : activeTool === 'cursor' ? (isSelected ? 'move' : 'pointer') : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={stroke} strokeWidth={sw} strokeDasharray={dashArray} />
          <line x1={p1.x} y1={p1.y + dyOpp} x2={p2.x} y2={endOppY} stroke={stroke} strokeWidth={sw} strokeDasharray={dashArray} />
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="transparent" strokeWidth={24} {...commonClickProps} />
          <line x1={p1.x} y1={p1.y + dyOpp} x2={p2.x} y2={endOppY} stroke="transparent" strokeWidth={24} {...commonClickProps} />
          {isDraft && (
            <>
              <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              <circle cx={p2.x} cy={p2.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              {p3 && <circle cx={p3.x} cy={p3.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />}
            </>
          )}
        </g>
      );
    }

    if (tool === 'fib-extension') {
      const p3 = points[2] ? resolvePt(2) : p2;
      const anchorC = points[2] ? points[2] : points[1];
      const baseSpan = points[1].price - points[0].price;
      const baseX = p3 ? p3.x : p2.x;
      const rightX = Math.max(baseX + 120, Math.max(p1.x, p2.x));
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <polyline
            points={`${p1.x},${p1.y} ${p2.x},${p2.y}${p3 ? ` ${p3.x},${p3.y}` : ''}`}
            fill="none"
            stroke={stroke}
            strokeWidth={1.2}
            strokeDasharray="4 3"
            {...commonClickProps}
          />
          <polyline
            points={`${p1.x},${p1.y} ${p2.x},${p2.y}${p3 ? ` ${p3.x},${p3.y}` : ''}`}
            fill="none"
            stroke="transparent"
            strokeWidth={24}
            {...commonClickProps}
          />
          {FIB_EXT_LEVELS.map((lvl) => {
            const levelPrice = anchorC.price + baseSpan * lvl;
            const ly = mainSeries?.priceToCoordinate(levelPrice);
            if (ly === null || ly === undefined) return null;
            return (
              <g key={lvl}>
                <line
                  x1={baseX}
                  y1={ly}
                  x2={rightX}
                  y2={ly}
                  stroke={stroke}
                  strokeWidth={lvl === 0.618 || lvl === 1 || lvl === 1.618 ? 1.4 : 1}
                  strokeOpacity={lvl === 1 || lvl === 1.618 ? 0.9 : 0.62}
                />
                <line x1={baseX} y1={ly} x2={rightX} y2={ly} stroke="transparent" strokeWidth={20} {...commonClickProps} />
                <text
                  x={baseX + 4}
                  y={ly - 3}
                  fontSize={10}
                  fontFamily="var(--font-mono)"
                  fill={stroke}
                  style={{ pointerEvents: 'none' }}
                >
                  {lvl.toFixed(3)} ({formatPrice(levelPrice, precision)})
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    if (tool === 'fib-channel') {
      const p3 = points[2] ? resolvePt(2) : null;
      let dy = -48;
      if (p3) {
        const dx12 = p2.x - p1.x;
        const baseAtP3 = Math.abs(dx12) > 0.5 ? p1.y + ((p2.y - p1.y) / dx12) * (p3.x - p1.x) : p1.y;
        dy = p3.y - baseAtP3;
      }
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          {FIB_CHANNEL_LEVELS.map((lvl) => {
            const off = dy * lvl;
            return (
              <g key={lvl}>
                <line
                  x1={p1.x}
                  y1={p1.y + off}
                  x2={p2.x}
                  y2={p2.y + off}
                  stroke={stroke}
                  strokeWidth={lvl === 0 || lvl === 0.618 || lvl === 1 ? 1.4 : 1}
                  strokeOpacity={lvl === 0 || lvl === 1 ? 0.9 : 0.6}
                  strokeDasharray={lvl === 0 || lvl === 1 ? dashArray : '4 3'}
                />
                <line
                  x1={p1.x}
                  y1={p1.y + off}
                  x2={p2.x}
                  y2={p2.y + off}
                  stroke="transparent"
                  strokeWidth={20}
                  {...commonClickProps}
                />
                <text
                  x={p2.x + 4}
                  y={p2.y + off + 3}
                  fontSize={9.5}
                  fontFamily="var(--font-mono)"
                  fill={stroke}
                  style={{ pointerEvents: 'none' }}
                >
                  {lvl.toFixed(3)}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    if (tool === 'pitchfork') {
      const p3 = points[2] ? resolvePt(2) : null;
      const bPt = p2;
      const cPt = p3 || { x: p2.x + 30, y: p2.y - 40 };
      const midBC = { x: (bPt.x + cPt.x) / 2, y: (bPt.y + cPt.y) / 2 };
      const vx = midBC.x - p1.x;
      const vy = midBC.y - p1.y;
      const vLen = Math.hypot(vx, vy);
      const scale = vLen > 1 ? (Math.max(paneBox.width, paneBox.height) * 1.8) / vLen : 1;
      const medianEnd = { x: p1.x + vx * scale, y: p1.y + vy * scale };
      const bEnd = { x: bPt.x + vx * scale, y: bPt.y + vy * scale };
      const cEnd = { x: cPt.x + vx * scale, y: cPt.y + vy * scale };
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <line x1={bPt.x} y1={bPt.y} x2={cPt.x} y2={cPt.y} stroke={stroke} strokeWidth={1.2} strokeDasharray="3 3" />
          <line x1={p1.x} y1={p1.y} x2={medianEnd.x} y2={medianEnd.y} stroke={stroke} strokeWidth={sw} />
          <line x1={bPt.x} y1={bPt.y} x2={bEnd.x} y2={bEnd.y} stroke={stroke} strokeWidth={sw} strokeOpacity={0.85} />
          <line x1={cPt.x} y1={cPt.y} x2={cEnd.x} y2={cEnd.y} stroke={stroke} strokeWidth={sw} strokeOpacity={0.85} />
          <line x1={p1.x} y1={p1.y} x2={medianEnd.x} y2={medianEnd.y} stroke="transparent" strokeWidth={24} {...commonClickProps} />
          <line x1={bPt.x} y1={bPt.y} x2={bEnd.x} y2={bEnd.y} stroke="transparent" strokeWidth={24} {...commonClickProps} />
          <line x1={cPt.x} y1={cPt.y} x2={cEnd.x} y2={cEnd.y} stroke="transparent" strokeWidth={24} {...commonClickProps} />
          {isDraft && (
            <>
              <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              <circle cx={bPt.x} cy={bPt.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />
              {p3 && <circle cx={p3.x} cy={p3.y} r={4} fill="#ffffff" stroke={SELECTION_ACCENT} strokeWidth={1.75} />}
            </>
          )}
        </g>
      );
    }

    if (tool === 'gann-box') {
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.min(p1.y, p2.y);
      const rw = Math.max(1, Math.abs(p2.x - p1.x));
      const rh = Math.max(1, Math.abs(p2.y - p1.y));
      const ratios = [0.25, 0.5, 0.75];
      const dObj = drawingId ? drawings.find((dr) => dr.id === drawingId) : undefined;
      const gFill = dObj?.showBackground === false ? 'none' : dObj?.fillColor || stroke;
      const gFillOp =
        dObj?.showBackground === false
          ? 0
          : dObj?.fillOpacity !== undefined
            ? dObj.fillOpacity
            : 0.07;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <rect
            x={rx}
            y={ry}
            width={rw}
            height={rh}
            fill={gFill}
            fillOpacity={gFillOp}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={dashArray}
            {...commonClickProps}
            style={{
              cursor: activeTool === 'eraser' ? 'pointer' : activeTool === 'cursor' ? (isSelected ? 'move' : 'pointer') : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
          {ratios.map((r) => (
            <g key={r} style={{ pointerEvents: 'none' }}>
              <line x1={rx} y1={ry + rh * r} x2={rx + rw} y2={ry + rh * r} stroke={stroke} strokeOpacity={0.35} strokeWidth={1} strokeDasharray="3 3" />
              <line x1={rx + rw * r} y1={ry} x2={rx + rw * r} y2={ry + rh} stroke={stroke} strokeOpacity={0.35} strokeWidth={1} strokeDasharray="3 3" />
              <line x1={rx} y1={ry + rh} x2={rx + rw} y2={ry + rh * (1 - r)} stroke={stroke} strokeOpacity={0.45} strokeWidth={1} />
              <line x1={rx} y1={ry} x2={rx + rw} y2={ry + rh * r} stroke={stroke} strokeOpacity={0.45} strokeWidth={1} />
            </g>
          ))}
          <line x1={rx} y1={ry + rh} x2={rx + rw} y2={ry} stroke={stroke} strokeOpacity={0.7} strokeWidth={1.2} style={{ pointerEvents: 'none' }} />
          <line x1={rx} y1={ry} x2={rx + rw} y2={ry + rh} stroke={stroke} strokeOpacity={0.7} strokeWidth={1.2} style={{ pointerEvents: 'none' }} />
        </g>
      );
    }

    if (tool === 'forecast') {
      const delta = points[1].price - points[0].price;
      const pct = points[0].price !== 0 ? (delta / points[0].price) * 100 : 0;
      const barCount = Math.round(Math.abs(points[1].time - points[0].time) / timeframeSeconds);
      const positive = delta >= 0;
      const fColor = positive ? '#0f8a4d' : '#f23645';
      const labelTxt = `${positive ? 'Bullish' : 'Bearish'} ${pct >= 0 ? '+' : ''}${pct.toFixed(2)}% · ${barCount}b`;
      const bw = Math.max(122, labelTxt.length * 6.2 + 16);
      const bx = Math.max(4, Math.min(paneBox.width - bw - 4, p2.x - bw / 2));
      const by = Math.max(4, Math.min(paneBox.height - 24, p2.y - 26));
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={fColor} strokeWidth={sw} strokeDasharray="5 3" />
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="transparent" strokeWidth={30} {...commonClickProps} />
          <circle cx={p1.x} cy={p1.y} r={4} fill="#ffffff" stroke={fColor} strokeWidth={1.75} style={{ pointerEvents: 'none' }} />
          <circle cx={p2.x} cy={p2.y} r={5} fill={fColor} fillOpacity={0.25} stroke={fColor} strokeWidth={1.75} style={{ pointerEvents: 'none' }} />
          <rect x={bx} y={by} width={bw} height={20} rx={4} fill={fColor} style={{ pointerEvents: 'none' }} />
          <text x={bx + bw / 2} y={by + 13} textAnchor="middle" fontSize={10} fontFamily="var(--font-mono)" fontWeight={600} fill="#ffffff" style={{ pointerEvents: 'none' }}>
            {labelTxt}
          </text>
        </g>
      );
    }

    if (tool === 'price-range' || tool === 'date-range' || tool === 'date-price-range') {
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.min(p1.y, p2.y);
      const rw = Math.max(1, Math.abs(p2.x - p1.x));
      const rh = Math.max(1, Math.abs(p2.y - p1.y));
      const delta = points[1].price - points[0].price;
      const pct = points[0].price !== 0 ? (delta / points[0].price) * 100 : 0;
      const barCount = Math.round(Math.abs(points[1].time - points[0].time) / timeframeSeconds);
      const dur = formatDurationShort(points[1].time - points[0].time);
      const positive = delta >= 0;
      const rangeColor = tool === 'date-range' ? stroke : positive ? '#0f8a4d' : '#f23645';
      const line1 =
        tool === 'date-range'
          ? `${barCount} bars · ${dur}`
          : `${delta >= 0 ? '+' : ''}${formatPrice(delta, precision)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
      const line2 = tool === 'date-price-range' ? `${barCount} bars · ${dur}` : null;
      const bw = Math.max(134, Math.max(line1.length, (line2 || '').length) * 6.3 + 18);
      const bh = line2 ? 36 : 22;
      const bx = Math.max(4, Math.min(paneBox.width - bw - 4, rx + rw / 2 - bw / 2));
      const by = ry + rh + 6 + bh > paneBox.height ? Math.max(4, ry - bh - 6) : ry + rh + 6;
      const dObj = drawingId ? drawings.find((dr) => dr.id === drawingId) : undefined;
      const rFill = dObj?.showBackground === false ? 'none' : dObj?.fillColor || rangeColor;
      const rFillOp =
        dObj?.showBackground === false
          ? 0
          : dObj?.fillOpacity !== undefined
            ? dObj.fillOpacity
            : 0.14;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <rect
            x={rx}
            y={ry}
            width={rw}
            height={rh}
            fill={rFill}
            fillOpacity={rFillOp}
            stroke={rangeColor}
            strokeWidth={1.2}
            strokeDasharray={dashArray}
            {...commonClickProps}
            style={{
              cursor: activeTool === 'eraser' ? 'pointer' : activeTool === 'cursor' ? (isSelected ? 'move' : 'pointer') : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
          {tool !== 'date-range' && (
            <line x1={rx + rw / 2} y1={p1.y} x2={rx + rw / 2} y2={p2.y} stroke={rangeColor} strokeWidth={1.4} style={{ pointerEvents: 'none' }} />
          )}
          {tool !== 'price-range' && (
            <line x1={p1.x} y1={ry + rh / 2} x2={p2.x} y2={ry + rh / 2} stroke={rangeColor} strokeWidth={1.4} style={{ pointerEvents: 'none' }} />
          )}
          <rect x={bx} y={by} width={bw} height={bh} rx={4} fill="var(--bg-panel)" stroke={rangeColor} strokeWidth={1} style={{ pointerEvents: 'none' }} />
          <text x={bx + bw / 2} y={by + 14} textAnchor="middle" fontSize={10.5} fontFamily="var(--font-mono)" fontWeight={600} fill={rangeColor} style={{ pointerEvents: 'none' }}>
            {line1}
          </text>
          {line2 && (
            <text x={bx + bw / 2} y={by + 28} textAnchor="middle" fontSize={9.5} fontFamily="var(--font-mono)" fill="var(--text-secondary)" style={{ pointerEvents: 'none' }}>
              {line2}
            </text>
          )}
        </g>
      );
    }

    if (tool === 'rotated-rectangle') {
      const p3 = points[2] ? resolvePt(2) : null;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len2 = dx * dx + dy * dy;
      let ox = 0;
      let oy = -44;
      if (p3 && len2 > 1) {
        const t = ((p3.x - p1.x) * dx + (p3.y - p1.y) * dy) / len2;
        const projX = p1.x + t * dx;
        const projY = p1.y + t * dy;
        ox = p3.x - projX;
        oy = p3.y - projY;
      }
      const c3 = { x: p2.x + ox, y: p2.y + oy };
      const c4 = { x: p1.x + ox, y: p1.y + oy };
      const dObj = drawingId ? drawings.find((dr) => dr.id === drawingId) : undefined;
      const rrFill = dObj?.showBackground === false ? 'none' : dObj?.fillColor || stroke;
      const rrFillOp =
        dObj?.showBackground === false
          ? 0
          : dObj?.fillOpacity !== undefined
            ? dObj.fillOpacity
            : isSelected
              ? 0.16
              : 0.11;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <polygon
            points={`${p1.x},${p1.y} ${p2.x},${p2.y} ${c3.x},${c3.y} ${c4.x},${c4.y}`}
            fill={rrFill}
            fillOpacity={rrFillOp}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={dashArray}
            {...commonClickProps}
            style={{
              cursor: activeTool === 'eraser' ? 'pointer' : activeTool === 'cursor' ? (isSelected ? 'move' : 'pointer') : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
        </g>
      );
    }

    if (tool === 'triangle') {
      const p3 = points[2] ? resolvePt(2) : null;
      const ptsAttr = p3 ? `${p1.x},${p1.y} ${p2.x},${p2.y} ${p3.x},${p3.y}` : `${p1.x},${p1.y} ${p2.x},${p2.y}`;
      const dObj = drawingId ? drawings.find((dr) => dr.id === drawingId) : undefined;
      const triFill = dObj?.showBackground === false ? 'none' : dObj?.fillColor || stroke;
      const triFillOp =
        dObj?.showBackground === false
          ? 0
          : dObj?.fillOpacity !== undefined
            ? dObj.fillOpacity
            : isSelected
              ? 0.16
              : 0.11;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <polygon
            points={ptsAttr}
            fill={triFill}
            fillOpacity={triFillOp}
            stroke={stroke}
            strokeWidth={sw}
            strokeDasharray={dashArray}
            {...commonClickProps}
            style={{
              cursor: activeTool === 'eraser' ? 'pointer' : activeTool === 'cursor' ? (isSelected ? 'move' : 'pointer') : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
        </g>
      );
    }

    if (tool === 'arc') {
      const p3 = points[2] ? resolvePt(2) : null;
      const endPt = p3 || p2;
      const midPt = p3 ? p2 : { x: (p1.x + p2.x) / 2, y: Math.min(p1.y, p2.y) - 36 };
      const ctrlX = 2 * midPt.x - 0.5 * (p1.x + endPt.x);
      const ctrlY = 2 * midPt.y - 0.5 * (p1.y + endPt.y);
      const pathD = `M ${p1.x} ${p1.y} Q ${ctrlX} ${ctrlY} ${endPt.x} ${endPt.y}`;
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          <path d={pathD} fill="none" stroke={stroke} strokeWidth={sw} strokeDasharray={dashArray} />
          <path d={pathD} fill="none" stroke="transparent" strokeWidth={28} {...commonClickProps} />
        </g>
      );
    }

    if (tool === 'xabcd' || tool === 'abcd' || tool === 'head-shoulders' || tool === 'elliott-impulse' || tool === 'elliott-correction') {
      const pts = points
        .map((_, idx) => resolvePt(idx))
        .filter((sp): sp is ScreenPoint => sp !== null);
      if (pts.length < 2) return null;
      const pointsStr = pts.map((sp) => `${sp.x.toFixed(1)},${sp.y.toFixed(1)}`).join(' ');
      const labelsMap: Record<string, string[]> = {
        xabcd: ['X', 'A', 'B', 'C', 'D'],
        abcd: ['A', 'B', 'C', 'D'],
        'head-shoulders': ['', 'LS', '', 'H', '', 'RS', ''],
        'elliott-impulse': ['0', '(1)', '(2)', '(3)', '(4)', '(5)'],
        'elliott-correction': ['0', '(A)', '(B)', '(C)'],
      };
      const labels = labelsMap[tool] || [];
      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          {tool === 'xabcd' && pts.length >= 3 && (
            <polygon points={`${pts[0].x},${pts[0].y} ${pts[1].x},${pts[1].y} ${pts[2].x},${pts[2].y}`} fill={stroke} fillOpacity={0.14} style={{ pointerEvents: 'none' }} />
          )}
          {tool === 'xabcd' && pts.length >= 5 && (
            <polygon points={`${pts[2].x},${pts[2].y} ${pts[3].x},${pts[3].y} ${pts[4].x},${pts[4].y}`} fill={stroke} fillOpacity={0.14} style={{ pointerEvents: 'none' }} />
          )}
          {tool === 'abcd' && pts.length >= 3 && (
            <polygon points={`${pts[0].x},${pts[0].y} ${pts[1].x},${pts[1].y} ${pts[2].x},${pts[2].y}`} fill={stroke} fillOpacity={0.12} style={{ pointerEvents: 'none' }} />
          )}
          {tool === 'abcd' && pts.length >= 4 && (
            <polygon points={`${pts[1].x},${pts[1].y} ${pts[2].x},${pts[2].y} ${pts[3].x},${pts[3].y}`} fill={stroke} fillOpacity={0.12} style={{ pointerEvents: 'none' }} />
          )}
          {tool === 'head-shoulders' && pts.length >= 3 && (
            <polygon points={`${pts[0].x},${pts[0].y} ${pts[1].x},${pts[1].y} ${pts[2].x},${pts[2].y}`} fill={stroke} fillOpacity={0.14} style={{ pointerEvents: 'none' }} />
          )}
          {tool === 'head-shoulders' && pts.length >= 5 && (
            <>
              <polygon points={`${pts[2].x},${pts[2].y} ${pts[3].x},${pts[3].y} ${pts[4].x},${pts[4].y}`} fill={stroke} fillOpacity={0.2} style={{ pointerEvents: 'none' }} />
              <line x1={pts[2].x} y1={pts[2].y} x2={pts[4].x} y2={pts[4].y} stroke={stroke} strokeWidth={1.4} strokeDasharray="5 3" style={{ pointerEvents: 'none' }} />
            </>
          )}
          {tool === 'head-shoulders' && pts.length >= 7 && (
            <polygon points={`${pts[4].x},${pts[4].y} ${pts[5].x},${pts[5].y} ${pts[6].x},${pts[6].y}`} fill={stroke} fillOpacity={0.14} style={{ pointerEvents: 'none' }} />
          )}
          {(tool === 'xabcd' || tool === 'abcd') && pts.length >= 3 && (
            <line x1={pts[0].x} y1={pts[0].y} x2={pts[2].x} y2={pts[2].y} stroke={stroke} strokeWidth={1} strokeDasharray="3 3" strokeOpacity={0.65} style={{ pointerEvents: 'none' }} />
          )}
          {(tool === 'xabcd' || tool === 'abcd') && pts.length >= 4 && (
            <line x1={pts[1].x} y1={pts[1].y} x2={pts[3].x} y2={pts[3].y} stroke={stroke} strokeWidth={1} strokeDasharray="3 3" strokeOpacity={0.65} style={{ pointerEvents: 'none' }} />
          )}
          <polyline
            points={pointsStr}
            fill="none"
            stroke={stroke}
            strokeWidth={sw}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={dashArray}
          />
          <polyline
            points={pointsStr}
            fill="none"
            stroke="transparent"
            strokeWidth={28}
            strokeLinecap="round"
            strokeLinejoin="round"
            {...commonClickProps}
          />
          {pts.map((pt, idx) => {
            const lbl = labels[idx];
            if (!lbl) return null;
            const prev = pts[idx - 1];
            const isPeak = prev ? pt.y <= prev.y : true;
            return (
              <g key={idx} style={{ pointerEvents: 'none' }}>
                <circle cx={pt.x} cy={pt.y} r={3} fill="#ffffff" stroke={stroke} strokeWidth={1.5} />
                <text
                  x={pt.x}
                  y={isPeak ? pt.y - 8 : pt.y + 15}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={700}
                  fontFamily="var(--font-sans)"
                  fill={stroke}
                >
                  {lbl}
                </text>
              </g>
            );
          })}
        </g>
      );
    }

    if (tool === 'long-position' || tool === 'short-position') {
      const p3 = points[2] ? resolvePt(2) : null;
      if (!p2 || !p3) return null;
      const isLong = tool === 'long-position';
      const leftX = Math.min(p1.x, p2.x, p3.x);
      const rightX = Math.max(leftX + 24, p1.x, p2.x, p3.x);
      const boxW = rightX - leftX;
      const centerX = leftX + boxW / 2;

      const entryPrice = points[0].price;
      const tpPrice = points[1].price;
      const slPrice = points[2].price;
      const riskPerUnit = Math.abs(entryPrice - slPrice);
      const rewardPerUnit = Math.abs(tpPrice - entryPrice);
      const rr = riskPerUnit > 0 ? rewardPerUnit / riskPerUnit : 0;
      const tpSignedMove = isLong ? tpPrice - entryPrice : entryPrice - tpPrice;
      const slSignedMove = isLong ? slPrice - entryPrice : entryPrice - slPrice;
      const rewardPctSigned = entryPrice > 0 ? (tpSignedMove / entryPrice) * 100 : 0;
      const riskPctSigned = entryPrice > 0 ? (slSignedMove / entryPrice) * 100 : 0;
      const acct = meta?.accountSize && meta.accountSize > 0 ? meta.accountSize : 10000;
      const riskPctAcct = meta?.riskPercent && meta.riskPercent > 0 ? meta.riskPercent : 1;
      const riskUsd = (acct * riskPctAcct) / 100;
      const qty = riskPerUnit > 0 ? riskUsd / riskPerUnit : 0;
      const profitUsd = qty * tpSignedMove;
      const slUsd = qty * slSignedMove;

      const tpTop = Math.min(p1.y, p2.y);
      const tpH = Math.max(2, Math.abs(p2.y - p1.y));
      const slTop = Math.min(p1.y, p3.y);
      const slH = Math.max(2, Math.abs(p3.y - p1.y));
      const isActivelyEditing =
        isSelected || (dragPreview && drawingId && dragPreview.id === drawingId);

      // Position floating pill labels only when selected or actively editing
      const fmtSignedPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;
      const fmtSignedUsd = (v: number) => `${v >= 0 ? '+' : '-'}$${Math.abs(v).toFixed(0)}`;
      const targetText = `Target: ${formatPrice(tpPrice, precision)} (${fmtSignedPct(rewardPctSigned)}, ${fmtSignedUsd(profitUsd)})`;
      const stopText = `Stop: ${formatPrice(slPrice, precision)} (${fmtSignedPct(riskPctSigned)}, ${fmtSignedUsd(slUsd)})`;
      const centerText = `Qty ${qty < 1 ? qty.toFixed(3) : qty.toFixed(2)} · R:R ${rr.toFixed(2)}`;

      const targetW = Math.min(paneBox.width - 12, Math.max(150, targetText.length * 6.1 + 16));
      const stopW = Math.min(paneBox.width - 12, Math.max(140, stopText.length * 6.1 + 16));
      const centerW = Math.min(paneBox.width - 12, Math.max(120, centerText.length * 6.2 + 16));

      const clampX = (w: number) => Math.max(6, Math.min(paneBox.width - w - 6, centerX - w / 2));
      const tpOuterY = isLong ? tpTop - 26 : tpTop + tpH + 6;
      const slOuterY = isLong ? slTop + slH + 6 : slTop - 26;
      const clampedTpBadgeY = Math.max(6, Math.min(paneBox.height - 26, tpOuterY));
      const clampedSlBadgeY = Math.max(6, Math.min(paneBox.height - 26, slOuterY));
      const clampedCenterBadgeY = Math.max(6, Math.min(paneBox.height - 24, p1.y - 11));

      return (
        <g key={key} data-drawing-id={drawingId} style={isSelected ? { willChange: 'transform' } : undefined}>
          {/* TP Shaded Box */}
          <rect
            x={leftX}
            y={tpTop}
            width={boxW}
            height={tpH}
            fill="#0f8a4d"
            fillOpacity={isActivelyEditing ? 0.24 : 0.17}
            stroke="#0f8a4d"
            strokeWidth={isActivelyEditing ? 1.25 : 0.8}
            {...commonClickProps}
            style={{
              cursor:
                activeTool === 'eraser'
                  ? 'pointer'
                  : activeTool === 'cursor'
                    ? isSelected
                      ? 'move'
                      : 'pointer'
                    : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
          {/* SL Shaded Box */}
          <rect
            x={leftX}
            y={slTop}
            width={boxW}
            height={slH}
            fill="#f23645"
            fillOpacity={isActivelyEditing ? 0.24 : 0.17}
            stroke="#f23645"
            strokeWidth={isActivelyEditing ? 1.25 : 0.8}
            {...commonClickProps}
            style={{
              cursor:
                activeTool === 'eraser'
                  ? 'pointer'
                  : activeTool === 'cursor'
                    ? isSelected
                      ? 'move'
                      : 'pointer'
                    : 'default',
              pointerEvents: canInteract ? 'all' : 'none',
              touchAction: 'none',
            }}
          />
          {/* Entry dashed divider */}
          <line
            x1={leftX}
            y1={p1.y}
            x2={rightX}
            y2={p1.y}
            stroke="var(--text-primary)"
            strokeOpacity={0.75}
            strokeWidth={1.25}
            strokeDasharray="4 3"
            style={{ pointerEvents: 'none' }}
          />
          {/* Unselected clean TradingView center directional arrow icon */}
          {!isActivelyEditing && (
            <g style={{ pointerEvents: 'none' }}>
              <circle
                cx={centerX}
                cy={p1.y}
                r={9}
                fill={isLong ? '#0f8a4d' : '#f23645'}
                fillOpacity={0.92}
              />
              <path
                d={
                  isLong
                    ? `M ${centerX} ${p1.y - 4.5} L ${centerX - 4} ${p1.y + 1} H ${centerX - 1.5} V ${p1.y + 4.5} H ${centerX + 1.5} V ${p1.y + 1} H ${centerX + 4} Z`
                    : `M ${centerX} ${p1.y + 4.5} L ${centerX - 4} ${p1.y - 1} H ${centerX - 1.5} V ${p1.y - 4.5} H ${centerX + 1.5} V ${p1.y - 1} H ${centerX + 4} Z`
                }
                fill="#ffffff"
              />
            </g>
          )}
          {/* Selected / Editing TradingView floating pills (clamped inside viewport, zero spillover) */}
          {isActivelyEditing && (
            <g style={{ pointerEvents: 'none' }}>
              {/* Target Pill */}
              <rect
                x={clampX(targetW)}
                y={clampedTpBadgeY}
                width={targetW}
                height={20}
                rx={4}
                fill="#0f8a4d"
              />
              <text
                x={clampX(targetW) + targetW / 2}
                y={clampedTpBadgeY + 13.5}
                textAnchor="middle"
                fontSize={10}
                fontFamily="var(--font-mono)"
                fontWeight={600}
                fill="#ffffff"
              >
                {targetText}
              </text>

              {/* Center R:R & Qty Pill */}
              <rect
                x={clampX(centerW)}
                y={clampedCenterBadgeY}
                width={centerW}
                height={20}
                rx={4}
                fill={isLong ? '#0b6b5c' : '#b91c1c'}
              />
              <text
                x={clampX(centerW) + centerW / 2}
                y={clampedCenterBadgeY + 13.5}
                textAnchor="middle"
                fontSize={10}
                fontFamily="var(--font-mono)"
                fontWeight={600}
                fill="#ffffff"
              >
                {centerText}
              </text>

              {/* Stop Pill */}
              <rect
                x={clampX(stopW)}
                y={clampedSlBadgeY}
                width={stopW}
                height={20}
                rx={4}
                fill="#f23645"
              />
              <text
                x={clampX(stopW) + stopW / 2}
                y={clampedSlBadgeY + 13.5}
                textAnchor="middle"
                fontSize={10}
                fontFamily="var(--font-mono)"
                fontWeight={600}
                fill="#ffffff"
              >
                {stopText}
              </text>
            </g>
          )}
        </g>
      );
    }

    if (tool === 'measure') {
      const rx = Math.min(p1.x, p2.x);
      const ry = Math.min(p1.y, p2.y);
      const rw = Math.abs(p2.x - p1.x);
      const rh = Math.abs(p2.y - p1.y);
      const delta = points[1].price - points[0].price;
      const pct = points[0].price !== 0 ? (delta / points[0].price) * 100 : 0;
      const barCount = Math.round(Math.abs(points[1].time - points[0].time) / timeframeSeconds);
      const positive = delta >= 0;
      const boxColor = positive ? 'var(--bullish)' : 'var(--bearish)';
      const boxY = ry + rh + 6 + 38 > paneBox.height ? Math.max(4, ry - 44) : ry + rh + 6;
      const boxX = Math.min(Math.max(4, rx + rw / 2 - 88), Math.max(4, paneBox.width - 180));

      return (
        <g key={key} style={{ pointerEvents: 'none' }}>
          <rect
            x={rx}
            y={ry}
            width={Math.max(rw, 1)}
            height={Math.max(rh, 1)}
            fill={boxColor}
            fillOpacity={0.14}
            stroke={boxColor}
            strokeWidth={1.25}
          />
          <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={boxColor} strokeWidth={1.25} strokeDasharray="3 3" />
          <rect
            x={boxX}
            y={boxY}
            width={176}
            height={38}
            rx={4}
            fill="var(--bg-panel)"
            stroke={boxColor}
            strokeWidth={1}
          />
          <text
            x={boxX + 88}
            y={boxY + 15}
            textAnchor="middle"
            fontSize={11}
            fontFamily="var(--font-mono)"
            fontWeight={600}
            fill={boxColor}
          >
            {delta >= 0 ? '+' : ''}
            {formatPrice(delta, precision)} ({pct >= 0 ? '+' : ''}
            {pct.toFixed(2)}%)
          </text>
          <text
            x={boxX + 88}
            y={boxY + 30}
            textAnchor="middle"
            fontSize={10}
            fontFamily="var(--font-mono)"
            fill="var(--text-secondary)"
          >
            {barCount} bars
          </text>
        </g>
      );
    }

    return null;
  };

  const visibleDrawings = useMemo(
    () =>
      drawingsVisible
        ? drawings.filter((d) => d.visible && d.paneId === paneId && d.symbol === symbol)
        : [],
    [drawingsVisible, drawings, paneId, symbol]
  );

  if (paneBox.width <= 0 || paneBox.height <= 0) return null;

  const selectedDrawing = selectedDrawingId
    ? visibleDrawings.find((d) => d.id === selectedDrawingId) || null
    : null;

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragEditRef.current) return;
    handlePointerMove(e);
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragEditRef.current) {
      finishActiveDrag();
      return;
    }
    if (isSingleTapPromptTool(activeTool)) {
      if (e.type === 'pointercancel') {
        pendingTextPressRef.current = null;
        pointerDownScreenRef.current = null;
        hideMagnifier();
      }
      return;
    }
    handlePointerUp(e);
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!isInteractiveDrawingMode || !isSingleTapPromptTool(activeTool) || !svgRef.current) return;
    e.stopPropagation();
    const pending = pendingTextPressRef.current;
    pendingTextPressRef.current = null;
    pointerDownScreenRef.current = null;

    let pt: DrawingPoint | null = null;
    if (pending) {
      const dragDist = Math.hypot(e.clientX - pending.clientX, e.clientY - pending.clientY);
      if (dragDist > 20) {
        return;
      }
      if (dragDist <= 6) {
        pt = pending.pt;
      }
    }

    if (!pt) {
      const coords = clientToLocalCoords(e.clientX, e.clientY);
      if (!coords) return;
      pt = screenToPoint(coords.x, coords.y);
    }
    if (!pt) return;

    setHoverIndicator(null);
    onRequestTextInput(pt, activeTool as 'text' | 'note');
  };

  const activeStepPrompt = (() => {
    if (!isInteractiveDrawingMode || activeTool === 'eraser') return null;
    if (activeTool === 'polyline') {
      if (draftPoints.length === 0) return 'Tap points to trace path';
      if (draftPoints.length === 1) return 'Tap next vertex · Double-tap or Finish';
      return `${draftPoints.length} points · Double-tap to finish`;
    }
    const reqCount = getRequiredPointCount(activeTool);
    if (reqCount && reqCount >= 3) {
      const stepNum = Math.min(draftPoints.length + 1, reqCount);
      return `${stepNum} of ${reqCount} · ${draftPoints.length === 0 ? 'Tap start point' : 'Tap next point'}`;
    }
    if (reqCount === 2) {
      if (isAimTapPlacement) {
        return draftStart
          ? 'Move crosshair · tap to place end point'
          : 'Move crosshair · tap to place start point';
      }
      return draftStart ? 'Tap or release to finish' : 'Tap or drag start point';
    }
    if (activeTool === 'brush') return 'Drag across chart to sketch';
    if (activeTool === 'highlighter') return 'Drag across chart to highlight';
    if (activeTool === 'long-position' || activeTool === 'short-position') {
      return 'Tap chart to place position';
    }
    if (activeTool === 'text') return 'Tap chart to add text';
    if (activeTool === 'note') return 'Tap chart to pin note';
    if (activeTool === 'flag') return 'Tap chart to place flag';
    if (activeTool === 'price-label') return 'Tap chart to place price label';
    if (activeTool === 'arrow-mark-up' || activeTool === 'arrow-mark-down') {
      return 'Tap chart to place marker';
    }
    return 'Tap chart to place line';
  })();

  // Compute axis range highlight metadata for actively dragged or selected drawing
  const highlightedDrawing = (() => {
    if (dragPreview) {
      const found = visibleDrawings.find((d) => d.id === dragPreview.id);
      if (found) {
        return {
          tool: found.tool,
          points: dragPreview.points,
          screenPoints: dragPreview.screenPoints,
          color: found.color,
        };
      }
    }
    if (selectedDrawing && activeTool === 'cursor') {
      return {
        tool: selectedDrawing.tool,
        points: selectedDrawing.points,
        screenPoints: undefined,
        color: selectedDrawing.color,
      };
    }
    if (draftPoints.length > 0 && draftCurrent && !isFreehandTool(activeTool)) {
      return {
        tool: activeTool,
        points: [...draftPoints, draftCurrent],
        screenPoints: undefined,
        color: SELECTION_ACCENT,
      };
    }
    return null;
  })();

  const axisRangeHighlight = (() => {
    if (!highlightedDrawing || highlightedDrawing.points.length < 2) return null;
    if (isFreehandTool(highlightedDrawing.tool as DrawingTool)) return null;
    const screenPts = highlightedDrawing.points
      .map((pt, idx) => ({
        pt,
        sp: highlightedDrawing.screenPoints?.[idx] || pointToScreen(pt),
      }))
      .filter((x): x is { pt: DrawingPoint; sp: ScreenPoint } => x.sp !== null);
    if (screenPts.length < 2) return null;

    const minX = Math.max(0, Math.min(...screenPts.map((s) => s.sp.x)));
    const maxX = Math.min(paneBox.width, Math.max(...screenPts.map((s) => s.sp.x)));
    const minY = Math.max(0, Math.min(...screenPts.map((s) => s.sp.y)));
    const maxY = Math.min(paneBox.height, Math.max(...screenPts.map((s) => s.sp.y)));

    const minTime = Math.min(...screenPts.map((s) => s.pt.time));
    const maxTime = Math.max(...screenPts.map((s) => s.pt.time));
    const maxPrice = Math.max(...screenPts.map((s) => s.pt.price));
    const minPrice = Math.min(...screenPts.map((s) => s.pt.price));

    return {
      minX,
      maxX,
      minY,
      maxY,
      minTime,
      maxTime,
      maxPrice,
      minPrice,
      topY: screenPts.reduce((best, s) => (s.pt.price > best.pt.price ? s : best)).sp.y,
      bottomY: screenPts.reduce((best, s) => (s.pt.price < best.pt.price ? s : best)).sp.y,
      leftX: screenPts.reduce((best, s) => (s.pt.time < best.pt.time ? s : best)).sp.x,
      rightX: screenPts.reduce((best, s) => (s.pt.time > best.pt.time ? s : best)).sp.x,
    };
  })();

  const renderHandleNode = (
    handleKey: string,
    cx: number,
    cy: number,
    cursor: string,
    strokeColor: string,
    onDown: (ev: React.PointerEvent) => void,
    dataAttrs?: { role?: string; idx?: number }
  ) => (
    <g
      key={handleKey}
      data-handle-role={dataAttrs?.role}
      data-handle-idx={dataAttrs?.idx}
      style={{ cursor, pointerEvents: 'all', touchAction: 'none' }}
      onTouchStart={(ev) => ev.stopPropagation()}
      onPointerDown={onDown}
      onClick={(ev) => {
        ev.stopPropagation();
        lastShapeInteractionRef.current = Date.now();
      }}
    >
      {/* Generous invisible 28px touch hit zone without swallowing narrow box interiors */}
      <circle cx={cx} cy={cy} r={14} fill="transparent" />
      <circle
        cx={cx}
        cy={cy}
        r={5.5}
        fill="#ffffff"
        stroke={strokeColor}
        strokeWidth={2}
      />
    </g>
  );

  return (
    <>
      <svg
        ref={svgRef}
        width={paneBox.width}
        height={paneBox.height}
        style={{
          position: 'absolute',
          top: 0,
          left: paneBox.leftOffset,
          zIndex: 10,
          contain: 'layout style',
          pointerEvents:
            isDraggingEdit || (isInteractiveDrawingMode && activeTool !== 'eraser')
              ? 'all'
              : 'none',
          touchAction:
            isDraggingEdit || (isInteractiveDrawingMode && activeTool !== 'eraser')
              ? 'none'
              : 'auto',
          cursor: isDraggingEdit
            ? 'grabbing'
            : activeTool === 'eraser'
              ? 'pointer'
              : activeTool === 'text' || activeTool === 'note'
                ? 'text'
                : isInteractiveDrawingMode
                  ? 'crosshair'
                  : 'default',
        }}
        onTouchStart={(e) => {
          if (isDraggingEdit || (isInteractiveDrawingMode && activeTool !== 'eraser')) {
            e.stopPropagation();
          }
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onPointerCancel={handleSvgPointerUp}
        onClick={handleSvgClick}
        onDoubleClick={(e) => {
          if (activeTool === 'polyline' && draftPoints.length >= 2) {
            e.stopPropagation();
            commitPolylineDraft(draftPoints);
          }
        }}
        onPointerLeave={() => {
          hideMagnifier();
          if (!isDraggingEdit && !draftStart && !isBrushingRef.current) {
            setHoverIndicator(null);
          }
        }}
      >
        {/* Saved Drawings */}
        {visibleDrawings.map((d) => {
          const pts = dragPreview && dragPreview.id === d.id ? dragPreview.points : d.points;
          return renderShape(
            d.id,
            d.tool,
            pts,
            d.color,
            d.lineWidth,
            d.lineStyle,
            d.text,
            false,
            d.id,
            { accountSize: d.accountSize, riskPercent: d.riskPercent }
          );
        })}

        {/* TradingView-style Inline Tool Names & Labels (rotated on lines, centered inside shapes, 60fps draggable) */}
        {visibleDrawings.map((d) => {
          const rawName = d.name?.trim();
          if (!rawName || d.showLabel === false) return null;
          const pts = dragPreview && dragPreview.id === d.id ? dragPreview.points : d.points;
          const screens = pts
            .map((pt, idx) =>
              dragPreview && dragPreview.id === d.id && dragPreview.screenPoints?.[idx]
                ? dragPreview.screenPoints[idx]
                : pointToScreen(pt)
            )
            .filter((sp): sp is ScreenPoint => sp !== null);
          if (screens.length === 0) return null;

          const priceSuffix =
            d.showPrice && pts[0] ? ` · ${formatPrice(pts[0].price, precision)}` : '';
          const displayLabel = `${rawName}${priceSuffix}`;
          const fSize = d.fontSize || 12;
          const layout = computeDrawingLabelLayout(
            d.tool,
            d.labelPosition,
            screens,
            fSize,
            paneBox.width,
            paneBox.height
          );
          const estW = Math.max(36, estimateTextAnnotationWidth(displayLabel, fSize) + 14);
          const hitX =
            layout.anchor === 'middle'
              ? -estW / 2
              : layout.anchor === 'end'
                ? -estW + 4
                : -4;
          const isSelected = selectedDrawingId === d.id;

          return (
            <g
              key={`name-lbl-${d.id}`}
              data-label-id={d.id}
              style={{
                cursor: activeTool === 'cursor' ? (d.locked ? 'pointer' : 'move') : 'default',
                pointerEvents: activeTool === 'cursor' ? 'all' : 'none',
                touchAction: 'none',
                willChange: isSelected ? 'transform' : undefined,
              }}
              onTouchStart={(ev) => {
                if (activeTool === 'cursor') ev.stopPropagation();
              }}
              onPointerDown={(ev) => {
                if (activeTool !== 'cursor') return;
                ev.stopPropagation();
                lastShapeInteractionRef.current = Date.now();
                if (handleDrawingTapForDoubleTap(d.id, ev)) {
                  ev.preventDefault();
                  return;
                }
                if (selectedDrawingId !== d.id) setSelectedDrawingId(d.id);
                if (!d.locked && onUpdateDrawing) {
                  const coords = clientToLocalCoords(ev.clientX, ev.clientY, false);
                  const sp = coords ? screenToPoint(coords.x, coords.y, false, false) : null;
                  const origScreens = d.points.map((pt) => pointToScreen(pt));
                  if (coords && sp && origScreens.every((s): s is ScreenPoint => s !== null)) {
                    startDrawingEditDrag(ev, {
                      drawingId: d.id,
                      mode: 'move',
                      origPoints: d.points.map((pt) => ({ ...pt })),
                      origScreenPoints: origScreens,
                      startPoint: sp,
                      startScreen: coords,
                      livePoints: d.points.map((pt) => ({ ...pt })),
                    });
                  }
                }
              }}
              onClick={(ev) => {
                if (activeTool !== 'cursor') return;
                ev.stopPropagation();
                setSelectedDrawingId(d.id);
              }}
              onDoubleClick={(ev) => {
                if (activeTool !== 'cursor' || !onUpdateDrawing) return;
                ev.stopPropagation();
                setSelectedDrawingId(d.id);
                setSettingsModalDrawingId(d.id);
              }}
            >
              <g data-label-layout={d.id} transform={layout.transform}>
                {/* Generous invisible hit area for effortless touch/mouse drag */}
                <rect
                  x={hitX}
                  y={-(fSize * 0.8 + 4)}
                  width={estW}
                  height={fSize * 1.6 + 8}
                  rx={4}
                  fill="transparent"
                />
                <text
                  x={0}
                  y={0}
                  dominantBaseline="central"
                  textAnchor={layout.anchor}
                  fontSize={fSize}
                  fontWeight={isSelected ? 700 : 600}
                  fontFamily="var(--font-sans)"
                  fill={d.color}
                  stroke="var(--bg-app)"
                  strokeWidth={layout.isOnLineMiddle ? 4 : 2.5}
                  strokeLinejoin="round"
                  style={{ paintOrder: 'stroke' }}
                >
                  {displayLabel}
                </text>
              </g>
            </g>
          );
        })}

        {/* Semantic Draggable Handles for Selected Drawing */}
        {selectedDrawing &&
          activeTool === 'cursor' &&
          !selectedDrawing.locked &&
          !isFreehandTool(selectedDrawing.tool) && (
            <g ref={selectedHandlesGroupRef} style={{ willChange: 'transform' }}>
              {(() => {
                const isActivePreview = Boolean(dragPreview && dragPreview.id === selectedDrawing.id);
                const pts = isActivePreview && dragPreview ? dragPreview.points : selectedDrawing.points;
                const resolveSelPt = (idx: number): ScreenPoint | null => {
                  if (
                    isActivePreview &&
                    dragPreview?.screenPoints &&
                    dragPreview.screenPoints[idx]
                  ) {
                    return dragPreview.screenPoints[idx];
                  }
                  return pts[idx] ? pointToScreen(pts[idx]) : null;
                };

                // 1) Rectangle & Ellipse -> 8 crisp handles (4 corners + 4 midpoints)
                if (
                  (selectedDrawing.tool === 'rectangle' || selectedDrawing.tool === 'ellipse') &&
                  pts.length >= 2
                ) {
                  const sp0 = resolveSelPt(0);
                  const sp1 = resolveSelPt(1);
                  if (!sp0 || !sp1) return null;
                  const leftX = Math.min(sp0.x, sp1.x);
                  const rightX = Math.max(sp0.x, sp1.x);
                  const topY = Math.min(sp0.y, sp1.y);
                  const bottomY = Math.max(sp0.y, sp1.y);
                  const midX = (leftX + rightX) / 2;
                  const midY = (topY + bottomY) / 2;

                  const leftTime = Math.min(pts[0].time, pts[1].time);
                  const rightTime = Math.max(pts[0].time, pts[1].time);
                  const topPrice = Math.max(pts[0].price, pts[1].price);
                  const bottomPrice = Math.min(pts[0].price, pts[1].price);

                  const boxHandles: Array<{
                    role: BoxHandleRole;
                    cx: number;
                    cy: number;
                    cursor: string;
                  }> = [
                    { role: 'nw', cx: leftX, cy: topY, cursor: 'nwse-resize' },
                    { role: 'n', cx: midX, cy: topY, cursor: 'ns-resize' },
                    { role: 'ne', cx: rightX, cy: topY, cursor: 'nesw-resize' },
                    { role: 'e', cx: rightX, cy: midY, cursor: 'ew-resize' },
                    { role: 'se', cx: rightX, cy: bottomY, cursor: 'nwse-resize' },
                    { role: 's', cx: midX, cy: bottomY, cursor: 'ns-resize' },
                    { role: 'sw', cx: leftX, cy: bottomY, cursor: 'nesw-resize' },
                    { role: 'w', cx: leftX, cy: midY, cursor: 'ew-resize' },
                  ];

                  return boxHandles.map((h) =>
                    renderHandleNode(
                      `handle-${selectedDrawing.id}-${h.role}`,
                      h.cx,
                      h.cy,
                      h.cursor,
                      SELECTION_ACCENT,
                      (ev) => {
                        if (!onUpdateDrawing) return;
                        const coords = clientToLocalCoords(ev.clientX, ev.clientY, false);
                        const startPt = coords ? screenToPoint(coords.x, coords.y, magnetMode, false) : null;
                        if (!coords || !startPt) return;
                        startDrawingEditDrag(ev, {
                          drawingId: selectedDrawing.id,
                          mode: 'box',
                          role: h.role,
                          origBox: { leftTime, rightTime, topPrice, bottomPrice },
                          origPoints: pts.map((p) => ({ ...p })),
                          origScreenPoints: [sp0, sp1],
                          startPoint: startPt,
                          startScreen: coords,
                          livePoints: pts.map((p) => ({ ...p })),
                        });
                      },
                      { role: h.role }
                    )
                  );
                }

                // 2) Long & Short Position -> 5 dedicated handles (Entry, TP, SL, Right-TP, Right-SL)
                if (
                  (selectedDrawing.tool === 'long-position' ||
                    selectedDrawing.tool === 'short-position') &&
                  pts.length >= 3
                ) {
                  const sp0 = resolveSelPt(0);
                  const sp1 = resolveSelPt(1);
                  const sp2 = resolveSelPt(2);
                  if (!sp0 || !sp1 || !sp2) return null;
                  const leftX = Math.min(sp0.x, sp1.x, sp2.x);
                  const rightX = Math.max(leftX + 24, sp0.x, sp1.x, sp2.x);
                  const centerX = (leftX + rightX) / 2;
                  const isLong = selectedDrawing.tool === 'long-position';

                  const posHandles: Array<{
                    role: PositionHandleRole;
                    cx: number;
                    cy: number;
                    cursor: string;
                    color: string;
                  }> = [
                    { role: 'pos-entry', cx: sp0.x, cy: sp0.y, cursor: 'move', color: SELECTION_ACCENT },
                    { role: 'pos-tp', cx: centerX, cy: sp1.y, cursor: 'ns-resize', color: '#0f8a4d' },
                    { role: 'pos-sl', cx: centerX, cy: sp2.y, cursor: 'ns-resize', color: '#f23645' },
                    {
                      role: 'pos-right-tp',
                      cx: rightX,
                      cy: sp1.y,
                      cursor: 'nesw-resize',
                      color: '#0f8a4d',
                    },
                    {
                      role: 'pos-right-sl',
                      cx: rightX,
                      cy: sp2.y,
                      cursor: 'nwse-resize',
                      color: '#f23645',
                    },
                  ];

                  return posHandles.map((h) =>
                    renderHandleNode(
                      `handle-${selectedDrawing.id}-${h.role}`,
                      h.cx,
                      h.cy,
                      h.cursor,
                      h.color,
                      (ev) => {
                        if (!onUpdateDrawing) return;
                        const coords = clientToLocalCoords(ev.clientX, ev.clientY, false);
                        const startPt = coords ? screenToPoint(coords.x, coords.y, magnetMode, false) : null;
                        if (!coords || !startPt) return;
                        startDrawingEditDrag(ev, {
                          drawingId: selectedDrawing.id,
                          mode: 'position',
                          role: h.role,
                          isLong,
                          origPoints: pts.map((p) => ({ ...p })),
                          origScreenPoints: [sp0, sp1, sp2],
                          startPoint: startPt,
                          startScreen: coords,
                          livePoints: pts.map((p) => ({ ...p })),
                        });
                      },
                      { role: h.role }
                    )
                  );
                }

                // 3) Parallel Channel -> 3 handles (p1, p2, and offset p3 on the opposite line)
                if (selectedDrawing.tool === 'channel' && pts.length >= 2) {
                  const sp0 = resolveSelPt(0);
                  const sp1 = resolveSelPt(1);
                  if (!sp0 || !sp1) return null;
                  const sp2 = pts[2]
                    ? resolveSelPt(2)
                    : { x: sp1.x, y: sp1.y - 44 };
                  const handleCoords = [sp0, sp1, sp2 || { x: sp1.x, y: sp1.y - 44 }];
                  return handleCoords.map((sp, idx) =>
                    renderHandleNode(
                      `handle-${selectedDrawing.id}-${idx}`,
                      sp.x,
                      sp.y,
                      'grab',
                      SELECTION_ACCENT,
                      (ev) => {
                        if (!onUpdateDrawing) return;
                        const coords = clientToLocalCoords(ev.clientX, ev.clientY, false);
                        const startPt = coords ? screenToPoint(coords.x, coords.y, magnetMode, false) : null;
                        if (!coords || !startPt) return;
                        const basePts =
                          pts.length >= 3
                            ? pts.map((p) => ({ ...p }))
                            : [
                                { ...pts[0] },
                                { ...pts[1] },
                                screenToPoint(sp.x, sp.y - 44, false, false) || { ...pts[1] },
                              ];
                        startDrawingEditDrag(ev, {
                          drawingId: selectedDrawing.id,
                          mode: 'point',
                          pointIndex: idx,
                          origPoints: basePts,
                          origScreenPoints: handleCoords,
                          startPoint: startPt,
                          startScreen: coords,
                          livePoints: basePts.map((p) => ({ ...p })),
                        });
                      },
                      { idx }
                    )
                  );
                }

                // 4) Lines, Rays, Arrows, Fibonacci, Text -> point handles
                const resolvedScreens = pts.map((_, idx) => resolveSelPt(idx));
                return pts.map((pt, idx) => {
                  const sp = resolvedScreens[idx];
                  if (!sp) return null;
                  return renderHandleNode(
                    `handle-${selectedDrawing.id}-${idx}`,
                    sp.x,
                    sp.y,
                    'grab',
                    SELECTION_ACCENT,
                    (ev) => {
                      if (!onUpdateDrawing) return;
                      const coords = clientToLocalCoords(ev.clientX, ev.clientY, false);
                      const startPt = coords ? screenToPoint(coords.x, coords.y, magnetMode, false) : null;
                      if (!coords || !startPt) return;
                      const safeScreens = resolvedScreens.map((s) => s || sp);
                      startDrawingEditDrag(ev, {
                        drawingId: selectedDrawing.id,
                        mode: 'point',
                        pointIndex: idx,
                        origPoints: pts.map((p) => ({ ...p })),
                        origScreenPoints: safeScreens,
                        startPoint: startPt,
                        startScreen: coords,
                        livePoints: pts.map((p) => ({ ...p })),
                      });
                    },
                    { idx }
                  );
                });
              })()}
            </g>
          )}

        {/* Hover Preview Edge / Anchor Clickable Points before Selecting */}
        {activeTool === 'cursor' &&
          hoveredDrawingId &&
          hoveredDrawingId !== selectedDrawingId &&
          !isDraggingEdit && (() => {
            const hoveredDrw = visibleDrawings.find((d) => d.id === hoveredDrawingId);
            if (!hoveredDrw || hoveredDrw.points.length === 0) return null;
            const rawScreens = hoveredDrw.points
              .map((pt) => pointToScreen(pt))
              .filter((p): p is ScreenPoint => p !== null);
            if (rawScreens.length === 0) return null;

            let previewDots: ScreenPoint[] = rawScreens;
            if (
              (hoveredDrw.tool === 'rectangle' ||
                hoveredDrw.tool === 'ellipse' ||
                hoveredDrw.tool === 'gann-box') &&
              rawScreens.length >= 2
            ) {
              const minX = Math.min(rawScreens[0].x, rawScreens[1].x);
              const maxX = Math.max(rawScreens[0].x, rawScreens[1].x);
              const minY = Math.min(rawScreens[0].y, rawScreens[1].y);
              const maxY = Math.max(rawScreens[0].y, rawScreens[1].y);
              previewDots = [
                { x: minX, y: minY },
                { x: maxX, y: minY },
                { x: maxX, y: maxY },
                { x: minX, y: maxY },
              ];
            } else if (hoveredDrw.tool === 'hline') {
              const ly = rawScreens[0].y;
              previewDots = [
                { x: paneBox.width * 0.25, y: ly },
                { x: paneBox.width * 0.75, y: ly },
              ];
            } else if (hoveredDrw.tool === 'vline') {
              const lx = rawScreens[0].x;
              previewDots = [
                { x: lx, y: paneBox.height * 0.25 },
                { x: lx, y: paneBox.height * 0.75 },
              ];
            } else if (hoveredDrw.tool === 'brush' || hoveredDrw.tool === 'highlighter') {
              previewDots =
                rawScreens.length >= 2
                  ? [rawScreens[0], rawScreens[rawScreens.length - 1]]
                  : rawScreens;
            }

            return (
              <g style={{ pointerEvents: 'none' }}>
                {previewDots.map((pt, idx) => (
                  <g key={`hover-dot-${idx}`}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={7.5}
                      fill={SELECTION_ACCENT}
                      fillOpacity={0.18}
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={4.2}
                      fill="#ffffff"
                      stroke={SELECTION_ACCENT}
                      strokeWidth={1.75}
                    />
                  </g>
                ))}
              </g>
            );
          })()}

        {/* Draft Brush / Highlighter */}
        {brushPoints.length >= 2 &&
          isFreehandTool(activeTool) &&
          renderShape(
            'draft-brush',
            activeTool,
            brushPoints,
            activeDraftStyle.color,
            activeDraftStyle.lineWidth,
            activeDraftStyle.lineStyle,
            undefined,
            false
          )}

        {/* Draft Shape Preview */}
        {draftPoints.length > 0 &&
          draftCurrent &&
          activeTool !== 'cursor' &&
          activeTool !== 'crosshair' &&
          activeTool !== 'eraser' &&
          !isFreehandTool(activeTool) &&
          !isSingleTapPromptTool(activeTool) &&
          renderShape(
            'draft-shape',
            activeTool === 'measure' ? 'measure' : activeTool,
            [...draftPoints, draftCurrent],
            activeDraftStyle.color,
            activeDraftStyle.lineWidth,
            activeDraftStyle.lineStyle,
            undefined,
            true
          )}

        {/* Static Measure Box */}
        {!draftStart &&
          measureBox &&
          activeTool === 'measure' &&
          renderShape(
            'measure-static',
            'measure',
            [measureBox.start, measureBox.end],
            drawingColor,
            1.5,
            'solid'
          )}

        {/* Live TradingView Placement Crosshair + Axis Guide */}
        {hoverIndicator &&
          isInteractiveDrawingMode &&
          activeTool !== 'eraser' && (() => {
            const { x, y, point } = hoverIndicator;
            const pxText = formatPrice(point.price, precision);
            const pxW = Math.max(58, pxText.length * 6.4 + 14);
            const pxY = Math.max(4, Math.min(paneBox.height - 22, y - 9));
            const tmText = formatAxisTimestamp(point.time, timeframeSeconds);
            const tmW = Math.max(84, tmText.length * 5.8 + 14);
            const tmX = Math.max(4, Math.min(paneBox.width - tmW - 4, x - tmW / 2));

            return (
              <g style={{ pointerEvents: 'none' }}>
                <line
                  x1={0}
                  y1={y}
                  x2={paneBox.width}
                  y2={y}
                  stroke="var(--text-secondary)"
                  strokeOpacity={0.55}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <line
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={paneBox.height}
                  stroke="var(--text-secondary)"
                  strokeOpacity={0.55}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <circle
                  cx={x}
                  cy={y}
                  r={hoverIndicator.magnetActive ?? magnetMode ? 5 : 3.5}
                  fill={hoverIndicator.magnetActive ?? magnetMode ? SELECTION_ACCENT : '#ffffff'}
                  fillOpacity={hoverIndicator.magnetActive ?? magnetMode ? 0.25 : 1}
                  stroke={SELECTION_ACCENT}
                  strokeWidth={1.75}
                />
                {(hoverIndicator.magnetActive ?? magnetMode) && (
                  <circle cx={x} cy={y} r={2} fill={SELECTION_ACCENT} />
                )}
                {(hoverIndicator.snapLabel || hoverIndicator.magnetActive) && (() => {
                  const badgeText = [
                    hoverIndicator.snapLabel,
                    hoverIndicator.magnetActive ? 'Magnet' : null,
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  const bw = Math.max(46, badgeText.length * 6.2 + 14);
                  const bx = Math.max(6, Math.min(paneBox.width - bw - 6, x + 12));
                  const by = Math.max(6, y - 28);
                  return (
                    <g>
                      <rect
                        x={bx}
                        y={by}
                        width={bw}
                        height={19}
                        rx={6}
                        fill="#1c1917"
                        fillOpacity={0.9}
                      />
                      <text
                        x={bx + bw / 2}
                        y={by + 12.5}
                        textAnchor="middle"
                        fontSize={10}
                        fontFamily="var(--font-mono)"
                        fontWeight={600}
                        fill="#ffffff"
                      >
                        {badgeText}
                      </text>
                    </g>
                  );
                })()}
                {activeTool === 'text' && (
                  <g>
                    <rect
                      x={Math.min(paneBox.width - 26, x + 8)}
                      y={Math.max(4, y - 22)}
                      width={18}
                      height={16}
                      rx={3}
                      fill="var(--bg-panel)"
                      stroke={SELECTION_ACCENT}
                      strokeWidth={1}
                    />
                    <text
                      x={Math.min(paneBox.width - 26, x + 8) + 9}
                      y={Math.max(4, y - 22) + 8}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={10}
                      fontWeight={700}
                      fill={SELECTION_ACCENT}
                    >
                      T
                    </text>
                  </g>
                )}
                {paneBox.rightScaleWidth <= 0 && (
                  <>
                    <rect
                      x={Math.max(4, paneBox.width - pxW - 2)}
                      y={pxY}
                      width={pxW}
                      height={18}
                      rx={3}
                      fill="#14110f"
                    />
                    <text
                      x={Math.max(4, paneBox.width - pxW - 2) + pxW / 2}
                      y={pxY + 12.5}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontFamily="var(--font-mono)"
                      fontWeight={600}
                      fill="#ffffff"
                    >
                      {pxText}
                    </text>
                  </>
                )}
                {paneBox.timeScaleHeight <= 0 && tmText && (
                  <>
                    <rect
                      x={tmX}
                      y={Math.max(4, paneBox.height - 20)}
                      width={tmW}
                      height={18}
                      rx={3}
                      fill="#14110f"
                    />
                    <text
                      x={tmX + tmW / 2}
                      y={Math.max(4, paneBox.height - 20) + 12.5}
                      textAnchor="middle"
                      fontSize={9.5}
                      fontFamily="var(--font-mono)"
                      fontWeight={600}
                      fill="#ffffff"
                    >
                      {tmText}
                    </text>
                  </>
                )}
              </g>
            );
          })()}
        {/* Live Modifier HUD Pill when dragging an existing drawing handle with Ctrl (Magnet) or Shift (Angle/Axis Snap) */}
        {dragHud && (dragHud.snapLabel || dragHud.magnetActive) && (() => {
          const badgeText = [
            dragHud.snapLabel,
            dragHud.magnetActive ? 'Magnet' : null,
          ]
            .filter(Boolean)
            .join(' · ');
          const bw = Math.max(48, badgeText.length * 6.2 + 14);
          const bx = Math.max(6, Math.min(paneBox.width - bw - 6, dragHud.x + 12));
          const by = Math.max(6, dragHud.y - 28);
          return (
            <g style={{ pointerEvents: 'none' }}>
              <rect
                x={bx}
                y={by}
                width={bw}
                height={19}
                rx={6}
                fill="#1c1917"
                fillOpacity={0.9}
              />
              <text
                x={bx + bw / 2}
                y={by + 12.5}
                textAnchor="middle"
                fontSize={10}
                fontFamily="var(--font-mono)"
                fontWeight={600}
                fill="#ffffff"
              >
                {badgeText}
              </text>
            </g>
          );
        })()}
      </svg>

      {/* Axis Range Highlights & Pills Directly Over Price Scale & Time Scale (Zero Handle Overlap) */}
      {axisRangeHighlight && (() => {
        const priceScaleLeft =
          paneBox.rightScaleWidth > 0 ? paneBox.leftOffset + paneBox.width : 0;
        const priceScaleWidth =
          paneBox.rightScaleWidth > 0 ? paneBox.rightScaleWidth : paneBox.leftOffset;
        const topPxText = formatPrice(axisRangeHighlight.maxPrice, precision);
        const botPxText = formatPrice(axisRangeHighlight.minPrice, precision);
        const topPxY = Math.max(2, Math.min(paneBox.height - 20, axisRangeHighlight.topY - 9));
        const botPxY = Math.max(2, Math.min(paneBox.height - 20, axisRangeHighlight.bottomY - 9));
        const hideBotPx = Math.abs(axisRangeHighlight.bottomY - axisRangeHighlight.topY) < 20;

        const leftTmText = formatAxisTimestamp(axisRangeHighlight.minTime, timeframeSeconds);
        const rightTmText = formatAxisTimestamp(axisRangeHighlight.maxTime, timeframeSeconds);
        const leftTmW = Math.max(76, leftTmText.length * 5.8 + 12);
        const rightTmW = Math.max(76, rightTmText.length * 5.8 + 12);
        const leftTmX = Math.max(2, Math.min(paneBox.width - leftTmW - 2, axisRangeHighlight.leftX - leftTmW / 2));
        const rightTmX = Math.max(2, Math.min(paneBox.width - rightTmW - 2, axisRangeHighlight.rightX - rightTmW / 2));
        const hideRightTm = Math.abs(axisRangeHighlight.rightX - axisRangeHighlight.leftX) < rightTmW + 6;

        return (
          <>
            {priceScaleWidth > 0 && (
              <div
                className="pointer-events-none absolute top-0 z-20 overflow-hidden"
                style={{ left: priceScaleLeft, width: priceScaleWidth, height: paneBox.height }}
              >
                <div
                  ref={axisPriceBandRef}
                  className="absolute inset-x-0"
                  style={{
                    top: axisRangeHighlight.minY,
                    height: Math.max(2, axisRangeHighlight.maxY - axisRangeHighlight.minY),
                    backgroundColor: 'rgba(194, 65, 12, 0.2)',
                  }}
                />
                <div
                  ref={axisTopPricePillRef}
                  className="absolute left-0.5 right-0.5 h-[18px] rounded-[3px] flex items-center justify-center font-mono text-[10px] font-semibold text-white"
                  style={{ top: topPxY, backgroundColor: SELECTION_ACCENT }}
                >
                  {topPxText}
                </div>
                <div
                  ref={axisBotPricePillRef}
                  className="absolute left-0.5 right-0.5 h-[18px] rounded-[3px] flex items-center justify-center font-mono text-[10px] font-semibold text-white"
                  style={{
                    top: botPxY,
                    backgroundColor: SELECTION_ACCENT,
                    display: hideBotPx ? 'none' : 'flex',
                  }}
                >
                  {botPxText}
                </div>
              </div>
            )}

            {paneBox.timeScaleHeight > 0 && (
              <div
                className="pointer-events-none absolute z-20 overflow-hidden"
                style={{
                  top: paneBox.height,
                  left: paneBox.leftOffset,
                  width: paneBox.width,
                  height: paneBox.timeScaleHeight,
                }}
              >
                <div
                  ref={axisTimeBandRef}
                  className="absolute top-0 bottom-0"
                  style={{
                    left: axisRangeHighlight.minX,
                    width: Math.max(2, axisRangeHighlight.maxX - axisRangeHighlight.minX),
                    backgroundColor: 'rgba(194, 65, 12, 0.2)',
                  }}
                />
                {leftTmText && (
                  <div
                    ref={axisLeftTimePillRef}
                    className="absolute top-0.5 h-[18px] rounded-[3px] flex items-center justify-center font-mono text-[9.5px] font-semibold text-white whitespace-nowrap"
                    style={{ left: leftTmX, width: leftTmW, backgroundColor: SELECTION_ACCENT }}
                  >
                    {leftTmText}
                  </div>
                )}
                {rightTmText && (
                  <div
                    ref={axisRightTimePillRef}
                    className="absolute top-0.5 h-[18px] rounded-[3px] flex items-center justify-center font-mono text-[9.5px] font-semibold text-white whitespace-nowrap"
                    style={{
                      left: rightTmX,
                      width: rightTmW,
                      backgroundColor: SELECTION_ACCENT,
                      display: hideRightTm ? 'none' : 'flex',
                    }}
                  >
                    {rightTmText}
                  </div>
                )}
              </div>
            )}
          </>
        );
      })()}

      {/* Live Placement Crosshair Pills Over Price & Time Scales */}
      {hoverIndicator && isInteractiveDrawingMode && activeTool !== 'eraser' && (() => {
        const { x, y, point } = hoverIndicator;
        const pxText = formatPrice(point.price, precision);
        const pxY = Math.max(2, Math.min(paneBox.height - 20, y - 9));
        const tmText = formatAxisTimestamp(point.time, timeframeSeconds);
        const tmW = Math.max(84, tmText.length * 5.8 + 14);
        const tmX = Math.max(2, Math.min(paneBox.width - tmW - 2, x - tmW / 2));
        const priceScaleLeft =
          paneBox.rightScaleWidth > 0 ? paneBox.leftOffset + paneBox.width : 0;
        const priceScaleWidth =
          paneBox.rightScaleWidth > 0 ? paneBox.rightScaleWidth : paneBox.leftOffset;

        return (
          <>
            {priceScaleWidth > 0 && (
              <div
                className="pointer-events-none absolute top-0 z-20"
                style={{ left: priceScaleLeft, width: priceScaleWidth, height: paneBox.height }}
              >
                <div
                  className="absolute left-0.5 right-0.5 h-[18px] rounded-[3px] flex items-center justify-center font-mono text-[10px] font-semibold text-white"
                  style={{ top: pxY, backgroundColor: '#14110f' }}
                >
                  {pxText}
                </div>
              </div>
            )}
            {paneBox.timeScaleHeight > 0 && tmText && (
              <div
                className="pointer-events-none absolute z-20"
                style={{
                  top: paneBox.height,
                  left: paneBox.leftOffset,
                  width: paneBox.width,
                  height: paneBox.timeScaleHeight,
                }}
              >
                <div
                  className="absolute top-0.5 h-[18px] rounded-[3px] flex items-center justify-center font-mono text-[9.5px] font-semibold text-white whitespace-nowrap"
                  style={{ left: tmX, width: tmW, backgroundColor: '#14110f' }}
                >
                  {tmText}
                </div>
              </div>
            )}
          </>
        );
      })()}

      {/* Touch Precision Crosshair Aim Loupe (prevents fingertip from hiding wicks) */}
      {hoverIndicator?.isTouch &&
        isInteractiveDrawingMode &&
        activeTool !== 'eraser' &&
        activeTool !== 'brush' && (() => {
          const badgeW = 148;
          const left = Math.max(
            6,
            Math.min(paneBox.width - badgeW - 6, paneBox.leftOffset + hoverIndicator.x - badgeW / 2)
          );
          const top = Math.max(6, hoverIndicator.y - 54);
          return (
            <div
              className="pointer-events-none absolute z-35 flex items-center gap-1.5 px-2 py-1 rounded-md border shadow-md text-[10px] font-mono-tabular"
              style={{
                left,
                top,
                width: badgeW,
                backgroundColor: 'var(--bg-panel)',
                borderColor: SELECTION_ACCENT,
                color: 'var(--text-primary)',
              }}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: SELECTION_ACCENT }}
              />
              <span className="font-semibold truncate">
                {formatPrice(hoverIndicator.point.price, precision)}
              </span>
              {magnetMode && (
                <span
                  className="ml-auto text-[9px] font-bold uppercase"
                  style={{ color: SELECTION_ACCENT }}
                >
                  Snap
                </span>
              )}
            </div>
          );
        })()}

      {/* Top Step Guidance Pill while placing tools */}
      {activeStepPrompt && (
        <div
          className="meridian-capsule absolute left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap"
          style={{
            top: floatingTopBar ? '112px' : '10px',
            color: 'var(--text-primary)',
            pointerEvents: activeTool === 'polyline' && draftPoints.length >= 2 ? 'auto' : 'none',
          }}
        >
          <span>{activeStepPrompt}</span>
          {activeTool === 'polyline' && draftPoints.length >= 2 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                commitPolylineDraft(draftPoints);
              }}
              className="meridian-btn-primary px-2.5 py-0.5 rounded-full text-[10px] font-semibold"
            >
              Finish
            </button>
          )}
        </div>
      )}

      {/* Compact Single-Row Frosted Floating Drawing Toolbar */}
      {selectedDrawing && onUpdateDrawing && activeTool === 'cursor' && (() => {
        const isPosition =
          selectedDrawing.tool === 'long-position' ||
          selectedDrawing.tool === 'short-position';
        const isAreaTool = AREA_LABEL_TOOLS.has(selectedDrawing.tool) && !isPosition;
        const isExtendable = EXTENDABLE_LINE_TOOLS.has(selectedDrawing.tool);
        const isLocked = Boolean(selectedDrawing.locked);
        const toolTitle = getDrawingToolLabel(selectedDrawing.tool);
        const activeStyle = selectedDrawing.lineStyle || 'solid';
        const activeWidth = Math.max(1, Math.min(4, Math.round(selectedDrawing.lineWidth || 2)));
        const activeFillColor = selectedDrawing.fillColor || selectedDrawing.color;
        const activeFillOpacity =
          typeof selectedDrawing.fillOpacity === 'number' ? selectedDrawing.fillOpacity : 0.14;
        const showFillBg = selectedDrawing.showBackground !== false;

        const updateSelectedStyle = (patch: Partial<DrawingObject>) => {
          onUpdateDrawing(selectedDrawing.id, patch);
          saveToolStyleDefault(selectedDrawing.tool, {
            color: patch.color,
            lineWidth: patch.lineWidth,
            lineStyle: patch.lineStyle,
            fillColor: patch.fillColor,
            fillOpacity: patch.fillOpacity,
            showBackground: patch.showBackground,
          });
        };

        const handleDuplicateSelected = () => {
          const offset = Math.max(timeframeSeconds * 4, 1);
          const cloneId = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          onAddDrawing({
            ...selectedDrawing,
            id: cloneId,
            locked: false,
            createdAt: Date.now(),
            points: selectedDrawing.points.map((pt) => ({
              time: pt.time + offset,
              price: pt.price,
            })),
          });
          justCreatedIdRef.current = cloneId;
          lastShapeInteractionRef.current = Date.now();
          setSelectedDrawingId(cloneId);
          setEditSubPopover(null);
        };

        return (
          <div
            ref={editToolbarRef}
            className="meridian-popover-enter absolute z-40 select-none"
            style={{
              ...(editToolbarPos
                ? { left: `${editToolbarPos.x}px`, top: `${editToolbarPos.y}px` }
                : compactMobile
                  ? { left: 8, right: 8, top: 52 }
                  : {
                      left: '50%',
                      top: floatingTopBar ? '112px' : '10px',
                      transform: 'translateX(-50%)',
                    }),
              maxWidth: compactMobile && !editToolbarPos ? 'none' : 'calc(100% - 16px)',
              opacity: isDraggingEdit ? 0 : 1,
              pointerEvents: isDraggingEdit ? 'none' : 'auto',
            }}
            onTouchStart={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Elevated Frosted Capsule Single-Row Bar */}
            <div
              className={`drawing-toolbar-rail meridian-floating-rail flex flex-wrap sm:flex-nowrap items-center min-h-10 px-1.5 py-1 sm:py-0 rounded-2xl sm:rounded-full text-xs gap-1 sm:overflow-x-auto no-scrollbar max-w-full ${compactMobile ? 'w-full' : ''}`}
              style={{ WebkitOverflowScrolling: 'touch' }}
            >
              {/* Grip Handle */}
              <div
                className="flex items-center justify-center w-6 h-7 rounded-full cursor-grab active:cursor-grabbing hover:bg-[var(--bg-surface-hover)] touch-none shrink-0"
                style={{ color: 'var(--text-muted)' }}
                onPointerDown={handleEditToolbarGripPointerDown}
                onPointerMove={handleEditToolbarGripPointerMove}
                onPointerUp={handleEditToolbarGripPointerUp}
                onPointerCancel={handleEditToolbarGripPointerUp}
                onDoubleClick={() => setEditToolbarPos(null)}
                title="Drag toolbar (Double-click to center)"
              >
                <TvGripDotsIcon className="w-3.5 h-4 opacity-80" />
              </div>

              {/* Stroke Color Swatch Button */}
              <button
                type="button"
                onClick={() =>
                  setEditSubPopover((v) => (v === 'color' ? null : 'color'))
                }
                className="meridian-pressable h-8 px-1.5 rounded-full flex items-center gap-1.5 transition-colors hover:bg-[var(--bg-surface-hover)] shrink-0"
                style={{
                  backgroundColor: editSubPopover === 'color' ? 'var(--accent-soft)' : 'transparent',
                }}
                title={`Stroke color (remembered for ${toolTitle})`}
                aria-label="Drawing stroke color"
              >
                <span
                  className="w-5 h-5 rounded-full border shadow-xs shrink-0"
                  style={{
                    backgroundColor: selectedDrawing.color,
                    borderColor:
                      isLightSwatchHex(selectedDrawing.color)
                        ? 'var(--border-strong)'
                        : 'rgba(255,255,255,0.65)',
                    boxShadow:
                      editSubPopover === 'color'
                        ? '0 0 0 2px var(--accent-primary)'
                        : '0 1px 3px rgba(28, 25, 23,0.18)',
                  }}
                />
              </button>

              {/* Fill / Background Swatch Button (for area tools) */}
              {isAreaTool && (
                <button
                  type="button"
                  onClick={() =>
                    setEditSubPopover((v) => (v === 'fill' ? null : 'fill'))
                  }
                  className="meridian-pressable h-8 px-1.5 rounded-full flex items-center gap-1 transition-colors hover:bg-[var(--bg-surface-hover)] shrink-0"
                  style={{
                    backgroundColor: editSubPopover === 'fill' ? 'var(--accent-soft)' : 'transparent',
                    color: showFillBg ? 'var(--text-primary)' : 'var(--text-muted)',
                  }}
                  title={`Fill & opacity (${toolTitle})`}
                  aria-label="Drawing fill color"
                >
                  <PaintBucket className="w-3.5 h-3.5 shrink-0" />
                  <span
                    className="w-3 h-3 rounded-full border shrink-0"
                    style={{
                      backgroundColor: showFillBg ? activeFillColor : 'transparent',
                      opacity: showFillBg ? Math.max(0.35, activeFillOpacity * 2) : 0.4,
                      borderColor: 'var(--border-strong)',
                    }}
                  />
                </button>
              )}

              {/* Visual Stroke Width & Line Style Pill */}
              <button
                type="button"
                onClick={() =>
                  setEditSubPopover((v) => (v === 'style' ? null : 'style'))
                }
                className="meridian-pressable h-8 px-2.5 rounded-full flex items-center gap-1.5 font-mono-tabular text-[11px] font-semibold transition-colors hover:bg-[var(--bg-surface-hover)] shrink-0"
                style={{
                  backgroundColor: editSubPopover === 'style' ? 'var(--accent-soft)' : 'transparent',
                  color: editSubPopover === 'style' ? 'var(--accent-primary)' : 'var(--text-primary)',
                }}
                title="Stroke width, line style & extensions"
                aria-label="Stroke width and line style"
              >
                <svg width="20" height="10" viewBox="0 0 20 10" aria-hidden="true">
                  <line
                    x1="1"
                    y1="5"
                    x2="19"
                    y2="5"
                    stroke="currentColor"
                    strokeWidth={activeWidth}
                    strokeLinecap="round"
                    strokeDasharray={
                      activeStyle === 'dashed'
                        ? '4 3'
                        : activeStyle === 'dotted'
                          ? '1.5 3'
                          : undefined
                    }
                  />
                </svg>
                <span>{activeWidth}px</span>
              </button>

              <span className="w-px h-4 shrink-0" style={{ backgroundColor: 'var(--border-color)' }} />

              {/* Tool Name / Label Pill */}
              <button
                type="button"
                onClick={() =>
                  setEditSubPopover((v) => {
                    if (v === 'name') return null;
                    setNameDraft(selectedDrawing.name ?? '');
                    return 'name';
                  })
                }
                className="meridian-pressable h-8 px-2.5 rounded-full flex items-center gap-1.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-surface-hover)] shrink-0 max-w-[120px]"
                style={{
                  backgroundColor:
                    editSubPopover === 'name' || selectedDrawing.name
                      ? 'var(--accent-soft)'
                      : 'transparent',
                  color:
                    editSubPopover === 'name' || selectedDrawing.name
                      ? 'var(--accent-primary)'
                      : 'var(--text-primary)',
                }}
                title={`Add or edit label for ${toolTitle}`}
                aria-label="Name drawing tool"
              >
                <Tag className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {selectedDrawing.name?.trim() || 'Label'}
                </span>
              </button>

              {/* Tool Templates Pill */}
              {(() => {
                void templateTick;
                const savedCount = getTemplatesForTool(selectedDrawing.tool).length;
                return (
                  <button
                    type="button"
                    onClick={() =>
                      setEditSubPopover((v) => {
                        if (v === 'templates') return null;
                        setTemplateNameDraft(
                          selectedDrawing.name?.trim() ||
                            selectedDrawing.text?.trim() ||
                            ''
                        );
                        setTemplateJustSaved(false);
                        return 'templates';
                      })
                    }
                    className="meridian-pressable h-8 px-2.5 rounded-full flex items-center gap-1.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-surface-hover)] shrink-0"
                    style={{
                      backgroundColor:
                        editSubPopover === 'templates'
                          ? 'var(--accent-soft)'
                          : 'transparent',
                      color:
                        editSubPopover === 'templates'
                          ? 'var(--accent-primary)'
                          : 'var(--text-primary)',
                    }}
                    title={`Save or apply ${toolTitle} templates`}
                    aria-label="Drawing templates"
                  >
                    <Bookmark className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden sm:inline">
                      {savedCount > 0 ? `Templates (${savedCount})` : 'Template'}
                    </span>
                  </button>
                );
              })()}

              {/* Full Tool Settings Modal Trigger */}
              <button
                type="button"
                onClick={() => {
                  setEditSubPopover(null);
                  setSettingsModalDrawingId(selectedDrawing.id);
                }}
                className="meridian-btn-icon w-8 h-8 shrink-0"
                title={`${toolTitle} settings (Double-click drawing)`}
                aria-label="Open tool settings"
              >
                <Settings className="w-4 h-4" />
              </button>

              <span className="w-px h-4 shrink-0" style={{ backgroundColor: 'var(--border-color)' }} />

              {/* Clone / Duplicate */}
              <button
                type="button"
                onClick={handleDuplicateSelected}
                className="meridian-btn-icon w-8 h-8 shrink-0"
                title="Clone drawing (Ctrl+D)"
                aria-label="Clone drawing"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>

              {/* Lock / Unlock */}
              <button
                type="button"
                onClick={() => {
                  onUpdateDrawing(selectedDrawing.id, { locked: !isLocked });
                  setEditSubPopover(null);
                }}
                className="meridian-btn-icon w-8 h-8 shrink-0"
                style={{
                  backgroundColor: isLocked ? 'var(--accent-soft)' : 'transparent',
                  color: isLocked ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
                title={isLocked ? 'Unlock drawing (Ctrl+L)' : 'Lock drawing position (Ctrl+L)'}
                aria-label={isLocked ? 'Unlock drawing' : 'Lock drawing position'}
                aria-pressed={isLocked}
              >
                {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              </button>

              {/* 1-Tap Alert from Drawing Level */}
              {onCreateAlert &&
                (selectedDrawing.tool === 'hline' ||
                  selectedDrawing.tool === 'hray' ||
                  selectedDrawing.tool === 'cross-line' ||
                  selectedDrawing.tool === 'trendline' ||
                  selectedDrawing.tool === 'extended-line' ||
                  selectedDrawing.tool === 'info-line' ||
                  selectedDrawing.tool === 'arrow' ||
                  selectedDrawing.tool === 'long-position' ||
                  selectedDrawing.tool === 'short-position') && (
                  <button
                    type="button"
                    onClick={() => {
                      const pts = selectedDrawing.points;
                      let targetPrice = pts[0]?.price || 0;
                      if (
                        (selectedDrawing.tool === 'trendline' ||
                          selectedDrawing.tool === 'extended-line' ||
                          selectedDrawing.tool === 'info-line' ||
                          selectedDrawing.tool === 'arrow') &&
                        pts.length >= 2 &&
                        bars.length > 0
                      ) {
                        const dt = pts[1].time - pts[0].time;
                        const lastT = bars[bars.length - 1].time;
                        if (Math.abs(dt) > 0) {
                          const slope = (pts[1].price - pts[0].price) / dt;
                          targetPrice = pts[0].price + slope * (lastT - pts[0].time);
                        } else {
                          targetPrice = pts[1].price;
                        }
                      }
                      if (!Number.isFinite(targetPrice) || targetPrice <= 0) return;
                      const roundedPrice = Number(targetPrice.toFixed(precision));
                      const livePx = getLatestMarketPrice ? getLatestMarketPrice() : latestMarketPrice;
                      const cond =
                        livePx > 0 && roundedPrice < livePx ? 'below' : 'above';
                      const toolLabel =
                        selectedDrawing.tool === 'trendline'
                          ? 'Trendline projection'
                          : selectedDrawing.tool === 'hline' ||
                              selectedDrawing.tool === 'hray' ||
                              selectedDrawing.tool === 'cross-line'
                            ? 'Key level'
                            : 'Setup entry';
                      onCreateAlert(
                        symbol,
                        cond,
                        roundedPrice,
                        selectedDrawing.text || toolLabel
                      );
                      setEditSubPopover(null);
                    }}
                    className="meridian-btn-icon w-8 h-8 shrink-0"
                    style={{ color: 'var(--accent-primary)' }}
                    title="Create price alert from drawing"
                    aria-label="Create price alert from drawing"
                  >
                    <Bell className="w-3.5 h-3.5" />
                  </button>
                )}

              {/* Position Risk Quick Popover (Long / Short Position) */}
              {isPosition && (
                <button
                  type="button"
                  onClick={() =>
                    setEditSubPopover((v) => (v === 'settings' ? null : 'settings'))
                  }
                  className="meridian-pressable h-8 px-2.5 rounded-full flex items-center gap-1 text-[11px] font-semibold hover:bg-[var(--bg-surface-hover)] shrink-0"
                  style={{
                    backgroundColor: editSubPopover === 'settings' ? 'var(--accent-soft)' : 'transparent',
                    color: editSubPopover === 'settings' ? 'var(--accent-primary)' : 'var(--text-primary)',
                  }}
                  title="Position size & risk calculator"
                >
                  R:R
                </button>
              )}

              {/* Quick Text Edit for Text / Note / Callout */}
              {(selectedDrawing.tool === 'text' ||
                selectedDrawing.tool === 'note' ||
                selectedDrawing.tool === 'callout') &&
                onEditDrawingText && (
                  <button
                    type="button"
                    onClick={() => onEditDrawingText(selectedDrawing)}
                    className="meridian-btn-icon w-8 h-8 shrink-0"
                    title="Edit annotation text"
                    aria-label="Edit annotation text"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                )}

              {/* Delete */}
              <button
                type="button"
                onClick={() => {
                  onRemoveDrawing(selectedDrawing.id);
                  setSelectedDrawingId(null);
                  setEditSubPopover(null);
                }}
                className="meridian-btn-icon drawing-delete-btn !w-auto w-auto h-9 sm:h-8 px-2 sm:px-2.5 gap-1 shrink-0 hover:!bg-[var(--bearish-soft)]"
                style={{ color: 'var(--bearish)' }}
                title="Delete drawing (Del)"
                aria-label="Delete drawing"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="text-[11px] font-semibold">Delete</span>
              </button>

              {/* Deselect */}
              <button
                type="button"
                onClick={() => {
                  setSelectedDrawingId(null);
                  setEditSubPopover(null);
                }}
                className="meridian-btn-icon w-7 h-7 shrink-0"
                style={{ color: 'var(--text-muted)' }}
                title="Deselect (Esc)"
                aria-label="Deselect drawing"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Compact Sub-Popover: Save & Apply Drawing Templates */}
            {editSubPopover === 'templates' && (() => {
              void templateTick;
              const toolTemplates: DrawingTemplate[] = getTemplatesForTool(
                selectedDrawing.tool
              );
              const handleSaveQuickTemplate = () => {
                const clean = templateNameDraft.trim();
                if (!clean) return;
                saveDrawingTemplate(clean, selectedDrawing);
                setTemplateNameDraft('');
                setTemplateJustSaved(true);
                window.setTimeout(() => setTemplateJustSaved(false), 1600);
              };
              return (
                <div
                  className="meridian-popover-enter meridian-floating-rail relative z-50 mt-2 p-3 rounded-2xl border flex flex-col gap-2.5 w-72 max-w-[calc(100vw-24px)] text-xs select-text"
                  style={{
                    borderColor: 'var(--border-color)',
                    userSelect: 'text',
                    WebkitUserSelect: 'text',
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[11px] font-semibold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {toolTitle} Templates
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditSubPopover(null)}
                      className="meridian-btn-icon w-6 h-6"
                      aria-label="Close templates popover"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Save current drawing (including text/label & style) as template */}
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      autoFocus
                      autoComplete="off"
                      maxLength={60}
                      value={templateNameDraft}
                      onChange={(e) => setTemplateNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveQuickTemplate();
                        } else if (e.key === 'Escape') {
                          setEditSubPopover(null);
                        }
                      }}
                      placeholder="Save as template..."
                      className="h-8 px-2.5 rounded-xl border text-xs flex-1 min-w-0 focus:outline-none focus:border-[var(--accent-primary)] select-text"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-color)',
                        color: 'var(--text-primary)',
                        userSelect: 'text',
                        WebkitUserSelect: 'text',
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleSaveQuickTemplate}
                      disabled={!templateNameDraft.trim()}
                      className="meridian-btn-primary h-8 px-3 rounded-full text-[11px] font-semibold shrink-0 disabled:opacity-40 flex items-center gap-1"
                    >
                      {templateJustSaved ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Saved</span>
                        </>
                      ) : (
                        <span>Save</span>
                      )}
                    </button>
                  </div>

                  {/* Saved Templates List */}
                  <div
                    className="divide-y border rounded-xl max-h-48 overflow-y-auto overflow-hidden"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    {toolTemplates.length === 0 ? (
                      <div
                        className="py-4 px-3 text-center text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        No saved {toolTitle.toLowerCase()} templates yet. Saves color, line style, extensions &amp; text.
                      </div>
                    ) : (
                      toolTemplates.map((tpl) => {
                        const savedLabel =
                          tpl.style.name?.trim() || tpl.style.text?.trim() || '';
                        return (
                          <div
                            key={tpl.id}
                            className="flex items-center justify-between gap-1.5 px-2.5 py-2 hover:bg-[var(--bg-surface-hover)] transition-colors"
                            style={{ borderColor: 'var(--border-color)' }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateDrawing(
                                  selectedDrawing.id,
                                  extractDrawingTemplatePatch(tpl)
                                );
                                setEditSubPopover(null);
                              }}
                              className="flex items-center gap-2 min-w-0 flex-1 text-left"
                            >
                              <span
                                className="w-3 h-3 rounded-full border shrink-0"
                                style={{
                                  backgroundColor: tpl.style.color,
                                  borderColor: isLightSwatchHex(tpl.style.color)
                                    ? 'var(--border-strong)'
                                    : 'transparent',
                                }}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold text-[11.5px] truncate">
                                  {tpl.name}
                                </div>
                                <div
                                  className="text-[10px] truncate"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {savedLabel
                                    ? `"${savedLabel}" · ${tpl.style.lineStyle || 'solid'} ${tpl.style.lineWidth}px`
                                    : `${tpl.style.lineStyle || 'solid'} · ${tpl.style.lineWidth}px`}
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteDrawingTemplate(tpl.id)}
                              className="meridian-btn-icon w-6 h-6 shrink-0 hover:!text-[var(--bearish)]"
                              title={`Delete ${tpl.name}`}
                              aria-label={`Delete ${tpl.name}`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Compact Sub-Popover: Name / Label Any Drawn Tool */}
            {editSubPopover === 'name' && (
              <div
                className="meridian-popover-enter meridian-floating-rail relative z-50 mt-2 p-3.5 rounded-2xl border flex flex-col gap-3 w-72 max-w-[calc(100vw-24px)] text-xs select-text"
                style={{
                  borderColor: 'var(--border-color)',
                  userSelect: 'text',
                  WebkitUserSelect: 'text',
                }}
                onMouseDown={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Label · {toolTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditSubPopover(null)}
                    className="meridian-btn-icon w-6 h-6"
                    aria-label="Close label editor"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    autoComplete="off"
                    enterKeyHint="done"
                    maxLength={80}
                    value={nameDraft}
                    onChange={(e) => {
                      const nextVal = e.target.value.slice(0, 80);
                      setNameDraft(nextVal);
                      onUpdateDrawing(selectedDrawing.id, {
                        name: nextVal,
                        showLabel: selectedDrawing.showLabel ?? true,
                      });
                    }}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter' || e.key === 'Escape') {
                        const clean = nameDraft.trim().slice(0, 80);
                        onUpdateDrawing(selectedDrawing.id, {
                          name: clean,
                          showLabel: selectedDrawing.showLabel ?? true,
                        });
                        setEditSubPopover(null);
                      }
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    placeholder="e.g. Key Resistance"
                    className="h-8 px-2.5 rounded-xl border text-xs flex-1 min-w-0 focus:outline-none focus:border-[var(--accent-primary)] select-text"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-primary)',
                      userSelect: 'text',
                      WebkitUserSelect: 'text',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = nameDraft.trim().slice(0, 80);
                      onUpdateDrawing(selectedDrawing.id, {
                        name: clean,
                        showLabel: selectedDrawing.showLabel ?? true,
                      });
                      setEditSubPopover(null);
                    }}
                    className="meridian-btn-primary h-8 px-3 rounded-full text-[11px] font-semibold shrink-0"
                  >
                    Save
                  </button>
                </div>

                <div className="pt-2 border-t" style={{ borderColor: 'var(--border-color)' }}>
                  <LabelPlacementPicker
                    tool={selectedDrawing.tool}
                    value={selectedDrawing.labelPosition}
                    defaultPosition={getDefaultLabelPosition(selectedDrawing.tool)}
                    color={selectedDrawing.color}
                    labelText={nameDraft.trim() || selectedDrawing.text?.trim() || toolTitle}
                    fontSize={
                      selectedDrawing.fontSize ||
                      (selectedDrawing.tool === 'text' ||
                      selectedDrawing.tool === 'note' ||
                      selectedDrawing.tool === 'callout'
                        ? 14
                        : 12)
                    }
                    showLabel={selectedDrawing.showLabel !== false}
                    priceText={
                      selectedDrawing.showPrice && selectedDrawing.points[0]
                        ? formatPrice(selectedDrawing.points[0].price, precision)
                        : undefined
                    }
                    variant="compact"
                    onChange={(pos) =>
                      onUpdateDrawing(selectedDrawing.id, {
                        labelPosition: pos,
                        showLabel: true,
                      })
                    }
                    onChangeFontSize={(sz) =>
                      onUpdateDrawing(selectedDrawing.id, { fontSize: sz })
                    }
                    onResetAuto={() =>
                      onUpdateDrawing(selectedDrawing.id, { labelPosition: undefined })
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDrawing(selectedDrawing.id, {
                        showLabel: !(selectedDrawing.showLabel !== false),
                      })
                    }
                    className="meridian-pressable h-7 px-2.5 rounded-full border text-[10.5px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                    style={{
                      backgroundColor:
                        selectedDrawing.showLabel !== false
                          ? 'var(--accent-soft)'
                          : 'var(--bg-surface)',
                      borderColor:
                        selectedDrawing.showLabel !== false
                          ? 'var(--accent-primary)'
                          : 'var(--border-color)',
                      color:
                        selectedDrawing.showLabel !== false
                          ? 'var(--accent-primary)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{
                        backgroundColor:
                          selectedDrawing.showLabel !== false
                            ? 'var(--accent-primary)'
                            : 'var(--text-muted)',
                      }}
                    />
                    Show Label
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDrawing(selectedDrawing.id, {
                        showPrice: !selectedDrawing.showPrice,
                      })
                    }
                    className="meridian-pressable h-7 px-2.5 rounded-full border text-[10.5px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                    style={{
                      backgroundColor: selectedDrawing.showPrice
                        ? 'var(--accent-soft)'
                        : 'var(--bg-surface)',
                      borderColor: selectedDrawing.showPrice
                        ? 'var(--accent-primary)'
                        : 'var(--border-color)',
                      color: selectedDrawing.showPrice
                        ? 'var(--accent-primary)'
                        : 'var(--text-secondary)',
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{
                        backgroundColor: selectedDrawing.showPrice
                          ? 'var(--accent-primary)'
                          : 'var(--text-muted)',
                      }}
                    />
                    Show Price
                  </button>
                </div>
              </div>
            )}

            {/* Compact Sub-Popover: Stroke Color (Persistent per Tool) */}
            {editSubPopover === 'color' && (
              <div
                className="meridian-popover-enter mt-2 p-3 rounded-2xl border flex flex-col gap-2.5 w-60"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-popover)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    {toolTitle} Color
                  </span>
                  <span className="text-[10px] font-mono-tabular uppercase" style={{ color: 'var(--text-muted)' }}>
                    {selectedDrawing.color}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {QUICK_EDIT_COLORS.map((c) => {
                    const active = selectedDrawing.color.toLowerCase() === c.toLowerCase();
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => updateSelectedStyle({ color: c })}
                        className="w-7 h-7 rounded-full border flex items-center justify-center transition-transform hover:scale-105 active:scale-95"
                        style={{
                          backgroundColor: c,
                          borderColor: active
                            ? 'var(--accent-primary)'
                            : isLightSwatchHex(c)
                              ? 'var(--border-strong)'
                              : 'rgba(255,255,255,0.2)',
                          boxShadow: active ? '0 0 0 2px var(--accent-soft)' : 'none',
                        }}
                        title={c}
                        aria-label={`Color ${c}`}
                      >
                        {active && (
                          <Check
                            className="w-3.5 h-3.5"
                            style={{ color: isLightSwatchHex(c) ? '#1c1917' : '#ffffff' }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-2 pt-1.5 border-t" style={{ borderColor: 'var(--border-color)' }}>
                  <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Saved for future {toolTitle}s
                  </span>
                  <label
                    className="relative h-7 px-2.5 rounded-full border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer overflow-hidden hover:bg-[var(--bg-surface-hover)] shrink-0"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                    title="Pick custom color"
                  >
                    <span
                      className="w-3 h-3 rounded-full border"
                      style={{
                        backgroundColor: selectedDrawing.color,
                        borderColor: 'var(--border-strong)',
                      }}
                    />
                    <span>Custom</span>
                    <input
                      type="color"
                      value={selectedDrawing.color}
                      onInput={(e) =>
                        updateSelectedStyle({ color: (e.target as HTMLInputElement).value })
                      }
                      onChange={(e) => updateSelectedStyle({ color: e.target.value })}
                      className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                      aria-label="Custom stroke color"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Compact Sub-Popover: Fill & Opacity (Area Shapes) */}
            {editSubPopover === 'fill' && isAreaTool && (
              <div
                className="meridian-popover-enter mt-2 p-3 rounded-2xl border flex flex-col gap-2.5 w-60"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-popover)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-[11px] font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showFillBg}
                      onChange={(e) =>
                        updateSelectedStyle({ showBackground: e.target.checked })
                      }
                      className="accent-[var(--accent-primary)]"
                    />
                    <span>Fill Background</span>
                  </label>
                  <span className="text-[10px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
                    {Math.round(activeFillOpacity * 100)}%
                  </span>
                </div>
                <div className={`grid grid-cols-6 gap-1.5 ${!showFillBg ? 'opacity-45 pointer-events-none' : ''}`}>
                  {QUICK_EDIT_COLORS.map((c) => {
                    const active = activeFillColor.toLowerCase() === c.toLowerCase();
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => updateSelectedStyle({ fillColor: c, showBackground: true })}
                        className="w-7 h-7 rounded-full border flex items-center justify-center transition-transform hover:scale-105 active:scale-95"
                        style={{
                          backgroundColor: c,
                          borderColor: active
                            ? 'var(--accent-primary)'
                            : isLightSwatchHex(c)
                              ? 'var(--border-strong)'
                              : 'rgba(255,255,255,0.2)',
                          boxShadow: active ? '0 0 0 2px var(--accent-soft)' : 'none',
                        }}
                        aria-label={`Fill color ${c}`}
                      >
                        {active && (
                          <Check
                            className="w-3.5 h-3.5"
                            style={{ color: isLightSwatchHex(c) ? '#1c1917' : '#ffffff' }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-2 pt-1 border-t" style={{ borderColor: 'var(--border-color)' }}>
                  <span className="text-[10.5px]" style={{ color: 'var(--text-secondary)' }}>
                    Opacity
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={65}
                    step={5}
                    value={Math.round(activeFillOpacity * 100)}
                    disabled={!showFillBg}
                    onChange={(e) =>
                      updateSelectedStyle({ fillOpacity: Number(e.target.value) / 100 })
                    }
                    className="flex-1 accent-[var(--accent-primary)] cursor-pointer"
                    aria-label="Fill opacity"
                  />
                </div>
              </div>
            )}

            {/* Compact Sub-Popover: Visual Line Width, Style & Extensions */}
            {editSubPopover === 'style' && (
              <div
                className="meridian-popover-enter mt-2 p-3 rounded-2xl border flex flex-col gap-2.5 w-60"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-popover)',
                }}
              >
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Thickness
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[1, 2, 3, 4].map((w) => {
                      const active = activeWidth === w;
                      return (
                        <button
                          key={w}
                          type="button"
                          onClick={() => updateSelectedStyle({ lineWidth: w })}
                          className="meridian-pressable h-8 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                            borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                            color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                          }}
                          title={`${w}px stroke`}
                        >
                          <span
                            className="w-5 rounded-full"
                            style={{ height: `${w}px`, backgroundColor: 'currentColor' }}
                          />
                          <span className="text-[9px] font-mono-tabular leading-none opacity-80">{w}px</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                    Line style
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'solid', label: 'Solid', dash: undefined },
                        { id: 'dashed', label: 'Dashed', dash: '5 3' },
                        { id: 'dotted', label: 'Dotted', dash: '1.5 3' },
                      ] as const
                    ).map((s) => {
                      const active = activeStyle === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => updateSelectedStyle({ lineStyle: s.id })}
                          className="meridian-pressable h-8 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                            borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                            color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                          }}
                          title={s.label}
                        >
                          <svg width="26" height="6" viewBox="0 0 26 6" aria-hidden="true">
                            <line
                              x1="1"
                              y1="3"
                              x2="25"
                              y2="3"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeDasharray={s.dash}
                            />
                          </svg>
                          <span className="text-[9.5px] font-medium leading-none">{s.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {isExtendable && (
                  <div
                    className="grid grid-cols-2 gap-1.5 pt-2 border-t"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDrawing(selectedDrawing.id, {
                          extendLeft: !selectedDrawing.extendLeft,
                        })
                      }
                      className="meridian-pressable h-7 rounded-lg border text-[10.5px] font-medium transition-colors"
                      style={{
                        backgroundColor: selectedDrawing.extendLeft
                          ? 'var(--accent-soft)'
                          : 'var(--bg-surface)',
                        borderColor: selectedDrawing.extendLeft
                          ? 'var(--accent-primary)'
                          : 'var(--border-color)',
                        color: selectedDrawing.extendLeft
                          ? 'var(--accent-primary)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      ← Extend Left
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateDrawing(selectedDrawing.id, {
                          extendRight: !selectedDrawing.extendRight,
                        })
                      }
                      className="meridian-pressable h-7 rounded-lg border text-[10.5px] font-medium transition-colors"
                      style={{
                        backgroundColor: selectedDrawing.extendRight
                          ? 'var(--accent-soft)'
                          : 'var(--bg-surface)',
                        borderColor: selectedDrawing.extendRight
                          ? 'var(--accent-primary)'
                          : 'var(--border-color)',
                        color: selectedDrawing.extendRight
                          ? 'var(--accent-primary)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      Extend Right →
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Compact Sub-Popover: Position Risk & Paper Order */}
            {editSubPopover === 'settings' && isPosition && (() => {
              const p0 = selectedDrawing.points[0]?.price || 0;
              const p1 = selectedDrawing.points[1]?.price || 0;
              const p2 = selectedDrawing.points[2]?.price || 0;
              const riskUnit = Math.abs(p0 - p2);
              const rewardUnit = Math.abs(p1 - p0);
              const acct = selectedDrawing.accountSize || 10000;
              const rp = selectedDrawing.riskPercent || 1;
              const riskUsd = (acct * rp) / 100;
              const qty = riskUnit > 0 ? riskUsd / riskUnit : 0;
              const notional = qty * p0;
              const rr = riskUnit > 0 ? rewardUnit / riskUnit : 0;
              return (
                <div
                  className="meridian-popover-enter mt-2 p-3 rounded-2xl border flex flex-col gap-2.5 w-64 text-[11px]"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--border-color)',
                    boxShadow: 'var(--shadow-popover)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex flex-col gap-1 flex-1" style={{ color: 'var(--text-secondary)' }}>
                      <span>Account $</span>
                      <input
                        type="number"
                        min={10}
                        step={100}
                        value={acct}
                        onChange={(e) =>
                          onUpdateDrawing(selectedDrawing.id, {
                            accountSize: Math.max(10, Number(e.target.value) || 0),
                          })
                        }
                        className="h-8 px-2.5 rounded-xl border font-mono-tabular text-xs w-full"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-color)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-1 w-22" style={{ color: 'var(--text-secondary)' }}>
                      <span>Risk %</span>
                      <input
                        type="number"
                        min={0.1}
                        max={100}
                        step={0.1}
                        value={rp}
                        onChange={(e) =>
                          onUpdateDrawing(selectedDrawing.id, {
                            riskPercent: Math.max(0.1, Number(e.target.value) || 0),
                          })
                        }
                        className="h-8 px-2.5 rounded-xl border font-mono-tabular text-xs w-full"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-color)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </label>
                  </div>
                  <div className="flex items-center justify-between font-mono-tabular text-[11px]">
                    <span style={{ color: 'var(--text-secondary)' }}>
                      R:R <strong style={{ color: 'var(--accent-primary)' }}>{rr.toFixed(2)}</strong>
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Qty <strong>{qty < 1 ? qty.toFixed(4) : qty.toFixed(2)}</strong> ($
                      {notional.toFixed(0)})
                    </span>
                  </div>
                  {onExecutePositionDrawing && (
                    <button
                      type="button"
                      onClick={() => {
                        const isLong = selectedDrawing.tool === 'long-position';
                        const orderNotional =
                          Number.isFinite(notional) && notional >= 10
                            ? Math.round(notional)
                            : 1000;
                        onExecutePositionDrawing(
                          isLong ? 'long' : 'short',
                          p0,
                          p1,
                          p2,
                          orderNotional
                        );
                        setEditSubPopover(null);
                      }}
                      className="meridian-pressable h-8 w-full rounded-full font-semibold text-white"
                      style={{
                        backgroundColor:
                          selectedDrawing.tool === 'long-position'
                            ? 'var(--bullish)'
                            : 'var(--bearish)',
                      }}
                    >
                      Place Paper {selectedDrawing.tool === 'long-position' ? 'Long' : 'Short'} Order
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        );
      })()}

      {/* Full TradingView-Style Drawing Settings Modal (Portal to document.body) */}
      {settingsModalDrawingId && onUpdateDrawing && typeof document !== 'undefined' && (() => {
        const targetDrawing = drawings.find((dr) => dr.id === settingsModalDrawingId);
        if (!targetDrawing) return null;
        return createPortal(
          <DrawingSettingsModal
            drawing={targetDrawing}
            precision={precision}
            onUpdate={onUpdateDrawing}
            onDuplicate={(orig) => {
              const offset = Math.max(timeframeSeconds * 4, 1);
              const cloneId = `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              onAddDrawing({
                ...orig,
                id: cloneId,
                locked: false,
                createdAt: Date.now(),
                points: orig.points.map((pt) => ({
                  time: pt.time + offset,
                  price: pt.price,
                })),
              });
              setSelectedDrawingId(cloneId);
            }}
            onRemove={(id) => {
              onRemoveDrawing(id);
              if (selectedDrawingId === id) setSelectedDrawingId(null);
            }}
            onClose={() => setSettingsModalDrawingId(null)}
          />,
          document.body
        );
      })()}

      {/* Magnifier lens while adjusting drawing edge points */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={magnifierWrapRef}
            className="pointer-events-none fixed z-[130]"
            style={{ display: 'none', left: 0, top: 0, width: 116 }}
            aria-hidden="true"
          >
            <div
              className="rounded-full overflow-hidden"
              style={{
                width: 116,
                height: 116,
                border: '2px solid var(--accent-primary)',
                backgroundColor: 'var(--bg-panel)',
                boxShadow: 'var(--shadow-popover)',
              }}
            >
              <canvas
                ref={magnifierCanvasRef}
                width={232}
                height={232}
                style={{ width: 116, height: 116, display: 'block' }}
              />
            </div>
            <div
              ref={magnifierPriceRef}
              className="mt-1 mx-auto w-fit px-2 py-0.5 rounded-full text-[10px] font-mono-tabular font-semibold"
              style={{
                backgroundColor: 'var(--bg-panel)',
                border: '1px solid var(--border-color)',
                color: 'var(--text-primary)',
              }}
            />
          </div>,
          document.body
        )}
    </>
  );
};

export const DrawingLayer = React.memo(DrawingLayerInner);
