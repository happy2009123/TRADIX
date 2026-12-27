import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { DrawingLabelPosition, DrawingObject } from '../types/market';

type VAlign = 'top' | 'middle' | 'bottom';
type HAlign = 'left' | 'center' | 'right';

export const LABEL_FONT_SIZES = [10, 12, 14, 16, 20, 24] as const;

const POSITION_MATRIX: { pos: DrawingLabelPosition; v: VAlign; h: HAlign; label: string }[] = [
  { pos: 'top-left', v: 'top', h: 'left', label: 'Top Left' },
  { pos: 'top', v: 'top', h: 'center', label: 'Top Center' },
  { pos: 'top-right', v: 'top', h: 'right', label: 'Top Right' },
  { pos: 'left', v: 'middle', h: 'left', label: 'Middle Left' },
  { pos: 'middle', v: 'middle', h: 'center', label: 'Center' },
  { pos: 'right', v: 'middle', h: 'right', label: 'Middle Right' },
  { pos: 'bottom-left', v: 'bottom', h: 'left', label: 'Bottom Left' },
  { pos: 'bottom', v: 'bottom', h: 'center', label: 'Bottom Center' },
  { pos: 'bottom-right', v: 'bottom', h: 'right', label: 'Bottom Right' },
];

function splitPosition(pos: DrawingLabelPosition): { v: VAlign; h: HAlign } {
  const found = POSITION_MATRIX.find((m) => m.pos === pos);
  return found ? { v: found.v, h: found.h } : { v: 'top', h: 'center' };
}

function combinePosition(v: VAlign, h: HAlign): DrawingLabelPosition {
  const found = POSITION_MATRIX.find((m) => m.v === v && m.h === h);
  return found ? found.pos : 'top';
}

/** Scale real chart font size (10–24px) cleanly for the spatial preview box */
function toPreviewFontSize(actualPx: number, isCompact: boolean): number {
  const clamped = Math.max(10, Math.min(24, actualPx));
  if (isCompact) {
    // 10 -> 8.5px, 12 -> 10px, 14 -> 11.5px, 16 -> 13px, 20 -> 15.5px, 24 -> 17.5px
    return Number((8.5 + ((clamped - 10) / 14) * 9).toFixed(1));
  }
  // 10 -> 9.5px, 12 -> 11px, 14 -> 13px, 16 -> 14.5px, 20 -> 17.5px, 24 -> 20px
  return Number((9.5 + ((clamped - 10) / 14) * 10.5).toFixed(1));
}

const AREA_TOOLS = new Set<DrawingObject['tool']>([
  'rectangle',
  'rotated-rectangle',
  'ellipse',
  'triangle',
  'arc',
  'channel',
  'disjoint-channel',
  'fibonacci',
  'fib-extension',
  'fib-channel',
  'gann-box',
  'price-range',
  'date-range',
  'date-price-range',
  'long-position',
  'short-position',
]);

const HORIZONTAL_TOOLS = new Set<DrawingObject['tool']>(['hline', 'hray', 'cross-line']);

export interface LabelPlacementPickerProps {
  tool: DrawingObject['tool'];
  value?: DrawingLabelPosition;
  defaultPosition: DrawingLabelPosition;
  color: string;
  labelText?: string;
  fontSize?: number;
  showLabel?: boolean;
  priceText?: string;
  variant?: 'full' | 'compact';
  onChange: (pos: DrawingLabelPosition) => void;
  onChangeFontSize?: (size: number) => void;
  onResetAuto?: () => void;
}

