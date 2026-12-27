import React from 'react';

interface IconProps {
  className?: string;
  strokeWidth?: number;
}

/**
 * 6-Dot TradingView Drag Grip Handle
 */
export const TvGripDotsIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 14 18"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <circle cx="4" cy="3.5" r="1.45" />
    <circle cx="10" cy="3.5" r="1.45" />
    <circle cx="4" cy="9" r="1.45" />
    <circle cx="10" cy="9" r="1.45" />
    <circle cx="4" cy="14.5" r="1.45" />
    <circle cx="10" cy="14.5" r="1.45" />
  </svg>
);

/**
 * Short Position (Risk/Reward) Icon - 3 lines with 'S' in center
 */
export const TvShortPositionIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    {/* Top stop loss line with endpoint ticks */}
    <line x1="3.5" y1="5.5" x2="20.5" y2="5.5" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="5" cy="5.5" r="1" fill="currentColor" />
    <circle cx="19" cy="5.5" r="1" fill="currentColor" />
    {/* Middle entry line with S */}
    <line x1="3.5" y1="12" x2="8.5" y2="12" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="5" cy="12" r="1" fill="currentColor" />
    <line x1="15.5" y1="12" x2="20.5" y2="12" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="19" cy="12" r="1" fill="currentColor" />
    <text
      x="12"
      y="14.4"
      fontSize="7.5"
      fontWeight="700"
      fontFamily="-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif"
      textAnchor="middle"
      fill="currentColor"
      stroke="none"
    >
      S
    </text>
    {/* Bottom take profit line with endpoint ticks */}
    <line x1="3.5" y1="18.5" x2="20.5" y2="18.5" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="5" cy="18.5" r="1" fill="currentColor" />
    <circle cx="19" cy="18.5" r="1" fill="currentColor" />
  </svg>
);

/**
 * Long Position (Risk/Reward) Icon - 3 lines with 'L' in center
 */
export const TvLongPositionIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    {/* Top take profit line with endpoint ticks */}
    <line x1="3.5" y1="5.5" x2="20.5" y2="5.5" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="5" cy="5.5" r="1" fill="currentColor" />
    <circle cx="19" cy="5.5" r="1" fill="currentColor" />
    {/* Middle entry line with L */}
    <line x1="3.5" y1="12" x2="8.5" y2="12" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="5" cy="12" r="1" fill="currentColor" />
    <line x1="15.5" y1="12" x2="20.5" y2="12" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="19" cy="12" r="1" fill="currentColor" />
    <text
      x="12"
      y="14.4"
      fontSize="7.5"
      fontWeight="700"
      fontFamily="-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif"
      textAnchor="middle"
      fill="currentColor"
      stroke="none"
    >
      L
    </text>
    {/* Bottom stop loss line with endpoint ticks */}
    <line x1="3.5" y1="18.5" x2="20.5" y2="18.5" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="5" cy="18.5" r="1" fill="currentColor" />
    <circle cx="19" cy="18.5" r="1" fill="currentColor" />
  </svg>
);

/**
 * Trendline Icon - Diagonal segment with 2 hollow circular vertex handles
 */
export const TvTrendlineIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="6.8" y1="17.2" x2="17.2" y2="6.8" strokeWidth="1.95" strokeLinecap="round" />
    <circle cx="5.5" cy="18.5" r="2.2" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.95" />
    <circle cx="18.5" cy="5.5" r="2.2" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.95" />
  </svg>
);

/**
 * Rectangle Icon - Rectangle with 4 hollow circular vertex node handles
 */
export const TvRectangleIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <rect x="5.5" y="5.5" width="13" height="13" strokeWidth="1.85" rx="0.5" />
    <circle cx="5.5" cy="5.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="18.5" cy="5.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="18.5" cy="18.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="5.5" cy="18.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
  </svg>
);

/**
 * Parallel Channel Icon - Two parallel lines with 4 hollow circular vertex node handles
 */
export const TvChannelIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="6.8" y1="11.8" x2="17.2" y2="4.5" strokeWidth="1.85" strokeLinecap="round" />
    <line x1="6.8" y1="19.5" x2="17.2" y2="12.2" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="5.5" cy="12.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="18.5" cy="3.8" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="5.5" cy="20.2" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="18.5" cy="11.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
  </svg>
);

