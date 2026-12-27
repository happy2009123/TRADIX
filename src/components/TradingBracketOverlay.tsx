import React, { useEffect, useRef, useState } from 'react';
import { IChartApi, ISeriesApi, SeriesType } from 'lightweight-charts';
import { ChevronDown, ChevronUp, EyeOff, Minus, MoreHorizontal, Plus, X } from 'lucide-react';
import { formatPrice } from '../data/instruments';
import { TvGripDotsIcon } from './TradingViewIcons';

export interface ActiveBracketData {
  mode: 'planned' | 'open';
  tradeId?: string;
  side: 'long' | 'short';
  entryPrice: number;
  qty: number;
  notionalUsd: number;
  takeProfit?: number;
  stopLoss?: number;
  liveMarketPrice: number;
}

interface TradingBracketOverlayProps {
  chart: IChartApi | null;
  mainSeries: ISeriesApi<SeriesType> | null;
  bracket: ActiveBracketData;
  symbol: string;
  precision: number;
  tickSize: number;
  priceScalePosition: 'left' | 'right';
  chartBg: string;
  compactMobile?: boolean;
  accountEquity?: number;
  onChangeSide?: (side: 'long' | 'short') => void;
  onUpdateTakeProfit: (nextTp: number | undefined) => void;
  onUpdateStopLoss: (nextSl: number | undefined) => void;
  onUpdateNotional?: (nextNotional: number) => void;
  onExecutePlannedOrder?: (note?: string) => void;
  onPartialClose?: () => void;
  onCloseBracket: () => void;
  onHideOverlay?: () => void;
}

const TP_COLOR = '#0f8a4d';
const SL_COLOR = '#e8920c';
const BUY_COLOR = '#c2410c';
const SELL_COLOR = '#f23645';

function formatBracketQty(qty: number): string {
  if (!Number.isFinite(qty) || qty <= 0) return '0';
  if (qty >= 100) return qty.toFixed(0);
  if (qty >= 10) return qty.toFixed(1);
  if (qty >= 1) return qty.toFixed(2);
  if (qty >= 0.01) return qty.toFixed(3);
  return qty.toFixed(4);
}

function formatUsdSigned(val: number): string {
  const abs = Math.abs(val);
  const formatted = abs >= 1000
    ? abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : abs.toFixed(2);
  return `${val >= 0 ? '+' : '-'}${formatted} USD`;
}

