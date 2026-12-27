import React, { useMemo, useState } from 'react';
import { Code2, Download, LineChart, Play, X } from 'lucide-react';
import { IndicatorConfig, OHLCVBar, Timeframe } from '../types/market';
import { formatPrice, getInstrumentBySymbol } from '../data/instruments';
import {
  BACKTEST_STRATEGIES,
  BacktestDirection,
  BacktestStrategyId,
  runStrategyBacktest,
} from '../utils/backtester';
import { loadSavedCustomScripts } from '../utils/scriptEngine';
import { downloadCsvFile } from '../utils/pendingOrders';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

interface BacktestModalProps {
  symbol: string;
  timeframe: Timeframe;
  bars: OHLCVBar[];
  onApplyIndicatorsToChart: (indicators: IndicatorConfig[]) => void;
  onClose: () => void;
}

export const BacktestModal: React.FC<BacktestModalProps> = ({
  symbol,
  timeframe,
  bars,
  onApplyIndicatorsToChart,
  onClose,
}) => {
  const inst = getInstrumentBySymbol(symbol);
  const swipe = useSwipeDownToClose({ onClose });
  const savedScripts = useMemo(() => loadSavedCustomScripts(), []);
  const [strategyId, setStrategyId] = useState<BacktestStrategyId>('ema_cross');
  const [selectedScriptId, setSelectedScriptId] = useState<string>(() => savedScripts[0]?.id || '');
  const [direction, setDirection] = useState<BacktestDirection>('both');
  const [startingCapital, setStartingCapital] = useState<number>(10000);
  const [positionSizeUsd, setPositionSizeUsd] = useState<number>(2500);
  const [stopLossPct, setStopLossPct] = useState<number>(1.5);
  const [takeProfitPct, setTakeProfitPct] = useState<number>(3.0);
  const [feeBps, setFeeBps] = useState<number>(5);
  const [slippageBps, setSlippageBps] = useState<number>(2);

  const activeScript = useMemo(
    () => savedScripts.find((s) => s.id === selectedScriptId) || savedScripts[0] || null,
    [savedScripts, selectedScriptId]
  );

  const strategyMeta =
    BACKTEST_STRATEGIES.find((s) => s.id === strategyId) || BACKTEST_STRATEGIES[0];

  const result = useMemo(
    () =>
      runStrategyBacktest(bars, {
        strategyId,
        direction,
        startingCapital,
        positionSizeUsd,
        stopLossPct,
        takeProfitPct,
        feeBps,
        slippageBps,
        customScriptCode: strategyId === 'custom_script' ? activeScript?.code : undefined,
      }),
    [bars, strategyId, direction, startingCapital, positionSizeUsd, stopLossPct, takeProfitPct, feeBps, slippageBps, activeScript]
  );

  const chartSvg = useMemo(() => {
    const pts = result.equityCurve;
    if (pts.length < 2) return null;
    const w = 640;
    const h = 160;
    const allVals = pts.flatMap((p) => [p.equity, p.buyHoldEquity, startingCapital]);
    const min = Math.min(...allVals);
    const max = Math.max(...allVals);
    const span = max - min || 1;
    const toX = (idx: number) => (idx / (pts.length - 1)) * w;
    const toY = (val: number) => h - 10 - ((val - min) / span) * (h - 20);

    const eqPath = pts.map((p, idx) => `${toX(idx).toFixed(1)},${toY(p.equity).toFixed(1)}`).join(' ');
    const bhPath = pts
      .map((p, idx) => `${toX(idx).toFixed(1)},${toY(p.buyHoldEquity).toFixed(1)}`)
      .join(' ');
    const baseY = toY(startingCapital);
    return { w, h, eqPath, bhPath, baseY };
  }, [result.equityCurve, startingCapital]);

  const beatsBuyHold = result.netReturnPct > result.buyHoldReturnPct;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={`Strategy Backtester for ${symbol}`}
    >
      <div
        ref={swipe.panelRef}
        className="meridian-modal-enter w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-modal)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          {...swipe.swipeHandlers}
          className="flex items-center justify-between gap-3 px-5 py-3.5 border-b shrink-0 touch-none cursor-grab active:cursor-grabbing select-none"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <LineChart className="w-4 h-4 shrink-0" style={{ color: 'var(--text-secondary)' }} />
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold leading-tight truncate">
                Strategy Backtester — {symbol} ({timeframe})
              </h2>
              <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                {bars.length} bars · ${startingCapital.toLocaleString()} capital · {feeBps} bps fee · {slippageBps} bps slippage
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="meridian-btn-icon w-8 h-8 shrink-0"
            aria-label="Close backtester"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 flex flex-col gap-4 text-xs">
          {/* Strategy Selector + Custom Script Card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
            {BACKTEST_STRATEGIES.map((s) => {
              const active = s.id === strategyId;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setStrategyId(s.id);
                    setStopLossPct(s.defaultSlPct);
                    setTakeProfitPct(s.defaultTpPct);
                  }}
                  className="meridian-pressable p-3 rounded-xl border text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
                  style={{
                    borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                  }}
                >
                  <div
                    className="font-semibold text-[11.5px]"
                    style={{ color: active ? 'var(--accent-primary)' : 'var(--text-primary)' }}
                  >
                    {s.name}
                  </div>
                  <div className="text-[10px] mt-1 line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                    {s.summary}
                  </div>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setStrategyId('custom_script')}
              className="meridian-pressable p-3 rounded-xl border text-left transition-colors hover:bg-[var(--bg-surface-hover)]"
              style={{
                borderColor: strategyId === 'custom_script' ? 'var(--accent-primary)' : 'var(--border-color)',
                backgroundColor: strategyId === 'custom_script' ? 'var(--accent-soft)' : 'var(--bg-surface)',
              }}
            >
              <div
                className="font-semibold text-[11.5px] flex items-center gap-1"
                style={{ color: strategyId === 'custom_script' ? 'var(--accent-primary)' : 'var(--text-primary)' }}
              >
                <Code2 className="w-3.5 h-3.5" />
                My Script
              </div>
              <div className="text-[10px] mt-1 line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                {savedScripts.length > 0
                  ? 'Backtest your saved MeridianScript crossover signals.'
                  : 'Save a script in Indicators → Custom Script first.'}
              </div>
            </button>
          </div>

          {strategyId === 'custom_script' && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-[11px]"
              style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
            >
              {savedScripts.length === 0 ? (
                <span style={{ color: 'var(--text-muted)' }}>
                  No saved scripts found. Create and save one in the Custom Script editor to backtest it here.
                </span>
              ) : (
                <>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    Active script (2 lines = crossover · 1 overlay = price cross · oscillator = midpoint cross):
                  </span>
                  <select
                    value={activeScript?.id || ''}
                    onChange={(e) => setSelectedScriptId(e.target.value)}
                    className="h-8 px-2.5 rounded-lg border text-xs"
                    style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                  >
                    {savedScripts.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.name} ({sc.pane})
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>
          )}

          {/* Parameter Controls */}
          <div
            className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 p-3.5 rounded-2xl border"
            style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
          >
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>Capital ($)</span>
              <input
                type="number"
                min={500}
                step={1000}
                value={startingCapital}
                onChange={(e) => setStartingCapital(Math.max(500, Number(e.target.value) || 10000))}
                className="h-8 px-2.5 rounded-lg border font-mono-tabular text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>Direction</span>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as BacktestDirection)}
                className="h-8 px-2 rounded-lg border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              >
                <option value="both">Long &amp; Short</option>
                <option value="long-only">Long Only</option>
                <option value="short-only">Short Only</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>Trade Size ($)</span>
              <input
                type="number"
                min={100}
                step={250}
                value={positionSizeUsd}
                onChange={(e) => setPositionSizeUsd(Math.max(100, Number(e.target.value) || 100))}
                className="h-8 px-2.5 rounded-lg border font-mono-tabular text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>Stop Loss (%)</span>
              <input
                type="number"
                min={0}
                max={25}
                step={0.25}
                value={stopLossPct}
                onChange={(e) => setStopLossPct(Math.max(0, Number(e.target.value) || 0))}
                className="h-8 px-2.5 rounded-lg border font-mono-tabular text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>Take Profit (%)</span>
              <input
                type="number"
                min={0}
                max={50}
                step={0.25}
                value={takeProfitPct}
                onChange={(e) => setTakeProfitPct(Math.max(0, Number(e.target.value) || 0))}
                className="h-8 px-2.5 rounded-lg border font-mono-tabular text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>Fee (bps)</span>
              <input
                type="number"
                min={0}
                max={50}
                step={1}
                value={feeBps}
                onChange={(e) => setFeeBps(Math.max(0, Number(e.target.value) || 0))}
                className="h-8 px-2.5 rounded-lg border font-mono-tabular text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>Slip (bps)</span>
              <input
                type="number"
                min={0}
                max={50}
                step={1}
                value={slippageBps}
                onChange={(e) => setSlippageBps(Math.max(0, Number(e.target.value) || 0))}
                className="h-8 px-2.5 rounded-lg border font-mono-tabular text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
              />
            </label>
          </div>

          {/* Performance KPI Strip */}
          <div
            className="grid grid-cols-2 sm:grid-cols-6 gap-3 p-3.5 rounded-2xl border font-mono-tabular"
            style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Net Return</div>
              <div
                className="text-sm font-bold"
                style={{ color: result.netPnlUsd >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}
              >
                {result.netReturnPct >= 0 ? '+' : ''}
                {result.netReturnPct.toFixed(2)}%
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                {result.netPnlUsd >= 0 ? '+' : ''}${result.netPnlUsd.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>vs Buy &amp; Hold</div>
              <div
                className="text-sm font-bold"
                style={{ color: beatsBuyHold ? 'var(--bullish)' : 'var(--text-secondary)' }}
              >
                {result.buyHoldReturnPct >= 0 ? '+' : ''}
                {result.buyHoldReturnPct.toFixed(2)}%
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {beatsBuyHold ? 'Outperformed' : 'Underperformed'}
              </div>
            </div>
            <div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Win Rate</div>
              <div className="text-sm font-bold">{result.winRatePct.toFixed(1)}%</div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {result.trades.length} trades
              </div>
            </div>
            <div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Profit Factor</div>
              <div className="text-sm font-bold">
                {result.profitFactor === Infinity ? '∞' : result.profitFactor.toFixed(2)}
              </div>
            </div>
            <div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Max Drawdown</div>
              <div className="text-sm font-bold" style={{ color: 'var(--bearish)' }}>
                -{result.maxDrawdownPct.toFixed(2)}%
              </div>
            </div>
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => {
                  if (strategyId === 'custom_script' && activeScript) {
                    onApplyIndicatorsToChart([
                      {
                        uid: `script-${Date.now()}`,
                        id: 'script',
                        name: activeScript.name,
                        category: activeScript.pane,
                        visible: true,
                        color: '#b45309',
                        lineWidth: 2,
                        params: {},
                        scriptCode: activeScript.code,
                        scriptName: activeScript.name,
                        scriptPane: activeScript.pane,
                      },
                    ]);
                  } else {
                    onApplyIndicatorsToChart(strategyMeta.buildIndicators());
                  }
                  onClose();
                }}
                disabled={strategyId === 'custom_script' && !activeScript}
                className="meridian-btn-primary h-8 px-3.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
              >
                <Play className="w-3 h-3" />
                Plot on Chart
              </button>
            </div>
          </div>

          {/* Equity Curve SVG */}
          <div
            className="p-3.5 rounded-2xl border"
            style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between mb-2 text-[11px]">
              <span className="font-semibold">Equity Curve vs. Buy &amp; Hold</span>
              <div className="flex items-center gap-3 text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                <span className="flex items-center gap-1">
                  <span
                    className="inline-block w-3 h-0.5"
                    style={{ backgroundColor: result.netPnlUsd >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}
                  />
                  Strategy
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block w-3 h-0.5 border-t border-dashed" style={{ borderColor: 'var(--text-muted)' }} />
                  Buy &amp; Hold
                </span>
              </div>
            </div>
            {chartSvg ? (
              <svg
                viewBox={`0 0 ${chartSvg.w} ${chartSvg.h}`}
                className="w-full h-36 overflow-visible"
                preserveAspectRatio="none"
              >
                <line
                  x1={0}
                  y1={chartSvg.baseY}
                  x2={chartSvg.w}
                  y2={chartSvg.baseY}
                  stroke="var(--border-color)"
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
                <polyline
                  fill="none"
                  stroke="var(--text-muted)"
                  strokeWidth={1.25}
                  strokeDasharray="4 3"
                  points={chartSvg.bhPath}
                  opacity={0.7}
                />
                <polyline
                  fill="none"
                  stroke={result.netPnlUsd >= 0 ? 'var(--bullish)' : 'var(--bearish)'}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={chartSvg.eqPath}
                />
              </svg>
            ) : (
              <div className="h-32 flex items-center justify-center text-xs" style={{ color: 'var(--text-muted)' }}>
                Load at least 30 candles on the chart to run the strategy simulation.
              </div>
            )}
          </div>

          {/* Simulated Trades Log */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <div className="font-semibold">
                Simulated Trade Ledger ({result.trades.length})
              </div>
              <button
                type="button"
                onClick={() => {
                  const stratName =
                    strategyId === 'custom_script' && activeScript
                      ? activeScript.name
                      : strategyMeta.name;
                  downloadCsvFile(
                    `meridian-backtest-${symbol}-${timeframe}.csv`,
                    ['ID', 'Strategy', 'Side', 'Entry Time', 'Exit Time', 'Entry Price', 'Exit Price', 'Reason', 'Net PnL USD', 'Return %'],
                    result.trades.map((t) => [
                      t.id,
                      stratName,
                      t.side.toUpperCase(),
                      new Date(t.entryTime * 1000).toISOString(),
                      new Date(t.exitTime * 1000).toISOString(),
                      t.entryPrice,
                      t.exitPrice,
                      t.reason,
                      t.pnlUsd.toFixed(2),
                      t.pnlPct.toFixed(2),
                    ])
                  );
                }}
                disabled={result.trades.length === 0}
                className="meridian-btn-secondary h-7 px-3 rounded-full flex items-center gap-1 text-[11px] font-medium disabled:opacity-40"
              >
                <Download className="w-3 h-3" />
                Export CSV
              </button>
            </div>
            {result.trades.length === 0 ? (
              <div
                className="p-5 text-center rounded-xl border border-dashed"
                style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
              >
                No strategy signals triggered in the loaded bar window. Try another timeframe or strategy.
              </div>
            ) : (
              <div
                className="border rounded-xl divide-y max-h-52 overflow-y-auto overflow-hidden font-mono-tabular text-[11px]"
                style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
              >
                <div
                  className="grid grid-cols-5 px-3 py-1.5 text-[10px] font-semibold sticky top-0"
                  style={{ backgroundColor: 'var(--bg-sidebar)', color: 'var(--text-muted)' }}
                >
                  <span>Side</span>
                  <span>Entry</span>
                  <span>Exit</span>
                  <span>Reason</span>
                  <span className="text-right">Net PnL</span>
                </div>
                {result.trades.slice(0, 60).map((t) => (
                  <div
                    key={t.id}
                    className="grid grid-cols-5 items-center px-3 py-1.5"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    <span
                      className="font-semibold uppercase"
                      style={{ color: t.side === 'long' ? 'var(--bullish)' : 'var(--bearish)' }}
                    >
                      {t.side}
                    </span>
                    <span>{formatPrice(t.entryPrice, inst.precision)}</span>
                    <span>{formatPrice(t.exitPrice, inst.precision)}</span>
                    <span className="uppercase text-[10px]" style={{ color: 'var(--text-secondary)' }}>
                      {t.reason}
                    </span>
                    <span
                      className="text-right font-semibold"
                      style={{ color: t.pnlUsd >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}
                    >
                      {t.pnlUsd >= 0 ? '+' : ''}${t.pnlUsd.toFixed(2)} ({t.pnlPct >= 0 ? '+' : ''}
                      {t.pnlPct.toFixed(1)}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
