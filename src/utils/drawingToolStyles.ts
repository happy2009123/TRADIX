import { DrawingObject, DrawingTool } from '../types/market';
import { DRAWING_TOOL_MAP } from '../data/drawingTools';

export interface SavedToolStyle {
  color?: string;
  lineWidth?: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  fillColor?: string;
  fillOpacity?: number;
  showBackground?: boolean;
}

const STORAGE_KEY = 'meridian_drawing_tool_styles_v1';

let cachedStyles: Record<string, SavedToolStyle> | null = null;
const listeners = new Set<() => void>();

function readAllStyles(): Record<string, SavedToolStyle> {
  if (cachedStyles) return cachedStyles;
  try {
    if (typeof window !== 'undefined') {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          cachedStyles = parsed as Record<string, SavedToolStyle>;
          return cachedStyles;
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  cachedStyles = {};
  return cachedStyles;
}

function persistAllStyles(next: Record<string, SavedToolStyle>): void {
  cachedStyles = next;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore storage quota errors
  }
  listeners.forEach((fn) => fn());
}

export function getSavedToolStyle(tool: DrawingTool | DrawingObject['tool']): SavedToolStyle {
  const all = readAllStyles();
  return all[tool] || {};
}

export function resolveToolStyleDefaults(
  tool: DrawingTool | DrawingObject['tool'],
  fallback: {
    color: string;
    lineWidth: number;
    lineStyle: 'solid' | 'dashed' | 'dotted';
  }
): {
  color: string;
  lineWidth: number;
  lineStyle: 'solid' | 'dashed' | 'dotted';
  fillColor?: string;
  fillOpacity?: number;
  showBackground?: boolean;
} {
  const saved = getSavedToolStyle(tool);
  return {
    color: saved.color ?? fallback.color,
    lineWidth: saved.lineWidth ?? fallback.lineWidth,
    lineStyle: saved.lineStyle ?? fallback.lineStyle,
    fillColor: saved.fillColor,
    fillOpacity: saved.fillOpacity,
    showBackground: saved.showBackground,
  };
}

export function saveToolStyleDefault(
  tool: DrawingTool | DrawingObject['tool'],
  patch: Partial<SavedToolStyle>
): void {
  const cleanPatch: Partial<SavedToolStyle> = {};
  if (typeof patch.color === 'string' && patch.color.trim()) {
    cleanPatch.color = patch.color.trim();
  }
  if (typeof patch.lineWidth === 'number' && Number.isFinite(patch.lineWidth) && patch.lineWidth > 0) {
    cleanPatch.lineWidth = patch.lineWidth;
  }
  if (patch.lineStyle === 'solid' || patch.lineStyle === 'dashed' || patch.lineStyle === 'dotted') {
    cleanPatch.lineStyle = patch.lineStyle;
  }
  if (typeof patch.fillColor === 'string') {
    cleanPatch.fillColor = patch.fillColor;
  }
  if (typeof patch.fillOpacity === 'number' && Number.isFinite(patch.fillOpacity)) {
    cleanPatch.fillOpacity = patch.fillOpacity;
  }
  if (typeof patch.showBackground === 'boolean') {
    cleanPatch.showBackground = patch.showBackground;
  }
  if (Object.keys(cleanPatch).length === 0) return;

  const current = readAllStyles();
  persistAllStyles({
    ...current,
    [tool]: {
      ...(current[tool] || {}),
      ...cleanPatch,
    },
  });
}

export function resetToolStyleDefault(
  tool: DrawingTool | DrawingObject['tool']
): void {
  const current = readAllStyles();
  if (!(tool in current)) return;
  const next = { ...current };
  delete next[tool];
  persistAllStyles(next);
}

/** Apply a style patch across every remembered tool override so global style changes take effect immediately */
export function applyStyleToAllTools(patch: Partial<SavedToolStyle>): void {
  const cleanPatch: Partial<SavedToolStyle> = {};
  if (typeof patch.color === 'string' && patch.color.trim()) {
    cleanPatch.color = patch.color.trim();
  }
  if (typeof patch.lineWidth === 'number' && Number.isFinite(patch.lineWidth) && patch.lineWidth > 0) {
    cleanPatch.lineWidth = patch.lineWidth;
  }
  if (patch.lineStyle === 'solid' || patch.lineStyle === 'dashed' || patch.lineStyle === 'dotted') {
    cleanPatch.lineStyle = patch.lineStyle;
  }
  if (typeof patch.fillColor === 'string') {
    cleanPatch.fillColor = patch.fillColor;
  }
  if (typeof patch.fillOpacity === 'number' && Number.isFinite(patch.fillOpacity)) {
    cleanPatch.fillOpacity = patch.fillOpacity;
  }
  if (typeof patch.showBackground === 'boolean') {
    cleanPatch.showBackground = patch.showBackground;
  }
  if (Object.keys(cleanPatch).length === 0) return;

  const current = readAllStyles();
  const next: Record<string, SavedToolStyle> = {};
  // Seed every known drawing tool so "apply to all" persists even for tools
  // that have never been customized individually.
  for (const toolKey of Object.keys(DRAWING_TOOL_MAP)) {
    if (toolKey === 'cursor' || toolKey === 'crosshair' || toolKey === 'eraser' || toolKey === 'measure') {
      continue;
    }
    next[toolKey] = { ...(current[toolKey] || {}), ...cleanPatch };
  }
  for (const [toolKey, styleVal] of Object.entries(current)) {
    next[toolKey] = { ...(next[toolKey] || {}), ...styleVal, ...cleanPatch };
  }
  persistAllStyles(next);
}

export function subscribeToolStyleDefaults(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
