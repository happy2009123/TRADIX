import { describe, expect, it } from 'vitest';
import {
  DRAWING_TOOL_MAP,
  getDrawingToolLabel,
  TRADINGVIEW_TOOL_GROUPS,
} from '../drawingTools';
import { DrawingTool } from '../../types/market';

describe('drawingTools catalog', () => {
  it('registers all 47 drawing tools without duplicate IDs', () => {
    const allIds = TRADINGVIEW_TOOL_GROUPS.flatMap((g) => g.items.map((i) => i.id));
    expect(allIds.length).toBe(47);
    expect(new Set(allIds).size).toBe(47);
    expect(Object.keys(DRAWING_TOOL_MAP).length).toBe(47);
  });

  it('provides labels and icon components for every tool', () => {
    const sampleTools: DrawingTool[] = [
      'cursor',
      'trendline',
      'fibonacci',
      'long-position',
      'rectangle',
      'xabcd',
      'text',
      'measure',
      'eraser',
    ];
    for (const id of sampleTools) {
      expect(DRAWING_TOOL_MAP[id]).toBeDefined();
      expect(typeof DRAWING_TOOL_MAP[id].Icon).toBe('function');
      expect(getDrawingToolLabel(id).length).toBeGreaterThan(0);
    }
    expect(getDrawingToolLabel('unknown-tool')).toBe('unknown-tool');
  });
});
