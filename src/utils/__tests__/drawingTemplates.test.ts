import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DrawingObject } from '../../types/market';
import {
  clearAllDrawingTemplates,
  deleteDrawingTemplate,
  extractDrawingTemplatePatch,
  getTemplatesForTool,
  loadDrawingTemplates,
  onDrawingTemplatesChange,
  saveDrawingTemplate,
} from '../drawingTemplates';

function createSampleTrendline(overrides: Partial<DrawingObject> = {}): DrawingObject {
  return {
    id: 'drw-1',
    paneId: 'pane-1',
    symbol: 'BTC',
    tool: 'trendline',
    points: [
      { time: 1700000000, price: 62000 },
      { time: 1700003600, price: 65000 },
    ],
    color: '#000000',
    lineWidth: 2.5,
    lineStyle: 'dashed',
    name: 'Breakout Trendline',
    showLabel: true,
    labelPosition: 'top-right',
    showPrice: true,
    fontSize: 13,
    extendRight: true,
    extendLeft: false,
    visible: true,
    createdAt: 1700000000000,
    ...overrides,
  };
}

describe('drawingTemplates storage', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => {
          store.set(key, val);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    });
    clearAllDrawingTemplates();
  });

  it('saves a trendline template including label text and applies it cleanly', () => {
    const trendline = createSampleTrendline();
    const saved = saveDrawingTemplate('Breakout Setup', trendline);

    expect(saved.name).toBe('Breakout Setup');
    expect(saved.tool).toBe('trendline');
    expect(saved.style.name).toBe('Breakout Trendline');
    expect(saved.style.color).toBe('#000000');
    expect(saved.style.lineStyle).toBe('dashed');
    expect(saved.style.extendRight).toBe(true);

    const fetched = getTemplatesForTool('trendline');
    expect(fetched).toHaveLength(1);
    expect(fetched[0].id).toBe(saved.id);

    const patch = extractDrawingTemplatePatch(fetched[0]);
    expect(patch.name).toBe('Breakout Trendline');
    expect(patch.showLabel).toBe(true);
    expect(patch.labelPosition).toBe('top-right');
    expect(patch.color).toBe('#000000');
    expect(patch.lineWidth).toBe(2.5);
    expect(patch.lineStyle).toBe('dashed');
    expect(patch.extendRight).toBe(true);
    expect(patch.points).toBeUndefined();
  });

  it('scopes templates by drawing tool and updates same-name templates in place', () => {
    const t1 = createSampleTrendline({ color: '#000000', name: 'Support' });
    const rect = createSampleTrendline({
      id: 'drw-2',
      tool: 'rectangle',
      color: '#5c24fd',
      fillColor: '#5c24fd',
      fillOpacity: 0.2,
      name: 'Supply Zone',
    });

    const first = saveDrawingTemplate('Key Level', t1);
    saveDrawingTemplate('Supply Box', rect);

    expect(getTemplatesForTool('trendline')).toHaveLength(1);
    expect(getTemplatesForTool('rectangle')).toHaveLength(1);

    // Overwrite same tool + same name (case-insensitive)
    const updated = saveDrawingTemplate('key level', createSampleTrendline({ color: '#f21622', name: 'Resistance' }));
    expect(updated.id).toBe(first.id);
    expect(getTemplatesForTool('trendline')).toHaveLength(1);
    expect(getTemplatesForTool('trendline')[0].style.color).toBe('#f21622');
    expect(getTemplatesForTool('trendline')[0].style.name).toBe('Resistance');
  });

  it('deletes templates and notifies listeners on changes', () => {
    const onChange = vi.fn();
    const unsub = onDrawingTemplatesChange(onChange);

    const saved = saveDrawingTemplate('My Trendline', createSampleTrendline());
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(loadDrawingTemplates()).toHaveLength(1);

    deleteDrawingTemplate(saved.id);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(loadDrawingTemplates()).toHaveLength(0);

    unsub();
  });
});
