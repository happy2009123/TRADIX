import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Lock,
  Magnet,
  Palette,
  RotateCcw,
  Trash2,
  Type,
  Unlock,
  X,
} from 'lucide-react';
import { DrawingObject } from '../types/market';
import { getDrawingToolLabel } from '../data/drawingTools';
import { formatPrice } from '../data/instruments';
import {
  deleteDrawingTemplate,
  DrawingTemplate,
  extractDrawingTemplatePatch,
  getTemplatesForTool,
  onDrawingTemplatesChange,
  saveDrawingTemplate,
} from '../utils/drawingTemplates';
import { LabelPlacementPicker } from './LabelPlacementPicker';
import { TvTrendAngleIcon } from './TradingViewIcons';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

interface DrawingSettingsModalProps {
  drawing: DrawingObject;
  precision: number;
  onUpdate: (id: string, patch: Partial<DrawingObject>) => void;
  onDuplicate?: (drawing: DrawingObject) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
  snapMode?: 'off' | 'weak' | 'strong';
  angleSnap?: boolean;
  onSetSnapMode?: (mode: 'off' | 'weak' | 'strong') => void;
  onToggleAngleSnap?: () => void;
}

const STROKE_SWATCHES = [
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

const AREA_TOOLS = new Set<DrawingObject['tool']>([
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

const EXTENDABLE_TOOLS = new Set<DrawingObject['tool']>([
  'trendline',
  'ray',
  'info-line',
  'extended-line',
  'trend-angle',
  'channel',
  'arrow',
]);

const TEXT_BODY_TOOLS = new Set<DrawingObject['tool']>(['text', 'note', 'callout']);

function isLightHex(hex: string): boolean {
  const c = hex.replace('#', '');
  if (c.length !== 6) return false;
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 180;
}

function toLocalDateTimeInput(unixSec: number): string {
  if (!Number.isFinite(unixSec) || unixSec <= 0) return '';
  const d = new Date(unixSec * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface SwitchRowProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}

const SwitchRow: React.FC<SwitchRowProps> = ({ checked, onChange, label, description }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-xl border text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-panel)' }}
  >
    <div className="min-w-0">
      <div className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
        {label}
      </div>
      {description && (
        <div className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
          {description}
        </div>
      )}
    </div>
    <span
      className="relative inline-flex items-center w-9 h-5 rounded-full shrink-0 transition-colors"
      style={{ backgroundColor: checked ? 'var(--accent-primary)' : 'var(--border-strong)' }}
    >
      <span
        className="w-3.5 h-3.5 rounded-full bg-white shadow-xs transition-transform"
        style={{
          transform: checked ? 'translateX(19px)' : 'translateX(3px)',
          transitionDuration: '160ms',
          transitionTimingFunction: 'var(--ease-out-ui)',
        }}
      />
    </span>
  </button>
);

export const DrawingSettingsModal: React.FC<DrawingSettingsModalProps> = ({
  drawing,
  precision,
  onUpdate,
  onDuplicate,
  onRemove,
  onClose,
  snapMode = 'off',
  angleSnap = false,
  onSetSnapMode,
  onToggleAngleSnap,
}) => {
  const initialSnapshotRef = useRef<DrawingObject>({
    ...drawing,
    points: drawing.points.map((pt) => ({ ...pt })),
  });
  const mountedAtRef = useRef<number>(Date.now());
  const swipe = useSwipeDownToClose({ onClose });
  const [tab, setTab] = useState<'style' | 'text' | 'coordinates' | 'visibility'>('style');

  const toolLabel = getDrawingToolLabel(drawing.tool);
  const isPosition = drawing.tool === 'long-position' || drawing.tool === 'short-position';
  const isAreaTool = AREA_TOOLS.has(drawing.tool);
  const isExtendable = EXTENDABLE_TOOLS.has(drawing.tool);
  const hasTextBody = TEXT_BODY_TOOLS.has(drawing.tool);
  const priceStep = Number((10 ** -Math.max(0, Math.min(8, precision))).toFixed(precision));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onUpdate(drawing.id, initialSnapshotRef.current);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawing.id, onClose, onUpdate]);

  const handleCancel = () => {
    onUpdate(drawing.id, initialSnapshotRef.current);
    onClose();
  };

  const handleResetStyle = () => {
    onUpdate(drawing.id, {
      color: '#c2410c',
      lineWidth: 2,
      lineStyle: 'solid',
      fillColor: undefined,
      fillOpacity: 0.14,
      showBackground: true,
      extendLeft: false,
      extendRight: false,
      fontSize: 12,
      labelPosition: undefined,
      showLabel: true,
      showPrice: false,
    });
  };

  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [justSavedTpl, setJustSavedTpl] = useState(false);
  const [toolTemplates, setToolTemplates] = useState<DrawingTemplate[]>(() =>
    getTemplatesForTool(drawing.tool)
  );
  const templatesPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setToolTemplates(getTemplatesForTool(drawing.tool));
    return onDrawingTemplatesChange(() => {
      setToolTemplates(getTemplatesForTool(drawing.tool));
    });
  }, [drawing.tool]);

  useEffect(() => {
    if (!templatesOpen) return;
    const onOutside = (ev: MouseEvent) => {
      if (
        templatesPopoverRef.current &&
        !templatesPopoverRef.current.contains(ev.target as Node)
      ) {
        setTemplatesOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [templatesOpen]);

  const handleSaveTemplate = () => {
    const clean = templateName.trim();
    if (!clean) return;
    saveDrawingTemplate(clean, drawing);
    setTemplateName('');
    setJustSavedTpl(true);
    window.setTimeout(() => setJustSavedTpl(false), 1600);
  };

  const handleApplyTemplate = (tpl: DrawingTemplate) => {
    onUpdate(drawing.id, extractDrawingTemplatePatch(tpl));
    setTemplatesOpen(false);
  };

  const fillOpacity = typeof drawing.fillOpacity === 'number' ? drawing.fillOpacity : 0.14;
  const fillOpacityPct = Math.round(fillOpacity * 100);
  const activeFillColor = drawing.fillColor || drawing.color;
  const activeStyle = drawing.lineStyle || 'solid';
  const activeWidth = Math.max(1, Math.min(4, Math.round(drawing.lineWidth || 2)));
  const previewDash =
    activeStyle === 'dashed' ? '6 4' : activeStyle === 'dotted' ? '2 4' : undefined;

  const navTabs = [
    { id: 'style', label: 'Style', Icon: Palette },
    { id: 'text', label: 'Text & Label', Icon: Type },
    { id: 'coordinates', label: 'Coordinates', Icon: Crosshair },
    { id: 'visibility', label: 'Visibility', Icon: Eye },
  ] as const;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5 select-text"
      style={{
        backgroundColor: 'var(--backdrop-scrim)',
        userSelect: 'text',
        WebkitUserSelect: 'text',
      }}
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && Date.now() - mountedAtRef.current > 260) {
          onClose();
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label={`${toolLabel} settings`}
    >
      <div
        ref={swipe.panelRef}
        className="meridian-modal-enter w-full max-w-[680px] h-[min(85dvh,600px)] rounded-2xl border flex flex-col overflow-hidden select-text"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-modal)',
          color: 'var(--text-primary)',
          userSelect: 'text',
          WebkitUserSelect: 'text',
        }}
      >
        {/* Header */}
        <div
          {...swipe.swipeHandlers}
          className="flex items-center justify-between px-5 py-3.5 border-b shrink-0 touch-none cursor-grab active:cursor-grabbing select-none"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div className="min-w-0 flex items-center gap-3">
            <span
              className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 shadow-xs"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-color)',
              }}
            >
              <span
                className="w-4 h-4 rounded-full border"
                style={{
                  backgroundColor: drawing.color,
                  borderColor: isLightHex(drawing.color)
                    ? 'var(--border-strong)'
                    : 'rgba(255,255,255,0.45)',
                }}
              />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight truncate">
                {drawing.name?.trim() || toolLabel}
              </h2>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                {toolLabel} · {drawing.symbol} · Live preview
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="meridian-btn-icon w-8 h-8 shrink-0"
            aria-label="Close drawing settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2-Column Body: Sidebar Rail + Content */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          <nav
            className="md:w-44 shrink-0 border-b md:border-b-0 md:border-r p-2.5 flex md:flex-col gap-1 overflow-x-auto no-scrollbar"
            style={{
              borderColor: 'var(--border-color)',
              backgroundColor: 'var(--bg-sidebar)',
            }}
            aria-label="Drawing settings sections"
          >
            {navTabs.map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`meridian-pressable h-9 px-3 rounded-xl text-xs font-medium flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left ${
                    active
                      ? 'meridian-pill-active font-semibold'
                      : 'hover:bg-[var(--bg-surface-hover)]'
                  }`}
                  style={!active ? { color: 'var(--text-secondary)' } : undefined}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Main Content */}
          <div className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-5 flex flex-col gap-4 text-xs">
            {/* Live Visual Preview Card */}
            {tab === 'style' && (
              <div
                className="rounded-xl border overflow-hidden shrink-0"
                style={{
                  borderColor: 'var(--border-color)',
                  backgroundColor: 'var(--bg-chart)',
                }}
              >
                <svg viewBox="0 0 360 82" className="w-full h-20 block" aria-hidden="true">
                  {[22, 42, 62].map((y) => (
                    <line
                      key={y}
                      x1="0"
                      x2="360"
                      y1={y}
                      y2={y}
                      stroke="var(--gridline)"
                      strokeWidth="1"
                      strokeDasharray="2 3"
                    />
                  ))}
                  {[70, 150, 230, 310].map((x) => (
                    <line
                      key={x}
                      x1={x}
                      x2={x}
                      y1="0"
                      y2="82"
                      stroke="var(--gridline)"
                      strokeWidth="1"
                      strokeDasharray="2 3"
                    />
                  ))}
                  {isAreaTool ? (
                    drawing.tool === 'ellipse' ? (
                      <ellipse
                        cx="180"
                        cy="41"
                        rx="96"
                        ry="25"
                        fill={drawing.showBackground === false ? 'none' : activeFillColor}
                        fillOpacity={drawing.showBackground === false ? 0 : fillOpacity}
                        stroke={drawing.color}
                        strokeWidth={activeWidth}
                        strokeDasharray={previewDash}
                      />
                    ) : (
                      <rect
                        x="72"
                        y="16"
                        width="216"
                        height="50"
                        rx="3"
                        fill={drawing.showBackground === false ? 'none' : activeFillColor}
                        fillOpacity={drawing.showBackground === false ? 0 : fillOpacity}
                        stroke={drawing.color}
                        strokeWidth={activeWidth}
                        strokeDasharray={previewDash}
                      />
                    )
                  ) : (
                    <>
                      <line
                        x1={drawing.extendLeft ? 0 : 66}
                        y1={drawing.extendLeft ? 74 : 60}
                        x2={drawing.extendRight ? 360 : 294}
                        y2={drawing.extendRight ? 8 : 22}
                        stroke={drawing.color}
                        strokeWidth={activeWidth}
                        strokeLinecap="round"
                        strokeDasharray={previewDash}
                      />
                      <circle cx="66" cy="60" r="4" fill="#ffffff" stroke={drawing.color} strokeWidth="2" />
                      <circle cx="294" cy="22" r="4" fill="#ffffff" stroke={drawing.color} strokeWidth="2" />
                    </>
                  )}
                  {drawing.name?.trim() && drawing.showLabel !== false && (
                    <text
                      x="180"
                      y="36"
                      textAnchor="middle"
                      fill={drawing.color}
                      fontSize={Math.min(16, Math.max(10, drawing.fontSize || 12))}
                      fontWeight="600"
                      fontFamily="var(--font-sans)"
                    >
                      {drawing.name.trim()}
                    </text>
                  )}
                </svg>
              </div>
            )}

            {tab === 'style' && (
              <>
                {/* Stroke Color Palette */}
                <div
                  className="p-3.5 rounded-xl border flex flex-col gap-2.5"
                  style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Stroke Color</span>
                    <div className="flex items-center gap-2">
                      <span
                        className="text-[11px] font-mono-tabular uppercase"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {drawing.color}
                      </span>
                      <label
                        className="relative h-7 px-2.5 rounded-full border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer overflow-hidden hover:bg-[var(--bg-surface-hover)]"
                        style={{
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-color)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <span
                          className="w-3 h-3 rounded-full border"
                          style={{
                            backgroundColor: drawing.color,
                            borderColor: 'var(--border-strong)',
                          }}
                        />
                        <span>Custom</span>
                        <input
                          type="color"
                          value={drawing.color}
                          onInput={(e) =>
                            onUpdate(drawing.id, { color: (e.target as HTMLInputElement).value })
                          }
                          onChange={(e) => onUpdate(drawing.id, { color: e.target.value })}
                          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                  <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                    {STROKE_SWATCHES.map((c) => {
                      const active = drawing.color.toLowerCase() === c.toLowerCase();
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => onUpdate(drawing.id, { color: c })}
                          className="w-7 h-7 rounded-full border flex items-center justify-center transition-transform hover:scale-105 active:scale-95"
                          style={{
                            backgroundColor: c,
                            borderColor: active
                              ? 'var(--accent-primary)'
                              : isLightHex(c)
                                ? 'var(--border-strong)'
                                : 'rgba(255,255,255,0.2)',
                            boxShadow: active ? '0 0 0 2px var(--accent-soft)' : 'none',
                          }}
                          aria-label={`Color ${c}`}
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

                {/* Thickness & Line Style */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Stroke Width
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((w) => {
                        const active = activeWidth === w;
                        return (
                          <button
                            key={w}
                            type="button"
                            onClick={() => onUpdate(drawing.id, { lineWidth: w })}
                            className="meridian-pressable h-10 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors"
                            style={{
                              backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                              borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                              color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                            }}
                          >
                            <span
                              className="w-5 rounded-full"
                              style={{ height: `${w}px`, backgroundColor: 'currentColor' }}
                            />
                            <span className="text-[10px] font-mono-tabular leading-none">{w}px</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Line Style
                    </span>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'solid', label: 'Solid', dash: undefined },
                          { id: 'dashed', label: 'Dashed', dash: '5 3' },
                          { id: 'dotted', label: 'Dotted', dash: '1.5 3' },
                        ] as const
                      ).map((st) => {
                        const active = activeStyle === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => onUpdate(drawing.id, { lineStyle: st.id })}
                            className="meridian-pressable h-10 rounded-xl border flex flex-col items-center justify-center gap-1 transition-colors"
                            style={{
                              backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                              borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                              color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                            }}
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
                                strokeDasharray={st.dash}
                              />
                            </svg>
                            <span className="text-[10px] font-medium leading-none">{st.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Background Fill & Opacity */}
                {isAreaTool && (
                  <div
                    className="p-3.5 rounded-xl border flex flex-col gap-3"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold">
                        <input
                          type="checkbox"
                          checked={drawing.showBackground !== false}
                          onChange={(e) =>
                            onUpdate(drawing.id, { showBackground: e.target.checked })
                          }
                          className="w-4 h-4 accent-[var(--accent-primary)]"
                        />
                        <span>Fill Background</span>
                      </label>
                      <label
                        className="relative h-7 px-2.5 rounded-full border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer overflow-hidden"
                        style={{
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-color)',
                          opacity: drawing.showBackground === false ? 0.45 : 1,
                        }}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border"
                          style={{
                            backgroundColor: activeFillColor,
                            borderColor: 'var(--border-strong)',
                          }}
                        />
                        <span className="font-mono-tabular uppercase text-[10px]">{activeFillColor}</span>
                        <input
                          type="color"
                          value={activeFillColor}
                          disabled={drawing.showBackground === false}
                          onInput={(e) =>
                            onUpdate(drawing.id, {
                              fillColor: (e.target as HTMLInputElement).value,
                            })
                          }
                          onChange={(e) => onUpdate(drawing.id, { fillColor: e.target.value })}
                          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                        />
                      </label>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] w-14" style={{ color: 'var(--text-secondary)' }}>
                        Opacity
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={80}
                        step={2}
                        value={fillOpacityPct}
                        disabled={drawing.showBackground === false}
                        onChange={(e) =>
                          onUpdate(drawing.id, { fillOpacity: Number(e.target.value) / 100 })
                        }
                        className="flex-1 accent-[var(--accent-primary)] disabled:opacity-40 cursor-pointer"
                      />
                      <span className="text-[11px] font-mono-tabular w-9 text-right font-semibold">
                        {fillOpacityPct}%
                      </span>
                    </div>
                  </div>
                )}

                {/* Extend Left / Right */}
                {isExtendable && (
                  <div className="grid grid-cols-2 gap-2">
                    <SwitchRow
                      checked={Boolean(drawing.extendLeft)}
                      onChange={(next) => onUpdate(drawing.id, { extendLeft: next })}
                      label="Extend Left"
                    />
                    <SwitchRow
                      checked={Boolean(drawing.extendRight)}
                      onChange={(next) => onUpdate(drawing.id, { extendRight: next })}
                      label="Extend Right"
                    />
                  </div>
                )}

                {/* Drawing Aids: Magnet Weak/Strong + Angle/Straight-line lock */}
                {(onSetSnapMode || onToggleAngleSnap) && (
                  <div
                    className="p-3.5 rounded-xl border flex flex-col gap-3"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">Drawing Aids</span>
                      <span
                        className="text-[10px] font-mono-tabular px-2 py-0.5 rounded-full"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        {snapMode === 'off' ? 'Magnet Off' : `Magnet ${snapMode === 'strong' ? 'Strong' : 'Weak'}`}
                        {angleSnap ? ' · Angle Lock' : ''}
                      </span>
                    </div>
                    {onSetSnapMode && (
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'off', label: 'Off', desc: 'No OHLC snap' },
                            { id: 'weak', label: 'Weak', desc: 'Snap near OHLC' },
                            { id: 'strong', label: 'Strong', desc: 'Always snap' },
                          ] as const
                        ).map((opt) => {
                          const active = snapMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onSetSnapMode(opt.id)}
                              className="meridian-pressable h-10 px-2 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-colors"
                              style={{
                                backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-panel)',
                                borderColor: active
                                  ? 'var(--accent-primary)'
                                  : 'var(--border-color)',
                                color: active
                                  ? 'var(--accent-primary)'
                                  : 'var(--text-secondary)',
                              }}
                              aria-pressed={active}
                            >
                              <span className="text-[11px] font-semibold flex items-center gap-1">
                                {opt.id !== 'off' && <Magnet className="w-3 h-3" />}
                                {opt.label}
                              </span>
                              <span className="text-[9px] leading-none opacity-80">{opt.desc}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {onToggleAngleSnap && (
                      <button
                        type="button"
                        onClick={onToggleAngleSnap}
                        className="meridian-pressable w-full h-10 px-3 rounded-xl border flex items-center justify-between gap-2 transition-colors"
                        style={{
                          backgroundColor: angleSnap ? 'var(--accent-soft)' : 'var(--bg-panel)',
                          borderColor: angleSnap
                            ? 'var(--accent-primary)'
                            : 'var(--border-color)',
                          color: angleSnap
                            ? 'var(--accent-primary)'
                            : 'var(--text-primary)',
                        }}
                        aria-pressed={angleSnap}
                      >
                        <span className="flex items-center gap-2 text-xs font-medium">
                          <TvTrendAngleIcon className="w-4 h-4 shrink-0" />
                          Straight / 45° Angle Lock
                        </span>
                        <span
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                          style={{
                            backgroundColor: angleSnap
                              ? 'var(--accent-primary)'
                              : 'var(--bg-surface)',
                            color: angleSnap ? '#ffffff' : 'var(--text-secondary)',
                          }}
                        >
                          {angleSnap ? 'On' : 'Off'}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* Risk / Reward Inputs for Position Tools */}
                {isPosition && (() => {
                  const p0 = drawing.points[0]?.price || 0;
                  const p1 = drawing.points[1]?.price || 0;
                  const p2 = drawing.points[2]?.price || 0;
                  const riskUnit = Math.abs(p0 - p2);
                  const rewardUnit = Math.abs(p1 - p0);
                  const acct = drawing.accountSize || 10000;
                  const rp = drawing.riskPercent || 1;
                  const riskUsd = (acct * rp) / 100;
                  const qty = riskUnit > 0 ? riskUsd / riskUnit : 0;
                  const rr = riskUnit > 0 ? rewardUnit / riskUnit : 0;
                  return (
                    <div
                      className="p-3.5 rounded-xl border flex flex-col gap-3"
                      style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">Position Risk &amp; Sizing</span>
                        <span
                          className="text-[11px] font-mono-tabular font-semibold px-2 py-0.5 rounded-full"
                          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                        >
                          R:R {rr.toFixed(2)} · Qty {qty < 1 ? qty.toFixed(4) : qty.toFixed(2)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="flex flex-col gap-1">
                          <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            Account Size ($)
                          </span>
                          <input
                            type="number"
                            min={10}
                            step={100}
                            value={acct}
                            onChange={(e) =>
                              onUpdate(drawing.id, {
                                accountSize: Math.max(10, Number(e.target.value) || 0),
                              })
                            }
                            className="h-9 px-3 rounded-xl border font-mono-tabular text-xs"
                            style={{
                              backgroundColor: 'var(--bg-panel)',
                              borderColor: 'var(--border-color)',
                            }}
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            Risk %
                          </span>
                          <input
                            type="number"
                            min={0.1}
                            max={100}
                            step={0.1}
                            value={rp}
                            onChange={(e) =>
                              onUpdate(drawing.id, {
                                riskPercent: Math.max(0.1, Number(e.target.value) || 0),
                              })
                            }
                            className="h-9 px-3 rounded-xl border font-mono-tabular text-xs"
                            style={{
                              backgroundColor: 'var(--bg-panel)',
                              borderColor: 'var(--border-color)',
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })()}
              </>
            )}

            {tab === 'text' && (
              <>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold">Custom Label</span>
                  <input
                    type="text"
                    autoComplete="off"
                    maxLength={80}
                    value={drawing.name ?? ''}
                    onChange={(e) =>
                      onUpdate(drawing.id, {
                        name: e.target.value.slice(0, 80),
                        showLabel: drawing.showLabel ?? true,
                      })
                    }
                    placeholder={`e.g. Key ${toolLabel}, Supply Zone, Breakout`}
                    className="h-9 px-3 rounded-xl border text-xs focus:outline-none focus:border-[var(--accent-primary)] select-text"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-primary)',
                      userSelect: 'text',
                      WebkitUserSelect: 'text',
                    }}
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <SwitchRow
                    checked={drawing.showLabel !== false}
                    onChange={(next) => onUpdate(drawing.id, { showLabel: next })}
                    label="Show label on chart"
                  />
                  <SwitchRow
                    checked={Boolean(drawing.showPrice)}
                    onChange={(next) => onUpdate(drawing.id, { showPrice: next })}
                    label="Show price badge"
                  />
                </div>

                <LabelPlacementPicker
                  tool={drawing.tool}
                  value={drawing.labelPosition}
                  defaultPosition={
                    AREA_TOOLS.has(drawing.tool)
                      ? 'middle'
                      : EXTENDABLE_TOOLS.has(drawing.tool) && drawing.tool !== 'channel'
                        ? 'top-right'
                        : 'top'
                  }
                  color={drawing.color}
                  labelText={drawing.name?.trim() || drawing.text?.trim() || toolLabel}
                  fontSize={drawing.fontSize || (hasTextBody ? 14 : 12)}
                  showLabel={drawing.showLabel !== false}
                  priceText={
                    drawing.showPrice && drawing.points[0]
                      ? formatPrice(drawing.points[0].price, precision)
                      : undefined
                  }
                  variant="full"
                  onChange={(pos) => onUpdate(drawing.id, { labelPosition: pos, showLabel: true })}
                  onChangeFontSize={(sz) => onUpdate(drawing.id, { fontSize: sz })}
                  onResetAuto={() => onUpdate(drawing.id, { labelPosition: undefined })}
                />

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold">
                    {hasTextBody ? 'Annotation Text' : 'Notes & Thesis'}
                  </span>
                  <textarea
                    rows={3}
                    value={drawing.text ?? ''}
                    onChange={(e) => onUpdate(drawing.id, { text: e.target.value })}
                    placeholder={
                      hasTextBody
                        ? 'Enter annotation text...'
                        : 'Optional trade notes or thesis for this drawing...'
                    }
                    className="p-3 rounded-xl border text-xs resize-none focus:outline-none focus:border-[var(--accent-primary)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </label>
              </>
            )}

            {tab === 'coordinates' && (
              <div className="flex flex-col gap-2.5">
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Fine-tune exact anchor prices and timestamps.
                </p>
                {drawing.points.slice(0, 12).map((pt, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-[44px_1fr_1fr] items-center gap-2.5 p-2.5 rounded-xl border"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                  >
                    <span
                      className="text-[11px] font-bold font-mono-tabular text-center px-1.5 py-1 rounded-lg"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-primary)',
                      }}
                    >
                      #{idx + 1}
                      {isPosition ? (idx === 0 ? 'E' : idx === 1 ? 'TP' : idx === 2 ? 'SL' : '') : ''}
                    </span>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                        Price
                      </span>
                      <input
                        type="number"
                        step={priceStep || 'any'}
                        value={Number(pt.price.toFixed(precision))}
                        onChange={(e) => {
                          const nextPrice = Number(e.target.value);
                          if (!Number.isFinite(nextPrice)) return;
                          const nextPoints = drawing.points.map((p, i) =>
                            i === idx ? { ...p, price: nextPrice } : p
                          );
                          onUpdate(drawing.id, { points: nextPoints });
                        }}
                        className="h-8 px-2.5 rounded-lg border font-mono-tabular text-xs"
                        style={{
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-color)',
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>
                        Timestamp
                      </span>
                      <input
                        type="datetime-local"
                        value={toLocalDateTimeInput(pt.time)}
                        onChange={(e) => {
                          const ms = Date.parse(e.target.value);
                          if (!Number.isFinite(ms)) return;
                          const nextPoints = drawing.points.map((p, i) =>
                            i === idx ? { ...p, time: Math.round(ms / 1000) } : p
                          );
                          onUpdate(drawing.id, { points: nextPoints });
                        }}
                        className="h-8 px-2 rounded-lg border font-mono-tabular text-[11px]"
                        style={{
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-color)',
                        }}
                      />
                    </label>
                  </div>
                ))}
                {drawing.points.length > 12 && (
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Showing first 12 of {drawing.points.length} freehand points.
                  </div>
                )}
                {drawing.points.length >= 2 && (
                  <div
                    className="px-3 py-2 rounded-xl border text-[11px] font-mono-tabular flex items-center justify-between"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <span>
                      Price Delta:{' '}
                      <strong style={{ color: 'var(--text-primary)' }}>
                        {drawing.points[1].price - drawing.points[0].price >= 0 ? '+' : ''}
                        {formatPrice(drawing.points[1].price - drawing.points[0].price, precision)}
                      </strong>
                    </span>
                    <span className="font-semibold" style={{ color: 'var(--accent-primary)' }}>
                      {drawing.points[0].price !== 0
                        ? `${(((drawing.points[1].price - drawing.points[0].price) / drawing.points[0].price) * 100).toFixed(2)}%`
                        : ''}
                    </span>
                  </div>
                )}
              </div>
            )}

            {tab === 'visibility' && (
              <div className="flex flex-col gap-2.5">
                <SwitchRow
                  checked={drawing.visible !== false}
                  onChange={(next) => onUpdate(drawing.id, { visible: next })}
                  label="Visible on chart"
                  description="Temporarily hide this drawing without deleting it"
                />
                <SwitchRow
                  checked={Boolean(drawing.locked)}
                  onChange={(next) => onUpdate(drawing.id, { locked: next })}
                  label="Lock drawing position"
                  description="Prevent accidental dragging, resizing, or nudging"
                />
                <div
                  className="p-3.5 rounded-xl border flex flex-col gap-2 text-[11px] mt-1"
                  style={{
                    borderColor: 'var(--border-color)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span>Tool Type</span>
                    <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {toolLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Instrument</span>
                    <span className="font-mono-tabular font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {drawing.symbol}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Created</span>
                    <span className="font-mono-tabular" style={{ color: 'var(--text-primary)' }}>
                      {new Date(drawing.createdAt).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between gap-2 px-5 py-3 border-t shrink-0 flex-wrap"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Drawing Tool Templates Menu */}
            <div ref={templatesPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setTemplatesOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      setTemplateName(
                        drawing.name?.trim() || drawing.text?.trim() || ''
                      );
                    }
                    return next;
                  });
                }}
                className={`h-8 px-3 rounded-full text-xs flex items-center gap-1.5 font-medium ${
                  templatesOpen ? 'meridian-pill-active font-semibold' : 'meridian-btn-secondary'
                }`}
                title={`Save or apply ${toolLabel} templates`}
                aria-expanded={templatesOpen}
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>
                  Templates{toolTemplates.length > 0 ? ` (${toolTemplates.length})` : ''}
                </span>
                <ChevronDown className="w-3 h-3 opacity-75" />
              </button>

              {templatesOpen && (
                <div
                  className="meridian-popover-enter meridian-floating-rail absolute bottom-full left-0 mb-2 z-50 w-72 max-w-[calc(100vw-32px)] rounded-2xl border p-3 flex flex-col gap-2.5 text-xs"
                  style={{ borderColor: 'var(--border-color)' }}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[11.5px]">
                      {toolLabel} Templates
                    </span>
                    <span
                      className="text-[10px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Saves style &amp; text
                    </span>
                  </div>

                  {/* Save current as template */}
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      autoFocus
                      maxLength={60}
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveTemplate();
                        }
                      }}
                      placeholder="Template name..."
                      className="flex-1 min-w-0 h-8 px-2.5 rounded-xl border text-xs focus:outline-none focus:border-[var(--accent-primary)] select-text"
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
                      onClick={handleSaveTemplate}
                      disabled={!templateName.trim()}
                      className="meridian-btn-primary h-8 px-3 rounded-full text-[11px] font-semibold shrink-0 disabled:opacity-40 flex items-center gap-1"
                    >
                      {justSavedTpl ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>Saved</span>
                        </>
                      ) : (
                        <span>Save</span>
                      )}
                    </button>
                  </div>

                  {/* Saved templates list */}
                  <div
                    className="divide-y border rounded-xl max-h-44 overflow-y-auto overflow-hidden"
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
                        No saved {toolLabel.toLowerCase()} templates yet. Name your style &amp; text above to save one.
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
                              onClick={() => handleApplyTemplate(tpl)}
                              className="flex items-center gap-2 min-w-0 flex-1 text-left"
                            >
                              <span
                                className="w-3 h-3 rounded-full border shrink-0"
                                style={{
                                  backgroundColor: tpl.style.color,
                                  borderColor: isLightHex(tpl.style.color)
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

                  <button
                    type="button"
                    onClick={() => {
                      handleResetStyle();
                      setTemplatesOpen(false);
                    }}
                    className="meridian-btn-secondary h-7 px-3 rounded-full text-[11px] font-medium flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Apply Default Style</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleResetStyle}
              className="meridian-btn-secondary h-8 px-3 rounded-full text-xs flex items-center gap-1.5"
              title="Reset style defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            {onDuplicate && (
              <button
                type="button"
                onClick={() => {
                  onDuplicate(drawing);
                  onClose();
                }}
                className="meridian-btn-secondary h-8 px-3 rounded-full text-xs flex items-center gap-1.5"
                title="Clone drawing"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Clone</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onRemove(drawing.id);
                onClose();
              }}
              className="meridian-btn-secondary h-8 px-3 rounded-full text-xs flex items-center gap-1.5 hover:!bg-[var(--bearish-soft)]"
              style={{ color: 'var(--bearish)' }}
              title="Delete drawing"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCancel}
              className="meridian-btn-secondary h-8 px-4 rounded-full text-xs font-medium"
            >
              Cancel
            </button>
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
    </div>
  );
};