/**
 * Triangle Icon - Triangle with 3 hollow circular corner handles
 */
export const TvTriangleIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <polygon points="12,5.5 19.5,18.5 4.5,18.5" strokeWidth="1.85" strokeLinejoin="round" />
    <circle cx="12" cy="5.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="19.5" cy="18.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="4.5" cy="18.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
  </svg>
);

/**
 * Eraser Icon - Slanted rubber block eraser
 */
export const TvEraserIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <path
      d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M22 21H7" strokeWidth="1.85" strokeLinecap="round" />
    <path d="m5 11 9 9" strokeWidth="1.85" strokeLinecap="round" />
  </svg>
);

/**
 * Text Icon - Classic serif capital 'T'
 */
export const TvTextIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" stroke="none" className={className} aria-hidden="true">
    <path d="M5 4.5h14v2.8h-1.5c-.2-.9-.7-1.4-1.8-1.4h-2.5v11.6c0 .8.5 1.1 1.5 1.2V20.5H9.3v-1.8c1-.1 1.5-.4 1.5-1.2V5.9H8.3c-1.1 0-1.6.5-1.8 1.4H5V4.5z" />
  </svg>
);

/**
 * Down Arrow Icon - Clean hollow arrow pointing down
 */
export const TvArrowDownIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="12" y1="4.5" x2="12" y2="18.5" strokeWidth="1.95" strokeLinecap="round" />
    <path d="M6 13.5l6 6 6-6" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * Up Arrow Icon - Clean hollow arrow pointing up
 */
export const TvArrowUpIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="12" y1="19.5" x2="12" y2="5.5" strokeWidth="1.95" strokeLinecap="round" />
    <path d="M6 10.5l6-6 6 6" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * Arrow / Ray Icon - Diagonal ray with arrow head
 */
export const TvArrowIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="5.5" y1="18.5" x2="18" y2="6" strokeWidth="1.95" strokeLinecap="round" />
    <path d="M11 5h8v8" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * Ray with Node Handle Icon
 */
export const TvRayIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="7" y1="17" x2="18" y2="6" strokeWidth="1.95" strokeLinecap="round" />
    <circle cx="5.5" cy="18.5" r="2.2" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.85" />
    <path d="M12.5 5.5H18.5V11.5" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * Brush / Calligraphy Pen Icon
 */
export const TvBrushIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <path
      d="m14.5 4 5.5 5.5-8.5 8.5c-.8.8-1.9 1.3-3 1.4-1.2.1-2.2-.4-2.8-1.3-.7-.9-.7-2.1-.2-3.1L14.5 4z"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="m11.5 7 5.5 5.5" strokeWidth="1.85" strokeLinecap="round" />
    <path d="M4.5 20.5c2-.8 4.5-.4 6 .5" strokeWidth="1.85" strokeLinecap="round" />
  </svg>
);

/**
 * Horizontal Line Icon - Line with center hollow circular handle
 */
export const TvHLineIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="3" y1="12" x2="9.8" y2="12" strokeWidth="1.95" strokeLinecap="round" />
    <circle cx="12" cy="12" r="2.2" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.95" />
    <line x1="14.2" y1="12" x2="21" y2="12" strokeWidth="1.95" strokeLinecap="round" />
  </svg>
);

/**
 * Horizontal Ray Icon - Left hollow handle with right ray arrow
 */
export const TvHRayIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <circle cx="5.5" cy="12" r="2.2" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.95" />
    <line x1="7.7" y1="12" x2="19.5" y2="12" strokeWidth="1.95" strokeLinecap="round" />
    <path d="M15.5 8.5l4 3.5-4 3.5" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * Vertical Line Icon - Line with center hollow circular handle
 */
export const TvVLineIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="12" y1="3" x2="12" y2="9.8" strokeWidth="1.95" strokeLinecap="round" />
    <circle cx="12" cy="12" r="2.2" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.95" />
    <line x1="12" y1="14.2" x2="12" y2="21" strokeWidth="1.95" strokeLinecap="round" />
  </svg>
);

/**
 * Ellipse / Circle Icon - Hollow ellipse with 4 vertex handles
 */