export const LabelPlacementPicker: React.FC<LabelPlacementPickerProps> = ({
  tool,
  value,
  defaultPosition,
  color,
  labelText,
  fontSize = 12,
  showLabel = true,
  priceText,
  variant = 'full',
  onChange,
  onChangeFontSize,
  onResetAuto,
}) => {
  const [hoveredPos, setHoveredPos] = useState<DrawingLabelPosition | null>(null);
  const [hoveredSize, setHoveredSize] = useState<number | null>(null);

  const activePos = value || defaultPosition;
  const displayPos = hoveredPos || activePos;
  const effectiveFontSize = hoveredSize ?? fontSize;
  const { v, h } = splitPosition(activePos);
  const activeMeta = POSITION_MATRIX.find((m) => m.pos === activePos);

  const isArea = AREA_TOOLS.has(tool);
  const isHorizontal = HORIZONTAL_TOOLS.has(tool);
  const isCompact = variant === 'compact';

  const baseText = (labelText?.trim() || 'Label').slice(0, isCompact ? 12 : 16);
  const previewText = priceText ? `${baseText} ${priceText}` : baseText;
  const previewPx = toPreviewFontSize(effectiveFontSize, isCompact);

  const renderCanvas = () => (
    <div
      className={`relative rounded-xl border overflow-hidden select-none ${
        isCompact ? 'h-[104px]' : 'h-[124px]'
      }`}
      style={{
        backgroundColor: 'var(--bg-chart)',
        borderColor: 'var(--border-color)',
      }}
      onMouseLeave={() => setHoveredPos(null)}
    >
      {/* Subtle geometric preview of the drawing inside the placement canvas */}
      <svg
        className="absolute inset-0 w-full h-full pointer-events-none"
        viewBox="0 0 220 112"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line x1="0" y1="56" x2="220" y2="56" stroke="var(--gridline)" strokeDasharray="2 3" />
        <line x1="110" y1="0" x2="110" y2="112" stroke="var(--gridline)" strokeDasharray="2 3" />

        {isArea ? (
          <rect
            x="40"
            y="26"
            width="140"
            height="60"
            rx="6"
            fill={color}
            fillOpacity="0.12"
            stroke={color}
            strokeOpacity="0.7"
            strokeWidth="1.75"
          />
        ) : isHorizontal ? (
          <>
            <line
              x1="22"
              y1="56"
              x2="198"
              y2="56"
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle cx="110" cy="56" r="3" fill="var(--bg-panel)" stroke={color} strokeWidth="1.75" />
          </>
        ) : (
          <>
            <line
              x1="34"
              y1="78"
              x2="186"
              y2="34"
              stroke={color}
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle cx="34" cy="78" r="3" fill="var(--bg-panel)" stroke={color} strokeWidth="1.75" />
            <circle cx="186" cy="34" r="3" fill="var(--bg-panel)" stroke={color} strokeWidth="1.75" />
          </>
        )}
      </svg>

      {/* 3x3 Interactive Spatial Anchor Grid */}
      <div className="relative z-10 grid grid-cols-3 grid-rows-3 w-full h-full p-2">
        {POSITION_MATRIX.map((cell) => {
          const isSelected = activePos === cell.pos;
          const isPreview = displayPos === cell.pos && hoveredPos === cell.pos && !isSelected;
          const justifyClass =
            cell.h === 'left'
              ? 'justify-start'
              : cell.h === 'right'
                ? 'justify-end'
                : 'justify-center';
          const itemsClass =
            cell.v === 'top'
              ? 'items-start'
              : cell.v === 'bottom'
                ? 'items-end'
                : 'items-center';

          return (
            <button
              key={cell.pos}
              type="button"
              onClick={() => onChange(cell.pos)}
              onMouseEnter={() => setHoveredPos(cell.pos)}
              onFocus={() => setHoveredPos(cell.pos)}
              onBlur={() => setHoveredPos(null)}
              title={cell.label}
              aria-label={`Place label at ${cell.label}`}
              aria-pressed={isSelected}
              className={`group flex ${justifyClass} ${itemsClass} w-full h-full p-0.5 rounded-lg cursor-pointer focus:outline-none overflow-visible`}
            >
              {isSelected ? (
                <span
                  className="inline-flex items-center px-1.5 py-0.5 rounded-md font-semibold leading-none whitespace-nowrap"
                  style={{
                    fontSize: `${previewPx}px`,
                    backgroundColor: showLabel ? 'var(--accent-primary)' : 'var(--bg-surface)',
                    color: showLabel ? '#ffffff' : 'var(--text-muted)',
                    border: showLabel ? '1px solid transparent' : '1px dashed var(--border-strong)',
                    opacity: showLabel ? 1 : 0.75,
                    boxShadow: showLabel ? '0 2px 6px rgba(28, 25, 23, 0.2)' : 'none',
                  }}
                >
                  {previewText}
                </span>
              ) : isPreview ? (
                <span
                  className="inline-flex items-center px-1.5 py-0.5 rounded-md font-medium leading-none border whitespace-nowrap"
                  style={{
                    fontSize: `${previewPx}px`,
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--accent-primary)',
                    color: 'var(--accent-primary)',
                    opacity: 0.92,
                  }}
                >
                  {previewText}
                </span>
              ) : (
                <span
                  className="w-2.5 h-2.5 rounded-full border transition-transform group-hover:scale-125"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderColor: 'var(--border-strong)',
                    opacity: 0.72,
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderAxisControls = () => (
    <div className={`flex flex-col ${isCompact ? 'gap-1.5' : 'gap-2.5 justify-center'}`}>
      {/* Vertical Axis */}
      <div className="flex flex-col gap-1">
        {!isCompact && (
          <span className="text-[10.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Vertical
          </span>
        )}
        <div
          className="grid grid-cols-3 gap-0.5 p-0.5 rounded-xl border"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
        >
          {(
            [
              { id: 'top', label: 'Top' },
              { id: 'middle', label: isCompact ? 'Mid' : 'Middle' },
              { id: 'bottom', label: isCompact ? 'Bot' : 'Bottom' },
            ] as const
          ).map((opt) => {
            const active = v === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange(combinePosition(opt.id, h))}
                className={`meridian-pressable ${
                  isCompact ? 'h-6 text-[10px]' : 'h-7 text-[11px]'
                } rounded-lg font-medium transition-colors`}
                style={{
                  backgroundColor: active ? 'var(--bg-panel)' : 'transparent',
                  color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? '0 1px 2px rgba(28, 25, 23,0.08)' : 'none',
                  fontWeight: active ? 600 : 500,
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Horizontal Axis */}
      <div className="flex flex-col gap-1">
        {!isCompact && (
          <span className="text-[10.5px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Horizontal
          </span>
        )}
        <div
          className="grid grid-cols-3 gap-0.5 p-0.5 rounded-xl border"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
        >
          {(
            [
              { id: 'left', label: 'Left' },
              { id: 'center', label: 'Center' },
              { id: 'right', label: 'Right' },
            ] as const
          ).map((opt) => {
            const active = h === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange(combinePosition(v, opt.id))}
                className={`meridian-pressable ${
                  isCompact ? 'h-6 text-[10px]' : 'h-7 text-[11px]'
                } rounded-lg font-medium transition-colors`}
                style={{
                  backgroundColor: active ? 'var(--bg-panel)' : 'transparent',
                  color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? '0 1px 2px rgba(28, 25, 23,0.08)' : 'none',
                  fontWeight: active ? 600 : 500,
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  const renderFontSizeControl = () => {
    if (!onChangeFontSize) return null;
    return (
      <div
        className={`flex items-center justify-between gap-2 ${
          isCompact ? 'pt-0.5' : 'pt-2.5 border-t'
        }`}
        style={!isCompact ? { borderColor: 'var(--border-color)' } : undefined}
        onMouseLeave={() => setHoveredSize(null)}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`${isCompact ? 'text-[10.5px]' : 'text-xs'} font-medium`}
            style={{ color: 'var(--text-secondary)' }}
          >
            Size
          </span>
          <span
            className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-md"
            style={{
              backgroundColor: hoveredSize !== null ? 'var(--accent-soft)' : 'var(--bg-surface)',
              color: hoveredSize !== null ? 'var(--accent-primary)' : 'var(--text-muted)',
            }}
          >
            {effectiveFontSize}px
          </span>
        </div>

        <div
          className="grid grid-cols-6 gap-0.5 p-0.5 rounded-xl border flex-1 max-w-[230px]"
          style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
        >
          {LABEL_FONT_SIZES.map((sz) => {
            const active = fontSize === sz;
            return (
              <button
                key={sz}
                type="button"
                onClick={() => onChangeFontSize(sz)}
                onMouseEnter={() => setHoveredSize(sz)}
                onFocus={() => setHoveredSize(sz)}
                onBlur={() => setHoveredSize(null)}
                className={`meridian-pressable ${
                  isCompact ? 'h-6 text-[10px]' : 'h-7 text-[11px]'
                } rounded-lg font-mono-tabular transition-colors`}
                style={{
                  backgroundColor: active ? 'var(--bg-panel)' : 'transparent',
                  color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  boxShadow: active ? '0 1px 2px rgba(28, 25, 23,0.08)' : 'none',
                  fontWeight: active ? 600 : 500,
                }}
                aria-label={`Font size ${sz}px`}
                aria-pressed={active}
              >
                {sz}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`${isCompact ? 'text-[11px]' : 'text-xs'} font-semibold`}
            style={{ color: 'var(--text-primary)' }}
          >
            Placement &amp; Size
          </span>
          <span
            className="text-[10px] font-medium px-2 py-0.5 rounded-full truncate"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent-primary)',
            }}
          >
            {activeMeta?.label || 'Auto'} · {effectiveFontSize}px
          </span>
        </div>
        {value && onResetAuto && (
          <button
            type="button"
            onClick={onResetAuto}
            className="inline-flex items-center gap-1 text-[10.5px] font-medium hover:underline shrink-0"
            style={{ color: 'var(--accent-primary)' }}
            title="Reset to automatic placement"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Auto</span>
          </button>
        )}
      </div>

      {isCompact ? (
        <div className="flex flex-col gap-2">
          {renderCanvas()}
          {renderAxisControls()}
          {renderFontSizeControl()}
        </div>
      ) : (
        <div
          className="flex flex-col gap-3 p-3 rounded-2xl border"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-color)',
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            <div className="sm:col-span-7">{renderCanvas()}</div>
            <div className="sm:col-span-5">{renderAxisControls()}</div>
          </div>
          {renderFontSizeControl()}
        </div>
      )}
    </div>
  );
};
