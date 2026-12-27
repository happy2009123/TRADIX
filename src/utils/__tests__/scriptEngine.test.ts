import { describe, expect, it } from 'vitest';
import { runMeridianScript, SCRIPT_TEMPLATES } from '../scriptEngine';
import type { OHLCVBar } from '../../types/market';

function makeBars(count: number, start = 100): OHLCVBar[] {
  const bars: OHLCVBar[] = [];
  for (let i = 0; i < count; i++) {
    const close = start + Math.sin(i / 4) * 5 + i * 0.25;
    const open = close - (i % 2 === 0 ? 0.5 : -0.4);
    bars.push({
      time: 1700000000 + i * 60,
      open,
      high: Math.max(open, close) + 1.2,
      low: Math.min(open, close) - 1.1,
      close,
      volume: 1000 + i * 10,
    });
  }
  return bars;
}

describe('MeridianScript engine', () => {
  const bars = makeBars(60);

  it('compiles all built-in templates cleanly', () => {
    for (const tpl of SCRIPT_TEMPLATES) {
      const res = runMeridianScript(tpl.code, bars);
      expect(res.ok, `${tpl.name} failed: ${res.error}`).toBe(true);
      expect(res.plots.length).toBeGreaterThan(0);
    }
  });

  it('computes exact SMA values', () => {
    const simpleBars = makeBars(5, 10).map((b, i) => ({
      ...b,
      close: (i + 1) * 10,
    }));
    const res = runMeridianScript('s = sma(close, 3)\nplot(s, "SMA3", "#2563eb", 2)', simpleBars);
    expect(res.ok).toBe(true);
    expect(res.plots[0].values).toEqual([null, null, 20, 30, 40]);
  });

  it('handles division by zero safely without throwing or emitting NaN', () => {
    const res = runMeridianScript('x = close / 0\nplot(x, "ZeroDiv", "#ef4444")', bars);
    expect(res.ok).toBe(true);
    expect(res.plots[0].values.every((v) => v === null)).toBe(true);
  });

  it('supports crossover, ternary, and hline', () => {
    const code = `
      fast = sma(close, 3)
      slow = sma(close, 8)
      sig = crossover(fast, slow) ? 1 : 0
      plot(sig, "Cross", "#22c55e", 1)
      hline(0.5, "Mid", "#64748b")
    `;
    const res = runMeridianScript(code, bars);
    expect(res.ok).toBe(true);
    expect(res.plots).toHaveLength(2);
    expect(res.plots[1].kind).toBe('hline');
    expect(res.plots[1].hlinePrice).toBe(0.5);
  });

  it('reports line-numbered syntax and unknown function errors', () => {
    const res = runMeridianScript('a = close\nb = bogusFunc(close, 5)\nplot(b, "B")', bars);
    expect(res.ok).toBe(false);
    expect(res.errorLine).toBe(2);
    expect(res.error).toContain('bogusFunc');
  });

  it('refuses overwriting built-in price series', () => {
    const res = runMeridianScript('close = 42\nplot(close, "C")', bars);
    expect(res.ok).toBe(false);
    expect(res.errorLine).toBe(1);
  });

  it('requires at least one plot() call', () => {
    const res = runMeridianScript('x = sma(close, 5)', bars);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('plot(');
  });

  it('suggests oscillator pane when values are far below price scale', () => {
    const highPriceBars = makeBars(40, 50000);
    const res = runMeridianScript('plot(rsi(close, 14), "RSI", "#7c3aed")', highPriceBars);
    expect(res.ok).toBe(true);
    expect(res.suggestedPane).toBe('oscillator');
  });
});