export const TvEllipseIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8" strokeWidth="1.85" />
    <circle cx="12" cy="4" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="20" cy="12" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="12" cy="20" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="4" cy="12" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

/**
 * Fibonacci Retracement Icon - Multi-level horizontal lines with handles
 */
export const TvFibonacciIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="3.5" y1="5" x2="20.5" y2="5" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="3.5" y1="9.5" x2="20.5" y2="9.5" strokeWidth="1.75" strokeLinecap="round" strokeDasharray="2 2" />
    <line x1="3.5" y1="14.5" x2="20.5" y2="14.5" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="3.5" y1="19" x2="20.5" y2="19" strokeWidth="1.75" strokeLinecap="round" />
    <circle cx="7" cy="5" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="17" cy="19" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

/**
 * Measure Ruler Icon
 */
export const TvMeasureIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <rect x="3.5" y="7" width="17" height="10" rx="1.5" strokeWidth="1.85" />
    <line x1="6.5" y1="7" x2="6.5" y2="11" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="9.5" y1="7" x2="9.5" y2="13" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="12.5" y1="7" x2="12.5" y2="11" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="15.5" y1="7" x2="15.5" y2="13" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="18.5" y1="7" x2="18.5" y2="11" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);

/**
 * Cursor / Pan Pointer Icon
 */
export const TvCursorIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <path d="M4 4l7 16 2.5-6.5L20 11 4 4z" strokeWidth="1.95" strokeLinejoin="round" />
  </svg>
);

/**
 * Crosshair Icon
 */
export const TvCrosshairIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="3.2" strokeWidth="1.85" />
    <line x1="12" y1="3" x2="12" y2="6.8" strokeWidth="1.85" strokeLinecap="round" />
    <line x1="12" y1="17.2" x2="12" y2="21" strokeWidth="1.85" strokeLinecap="round" />
    <line x1="3" y1="12" x2="6.8" y2="12" strokeWidth="1.85" strokeLinecap="round" />
    <line x1="17.2" y1="12" x2="21" y2="12" strokeWidth="1.85" strokeLinecap="round" />
  </svg>
);

/**
 * Magnet Snap Icon
 */
export const TvMagnetIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <path
      d="M5 10v4a7 7 0 0 0 14 0v-4M5 10H9M15 10h4M5 6v4M9 6v4M15 6v4M19 6v4"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/* --- Additional TradingView Tool Icons --- */

export const TvInfoLineIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="5" y1="18.5" x2="17" y2="6.5" strokeWidth="1.85" strokeLinecap="round" />
    <rect x="12.5" y="13" width="8" height="6.5" rx="1.2" strokeWidth="1.65" />
    <circle cx="5" cy="18.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="17" cy="6.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
  </svg>
);

export const TvExtendedLineIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="3.5" y1="20.5" x2="20.5" y2="3.5" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="8" cy="16" r="1.9" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="16" cy="8" r="1.9" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
  </svg>
);

export const TvTrendAngleIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="5" y1="18" x2="19.5" y2="18" strokeWidth="1.7" strokeDasharray="2 2" strokeLinecap="round" />
    <line x1="5" y1="18" x2="17" y2="6.5" strokeWidth="1.85" strokeLinecap="round" />
    <path d="M11 18a6 6 0 0 0-1.9-4.3" strokeWidth="1.7" strokeLinecap="round" />
    <circle cx="5" cy="18" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="17" cy="6.5" r="1.8" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
  </svg>
);

export const TvCrossLineIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="3" y1="12" x2="21" y2="12" strokeWidth="1.85" strokeLinecap="round" />
    <line x1="12" y1="3" x2="12" y2="21" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="12" cy="12" r="2.1" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.85" />
  </svg>
);

