import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Eye,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { IndicatorConfig, IndicatorPriceSource, Timeframe } from '../types/market';
import { TIMEFRAMES } from '../data/instruments';
import { INDICATOR_CATALOG } from '../utils/indicators';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

interface IndicatorSettingsModalProps {
  indicator: IndicatorConfig;
  onUpdate: (uid: string, patch: Partial<IndicatorConfig>) => void;
  onRemove: (uid: string) => void;
  onClose: () => void;
}

const COLOR_SWATCHES = [
  '#c2410c',
  '#a16207',
  '#b45309',
  '#0b8a4b',
  '#18b26b',
  '#eab308',
  '#f97316',
  '#d92d3b',
  '#be123c',
  '#57534e',
  '#78716c',
  '#1c1917',
];

const SOURCE_OPTIONS: { value: IndicatorPriceSource; label: string }[] = [
  { value: 'close', label: 'Close' },
  { value: 'open', label: 'Open' },
  { value: 'high', label: 'High' },
  { value: 'low', label: 'Low' },
  { value: 'hl2', label: '(H + L) / 2' },
  { value: 'hlc3', label: '(H + L + C) / 3' },
  { value: 'ohlc4', label: '(O + H + L + C) / 4' },
];

const SOURCE_CAPABLE_IDS = new Set(['sma', 'ema', 'bb', 'rsi', 'macd']);
const LEVEL_CAPABLE_IDS = new Set(['rsi', 'stochrsi']);

const INTRADAY_TFS: Timeframe[] = ['1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h'];
const SWING_TFS: Timeframe[] = ['1h', '2h', '4h', '1D', '1W', '1M'];

