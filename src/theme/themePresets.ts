import { ChartCustomSettings, ThemeMode, ThemeTokens } from '../types/market';

export const LIGHT_THEME_PRESET: ThemeTokens = {
  appBg: '#f5f3ef',
  sidebarBg: '#faf8f5',
  chartBg: '#fdfcfa',
  panelBg: '#ffffff',
  borderColor: '#e5dfd6',
  textPrimary: '#1c1917',
  textSecondary: '#57534e',
  bullishColor: '#0b8a4b',
  bearishColor: '#d92d3b',
  gridlineColor: '#efeae2',
  crosshairColor: '#57534e',
  volumeUpColor: '#0b8a4b',
  volumeDownColor: '#d92d3b',
  accentColor: '#c2410c',
};

export const DARK_THEME_PRESET: ThemeTokens = {
  appBg: '#100e0c',
  sidebarBg: '#15120f',
  chartBg: '#13100e',
  panelBg: '#1a1613',
  borderColor: '#2e2720',
  textPrimary: '#f3eee8',
  textSecondary: '#b8ada0',
  bullishColor: '#18b26b',
  bearishColor: '#ef4444',
  gridlineColor: '#221c16',
  crosshairColor: '#b8ada0',
  volumeUpColor: '#18b26b',
  volumeDownColor: '#ef4444',
  accentColor: '#ea580c',
};

export const DEFAULT_CHART_CUSTOM_SETTINGS: ChartCustomSettings = {
  useCustomChartColors: false,
  candleBodyVisible: true,
  candleBorderVisible: true,
  candleWickVisible: true,
  showHorizontalGrid: true,
  showVerticalGrid: true,
  priceScaleMode: 'normal',
  priceScalePosition: 'right',
  invertScale: false,
  showPriceLine: true,
  showTimeScaleSeconds: false,
  autoScale: true,
  magnetMode: false,
  snapMode: 'off',
  angleSnap: false,
  timezone: 'local',
  showSessions: false,
  showVolumeProfile: false,
  showEvents: true,
  showOhlcReadout: true,
  showIndicatorLegend: true,
  showDrawingShortcuts: true,
  showTradeButton: true,
  drawingAimMode: true,
  extendedHours: false,
  syncCrosshair: true,
  syncSymbol: false,
  syncDrawings: true,
  syncDateRange: false,
  syncTimeframe: false,
  syncReplay: false,
};

export const INDICATOR_DEFAULT_PALETTE = [
  '#c2410c',
  '#d97706',
  '#a16207',
  '#0b8a4b',
  '#e11d48',
  '#57534e',
  '#ea580c',
  '#be123c',
];

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return hex;
}

export function resolveEffectiveThemeMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  }
  return mode;
}

export function getEffectiveThemeTokens(
  mode: ThemeMode,
  customOverrides: Partial<Record<'light' | 'dark', Partial<ThemeTokens>>>
): { effectiveMode: 'light' | 'dark'; tokens: ThemeTokens } {
  const effectiveMode = resolveEffectiveThemeMode(mode);
  const base = effectiveMode === 'dark' ? DARK_THEME_PRESET : LIGHT_THEME_PRESET;
  const overrides = customOverrides[effectiveMode] || {};
  return {
    effectiveMode,
    tokens: { ...base, ...overrides },
  };
}

export function applyThemeToDocument(effectiveMode: 'light' | 'dark', tokens: ThemeTokens): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (effectiveMode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  const defaultPreset = effectiveMode === 'dark' ? DARK_THEME_PRESET : LIGHT_THEME_PRESET;
  const isCustomAppBg = tokens.appBg.toLowerCase() !== defaultPreset.appBg.toLowerCase();
  const isCustomChartBg = tokens.chartBg.toLowerCase() !== defaultPreset.chartBg.toLowerCase();
  const isCustomPanelBg = tokens.panelBg.toLowerCase() !== defaultPreset.panelBg.toLowerCase();
  const isCustomAccent = tokens.accentColor.toLowerCase() !== defaultPreset.accentColor.toLowerCase();

  root.style.setProperty('--bg-app', tokens.appBg);
  root.style.setProperty('--bg-app-gradient', 'none');

  if (isCustomChartBg || isCustomAppBg) {
    const veilBase = isCustomChartBg ? tokens.chartBg : tokens.appBg;
    root.style.setProperty(
      '--bg-top-veil',
      `linear-gradient(180deg, ${hexToRgba(veilBase, 0.94)} 0%, ${hexToRgba(veilBase, 0.72)} 55%, ${hexToRgba(veilBase, 0)} 100%)`
    );
  } else {
    root.style.removeProperty('--bg-top-veil');
  }

  root.style.setProperty('--bg-sidebar', tokens.sidebarBg);
  root.style.setProperty('--bg-chart', tokens.chartBg);
  root.style.setProperty('--bg-panel', tokens.panelBg);
  if (isCustomPanelBg) {
    root.style.setProperty('--bg-capsule', tokens.panelBg);
  } else {
    root.style.removeProperty('--bg-capsule');
  }

  root.style.setProperty('--border-color', tokens.borderColor);
  root.style.setProperty('--text-primary', tokens.textPrimary);
  root.style.setProperty('--text-secondary', tokens.textSecondary);
  root.style.setProperty('--bullish', tokens.bullishColor);
  root.style.setProperty('--bullish-soft', hexToRgba(tokens.bullishColor, effectiveMode === 'dark' ? 0.14 : 0.11));
  root.style.setProperty('--bearish', tokens.bearishColor);
  root.style.setProperty('--bearish-soft', hexToRgba(tokens.bearishColor, effectiveMode === 'dark' ? 0.14 : 0.1));
  root.style.setProperty('--gridline', tokens.gridlineColor);
  root.style.setProperty('--crosshair', tokens.crosshairColor);
  root.style.setProperty('--volume-up', hexToRgba(tokens.volumeUpColor, 0.28));
  root.style.setProperty('--volume-down', hexToRgba(tokens.volumeDownColor, 0.28));
  root.style.setProperty('--accent-primary', tokens.accentColor);
  root.style.setProperty('--accent-gradient', tokens.accentColor);
  root.style.setProperty('--accent-shadow', 'none');
  root.style.setProperty(
    '--accent-soft',
    effectiveMode === 'dark'
      ? hexToRgba(tokens.accentColor, 0.16)
      : !isCustomAccent
        ? '#fff1e7'
        : hexToRgba(tokens.accentColor, 0.12)
  );

  // Warm stone surface steps — no blue or purple tint
  root.style.setProperty(
    '--bg-surface',
    effectiveMode === 'dark' ? '#241f1a' : '#f2ede6'
  );
  root.style.setProperty(
    '--bg-surface-hover',
    effectiveMode === 'dark' ? '#2d2620' : '#eee9e1'
  );
  root.style.setProperty(
    '--bg-surface-active',
    effectiveMode === 'dark' ? '#382f27' : '#e2d9cc'
  );
}
