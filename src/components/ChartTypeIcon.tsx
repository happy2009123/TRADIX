import React from 'react';
import { ChartType } from '../types/market';

interface ChartTypeIconProps {
  type: ChartType;
  className?: string;
}

/**
 * Crisp custom chart-type glyphs used across mobile and desktop selectors.
 */
export const ChartTypeIcon: React.FC<ChartTypeIconProps> = ({ type, className = 'w-5 h-5' }) => {
  switch (type) {
    case 'candlestick':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
          <line x1="7" y1="3" x2="7" y2="21" strokeLinecap="round" />
          <rect x="4.5" y="7" width="5" height="8" rx="1" fill="currentColor" stroke="none" />
          <line x1="17" y1="4" x2="17" y2="20" strokeLinecap="round" />
          <rect x="14.5" y="10" width="5" height="6" rx="1" fill="none" />
        </svg>
      );
    case 'hollow-candlestick':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
          <line x1="7" y1="3" x2="7" y2="21" strokeLinecap="round" />
          <rect x="4.5" y="6.5" width="5" height="9" rx="1" />
          <line x1="17" y1="4" x2="17" y2="20" strokeLinecap="round" />
          <rect x="14.5" y="10" width="5" height="6.5" rx="1" />
        </svg>
      );
    case 'heikin-ashi':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
          <line x1="6.5" y1="4" x2="6.5" y2="20" strokeLinecap="round" />
          <rect x="4" y="8" width="5" height="8" rx="1" fill="currentColor" stroke="none" />
          <line x1="17" y1="3.5" x2="17" y2="20.5" strokeLinecap="round" />
          <rect x="14.5" y="7" width="5" height="9.5" rx="1" fill="none" />
          <path d="M8 15.5h6.5" strokeLinecap="round" opacity="0.55" />
        </svg>
      );
    case 'bar':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
          <line x1="7" y1="4" x2="7" y2="20" strokeLinecap="round" />
          <line x1="4.5" y1="8" x2="7" y2="8" strokeLinecap="round" />
          <line x1="7" y1="15" x2="9.5" y2="15" strokeLinecap="round" />
          <line x1="17" y1="3.5" x2="17" y2="20.5" strokeLinecap="round" />
          <line x1="14.5" y1="7" x2="17" y2="7" strokeLinecap="round" />
          <line x1="17" y1="16" x2="19.5" y2="16" strokeLinecap="round" />
        </svg>
      );
    case 'line':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
          <path d="M3.5 16.5 8.5 11l4 3.2 4-6.2 3.8 2.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="8.5" cy="11" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="16.5" cy="8" r="1.25" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'area':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
          <path d="M3.5 16.5 8.5 11l4 3.2 4-6.2 3.8 2.6V20H3.5Z" fill="currentColor" opacity="0.16" stroke="none" />
          <path d="M3.5 16.5 8.5 11l4 3.2 4-6.2 3.8 2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'hlc-area':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
          <path d="M3.5 9.5 8 6.5l4.2 5 3.8-4 4.5 3.5V19H3.5Z" fill="currentColor" opacity="0.14" stroke="none" />
          <path d="M3.5 9.5 8 6.5l4.2 5 3.8-4 4.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M3.5 19 8 16.5l4.2 1.6 3.8-1.8 4.5 1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.65" />
        </svg>
      );
    case 'baseline':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className} aria-hidden="true">
          <line x1="3" y1="12" x2="21" y2="12" strokeDasharray="3 2.5" opacity="0.55" />
          <path d="M3.5 15.5 8 10l4 4.5 4-7 4.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="16" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'renko':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
          <rect x="4" y="14.5" width="5.5" height="5.5" rx="1" />
          <rect x="9.5" y="9" width="5.5" height="5.5" rx="1" fill="currentColor" stroke="none" />
          <rect x="14.5" y="4" width="5.5" height="5.5" rx="1" />
        </svg>
      );
    case 'volume':
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
          <line x1="5" y1="9" x2="5" y2="20" strokeLinecap="round" />
          <line x1="9.5" y1="5" x2="9.5" y2="20" strokeLinecap="round" />
          <line x1="14" y1="11" x2="14" y2="20" strokeLinecap="round" />
          <line x1="18.5" y1="7" x2="18.5" y2="20" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={className} aria-hidden="true">
          <line x1="7" y1="3" x2="7" y2="21" strokeLinecap="round" />
          <rect x="4.5" y="7" width="5" height="8" rx="1" fill="currentColor" stroke="none" />
          <line x1="17" y1="4" x2="17" y2="20" strokeLinecap="round" />
          <rect x="14.5" y="10" width="5" height="6" rx="1" />
        </svg>
      );
  }
};

export interface ChartTypeOption {
  value: ChartType;
  label: string;
  shortLabel: string;
  description: string;
}

export const CHART_TYPE_OPTIONS: ChartTypeOption[] = [
  { value: 'candlestick', label: 'Candlestick', shortLabel: 'Candles', description: 'Classic OHLC candle chart' },
  { value: 'hollow-candlestick', label: 'Hollow Candlestick', shortLabel: 'Hollow', description: 'Outlined up candles' },
  { value: 'heikin-ashi', label: 'Heikin-Ashi', shortLabel: 'Heikin-Ashi', description: 'Smoothed average candles' },
  { value: 'bar', label: 'OHLC Bars', shortLabel: 'Bars', description: 'Western bar chart' },
  { value: 'line', label: 'Line', shortLabel: 'Line', description: 'Close price line' },
  { value: 'area', label: 'Area', shortLabel: 'Area', description: 'Filled close line' },
  { value: 'hlc-area', label: 'HLC Area', shortLabel: 'HLC Area', description: 'High-low-close ribbon' },
  { value: 'baseline', label: 'Baseline', shortLabel: 'Baseline', description: 'Split around a baseline' },
  { value: 'renko', label: 'Renko', shortLabel: 'Renko', description: 'Brick-based price movement' },
  { value: 'volume', label: 'Volume', shortLabel: 'Volume', description: 'Traded volume columns' },
];

export function getChartTypeLabel(type: ChartType): string {
  return CHART_TYPE_OPTIONS.find((opt) => opt.value === type)?.label ?? 'Candlestick';
}

export function getChartTypeShortLabel(type: ChartType): string {
  return CHART_TYPE_OPTIONS.find((opt) => opt.value === type)?.shortLabel ?? 'Candles';
}