function isLightHex(hex: string): boolean {
  const c = hex.replace('#', '');
  if (c.length !== 6) return false;
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 180;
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

export const IndicatorSettingsModal: React.FC<IndicatorSettingsModalProps> = ({
  indicator,
  onUpdate,
  onRemove,
  onClose,
}) => {
  const schema = INDICATOR_CATALOG.find((c) => c.id === indicator.id);
  const swipe = useSwipeDownToClose({ onClose });
  const initialSnapshotRef = useRef<IndicatorConfig>({
    ...indicator,
    params: { ...indicator.params },
    visibleTimeframes: indicator.visibleTimeframes ? [...indicator.visibleTimeframes] : undefined,
  });
  const [tab, setTab] = useState<'inputs' | 'style' | 'visibility'>(
    schema && schema.params.length > 0 ? 'inputs' : 'style'
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onUpdate(indicator.uid, initialSnapshotRef.current);
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [indicator.uid, onClose, onUpdate]);

  const handleResetDefaults = () => {
    const defaults: Record<string, number> = {};
    schema?.params.forEach((p) => {
      defaults[p.key] = p.defaultValue;
    });
    onUpdate(indicator.uid, {
      name: schema?.shortName || indicator.name,
      params: schema ? defaults : indicator.params,
      source: 'close',
      color: schema?.defaultColor || indicator.color,
      secondaryColor: schema?.defaultSecondaryColor,
      tertiaryColor: schema?.defaultTertiaryColor,
      lineWidth: 2,
      lineStyle: 'solid',
      opacity: 1,
      showPriceLine: false,
      showInLegend: true,
      precision: 'auto',
      visibleTimeframes: undefined,
      upperLevel: indicator.id === 'rsi' ? 70 : indicator.id === 'stochrsi' ? 80 : undefined,
      lowerLevel: indicator.id === 'rsi' ? 30 : indicator.id === 'stochrsi' ? 20 : undefined,
      visible: true,
    });
  };

  const handleCancel = () => {
    onUpdate(indicator.uid, initialSnapshotRef.current);
    onClose();
  };

  const hasSecondaryColor =
    indicator.secondaryColor !== undefined || Boolean(schema?.defaultSecondaryColor);
  const hasTertiaryColor =
    indicator.tertiaryColor !== undefined || Boolean(schema?.defaultTertiaryColor);
  const supportsSource = SOURCE_CAPABLE_IDS.has(indicator.id);
  const supportsLevels = LEVEL_CAPABLE_IDS.has(indicator.id);
  const defaultUpper = indicator.id === 'stochrsi' ? 80 : 70;
  const defaultLower = indicator.id === 'stochrsi' ? 20 : 30;
  const currentOpacity = typeof indicator.opacity === 'number' ? indicator.opacity : 1;
  const currentLineStyle = indicator.lineStyle || 'solid';
  const currentWidth = Math.max(1, Math.min(4, Math.round(indicator.lineWidth || 2)));
  const activeTimeframes = indicator.visibleTimeframes;

  const previewDash =
    currentLineStyle === 'dashed' ? '6 4' : currentLineStyle === 'dotted' ? '2 4' : undefined;

  const toggleTimeframe = (tf: Timeframe) => {
    const current =
      activeTimeframes && activeTimeframes.length > 0
        ? new Set(activeTimeframes)
        : new Set(TIMEFRAMES.map((t) => t.value));
    if (current.has(tf)) {
      if (current.size === 1) return;
      current.delete(tf);
    } else {
      current.add(tf);
    }
    const next = Array.from(current);
    onUpdate(indicator.uid, {
      visibleTimeframes: next.length === TIMEFRAMES.length ? undefined : next,
    });
  };

  const navTabs = [
    { id: 'inputs', label: 'Inputs', Icon: SlidersHorizontal },
    { id: 'style', label: 'Style', Icon: Palette },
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
        if (e.target === e.currentTarget) onClose();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label={`${indicator.name} settings`}
    >
      <div
        ref={swipe.panelRef}
        className="meridian-modal-enter w-full max-w-[640px] h-[min(85dvh,580px)] rounded-2xl border flex flex-col overflow-hidden select-text"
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
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 shadow-xs"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-color)',
              }}
            >
              <span
                className="w-4 h-1 rounded-full"
                style={{ backgroundColor: indicator.color }}
              />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight truncate">{indicator.name}</h2>
              <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                {schema?.description ||
                  (indicator.category === 'overlay'
                    ? 'Price Overlay Study'
                    : 'Oscillator Sub-pane')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="meridian-btn-icon w-8 h-8 shrink-0"
            aria-label="Close indicator settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2-Column Body */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          <nav
            className="md:w-44 shrink-0 border-b md:border-b-0 md:border-r p-2.5 flex md:flex-col gap-1 overflow-x-auto no-scrollbar"
            style={{
              borderColor: 'var(--border-color)',
              backgroundColor: 'var(--bg-sidebar)',
            }}
            aria-label="Indicator settings sections"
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

          <div className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-5 flex flex-col gap-4 text-xs">
            {/* Live Indicator Curve Preview */}
            <div
              className="rounded-xl border overflow-hidden shrink-0"
              style={{
                borderColor: 'var(--border-color)',
                backgroundColor: 'var(--bg-chart)',
              }}
            >
              <svg viewBox="0 0 360 76" className="w-full h-[76px] block" aria-hidden="true">
                {[18, 38, 58].map((y) => (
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
                {supportsLevels && (
                  <>
                    <line
                      x1="0"
                      x2="360"
                      y1="20"
                      y2="20"
                      stroke="var(--bearish)"
                      strokeOpacity="0.45"
                      strokeDasharray="3 3"
                    />
                    <line
                      x1="0"
                      x2="360"
                      y1="56"
                      y2="56"
                      stroke="var(--bullish)"
                      strokeOpacity="0.45"
                      strokeDasharray="3 3"
                    />
                  </>
                )}
                <path
                  d="M 10 54 C 55 48, 82 28, 128 36 C 174 44, 210 18, 258 26 C 296 32, 324 16, 352 14"
                  fill="none"
                  stroke={indicator.color}
                  strokeWidth={currentWidth}
                  strokeOpacity={indicator.visible ? currentOpacity : 0.2}
                  strokeLinecap="round"
                  strokeDasharray={previewDash}
                />
                {hasSecondaryColor && (
                  <path
                    d="M 10 60 C 55 56, 86 42, 132 45 C 178 48, 214 30, 260 36 C 298 40, 326 26, 352 24"
                    fill="none"
                    stroke={indicator.secondaryColor || schema?.defaultSecondaryColor || '#f59e0b'}
                    strokeWidth={Math.max(1, currentWidth - 0.5)}
                    strokeOpacity={indicator.visible ? currentOpacity * 0.85 : 0.2}
                    strokeLinecap="round"
                  />
                )}
              </svg>
            </div>

            {tab === 'inputs' && (
              <>
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold">Display Name</span>
                  <input
                    type="text"
                    maxLength={40}
                    value={indicator.name}
                    onChange={(e) => onUpdate(indicator.uid, { name: e.target.value })}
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

                {supportsSource && (
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold">Price Source</span>
                    <select
                      value={indicator.source || 'close'}
                      onChange={(e) =>
                        onUpdate(indicator.uid, {
                          source: e.target.value as IndicatorPriceSource,
                        })
                      }
                      className="h-9 px-3 rounded-xl border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-color)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {SOURCE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {indicator.id === 'anchored-vwap' && (
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold">AVWAP Anchor UNIX Timestamp</span>
                    <input
                      type="number"
                      value={indicator.anchorTime ?? Math.floor(Date.now() / 1000) - 86400}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (!Number.isFinite(val)) return;
                        onUpdate(indicator.uid, { anchorTime: val });
                      }}
                      className="h-9 px-3 rounded-xl border text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-color)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  </label>
                )}

                {schema && schema.params.length > 0 ? (
                  <div className="grid grid-cols-2 gap-3">
                    {schema.params.map((p) => (
                      <label key={p.key} className="flex flex-col gap-1">
                        <span
                          className="flex items-center justify-between text-[11px] font-semibold"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <span>{p.label}</span>
                          <span className="text-[10px] font-normal" style={{ color: 'var(--text-muted)' }}>
                            {p.min}–{p.max}
                          </span>
                        </span>
                        <input
                          type="number"
                          min={p.min}
                          max={p.max}
                          step={p.step}
                          value={indicator.params[p.key] ?? p.defaultValue}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (!Number.isFinite(val)) return;
                            onUpdate(indicator.uid, {
                              params: { ...indicator.params, [p.key]: val },
                            });
                          }}
                          className="h-9 px-3 rounded-xl border text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                          style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-color)',
                            color: 'var(--text-primary)',
                          }}
                        />
                      </label>
                    ))}
                  </div>
                ) : (
                  <div
                    className="py-4 px-3 text-center text-xs rounded-xl border"
                    style={{
                      color: 'var(--text-muted)',
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-surface)',
                    }}
                  >
                    No numeric parameters for this study. Customize its colors and line style in the Style tab.
                  </div>
                )}

                {supportsLevels && (
                  <div
                    className="grid grid-cols-2 gap-3 pt-2 border-t"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        Upper Band (Overbought)
                      </span>
                      <input
                        type="number"
                        min={50}
                        max={99}
                        step={1}
                        value={indicator.upperLevel ?? defaultUpper}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (!Number.isFinite(val)) return;
                          onUpdate(indicator.uid, { upperLevel: Math.min(99, Math.max(50, val)) });
                        }}
                        className="h-9 px-3 rounded-xl border text-xs font-mono-tabular"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-color)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                        Lower Band (Oversold)
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        step={1}
                        value={indicator.lowerLevel ?? defaultLower}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          if (!Number.isFinite(val)) return;
                          onUpdate(indicator.uid, { lowerLevel: Math.min(50, Math.max(1, val)) });
                        }}
                        className="h-9 px-3 rounded-xl border text-xs font-mono-tabular"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          borderColor: 'var(--border-color)',
                          color: 'var(--text-primary)',
                        }}
                      />
                    </label>
                  </div>
                )}

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold">Precision</span>
                  <select
                    value={indicator.precision ?? 'auto'}
                    onChange={(e) =>
                      onUpdate(indicator.uid, {
                        precision:
                          e.target.value === 'auto'
                            ? 'auto'
                            : (Number(e.target.value) as 0 | 1 | 2 | 3 | 4 | 5),
                      })
                    }
                    className="h-9 px-3 rounded-xl border text-xs"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <option value="auto">Default (Auto)</option>
                    <option value="0">0 decimals</option>
                    <option value="1">1 decimal</option>
                    <option value="2">2 decimals</option>
                    <option value="3">3 decimals</option>
                    <option value="4">4 decimals</option>
                    <option value="5">5 decimals</option>
                  </select>
                </label>
              </>
            )}

            {tab === 'style' && (
              <>
                <SwitchRow
                  checked={indicator.visible}
                  onChange={(next) => onUpdate(indicator.uid, { visible: next })}
                  label="Visible on chart"
                />

                {/* Primary Color Palette */}
                <div
                  className="p-3.5 rounded-xl border flex flex-col gap-2.5"
                  style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Primary Color</span>
                    <label
                      className="relative h-7 px-2.5 rounded-full border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer overflow-hidden"
                      style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderColor: 'var(--border-color)',
                      }}
                    >
                      <span
                        className="w-3 h-3 rounded-full border"
                        style={{
                          backgroundColor: indicator.color,
                          borderColor: 'var(--border-strong)',
                        }}
                      />
                      <span className="font-mono-tabular uppercase text-[10px]">{indicator.color}</span>
                      <input
                        type="color"
                        value={indicator.color}
                        onInput={(e) =>
                          onUpdate(indicator.uid, { color: (e.target as HTMLInputElement).value })
                        }
                        onChange={(e) => onUpdate(indicator.uid, { color: e.target.value })}
                        className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                    {COLOR_SWATCHES.map((c) => {
                      const active = indicator.color.toLowerCase() === c.toLowerCase();
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => onUpdate(indicator.uid, { color: c })}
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
                          aria-label={`Set color ${c}`}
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

                {/* Secondary / Tertiary Colors */}
                {(hasSecondaryColor || hasTertiaryColor) && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {hasSecondaryColor && (
                      <label
                        className="flex items-center justify-between px-3 py-2 rounded-xl border cursor-pointer"
                        style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <span className="text-xs font-medium">Secondary</span>
                        <input
                          type="color"
                          value={indicator.secondaryColor || schema?.defaultSecondaryColor || '#f59e0b'}
                          onChange={(e) =>
                            onUpdate(indicator.uid, { secondaryColor: e.target.value })
                          }
                          className="w-7 h-6 rounded-md border bg-transparent p-0 cursor-pointer"
                          style={{ borderColor: 'var(--border-color)' }}
                        />
                      </label>
                    )}
                    {hasTertiaryColor && (
                      <label
                        className="flex items-center justify-between px-3 py-2 rounded-xl border cursor-pointer"
                        style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                      >
                        <span className="text-xs font-medium">Tertiary</span>
                        <input
                          type="color"
                          value={indicator.tertiaryColor || schema?.defaultTertiaryColor || '#78716c'}
                          onChange={(e) =>
                            onUpdate(indicator.uid, { tertiaryColor: e.target.value })
                          }
                          className="w-7 h-6 rounded-md border bg-transparent p-0 cursor-pointer"
                          style={{ borderColor: 'var(--border-color)' }}
                        />
                      </label>
                    )}
                  </div>
                )}

                {/* Width & Style */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      Line Width
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((w) => {
                        const active = currentWidth === w;
                        return (
                          <button
                            key={w}
                            type="button"
                            onClick={() => onUpdate(indicator.uid, { lineWidth: w })}
                            className="meridian-pressable h-10 rounded-xl border flex flex-col items-center justify-center gap-1"
                            style={{
                              backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                              borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                              color: active ? 'var(--accent-primary)' : 'var(--text-primary)',
                            }}
                          >
                            <span
                              className="w-5 rounded-full"
                              style={{ height: `${w}px`, backgroundColor: indicator.color }}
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
                        const active = currentLineStyle === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => onUpdate(indicator.uid, { lineStyle: st.id })}
                            className="meridian-pressable h-10 rounded-xl border flex flex-col items-center justify-center gap-1"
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
                                stroke={indicator.color}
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

                {/* Opacity */}
                <div
                  className="px-3.5 py-2.5 rounded-xl border flex items-center gap-3"
                  style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <span className="text-xs font-medium w-16" style={{ color: 'var(--text-secondary)' }}>
                    Opacity
                  </span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={currentOpacity}
                    onChange={(e) => onUpdate(indicator.uid, { opacity: Number(e.target.value) })}
                    className="flex-1 accent-[var(--accent-primary)] cursor-pointer"
                  />
                  <span className="text-xs font-mono-tabular font-semibold w-10 text-right">
                    {Math.round(currentOpacity * 100)}%
                  </span>
                </div>

                {/* Switches */}
                <div className="flex flex-col gap-2">
                  <SwitchRow
                    checked={Boolean(indicator.showPriceLine)}
                    onChange={(next) => onUpdate(indicator.uid, { showPriceLine: next })}
                    label="Show price line & axis label"
                  />
                  <SwitchRow
                    checked={indicator.showInLegend !== false}
                    onChange={(next) => onUpdate(indicator.uid, { showInLegend: next })}
                    label="Show in chart legend"
                  />
                </div>
              </>
            )}

            {tab === 'visibility' && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">Show on timeframes</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onUpdate(indicator.uid, { visibleTimeframes: undefined })}
                      className="meridian-btn-secondary h-7 px-2.5 rounded-full text-[11px]"
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdate(indicator.uid, { visibleTimeframes: INTRADAY_TFS })}
                      className="meridian-btn-secondary h-7 px-2.5 rounded-full text-[11px]"
                    >
                      Intraday
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdate(indicator.uid, { visibleTimeframes: SWING_TFS })}
                      className="meridian-btn-secondary h-7 px-2.5 rounded-full text-[11px]"
                    >
                      Swing
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {TIMEFRAMES.map((tf) => {
                    const isOn =
                      !activeTimeframes ||
                      activeTimeframes.length === 0 ||
                      activeTimeframes.includes(tf.value);
                    return (
                      <button
                        key={tf.value}
                        type="button"
                        onClick={() => toggleTimeframe(tf.value)}
                        className="meridian-pressable h-9 px-3 rounded-xl border text-xs font-medium flex items-center justify-between transition-colors"
                        style={{
                          backgroundColor: isOn ? 'var(--accent-soft)' : 'var(--bg-surface)',
                          borderColor: isOn ? 'var(--accent-primary)' : 'var(--border-color)',
                          color: isOn ? 'var(--accent-primary)' : 'var(--text-muted)',
                        }}
                      >
                        <span className="font-mono-tabular">{tf.label}</span>
                        {isOn && <Check className="w-3.5 h-3.5" />}
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {!activeTimeframes || activeTimeframes.length === 0
                    ? 'Visible on every timeframe.'
                    : `Visible on: ${activeTimeframes.join(', ')}.`}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between gap-2 px-5 py-3 border-t shrink-0 flex-wrap"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="meridian-btn-secondary h-8 px-3 rounded-full text-xs flex items-center gap-1.5"
              title="Reset indicator parameters and style to defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Defaults</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onRemove(indicator.uid);
                onClose();
              }}
              className="meridian-btn-secondary h-8 px-3 rounded-full text-xs flex items-center gap-1.5 hover:!bg-[var(--bearish-soft)]"
              style={{ color: 'var(--bearish)' }}
              title="Remove indicator from chart"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Remove</span>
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
