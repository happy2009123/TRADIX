import React from 'react';
import { DrawingTool } from '../types/market';
import {
  TvAbcdIcon,
  TvArcIcon,
  TvArrowDownIcon,
  TvArrowIcon,
  TvArrowUpIcon,
  TvBrushIcon,
  TvCalloutIcon,
  TvChannelIcon,
  TvCrosshairIcon,
  TvCrossLineIcon,
  TvCursorIcon,
  TvDatePriceRangeIcon,
  TvDateRangeIcon,
  TvDisjointChannelIcon,
  TvEllipseIcon,
  TvElliottCorrectionIcon,
  TvElliottImpulseIcon,
  TvEraserIcon,
  TvExtendedLineIcon,
  TvFibChannelIcon,
  TvFibExtensionIcon,
  TvFibonacciIcon,
  TvFlagIcon,
  TvForecastIcon,
  TvGannBoxIcon,
  TvHeadShouldersIcon,
  TvHighlighterIcon,
  TvHLineIcon,
  TvHRayIcon,
  TvInfoLineIcon,
  TvLongPositionIcon,
  TvMeasureIcon,
  TvNoteIcon,
  TvPitchforkIcon,
  TvPolylineIcon,
  TvPriceLabelIcon,
  TvPriceRangeIcon,
  TvRayIcon,
  TvRectangleIcon,
  TvRotatedRectangleIcon,
  TvShortPositionIcon,
  TvTextIcon,
  TvTrendAngleIcon,
  TvTrendlineIcon,
  TvTriangleIcon,
  TvVLineIcon,
  TvXabcdIcon,
} from '../components/TradingViewIcons';

export interface DrawingToolDescriptor {
  id: DrawingTool;
  label: string;
  hint?: string;
  section?: string;
  shortcut?: string;
  Icon: React.ComponentType<{ size?: number; className?: string }>;
}

export interface DrawingToolGroup {
  groupId: string;
  label: string;
  items: DrawingToolDescriptor[];
}

