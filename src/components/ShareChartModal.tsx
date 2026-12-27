import React, { useMemo, useState } from 'react';
import { Camera, Check, Copy, Link2, Share2, X } from 'lucide-react';
import { ChartPaneState } from '../types/market';
import { buildShareableSetupUrl } from '../utils/shareSetup';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

interface ShareChartModalProps {
  open: boolean;
  onClose: () => void;
  pane: ChartPaneState;
  onDownloadSnapshot: () => void;
}

export const ShareChartModal: React.FC<ShareChartModalProps> = ({
  open,
  onClose,
  pane,
  onDownloadSnapshot,
}) => {
  const [note, setNote] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const swipe = useSwipeDownToClose({ onClose, enabled: open });

  const shareUrl = useMemo(
    () => (open ? buildShareableSetupUrl(pane, note) : ''),
    [open, pane, note]
  );

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Fallback: select input text
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Share Chart Setup"
    >
      <div
        ref={swipe.panelRef}
        className="meridian-modal-enter w-full max-w-md rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-modal)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          {...swipe.swipeHandlers}
          className="flex items-center justify-between gap-3 px-5 py-3.5 border-b touch-none cursor-grab active:cursor-grabbing select-none"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Share2 className="w-4 h-4 shrink-0" style={{ color: 'var(--text-secondary)' }} />
            <div className="min-w-0">
              <h2 className="text-[14px] font-semibold leading-tight truncate">Share Chart Setup</h2>
              <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                Copy a live setup link or export a crisp PNG snapshot
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="meridian-btn-icon w-8 h-8 shrink-0"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-3.5">
          <div
            className="rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center gap-2"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-color)',
            }}
          >
            <span className="font-bold">{pane.symbol}</span>
            <span
              className="font-mono-tabular text-[11px] px-2 py-0.5 rounded-full"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
            >
              {pane.timeframe}
            </span>
            <span
              className="capitalize text-[11px] px-2 py-0.5 rounded-full"
              style={{ backgroundColor: 'var(--bg-panel)', color: 'var(--text-secondary)' }}
            >
              {pane.chartType}
            </span>
            <span className="text-[11px] ml-auto" style={{ color: 'var(--text-muted)' }}>
              {pane.indicators.length} indicator{pane.indicators.length === 1 ? '' : 's'}
            </span>
          </div>

          <label className="flex flex-col gap-1.5 text-xs">
            <span className="font-medium" style={{ color: 'var(--text-secondary)' }}>
              Trade Idea Note (optional)
            </span>
            <input
              type="text"
              value={note}
              maxLength={180}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Breakout watch above resistance"
              className="h-9 px-3 rounded-xl border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-color)',
                color: 'var(--text-primary)',
              }}
            />
          </label>

          <div className="flex flex-col gap-1.5 text-xs">
            <span className="font-medium flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
              <Link2 className="w-3.5 h-3.5" />
              Shareable Setup Link
            </span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 h-9 px-3 rounded-xl border font-mono-tabular text-[11px]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-color)',
                  color: 'var(--text-secondary)',
                }}
              />
              <button
                type="button"
                onClick={handleCopy}
                className="meridian-btn-primary flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-semibold shrink-0"
              >
                {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Includes symbol, timeframe, chart type, and indicators (including custom scripts).
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              onDownloadSnapshot();
              onClose();
            }}
            className="meridian-btn-secondary mt-1 flex items-center justify-center gap-1.5 h-9 rounded-full text-xs font-semibold"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Download PNG Chart Snapshot</span>
          </button>
        </div>
      </div>
    </div>
  );
};
