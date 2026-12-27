import { useEffect, useState } from 'react';

/**
 * Keeps an overlay mounted while its exit animation plays.
 * Returns `mounted` (render it) and `closing` (apply exit animation class).
 */
export function usePresence(open: boolean, duration = 180): { mounted: boolean; closing: boolean } {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    let timer: number | undefined;
    if (open) {
      setMounted(true);
      setClosing(false);
    } else if (mounted) {
      setClosing(true);
      timer = window.setTimeout(() => {
        setMounted(false);
        setClosing(false);
      }, duration);
    }
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [open, mounted, duration]);

  return { mounted, closing };
}
