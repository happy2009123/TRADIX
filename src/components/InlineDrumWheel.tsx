import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DrumWheelItem, wrapIndex } from './CenteredDrumWheel';

const SLOT_OFFSETS = [-2, -1, 0, 1, 2] as const;

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

interface InlineDrumWheelProps {
  items: DrumWheelItem[];
  valueId: string;
  onChange: (id: string) => void;
  itemHeight?: number;
  visibleRows?: number;
  effectiveMode: 'light' | 'dark';
  ariaLabel: string;
}

/**
 * Embedded hold-and-drag drum picker used inside sheets.
 * Renders a virtualized cylindrical wheel with momentum coasting and snap-to-center.
 */
export const InlineDrumWheel: React.FC<InlineDrumWheelProps> = ({
  items,
  valueId,
  onChange,
  itemHeight = 34,
  visibleRows = 5,
  effectiveMode,
  ariaLabel,
}) => {
  const count = items.length;
  const canWrap = count >= 3;
  const height = itemHeight * visibleRows;
  const halfHeight = height / 2;

  const resolvedIndex = Math.max(
    0,
    items.findIndex((item) => item.id === valueId)
  );
  const initialIndex = canWrap ? wrapIndex(resolvedIndex, count) : resolvedIndex;

  const offsetRef = useRef<number>(initialIndex);
  const [baseIdx, setBaseIdx] = useState<number>(initialIndex);
  const baseIdxRef = useRef<number>(initialIndex);
  const slotRefs = useRef<(HTMLDivElement | null)[]>([]);
  const rafRef = useRef<number | null>(null);
  const animRafRef = useRef<number | null>(null);
  const draggingRef = useRef<boolean>(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const clampOffset = useCallback(
    (val: number) => {
      if (count <= 0) return 0;
      if (canWrap) return val;
      return Math.max(0, Math.min(count - 1, val));
    },
    [count, canWrap]
  );

  const applyTransforms = useCallback(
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

      const frac = offset - rounded;
      for (let i = 0; i < SLOT_OFFSETS.length; i += 1) {
        const el = slotRefs.current[i];
        if (!el) continue;
        const rel = SLOT_OFFSETS[i] - frac;
        const dist = Math.abs(rel);
        const angle = Math.max(-1.35, Math.min(1.35, rel * 0.55));
        const y = halfHeight + Math.sin(angle) * itemHeight * 1.72 - itemHeight / 2;
        const scale = 0.82 + Math.pow(Math.max(0, Math.cos(angle)), 1.2) * 0.28;
        const opacity =
          dist > 2.45 ? 0 : dist < 0.25 ? 1 : Math.max(0.08, 1 - (dist - 0.25) * 0.42);
        el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
        el.style.opacity = opacity.toFixed(3);
      }
    },
    [count, canWrap, halfHeight, itemHeight]
  );

  useLayoutEffect(() => {
    applyTransforms(offsetRef.current);
  }, [baseIdx, applyTransforms]);

  const stopAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (animRafRef.current !== null) {
      window.cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  }, []);

  const animateTo = useCallback(
    (target: number, durationMs: number, onDone?: (finalOffset: number) => void) => {
      stopAnimation();
      const start = offsetRef.current;
      const clamped = clampOffset(target);
      const delta = clamped - start;
      if (Math.abs(delta) < 0.002 || durationMs <= 0) {
        offsetRef.current = clamped;
        applyTransforms(clamped);
        onDone?.(clamped);
        return;
      }
      const startTime = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - startTime) / durationMs);
        const next = start + delta * easeOutCubic(t);
        offsetRef.current = next;
        applyTransforms(next);
        if (t < 1) {
          animRafRef.current = window.requestAnimationFrame(step);
        } else {
          animRafRef.current = null;
          offsetRef.current = clamped;
          applyTransforms(clamped);
          onDone?.(clamped);
        }
      };
      animRafRef.current = window.requestAnimationFrame(step);
    },
    [stopAnimation, clampOffset, applyTransforms]
  );

  const commitOffset = useCallback(
    (offset: number) => {
      if (count === 0) return;
      const idx = canWrap
        ? wrapIndex(Math.round(offset), count)
        : Math.max(0, Math.min(count - 1, Math.round(offset)));
      const nextItem = itemsRef.current[idx];
      if (!nextItem) return;
      if (nextItem.id !== valueId) {
        onChangeRef.current(nextItem.id);
      }
    },
    [canWrap, count, valueId]
  );

  // Sync wheel when the active timeframe changes externally (e.g. tapping the grid)
  useEffect(() => {
    const idx = items.findIndex((item) => item.id === valueId);
    if (idx < 0 || draggingRef.current) return;
    const target = canWrap ? idx : Math.max(0, Math.min(count - 1, idx));
    const currentRounded = canWrap
      ? wrapIndex(Math.round(offsetRef.current), count)
      : Math.max(0, Math.min(count - 1, Math.round(offsetRef.current)));
    if (currentRounded === (canWrap ? wrapIndex(idx, count) : target)) return;
    // Choose shortest wrapped distance
    let delta = target - offsetRef.current;
    if (canWrap) {
      const norm = ((delta % count) + count) % count;
      delta = norm > count / 2 ? norm - count : norm;
    }
    animateTo(offsetRef.current + delta, 220);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valueId, count, canWrap]);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      stopAnimation();
    };
  }, [stopAnimation]);

  const handleWheel = useCallback(
    (deltaY: number) => {
      if (count <= 1) return;
      const step = deltaY > 0 ? 1 : -1;
      const target = clampOffset(Math.round(offsetRef.current) + step);
      animateTo(target, 140, (finalOffset) => commitOffset(finalOffset));
    },
    [animateTo, clampOffset, commitOffset, count]
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (count <= 1) return;
      cleanupRef.current?.();
      stopAnimation();
      e.stopPropagation();

      const startY = e.clientY;
      let dragAnchorY = startY;
      const startOffset = offsetRef.current;
      let offset = startOffset;
      let moved = false;
      let lastTime = performance.now();
      let lastOffset = startOffset;
      let velocity = 0;

      const onMove = (ev: PointerEvent) => {
        const dyFromStart = ev.clientY - startY;
        if (!moved) {
          if (Math.abs(dyFromStart) <= 3) return;
          moved = true;
          draggingRef.current = true;
          dragAnchorY = ev.clientY;
          lastTime = performance.now();
          lastOffset = startOffset;
          velocity = 0;
          return;
        }
        const now = performance.now();
        const dtSec = Math.max(0.004, (now - lastTime) / 1000);
        offset = startOffset - (ev.clientY - dragAnchorY) / (itemHeight * 0.95);
        const instantVel = (offset - lastOffset) / dtSec;
        velocity = velocity * 0.4 + instantVel * 0.6;
        lastTime = now;
        lastOffset = offset;
        offsetRef.current = offset;
        if (rafRef.current === null) {
          rafRef.current = window.requestAnimationFrame(() => {
            rafRef.current = null;
            applyTransforms(offsetRef.current);
          });
        }
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onEnd);
        window.removeEventListener('pointercancel', onCancel);
        draggingRef.current = false;
        if (cleanupRef.current === cleanup) cleanupRef.current = null;
      };

      const onEnd = () => {
        cleanup();
        if (!moved) return;
        const staleMs = performance.now() - lastTime;
        const releaseVel = staleMs > 90 ? 0 : velocity;
        const clampedVel = Math.max(-12, Math.min(12, releaseVel));
        let target = Math.round(offset);
        if (Math.abs(clampedVel) >= 0.8) {
          const projected = Math.max(-4, Math.min(4, clampedVel * 0.2));
          target = Math.round(clampOffset(offset + projected));
        }
        const distance = Math.abs(target - offset);
        const duration = Math.max(150, Math.min(360, 120 + distance * 50));
        animateTo(target, duration, (finalOffset) => {
          commitOffset(finalOffset);
        });
      };

      const onCancel = () => {
        cleanup();
        animateTo(Math.round(offsetRef.current), 150, (finalOffset) => {
          commitOffset(finalOffset);
        });
      };

      cleanupRef.current = cleanup;
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', onEnd);
      window.addEventListener('pointercancel', onCancel);
    },
    [animateTo, applyTransforms, clampOffset, commitOffset, count, itemHeight, stopAnimation]
  );

  if (count === 0) return null;

  return (
    <div
      role="listbox"
      aria-label={ariaLabel}
      onPointerDown={onPointerDown}
      onWheel={(e) => {
        if (Math.abs(e.deltaY) > 0) {
          e.preventDefault();
          handleWheel(e.deltaY);
        }
      }}
      className="relative w-full rounded-2xl border overflow-hidden select-none touch-none"
      style={{
        height: `${height}px`,
        backgroundColor: 'var(--bg-app)',
        borderColor: 'var(--border-color)',
        cursor: 'ns-resize',
      }}
    >
      {/* Center selection band */}
      <div
        className="pointer-events-none absolute left-2 right-2 rounded-xl border"
        style={{
          top: '50%',
          height: `${itemHeight + 4}px`,
          transform: 'translateY(-50%)',
          backgroundColor: 'var(--accent-soft)',
          borderColor: 'var(--accent-primary)',
          opacity: effectiveMode === 'dark' ? 0.75 : 0.9,
        }}
      />

      {/* Subtle top/bottom fade edges */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-6 z-10"
        style={{
          background: `linear-gradient(to bottom, var(--bg-app), transparent)`,
        }}
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-6 z-10"
        style={{
          background: `linear-gradient(to top, var(--bg-app), transparent)`,
        }}
      />

      {/* Drag affordance */}
      <div
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 z-10 flex flex-col items-center gap-0.5 opacity-45"
        aria-hidden="true"
      >
        <span className="text-[7px] leading-none">▲</span>
        <span className="text-[7px] leading-none">▼</span>
      </div>

      <div className="relative w-full h-full pointer-events-none">
        {SLOT_OFFSETS.map((rel, slotIdx) => {
          const rawIdx = baseIdx + rel;
          const resolved = canWrap ? wrapIndex(rawIdx, count) : rawIdx;
          const item = resolved >= 0 && resolved < count ? items[resolved] : null;
          const isCenter = rel === 0;
          return (
            <div
              key={rel}
              ref={(el) => {
                slotRefs.current[slotIdx] = el;
              }}
              className="absolute inset-x-0 flex items-center justify-center gap-2 will-change-transform"
              style={{
                top: 0,
                height: `${itemHeight}px`,
                color: isCenter ? 'var(--accent-primary)' : 'var(--text-primary)',
              }}
            >
              {item && (
                <>
                  <span
                    className={`truncate leading-none font-mono-tabular tracking-tight ${
                      isCenter ? 'text-[15px] font-bold' : 'text-[13px] font-medium'
                    }`}
                  >
                    {item.label}
                  </span>
                  {item.priority === 'star' && (
                    <span
                      className="text-[10px] leading-none shrink-0"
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
  );
};
