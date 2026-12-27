import { ChartPaneState, ChartType, IndicatorConfig, Timeframe } from '../types/market';

export interface ShareableChartSetup {
  v: 1;
  symbol: string;
  timeframe: Timeframe;
  chartType: ChartType;
  indicators: IndicatorConfig[];
  note?: string;
}

function utf8ToBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUtf8(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeChartSetup(pane: ChartPaneState, note?: string): string {
  const payload: ShareableChartSetup = {
    v: 1,
    symbol: pane.symbol,
    timeframe: pane.timeframe,
    chartType: pane.chartType,
    indicators: pane.indicators.slice(0, 12),
    note: note?.trim() ? note.trim().slice(0, 180) : undefined,
  };
  return utf8ToBase64Url(JSON.stringify(payload));
}

export function decodeChartSetup(encoded: string): ShareableChartSetup | null {
  try {
    if (!encoded || encoded.length > 24000) return null;
    const raw = JSON.parse(base64UrlToUtf8(encoded)) as Partial<ShareableChartSetup>;
    if (
      raw.v !== 1 ||
      typeof raw.symbol !== 'string' ||
      !raw.symbol.trim() ||
      typeof raw.timeframe !== 'string' ||
      typeof raw.chartType !== 'string' ||
      !Array.isArray(raw.indicators)
    ) {
      return null;
    }
    return {
      v: 1,
      symbol: raw.symbol.trim().toUpperCase().slice(0, 24),
      timeframe: raw.timeframe as Timeframe,
      chartType: raw.chartType as ChartType,
      indicators: raw.indicators.slice(0, 12),
      note: typeof raw.note === 'string' ? raw.note.slice(0, 180) : undefined,
    };
  } catch {
    return null;
  }
}

export function buildShareableSetupUrl(pane: ChartPaneState, note?: string): string {
  const encoded = encodeChartSetup(pane, note);
  try {
    const url = new URL(window.location.href);
    url.hash = `setup=${encoded}`;
    return url.toString();
  } catch {
    return `#setup=${encoded}`;
  }
}

export function readSetupFromLocationHash(): ShareableChartSetup | null {
  try {
    const hash = window.location.hash || '';
    const match = hash.match(/setup=([A-Za-z0-9\-_]+)/);
    if (!match) return null;
    return decodeChartSetup(match[1]);
  } catch {
    return null;
  }
}
