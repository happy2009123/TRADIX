import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface DrumWheelItem {
  id: string;
  label: string;
  badge?: React.ReactNode;
  priority?: 'dot' | 'star' | null;
}

export interface CenteredDrumWheelHandle {
  /** Immediately set target virtual offset (smoothly tracks finger via GPU transforms inside rAF). */
  setOffset: (offset: number) => void;
  /** Smoothly animate from the current offset to targetOffset (used on snap & mouse wheel). */
  animateTo: (targetOffset: number, durationMs?: number, onDone?: (finalOffset: number) => void) => void;
  /** Coast gently with finger release velocity (rows/sec), settle on nearest integer slot, and invoke onDone. */
  releaseWithVelocity: (velocityRowsPerSec: number, onDone?: (finalOffset: number) => void) => void;
  /** Stop any running snap/coast animation. */
  stopAnimation: () => void;
  /** Get the live floating virtual offset. */
  getOffset: () => number;
}

interface CenteredDrumWheelProps {
  items: DrumWheelItem[];
  initialIndex: number;
  width?: number;
  itemHeight?: number;
  visibleRows?: number;
  effectiveMode: 'light' | 'dark';
  align?: 'center' | 'left';
  ariaLabel: string;
  wrap?: boolean;
  onCenterChange?: (item: DrumWheelItem, index: number) => void;
  onBackdropClick?: () => void;
  onWheelDelta?: (deltaY: number) => void;
  onCardDragStart?: (e: React.PointerEvent<HTMLDivElement>) => void;
  wheelRef?: React.Ref<CenteredDrumWheelHandle>;
}

const SLOT_OFFSETS = [-4, -3, -2, -1, 0, 1, 2, 3, 4] as const;

export function wrapIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return ((index % length) + length) % length;
}

// Smooth cubic ease-out curve for crisp, natural deceleration
function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Ultra-smooth GPU-composited cylindrical drum scroll wheel.
 * - Renders only 9 DOM slots regardless of list size.
 * - Uses useLayoutEffect so slot content swaps and GPU transforms always land on the exact same painted frame.
 * - Supports true momentum coasting, soft cubic ease-out snapping, and cylindrical cosine perspective.
 */