export const TvDisjointChannelIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="5" y1="11" x2="19" y2="5" strokeWidth="1.85" strokeLinecap="round" />
    <line x1="5" y1="16" x2="19" y2="20" strokeWidth="1.85" strokeLinecap="round" />
    <circle cx="5" cy="11" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="19" cy="5" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="5" cy="16" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const TvFibExtensionIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <polyline points="4,17 9,7 14,13" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 2" />
    <line x1="11" y1="5" x2="20.5" y2="5" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="11" y1="10" x2="20.5" y2="10" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="11" y1="16.5" x2="20.5" y2="16.5" strokeWidth="1.75" strokeLinecap="round" />
    <circle cx="4" cy="17" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="9" cy="7" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="14" cy="13" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const TvFibChannelIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="4" y1="14" x2="17" y2="4.5" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="5.5" y1="17" x2="18.5" y2="7.5" strokeWidth="1.6" strokeDasharray="2 2" strokeLinecap="round" />
    <line x1="7" y1="20" x2="20" y2="10.5" strokeWidth="1.75" strokeLinecap="round" />
    <circle cx="4" cy="14" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="17" cy="4.5" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const TvPitchforkIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="4.5" y1="19.5" x2="19.5" y2="4.5" strokeWidth="1.85" strokeLinecap="round" />
    <polyline points="8.5,8.5 15.5,15.5" strokeWidth="1.6" strokeDasharray="2 2" />
    <line x1="8.5" y1="8.5" x2="15" y2="2" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="15.5" y1="15.5" x2="22" y2="9" strokeWidth="1.75" strokeLinecap="round" />
    <circle cx="4.5" cy="19.5" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="8.5" cy="8.5" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="15.5" cy="15.5" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const TvGannBoxIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <rect x="4.5" y="4.5" width="15" height="15" strokeWidth="1.75" />
    <line x1="4.5" y1="19.5" x2="19.5" y2="4.5" strokeWidth="1.6" />
    <line x1="4.5" y1="19.5" x2="19.5" y2="12" strokeWidth="1.55" />
    <line x1="4.5" y1="19.5" x2="12" y2="4.5" strokeWidth="1.55" />
    <line x1="4.5" y1="12" x2="19.5" y2="12" strokeWidth="1.5" strokeDasharray="2 2" />
  </svg>
);

export const TvForecastIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="4.5" y1="18" x2="18.5" y2="6.5" strokeWidth="1.85" strokeLinecap="round" />
    <path d="M13.5 6H19v5.5" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="4" y="4.5" width="7.5" height="4.5" rx="1" strokeWidth="1.6" />
    <circle cx="4.5" cy="18" r="1.7" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
  </svg>
);

export const TvPriceRangeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <rect x="6" y="4.5" width="12" height="15" rx="1" strokeWidth="1.7" strokeDasharray="2 2" />
    <line x1="12" y1="6.5" x2="12" y2="17.5" strokeWidth="1.85" strokeLinecap="round" />
    <path d="M9.5 9L12 6.5L14.5 9M9.5 15L12 17.5L14.5 15" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const TvDateRangeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <rect x="4.5" y="6" width="15" height="12" rx="1" strokeWidth="1.7" strokeDasharray="2 2" />
    <line x1="6.5" y1="12" x2="17.5" y2="12" strokeWidth="1.85" strokeLinecap="round" />
    <path d="M9 9.5L6.5 12L9 14.5M15 9.5L17.5 12L15 14.5" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const TvDatePriceRangeIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <rect x="4.5" y="4.5" width="15" height="15" rx="1" strokeWidth="1.75" />
    <line x1="12" y1="6.5" x2="12" y2="17.5" strokeWidth="1.7" strokeLinecap="round" />
    <line x1="6.5" y1="12" x2="17.5" y2="12" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const TvHighlighterIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <path d="m9 11-5 5v4h4l5-5" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
    <path d="m14.5 5.5 4 4-6.5 6.5-4-4 6.5-6.5z" strokeWidth="1.85" strokeLinejoin="round" />
    <line x1="3.5" y1="20.5" x2="15.5" y2="20.5" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

export const TvRotatedRectangleIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <polygon points="4.5,14 14,4.5 19.5,10 10,19.5" strokeWidth="1.85" strokeLinejoin="round" />
    <circle cx="4.5" cy="14" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="14" cy="4.5" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="10" cy="19.5" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const TvArcIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <path d="M4.5 17.5C6.5 7 17.5 7 19.5 17.5" strokeWidth="1.9" strokeLinecap="round" />
    <circle cx="4.5" cy="17.5" r="1.7" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="12" cy="9.5" r="1.7" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="19.5" cy="17.5" r="1.7" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.75" />
  </svg>
);

