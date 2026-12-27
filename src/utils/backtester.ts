import { IndicatorConfig, OHLCVBar } from '../types/market';
import {
  calculateBollingerBands,
  calculateEMAFromValues,
  calculateRSI,
  calculateSupertrend,
  createIndicatorInstance,
} from './indicators';
import { runMeridianScript } from './scriptEngine';

export type BacktestStrategyId =
  | 'ema_cross'
  | 'rsi_reversion'
  | 'bb_breakout'
  | 'supertrend_flip'
  | 'custom_script';

export type BacktestDirection = 'both' | 'long-only' | 'short-only';

export interface BacktestParams {
  strategyId: BacktestStrategyId;
  direction: BacktestDirection;
  startingCapital: number;
  positionSizeUsd: number;
  stopLossPct: number;
  takeProfitPct: number;
  feeBps: number;
  slippageBps?: number;
  customScriptCode?: string;
}

export interface BacktestTrade {
  id: number;
  side: 'long' | 'short';
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  pnlUsd: number;
  pnlPct: number;
  reason: 'signal' | 'tp' | 'sl' | 'eod';
}

export interface BacktestEquityPoint {
  time: number;
  equity: number;
  buyHoldEquity: number;
  drawdownPct: number;
}

export interface BacktestResult {
  trades: BacktestTrade[];
  equityCurve: BacktestEquityPoint[];
  finalEquity: number;
  netPnlUsd: number;
  netReturnPct: number;
  buyHoldReturnPct: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  avgTradePnl: number;
  barsEvaluated: number;
}

export interface BacktestStrategyMeta {
  id: BacktestStrategyId;
  name: string;
  summary: string;
  defaultSlPct: number;
  defaultTpPct: number;
  buildIndicators: () => IndicatorConfig[];
}

export const BACKTEST_STRATEGIES: BacktestStrategyMeta[] = [
  {
    id: 'ema_cross',
    name: 'EMA Cross (9 / 21)',
    summary: 'Enters long when EMA 9 crosses above EMA 21; flips or exits on death cross.',
    defaultSlPct: 1.5,
    defaultTpPct: 3.0,
    buildIndicators: () => [
      { ...createIndicatorInstance('ema', '#b45309'), name: 'EMA 9', params: { period: 9 } },
      { ...createIndicatorInstance('ema', '#d97706'), name: 'EMA 21', params: { period: 21 } },
    ],
  },
  {
    id: 'rsi_reversion',
    name: 'RSI Mean Reversion (14)',
    summary: 'Buys oversold dips (RSI < 30) and shorts/exits overbought extremes (RSI > 70).',
    defaultSlPct: 2.0,
    defaultTpPct: 3.5,
    buildIndicators: () => [createIndicatorInstance('rsi')],
  },
  {
    id: 'bb_breakout',
    name: 'Bollinger Band Breakout (20, 2.0)',
    summary: 'Captures volatility expansion when price breaks outside 20-period 2σ bands.',
    defaultSlPct: 1.5,
    defaultTpPct: 4.0,
    buildIndicators: () => [createIndicatorInstance('bb')],
  },
  {
    id: 'supertrend_flip',
    name: 'Supertrend Flip (10, 3.0)',
    summary: 'Rides ATR trailing trend regimes and exits immediately on trend flip.',
    defaultSlPct: 2.5,
    defaultTpPct: 5.0,
    buildIndicators: () => [createIndicatorInstance('supertrend')],
  },
];

