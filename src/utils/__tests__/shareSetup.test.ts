import { describe, expect, it } from 'vitest';
import { decodeChartSetup, encodeChartSetup } from '../shareSetup';
import type { ChartPaneState } from '../../types/market';

describe('shareSetup URL encoding', () => {
  const pane: ChartPaneState = {
    id: 'pane-1',
    symbol: 'BTC',
    timeframe: '15m',
    chartType: 'candlestick',
    comparisons: [],
    indicators: [
      {
        uid: 'scr-1',
        id: 'script',
        name: 'EMA Cross',
        category: 'overlay',
        visible: true,
        color: '#2563eb',
        lineWidth: 2,
        params: {},
        scriptCode: 'plot(ema(close, 9), "EMA 9", "#2563eb", 2)',
        scriptName: 'EMA Cross',
        scriptPane: 'overlay',
      },
    ],
  };

  it('round-trips symbol, timeframe, indicators, and Unicode notes', () => {
    const encoded = encodeChartSetup(pane, 'Watch breakout 🚀 above resistance');
    const decoded = decodeChartSetup(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded?.symbol).toBe('BTC');
    expect(decoded?.timeframe).toBe('15m');
    expect(decoded?.chartType).toBe('candlestick');
    expect(decoded?.note).toBe('Watch breakout 🚀 above resistance');
    expect(decoded?.indicators[0].scriptCode).toBe(pane.indicators[0].scriptCode);
  });

  it('returns null for corrupt or invalid payloads', () => {
    expect(decodeChartSetup('')).toBeNull();
    expect(decodeChartSetup('not-valid-base64!!!')).toBeNull();
    expect(decodeChartSetup(btoa('{"v":99}'))).toBeNull();
  });
});
