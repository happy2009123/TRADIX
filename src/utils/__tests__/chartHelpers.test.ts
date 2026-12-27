import { describe, expect, it } from 'vitest';
import {
  estimateTextAnnotationWidth,
  findBarIndexByTime,
  formatChartTime,
  formatLinePnlText,
} from '../chartHelpers';
import type { OHLCVBar } from '../../types/market';

const bars: OHLCVBar[] = [100, 200, 300, 400, 500].map((t) => ({
  time: t,
  open: 10,
  high: 12,
  low: 9,
  close: 11,
  volume: 100,
}));

describe('chartHelpers', () => {
  it('finds bar indices via binary search', () => {
    expect(findBarIndexByTime(bars, 100)).toBe(0);
    expect(findBarIndexByTime(bars, 300)).toBe(2);
    expect(findBarIndexByTime(bars, 500)).toBe(4);
    expect(findBarIndexByTime(bars, 250)).toBe(-1);
    expect(findBarIndexByTime([], 100)).toBe(-1);
  });

  it('formats UTC chart timestamps consistently', () => {
    const ts = Date.UTC(2026, 0, 15, 14, 5) / 1000;
    expect(formatChartTime(ts, true, 'utc')).toBe('Jan 15, 2026 14:05');
    expect(formatChartTime(ts, false, 'utc')).toBe('14:05');
  });

  it('formats long/short PnL labels accurately and ignores alerts', () => {
    expect(formatLinePnlText({ kind: 'alert', price: 120 })).toBeUndefined();
    expect(
      formatLinePnlText({ kind: 'tp', side: 'long', entryPrice: 100, price: 110, qty: 2 })
    ).toBe('+$20.00 (+10.00%)');
    expect(
      formatLinePnlText({ kind: 'sl', side: 'short', entryPrice: 100, price: 105, qty: 4 })
    ).toBe('-$20.00 (-5.00%)');
  });

  it('sizes text annotation pills proportionally to glyph width', () => {
    expect(estimateTextAnnotationWidth('')).toBeGreaterThanOrEqual(44);
    const narrow = estimateTextAnnotationWidth('iiii');
    const wide = estimateTextAnnotationWidth('MMMM');
    expect(wide).toBeGreaterThan(narrow);
    expect(estimateTextAnnotationWidth('BREAKOUT SUPPORT ZONE')).toBeGreaterThan(160);
  });
});