export function runStrategyBacktest(
  bars: OHLCVBar[],
  params: BacktestParams
): BacktestResult {
  const {
    strategyId,
    direction,
    startingCapital,
    positionSizeUsd,
    stopLossPct,
    takeProfitPct,
    feeBps,
  } = params;

  const empty: BacktestResult = {
    trades: [],
    equityCurve: [],
    finalEquity: startingCapital,
    netPnlUsd: 0,
    netReturnPct: 0,
    buyHoldReturnPct: 0,
    winRatePct: 0,
    profitFactor: 0,
    maxDrawdownPct: 0,
    avgTradePnl: 0,
    barsEvaluated: bars.length,
  };

  if (bars.length < 30) return empty;

  const closes = bars.map((b) => b.close);
  const emaFast = strategyId === 'ema_cross' ? calculateEMAFromValues(closes, 9) : [];
  const emaSlow = strategyId === 'ema_cross' ? calculateEMAFromValues(closes, 21) : [];

  const rsiMap = new Map<number, number>();
  if (strategyId === 'rsi_reversion') {
    for (const pt of calculateRSI(bars, 14)) {
      rsiMap.set(pt.time, pt.value);
    }
  }

  const bbUpperMap = new Map<number, number>();
  const bbBasisMap = new Map<number, number>();
  const bbLowerMap = new Map<number, number>();
  if (strategyId === 'bb_breakout') {
    const bb = calculateBollingerBands(bars, 20, 2);
    for (const pt of bb.upper) bbUpperMap.set(pt.time, pt.value);
    for (const pt of bb.basis) bbBasisMap.set(pt.time, pt.value);
    for (const pt of bb.lower) bbLowerMap.set(pt.time, pt.value);
  }

  const stBullMap = new Map<number, boolean>();
  if (strategyId === 'supertrend_flip') {
    for (const pt of calculateSupertrend(bars, 10, 3, 'up', 'down')) {
      stBullMap.set(pt.time, pt.color === 'up');
    }
  }

  let scriptLineA: (number | null)[] = [];
  let scriptLineB: (number | null)[] = [];
  let scriptMidline = 0;
  let scriptUsesPrice = false;
  if (strategyId === 'custom_script' && params.customScriptCode?.trim()) {
    const res = runMeridianScript(params.customScriptCode, bars);
    if (res.ok) {
      const lines = res.plots.filter((p) => p.kind === 'line');
      if (lines.length >= 2) {
        scriptLineA = lines[0].values.map((v) =>
          typeof v === 'number' && Number.isFinite(v) ? v : null
        );
        scriptLineB = lines[1].values.map((v) =>
          typeof v === 'number' && Number.isFinite(v) ? v : null
        );
      } else if (lines.length === 1) {
        scriptLineA = lines[0].values.map((v) =>
          typeof v === 'number' && Number.isFinite(v) ? v : null
        );
        const hlines = res.plots.filter(
          (p) => p.kind === 'hline' && typeof p.hlinePrice === 'number'
        );
        if (hlines.length > 0) {
          const vals = hlines.map((h) => h.hlinePrice as number);
          scriptMidline = vals.reduce((a, b) => a + b, 0) / vals.length;
        } else if (res.suggestedPane === 'overlay') {
          scriptUsesPrice = true;
        } else {
          const validVals = scriptLineA.filter((v): v is number => v !== null);
          const minV = validVals.length ? Math.min(...validVals) : 0;
          const maxV = validVals.length ? Math.max(...validVals) : 0;
          scriptMidline = minV >= 0 && maxV <= 100 ? 50 : 0;
        }
      }
    }
  }

  const feeRate = Math.max(0, feeBps) / 10000;
  const slipRate = Math.max(0, params.slippageBps ?? 0) / 10000;
  let equity = startingCapital;
  let peakEquity = startingCapital;
  let maxDrawdownPct = 0;

  let openPos: {
    side: 'long' | 'short';
    entryTime: number;
    entryPrice: number;
    qty: number;
    notional: number;
  } | null = null;

  const trades: BacktestTrade[] = [];
  const equityCurve: BacktestEquityPoint[] = [];
  const basePrice = bars[0].close;

  const closeOpenPosition = (
    exitTime: number,
    rawExitPrice: number,
    reason: BacktestTrade['reason']
  ) => {
    if (!openPos) return;
    const dir = openPos.side === 'long' ? 1 : -1;
    const exitPrice =
      openPos.side === 'long' ? rawExitPrice * (1 - slipRate) : rawExitPrice * (1 + slipRate);
    const grossPnl = (exitPrice - openPos.entryPrice) * openPos.qty * dir;
    const roundTripFee = (openPos.notional + openPos.qty * exitPrice) * feeRate;
    const netPnl = grossPnl - roundTripFee;
    const pnlPct = openPos.notional > 0 ? (netPnl / openPos.notional) * 100 : 0;
    equity += netPnl;
    trades.push({
      id: trades.length + 1,
      side: openPos.side,
      entryTime: openPos.entryTime,
      exitTime,
      entryPrice: openPos.entryPrice,
      exitPrice,
      pnlUsd: netPnl,
      pnlPct,
      reason,
    });
    openPos = null;
  };

  for (let i = 1; i < bars.length; i++) {
    const prevBar = bars[i - 1];
    const bar = bars[i];

    // 1. Check intrabar Stop Loss / Take Profit on open position
    if (openPos) {
      const slLevel =
        stopLossPct > 0
          ? openPos.side === 'long'
            ? openPos.entryPrice * (1 - stopLossPct / 100)
            : openPos.entryPrice * (1 + stopLossPct / 100)
          : null;
      const tpLevel =
        takeProfitPct > 0
          ? openPos.side === 'long'
            ? openPos.entryPrice * (1 + takeProfitPct / 100)
            : openPos.entryPrice * (1 - takeProfitPct / 100)
          : null;

      if (openPos.side === 'long') {
        if (slLevel !== null && bar.low <= slLevel) {
          closeOpenPosition(bar.time, slLevel, 'sl');
        } else if (tpLevel !== null && bar.high >= tpLevel) {
          closeOpenPosition(bar.time, tpLevel, 'tp');
        }
      } else {
        if (slLevel !== null && bar.high >= slLevel) {
          closeOpenPosition(bar.time, slLevel, 'sl');
        } else if (tpLevel !== null && bar.low <= tpLevel) {
          closeOpenPosition(bar.time, tpLevel, 'tp');
        }
      }
    }

    // 2. Evaluate strategy signal on bar close
    let signal: 'long' | 'short' | 'flat' | null = null;

    if (strategyId === 'ema_cross') {
      const f0 = emaFast[i - 1];
      const s0 = emaSlow[i - 1];
      const f1 = emaFast[i];
      const s1 = emaSlow[i];
      if (f0 !== null && s0 !== null && f1 !== null && s1 !== null) {
        if (f0 <= s0 && f1 > s1) signal = 'long';
        else if (f0 >= s0 && f1 < s1) signal = 'short';
      }
    } else if (strategyId === 'rsi_reversion') {
      const r0 = rsiMap.get(prevBar.time);
      const r1 = rsiMap.get(bar.time);
      if (r0 !== undefined && r1 !== undefined) {
        if (r0 <= 30 && r1 > 30) signal = 'long';
        else if (r0 >= 70 && r1 < 70) signal = 'short';
        else if (openPos?.side === 'long' && r1 >= 60) signal = 'flat';
        else if (openPos?.side === 'short' && r1 <= 40) signal = 'flat';
      }
    } else if (strategyId === 'bb_breakout') {
      const u1 = bbUpperMap.get(bar.time);
      const b1 = bbBasisMap.get(bar.time);
      const l1 = bbLowerMap.get(bar.time);
      const u0 = bbUpperMap.get(prevBar.time);
      const l0 = bbLowerMap.get(prevBar.time);
      if (u1 !== undefined && b1 !== undefined && l1 !== undefined && u0 !== undefined && l0 !== undefined) {
        if (prevBar.close <= u0 && bar.close > u1) signal = 'long';
        else if (prevBar.close >= l0 && bar.close < l1) signal = 'short';
        else if (openPos?.side === 'long' && bar.close < b1) signal = 'flat';
        else if (openPos?.side === 'short' && bar.close > b1) signal = 'flat';
      }
    } else if (strategyId === 'supertrend_flip') {
      const b0 = stBullMap.get(prevBar.time);
      const b1 = stBullMap.get(bar.time);
      if (b0 !== undefined && b1 !== undefined && b0 !== b1) {
        signal = b1 ? 'long' : 'short';
      }
    } else if (strategyId === 'custom_script' && scriptLineA.length === bars.length) {
      if (scriptLineB.length === bars.length) {
        const a0 = scriptLineA[i - 1];
        const b0 = scriptLineB[i - 1];
        const a1 = scriptLineA[i];
        const b1 = scriptLineB[i];
        if (a0 !== null && b0 !== null && a1 !== null && b1 !== null) {
          if (a0 <= b0 && a1 > b1) signal = 'long';
          else if (a0 >= b0 && a1 < b1) signal = 'short';
        }
      } else if (scriptUsesPrice) {
        const l0 = scriptLineA[i - 1];
        const l1 = scriptLineA[i];
        if (l0 !== null && l1 !== null) {
          if (prevBar.close <= l0 && bar.close > l1) signal = 'long';
          else if (prevBar.close >= l0 && bar.close < l1) signal = 'short';
        }
      } else {
        const l0 = scriptLineA[i - 1];
        const l1 = scriptLineA[i];
        if (l0 !== null && l1 !== null) {
          if (l0 <= scriptMidline && l1 > scriptMidline) signal = 'long';
          else if (l0 >= scriptMidline && l1 < scriptMidline) signal = 'short';
        }
      }
    }

    if (signal === 'flat' && openPos) {
      closeOpenPosition(bar.time, bar.close, 'signal');
    } else if (signal === 'long') {
      if (openPos?.side === 'short') {
        closeOpenPosition(bar.time, bar.close, 'signal');
      }
      if (!openPos && direction !== 'short-only' && bar.close > 0) {
        const notional = Math.min(Math.max(10, positionSizeUsd), Math.max(100, equity * 5));
        const fillPrice = bar.close * (1 + slipRate);
        openPos = {
          side: 'long',
          entryTime: bar.time,
          entryPrice: fillPrice,
          qty: notional / fillPrice,
          notional,
        };
      }
    } else if (signal === 'short') {
      if (openPos?.side === 'long') {
        closeOpenPosition(bar.time, bar.close, 'signal');
      }
      if (!openPos && direction !== 'long-only' && bar.close > 0) {
        const notional = Math.min(Math.max(10, positionSizeUsd), Math.max(100, equity * 5));
        const fillPrice = bar.close * (1 - slipRate);
        openPos = {
          side: 'short',
          entryTime: bar.time,
          entryPrice: fillPrice,
          qty: notional / fillPrice,
          notional,
        };
      }
    }

    // 3. Mark-to-market equity point
    let mtmEquity = equity;
    if (openPos) {
      const dir = openPos.side === 'long' ? 1 : -1;
      mtmEquity += (bar.close - openPos.entryPrice) * openPos.qty * dir;
    }
    if (mtmEquity > peakEquity) peakEquity = mtmEquity;
    const dd = peakEquity > 0 ? ((peakEquity - mtmEquity) / peakEquity) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;

    const bhEquity =
      basePrice > 0
        ? startingCapital + (bar.close - basePrice) * (positionSizeUsd / basePrice)
        : startingCapital;

    equityCurve.push({
      time: bar.time,
      equity: mtmEquity,
      buyHoldEquity: bhEquity,
      drawdownPct: dd,
    });
  }

  // Close remaining open position at final bar close
  if (openPos) {
    const lastBar = bars[bars.length - 1];
    closeOpenPosition(lastBar.time, lastBar.close, 'eod');
    if (equityCurve.length > 0) {
      equityCurve[equityCurve.length - 1].equity = equity;
    }
  }

  const netPnlUsd = equity - startingCapital;
  const netReturnPct = startingCapital > 0 ? (netPnlUsd / startingCapital) * 100 : 0;
  const lastPrice = bars[bars.length - 1].close;
  const buyHoldPnl = basePrice > 0 ? ((lastPrice - basePrice) / basePrice) * positionSizeUsd : 0;
  const buyHoldReturnPct = startingCapital > 0 ? (buyHoldPnl / startingCapital) * 100 : 0;

  const wins = trades.filter((t) => t.pnlUsd > 0);
  const losses = trades.filter((t) => t.pnlUsd < 0);
  const winRatePct = trades.length > 0 ? (wins.length / trades.length) * 100 : 0;
  const grossProfit = wins.reduce((s, t) => s + t.pnlUsd, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnlUsd, 0));
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;
  const avgTradePnl = trades.length > 0 ? netPnlUsd / trades.length : 0;

  return {
    trades: trades.slice().reverse(),
    equityCurve,
    finalEquity: equity,
    netPnlUsd,
    netReturnPct,
    buyHoldReturnPct,
    winRatePct,
    profitFactor,
    maxDrawdownPct,
    avgTradePnl,
    barsEvaluated: bars.length,
  };
}