export const TRADINGVIEW_TOOL_GROUPS: DrawingToolGroup[] = [
  {
    groupId: 'cursor',
    label: 'Cursors',
    items: [
      { id: 'cursor', label: 'Cursor', Icon: TvCursorIcon },
      { id: 'crosshair', label: 'Crosshair', Icon: TvCrosshairIcon },
    ],
  },
  {
    groupId: 'lines',
    label: 'Trend Line Tools',
    items: [
      { id: 'trendline', label: 'Trend Line', section: 'Lines', shortcut: 'Alt+T', Icon: TvTrendlineIcon },
      { id: 'ray', label: 'Ray', section: 'Lines', Icon: TvRayIcon },
      { id: 'info-line', label: 'Info Line', section: 'Lines', Icon: TvInfoLineIcon },
      { id: 'extended-line', label: 'Extended Line', section: 'Lines', Icon: TvExtendedLineIcon },
      { id: 'trend-angle', label: 'Trend Angle', section: 'Lines', Icon: TvTrendAngleIcon },
      { id: 'hline', label: 'Horizontal Line', section: 'Lines', shortcut: 'Alt+H', Icon: TvHLineIcon },
      { id: 'hray', label: 'Horizontal Ray', section: 'Lines', shortcut: 'Alt+J', Icon: TvHRayIcon },
      { id: 'vline', label: 'Vertical Line', section: 'Lines', shortcut: 'Alt+V', Icon: TvVLineIcon },
      { id: 'cross-line', label: 'Cross Line', section: 'Lines', Icon: TvCrossLineIcon },
      { id: 'channel', label: 'Parallel Channel', section: 'Channels', Icon: TvChannelIcon },
      { id: 'disjoint-channel', label: 'Disjoint Channel', section: 'Channels', Icon: TvDisjointChannelIcon },
    ],
  },
  {
    groupId: 'fib',
    label: 'Gann & Fibonacci',
    items: [
      { id: 'fibonacci', label: 'Fib Retracement', section: 'Fibonacci', shortcut: 'Alt+F', Icon: TvFibonacciIcon },
      { id: 'fib-extension', label: 'Trend-Based Fib Extension', section: 'Fibonacci', Icon: TvFibExtensionIcon },
      { id: 'fib-channel', label: 'Fib Channel', section: 'Fibonacci', Icon: TvFibChannelIcon },
      { id: 'pitchfork', label: 'Pitchfork', section: 'Pitchforks', Icon: TvPitchforkIcon },
      { id: 'gann-box', label: 'Gann Box', section: 'Gann', Icon: TvGannBoxIcon },
    ],
  },
  {
    groupId: 'trading',
    label: 'Projection & Trading',
    items: [
      { id: 'long-position', label: 'Long Position', section: 'Positions', Icon: TvLongPositionIcon },
      { id: 'short-position', label: 'Short Position', section: 'Positions', Icon: TvShortPositionIcon },
      { id: 'forecast', label: 'Forecast', section: 'Projection', Icon: TvForecastIcon },
      { id: 'price-range', label: 'Price Range', section: 'Measurers', Icon: TvPriceRangeIcon },
      { id: 'date-range', label: 'Date Range', section: 'Measurers', Icon: TvDateRangeIcon },
      { id: 'date-price-range', label: 'Date & Price Range', section: 'Measurers', Icon: TvDatePriceRangeIcon },
    ],
  },
  {
    groupId: 'shapes',
    label: 'Brushes & Shapes',
    items: [
      { id: 'brush', label: 'Brush', section: 'Brushes', Icon: TvBrushIcon },
      { id: 'highlighter', label: 'Highlighter', section: 'Brushes', Icon: TvHighlighterIcon },
      { id: 'rectangle', label: 'Rectangle', section: 'Shapes', Icon: TvRectangleIcon },
      { id: 'rotated-rectangle', label: 'Rotated Rectangle', section: 'Shapes', Icon: TvRotatedRectangleIcon },
      { id: 'ellipse', label: 'Ellipse', section: 'Shapes', Icon: TvEllipseIcon },
      { id: 'triangle', label: 'Triangle', section: 'Shapes', Icon: TvTriangleIcon },
      { id: 'arc', label: 'Arc', section: 'Shapes', Icon: TvArcIcon },
      { id: 'polyline', label: 'Polyline', section: 'Shapes', Icon: TvPolylineIcon },
    ],
  },
  {
    groupId: 'patterns',
    label: 'Patterns',
    items: [
      { id: 'xabcd', label: 'XABCD Pattern', section: 'Harmonic', Icon: TvXabcdIcon },
      { id: 'abcd', label: 'ABCD Pattern', section: 'Harmonic', Icon: TvAbcdIcon },
      { id: 'head-shoulders', label: 'Head and Shoulders', section: 'Chart Patterns', Icon: TvHeadShouldersIcon },
      { id: 'elliott-impulse', label: 'Elliott Impulse Wave (12345)', section: 'Elliott Waves', Icon: TvElliottImpulseIcon },
      { id: 'elliott-correction', label: 'Elliott Correction Wave (ABC)', section: 'Elliott Waves', Icon: TvElliottCorrectionIcon },
    ],
  },
  {
    groupId: 'text',
    label: 'Text & Annotations',
    items: [
      { id: 'text', label: 'Text', section: 'Text', Icon: TvTextIcon },
      { id: 'note', label: 'Note', section: 'Text', Icon: TvNoteIcon },
      { id: 'callout', label: 'Callout', section: 'Text', Icon: TvCalloutIcon },
      { id: 'price-label', label: 'Price Label', section: 'Labels', Icon: TvPriceLabelIcon },
      { id: 'arrow', label: 'Arrow', section: 'Arrows', Icon: TvArrowIcon },
      { id: 'arrow-mark-up', label: 'Arrow Mark Up', section: 'Arrows', Icon: TvArrowUpIcon },
      { id: 'arrow-mark-down', label: 'Arrow Mark Down', section: 'Arrows', Icon: TvArrowDownIcon },
      { id: 'flag', label: 'Flag Mark', section: 'Marks', Icon: TvFlagIcon },
    ],
  },
  {
    groupId: 'measure',
    label: 'Measure',
    items: [{ id: 'measure', label: 'Measure', shortcut: 'Shift+Click', Icon: TvMeasureIcon }],
  },
  {
    groupId: 'eraser',
    label: 'Eraser',
    items: [{ id: 'eraser', label: 'Eraser', Icon: TvEraserIcon }],
  },
];

export const DRAWING_TOOL_MAP: Record<DrawingTool, DrawingToolDescriptor> =
  TRADINGVIEW_TOOL_GROUPS.reduce((acc, group) => {
    for (const item of group.items) {
      acc[item.id] = item;
    }
    return acc;
  }, {} as Record<DrawingTool, DrawingToolDescriptor>);

export function getDrawingToolLabel(tool: DrawingTool | string): string {
  const entry = DRAWING_TOOL_MAP[tool as DrawingTool];
  return entry ? entry.label : String(tool);
}
