import { describe, expect, it } from 'vitest';
import {
  calculateATR,
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSMA,
} from '../indicators';
import type { OHLCVBar } from '../../types/market';

function sampleBars(n: number): OHLCVBar[] {
  return Array.from({ length: n }, (_, i) => {
    const close = 100 + Math.sin(i * 0.4) * 8 + i * 0.3;
    return {
      time: 1700000000 + i * 300,
      open: close - 0.5,
      high: close + 1.5,
      low: close - 1.2,
      close,
      volume: 500 + i * 5,
    };
  });
}

describe('technical indicators', () => {
  const bars = sampleBars(80);

  it('computes SMA accurately and handles short arrays', () => {
    const short = sampleBars(2);
    expect(calculateSMA(short, 5)).toEqual([]);

    const five = sampleBars(5).map((b, i) => ({ ...b, close: i + 1 }));
    const sma = calculateSMA(five, 3);
    expect(sma.map((p) => p.value)).toEqual([2, 3, 4]);
  });

  it('produces finite EMA values in chronological order', () => {
    const ema = calculateEMA(bars, 14);
    expect(ema.length).toBeGreaterThan(50);
    for (let i = 1; i < ema.length; i++) {
      expect(ema[i].time).toBeGreaterThan(ema[i - 1].time);
      expect(Number.isFinite(ema[i].value)).toBe(true);
    }
  });

  it('keeps RSI strictly bounded between 0 and 100', () => {
    const rsi = calculateRSI(bars, 14);
    expect(rsi.length).toBeGreaterThan(40);
    for (const pt of rsi) {
      expect(pt.value).toBeGreaterThanOrEqual(0);
      expect(pt.value).toBeLessThanOrEqual(100);
    }
  });

  it('orders Bollinger Bands upper >= middle >= lower', () => {
    const bb = calculateBollingerBands(bars, 20, 2);
    expect(bb.upper.length).toBeGreaterThan(30);
    for (let i = 0; i < bb.upper.length; i++) {
      expect(bb.upper[i].value).toBeGreaterThanOrEqual(bb.basis[i].value);
      expect(bb.basis[i].value).toBeGreaterThanOrEqual(bb.lower[i].value);
    }
  });

  it('computes MACD line, signal, and histogram arrays consistently', () => {
    const macd = calculateMACD(bars, 12, 26, 9);
    expect(macd.macd.length).toBeGreaterThan(20);
    expect(macd.signal.length).toBeGreaterThan(10);
    expect(macd.histogram.length).toBe(macd.signal.length);
  });

  it('computes strictly positive ATR on volatile bars', () => {
    const atr = calculateATR(bars, 14);
    expect(atr.length).toBeGreaterThan(40);
    expect(atr.every((p) => p.value > 0 && Number.isFinite(p.value))).toBe(true);
  });
});
