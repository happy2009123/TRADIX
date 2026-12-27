import {
  DrawingFibLevel,
  DrawingLabelPosition,
  DrawingObject,
} from '../types/market';

const STORAGE_KEY = 'meridian_drawing_templates_v1';

export interface DrawingTemplateStyle {
  color: string;
  lineWidth: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted';
  name?: string;
  text?: string;
  showLabel?: boolean;
  labelPosition?: DrawingLabelPosition;
  showPrice?: boolean;
  fillColor?: string;
  fillOpacity?: number;
  showBackground?: boolean;
  fontSize?: number;
  extendLeft?: boolean;
  extendRight?: boolean;
  fibLevels?: DrawingFibLevel[];
  accountSize?: number;
  riskPercent?: number;
}

export interface DrawingTemplate {
  id: string;
  name: string;
  tool: DrawingObject['tool'];
  style: DrawingTemplateStyle;
  createdAt: number;
  updatedAt: number;
}

const listeners = new Set<() => void>();

function notifyListeners(): void {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore subscriber errors
    }
  });
}

export function onDrawingTemplatesChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function cloneFibLevels(levels?: DrawingFibLevel[]): DrawingFibLevel[] | undefined {
  if (!Array.isArray(levels)) return undefined;
  return levels.map((lvl) => ({ ...lvl }));
}

export function extractTemplateStyleFromDrawing(
  drawing: DrawingObject
): DrawingTemplateStyle {
  return {
    color: drawing.color,
    lineWidth: drawing.lineWidth,
    lineStyle: drawing.lineStyle,
    name: drawing.name,
    text: drawing.text,
    showLabel: drawing.showLabel,
    labelPosition: drawing.labelPosition,
    showPrice: drawing.showPrice,
    fillColor: drawing.fillColor,
    fillOpacity: drawing.fillOpacity,
    showBackground: drawing.showBackground,
    fontSize: drawing.fontSize,
    extendLeft: drawing.extendLeft,
    extendRight: drawing.extendRight,
    fibLevels: cloneFibLevels(drawing.fibLevels),
    accountSize: drawing.accountSize,
    riskPercent: drawing.riskPercent,
  };
}

export function extractDrawingTemplatePatch(
  template: DrawingTemplate
): Partial<DrawingObject> {
  const s = template.style;
  return {
    color: s.color,
    lineWidth: s.lineWidth,
    lineStyle: s.lineStyle ?? 'solid',
    name: s.name ?? '',
    ...(s.text !== undefined ? { text: s.text } : {}),
    showLabel: s.showLabel ?? Boolean(s.name?.trim()),
    labelPosition: s.labelPosition,
    showPrice: Boolean(s.showPrice),
    fillColor: s.fillColor,
    fillOpacity: s.fillOpacity,
    showBackground: s.showBackground,
    fontSize: s.fontSize,
    extendLeft: Boolean(s.extendLeft),
    extendRight: Boolean(s.extendRight),
    ...(s.fibLevels ? { fibLevels: cloneFibLevels(s.fibLevels) } : {}),
    ...(s.accountSize !== undefined ? { accountSize: s.accountSize } : {}),
    ...(s.riskPercent !== undefined ? { riskPercent: s.riskPercent } : {}),
  };
}

export function loadDrawingTemplates(): DrawingTemplate[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is DrawingTemplate =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            typeof item.tool === 'string' &&
            item.style &&
            typeof item.style === 'object'
        )
    );
  } catch {
    return [];
  }
}

function persistDrawingTemplates(list: DrawingTemplate[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage quota errors
  }
  notifyListeners();
}

export function getTemplatesForTool(
  tool: DrawingObject['tool']
): DrawingTemplate[] {
  return loadDrawingTemplates()
    .filter((tpl) => tpl.tool === tool)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function saveDrawingTemplate(
  templateName: string,
  drawing: DrawingObject
): DrawingTemplate {
  const cleanName = templateName.trim().slice(0, 60) || 'Untitled Template';
  const now = Date.now();
  const existing = loadDrawingTemplates();
  const style = extractTemplateStyleFromDrawing(drawing);

  const matchIdx = existing.findIndex(
    (t) =>
      t.tool === drawing.tool &&
      t.name.trim().toLowerCase() === cleanName.toLowerCase()
  );

  let saved: DrawingTemplate;
  let next: DrawingTemplate[];

  if (matchIdx >= 0) {
    saved = {
      ...existing[matchIdx],
      name: cleanName,
      style,
      updatedAt: now,
    };
    next = existing.map((t, idx) => (idx === matchIdx ? saved : t));
  } else {
    saved = {
      id: `dtpl-${now}-${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      tool: drawing.tool,
      style,
      createdAt: now,
      updatedAt: now,
    };
    next = [saved, ...existing];
  }

  persistDrawingTemplates(next);
  return saved;
}

export function deleteDrawingTemplate(id: string): void {
  const existing = loadDrawingTemplates();
  const next = existing.filter((t) => t.id !== id);
  if (next.length !== existing.length) {
    persistDrawingTemplates(next);
  }
}

export function clearAllDrawingTemplates(): void {
  persistDrawingTemplates([]);
}
