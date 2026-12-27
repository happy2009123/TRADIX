import React, { useMemo, useState } from 'react';
import { Download, RotateCcw, Trash2, TrendingDown, TrendingUp, X } from 'lucide-react';
import { PaperAccount, PaperTrade } from '../types/market';
import { formatPrice, getInstrumentBySymbol } from '../data/instruments';
import { marketAdapter } from '../data/marketAdapter';
import {
  exportPaperTradesCsv,
  PendingOrderType,
  PendingPaperOrder,
} from '../utils/pendingOrders';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

interface PaperTradingModalProps {
  activeSymbol: string;
  currentPrice: number;
  isReplayPrice?: boolean;
  account: PaperAccount;
  onPlaceTrade: (params: {
    symbol: string;
    side: 'long' | 'short';
    notionalUsd: number;
    entryPrice: number;
    stopLoss?: number;
    takeProfit?: number;
    note?: string;
  }) => void;
  onUpdateTrade?: (
    tradeId: string,
    patch: { stopLoss?: number; takeProfit?: number; note?: string }
  ) => void;
  onCloseTrade: (tradeId: string, exitPrice: number) => void;
  pendingOrders?: PendingPaperOrder[];
  onPlacePendingOrder?: (order: Omit<PendingPaperOrder, 'id' | 'createdAt'>) => void;
  onCancelPendingOrder?: (orderId: string) => void;
  onResetAccount: () => void;
  onSelectSymbol?: (symbol: string) => void;
  onClose: () => void;
}

