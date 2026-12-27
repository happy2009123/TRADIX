import React, { useCallback, useEffect, useRef } from 'react';

interface SwipeDownToCloseOptions {
  onClose: () => void;
  /** Distance in px the sheet must move down before it closes. */
  threshold?: number;
  enabled?: boolean;
}

/**
 * Adds a native-like swipe-down-to-close gesture to a modal or bottom sheet.
 *
 * Attach `swipeHandlers` to the drag handle / modal header area (add `touch-none`
 * so the browser does not scroll that area), and `panelRef` to the modal panel
 * that should move with the finger.
 */
export function useSwipeDownToClose({
  onClose,
  threshold = 88,
  enabled = true,
}: SwipeDownToCloseOptions) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const dragRef = useRef<{
    startY: number;
    startTime: number;
    pointerId: number;
  } | null>(null);
  const closingRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const setPanelTransform = useCallback((value: string, transition: string) => {
    const panel = panelRef.current;
    if (!panel) return;
    panel.style.transition = transition;
    panel.style.transform = value;
  }, []);

  const resetPanel = useCallback(() => {
    setPanelTransform('translate3d(0, 0, 0)', 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)');
    window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      panel.style.transition = '';
      panel.style.transform = '';
    }, 240);
  }, [setPanelTransform]);

  const onPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (!enabled || closingRef.current) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'button, a, input, textarea, select, [data-no-swipe-close], [role="slider"]'
        )
      ) {
        return;
      }
      const panel = panelRef.current;
      if (!panel) return;
      clearTimer();
      dragRef.current = {
        startY: e.clientY,
        startTime: performance.now(),
        pointerId: e.pointerId,
      };
      // The enter animation uses fill-mode both and would override inline transforms.
      // Stop it as soon as the user grabs the handle so the panel follows the finger.
      panel.style.animation = 'none';
      panel.style.willChange = 'transform';
      try {
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      } catch {
        // ignore capture errors
      }
      setPanelTransform('', 'none');
    },
    [clearTimer, enabled, setPanelTransform]
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      if (e.cancelable) e.preventDefault();
      const dy = e.clientY - drag.startY;
      // Small upward movement gets heavy resistance so upward swipes feel locked.
      const applyY = dy >= 0 ? dy : dy * 0.12;
      setPanelTransform(`translate3d(0, ${applyY}px, 0)`, 'none');
    },
    [setPanelTransform]
  );

  const endDrag = useCallback(
    (e: React.PointerEvent, cancelled = false) => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture?.(drag.pointerId);
      } catch {
        // ignore
      }
      if (cancelled) {
        resetPanel();
        return;
      }
      const dy = e.clientY - drag.startY;
      const elapsed = Math.max(1, performance.now() - drag.startTime);
      const velocity = dy / elapsed;
      const shouldClose = dy > threshold || (dy > 26 && velocity > 0.5);
      if (!shouldClose) {
        resetPanel();
        return;
      }
      closingRef.current = true;
      const panel = panelRef.current;
      const height = panel?.getBoundingClientRect().height ?? 420;
      setPanelTransform(
        `translate3d(0, ${Math.max(dy, height)}px, 0)`,
        'transform 200ms cubic-bezier(0.32, 0.72, 0, 1)'
      );
      clearTimer();
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        closingRef.current = false;
        const panelAfter = panelRef.current;
        if (panelAfter) {
          panelAfter.style.transition = '';
          panelAfter.style.transform = '';
          panelAfter.style.willChange = '';
        }
        onCloseRef.current();
      }, 205);
    },
    [clearTimer, resetPanel, setPanelTransform, threshold]
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent) => endDrag(e, false),
    [endDrag]
  );
  const onPointerCancel = useCallback(
    (e: React.PointerEvent) => endDrag(e, true),
    [endDrag]
  );

  return {
    panelRef,
    swipeHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
    },
  };
}