export const TvPolylineIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <polyline points="4,17 9,8 14.5,14.5 19.5,5.5" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="4" cy="17" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="9" cy="8" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="14.5" cy="14.5" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="19.5" cy="5.5" r="1.6" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const TvXabcdIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <polyline points="3.5,18 7.5,6.5 12,14 16,5.5 20.5,16" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
    <line x1="3.5" y1="18" x2="12" y2="14" strokeWidth="1.5" strokeDasharray="2 2" />
    <line x1="12" y1="14" x2="20.5" y2="16" strokeWidth="1.5" strokeDasharray="2 2" />
  </svg>
);

export const TvAbcdIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <polyline points="4.5,17 9.5,6.5 14.5,14.5 19.5,5.5" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="4.5" cy="17" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="9.5" cy="6.5" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="14.5" cy="14.5" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="19.5" cy="5.5" r="1.5" fill="var(--bg-panel, #ffffff)" stroke="currentColor" strokeWidth="1.7" />
  </svg>
);

export const TvHeadShouldersIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <polyline points="3,17 6,10 9,16.5 12,4.5 15,16.5 18,10 21,17" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    <line x1="3" y1="16.5" x2="21" y2="16.5" strokeWidth="1.6" strokeDasharray="2 2" />
  </svg>
);

export const TvElliottImpulseIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <polyline points="3.5,18.5 7,12 9.5,15.5 13.5,7.5 16,12 20,4.5" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
    <text
      x="6.5"
      y="9.5"
      fontSize="6.5"
      fontWeight="700"
      fontFamily="-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif"
      fill="currentColor"
      stroke="none"
    >
      1
    </text>
    <text
      x="13"
      y="6"
      fontSize="6.5"
      fontWeight="700"
      fontFamily="-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif"
      fill="currentColor"
      stroke="none"
    >
      3
    </text>
    <text
      x="19.5"
      y="9.5"
      fontSize="6.5"
      fontWeight="700"
      fontFamily="-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif"
      fill="currentColor"
      stroke="none"
    >
      5
    </text>
  </svg>
);

export const TvElliottCorrectionIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <polyline points="4.5,6.5 9.5,17 14.5,10 19.5,19" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" />
    <text
      x="9"
      y="22"
      fontSize="6.5"
      fontWeight="700"
      fontFamily="-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif"
      fill="currentColor"
      stroke="none"
    >
      A
    </text>
    <text
      x="14"
      y="8"
      fontSize="6.5"
      fontWeight="700"
      fontFamily="-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif"
      fill="currentColor"
      stroke="none"
    >
      B
    </text>
  </svg>
);

export const TvNoteIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <path d="M5 4.5h14v11.5l-4 4H5V4.5z" strokeWidth="1.85" strokeLinejoin="round" />
    <path d="M15 20v-4h4" strokeWidth="1.75" strokeLinejoin="round" />
    <line x1="8.5" y1="9.5" x2="15.5" y2="9.5" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="8.5" y1="13" x2="12.5" y2="13" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);

export const TvCalloutIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <path d="M4.5 5.5h15v10h-7.5l-4.5 3.5v-3.5H4.5v-10z" strokeWidth="1.85" strokeLinejoin="round" />
    <line x1="8" y1="9.5" x2="16" y2="9.5" strokeWidth="1.75" strokeLinecap="round" />
    <line x1="8" y1="12.5" x2="13" y2="12.5" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);

export const TvPriceLabelIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <path d="M4.5 14.5 9 9.5h10.5v7H9l-4.5-2z" strokeWidth="1.85" strokeLinejoin="round" />
    <circle cx="9.5" cy="13" r="1" fill="currentColor" />
    <line x1="12.5" y1="13" x2="17" y2="13" strokeWidth="1.75" strokeLinecap="round" />
  </svg>
);

export const TvFlagIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" className={className} aria-hidden="true">
    <line x1="6" y1="4" x2="6" y2="20" strokeWidth="1.9" strokeLinecap="round" />
    <path d="M6 5h12l-2.8 4L18 13H6" strokeWidth="1.85" strokeLinejoin="round" />
  </svg>
);