export const PaperTradingModal: React.FC<PaperTradingModalProps> = ({
  activeSymbol,
  currentPrice,
  isReplayPrice = false,
  account,
  onPlaceTrade,
  onUpdateTrade,
  onCloseTrade,
  pendingOrders = [],
  onPlacePendingOrder,
  onCancelPendingOrder,
  onResetAccount,
  onSelectSymbol,
  onClose,
}) => {
  const inst = getInstrumentBySymbol(activeSymbol);
  const swipe = useSwipeDownToClose({ onClose });
  const [tab, setTab] = useState<'order' | 'positions' | 'pending' | 'journal' | 'analytics'>('order');
  const [side, setSide] = useState<'long' | 'short'>('long');
  const [orderType, setOrderType] = useState<'market' | PendingOrderType>('market');
  const [triggerPriceInput, setTriggerPriceInput] = useState('');
  const [feeBpsInput, setFeeBpsInput] = useState('5');
  const [notional, setNotional] = useState('1000');
  const [slInput, setSlInput] = useState('');
  const [tpInput, setTpInput] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editingTradeId, setEditingTradeId] = useState<string | null>(null);
  const [editSlInput, setEditSlInput] = useState('');
  const [editTpInput, setEditTpInput] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const openTrades = useMemo(
    () => account.trades.filter((t) => t.status === 'open'),
    [account.trades]
  );
  const closedTrades = useMemo(
    () => account.trades.filter((t) => t.status === 'closed'),
    [account.trades]
  );

  const getLivePrice = (sym: string): number => {
    if (sym.toUpperCase() === activeSymbol.toUpperCase() && currentPrice > 0) {
      return currentPrice;
    }
    const q = marketAdapter.getDailyQuote(sym);
    return q.last > 0 ? q.last : 0;
  };

  const unrealizedPnl = useMemo(() => {
    let total = 0;
    for (const tr of openTrades) {
      const px = getLivePrice(tr.symbol);
      if (px > 0) {
        const dir = tr.side === 'long' ? 1 : -1;
        total += (px - tr.entryPrice) * tr.qty * dir;
      }
    }
    return total;
  }, [openTrades, activeSymbol, currentPrice]);

  const stats = useMemo(() => {
    const realized = closedTrades.reduce((sum, t) => sum + (t.realizedPnl || 0), 0);
    const wins = closedTrades.filter((t) => (t.realizedPnl || 0) > 0);
    const losses = closedTrades.filter((t) => (t.realizedPnl || 0) < 0);
    const winRate = closedTrades.length > 0 ? (wins.length / closedTrades.length) * 100 : 0;
    const grossProfit = wins.reduce((s, t) => s + (t.realizedPnl || 0), 0);
    const grossLoss = Math.abs(losses.reduce((s, t) => s + (t.realizedPnl || 0), 0));
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? Infinity : 0;
    return { realized, winRate, profitFactor, count: closedTrades.length };
  }, [closedTrades]);

  const analytics = useMemo(() => {
    const sortedClosed = [...closedTrades].sort(
      (a, b) => (a.closedAt || a.openedAt) - (b.closedAt || b.openedAt)
    );
    let running = account.startingBalance;
    let peak = running;
    let maxDrawdownPct = 0;
    const equityPoints: number[] = [running];

    let bestTrade = 0;
    let worstTrade = 0;
    const longList: PaperTrade[] = [];
    const shortList: PaperTrade[] = [];
    const byTag: Record<string, { count: number; wins: number; pnl: number }> = {};
    const bySymbol: Record<string, { count: number; wins: number; pnl: number }> = {};

    for (const tr of sortedClosed) {
      const pnl = tr.realizedPnl || 0;
      running += pnl;
      equityPoints.push(running);
      if (running > peak) peak = running;
      const dd = peak > 0 ? ((peak - running) / peak) * 100 : 0;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;

      if (pnl > bestTrade) bestTrade = pnl;
      if (pnl < worstTrade) worstTrade = pnl;

      if (tr.side === 'long') longList.push(tr);
      else shortList.push(tr);

      const tagMatch = tr.note?.trim().match(/^\[([^\]]+)\]/);
      const tagKey = tagMatch ? tagMatch[1] : 'Untagged';
      if (!byTag[tagKey]) byTag[tagKey] = { count: 0, wins: 0, pnl: 0 };
      byTag[tagKey].count += 1;
      if (pnl > 0) byTag[tagKey].wins += 1;
      byTag[tagKey].pnl += pnl;

      if (!bySymbol[tr.symbol]) bySymbol[tr.symbol] = { count: 0, wins: 0, pnl: 0 };
      bySymbol[tr.symbol].count += 1;
      if (pnl > 0) bySymbol[tr.symbol].wins += 1;
      bySymbol[tr.symbol].pnl += pnl;
    }

    const wins = sortedClosed.filter((t) => (t.realizedPnl || 0) > 0);
    const losses = sortedClosed.filter((t) => (t.realizedPnl || 0) < 0);
    const avgWin =
      wins.length > 0 ? wins.reduce((s, t) => s + (t.realizedPnl || 0), 0) / wins.length : 0;
    const avgLoss =
      losses.length > 0
        ? Math.abs(losses.reduce((s, t) => s + (t.realizedPnl || 0), 0)) / losses.length
        : 0;
    const expectancy = sortedClosed.length > 0 ? stats.realized / sortedClosed.length : 0;

    const summarizeSide = (list: PaperTrade[]) => {
      const w = list.filter((t) => (t.realizedPnl || 0) > 0).length;
      const pnl = list.reduce((s, t) => s + (t.realizedPnl || 0), 0);
      return {
        count: list.length,
        winRate: list.length > 0 ? (w / list.length) * 100 : 0,
        pnl,
      };
    };

    return {
      equityPoints,
      maxDrawdownPct,
      avgWin,
      avgLoss,
      expectancy,
      bestTrade,
      worstTrade,
      longStats: summarizeSide(longList),
      shortStats: summarizeSide(shortList),
      tagRows: Object.entries(byTag)
        .map(([tag, v]) => ({ tag, ...v, winRate: (v.wins / v.count) * 100 }))
        .sort((a, b) => b.pnl - a.pnl),
      symbolRows: Object.entries(bySymbol)
        .map(([symbol, v]) => ({ symbol, ...v, winRate: (v.wins / v.count) * 100 }))
        .sort((a, b) => b.pnl - a.pnl)
        .slice(0, 6),
    };
  }, [closedTrades, account.startingBalance, stats.realized]);

  const equity = account.balance + unrealizedPnl;
  const totalReturnPct =
    account.startingBalance > 0
      ? ((equity - account.startingBalance) / account.startingBalance) * 100
      : 0;

  const applyQuickBracket = (slPct: number, tpPct: number) => {
    if (!currentPrice || currentPrice <= 0) return;
    const slPrice = side === 'long' ? currentPrice * (1 - slPct) : currentPrice * (1 + slPct);
    const tpPrice = side === 'long' ? currentPrice * (1 + tpPct) : currentPrice * (1 - tpPct);
    setSlInput(slPrice.toFixed(inst.precision));
    setTpInput(tpPrice.toFixed(inst.precision));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!currentPrice || currentPrice <= 0) {
      setError('Waiting for live price before placing an order.');
      return;
    }
    const usd = Number(notional);
    if (!Number.isFinite(usd) || usd <= 0) {
      setError('Enter a valid USD order size.');
      return;
    }
    if (usd > equity * 5) {
      setError('Order size exceeds 5x simulated equity.');
      return;
    }
    const sl = slInput.trim() ? Number(slInput) : undefined;
    const tp = tpInput.trim() ? Number(tpInput) : undefined;
    if (sl !== undefined && (!Number.isFinite(sl) || sl < 0)) {
      setError('Stop-loss must be zero or a positive price.');
      return;
    }
    if (tp !== undefined && (!Number.isFinite(tp) || tp < 0)) {
      setError('Take-profit must be zero or a positive price.');
      return;
    }

    const feeBps = Math.max(0, Math.min(100, Number(feeBpsInput) || 0));

    if (orderType !== 'market' && onPlacePendingOrder) {
      const trig = Number(triggerPriceInput);
      if (!Number.isFinite(trig) || trig <= 0) {
        setError(`Enter a valid ${orderType} trigger price.`);
        return;
      }
      onPlacePendingOrder({
        symbol: activeSymbol,
        side,
        orderType,
        triggerPrice: trig,
        notionalUsd: usd,
        stopLoss: sl,
        takeProfit: tp,
        feeBps,
        note: note.trim() || undefined,
      });
      setTriggerPriceInput('');
      setSlInput('');
      setTpInput('');
      setNote('');
      setTab('pending');
      return;
    }

    // Apply realistic slippage/fee modeling on market entry
    const slipRate = feeBps / 10000;
    const fillPrice = side === 'long' ? currentPrice * (1 + slipRate) : currentPrice * (1 - slipRate);
    const feeNote = feeBps > 0 ? `${feeBps}bps` : '';
    const fullNote = [note.trim(), feeNote ? `[sim ${feeNote}]` : ''].filter(Boolean).join(' ');

    onPlaceTrade({
      symbol: activeSymbol,
      side,
      notionalUsd: usd,
      entryPrice: Number(fillPrice.toFixed(inst.precision + 1)),
      stopLoss: sl,
      takeProfit: tp,
      note: fullNote || undefined,
    });
    setSlInput('');
    setTpInput('');
    setNote('');
    setTab('positions');
  };

  const handleSaveEditLevels = (tr: PaperTrade) => {
    if (!onUpdateTrade) return;
    setEditError(null);
    const nextSl = editSlInput.trim() ? Number(editSlInput) : undefined;
    const nextTp = editTpInput.trim() ? Number(editTpInput) : undefined;
    if (nextSl !== undefined && (!Number.isFinite(nextSl) || nextSl < 0)) {
      setEditError('Stop-loss must be zero or positive.');
      return;
    }
    if (nextTp !== undefined && (!Number.isFinite(nextTp) || nextTp < 0)) {
      setEditError('Take-profit must be zero or positive.');
      return;
    }
    onUpdateTrade(tr.id, { stopLoss: nextSl, takeProfit: nextTp });
    setEditingTradeId(null);
  };

  const renderTradeRow = (tr: PaperTrade, isOpen: boolean) => {
    const tInst = getInstrumentBySymbol(tr.symbol);
    const livePx = isOpen ? getLivePrice(tr.symbol) || tr.entryPrice : tr.exitPrice || tr.entryPrice;
    const dir = tr.side === 'long' ? 1 : -1;
    const pnl = isOpen ? (livePx - tr.entryPrice) * tr.qty * dir : tr.realizedPnl || 0;
    const pnlPct = tr.notionalUsd > 0 ? (pnl / tr.notionalUsd) * 100 : 0;
    const isEditing = isOpen && editingTradeId === tr.id;
    return (
      <div
        key={tr.id}
        className="flex flex-col gap-2 px-3 py-2 text-xs"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  onSelectSymbol?.(tr.symbol);
                  onClose();
                }}
                className="font-semibold hover:underline"
              >
                {tr.symbol}
              </button>
              <span
                className="text-[10px] font-semibold uppercase"
                style={{ color: tr.side === 'long' ? 'var(--bullish)' : 'var(--bearish)' }}
              >
                {tr.side}
              </span>
              <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                ${tr.notionalUsd.toFixed(0)} @ {formatPrice(tr.entryPrice, tInst.precision)}
              </span>
              {!isOpen && tr.exitReason && (
                <span className="text-[10px] uppercase" style={{ color: 'var(--text-muted)' }}>
                  · {tr.exitReason}
                </span>
              )}
            </div>
            {(tr.stopLoss || tr.takeProfit || tr.note) && (
              <div className="text-[10px] font-mono-tabular truncate" style={{ color: 'var(--text-muted)' }}>
                {tr.takeProfit ? `TP ${formatPrice(tr.takeProfit, tInst.precision)} ` : ''}
                {tr.stopLoss ? `SL ${formatPrice(tr.stopLoss, tInst.precision)} ` : ''}
                {tr.note ? `· ${tr.note}` : ''}
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="text-right font-mono-tabular mr-1">
              <div
                className="font-semibold"
                style={{ color: pnl >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}
              >
                {pnl >= 0 ? '+' : ''}${pnl.toFixed(2)}
              </div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                {pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(2)}%
              </div>
            </div>
            {isOpen && onUpdateTrade && (
              <button
                type="button"
                onClick={() => {
                  if (isEditing) {
                    setEditingTradeId(null);
                    setEditError(null);
                  } else {
                    setEditingTradeId(tr.id);
                    setEditSlInput(tr.stopLoss ? String(tr.stopLoss) : '');
                    setEditTpInput(tr.takeProfit ? String(tr.takeProfit) : '');
                    setEditError(null);
                  }
                }}
                className="meridian-btn-secondary h-7 px-2.5 rounded-full text-[11px] font-medium whitespace-nowrap"
              >
                {isEditing ? 'Cancel' : 'SL/TP'}
              </button>
            )}
            {isOpen && (
              <button
                type="button"
                onClick={() => onCloseTrade(tr.id, livePx)}
                className="meridian-btn-soft h-7 px-2.5 rounded-full text-[11px] font-semibold whitespace-nowrap"
              >
                Close
              </button>
            )}
          </div>
        </div>

        {isEditing && (
          <div
            className="flex flex-wrap items-end gap-2 p-2.5 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
          >
            <label className="flex flex-col gap-0.5 flex-1 min-w-[100px]">
              <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>Take Profit</span>
              <input
                type="number"
                step="any"
                value={editTpInput}
                onChange={(e) => setEditTpInput(e.target.value)}
                placeholder="None"
                className="h-8 px-2.5 rounded-lg border font-mono-tabular text-[11px] focus:outline-none focus:border-[var(--accent-primary)]"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
              />
            </label>
            <label className="flex flex-col gap-0.5 flex-1 min-w-[100px]">
              <span className="text-[10px] font-medium" style={{ color: 'var(--text-muted)' }}>Stop Loss</span>
              <input
                type="number"
                step="any"
                value={editSlInput}
                onChange={(e) => setEditSlInput(e.target.value)}
                placeholder="None"
                className="h-8 px-2.5 rounded-lg border font-mono-tabular text-[11px] focus:outline-none focus:border-[var(--accent-primary)]"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
              />
            </label>
            <button
              type="button"
              onClick={() => handleSaveEditLevels(tr)}
              className="meridian-btn-primary h-8 px-3.5 rounded-full text-[11px] font-semibold shrink-0"
            >
              Save
            </button>
            {editError && (
              <div className="w-full text-[10px]" style={{ color: 'var(--bearish)' }}>
                {editError}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Paper Trading and PnL Journal"
    >
      <div
        ref={swipe.panelRef}
        className="meridian-modal-enter w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl border overflow-hidden"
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
            <TrendingUp className="w-4 h-4 shrink-0" style={{ color: 'var(--text-secondary)' }} />
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold leading-tight truncate">Paper Trading &amp; PnL Journal</h2>
              <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                {isReplayPrice
                  ? 'Bar Replay mode active — orders execute at the current replay candle close'
                  : 'Simulated execution on live prices — drag SL/TP lines directly on chart'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="meridian-btn-icon w-8 h-8 shrink-0"
            aria-label="Close paper trading"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Account Summary Strip */}
        <div
          className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-5 py-3 border-b text-xs font-mono-tabular shrink-0"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div
            className="px-3 py-2 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
          >
            <div className="text-[10px] font-sans" style={{ color: 'var(--text-muted)' }}>Equity</div>
            <div className="font-bold mt-0.5">
              ${equity.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </div>
          </div>
          <div
            className="px-3 py-2 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
          >
            <div className="text-[10px] font-sans" style={{ color: 'var(--text-muted)' }}>Unrealized</div>
            <div
              className="font-bold mt-0.5"
              style={{ color: unrealizedPnl >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}
            >
              {unrealizedPnl >= 0 ? '+' : ''}${unrealizedPnl.toFixed(2)}
            </div>
          </div>
          <div
            className="px-3 py-2 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
          >
            <div className="text-[10px] font-sans" style={{ color: 'var(--text-muted)' }}>Win Rate</div>
            <div className="font-bold mt-0.5">{stats.winRate.toFixed(0)}% ({stats.count})</div>
          </div>
          <div
            className="px-3 py-2 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
          >
            <div className="text-[10px] font-sans" style={{ color: 'var(--text-muted)' }}>Total Return</div>
            <div
              className="font-bold mt-0.5"
              style={{ color: totalReturnPct >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}
            >
              {totalReturnPct >= 0 ? '+' : ''}{totalReturnPct.toFixed(2)}%
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div
          className="flex items-center justify-between gap-2 px-5 py-2.5 border-b shrink-0"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {([
              { id: 'order', label: 'New Order' },
              { id: 'positions', label: `Open (${openTrades.length})` },
              { id: 'pending', label: `Pending (${pendingOrders.length})` },
              { id: 'journal', label: `Journal (${closedTrades.length})` },
              { id: 'analytics', label: 'Analytics' },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`meridian-pressable h-7 px-3 rounded-full text-xs font-medium whitespace-nowrap ${
                  tab === t.id ? 'meridian-pill-active font-semibold' : 'hover:bg-[var(--bg-surface-hover)]'
                }`}
                style={tab !== t.id ? { color: 'var(--text-secondary)' } : undefined}
              >
                {t.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onResetAccount}
            className="meridian-btn-secondary flex items-center gap-1 h-7 px-3 rounded-full text-[11px] font-medium shrink-0"
            title="Reset paper account to $100,000"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 text-xs">
          {tab === 'order' && (
            <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
              <div
                className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
              >
                <span className="font-bold text-sm">{activeSymbol}</span>
                <span className="font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
                  {isReplayPrice ? 'Replay Price: ' : 'Market Price: '}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {currentPrice > 0 ? formatPrice(currentPrice, inst.precision) : '—'}
                  </strong>
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSide('long')}
                  className="meridian-pressable h-10 rounded-xl border font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  style={{
                    backgroundColor: side === 'long' ? 'var(--bullish-soft)' : 'var(--bg-surface)',
                    borderColor: side === 'long' ? 'var(--bullish)' : 'var(--border-color)',
                    color: side === 'long' ? 'var(--bullish)' : 'var(--text-secondary)',
                  }}
                >
                  <TrendingUp className="w-4 h-4" />
                  Buy / Long
                </button>
                <button
                  type="button"
                  onClick={() => setSide('short')}
                  className="meridian-pressable h-10 rounded-xl border font-semibold flex items-center justify-center gap-1.5 transition-colors"
                  style={{
                    backgroundColor: side === 'short' ? 'var(--bearish-soft)' : 'var(--bg-surface)',
                    borderColor: side === 'short' ? 'var(--bearish)' : 'var(--border-color)',
                    color: side === 'short' ? 'var(--bearish)' : 'var(--text-secondary)',
                  }}
                >
                  <TrendingDown className="w-4 h-4" />
                  Sell / Short
                </button>
              </div>

              {/* Order Type Selector: Market / Limit / Stop + Fee/Slippage bps */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div
                  className="sm:col-span-2 grid grid-cols-3 gap-1 p-1 rounded-xl border"
                  style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                >
                  {(['market', 'limit', 'stop'] as const).map((t) => {
                    const active = orderType === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setOrderType(t);
                          if (t !== 'market' && !triggerPriceInput && currentPrice > 0) {
                            const suggested =
                              t === 'limit'
                                ? side === 'long'
                                  ? currentPrice * 0.995
                                  : currentPrice * 1.005
                                : side === 'long'
                                  ? currentPrice * 1.005
                                  : currentPrice * 0.995;
                            setTriggerPriceInput(suggested.toFixed(inst.precision));
                          }
                        }}
                        className="meridian-pressable h-7 rounded-lg text-[11px] font-semibold capitalize transition-colors"
                        style={{
                          backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                          color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                        }}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
                <label
                  className="flex items-center justify-between gap-1.5 px-3 h-9 rounded-xl border text-[11px]"
                  style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                >
                  <span style={{ color: 'var(--text-muted)' }}>Slip/Fee bps</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={feeBpsInput}
                    onChange={(e) => setFeeBpsInput(e.target.value)}
                    className="w-12 text-right font-mono-tabular bg-transparent focus:outline-none"
                  />
                </label>
              </div>

              {orderType !== 'market' && (
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {orderType === 'limit' ? 'Limit Fill Price' : 'Stop-Entry Trigger Price'} (auto-executes while live)
                  </span>
                  <input
                    type="number"
                    step="any"
                    value={triggerPriceInput}
                    onChange={(e) => setTriggerPriceInput(e.target.value)}
                    placeholder={currentPrice > 0 ? currentPrice.toFixed(inst.precision) : 'Price'}
                    className="h-9 px-3 rounded-xl border font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    required
                  />
                </label>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {[500, 1000, 2500, 5000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setNotional(String(amt))}
                      className="meridian-pressable h-7 px-2.5 rounded-full border font-mono-tabular text-[11px] font-medium hover:bg-[var(--bg-surface-hover)]"
                      style={{
                        borderColor:
                          Number(notional) === amt ? 'var(--accent-primary)' : 'var(--border-color)',
                        backgroundColor:
                          Number(notional) === amt ? 'var(--accent-soft)' : 'var(--bg-surface)',
                        color:
                          Number(notional) === amt ? 'var(--accent-primary)' : 'var(--text-secondary)',
                      }}
                    >
                      ${amt >= 1000 ? `${amt / 1000}k` : amt}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyQuickBracket(0.01, 0.02)}
                    className="meridian-btn-secondary h-7 px-2.5 rounded-full text-[11px] font-mono-tabular"
                    title="Auto-fill 1% Stop Loss and 2% Take Profit"
                  >
                    1% / 2%
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickBracket(0.015, 0.03)}
                    className="meridian-btn-secondary h-7 px-2.5 rounded-full text-[11px] font-mono-tabular"
                    title="Auto-fill 1.5% Stop Loss and 3% Take Profit"
                  >
                    1.5% / 3%
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Size (USD)
                  </span>
                  <input
                    type="number"
                    min={1}
                    step="any"
                    value={notional}
                    onChange={(e) => setNotional(e.target.value)}
                    className="h-9 px-3 rounded-xl border font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Take Profit (optional)
                  </span>
                  <input
                    type="number"
                    step="any"
                    value={tpInput}
                    onChange={(e) => setTpInput(e.target.value)}
                    placeholder={
                      currentPrice > 0
                        ? formatPrice(
                            side === 'long' ? currentPrice * 1.02 : currentPrice * 0.98,
                            inst.precision
                          )
                        : 'TP price'
                    }
                    className="h-9 px-3 rounded-xl border font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                    Stop Loss (optional)
                  </span>
                  <input
                    type="number"
                    step="any"
                    value={slInput}
                    onChange={(e) => setSlInput(e.target.value)}
                    placeholder={
                      currentPrice > 0
                        ? formatPrice(
                            side === 'long' ? currentPrice * 0.99 : currentPrice * 1.01,
                            inst.precision
                          )
                        : 'SL price'
                    }
                    className="h-9 px-3 rounded-xl border font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                  />
                </label>
              </div>

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Trade setup note (e.g. [Breakout] Retest of level)"
                className="h-9 px-3 rounded-xl border focus:outline-none focus:border-[var(--accent-primary)]"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
              />

              {error && (
                <p className="text-[11px]" style={{ color: 'var(--bearish)' }}>
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="meridian-pressable h-10 rounded-full text-xs font-semibold text-white shadow-sm"
                style={{
                  backgroundColor: side === 'long' ? 'var(--bullish)' : 'var(--bearish)',
                }}
              >
                {orderType === 'market'
                  ? `Place ${side === 'long' ? 'Long' : 'Short'} Market Order · $${Number(notional || 0).toFixed(0)}`
                  : `Queue ${orderType.toUpperCase()} ${side === 'long' ? 'Long' : 'Short'} @ ${triggerPriceInput || '—'}`}
              </button>
            </form>
          )}

          {tab === 'positions' && (
            <div
              className="divide-y border rounded-xl overflow-hidden"
              style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
            >
              {openTrades.length === 0 ? (
                <div className="py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                  No open paper positions.
                </div>
              ) : (
                openTrades.map((tr) => renderTradeRow(tr, true))
              )}
            </div>
          )}

          {tab === 'pending' && (
            <div
              className="divide-y border rounded-xl overflow-hidden"
              style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
            >
              {pendingOrders.length === 0 ? (
                <div className="py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                  No pending limit or stop orders. Create one from New Order.
                </div>
              ) : (
                pendingOrders.map((ord) => {
                  const oInst = getInstrumentBySymbol(ord.symbol);
                  return (
                    <div
                      key={ord.id}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold">{ord.symbol}</span>
                          <span
                            className="text-[10px] font-semibold uppercase"
                            style={{ color: ord.side === 'long' ? 'var(--bullish)' : 'var(--bearish)' }}
                          >
                            {ord.orderType} {ord.side}
                          </span>
                          <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            ${ord.notionalUsd.toFixed(0)} @ {formatPrice(ord.triggerPrice, oInst.precision)}
                          </span>
                        </div>
                        {(ord.takeProfit !== undefined || ord.stopLoss !== undefined || ord.note) && (
                          <div className="text-[10px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
                            {ord.takeProfit !== undefined ? `TP ${formatPrice(ord.takeProfit, oInst.precision)} ` : ''}
                            {ord.stopLoss !== undefined ? `SL ${formatPrice(ord.stopLoss, oInst.precision)} ` : ''}
                            {ord.note ? `· ${ord.note}` : ''}
                          </div>
                        )}
                      </div>
                      {onCancelPendingOrder && (
                        <button
                          type="button"
                          onClick={() => onCancelPendingOrder(ord.id)}
                          className="meridian-btn-secondary h-7 px-2.5 rounded-full text-[11px] flex items-center gap-1 shrink-0 hover:!bg-[var(--bearish-soft)]"
                          style={{ color: 'var(--bearish)' }}
                        >
                          <Trash2 className="w-3 h-3" />
                          Cancel
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'journal' && (
            <div className="flex flex-col gap-3">
              <div
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border font-mono-tabular text-[11px]"
                style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Realized: </span>
                    <strong style={{ color: stats.realized >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}>
                      {stats.realized >= 0 ? '+' : ''}${stats.realized.toFixed(2)}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Profit Factor: </span>
                    <strong>{stats.profitFactor === Infinity ? '∞' : stats.profitFactor.toFixed(2)}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Closed: </span>
                    <strong>{stats.count}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => exportPaperTradesCsv(account.trades)}
                  disabled={account.trades.length === 0}
                  className="meridian-btn-secondary h-7 px-3 rounded-full flex items-center gap-1 text-[11px] font-sans font-medium disabled:opacity-40"
                  title="Export all paper trades as CSV"
                >
                  <Download className="w-3 h-3" />
                  Export CSV
                </button>
              </div>
              <div
                className="divide-y border rounded-xl overflow-hidden"
                style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
              >
                {closedTrades.length === 0 ? (
                  <div className="py-10 text-center" style={{ color: 'var(--text-muted)' }}>
                    Closed trades will appear here automatically.
                  </div>
                ) : (
                  closedTrades.map((tr) => renderTradeRow(tr, false))
                )}
              </div>
            </div>
          )}

          {tab === 'analytics' && (
            <div className="flex flex-col gap-3">
              {closedTrades.length === 0 ? (
                <div
                  className="py-10 text-center rounded-xl border border-dashed"
                  style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
                >
                  Close at least one paper trade to unlock realized equity curve, expectancy, Long/Short stats, and setup tag performance.
                </div>
              ) : (
                <>
                  {/* Realized Equity Curve SVG */}
                  <div
                    className="p-3.5 rounded-2xl border"
                    style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold">Realized Equity Curve</span>
                      <span
                        className="font-mono-tabular font-semibold"
                        style={{ color: stats.realized >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}
                      >
                        {stats.realized >= 0 ? '+' : ''}${stats.realized.toFixed(2)} net
                      </span>
                    </div>
                    {(() => {
                      const pts = analytics.equityPoints;
                      const w = 560;
                      const h = 110;
                      const min = Math.min(...pts, account.startingBalance);
                      const max = Math.max(...pts, account.startingBalance);
                      const span = max - min || 1;
                      const toX = (i: number) => (i / Math.max(1, pts.length - 1)) * w;
                      const toY = (v: number) => h - 8 - ((v - min) / span) * (h - 16);
                      const poly = pts
                        .map((v, i) => `${toX(i).toFixed(1)},${toY(v).toFixed(1)}`)
                        .join(' ');
                      const baseY = toY(account.startingBalance);
                      const positive = stats.realized >= 0;
                      return (
                        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-28 block">
                          <line
                            x1={0}
                            y1={baseY}
                            x2={w}
                            y2={baseY}
                            stroke="var(--border-color)"
                            strokeDasharray="4 4"
                            strokeWidth="1"
                          />
                          <polyline
                            fill="none"
                            stroke={positive ? 'var(--bullish)' : 'var(--bearish)'}
                            strokeWidth="2"
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            points={poly}
                          />
                        </svg>
                      );
                    })()}
                  </div>

                  {/* Core Performance KPIs */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono-tabular">
                    <div
                      className="p-3 rounded-xl border"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    >
                      <div className="text-[10px] font-sans" style={{ color: 'var(--text-muted)' }}>Expectancy / Trade</div>
                      <div
                        className="font-semibold mt-0.5"
                        style={{ color: analytics.expectancy >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}
                      >
                        {analytics.expectancy >= 0 ? '+' : ''}${analytics.expectancy.toFixed(2)}
                      </div>
                    </div>
                    <div
                      className="p-3 rounded-xl border"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    >
                      <div className="text-[10px] font-sans" style={{ color: 'var(--text-muted)' }}>Profit Factor</div>
                      <div className="font-semibold mt-0.5">
                        {stats.profitFactor === Infinity ? '∞' : stats.profitFactor.toFixed(2)}
                      </div>
                    </div>
                    <div
                      className="p-3 rounded-xl border"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    >
                      <div className="text-[10px] font-sans" style={{ color: 'var(--text-muted)' }}>Avg Win / Avg Loss</div>
                      <div className="font-semibold mt-0.5">
                        <span style={{ color: 'var(--bullish)' }}>${analytics.avgWin.toFixed(0)}</span>
                        {' / '}
                        <span style={{ color: 'var(--bearish)' }}>${analytics.avgLoss.toFixed(0)}</span>
                      </div>
                    </div>
                    <div
                      className="p-3 rounded-xl border"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    >
                      <div className="text-[10px] font-sans" style={{ color: 'var(--text-muted)' }}>Max Drawdown</div>
                      <div className="font-semibold mt-0.5" style={{ color: 'var(--bearish)' }}>
                        -{analytics.maxDrawdownPct.toFixed(2)}%
                      </div>
                    </div>
                  </div>

                  {/* Long vs Short + Best/Worst */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono-tabular">
                    <div
                      className="p-3 rounded-xl border flex items-center justify-between"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    >
                      <div>
                        <div className="text-[10px] font-semibold" style={{ color: 'var(--bullish)' }}>
                          LONG ({analytics.longStats.count})
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Win Rate {analytics.longStats.winRate.toFixed(0)}%
                        </div>
                      </div>
                      <div
                        className="font-semibold"
                        style={{ color: analytics.longStats.pnl >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}
                      >
                        {analytics.longStats.pnl >= 0 ? '+' : ''}${analytics.longStats.pnl.toFixed(2)}
                      </div>
                    </div>
                    <div
                      className="p-3 rounded-xl border flex items-center justify-between"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    >
                      <div>
                        <div className="text-[10px] font-semibold" style={{ color: 'var(--bearish)' }}>
                          SHORT ({analytics.shortStats.count})
                        </div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Win Rate {analytics.shortStats.winRate.toFixed(0)}%
                        </div>
                      </div>
                      <div
                        className="font-semibold"
                        style={{ color: analytics.shortStats.pnl >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}
                      >
                        {analytics.shortStats.pnl >= 0 ? '+' : ''}${analytics.shortStats.pnl.toFixed(2)}
                      </div>
                    </div>
                  </div>

                  {/* Best / Worst Trade */}
                  <div className="grid grid-cols-2 gap-2 font-mono-tabular">
                    <div
                      className="p-3 rounded-xl border flex items-center justify-between"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    >
                      <span className="text-[10px] font-sans" style={{ color: 'var(--text-muted)' }}>Best Trade</span>
                      <span className="font-semibold" style={{ color: 'var(--bullish)' }}>
                        {analytics.bestTrade >= 0 ? '+' : ''}${analytics.bestTrade.toFixed(2)}
                      </span>
                    </div>
                    <div
                      className="p-3 rounded-xl border flex items-center justify-between"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
                    >
                      <span className="text-[10px] font-sans" style={{ color: 'var(--text-muted)' }}>Worst Trade</span>
                      <span className="font-semibold" style={{ color: 'var(--bearish)' }}>
                        {analytics.worstTrade >= 0 ? '+' : ''}${analytics.worstTrade.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  {/* Setup Tag & Symbol Breakdown */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div
                      className="border rounded-xl overflow-hidden"
                      style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      <div
                        className="px-3.5 py-2 text-[11px] font-semibold border-b"
                        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
                      >
                        By Setup Tag
                      </div>
                      <div className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                        {analytics.tagRows.map((row) => (
                          <div
                            key={row.tag}
                            className="flex items-center justify-between px-3.5 py-2 font-mono-tabular text-[11px]"
                            style={{ borderColor: 'var(--border-color)' }}
                          >
                            <span>
                              <strong>{row.tag}</strong> · {row.count}t ({row.winRate.toFixed(0)}%)
                            </span>
                            <span style={{ color: row.pnl >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}>
                              {row.pnl >= 0 ? '+' : ''}${row.pnl.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div
                      className="border rounded-xl overflow-hidden"
                      style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-surface)' }}
                    >
                      <div
                        className="px-3.5 py-2 text-[11px] font-semibold border-b"
                        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
                      >
                        By Symbol
                      </div>
                      <div className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                        {analytics.symbolRows.map((row) => (
                          <div
                            key={row.symbol}
                            className="flex items-center justify-between px-3.5 py-2 font-mono-tabular text-[11px]"
                            style={{ borderColor: 'var(--border-color)' }}
                          >
                            <span>
                              <strong>{row.symbol}</strong> · {row.count}t ({row.winRate.toFixed(0)}%)
                            </span>
                            <span style={{ color: row.pnl >= 0 ? 'var(--bullish)' : 'var(--bearish)' }}>
                              {row.pnl >= 0 ? '+' : ''}${row.pnl.toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