const CenteredDrumWheelInner: React.FC<CenteredDrumWheelProps> = ({
  items,
  initialIndex,
  width = 204,
  itemHeight = 40,
  visibleRows = 7,
  effectiveMode,
  align = 'left',
  ariaLabel,
  wrap = true,
  onCenterChange,
  onBackdropClick,
  onWheelDelta,
  onCardDragStart,
  wheelRef,
}) => {
  const count = items.length;
  const height = itemHeight * visibleRows;
  const halfHeight = height / 2;
  const canWrap = wrap && count >= 3;

  const clampOrWrap = useCallback(
    (val: number): number => {
      if (count <= 0) return 0;
      if (canWrap) return val;
      return Math.max(0, Math.min(count - 1, val));
    },
    [count, canWrap]
  );

  const safeInitial = canWrap
    ? wrapIndex(Math.round(initialIndex), count)
    : Math.max(0, Math.min(count - 1, Math.round(initialIndex)));

  const offsetRef = useRef<number>(initialIndex);
  const baseIdxRef = useRef<number>(safeInitial);
  const [baseIdx, setBaseIdx] = useState<number>(safeInitial);
  const [entered, setEntered] = useState<boolean>(false);

  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dragRafRef = useRef<number | null>(null);
  const animRafRef = useRef<number | null>(null);
  const lastReportedRef = useRef<number>(safeInitial);
  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;

  const stopAnimation = useCallback(() => {
    if (animRafRef.current !== null) {
      window.cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
    if (dragRafRef.current !== null) {
      window.cancelAnimationFrame(dragRafRef.current);
      dragRafRef.current = null;
    }
  }, []);

  const applySlotTransforms = useCallback(
    (offset: number) => {
      if (count === 0) return;
      const rounded = Math.round(offset);
      const wrappedBase = canWrap
        ? wrapIndex(rounded, count)
        : Math.max(0, Math.min(count - 1, rounded));

      if (wrappedBase !== baseIdxRef.current) {
        baseIdxRef.current = wrappedBase;
        setBaseIdx(wrappedBase);
      }

      if (wrappedBase !== lastReportedRef.current) {
        lastReportedRef.current = wrappedBase;
        const item = items[wrappedBase];
        if (item && onCenterChangeRef.current) {
          onCenterChangeRef.current(item, wrappedBase);
        }
      }

      const frac = offset - rounded; // in [-0.5, 0.5]
      for (let i = 0; i < SLOT_OFFSETS.length; i += 1) {
        const el = slotRefs.current[i];
        if (!el) continue;
        const rel = SLOT_OFFSETS[i] - frac;
        const dist = Math.abs(rel);

        // Smooth cylindrical drum math (no stiff linear kinks)
        const angle = Math.max(-1.42, Math.min(1.42, rel * 0.305));
        const y = halfHeight + Math.sin(angle) * itemHeight * 3.35 - itemHeight / 2;
        const cosA = Math.max(0, Math.cos(angle * 0.92));
        const scale = 0.78 + Math.pow(cosA, 1.35) * 0.34; // 0.78 at edges -> 1.12 dead center
        const opacity =
          dist > 3.85
            ? 0
            : dist < 0.22
              ? 1
              : Math.max(0.04, Math.pow(Math.max(0, Math.cos((dist / 3.85) * (Math.PI / 2))), 1.5));

        el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
      }
    },
    [count, canWrap, items, halfHeight, itemHeight]
  );

  // Use useLayoutEffect so DOM transforms & swapped row labels ALWAYS paint in the exact same frame
  useLayoutEffect(() => {
    applySlotTransforms(offsetRef.current);
  }, [baseIdx, applySlotTransforms]);

  // Crisp subtle entrance animation on mount
  useEffect(() => {
    const id = window.requestAnimationFrame(() => setEntered(true));
    return () => {
      window.cancelAnimationFrame(id);
      stopAnimation();
    };
  }, [stopAnimation]);

  const animateTo = useCallback(
    (targetOffset: number, durationMs = 170, onDone?: (finalOffset: number) => void) => {
      stopAnimation();
      const startOffset = offsetRef.current;
      const clampedTarget = clampOrWrap(targetOffset);
      const delta = clampedTarget - startOffset;

      if (Math.abs(delta) < 0.002 || durationMs <= 0) {
        offsetRef.current = clampedTarget;
        applySlotTransforms(clampedTarget);
        onDone?.(clampedTarget);
        return;
      }

      const startTime = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / durationMs);
        const eased = easeOutCubic(t);
        const next = startOffset + delta * eased;
        offsetRef.current = next;
        applySlotTransforms(next);
        if (t < 1) {
          animRafRef.current = window.requestAnimationFrame(step);
        } else {
          animRafRef.current = null;
          offsetRef.current = clampedTarget;
          applySlotTransforms(clampedTarget);
          onDone?.(clampedTarget);
        }
      };
      animRafRef.current = window.requestAnimationFrame(step);
    },
    [stopAnimation, clampOrWrap, applySlotTransforms]
  );

  const releaseWithVelocity = useCallback(
    (velocityRowsPerSec: number, onDone?: (finalOffset: number) => void) => {
      stopAnimation();
      // Clamp maximum momentum projection so a huge flick glides cleanly ~5 rows max instead of losing context
      const clampedVel = Math.max(-14, Math.min(14, velocityRowsPerSec));
      const absVel = Math.abs(clampedVel);
      if (absVel < 0.9) {
        // Gentle release: crisp ease-out snap to nearest whole item
        animateTo(Math.round(offsetRef.current), 155, onDone);
        return;
      }
      // Natural momentum projection with deceleration proportional to flick strength
      const projectedRows = Math.max(-6, Math.min(6, clampedVel * 0.22));
      const target = Math.round(clampOrWrap(offsetRef.current + projectedRows));
      const distance = Math.abs(target - offsetRef.current);
      const durationMs = Math.max(180, Math.min(440, 140 + distance * 55));
      animateTo(target, durationMs, onDone);
    },
    [stopAnimation, clampOrWrap, animateTo]
  );

  useImperativeHandle(
    wheelRef,
    () => ({
      setOffset(nextOffset: number) {
        if (animRafRef.current !== null) {
          window.cancelAnimationFrame(animRafRef.current);
          animRafRef.current = null;
        }
        offsetRef.current = clampOrWrap(nextOffset);
        if (dragRafRef.current !== null) return;
        dragRafRef.current = window.requestAnimationFrame(() => {
          dragRafRef.current = null;
          applySlotTransforms(offsetRef.current);
        });
      },
      animateTo,
      releaseWithVelocity,
      stopAnimation,
      getOffset() {
        return offsetRef.current;
      },
    }),
    [clampOrWrap, applySlotTransforms, animateTo, releaseWithVelocity, stopAnimation]
  );

  if (count === 0) return null;

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[90] transition-opacity duration-150"
        style={{
          opacity: entered ? 1 : 0,
          backgroundColor:
            effectiveMode === 'dark' ? 'rgba(12, 10, 9, 0.24)' : 'rgba(28, 25, 23, 0.05)',
        }}
        onClick={onBackdropClick}
        aria-hidden="true"
      />
      <div
        role="listbox"
        aria-label={ariaLabel}
        onPointerDown={onCardDragStart}
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > 0) {
            e.preventDefault();
            onWheelDelta?.(e.deltaY);
          }
        }}
        className="fixed z-[100] rounded-2xl border overflow-hidden select-none touch-none"
        style={{
          left: '50%',
          top: '50%',
          width: `${width}px`,
          height: `${height}px`,
          opacity: entered ? 1 : 0,
          transform: entered
            ? 'translate(-50%, -50%) scale(1)'
            : 'translate(-50%, -50%) scale(0.93)',
          transition: 'opacity 130ms ease-out, transform 150ms cubic-bezier(0.22, 1, 0.36, 1)',
          backgroundColor: 'var(--bg-panel)',
          borderColor: effectiveMode === 'dark' ? 'var(--border-color)' : 'rgba(28, 25, 23, 0.06)',
          boxShadow:
            effectiveMode === 'dark'
              ? '0 20px 54px rgba(0, 0, 0, 0.58), 0 4px 12px rgba(0, 0, 0, 0.32)'
              : '0 18px 48px rgba(28, 25, 23, 0.14), 0 2px 10px rgba(28, 25, 23, 0.06)',
          contain: 'layout paint style',
          cursor: 'ns-resize',
        }}
      >
        {/* Ultra-subtle center selection band */}
        <div
          className="pointer-events-none absolute left-2 right-2 rounded-xl"
          style={{
            top: '50%',
            height: `${itemHeight + 2}px`,
            transform: 'translateY(-50%)',
            backgroundColor: effectiveMode === 'dark' ? 'var(--accent-soft)' : 'rgba(28, 25, 23, 0.035)',
            opacity: effectiveMode === 'dark' ? 0.5 : 1,
          }}
        />

        {/* Virtualized 9-slot cylindrical GPU layer */}
        <div className="relative w-full h-full pointer-events-none">
          {SLOT_OFFSETS.map((rel, slotIdx) => {
            const rawIdx = baseIdx + rel;
            const resolvedIdx = canWrap ? wrapIndex(rawIdx, count) : rawIdx;
            const item =
              resolvedIdx >= 0 && resolvedIdx < count ? items[resolvedIdx] : null;
            const isCenter = rel === 0;

            return (
              <div
                key={rel}
                ref={(el) => {
                  slotRefs.current[slotIdx] = el;
                }}
                className={`absolute left-0 right-0 flex items-center gap-2.5 will-change-transform ${
                  align === 'center' ? 'justify-center px-5' : 'justify-start pl-5 pr-4'
                } ${align === 'left' ? 'origin-left' : 'origin-center'}`}
                style={{
                  top: 0,
                  height: `${itemHeight}px`,
                  color: 'var(--text-primary)',
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                }}
              >
                {item && (
                  <>
                    {item.badge}
                    <span
                      className={`truncate leading-none text-[16px] tracking-tight ${
                        isCenter ? 'font-bold' : 'font-medium'
                      } ${align === 'left' ? 'flex-1 text-left' : ''}`}
                    >
                      {item.label}
                    </span>
                    {item.priority === 'dot' && (
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: 'var(--accent-primary)', opacity: 0.72 }}
                      />
                    )}
                    {item.priority === 'star' && (
                      <span
                        className="text-[11px] leading-none shrink-0"
                        style={{ color: '#f59e0b' }}
                        aria-hidden="true"
                      >
                        ★
                      </span>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>,
    document.body
  );
};

export const CenteredDrumWheel = React.memo(CenteredDrumWheelInner);