export const TradingBracketOverlay: React.FC<TradingBracketOverlayProps> = ({
  chart,
  mainSeries,
  bracket,
  symbol,
  precision,
  tickSize,
  priceScalePosition,
  chartBg,
  compactMobile = false,
  accountEquity = 100000,
  onChangeSide,
  onUpdateTakeProfit,
  onUpdateStopLoss,
  onUpdateNotional,
  onExecutePlannedOrder,
  onPartialClose,
  onCloseBracket,
  onHideOverlay,
}) => {
  const [sizePopoverOpen, setSizePopoverOpen] = useState(false);
  const [actionsExpanded, setActionsExpanded] = useState(false);
  const [sizingMode, setSizingMode] = useState<'fixed' | 'risk-usd' | 'risk-pct'>('fixed');
  const [riskDollarInput, setRiskDollarInput] = useState<number>(100);
  const [riskPercentInput, setRiskPercentInput] = useState<number>(1);
  const [setupTag, setSetupTag] = useState<string>('');

  // Refs for zero-lag 60fps DOM manipulation during TP / SL vertical drags
  const tpRowRef = useRef<HTMLDivElement | null>(null);
  const tpBandRef = useRef<HTMLDivElement | null>(null);
  const tpAxisRef = useRef<HTMLDivElement | null>(null);
  const tpNodeRef = useRef<HTMLDivElement | null>(null);
  const tpPnlRef = useRef<HTMLSpanElement | null>(null);

  const slRowRef = useRef<HTMLDivElement | null>(null);
  const slBandRef = useRef<HTMLDivElement | null>(null);
  const slAxisRef = useRef<HTMLDivElement | null>(null);
  const slNodeRef = useRef<HTMLDivElement | null>(null);
  const slPnlRef = useRef<HTMLSpanElement | null>(null);

  const spineRef = useRef<HTMLDivElement | null>(null);

  const dragRef = useRef<{
    kind: 'tp' | 'sl';
    price: number;
    startClientY: number;
    moved: boolean;
    entryY: number;
    tpY: number | null;
    slY: number | null;
    paneH: number;
  } | null>(null);
  const rafRef = useRef<number | null>(null);
  const pendingClientYRef = useRef<number | null>(null);

  const latestCallbacksRef = useRef({ onUpdateTakeProfit, onUpdateStopLoss, onUpdateNotional });
  latestCallbacksRef.current = { onUpdateTakeProfit, onUpdateStopLoss, onUpdateNotional };

  const latestBracketRef = useRef(bracket);
  latestBracketRef.current = bracket;

  const targetRiskUsd =
    sizingMode === 'risk-usd'
      ? Math.max(5, riskDollarInput)
      : sizingMode === 'risk-pct'
        ? Math.max(5, (Math.max(100, accountEquity) * Math.max(0.1, riskPercentInput)) / 100)
        : 0;

  const latestSizingRef = useRef({ sizingMode, targetRiskUsd, accountEquity });
  latestSizingRef.current = { sizingMode, targetRiskUsd, accountEquity };

  const computeNotionalForRisk = (
    entryPrice: number,
    slPrice: number | undefined,
    riskUsd: number,
    equity: number
  ): number | null => {
    if (!slPrice || entryPrice <= 0 || riskUsd <= 0) return null;
    const stopDist = Math.abs(entryPrice - slPrice);
    if (stopDist <= 0) return null;
    const rawNotional = (riskUsd * entryPrice) / stopDist;
    const maxNotional = Math.max(5000, equity * 5);
    return Math.round(Math.min(maxNotional, Math.max(10, rawNotional)));
  };

  useEffect(() => {
    if (bracket.mode !== 'planned' || sizingMode === 'fixed' || !onUpdateNotional) return;
    const nextNotional = computeNotionalForRisk(
      bracket.entryPrice,
      bracket.stopLoss,
      targetRiskUsd,
      accountEquity
    );
    if (nextNotional !== null && Math.abs(nextNotional - bracket.notionalUsd) >= 1) {
      onUpdateNotional(nextNotional);
    }
  }, [
    bracket.mode,
    bracket.entryPrice,
    bracket.stopLoss,
    bracket.notionalUsd,
    sizingMode,
    targetRiskUsd,
    accountEquity,
    onUpdateNotional,
  ]);

  let paneW = 0;
  let paneH = 0;
  let leftW = 0;
  let rightW = 0;
  if (chart && mainSeries) {
    try {
      const sz = chart.paneSize(0);
      paneW = sz.width;
      paneH = sz.height;
      leftW = chart.priceScale('left').width();
      rightW = chart.priceScale('right').width();
    } catch {
      paneW = 0;
      paneH = 0;
    }
  }

  const priceToY = (p: number | undefined): number | null => {
    if (!mainSeries || p === undefined || !Number.isFinite(p) || p <= 0) return null;
    try {
      const c = mainSeries.priceToCoordinate(p);
      return c !== null && Number.isFinite(c) ? Number(c) : null;
    } catch {
      return null;
    }
  };

  const entryY = priceToY(bracket.entryPrice);
  const tpY = priceToY(bracket.takeProfit);
  const slY = priceToY(bracket.stopLoss);

  // Sync window drag listeners cleanly once
  useEffect(() => {
    const applyDragFrame = () => {
      rafRef.current = null;
      const drag = dragRef.current;
      const clientY = pendingClientYRef.current;
      if (!drag || clientY === null || !chart || !mainSeries) return;

      const wrap = chart.chartElement()?.parentElement;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const clampedY = Math.max(10, Math.min(drag.paneH - 10, clientY - rect.top));
      const rawPrice = mainSeries.coordinateToPrice(clampedY);
      if (rawPrice === null || !Number.isFinite(rawPrice) || rawPrice < 0) return;

      const cur = latestBracketRef.current;
      let nextPrice = Math.max(0, Number(Number(rawPrice).toFixed(precision)));
      if (!Number.isFinite(nextPrice) || nextPrice < 0) return;

      drag.price = nextPrice;
      const coord = mainSeries.priceToCoordinate(nextPrice);
      const y = coord !== null && Number.isFinite(coord) ? Number(coord) : clampedY;

      const dir = cur.side === 'long' ? 1 : -1;
      const sizing = latestSizingRef.current;
      let effectiveQty = cur.qty;
      if (
        drag.kind === 'sl' &&
        cur.mode === 'planned' &&
        sizing.sizingMode !== 'fixed' &&
        sizing.targetRiskUsd > 0
      ) {
        const stopDist = Math.abs(cur.entryPrice - nextPrice);
        if (stopDist > 0) {
          const notional = Math.min(
            Math.max(5000, sizing.accountEquity * 5),
            Math.max(10, (sizing.targetRiskUsd * cur.entryPrice) / stopDist)
          );
          effectiveQty = notional / cur.entryPrice;
        }
      }
      const usdPnl = (nextPrice - cur.entryPrice) * effectiveQty * dir;
      const priceText = formatPrice(nextPrice, precision);
      const pnlText = formatUsdSigned(usdPnl);

      if (drag.kind === 'tp') {
        drag.tpY = y;
        if (tpRowRef.current) tpRowRef.current.style.transform = `translate3d(0, ${y}px, 0)`;
        if (tpNodeRef.current) tpNodeRef.current.style.transform = `translate3d(0, ${y - 4}px, 0)`;
        if (tpAxisRef.current) {
          tpAxisRef.current.style.transform = `translate3d(0, ${Math.max(2, Math.min(drag.paneH - 20, y - 9))}px, 0)`;
          tpAxisRef.current.textContent = priceText;
        }
        if (tpPnlRef.current) tpPnlRef.current.textContent = pnlText;
        if (tpBandRef.current) {
          const top = Math.min(y, drag.entryY);
          const height = Math.max(0, Math.abs(drag.entryY - y));
          tpBandRef.current.style.transform = `translate3d(0, ${top}px, 0)`;
          tpBandRef.current.style.height = `${height}px`;
        }
      } else {
        drag.slY = y;
        if (slRowRef.current) slRowRef.current.style.transform = `translate3d(0, ${y}px, 0)`;
        if (slNodeRef.current) slNodeRef.current.style.transform = `translate3d(0, ${y - 4}px, 0)`;
        if (slAxisRef.current) {
          slAxisRef.current.style.transform = `translate3d(0, ${Math.max(2, Math.min(drag.paneH - 20, y - 9))}px, 0)`;
          slAxisRef.current.textContent = priceText;
        }
        if (slPnlRef.current) slPnlRef.current.textContent = pnlText;
        if (slBandRef.current) {
          const top = Math.min(y, drag.entryY);
          const height = Math.max(0, Math.abs(drag.entryY - y));
          slBandRef.current.style.transform = `translate3d(0, ${top}px, 0)`;
          slBandRef.current.style.height = `${height}px`;
        }
        if (
          cur.mode === 'planned' &&
          sizing.sizingMode !== 'fixed' &&
          cur.takeProfit !== undefined &&
          tpPnlRef.current
        ) {
          const projectedTpUsd = (cur.takeProfit - cur.entryPrice) * effectiveQty * dir;
          tpPnlRef.current.textContent = formatUsdSigned(projectedTpUsd);
        }
      }

      if (spineRef.current) {
        const ys = [drag.entryY];
        if (drag.tpY !== null) ys.push(drag.tpY);
        if (drag.slY !== null) ys.push(drag.slY);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        spineRef.current.style.transform = `translate3d(0, ${minY}px, 0)`;
        spineRef.current.style.height = `${Math.max(0, maxY - minY)}px`;
      }
    };

    const handleMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      if (!drag.moved && Math.abs(e.clientY - drag.startClientY) >= 4) {
        drag.moved = true;
      }
      if (!drag.moved) return;
      pendingClientYRef.current = e.clientY;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(applyDragFrame);
      }
    };

    const handleUp = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      pendingClientYRef.current = null;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      try {
        chart?.applyOptions({
          handleScroll: {
            mouseWheel: true,
            pressedMouseMove: true,
            horzTouchDrag: true,
            vertTouchDrag: true,
          },
          handleScale: {
            axisPressedMouseMove: {
              time: true,
              price: true,
            },
            axisDoubleClickReset: {
              time: true,
              price: false,
            },
            mouseWheel: true,
            pinch: true,
          },
        });
      } catch {
        // Ignore restore error
      }

      const cur = latestBracketRef.current;
      // Click (no vertical drag) on planned SL/TP pill opens inline Risk $ / Lots popover
      if (!drag.moved) {
        if (cur.mode === 'planned') {
          if (drag.kind === 'sl') {
            setSizingMode('risk-usd');
          }
          setSizePopoverOpen(true);
        }
        return;
      }

      if (drag.kind === 'tp') {
        latestCallbacksRef.current.onUpdateTakeProfit(drag.price);
      } else {
        latestCallbacksRef.current.onUpdateStopLoss(drag.price);
        const sizing = latestSizingRef.current;
        if (
          cur.mode === 'planned' &&
          sizing.sizingMode !== 'fixed' &&
          sizing.targetRiskUsd > 0 &&
          latestCallbacksRef.current.onUpdateNotional
        ) {
          const stopDist = Math.abs(cur.entryPrice - drag.price);
          if (stopDist > 0) {
            const nextNotional = Math.round(
              Math.min(
                Math.max(5000, sizing.accountEquity * 5),
                Math.max(10, (sizing.targetRiskUsd * cur.entryPrice) / stopDist)
              )
            );
            latestCallbacksRef.current.onUpdateNotional(nextNotional);
          }
        }
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [chart, mainSeries, precision, tickSize]);

  if (!chart || !mainSeries || paneW <= 0 || paneH <= 0 || entryY === null) {
    return null;
  }

  const startDrag = (kind: 'tp' | 'sl', e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const initialPrice = kind === 'tp' ? bracket.takeProfit : bracket.stopLoss;
    if (!initialPrice) return;
    try {
      chart.applyOptions({
        handleScroll: false,
        handleScale: false,
      });
    } catch {
      // Ignore lock error
    }
    dragRef.current = {
      kind,
      price: initialPrice,
      startClientY: e.clientY,
      moved: false,
      entryY,
      tpY,
      slY,
      paneH,
    };
  };

  const isLeftScale = priceScalePosition === 'left';
  const scaleW = isLeftScale ? leftW : rightW;
  const dir = bracket.side === 'long' ? 1 : -1;
  const sideColor = bracket.side === 'long' ? BUY_COLOR : SELL_COLOR;
  const qtyLabel = formatBracketQty(bracket.qty);

  const tpUsd =
    bracket.takeProfit !== undefined
      ? (bracket.takeProfit - bracket.entryPrice) * bracket.qty * dir
      : null;
  const slUsd =
    bracket.stopLoss !== undefined
      ? (bracket.stopLoss - bracket.entryPrice) * bracket.qty * dir
      : null;
  const openUsd =
    bracket.mode === 'open'
      ? (bracket.liveMarketPrice - bracket.entryPrice) * bracket.qty * dir
      : null;

  const rrRatio =
    tpUsd !== null && slUsd !== null && Math.abs(slUsd) > 0
      ? Math.abs(tpUsd / slUsd)
      : null;

  const spineX = isLeftScale ? 24 : Math.max(80, paneW - 18);
  const spineYs = [entryY];
  if (tpY !== null) spineYs.push(tpY);
  if (slY !== null) spineYs.push(slY);
  const spineMinY = Math.min(...spineYs);
  const spineMaxY = Math.max(...spineYs);

  // Horizontal pill anchor stays left of the vertical spine so it never overlaps the right price scale
  const tagRightOffset = isLeftScale ? 16 : 30;
  const bandTopTp = tpY !== null ? Math.min(tpY, entryY) : 0;
  const bandHeightTp = tpY !== null ? Math.abs(entryY - tpY) : 0;
  const bandTopSl = slY !== null ? Math.min(slY, entryY) : 0;
  const bandHeightSl = slY !== null ? Math.abs(entryY - slY) : 0;

  const calcSmartDistance = (targetPx: number, maxPx: number, fallbackPct: number): number => {
    if (mainSeries && paneH > 80) {
      try {
        const pTop = mainSeries.coordinateToPrice(0);
        const pBottom = mainSeries.coordinateToPrice(paneH);
        if (pTop !== null && pBottom !== null) {
          const span = Math.abs(Number(pTop) - Number(pBottom));
          if (Number.isFinite(span) && span > 0) {
            const clampedPx = Math.max(44, Math.min(targetPx, maxPx));
            return (span * clampedPx) / paneH;
          }
        }
      } catch {
        // Use fallback percentage
      }
    }
    return bracket.entryPrice * fallbackPct;
  };
  const defaultTpDistance = calcSmartDistance(paneH * 0.15, 96, 0.0025);
  const defaultSlDistance = calcSmartDistance(paneH * 0.11, 72, 0.0015);

  return (
    <>
      {/* Plot-Clipped Bracket Lines, Shaded Zones, Vertical Connector & Interactive Tags */}
      <div
        className="pointer-events-none absolute top-0 overflow-hidden z-20"
        style={{
          left: leftW,
          width: paneW,
          height: paneH,
        }}
      >
        {/* Shaded Profit Zone (Entry <-> TP) */}
        {tpY !== null && (
          <div
            ref={tpBandRef}
            className="pointer-events-none absolute left-0 right-0"
            style={{
              top: 0,
              transform: `translate3d(0, ${bandTopTp}px, 0)`,
              height: bandHeightTp,
              backgroundColor: 'rgba(8, 153, 129, 0.08)',
            }}
          />
        )}

        {/* Shaded Risk Zone (Entry <-> SL) */}
        {slY !== null && (
          <div
            ref={slBandRef}
            className="pointer-events-none absolute left-0 right-0"
            style={{
              top: 0,
              transform: `translate3d(0, ${bandTopSl}px, 0)`,
              height: bandHeightSl,
              backgroundColor: 'rgba(232, 146, 12, 0.08)',
            }}
          />
        )}

        {/* Vertical Spine Connector + Nodes */}
        {(tpY !== null || slY !== null) && (
          <div
            ref={spineRef}
            className="pointer-events-none absolute top-0"
            style={{
              left: spineX,
              width: 1.5,
              transform: `translate3d(0, ${spineMinY}px, 0)`,
              height: Math.max(0, spineMaxY - spineMinY),
              backgroundColor: sideColor,
              opacity: 0.72,
            }}
          />
        )}

        {tpY !== null && (
          <div
            ref={tpNodeRef}
            className="pointer-events-none absolute top-0 w-2 h-2 rounded-full border-2"
            style={{
              left: spineX - 3.25,
              transform: `translate3d(0, ${tpY - 4}px, 0)`,
              borderColor: TP_COLOR,
              backgroundColor: chartBg,
            }}
          />
        )}

        <div
          className="pointer-events-none absolute top-0 w-2.5 h-2.5 rounded-full"
          style={{
            left: spineX - 4.25,
            transform: `translate3d(0, ${entryY - 5}px, 0)`,
            backgroundColor: sideColor,
          }}
        />

        {slY !== null && (
          <div
            ref={slNodeRef}
            className="pointer-events-none absolute top-0 w-2 h-2 rounded-full border-2"
            style={{
              left: spineX - 3.25,
              transform: `translate3d(0, ${slY - 4}px, 0)`,
              borderColor: SL_COLOR,
              backgroundColor: chartBg,
            }}
          />
        )}

        {/* TAKE PROFIT INTERACTIVE LINE */}
        {tpY !== null && tpUsd !== null && (
          <div
            ref={tpRowRef}
            className="pointer-events-none absolute left-0 right-0 top-0"
            style={{ transform: `translate3d(0, ${tpY}px, 0)` }}
          >
            {/* Full-width dotted line + generous invisible vertical drag strip */}
            <div
              onTouchStart={(e) => e.stopPropagation()}
              onPointerDown={(e) => startDrag('tp', e)}
              className="pointer-events-auto absolute left-0 right-0 -top-2.5 h-5 cursor-ns-resize touch-none flex items-center"
              title="Drag up or down to adjust Take Profit"
            >
              <div
                className="w-full"
                style={{ borderTop: `1.5px dotted ${TP_COLOR}` }}
              />
            </div>

            {/* Left (-) Remove TP Circular Button */}
            <button
              type="button"
              onTouchStart={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onUpdateTakeProfit(undefined);
              }}
              className="pointer-events-auto absolute left-2.5 -top-3 w-6 h-6 rounded-full border flex items-center justify-center shadow-sm transition-transform active:scale-90"
              style={{
                backgroundColor: chartBg,
                borderColor: TP_COLOR,
                color: TP_COLOR,
              }}
              title="Remove Take Profit"
              aria-label="Remove Take Profit"
            >
              <Minus className="w-3 h-3 stroke-[2.5]" />
            </button>

            {/* Draggable TradingView Chevron Tag: [ ::: qty | +789.68 USD ] */}
            <div
              onTouchStart={(e) => e.stopPropagation()}
              onPointerDown={(e) => startDrag('tp', e)}
              className={`pointer-events-auto absolute flex items-center rounded-l-md rounded-r-full border shadow-sm cursor-ns-resize touch-none select-none font-mono-tabular font-semibold ${
                compactMobile
                  ? '-top-3 h-6 gap-1 pl-1 pr-2 text-[10px]'
                  : '-top-3.5 h-7 gap-1.5 pl-1.5 pr-2.5 text-[11px]'
              }`}
              style={{
                right: tagRightOffset,
                backgroundColor: chartBg,
                borderColor: TP_COLOR,
                color: TP_COLOR,
              }}
              title="Drag vertically to adjust Take Profit"
            >
              <TvGripDotsIcon className="w-3 h-3.5 opacity-80 shrink-0" />
              {!compactMobile && (
                <>
                  <span>{qtyLabel}</span>
                  <span className="w-px h-3.5 opacity-35" style={{ backgroundColor: TP_COLOR }} />
                </>
              )}
              <span ref={tpPnlRef} className="whitespace-nowrap">
                {formatUsdSigned(tpUsd)}
              </span>
            </div>
          </div>
        )}

        {/* ENTRY INTERACTIVE LINE */}
        <div
          className="pointer-events-none absolute left-0 right-0 top-0"
          style={{ transform: `translate3d(0, ${entryY}px, 0)` }}
        >
          <div
            className="w-full"
            style={{ borderTop: `1.5px dotted ${sideColor}` }}
          />

          {/* Left Controls: (-) Cancel/Close + Buy/Sell Pill + Quick (+ TP / + SL) */}
          <div
            className="pointer-events-auto absolute left-2.5 -top-3.5 h-7 flex items-center gap-1.5"
            onTouchStart={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onCloseBracket}
              className="w-6 h-6 rounded-full border flex items-center justify-center shadow-sm transition-transform active:scale-90"
              style={{
                backgroundColor: chartBg,
                borderColor: sideColor,
                color: sideColor,
              }}
              title={bracket.mode === 'open' ? 'Close position at market' : 'Hide order bracket'}
              aria-label={bracket.mode === 'open' ? 'Close position' : 'Cancel bracket'}
            >
              {bracket.mode === 'open' ? (
                <X className="w-3 h-3 stroke-[2.5]" />
              ) : (
                <Minus className="w-3 h-3 stroke-[2.5]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (bracket.mode === 'planned' && onChangeSide) {
                  onChangeSide(bracket.side === 'long' ? 'short' : 'long');
                }
              }}
              className={`${compactMobile ? 'h-6 px-2 text-[10px]' : 'h-7 px-3 text-[11px]'} rounded-full font-semibold text-white shadow-sm transition-transform ${
                bracket.mode === 'planned' ? 'active:scale-95 cursor-pointer' : 'cursor-default'
              }`}
              style={{ backgroundColor: sideColor }}
              title={
                bracket.mode === 'planned'
                  ? 'Tap to switch Buy / Sell direction'
                  : `Open ${bracket.side.toUpperCase()} position`
              }
            >
              {bracket.mode === 'planned'
                ? bracket.side === 'long'
                  ? 'Buy'
                  : 'Sell'
                : bracket.side === 'long'
                  ? 'Long'
                  : 'Short'}
            </button>

            {compactMobile && bracket.mode === 'open' && (
              <button
                type="button"
                onClick={() => setActionsExpanded((v) => !v)}
                className="w-6 h-6 rounded-full border flex items-center justify-center shadow-sm transition-colors"
                style={{
                  backgroundColor: actionsExpanded ? 'var(--accent-soft)' : chartBg,
                  borderColor: actionsExpanded ? 'var(--accent-primary)' : 'var(--border-color)',
                  color: actionsExpanded ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
                title="Show or hide quick trade actions"
                aria-label="Toggle quick trade actions"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
              </button>
            )}

            {(!compactMobile || bracket.mode === 'planned' || actionsExpanded) && (
              <>
                {bracket.mode === 'open' && openUsd !== null && openUsd > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateStopLoss(Number(bracket.entryPrice.toFixed(precision)))
                    }
                    disabled={
                      bracket.stopLoss !== undefined &&
                      Math.abs(bracket.stopLoss - bracket.entryPrice) <= (tickSize || Math.pow(10, -precision)) * 0.5
                    }
                    className="h-6 px-2 rounded-full border text-[10px] font-semibold shadow-sm disabled:opacity-45"
                    style={{
                      backgroundColor: chartBg,
                      borderColor: SL_COLOR,
                      color: SL_COLOR,
                    }}
                    title="1-Tap Move Stop Loss to Breakeven"
                  >
                    BE
                  </button>
                )}

                {bracket.mode === 'open' && onPartialClose && bracket.notionalUsd >= 20 && (
                  <button
                    type="button"
                    onClick={onPartialClose}
                    className="h-6 px-2 rounded-full border text-[10px] font-semibold shadow-sm"
                    style={{
                      backgroundColor: chartBg,
                      borderColor: TP_COLOR,
                      color: TP_COLOR,
                    }}
                    title="Take 50% partial profit at market and keep runner open"
                  >
                    50% TP
                  </button>
                )}

                {tpY === null && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextTp = Number(
                        (bracket.entryPrice + dir * defaultTpDistance).toFixed(precision)
                      );
                      onUpdateTakeProfit(nextTp);
                    }}
                    className="h-6 px-2 rounded-full border text-[10px] font-semibold flex items-center gap-0.5 shadow-sm"
                    style={{
                      backgroundColor: chartBg,
                      borderColor: TP_COLOR,
                      color: TP_COLOR,
                    }}
                    title="Add draggable Take Profit target"
                  >
                    <Plus className="w-2.5 h-2.5" /> TP
                  </button>
                )}

                {slY === null && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextSl = Number(
                        (bracket.entryPrice - dir * defaultSlDistance).toFixed(precision)
                      );
                      onUpdateStopLoss(nextSl);
                    }}
                    className="h-6 px-2 rounded-full border text-[10px] font-semibold flex items-center gap-0.5 shadow-sm"
                    style={{
                      backgroundColor: chartBg,
                      borderColor: SL_COLOR,
                      color: SL_COLOR,
                    }}
                    title="Add draggable Stop Loss"
                  >
                    <Plus className="w-2.5 h-2.5" /> SL
                  </button>
                )}

                {onHideOverlay && bracket.mode === 'open' && (
                  <button
                    type="button"
                    onClick={onHideOverlay}
                    className="w-6 h-6 rounded-full border flex items-center justify-center shadow-sm"
                    style={{
                      backgroundColor: chartBg,
                      borderColor: 'var(--border-color)',
                      color: 'var(--text-secondary)',
                    }}
                    title="Hide trade overlay from chart"
                    aria-label="Hide trade overlay"
                  >
                    <EyeOff className="w-3 h-3" />
                  </button>
                )}
              </>
            )}
          </div>

          {/* Right Entry Pill: [ qty | Market ] or [ qty | +LivePnL USD ] */}
          <div
            onTouchStart={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => {
              if (bracket.mode === 'planned') setSizePopoverOpen((v) => !v);
            }}
            className={`pointer-events-auto absolute flex items-center rounded-l-md rounded-r-full border shadow-sm font-mono-tabular font-semibold ${
              bracket.mode === 'planned' ? 'cursor-pointer hover:brightness-95' : ''
            } ${
              compactMobile
                ? '-top-3 h-6 gap-1 px-2 text-[10px]'
                : '-top-3.5 h-7 gap-1.5 pl-2.5 pr-2.5 text-[11px]'
            }`}
            style={{
              right: tagRightOffset,
              backgroundColor: chartBg,
              borderColor: sideColor,
              color:
                bracket.mode === 'open' && openUsd !== null
                  ? openUsd >= 0
                    ? TP_COLOR
                    : SELL_COLOR
                  : sideColor,
            }}
            title={
              bracket.mode === 'planned'
                ? 'Tap to change lots or risk $'
                : undefined
            }
          >
            {!compactMobile && (
              <>
                <span style={{ color: sideColor }}>{qtyLabel}</span>
                <span className="w-px h-3.5 opacity-35" style={{ backgroundColor: sideColor }} />
              </>
            )}
            <span className="whitespace-nowrap">
              {bracket.mode === 'open' && openUsd !== null
                ? formatUsdSigned(openUsd)
                : compactMobile
                  ? `${qtyLabel} lots`
                  : 'Market'}
            </span>
          </div>
        </div>

        {/* STOP LOSS INTERACTIVE LINE */}
        {slY !== null && slUsd !== null && (
          <div
            ref={slRowRef}
            className="pointer-events-none absolute left-0 right-0 top-0"
            style={{ transform: `translate3d(0, ${slY}px, 0)` }}
          >
            <div
              onTouchStart={(e) => e.stopPropagation()}
              onPointerDown={(e) => startDrag('sl', e)}
              className="pointer-events-auto absolute left-0 right-0 -top-2.5 h-5 cursor-ns-resize touch-none flex items-center"
              title="Drag up or down to adjust Stop Loss"
            >
              <div
                className="w-full"
                style={{ borderTop: `1.5px dotted ${SL_COLOR}` }}
              />
            </div>

            {/* Left (-) Remove SL Circular Button */}
            <button
              type="button"
              onTouchStart={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onUpdateStopLoss(undefined);
              }}
              className="pointer-events-auto absolute left-2.5 -top-3 w-6 h-6 rounded-full border flex items-center justify-center shadow-sm transition-transform active:scale-90"
              style={{
                backgroundColor: chartBg,
                borderColor: SL_COLOR,
                color: SL_COLOR,
              }}
              title="Remove Stop Loss"
              aria-label="Remove Stop Loss"
            >
              <Minus className="w-3 h-3 stroke-[2.5]" />
            </button>

            {/* Draggable TradingView Chevron Tag: [ ::: qty | -452.93 USD ] */}
            <div
              onTouchStart={(e) => e.stopPropagation()}
              onPointerDown={(e) => startDrag('sl', e)}
              className={`pointer-events-auto absolute flex items-center rounded-l-md rounded-r-full border shadow-sm cursor-ns-resize touch-none select-none font-mono-tabular font-semibold ${
                compactMobile
                  ? '-top-3 h-6 gap-1 pl-1 pr-2 text-[10px]'
                  : '-top-3.5 h-7 gap-1.5 pl-1.5 pr-2.5 text-[11px]'
              }`}
              style={{
                right: tagRightOffset,
                backgroundColor: chartBg,
                borderColor: SL_COLOR,
                color: SL_COLOR,
              }}
              title={
                bracket.mode === 'planned'
                  ? 'Drag to move Stop Loss · Tap to set $ loss'
                  : 'Drag vertically to adjust Stop Loss'
              }
            >
              <TvGripDotsIcon className="w-3 h-3.5 opacity-80 shrink-0" />
              {!compactMobile && (
                <>
                  <span>{qtyLabel}</span>
                  <span className="w-px h-3.5 opacity-35" style={{ backgroundColor: SL_COLOR }} />
                </>
              )}
              <span ref={slPnlRef} className="whitespace-nowrap">
                {formatUsdSigned(slUsd)}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Price Axis Outlined Badges for TP, SL, and Open Entry */}
      {scaleW > 0 && (
        <>
          {tpY !== null && bracket.takeProfit !== undefined && tpY >= -6 && tpY <= paneH + 6 && (
            <div
              ref={tpAxisRef}
              className="pointer-events-none absolute top-0 z-25 flex items-center justify-center font-mono-tabular text-[10px] font-semibold rounded-[3px] border"
              style={{
                ...(isLeftScale ? { left: 1 } : { right: 1 }),
                width: Math.max(46, scaleW - 2),
                height: 18,
                transform: `translate3d(0, ${Math.max(2, Math.min(paneH - 20, tpY - 9))}px, 0)`,
                backgroundColor: chartBg,
                borderColor: TP_COLOR,
                color: TP_COLOR,
              }}
            >
              {formatPrice(bracket.takeProfit, precision)}
            </div>
          )}

          {bracket.mode === 'open' && entryY >= -6 && entryY <= paneH + 6 && (
            <div
              className="pointer-events-none absolute top-0 z-25 flex items-center justify-center font-mono-tabular text-[10px] font-semibold text-white rounded-[3px]"
              style={{
                ...(isLeftScale ? { left: 1 } : { right: 1 }),
                width: Math.max(46, scaleW - 2),
                height: 18,
                transform: `translate3d(0, ${Math.max(2, Math.min(paneH - 20, entryY - 9))}px, 0)`,
                backgroundColor: sideColor,
              }}
            >
              {formatPrice(bracket.entryPrice, precision)}
            </div>
          )}

          {slY !== null && bracket.stopLoss !== undefined && slY >= -6 && slY <= paneH + 6 && (
            <div
              ref={slAxisRef}
              className="pointer-events-none absolute top-0 z-25 flex items-center justify-center font-mono-tabular text-[10px] font-semibold rounded-[3px] border"
              style={{
                ...(isLeftScale ? { left: 1 } : { right: 1 }),
                width: Math.max(46, scaleW - 2),
                height: 18,
                transform: `translate3d(0, ${Math.max(2, Math.min(paneH - 20, slY - 9))}px, 0)`,
                backgroundColor: chartBg,
                borderColor: SL_COLOR,
                color: SL_COLOR,
              }}
            >
              {formatPrice(bracket.stopLoss, precision)}
            </div>
          )}
        </>
      )}

      {/* TradingView-Style Bottom Order Execution Bar (for Planned Orders) */}
      {bracket.mode === 'planned' && onExecutePlannedOrder && (
        <div
          className="absolute z-30 flex flex-col gap-1.5"
          style={{
            bottom: 30,
            left: isLeftScale ? leftW + 10 : 10,
            right: isLeftScale ? 10 : rightW + 10,
          }}
          onTouchStart={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {/* Expandable Size, Auto-Risk Sizing & Setup Tag Ticket Popover */}
          {sizePopoverOpen && (
            <div
              className="self-end w-full max-w-xs p-2.5 rounded-xl border shadow-xl text-xs flex flex-col gap-2"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[11px]">Smart Sizing &amp; Bracket</span>
                {rrRatio !== null && (
                  <span className="font-mono-tabular text-[11px] font-semibold" style={{ color: TP_COLOR }}>
                    R:R 1 : {rrRatio.toFixed(2)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1">
                {(['long', 'short'] as const).map((sideOption) => {
                  const active = bracket.side === sideOption;
                  const col = sideOption === 'long' ? BUY_COLOR : SELL_COLOR;
                  return (
                    <button
                      key={sideOption}
                      type="button"
                      onClick={() => onChangeSide?.(sideOption)}
                      className="h-8 rounded-lg font-semibold text-xs border transition-colors"
                      style={{
                        backgroundColor: active ? col : 'transparent',
                        borderColor: active ? col : 'var(--border-color)',
                        color: active ? '#ffffff' : 'var(--text-secondary)',
                      }}
                    >
                      {sideOption === 'long' ? 'Buy / Long' : 'Sell / Short'}
                    </button>
                  );
                })}
              </div>

              {/* Fixed Notional vs Auto-Size by Risk ($ or %) */}
              {onUpdateNotional && (
                <div className="flex flex-col gap-1.5">
                  <div
                    className="grid grid-cols-3 gap-1 p-0.5 rounded-lg border"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
                  >
                    {(
                      [
                        { id: 'fixed', label: 'Fixed $' },
                        { id: 'risk-usd', label: 'Risk $' },
                        { id: 'risk-pct', label: 'Risk %' },
                      ] as const
                    ).map((m) => {
                      const active = sizingMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSizingMode(m.id);
                            if (m.id !== 'fixed' && bracket.stopLoss === undefined) {
                              const defaultSl = Number(
                                (bracket.entryPrice - dir * defaultSlDistance).toFixed(precision)
                              );
                              onUpdateStopLoss(defaultSl);
                            }
                          }}
                          className="h-6 rounded-md text-[10.5px] font-semibold transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--bg-panel)' : 'transparent',
                            color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                          }}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>

                  {sizingMode === 'fixed' && (
                    <div className="flex flex-col gap-1.5">
                      <div className="grid grid-cols-5 gap-1">
                        {[
                          { label: '$500', val: 500 },
                          { label: '$1k', val: 1000 },
                          { label: '$2.5k', val: 2500 },
                          { label: '$5k', val: 5000 },
                          {
                            label: `1 ${symbol.replace(/-.*$/, '')}`,
                            val: Math.max(100, Math.round(bracket.entryPrice)),
                          },
                        ].map((opt) => {
                          const selected = Math.abs(bracket.notionalUsd - opt.val) < 5;
                          return (
                            <button
                              key={opt.label}
                              type="button"
                              onClick={() => onUpdateNotional(opt.val)}
                              className="h-7 rounded border font-mono-tabular text-[10px] font-semibold truncate px-1"
                              style={{
                                borderColor: selected ? 'var(--accent-primary)' : 'var(--border-color)',
                                backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                                color: selected ? 'var(--accent-primary)' : 'var(--text-secondary)',
                              }}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="flex items-center justify-between gap-1 h-7 px-2 rounded border" style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}>
                          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Lots</span>
                          <input
                            type="number"
                            min={0.0001}
                            step="any"
                            value={Number(bracket.qty.toFixed(4))}
                            onChange={(e) => {
                              const q = Number(e.target.value);
                              if (Number.isFinite(q) && q > 0 && bracket.entryPrice > 0) {
                                onUpdateNotional(Math.round(q * bracket.entryPrice));
                              }
                            }}
                            className="w-16 bg-transparent text-right font-mono-tabular text-[10.5px] font-semibold focus:outline-none"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-1 h-7 px-2 rounded border" style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}>
                          <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>USD</span>
                          <input
                            type="number"
                            min={10}
                            step={50}
                            value={Math.round(bracket.notionalUsd)}
                            onChange={(e) => {
                              const n = Number(e.target.value);
                              if (Number.isFinite(n) && n >= 10) {
                                onUpdateNotional(Math.round(n));
                              }
                            }}
                            className="w-16 bg-transparent text-right font-mono-tabular text-[10.5px] font-semibold focus:outline-none"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {sizingMode === 'risk-usd' && (
                    <div className="flex flex-col gap-1.5">
                      <div className="grid grid-cols-5 gap-1">
                        {[25, 50, 100, 250, 500].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setRiskDollarInput(amt)}
                            className="h-7 rounded border font-mono-tabular text-[10px] font-semibold"
                            style={{
                              borderColor:
                                riskDollarInput === amt ? SL_COLOR : 'var(--border-color)',
                              backgroundColor:
                                riskDollarInput === amt ? 'rgba(232, 146, 12, 0.14)' : 'transparent',
                              color:
                                riskDollarInput === amt ? SL_COLOR : 'var(--text-secondary)',
                            }}
                          >
                            ${amt}
                          </button>
                        ))}
                      </div>
                      <label className="flex items-center justify-between gap-2 h-7 px-2 rounded border" style={{ borderColor: SL_COLOR, backgroundColor: 'var(--bg-app)' }}>
                        <span className="text-[10px] font-semibold" style={{ color: SL_COLOR }}>Max Loss ($)</span>
                        <input
                          type="number"
                          min={5}
                          step={5}
                          value={riskDollarInput}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (Number.isFinite(v) && v >= 5) setRiskDollarInput(v);
                          }}
                          className="w-20 bg-transparent text-right font-mono-tabular text-[11px] font-bold focus:outline-none"
                          style={{ color: SL_COLOR }}
                        />
                      </label>
                      <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        <span>Drag SL to auto-size lots</span>
                        <span className="font-mono-tabular font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {qtyLabel} lots · ${bracket.notionalUsd.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  )}

                  {sizingMode === 'risk-pct' && (
                    <div className="flex flex-col gap-1">
                      <div className="grid grid-cols-4 gap-1">
                        {[0.5, 1, 2, 3].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setRiskPercentInput(pct)}
                            className="h-7 rounded border font-mono-tabular text-[10px] font-semibold"
                            style={{
                              borderColor:
                                riskPercentInput === pct ? 'var(--accent-primary)' : 'var(--border-color)',
                              backgroundColor:
                                riskPercentInput === pct ? 'var(--accent-soft)' : 'transparent',
                              color:
                                riskPercentInput === pct ? 'var(--accent-primary)' : 'var(--text-secondary)',
                            }}
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        <span>
                          Risk ${Math.round(targetRiskUsd).toLocaleString()} of $
                          {Math.round(accountEquity).toLocaleString()}
                        </span>
                        <span className="font-mono-tabular font-semibold" style={{ color: 'var(--text-primary)' }}>
                          Size ${bracket.notionalUsd.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Setup Journal Tag */}
              <div className="flex items-center gap-1 pt-0.5 overflow-x-auto no-scrollbar">
                {(['Breakout', 'Retest', 'Scalp', 'Swing'] as const).map((tag) => {
                  const active = setupTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setSetupTag((prev) => (prev === tag ? '' : tag))}
                      className="h-6 px-2 rounded border text-[10px] font-medium whitespace-nowrap shrink-0"
                      style={{
                        borderColor: active ? 'var(--accent-primary)' : 'var(--border-color)',
                        backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                        color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                      }}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5 w-full max-w-md mx-auto">
            <button
              type="button"
              onClick={() =>
                onExecutePlannedOrder(setupTag ? `[${setupTag}]` : undefined)
              }
              className="flex-1 h-11 px-4 rounded-xl text-white shadow-lg flex flex-col items-center justify-center leading-tight active:scale-[0.99] transition-transform"
              style={{ backgroundColor: sideColor }}
            >
              <span className="text-xs font-bold">
                {bracket.side === 'long' ? 'Confirm Buy' : 'Confirm Sell'}
                {slUsd !== null ? ` · SL -$${Math.abs(slUsd).toFixed(0)}` : ''}
              </span>
              <span className="text-[10.5px] opacity-90 font-mono-tabular">
                {qtyLabel} {symbol} @ {formatPrice(bracket.entryPrice, precision)}
                {rrRatio !== null ? ` · R:R 1:${rrRatio.toFixed(1)}` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSizePopoverOpen((v) => !v)}
              className="w-10 h-11 rounded-xl border shadow-sm flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--bg-panel)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
              title="Order size, risk sizing & setup tag"
              aria-label="Order size and risk settings"
            >
              {sizePopoverOpen ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronUp className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
