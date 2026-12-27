import { OHLCVBar } from '../types/market';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatChartTime(
  unixSec: number,
  includeDate: boolean,
  tz: 'local' | 'utc'
): string {
  const d = new Date(unixSec * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const yr = tz === 'utc' ? d.getUTCFullYear() : d.getFullYear();
  const mo = tz === 'utc' ? d.getUTCMonth() : d.getMonth();
  const day = tz === 'utc' ? d.getUTCDate() : d.getDate();
  const hr = tz === 'utc' ? d.getUTCHours() : d.getHours();
  const min = tz === 'utc' ? d.getUTCMinutes() : d.getMinutes();
  if (includeDate) {
    return `${MONTHS[mo]} ${day}, ${yr} ${pad(hr)}:${pad(min)}`;
  }
  return `${pad(hr)}:${pad(min)}`;
}

export function findBarIndexByTime(bars: OHLCVBar[], targetTime: number): number {
  let lo = 0;
  let hi = bars.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = bars[mid].time;
    if (t === targetTime) return mid;
    if (t < targetTime) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

export function formatLinePnlText(params: {
  kind: 'alert' | 'sl' | 'tp';
  price: number;
  side?: 'long' | 'short';
  entryPrice?: number;
  qty?: number;
}): string | undefined {
  if (params.kind === 'alert') return undefined;
  if (!params.entryPrice || !params.qty || !params.side) return undefined;
  const dir = params.side === 'long' ? 1 : -1;
  const diff = (params.price - params.entryPrice) * dir;
  const dollar = diff * params.qty;
  const pct = (diff / params.entryPrice) * 100;
  const sign = dollar >= 0 ? '+' : '-';
  const pctSign = pct >= 0 ? '+' : '-';
  return `${sign}$${Math.abs(dollar).toFixed(2)} (${pctSign}${Math.abs(pct).toFixed(2)}%)`;
}

let cachedMeasureCtx: CanvasRenderingContext2D | null | undefined;

export function estimateTextAnnotationWidth(text: string, fontSize = 11): number {
  const label = text && text.length > 0 ? text : 'Note';
  const paddingX = 18;
  const minWidth = 44;

  if (typeof document !== 'undefined') {
    if (cachedMeasureCtx === undefined) {
      try {
        const canvas = document.createElement('canvas');
        cachedMeasureCtx = canvas.getContext('2d');
      } catch {
        cachedMeasureCtx = null;
      }
    }
    if (cachedMeasureCtx) {
      cachedMeasureCtx.font = `500 ${fontSize}px -apple-system, BlinkMacSystemFont, "Trebuchet MS", Roboto, Ubuntu, sans-serif`;
      const measured = cachedMeasureCtx.measureText(label).width;
      if (Number.isFinite(measured) && measured > 0) {
        return Math.max(minWidth, Math.ceil(measured + paddingX));
      }
    }
  }

  const scale = fontSize / 11;
  let width = 0;
  for (const ch of label) {
    if (ch === ' ' || 'iltfrj.,:;!|\'"`'.includes(ch)) {
      width += 4.0 * scale;
    } else if ('MW@#%&'.includes(ch) || ch.codePointAt(0)! > 0x2500) {
      width += 10.2 * scale;
    } else if (ch >= 'A' && ch <= 'Z') {
      width += 7.8 * scale;
    } else {
      width += 6.4 * scale;
    }
  }
  return Math.max(minWidth, Math.ceil(width + paddingX));
}
