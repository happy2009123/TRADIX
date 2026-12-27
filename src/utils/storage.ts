import {
  ChartCustomSettings,
  ChartLayoutMode,
  ChartPaneState,
  ChartTemplate,
  DrawingObject,
  PaperAccount,
  PriceAlert,
  SavedWorkspaceLayout,
  ThemeMode,
  ThemeTokens,
  UserProfilePrefs,
  WatchlistGroup,
} from '../types/market';
import { DEFAULT_CHART_CUSTOM_SETTINGS } from '../theme/themePresets';
import { createIndicatorInstance } from './indicators';
import {
  loadSavedCustomScripts,
  SavedCustomScript,
  saveCustomScripts,
} from './scriptEngine';

const STORAGE_PREFIX = 'meridian_chart_v1_';

export function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveToStorage<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export const DEFAULT_WATCHLISTS: WatchlistGroup[] = [
  {
    id: 'wl-core',
    name: 'Crypto (Perp & Spot)',
    symbols: ['BTC', 'BTC-SPOT', 'ETH', 'ETH-SPOT', 'SOL', 'HYPE', 'XRP', 'DOGE'],
  },
  {
    id: 'wl-multi',
    name: 'Equities, FX & Macro',
    symbols: ['AAPL', 'NVDA', 'SPY', 'EURUSD', 'USDJPY', 'SPX', 'XAUUSD', 'USOIL'],
  },
  {
    id: 'wl-forex',
    name: 'Forex (Majors & Crosses)',
    symbols: [
      'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'NZDUSD',
      'EURGBP', 'EURJPY', 'GBPJPY', 'AUDJPY', 'EURCHF', 'USDINR', 'USDCNH',
    ],
  },
  {
    id: 'wl-defi',
    name: 'DeFi & L2 Perps',
    symbols: ['ARB', 'OP', 'LINK', 'AAVE', 'UNI', 'ENA', 'PENDLE', 'JUP'],
  },
];

export function createDefaultPanes(): ChartPaneState[] {
  return [
    {
      id: 'pane-1',
      symbol: 'BTC',
      timeframe: '15m',
      chartType: 'candlestick',
      indicators: [
        createIndicatorInstance('ema', '#c2410c'),
        createIndicatorInstance('volume'),
      ],
      comparisons: [],
    },
    {
      id: 'pane-2',
      symbol: 'AAPL',
      timeframe: '15m',
      chartType: 'candlestick',
      indicators: [
        createIndicatorInstance('sma', '#d97706'),
        createIndicatorInstance('volume'),
      ],
      comparisons: [],
    },
    {
      id: 'pane-3',
      symbol: 'EURUSD',
      timeframe: '15m',
      chartType: 'candlestick',
      indicators: [createIndicatorInstance('volume')],
      comparisons: [],
    },
    {
      id: 'pane-4',
      symbol: 'XAUUSD',
      timeframe: '1h',
      chartType: 'area',
      indicators: [createIndicatorInstance('volume')],
      comparisons: [],
    },
    {
      id: 'pane-5',
      symbol: 'ETH',
      timeframe: '15m',
      chartType: 'candlestick',
      indicators: [createIndicatorInstance('volume')],
      comparisons: [],
    },
    {
      id: 'pane-6',
      symbol: 'NVDA',
      timeframe: '15m',
      chartType: 'candlestick',
      indicators: [createIndicatorInstance('volume')],
      comparisons: [],
    },
    {
      id: 'pane-7',
      symbol: 'GBPUSD',
      timeframe: '15m',
      chartType: 'candlestick',
      indicators: [createIndicatorInstance('volume')],
      comparisons: [],
    },
    {
      id: 'pane-8',
      symbol: 'SOL',
      timeframe: '15m',
      chartType: 'candlestick',
      indicators: [createIndicatorInstance('volume')],
      comparisons: [],
    },
  ];
}

export function ensureMinimumPanes(
  panes: ChartPaneState[],
  minCount = 8
): ChartPaneState[] {
  const defaults = createDefaultPanes();
  if (!Array.isArray(panes) || panes.length === 0) return defaults.slice(0, minCount);
  if (panes.length >= minCount) return panes;
  const existingIds = new Set(panes.map((p) => p.id));
  const padded = [...panes];
  for (const def of defaults) {
    if (padded.length >= minCount) break;
    if (!existingIds.has(def.id)) {
      padded.push(def);
      existingIds.add(def.id);
    }
  }
  while (padded.length < minCount) {
    const idx = padded.length + 1;
    const id = `pane-${idx}`;
    padded.push({
      id: existingIds.has(id) ? `pane-${idx}-${Date.now()}` : id,
      symbol: defaults[padded.length % defaults.length].symbol,
      timeframe: '15m',
      chartType: 'candlestick',
      indicators: [createIndicatorInstance('volume')],
      comparisons: [],
    });
  }
  return padded;
}

export const DEFAULT_PROFILE: UserProfilePrefs = {
  displayName: 'Market Analyst',
  workspaceRole: 'Technical Desk',
  confirmBeforeClearDrawings: true,
};

