import React, { useState } from 'react';
import { Award, BarChart2, Check, Play, RefreshCw, TrendingDown, TrendingUp, X } from 'lucide-react';
import { OHLCVBar } from '../types/market';
import { formatPrice } from '../data/instruments';
import { calculateEMA, calculateMACD, calculateRSI, calculateSupertrend } from '../utils/indicators';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

interface StrategyBacktesterModalProps {
  symbol: string;
  timeframe: string;
  precision: number;
  bars: OHLCVBar[];
  onClose: () => void;
}

type StrategyType = 'ema-cross' | 'rsi-reversion' | 'macd-cross' | 'supertrend';

interface BacktestTrade {
  id: number;
  side: 'long' | 'short';
  entryIndex: number;
  entryTime: number;
  entryPrice: number;
  exitIndex: number;
  exitTime: number;
  exitPrice: number;
  pnlUsd: number;
  pnlPercent: number;
  reason: 'signal' | 'tp' | 'sl';
}

interface BacktestResults {
  startingCapital: number;
  endingCapital: number;
  netProfitUsd: number;
  netProfitPercent: number;
  winRate: number;
  profitFactor: number;
  maxDrawdownPercent: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  trades: BacktestTrade[];
}

export const StrategyBacktesterModal: React.FC<StrategyBacktesterModalProps> = ({
  symbol,
  timeframe,
  precision,
  bars,
  onClose,
}) => {
  const swipe = useSwipeDownToClose({ onClose });
  const [strategy, setStrategy] = useState<StrategyType>('ema-cross');
  const [startingCapital, setStartingCapital] = useState<number>(10000);
  const [positionSizePct, setPositionSizePct] = useState<number>(100);
  const [takeProfitPct, setTakeProfitPct] = useState<number>(4.0);
  const [stopLossPct, setStopLossPct] = useState<number>(2.0);
  const [results, setResults] = useState<BacktestResults | null>(null);
  const [running, setRunning] = useState<boolean>(false);

  const runBacktest = () => {
    setRunning(true);
    setTimeout(() => {
      if (bars.length < 30) {
        setRunning(false);
        return;
      }

      const trades: BacktestTrade[] = [];
      let capital = startingCapital;
      let peakCapital = startingCapital;
      let maxDrawdown = 0;

      // Calculate indicator arrays based on strategy
      let signals: Array<'buy' | 'sell' | null> = new Array(bars.length).fill(null);

      if (strategy === 'ema-cross') {
        const fast = calculateEMA(bars, 9, 'close');
        const slow = calculateEMA(bars, 21, 'close');
        for (let i = 1; i < bars.length; i++) {
          const prevF = fast[i - 1]?.value;
          const currF = fast[i]?.value;
          const prevS = slow[i - 1]?.value;
          const currS = slow[i]?.value;
          if (prevF !== null && currF !== null && prevS !== null && currS !== null) {
            if (prevF <= prevS && currF > currS) signals[i] = 'buy';
            else if (prevF >= prevS && currF < currS) signals[i] = 'sell';
          }
        }
      } else if (strategy === 'rsi-reversion') {
        const rsi = calculateRSI(bars, 14, 'close');
        for (let i = 1; i < bars.length; i++) {
          const prev = rsi[i - 1]?.value;
          const curr = rsi[i]?.value;
          if (prev !== undefined && curr !== undefined) {
            if (prev <= 30 && curr > 30) signals[i] = 'buy';
            else if (prev >= 70 && curr < 70) signals[i] = 'sell';
          }
        }
      } else if (strategy === 'macd-cross') {
        const macdRes = calculateMACD(bars, 12, 26, 9, 'close');
        for (let i = 1; i < bars.length; i++) {
          const prevM = macdRes.macd[i - 1]?.value;
          const currM = macdRes.macd[i]?.value;
          const prevS = macdRes.signal[i - 1]?.value;
          const currS = macdRes.signal[i]?.value;
          if (prevM !== undefined && currM !== undefined && prevS !== undefined && currS !== undefined) {
            if (prevM <= prevS && currM > currS) signals[i] = 'buy';
            else if (prevM >= prevS && currM < currS) signals[i] = 'sell';
          }
        }
      } else if (strategy === 'supertrend') {
        const st = calculateSupertrend(bars, 10, 3, '#15803d', '#b91c1c');
        for (let i = 1; i < bars.length; i++) {
          const prev = st[i - 1]?.color;
          const curr = st[i]?.color;
          if (prev && curr && prev !== curr) {
            if (curr.includes('089981') || curr.includes('15803d') || curr === '#15803d') {
              signals[i] = 'buy';
            } else {
              signals[i] = 'sell';
            }
          }
        }
      }

      // Simulate execution loop
      let activePosition: { side: 'long' | 'short'; entryIndex: number; entryPrice: number; sizeUsd: number } | null = null;
      let tradeIdCounter = 1;

      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        const sig = signals[i];

        if (activePosition) {
          const pos = activePosition;
          const curPrice = b.close;
          const pnlPct =
            pos.side === 'long'
              ? ((curPrice - pos.entryPrice) / pos.entryPrice) * 100
              : ((pos.entryPrice - curPrice) / pos.entryPrice) * 100;

          let exitReason: 'signal' | 'tp' | 'sl' | null = null;
          if (takeProfitPct > 0 && pnlPct >= takeProfitPct) exitReason = 'tp';
          else if (stopLossPct > 0 && pnlPct <= -stopLossPct) exitReason = 'sl';
          else if (pos.side === 'long' && sig === 'sell') exitReason = 'signal';
          else if (pos.side === 'short' && sig === 'buy') exitReason = 'signal';
          else if (i === bars.length - 1) exitReason = 'signal'; // close at last bar

          if (exitReason) {
            const exitPrice =
              exitReason === 'tp'
                ? pos.side === 'long'
                  ? pos.entryPrice * (1 + takeProfitPct / 100)
                  : pos.entryPrice * (1 - takeProfitPct / 100)
                : exitReason === 'sl'
                  ? pos.side === 'long'
                    ? pos.entryPrice * (1 - stopLossPct / 100)
                    : pos.entryPrice * (1 + stopLossPct / 100)
                  : curPrice;

            const finalPnlPct =
              pos.side === 'long'
                ? ((exitPrice - pos.entryPrice) / pos.entryPrice) * 100
                : ((pos.entryPrice - exitPrice) / pos.entryPrice) * 100;
            const pnlUsd = (pos.sizeUsd * finalPnlPct) / 100;

            capital += pnlUsd;
            if (capital > peakCapital) peakCapital = capital;
            const dd = ((peakCapital - capital) / peakCapital) * 100;
            if (dd > maxDrawdown) maxDrawdown = dd;

            trades.push({
              id: tradeIdCounter++,
              side: pos.side,
              entryIndex: pos.entryIndex,
              entryTime: bars[pos.entryIndex].time,
              entryPrice: pos.entryPrice,
              exitIndex: i,
              exitTime: b.time,
              exitPrice,
              pnlUsd,
              pnlPercent: finalPnlPct,
              reason: exitReason,
            });
            activePosition = null;
          }
        }

        if (!activePosition && sig) {
          const side = sig === 'buy' ? 'long' : 'short';
          const sizeUsd = (capital * positionSizePct) / 100;
          activePosition = {
            side,
            entryIndex: i,
            entryPrice: b.close,
            sizeUsd: Math.max(50, sizeUsd),
          };
        }
      }

      const winning = trades.filter((t) => t.pnlUsd > 0);
      const losing = trades.filter((t) => t.pnlUsd <= 0);
      const grossProfit = winning.reduce((s, t) => s + t.pnlUsd, 0);
      const grossLoss = Math.abs(losing.reduce((s, t) => s + t.pnlUsd, 0));
      const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99 : 0;
      const winRate = trades.length > 0 ? (winning.length / trades.length) * 100 : 0;
      const netProfitUsd = capital - startingCapital;
      const netProfitPercent = (netProfitUsd / startingCapital) * 100;

      setResults({
        startingCapital,
        endingCapital: capital,
        netProfitUsd,
        netProfitPercent,
        winRate,
        profitFactor,
        maxDrawdownPercent: maxDrawdown,
        totalTrades: trades.length,
        winningTrades: winning.length,
        losingTrades: losing.length,
        trades,
      });
      setRunning(false);
    }, 400);
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/55 select-text"
      style={{ userSelect: 'text', WebkitUserSelect: 'text' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Strategy Backtester"
    >
      <div
        ref={swipe.panelRef}
        className="w-full max-w-2xl rounded-xl border shadow-2xl flex flex-col overflow-hidden text-xs select-text"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
          color: 'var(--text-primary)',
          userSelect: 'text',
          WebkitUserSelect: 'text',
        }}
      >
        {/* Header */}
        <div
          {...swipe.swipeHandlers}
          className="flex items-center justify-between px-4 py-3 border-b touch-none cursor-grab active:cursor-grabbing select-none"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <div className="flex items-center gap-2.5">
            <BarChart2 className="w-4 h-4 text-[var(--accent-primary)]" />
            <div>
              <h2 className="font-bold text-sm">Automated Strategy Backtester</h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                {symbol} ({timeframe}) · {bars.length} historical bars loaded
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded hover:bg-[var(--bg-surface-hover)] text-[var(--text-secondary)]"
            aria-label="Close Backtester"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls */}
        <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3.5 border-b" style={{ borderColor: 'var(--border-color)' }}>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-secondary)]">Trading Strategy</span>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as StrategyType)}
              className="h-8 px-2.5 rounded border bg-[var(--bg-app)] text-xs focus:outline-none focus:border-[var(--accent-primary)]"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            >
              <option value="ema-cross">EMA 9 / 21 Crossover</option>
              <option value="rsi-reversion">RSI Oversold/Overbought (30/70)</option>
              <option value="macd-cross">MACD Signal Line Crossover</option>
              <option value="supertrend">Supertrend Trend Follower</option>
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="font-medium text-[var(--text-secondary)]">Starting Capital ($)</span>
            <input
              type="number"
              value={startingCapital}
              onChange={(e) => setStartingCapital(Number(e.target.value) || 10000)}
              className="h-8 px-2.5 rounded border bg-[var(--bg-app)] font-mono-tabular text-xs focus:outline-none focus:border-[var(--accent-primary)]"
              style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
            />
          </label>

          <div className="grid grid-cols-3 gap-2 sm:col-span-2">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[var(--text-secondary)]">Position Size %</span>
              <input
                type="number"
                value={positionSizePct}
                min={10}
                max={100}
                onChange={(e) => setPositionSizePct(Number(e.target.value) || 100)}
                className="h-8 px-2.5 rounded border bg-[var(--bg-app)] font-mono-tabular text-xs focus:outline-none"
                style={{ borderColor: 'var(--border-color)' }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[var(--text-secondary)]">Take Profit %</span>
              <input
                type="number"
                value={takeProfitPct}
                step={0.5}
                onChange={(e) => setTakeProfitPct(Number(e.target.value) || 0)}
                className="h-8 px-2.5 rounded border bg-[var(--bg-app)] font-mono-tabular text-xs focus:outline-none"
                style={{ borderColor: 'var(--border-color)' }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-[var(--text-secondary)]">Stop Loss %</span>
              <input
                type="number"
                value={stopLossPct}
                step={0.5}
                onChange={(e) => setStopLossPct(Number(e.target.value) || 0)}
                className="h-8 px-2.5 rounded border bg-[var(--bg-app)] font-mono-tabular text-xs focus:outline-none"
                style={{ borderColor: 'var(--border-color)' }}
              />
            </label>
          </div>

          <div className="sm:col-span-2 pt-1">
            <button
              type="button"
              onClick={runBacktest}
              disabled={running}
              className="w-full h-9 rounded-lg font-bold text-white flex items-center justify-center gap-2 shadow-md transition-transform active:scale-[0.99]"
              style={{ backgroundColor: 'var(--accent-primary)' }}
            >
              {running ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Running Backtest Simulation...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  Run Backtest Simulation
                </>
              )}
            </button>
          </div>
        </div>

        {/* Results */}
        {results ? (
          <div className="p-4 flex flex-col gap-4 max-h-[50vh] overflow-y-auto">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div
                className="p-3 rounded-lg border flex flex-col gap-1"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
              >
                <span className="text-[11px] text-[var(--text-secondary)]">Net Profit</span>
                <span
                  className={`font-mono-tabular font-bold text-sm ${
                    results.netProfitUsd >= 0 ? 'text-[var(--bullish)]' : 'text-[var(--bearish)]'
                  }`}
                >
                  {results.netProfitUsd >= 0 ? '+' : ''}${results.netProfitUsd.toFixed(2)} (
                  {results.netProfitPercent >= 0 ? '+' : ''}
                  {results.netProfitPercent.toFixed(2)}%)
                </span>
              </div>
              <div
                className="p-3 rounded-lg border flex flex-col gap-1"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
              >
                <span className="text-[11px] text-[var(--text-secondary)]">Win Rate</span>
                <span className="font-mono-tabular font-bold text-sm text-[var(--text-primary)]">
                  {results.winRate.toFixed(1)}% ({results.winningTrades}/{results.totalTrades})
                </span>
              </div>
              <div
                className="p-3 rounded-lg border flex flex-col gap-1"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
              >
                <span className="text-[11px] text-[var(--text-secondary)]">Profit Factor</span>
                <span className="font-mono-tabular font-bold text-sm text-[var(--text-primary)]">
                  {results.profitFactor.toFixed(2)}
                </span>
              </div>
              <div
                className="p-3 rounded-lg border flex flex-col gap-1"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
              >
                <span className="text-[11px] text-[var(--text-secondary)]">Max Drawdown</span>
                <span className="font-mono-tabular font-bold text-sm text-[var(--bearish)]">
                  -{results.maxDrawdownPercent.toFixed(2)}%
                </span>
              </div>
            </div>

            {/* Trades Table */}
            <div className="flex flex-col gap-2">
              <h3 className="font-semibold text-xs text-[var(--text-secondary)]">
                Simulated Trade Log ({results.trades.length} trades)
              </h3>
              {results.trades.length === 0 ? (
                <div className="p-6 text-center text-[var(--text-muted)] rounded border border-dashed" style={{ borderColor: 'var(--border-color)' }}>
                  No trades triggered with current parameters. Try adjusting take profit/stop loss or strategy.
                </div>
              ) : (
                <div className="border rounded-lg overflow-hidden" style={{ borderColor: 'var(--border-color)' }}>
                  <table className="w-full text-left font-mono-tabular text-[11px]">
                    <thead style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }}>
                      <tr>
                        <th className="p-2.5 font-medium">#</th>
                        <th className="p-2.5 font-medium">Side</th>
                        <th className="p-2.5 font-medium">Entry Price</th>
                        <th className="p-2.5 font-medium">Exit Price</th>
                        <th className="p-2.5 font-medium">PnL ($)</th>
                        <th className="p-2.5 font-medium">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                      {results.trades.map((t) => (
                        <tr key={t.id} className="hover:bg-[var(--bg-surface-hover)]">
                          <td className="p-2.5 text-[var(--text-muted)]">{t.id}</td>
                          <td className="p-2.5 font-bold uppercase" style={{ color: t.side === 'long' ? 'var(--bullish)' : 'var(--bearish)' }}>
                            {t.side}
                          </td>
                          <td className="p-2.5">{formatPrice(t.entryPrice, precision)}</td>
                          <td className="p-2.5">{formatPrice(t.exitPrice, precision)}</td>
                          <td className="p-2.5 font-bold" style={{ color: t.pnlUsd >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}>
                            {t.pnlUsd >= 0 ? '+' : ''}${t.pnlUsd.toFixed(2)} ({t.pnlPercent >= 0 ? '+' : ''}{t.pnlPercent.toFixed(2)}%)
                          </td>
                          <td className="p-2.5 uppercase text-[10px] text-[var(--text-muted)]">{t.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-12 text-center text-[var(--text-muted)] flex flex-col items-center gap-2">
            <Award className="w-8 h-8 opacity-40 text-[var(--accent-primary)]" />
            <span>Click &quot;Run Backtest Simulation&quot; to test performance on {symbol}.</span>
          </div>
        )}
      </div>
    </div>
  );
};
