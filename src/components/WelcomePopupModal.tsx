import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { BrandMark } from './BrandMark';

interface WelcomePopupModalProps {
  currentName: string;
  onClose: () => void;
}

export const WelcomePopupModal: React.FC<WelcomePopupModalProps> = ({
  currentName,
  onClose,
}) => {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onClose();
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [onClose]);

  const displayName = currentName || 'Trader';

  return (
    <div
      className="meridian-toast-enter fixed bottom-16 md:bottom-5 right-4 z-[90] flex items-center gap-3 px-3.5 py-2.5 rounded-lg border text-xs select-none max-w-xs"
      style={{
        backgroundColor: 'var(--bg-panel)',
        borderColor: 'var(--border-color)',
        boxShadow: 'var(--shadow-popover)',
        color: 'var(--text-primary)',
      }}
      role="status"
      aria-live="polite"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <BrandMark className="w-5 h-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-xs leading-snug">Workspace ready, {displayName}</div>
        <div className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--text-secondary)' }}>
          Update your profile name or theme anytime in Settings.
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="p-1 rounded-md hover:bg-[var(--bg-surface-hover)] shrink-0 transition-colors"
        style={{ color: 'var(--text-muted)' }}
        aria-label="Dismiss welcome notice"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