export const DEFAULT_PAPER_ACCOUNT: PaperAccount = {
  startingBalance: 100000,
  balance: 100000,
  trades: [],
};

export interface PersistedAppState {
  themeMode: ThemeMode;
  customThemeOverrides: Partial<Record<'light' | 'dark', Partial<ThemeTokens>>>;
  chartSettings: ChartCustomSettings;
  layoutMode: ChartLayoutMode;
  panes: ChartPaneState[];
  activePaneId: string;
  watchlists: WatchlistGroup[];
  activeWatchlistId: string;
  drawings: DrawingObject[];
  templates: ChartTemplate[];
  savedLayouts: SavedWorkspaceLayout[];
  alerts: PriceAlert[];
  paperAccount: PaperAccount;
  profile: UserProfilePrefs;
  customScripts?: SavedCustomScript[];
}

export function getInitialAppState(): PersistedAppState {
  const defaultPanes = createDefaultPanes();
  const rawSettings = loadFromStorage<Partial<ChartCustomSettings>>(
    'chartSettings',
    DEFAULT_CHART_CUSTOM_SETTINGS
  );

  // One-time migration to clear legacy blue/purple overrides so the warm ember/stone palette applies cleanly
  let resetLegacyTheme = false;
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem('meridian_clean_theme_v3') !== '1') {
      window.localStorage.setItem('meridian_clean_theme_v3', '1');
      resetLegacyTheme = true;
      // Also migrate cached legacy default drawing tool colors to the new copper accent
      const rawToolStyles = window.localStorage.getItem('meridian_drawing_tool_styles_v1');
      if (rawToolStyles && /#5c24fd|#7747ff|#7c3aed|#1b5ef0|#2563eb|#3b82f6|#0891b2|#0284c7/i.test(rawToolStyles)) {
        const cleaned = rawToolStyles.replace(
          /#5c24fd|#7747ff|#7c3aed|#1b5ef0|#2563eb|#3b82f6|#0891b2|#0284c7/gi,
          '#c2410c'
        );
        window.localStorage.setItem('meridian_drawing_tool_styles_v1', cleaned);
      }
    }
  } catch {
    // ignore
  }

  return {
    themeMode: resetLegacyTheme ? 'light' : loadFromStorage<ThemeMode>('themeMode', 'light'),
    customThemeOverrides: resetLegacyTheme ? {} : loadFromStorage('customThemeOverrides', {}),
    chartSettings: {
      ...DEFAULT_CHART_CUSTOM_SETTINGS,
      ...rawSettings,
      ...(resetLegacyTheme
        ? {
            useCustomChartColors: false,
            chartBgOverride: undefined,
            bullishOverride: undefined,
            bearishOverride: undefined,
            gridlineOverride: undefined,
            crosshairOverride: undefined,
          }
        : {}),
      timezone: rawSettings.timezone === 'utc' ? 'utc' : 'local',
      autoScale: true,
      showSessions: Boolean(rawSettings.showSessions),
      syncCrosshair: rawSettings.syncCrosshair !== false,
      syncSymbol: Boolean(rawSettings.syncSymbol),
    },
    layoutMode: loadFromStorage<ChartLayoutMode>('layoutMode', '1x1'),
    panes: ensureMinimumPanes(loadFromStorage<ChartPaneState[]>('panes', defaultPanes), 8),
    activePaneId: loadFromStorage<string>('activePaneId', 'pane-1'),
    watchlists: loadFromStorage<WatchlistGroup[]>('watchlists', DEFAULT_WATCHLISTS),
    activeWatchlistId: loadFromStorage<string>('activeWatchlistId', 'wl-core'),
    drawings: loadFromStorage<DrawingObject[]>('drawings', []),
    templates: loadFromStorage<ChartTemplate[]>('templates', []),
    savedLayouts: loadFromStorage<SavedWorkspaceLayout[]>('savedLayouts', []),
    alerts: loadFromStorage<PriceAlert[]>('alerts', []),
    paperAccount: loadFromStorage<PaperAccount>('paperAccount', DEFAULT_PAPER_ACCOUNT),
    profile: loadFromStorage<UserProfilePrefs>('profile', DEFAULT_PROFILE),
  };
}

export function buildWorkspaceBackupJson(state: PersistedAppState): string {
  return JSON.stringify(
    {
      app: 'meridian-chart',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: {
        ...state,
        customScripts: state.customScripts ?? loadSavedCustomScripts(),
      },
    },
    null,
    2
  );
}

export function parseWorkspaceBackupJson(raw: string): Partial<PersistedAppState> | null {
  try {
    const parsed = JSON.parse(raw) as { data?: Partial<PersistedAppState> };
    const candidate = parsed?.data && typeof parsed.data === 'object' ? parsed.data : (parsed as Partial<PersistedAppState>);
    if (!candidate || typeof candidate !== 'object') return null;
    if (!Array.isArray(candidate.panes) && !Array.isArray(candidate.watchlists)) {
      return null;
    }
    if (Array.isArray(candidate.customScripts)) {
      saveCustomScripts(candidate.customScripts);
    }
    return candidate;
  } catch {
    return null;
  }
}
