import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Wrench,
  X,
} from 'lucide-react';

export type FloatingAnnouncementTone = 'info' | 'warning' | 'success' | 'maintenance';

interface FloatingAnnouncementProps {
  message: string;
  tone: FloatingAnnouncementTone;
  onDismiss?: () => void;
  /** Render inline inside Admin Console live preview rather than fixed over the chart */
  inlinePreview?: boolean;
  /** Slightly dim preview when banner toggle is off */
  dimmed?: boolean;
  winterActive?: boolean;
  effectiveMode?: 'light' | 'dark';
}

interface ToneConfig {
  label: string;
  accent: string;
  tint: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const TONE_MAP: Record<FloatingAnnouncementTone, ToneConfig> = {
  info: {
    label: 'Update',
    accent: 'var(--accent-primary)',
    tint: 'var(--accent-soft)',
    Icon: Info,
  },
  warning: {
    label: 'Notice',
    accent: 'var(--warning)',
    tint: 'var(--warning-soft)',
    Icon: AlertTriangle,
  },
  success: {
    label: 'Live',
    accent: 'var(--bullish)',
    tint: 'var(--bullish-soft)',
    Icon: CheckCircle2,
  },
  maintenance: {
    label: 'Maintenance',
    accent: 'var(--bearish)',
    tint: 'var(--bearish-soft)',
    Icon: Wrench,
  },
};

export const FloatingAnnouncement: React.FC<FloatingAnnouncementProps> = ({
  message,
  tone,
  onDismiss,
  inlinePreview = false,
  dimmed = false,
}) => {
  const palette = TONE_MAP[tone];
  const Icon = palette.Icon;

  const wrapperClass = inlinePreview
    ? 'relative w-full'
    : 'meridian-popover-enter fixed top-[calc(env(safe-area-inset-top)+48px)] md:top-[112px] left-1/2 -translate-x-1/2 z-40 w-[min(94vw,720px)] pointer-events-auto';

  return (
    <div className={wrapperClass} role="status" aria-live="polite">
      <div
        className="flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs transition-opacity"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-popover)',
          opacity: dimmed ? 0.55 : 1,
        }}
      >
        <span
          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md shrink-0 font-semibold text-[11px]"
          style={{
            backgroundColor: palette.tint,
            color: palette.accent,
          }}
        >
          <Icon className="w-3.5 h-3.5 shrink-0" />
          <span>{palette.label}</span>
        </span>

        <p
          className="flex-1 min-w-0 text-xs leading-snug m-0"
          style={{ color: 'var(--text-primary)' }}
        >
          {message}
        </p>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss announcement"
            title="Dismiss"
            className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors hover:bg-[var(--bg-surface-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};
