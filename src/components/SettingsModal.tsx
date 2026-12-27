import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  HardDrive,
  Layers,
  Lock,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Snowflake,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import type { WinterEffectMode } from './WinterEffectsLayer';
import {
  ChartCustomSettings,
  ThemeMode,
  ThemeTokens,
} from '../types/market';
import { DARK_THEME_PRESET, LIGHT_THEME_PRESET } from '../theme/themePresets';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

export interface SettingsModalProps {
  themeMode: ThemeMode;
  effectiveMode: 'light' | 'dark';
  tokens: ThemeTokens;
  chartSettings: ChartCustomSettings;
  winterMode?: WinterEffectMode;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onChangeWinterMode?: (mode: WinterEffectMode) => void;
  onUpdateThemeToken: (key: keyof ThemeTokens, value: string, targetMode?: 'light' | 'dark') => void;
  onResetThemeOverrides: (targetMode?: 'light' | 'dark') => void;
  onUpdateChartSettings: (patch: Partial<ChartCustomSettings>) => void;
  onResetChartSettings: () => void;
  onExportWorkspace?: () => void;
  onImportWorkspace?: (jsonText: string) => boolean;
  onClose: () => void;
}

type SettingsTab = 'canvas' | 'scales' | 'workspace' | 'backup';

const CANVAS_SWATCHES = [
  '#fdfcfa',
  '#ffffff',
  '#f5f3ef',
  '#faf8f5',
  '#f0ece5',
  '#13100e',
  '#14110f',
  '#0e0c0a',
  '#17130f',
  '#0c0a09',
];

const CANDLE_SWATCHES = [
  '#0b8a4b',
  '#18b26b',
  '#0f8a4d',
  '#22c55e',
  '#c2410c',
  '#d92d3b',
  '#ef4444',
  '#dc2626',
  '#d97706',
  '#1c1917',
];

const CURATED_PRESETS: Array<{
  id: string;
  name: string;
  mode: 'light' | 'dark';
  swatches: [string, string, string];
  tokens: Partial<ThemeTokens>;
}> = [
  {
    id: 'meridian-light',
    name: 'Meridian Light',
    mode: 'light',
    swatches: ['#fdfcfa', '#c2410c', '#0b8a4b'],
    tokens: { ...LIGHT_THEME_PRESET },
  },
  {
    id: 'pure-daylight',
    name: 'Crisp White',
    mode: 'light',
    swatches: ['#ffffff', '#1c1917', '#0f8a4d'],
    tokens: {
      ...LIGHT_THEME_PRESET,
      appBg: '#f5f3ef',
      chartBg: '#ffffff',
      panelBg: '#ffffff',
      sidebarBg: '#ffffff',
      gridlineColor: '#efeae2',
      accentColor: '#c2410c',
      bullishColor: '#0f8a4d',
      bearishColor: '#e11d48',
    },
  },
  {
    id: 'warm-paper',
    name: 'Warm Paper',
    mode: 'light',
    swatches: ['#faf8f5', '#b45309', '#0f8a4d'],
    tokens: {
      ...LIGHT_THEME_PRESET,
      appBg: '#f2eee7',
      chartBg: '#faf8f5',
      panelBg: '#fffdfb',
      sidebarBg: '#f7f4ee',
      borderColor: '#e4ddd2',
      gridlineColor: '#ede7dd',
      textPrimary: '#1c1917',
      textSecondary: '#57534e',
      accentColor: '#b45309',
      bullishColor: '#0f8a4d',
      bearishColor: '#c2410c',
    },
  },
  {
    id: 'meridian-dark',
    name: 'Meridian Graphite',
    mode: 'dark',
    swatches: ['#13100e', '#ea580c', '#18b26b'],
    tokens: { ...DARK_THEME_PRESET },
  },
  {
    id: 'midnight-terminal',
    name: 'Desk Charcoal',
    mode: 'dark',
    swatches: ['#14110f', '#d97706', '#22c55e'],
    tokens: {
      ...DARK_THEME_PRESET,
      appBg: '#0e0c0a',
      chartBg: '#14110f',
      panelBg: '#1a1613',
      sidebarBg: '#14110f',
      borderColor: '#2e2720',
      gridlineColor: '#221c16',
      accentColor: '#d97706',
      bullishColor: '#22c55e',
      bearishColor: '#ef4444',
    },
  },
];

function isValidHex(val: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 180;
}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  checked,
  onChange,
  label,
  description,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-4 px-3.5 py-2.5 rounded-xl border text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
    style={{
      borderColor: 'var(--border-color)',
      backgroundColor: 'var(--bg-panel)',
    }}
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
      style={{
        backgroundColor: checked ? 'var(--accent-primary)' : 'var(--border-strong)',
      }}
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

interface InlineColorPanelProps {
  label: string;
  value: string;
  swatches: string[];
  onChange: (hex: string) => void;
  onClose: () => void;
}

const InlineColorPanel: React.FC<InlineColorPanelProps> = ({
  label,
  value,
  swatches,
  onChange,
  onClose,
}) => {
  const [hexDraft, setHexDraft] = useState(value);

  useEffect(() => {
    setHexDraft(value);
  }, [value]);

  const handleHexInput = (raw: string) => {
    const normalized = raw.startsWith('#') ? raw : `#${raw}`;
    setHexDraft(normalized);
    if (isValidHex(normalized)) {
      onChange(normalized.toLowerCase());
    }
  };

  return (
    <div
      className="meridian-popover-enter rounded-xl border p-3 flex flex-col gap-2.5"
      style={{
        borderColor: 'var(--accent-primary)',
        backgroundColor: 'var(--bg-surface)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-4 h-4 rounded-md border shrink-0"
            style={{ backgroundColor: value, borderColor: 'var(--border-strong)' }}
          />
          <span className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
            {label}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <input
            type="text"
            value={hexDraft}
            onChange={(e) => handleHexInput(e.target.value)}
            onBlur={() => setHexDraft(value)}
            maxLength={7}
            spellCheck={false}
            aria-label={`${label} hex value`}
            className="w-[74px] h-7 px-2 rounded-lg border text-[11px] font-mono-tabular uppercase text-center focus:outline-none"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary)',
            }}
          />
          <label
            className="relative h-7 px-2.5 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 cursor-pointer overflow-hidden shrink-0 hover:bg-[var(--bg-surface-hover)]"
            style={{
              backgroundColor: 'var(--bg-panel)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary)',
            }}
            title={`Open color wheel for ${label}`}
          >
            <span
              className="w-3 h-3 rounded-full border"
              style={{ backgroundColor: value, borderColor: 'var(--border-strong)' }}
            />
            <span>Custom</span>
            <input
              type="color"
              value={isValidHex(value) ? value : '#c2410c'}
              onInput={(e) => onChange((e.target as HTMLInputElement).value)}
              onChange={(e) => onChange(e.target.value)}
              className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
              aria-label={`Choose custom color for ${label}`}
            />
          </label>
          <button
            type="button"
            onClick={onClose}
            className="meridian-btn-icon w-7 h-7"
            aria-label="Close color picker"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {swatches.map((sw) => {
          const active = sw.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={sw}
              type="button"
              onClick={() => onChange(sw)}
              className="w-6 h-6 rounded-full border flex items-center justify-center transition-transform active:scale-95"
              style={{
                backgroundColor: sw,
                borderColor: active ? 'var(--accent-primary)' : 'var(--border-strong)',
                boxShadow: active ? '0 0 0 2px var(--accent-soft)' : 'none',
              }}
              title={sw}
              aria-label={`Set ${label} to ${sw}`}
            >
              {active && (
                <Check
                  className="w-3 h-3"
                  style={{ color: isLightHex(sw) ? '#1c1917' : '#ffffff' }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface SwatchButtonProps {
  color: string;
  active: boolean;
  disabled?: boolean;
  label: string;
  onClick: () => void;
}

const SwatchButton: React.FC<SwatchButtonProps> = ({
  color,
  active,
  disabled = false,
  label,
  onClick,
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="meridian-pressable flex items-center gap-2 h-8 px-2 rounded-lg border transition-colors disabled:opacity-40"
    style={{
      borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
      backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
    }}
    title={`Edit ${label}`}
    aria-label={`Edit ${label}`}
  >
    <span
      className="w-5 h-5 rounded-md border shrink-0 shadow-xs"
      style={{
        backgroundColor: color,
        borderColor: 'var(--border-strong)',
      }}
    />
    <span
      className="text-[11px] font-mono-tabular uppercase hidden sm:inline"
      style={{ color: 'var(--text-secondary)' }}
    >
      {color}
    </span>
  </button>
);

export const SettingsModal: React.FC<SettingsModalProps> = ({
  themeMode,
  effectiveMode,
  tokens,
  chartSettings,
  winterMode = 'off',
  onChangeThemeMode,
  onChangeWinterMode,
  onUpdateThemeToken,
  onResetThemeOverrides,
  onUpdateChartSettings,
  onResetChartSettings,
  onExportWorkspace,
  onImportWorkspace,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('canvas');
  const [activePicker, setActivePicker] = useState<string | null>(null);
  const [showMoreColors, setShowMoreColors] = useState<boolean>(false);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);
  const swipe = useSwipeDownToClose({ onClose });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Effective live colors shown in preview and pickers
  const liveChartBg =
    (chartSettings.useCustomChartColors && chartSettings.chartBgOverride) || tokens.chartBg;
  const liveBullish =
    (chartSettings.useCustomChartColors && chartSettings.bullishOverride) || tokens.bullishColor;
  const liveBearish =
    (chartSettings.useCustomChartColors && chartSettings.bearishOverride) || tokens.bearishColor;
  const liveGridline =
    (chartSettings.useCustomChartColors && chartSettings.gridlineOverride) || tokens.gridlineColor;
  const liveCrosshair =
    (chartSettings.useCustomChartColors && chartSettings.crosshairOverride) || tokens.crosshairColor;
  const livePriceLine =
    (chartSettings.useCustomChartColors && chartSettings.priceLineOverride) || tokens.accentColor;

  const bodyVisible = chartSettings.candleBodyVisible !== false;
  const borderVisible = chartSettings.candleBorderVisible !== false;
  const wickVisible = chartSettings.candleWickVisible !== false;

  const liveBorderUp = chartSettings.candleBorderUpColor || liveBullish;
  const liveBorderDown = chartSettings.candleBorderDownColor || liveBearish;
  const liveWickUp = chartSettings.candleWickUpColor || liveBullish;
  const liveWickDown = chartSettings.candleWickDownColor || liveBearish;

  // Always update live chart immediately regardless of lock toggle
  const updateChartColor = (
    tokenKey: 'chartBg' | 'bullishColor' | 'bearishColor' | 'gridlineColor' | 'crosshairColor',
    overrideKey:
      | 'chartBgOverride'
      | 'bullishOverride'
      | 'bearishOverride'
      | 'gridlineOverride'
      | 'crosshairOverride'
      | 'priceLineOverride',
    hex: string
  ) => {
    onUpdateThemeToken(tokenKey, hex);
    if (tokenKey === 'bullishColor') onUpdateThemeToken('volumeUpColor', hex);
    if (tokenKey === 'bearishColor') onUpdateThemeToken('volumeDownColor', hex);
    if (chartSettings.useCustomChartColors) {
      onUpdateChartSettings({ [overrideKey]: hex });
    }
  };

  const applyCuratedPreset = (preset: (typeof CURATED_PRESETS)[number]) => {
    onChangeThemeMode(preset.mode);
    onUpdateChartSettings({
      useCustomChartColors: false,
      chartBgOverride: undefined,
      bullishOverride: undefined,
      bearishOverride: undefined,
      gridlineOverride: undefined,
      crosshairOverride: undefined,
      priceLineOverride: undefined,
      candleBodyVisible: true,
      candleBorderVisible: true,
      candleWickVisible: true,
      candleBorderUpColor: undefined,
      candleBorderDownColor: undefined,
      candleWickUpColor: undefined,
      candleWickDownColor: undefined,
    });
    if (preset.id === 'meridian-light' || preset.id === 'meridian-dark') {
      onResetThemeOverrides(preset.mode);
      return;
    }
    (Object.entries(preset.tokens) as [keyof ThemeTokens, string][]).forEach(([k, v]) => {
      if (v) onUpdateThemeToken(k, v, preset.mode);
    });
  };

  const handleResetAllColors = () => {
    setActivePicker(null);
    onResetThemeOverrides();
    onUpdateChartSettings({
      useCustomChartColors: false,
      chartBgOverride: undefined,
      bullishOverride: undefined,
      bearishOverride: undefined,
      gridlineOverride: undefined,
      crosshairOverride: undefined,
      priceLineOverride: undefined,
      candleBodyVisible: true,
      candleBorderVisible: true,
      candleWickVisible: true,
      candleBorderUpColor: undefined,
      candleBorderDownColor: undefined,
      candleWickUpColor: undefined,
      candleWickDownColor: undefined,
    });
  };

  const togglePicker = (id: string) => {
    setActivePicker((curr) => (curr === id ? null : id));
  };

  const navItems: Array<{
    id: SettingsTab;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'canvas', label: 'Canvas & Colors', Icon: Palette },
    { id: 'scales', label: 'Scales & Grid', Icon: SlidersHorizontal },
    { id: 'workspace', label: 'Sync & Effects', Icon: Layers },
    { id: 'backup', label: 'Backup & Reset', Icon: HardDrive },
  ];

  const previewBars = [
    { o: 58, h: 72, l: 50, c: 68 },
    { o: 68, h: 75, l: 56, c: 60 },
    { o: 60, h: 64, l: 42, c: 46 },
    { o: 46, h: 58, l: 38, c: 54 },
    { o: 54, h: 68, l: 50, c: 65 },
    { o: 65, h: 72, l: 56, c: 59 },
    { o: 59, h: 78, l: 57, c: 74 },
    { o: 74, h: 86, l: 70, c: 82 },
    { o: 82, h: 90, l: 72, c: 76 },
    { o: 76, h: 94, l: 73, c: 90 },
  ];

  const activePickerConfig: Record<
    string,
    { label: string; value: string; swatches: string[]; onChange: (hex: string) => void }
  > = {
    bodyUp: {
      label: 'Bullish Candle Body',
      value: liveBullish,
      swatches: CANDLE_SWATCHES,
      onChange: (hex) => updateChartColor('bullishColor', 'bullishOverride', hex),
    },
    bodyDown: {
      label: 'Bearish Candle Body',
      value: liveBearish,
      swatches: CANDLE_SWATCHES,
      onChange: (hex) => updateChartColor('bearishColor', 'bearishOverride', hex),
    },
    borderUp: {
      label: 'Bullish Candle Border',
      value: liveBorderUp,
      swatches: CANDLE_SWATCHES,
      onChange: (hex) => onUpdateChartSettings({ candleBorderUpColor: hex }),
    },
    borderDown: {
      label: 'Bearish Candle Border',
      value: liveBorderDown,
      swatches: CANDLE_SWATCHES,
      onChange: (hex) => onUpdateChartSettings({ candleBorderDownColor: hex }),
    },
    wickUp: {
      label: 'Bullish Candle Wick',
      value: liveWickUp,
      swatches: CANDLE_SWATCHES,
      onChange: (hex) => onUpdateChartSettings({ candleWickUpColor: hex }),
    },
    wickDown: {
      label: 'Bearish Candle Wick',
      value: liveWickDown,
      swatches: CANDLE_SWATCHES,
      onChange: (hex) => onUpdateChartSettings({ candleWickDownColor: hex }),
    },
    chartBg: {
      label: 'Chart Background',
      value: liveChartBg,
      swatches: CANVAS_SWATCHES,
      onChange: (hex) => updateChartColor('chartBg', 'chartBgOverride', hex),
    },
    gridline: {
      label: 'Gridlines',
      value: liveGridline,
      swatches: CANVAS_SWATCHES,
      onChange: (hex) => updateChartColor('gridlineColor', 'gridlineOverride', hex),
    },
    crosshair: {
      label: 'Crosshair',
      value: liveCrosshair,
      swatches: CANVAS_SWATCHES,
      onChange: (hex) => updateChartColor('crosshairColor', 'crosshairOverride', hex),
    },
    priceLine: {
      label: 'Last Price Line',
      value: livePriceLine,
      swatches: CANVAS_SWATCHES,
      onChange: (hex) =>
        onUpdateChartSettings({ useCustomChartColors: true, priceLineOverride: hex }),
    },
    accentColor: {
      label: 'Primary Accent',
      value: tokens.accentColor,
      swatches: CANDLE_SWATCHES,
      onChange: (hex) => onUpdateThemeToken('accentColor', hex),
    },
    appBg: {
      label: 'App Background',
      value: tokens.appBg,
      swatches: CANVAS_SWATCHES,
      onChange: (hex) => onUpdateThemeToken('appBg', hex),
    },
    panelBg: {
      label: 'Panels & Toolbars',
      value: tokens.panelBg,
      swatches: CANVAS_SWATCHES,
      onChange: (hex) => {
        onUpdateThemeToken('panelBg', hex);
        onUpdateThemeToken('sidebarBg', hex);
      },
    },
    borderColor: {
      label: 'UI Borders',
      value: tokens.borderColor,
      swatches: CANVAS_SWATCHES,
      onChange: (hex) => onUpdateThemeToken('borderColor', hex),
    },
    textPrimary: {
      label: 'Primary Text',
      value: tokens.textPrimary,
      swatches: CANVAS_SWATCHES,
      onChange: (hex) => onUpdateThemeToken('textPrimary', hex),
    },
    textSecondary: {
      label: 'Secondary Text',
      value: tokens.textSecondary,
      swatches: CANVAS_SWATCHES,
      onChange: (hex) => onUpdateThemeToken('textSecondary', hex),
    },
  };

  const isCandlePicker =
    activePicker === 'bodyUp' ||
    activePicker === 'bodyDown' ||
    activePicker === 'borderUp' ||
    activePicker === 'borderDown' ||
    activePicker === 'wickUp' ||
    activePicker === 'wickDown';

  const isCanvasPicker =
    activePicker === 'chartBg' ||
    activePicker === 'gridline' ||
    activePicker === 'crosshair' ||
    activePicker === 'priceLine' ||
    activePicker === 'accentColor';

  const isMorePicker =
    activePicker === 'appBg' ||
    activePicker === 'panelBg' ||
    activePicker === 'borderColor' ||
    activePicker === 'textPrimary' ||
    activePicker === 'textSecondary';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Chart Settings"
    >
      <div
        ref={swipe.panelRef}
        className="meridian-modal-enter w-full max-w-[740px] h-[min(86dvh,640px)] flex flex-col rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-modal)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Top Header */}
        <div
          {...swipe.swipeHandlers}
          className="flex items-center justify-between px-5 py-3.5 border-b shrink-0 touch-none cursor-grab active:cursor-grabbing select-none"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div className="min-w-0">
            <h2 className="text-sm font-semibold tracking-tight">Chart Settings</h2>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Changes update your live chart instantly
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="meridian-btn-icon w-8 h-8"
            aria-label="Close chart settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body: Sidebar + Content */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Navigation Rail */}
          <nav
            className="md:w-44 shrink-0 border-b md:border-b-0 md:border-r p-2.5 flex md:flex-col gap-1 overflow-x-auto no-scrollbar"
            style={{
              borderColor: 'var(--border-color)',
              backgroundColor: 'var(--bg-sidebar)',
            }}
            aria-label="Settings sections"
          >
            {navItems.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`meridian-pressable h-9 px-3 rounded-xl text-xs font-medium flex items-center gap-2.5 whitespace-nowrap shrink-0 text-left ${
                    active ? 'meridian-pill-active font-semibold' : 'hover:bg-[var(--bg-surface-hover)]'
                  }`}
                  style={!active ? { color: 'var(--text-secondary)' } : undefined}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Main Settings Pane */}
          <div className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-5 flex flex-col gap-4">
            {activeTab === 'canvas' && (
              <>
                {/* Live Real-Time Candlestick Preview */}
                <div
                  className="rounded-xl border overflow-hidden shrink-0 relative"
                  style={{ borderColor: 'var(--border-color)' }}
                >
                  <div
                    className="relative h-32 w-full flex items-center justify-center overflow-hidden"
                    style={{ backgroundColor: liveChartBg }}
                  >
                    <svg viewBox="0 0 360 120" className="w-full h-full block" aria-hidden="true">
                      {chartSettings.showHorizontalGrid &&
                        [24, 58, 92].map((y) => (
                          <line
                            key={`h-${y}`}
                            x1="0"
                            x2="304"
                            y1={y}
                            y2={y}
                            stroke={liveGridline}
                            strokeWidth="1"
                            strokeDasharray="2 3"
                          />
                        ))}
                      {chartSettings.showVerticalGrid &&
                        [56, 126, 196, 266].map((x) => (
                          <line
                            key={`v-${x}`}
                            x1={x}
                            x2={x}
                            y1="0"
                            y2="120"
                            stroke={liveGridline}
                            strokeWidth="1"
                            strokeDasharray="2 3"
                          />
                        ))}

                      {/* Crosshair */}
                      <line
                        x1="224"
                        x2="224"
                        y1="0"
                        y2="120"
                        stroke={liveCrosshair}
                        strokeOpacity="0.48"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                      />
                      {chartSettings.showPriceLine && (
                        <line
                          x1="0"
                          x2="304"
                          y1="20"
                          y2="20"
                          stroke={livePriceLine}
                          strokeWidth="1"
                          strokeDasharray="2 2"
                        />
                      )}

                      {previewBars.map((b, i) => {
                        const x = 22 + i * 28;
                        const bull = b.c >= b.o;
                        const fillCol = bull ? liveBullish : liveBearish;
                        const borderCol = bull ? liveBorderUp : liveBorderDown;
                        const wickCol = bull ? liveWickUp : liveWickDown;
                        const toY = (v: number) => 112 - v * 1.02;
                        const yTop = toY(Math.max(b.o, b.c));
                        const yBot = toY(Math.min(b.o, b.c));
                        const bodyH = Math.max(4, yBot - yTop);
                        return (
                          <g key={i}>
                            {wickVisible && (
                              <>
                                <line
                                  x1={x}
                                  x2={x}
                                  y1={toY(b.h)}
                                  y2={yTop}
                                  stroke={wickCol}
                                  strokeWidth="1.6"
                                  strokeLinecap="round"
                                />
                                <line
                                  x1={x}
                                  x2={x}
                                  y1={yBot}
                                  y2={toY(b.l)}
                                  stroke={wickCol}
                                  strokeWidth="1.6"
                                  strokeLinecap="round"
                                />
                              </>
                            )}
                            <rect
                              x={x - 5.5}
                              y={yTop}
                              width="11"
                              height={bodyH}
                              rx="1.5"
                              fill={bodyVisible ? fillCol : 'transparent'}
                              stroke={borderVisible ? borderCol : 'none'}
                              strokeWidth={borderVisible ? 1.4 : 0}
                            />
                          </g>
                        );
                      })}

                      {/* Right Axis Strip */}
                      <line x1="304" x2="304" y1="0" y2="120" stroke={tokens.borderColor} strokeWidth="1" />
                      <rect x="309" y="12" width="46" height="16" rx="4" fill={liveBullish} />
                      <text
                        x="332"
                        y="23"
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize="8.5"
                        fontWeight="600"
                        fontFamily="var(--font-mono)"
                      >
                        48,256
                      </text>
                      <text
                        x="332"
                        y="60"
                        textAnchor="middle"
                        fill={tokens.textSecondary}
                        fontSize="8.5"
                        fontFamily="var(--font-mono)"
                      >
                        47,800
                      </text>
                      <text
                        x="332"
                        y="94"
                        textAnchor="middle"
                        fill={tokens.textSecondary}
                        fontSize="8.5"
                        fontFamily="var(--font-mono)"
                      >
                        47,200
                      </text>
                    </svg>
                  </div>
                </div>

                {/* Theme Mode & Quick Presets */}
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Theme</span>
                    <div
                      className="inline-flex items-center gap-0.5 p-1 rounded-full border"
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
                            className={`meridian-pressable h-7 px-3 rounded-full text-xs font-medium flex items-center gap-1.5 ${
                              active ? 'meridian-pill-active font-semibold' : ''
                            }`}
                            style={!active ? { color: 'var(--text-secondary)' } : undefined}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {CURATED_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyCuratedPreset(preset)}
                        className="meridian-pressable flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left hover:border-[var(--accent-primary)] transition-colors"
                        style={{
                          borderColor: 'var(--border-color)',
                          backgroundColor: 'var(--bg-panel)',
                        }}
                      >
                        <span className="flex items-center -space-x-1 shrink-0">
                          {preset.swatches.map((hex, idx) => (
                            <span
                              key={idx}
                              className="w-3.5 h-3.5 rounded-full border"
                              style={{ backgroundColor: hex, borderColor: 'var(--border-strong)' }}
                            />
                          ))}
                        </span>
                        <span
                          className="text-[11px] font-medium truncate"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {preset.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Simple Candles Section: Body / Borders / Wick */}
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">Candles</span>
                    <button
                      type="button"
                      onClick={handleResetAllColors}
                      className="text-[11px] font-medium flex items-center gap-1 hover:underline"
                      style={{ color: 'var(--accent-primary)' }}
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>

                  <div
                    className="rounded-xl border divide-y overflow-hidden"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-panel)',
                    }}
                  >
                    {/* Header Row */}
                    <div
                      className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-3.5 py-1.5 text-[11px] font-medium"
                      style={{ color: 'var(--text-muted)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      <span>Element</span>
                      <span className="w-[104px] text-center">Bullish</span>
                      <span className="w-[104px] text-center">Bearish</span>
                    </div>

                    {/* Body */}
                    <div
                      className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-3.5 py-2"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <label className="flex items-center gap-2.5 text-xs font-medium select-none">
                        <input
                          type="checkbox"
                          checked={bodyVisible}
                          onChange={(e) =>
                            onUpdateChartSettings({ candleBodyVisible: e.target.checked })
                          }
                          className="w-4 h-4 rounded accent-[var(--accent-primary)]"
                        />
                        <span>Body</span>
                      </label>
                      <SwatchButton
                        color={liveBullish}
                        active={activePicker === 'bodyUp'}
                        disabled={!bodyVisible}
                        label="Bullish body"
                        onClick={() => togglePicker('bodyUp')}
                      />
                      <SwatchButton
                        color={liveBearish}
                        active={activePicker === 'bodyDown'}
                        disabled={!bodyVisible}
                        label="Bearish body"
                        onClick={() => togglePicker('bodyDown')}
                      />
                    </div>

                    {/* Borders */}
                    <div
                      className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-3.5 py-2"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <label className="flex items-center gap-2.5 text-xs font-medium select-none">
                        <input
                          type="checkbox"
                          checked={borderVisible}
                          onChange={(e) =>
                            onUpdateChartSettings({ candleBorderVisible: e.target.checked })
                          }
                          className="w-4 h-4 rounded accent-[var(--accent-primary)]"
                        />
                        <span>Borders</span>
                      </label>
                      <SwatchButton
                        color={liveBorderUp}
                        active={activePicker === 'borderUp'}
                        disabled={!borderVisible}
                        label="Bullish border"
                        onClick={() => togglePicker('borderUp')}
                      />
                      <SwatchButton
                        color={liveBorderDown}
                        active={activePicker === 'borderDown'}
                        disabled={!borderVisible}
                        label="Bearish border"
                        onClick={() => togglePicker('borderDown')}
                      />
                    </div>

                    {/* Wick */}
                    <div
                      className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-3.5 py-2"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <label className="flex items-center gap-2.5 text-xs font-medium select-none">
                        <input
                          type="checkbox"
                          checked={wickVisible}
                          onChange={(e) =>
                            onUpdateChartSettings({ candleWickVisible: e.target.checked })
                          }
                          className="w-4 h-4 rounded accent-[var(--accent-primary)]"
                        />
                        <span>Wick</span>
                      </label>
                      <SwatchButton
                        color={liveWickUp}
                        active={activePicker === 'wickUp'}
                        disabled={!wickVisible}
                        label="Bullish wick"
                        onClick={() => togglePicker('wickUp')}
                      />
                      <SwatchButton
                        color={liveWickDown}
                        active={activePicker === 'wickDown'}
                        disabled={!wickVisible}
                        label="Bearish wick"
                        onClick={() => togglePicker('wickDown')}
                      />
                    </div>
                  </div>

                  {isCandlePicker && activePicker && activePickerConfig[activePicker] && (
                    <InlineColorPanel
                      {...activePickerConfig[activePicker]}
                      onClose={() => setActivePicker(null)}
                    />
                  )}
                </div>

                {/* Simple Canvas & Lines Section */}
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold">Canvas</span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'chartBg', label: 'Background', color: liveChartBg },
                        { id: 'gridline', label: 'Gridlines', color: liveGridline },
                        { id: 'crosshair', label: 'Crosshair', color: liveCrosshair },
                        { id: 'priceLine', label: 'Price line', color: livePriceLine },
                        { id: 'accentColor', label: 'Accent', color: tokens.accentColor },
                      ] as const
                    ).map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border"
                        style={{
                          borderColor:
                            activePicker === item.id ? 'var(--accent-primary)' : 'var(--border-color)',
                          backgroundColor: 'var(--bg-panel)',
                        }}
                      >
                        <span className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                          {item.label}
                        </span>
                        <SwatchButton
                          color={item.color}
                          active={activePicker === item.id}
                          label={item.label}
                          onClick={() => togglePicker(item.id)}
                        />
                      </div>
                    ))}
                  </div>

                  {isCanvasPicker && activePicker && activePickerConfig[activePicker] && (
                    <InlineColorPanel
                      {...activePickerConfig[activePicker]}
                      onClose={() => setActivePicker(null)}
                    />
                  )}
                </div>

                {/* Collapsible Advanced Workspace Colors */}
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMoreColors((v) => !v)}
                    className="flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-medium hover:bg-[var(--bg-surface-hover)] transition-colors"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-panel)',
                      color: 'var(--text-secondary)',
                    }}
                    aria-expanded={showMoreColors}
                  >
                    <span>More workspace colors &amp; theme lock</span>
                    {showMoreColors ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4 h-4" />
                    )}
                  </button>

                  {showMoreColors && (
                    <div className="flex flex-col gap-2">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(
                          [
                            { id: 'appBg', label: 'App Backdrop', color: tokens.appBg },
                            { id: 'panelBg', label: 'Panels & Bars', color: tokens.panelBg },
                            { id: 'borderColor', label: 'UI Borders', color: tokens.borderColor },
                            { id: 'textPrimary', label: 'Primary Text', color: tokens.textPrimary },
                            { id: 'textSecondary', label: 'Muted Text', color: tokens.textSecondary },
                          ] as const
                        ).map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border"
                            style={{
                              borderColor:
                                activePicker === item.id
                                  ? 'var(--accent-primary)'
                                  : 'var(--border-color)',
                              backgroundColor: 'var(--bg-panel)',
                            }}
                          >
                            <span className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
                              {item.label}
                            </span>
                            <SwatchButton
                              color={item.color}
                              active={activePicker === item.id}
                              label={item.label}
                              onClick={() => togglePicker(item.id)}
                            />
                          </div>
                        ))}
                      </div>

                      {isMorePicker && activePicker && activePickerConfig[activePicker] && (
                        <InlineColorPanel
                          {...activePickerConfig[activePicker]}
                          onClose={() => setActivePicker(null)}
                        />
                      )}

                      <ToggleSwitch
                        checked={chartSettings.useCustomChartColors}
                        onChange={(next) =>
                          onUpdateChartSettings({
                            useCustomChartColors: next,
                            chartBgOverride: next ? liveChartBg : undefined,
                            bullishOverride: next ? liveBullish : undefined,
                            bearishOverride: next ? liveBearish : undefined,
                            gridlineOverride: next ? liveGridline : undefined,
                            crosshairOverride: next ? liveCrosshair : undefined,
                            priceLineOverride: next ? livePriceLine : undefined,
                          })
                        }
                        label="Keep chart colors across Light / Dark switches"
                        description="Preserves your custom background and candle colors when changing theme mode"
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            {activeTab === 'scales' && (
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Price Scale Mode
                    </span>
                    <div
                      className="grid grid-cols-3 gap-0.5 p-1 rounded-xl border"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    >
                      {(
                        [
                          { id: 'normal', label: 'Normal' },
                          { id: 'logarithmic', label: 'Log' },
                          { id: 'percentage', label: '%' },
                        ] as const
                      ).map((opt) => {
                        const active = chartSettings.priceScaleMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onUpdateChartSettings({ priceScaleMode: opt.id })}
                            className={`h-7 rounded-lg text-xs font-medium transition-colors ${
                              active ? 'meridian-pill-active font-semibold' : ''
                            }`}
                            style={!active ? { color: 'var(--text-secondary)' } : undefined}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Price Axis Side
                    </span>
                    <div
                      className="grid grid-cols-2 gap-0.5 p-1 rounded-xl border"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    >
                      {(['left', 'right'] as const).map((side) => {
                        const active = chartSettings.priceScalePosition === side;
                        return (
                          <button
                            key={side}
                            type="button"
                            onClick={() => onUpdateChartSettings({ priceScalePosition: side })}
                            className={`h-7 rounded-lg text-xs font-medium capitalize transition-colors ${
                              active ? 'meridian-pill-active font-semibold' : ''
                            }`}
                            style={!active ? { color: 'var(--text-secondary)' } : undefined}
                          >
                            {side}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                      Time Zone
                    </span>
                    <div
                      className="grid grid-cols-2 gap-0.5 p-1 rounded-xl border"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    >
                      {(
                        [
                          { id: 'local', label: 'Local' },
                          { id: 'utc', label: 'UTC' },
                        ] as const
                      ).map((tz) => {
                        const active = (chartSettings.timezone || 'local') === tz.id;
                        return (
                          <button
                            key={tz.id}
                            type="button"
                            onClick={() => onUpdateChartSettings({ timezone: tz.id })}
                            className={`h-7 rounded-lg text-xs font-medium transition-colors ${
                              active ? 'meridian-pill-active font-semibold' : ''
                            }`}
                            style={!active ? { color: 'var(--text-secondary)' } : undefined}
                          >
                            {tz.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <ToggleSwitch
                    checked={chartSettings.showHorizontalGrid}
                    onChange={(next) => onUpdateChartSettings({ showHorizontalGrid: next })}
                    label="Horizontal gridlines"
                    description="Show dotted price grid across the chart canvas"
                  />
                  <ToggleSwitch
                    checked={chartSettings.showVerticalGrid}
                    onChange={(next) => onUpdateChartSettings({ showVerticalGrid: next })}
                    label="Vertical gridlines"
                    description="Show dotted time grid lines aligned with timestamps"
                  />
                  <ToggleSwitch
                    checked={chartSettings.showPriceLine}
                    onChange={(next) => onUpdateChartSettings({ showPriceLine: next })}
                    label="Last price line"
                    description="Display a horizontal guide at the latest market price"
                  />
                  <ToggleSwitch
                    checked={chartSettings.autoScale !== false}
                    onChange={(next) => onUpdateChartSettings({ autoScale: next })}
                    label="Auto-fit price scale"
                    description="Automatically scale visible candles to fit viewport height"
                  />
                  <ToggleSwitch
                    checked={Boolean(chartSettings.invertScale)}
                    onChange={(next) => onUpdateChartSettings({ invertScale: next })}
                    label="Invert price scale"
                    description="Flip the vertical price axis upside down"
                  />
                  <ToggleSwitch
                    checked={Boolean(chartSettings.showTimeScaleSeconds)}
                    onChange={(next) => onUpdateChartSettings({ showTimeScaleSeconds: next })}
                    label="Show seconds on time axis"
                    description="Display seconds precision for 1m and intraday intervals"
                  />
                  <ToggleSwitch
                    checked={Boolean(chartSettings.showSessions)}
                    onChange={(next) => onUpdateChartSettings({ showSessions: next })}
                    label="Session killzones"
                    description="Highlight Asia, London, and New York intraday trading windows"
                  />
                </div>

                <div
                  className="flex flex-col gap-2 pt-3 border-t"
                  style={{ borderColor: 'var(--border-color)' }}
                >
                  <span className="text-xs font-semibold">On-Chart Display</span>
                  <ToggleSwitch
                    checked={chartSettings.showOhlcReadout !== false}
                    onChange={(next) => onUpdateChartSettings({ showOhlcReadout: next })}
                    label="OHLC values"
                    description="Show Open, High, Low and Close values on the chart"
                  />
                  <ToggleSwitch
                    checked={chartSettings.showIndicatorLegend !== false}
                    onChange={(next) => onUpdateChartSettings({ showIndicatorLegend: next })}
                    label="Indicator list on chart"
                    description="Show indicator chips with settings and visibility toggles"
                  />
                  <ToggleSwitch
                    checked={chartSettings.showDrawingShortcuts !== false}
                    onChange={(next) => onUpdateChartSettings({ showDrawingShortcuts: next })}
                    label="Drawing shortcut button"
                    description="Show the floating pencil button on mobile charts"
                  />
                  <ToggleSwitch
                    checked={chartSettings.showTradeButton !== false}
                    onChange={(next) => onUpdateChartSettings({ showTradeButton: next })}
                    label="Trade button"
                    description="Show the quick trade button on mobile charts"
                  />
                  <ToggleSwitch
                    checked={chartSettings.drawingAimMode !== false}
                    onChange={(next) => onUpdateChartSettings({ drawingAimMode: next })}
                    label="Crosshair placement mode"
                    description="After you pick a drawing tool, a crosshair follows your finger. Tap once to place the start point, then tap again to finish. Turn it off to draw by press-drag-release."
                  />
                  <div
                    className="rounded-xl border px-3 py-2.5 flex flex-col gap-2"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-color)',
                    }}
                  >
                    <span className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
                      Example — Trend Line with crosshair placement
                    </span>
                    <div className="grid grid-cols-3 gap-2 text-[10px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                      <div className="flex flex-col gap-1">
                        <span className="font-semibold" style={{ color: 'var(--accent-primary)' }}>1. Pick tool</span>
                        <span>Tap Trend Line. Crosshair appears. No line is drawn yet.</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="font-semibold" style={{ color: 'var(--accent-primary)' }}>2. Place start</span>
                        <span>Move to the first price and tap. A preview line follows.</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="font-semibold" style={{ color: 'var(--accent-primary)' }}>3. Place end</span>
                        <span>Move to the second price and tap. The line is saved.</span>
                      </div>
                    </div>
                    <svg viewBox="0 0 280 46" className="w-full h-11" aria-hidden="true">
                      <line x1="4" y1="36" x2="276" y2="36" stroke="var(--border-color)" strokeDasharray="2 3" />
                      <line x1="20" y1="32" x2="110" y2="14" stroke="var(--text-muted)" strokeWidth="1.5" strokeDasharray="4 3" />
                      <circle cx="20" cy="32" r="4" fill="var(--accent-primary)" />
                      <line x1="150" y1="4" x2="150" y2="46" stroke="var(--accent-primary)" strokeDasharray="2 2" />
                      <line x1="110" y1="4" x2="110" y2="46" stroke="var(--accent-primary)" strokeDasharray="2 2" />
                      <circle cx="150" cy="10" r="4" fill="var(--bg-panel)" stroke="var(--accent-primary)" strokeWidth="2" />
                    </svg>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'workspace' && (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">Multi-Chart Synchronization</span>
                    <span
                      className="text-[10px] font-mono-tabular font-semibold px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                    >
                      {[
                        chartSettings.syncCrosshair !== false,
                        Boolean(chartSettings.syncSymbol),
                        Boolean(chartSettings.syncTimeframe),
                        chartSettings.syncDrawings !== false,
                        Boolean(chartSettings.syncDateRange),
                        Boolean(chartSettings.syncReplay),
                      ].filter(Boolean).length}
                      /6 active
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <ToggleSwitch
                      checked={chartSettings.syncCrosshair !== false}
                      onChange={(next) => onUpdateChartSettings({ syncCrosshair: next })}
                      label="Sync crosshair"
                      description="Mirror cursor timestamp across all charts in multi-pane layouts"
                    />
                    <ToggleSwitch
                      checked={Boolean(chartSettings.syncSymbol)}
                      onChange={(next) => onUpdateChartSettings({ syncSymbol: next })}
                      label="Sync symbol"
                      description="Switch instrument across every open pane simultaneously"
                    />
                    <ToggleSwitch
                      checked={Boolean(chartSettings.syncTimeframe)}
                      onChange={(next) => onUpdateChartSettings({ syncTimeframe: next })}
                      label="Sync timeframe"
                      description="Change chart interval together across every pane"
                    />
                    <ToggleSwitch
                      checked={chartSettings.syncDrawings !== false}
                      onChange={(next) => onUpdateChartSettings({ syncDrawings: next })}
                      label="Sync drawings"
                      description="Share annotations across panes with the same symbol"
                    />
                    <ToggleSwitch
                      checked={Boolean(chartSettings.syncDateRange)}
                      onChange={(next) => onUpdateChartSettings({ syncDateRange: next })}
                      label="Sync date range"
                      description="Jump visible time range together across panes"
                    />
                    <ToggleSwitch
                      checked={Boolean(chartSettings.syncReplay)}
                      onChange={(next) => onUpdateChartSettings({ syncReplay: next })}
                      label="Sync bar replay"
                      description="Step and play historical replay in lockstep"
                    />
                  </div>
                </div>

                {onChangeWinterMode && (
                  <div className="flex flex-col gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-color)' }}>
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Snowflake className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                      <span>Seasonal Overlay</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { mode: 'off', label: 'Off', desc: 'Clean chart canvas' },
                          { mode: 'snow', label: 'Snow', desc: 'Light snowfall' },
                          { mode: 'festive', label: 'Festive', desc: 'Snow & lights' },
                        ] as const
                      ).map((opt) => {
                        const active = winterMode === opt.mode;
                        return (
                          <button
                            key={opt.mode}
                            type="button"
                            onClick={() => onChangeWinterMode(opt.mode)}
                            className="meridian-pressable p-3 rounded-xl border text-left transition-colors"
                            style={{
                              borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                              backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-panel)',
                            }}
                          >
                            <div className="flex items-center justify-between">
                              <span
                                className="text-xs font-semibold"
                                style={{ color: active ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                              >
                                {opt.label}
                              </span>
                              {active && (
                                <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent-primary)' }} />
                              )}
                            </div>
                            <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                              {opt.desc}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'backup' && (
              <div className="flex flex-col gap-4">
                {(onExportWorkspace || onImportWorkspace) && (
                  <div className="flex flex-col gap-2.5">
                    <div>
                      <div className="text-xs font-semibold">Workspace Backup</div>
                      <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        Save or restore watchlists, drawings, alerts, indicators, and theme settings as a JSON file.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {onExportWorkspace && (
                        <button
                          type="button"
                          onClick={() => {
                            onExportWorkspace();
                            setBackupMessage('Backup downloaded.');
                          }}
                          className="meridian-btn-secondary flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-medium"
                        >
                          <Download className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                          <span>Export Backup (.json)</span>
                        </button>
                      )}
                      {onImportWorkspace && (
                        <label
                          className="meridian-btn-secondary flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-medium cursor-pointer"
                        >
                          <Upload className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                          <span>Import Backup (.json)</span>
                          <input
                            type="file"
                            accept="application/json,.json"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              if (!file) return;
                              const reader = new FileReader();
                              reader.onload = () => {
                                const ok = onImportWorkspace(String(reader.result || ''));
                                setBackupMessage(
                                  ok ? 'Workspace restored from backup.' : 'Invalid backup JSON file.'
                                );
                              };
                              reader.readAsText(file);
                            }}
                          />
                        </label>
                      )}
                    </div>
                    {backupMessage && (
                      <div
                        className="text-xs font-medium px-3 py-2 rounded-lg"
                        style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
                      >
                        {backupMessage}
                      </div>
                    )}
                  </div>
                )}

                <div
                  className="flex flex-col gap-2.5 pt-3 border-t"
                  style={{ borderColor: 'var(--border-color)' }}
                >
                  <div className="text-xs font-semibold">Reset Preferences</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleResetAllColors}
                      className="meridian-btn-secondary flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-medium"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset {effectiveMode} colors</span>
                    </button>
                    <button
                      type="button"
                      onClick={onResetChartSettings}
                      className="meridian-btn-secondary flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-xs font-medium"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Reset scales &amp; grid</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between px-5 py-3 border-t shrink-0"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <button
            type="button"
            onClick={() => {
              if (activeTab === 'scales') onResetChartSettings();
              else handleResetAllColors();
            }}
            className="text-xs font-medium flex items-center gap-1.5 hover:underline"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset {activeTab === 'scales' ? 'scales' : 'colors'}</span>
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
  );
};
