import { PaperTrade } from '../types/market';

export type PendingOrderType = 'limit' | 'stop';

export interface PendingPaperOrder {
  id: string;
  symbol: string;
  side: 'long' | 'short';
  orderType: PendingOrderType;
  triggerPrice: number;
  notionalUsd: number;
  stopLoss?: number;
  takeProfit?: number;
  feeBps?: number;
  note?: string;
  createdAt: number;
}

const PENDING_ORDERS_KEY = 'meridian_pending_orders_v1';
const ALERT_WEBHOOKS_KEY = 'meridian_alert_webhooks_v1';

export function loadPendingOrders(): PendingPaperOrder[] {
  try {
    const raw = window.localStorage.getItem(PENDING_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePendingOrders(orders: PendingPaperOrder[]): void {
  try {
    window.localStorage.setItem(PENDING_ORDERS_KEY, JSON.stringify(orders.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

export function shouldTriggerPendingOrder(
  order: PendingPaperOrder,
  currentPrice: number
): boolean {
  if (!Number.isFinite(currentPrice) || currentPrice <= 0) return false;
  if (order.orderType === 'limit') {
    return order.side === 'long'
      ? currentPrice <= order.triggerPrice
      : currentPrice >= order.triggerPrice;
  }
  // Stop-entry: triggers on breakout
  return order.side === 'long'
    ? currentPrice >= order.triggerPrice
    : currentPrice <= order.triggerPrice;
}

export function loadAlertWebhooks(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(ALERT_WEBHOOKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveAlertWebhook(alertId: string, url: string): void {
  const map = loadAlertWebhooks();
  const trimmed = url.trim();
  if (trimmed) {
    map[alertId] = trimmed;
  } else {
    delete map[alertId];
  }
  try {
    window.localStorage.setItem(ALERT_WEBHOOKS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function deleteAlertWebhook(alertId: string): void {
  const map = loadAlertWebhooks();
  if (!(alertId in map)) return;
  delete map[alertId];
  try {
    window.localStorage.setItem(ALERT_WEBHOOKS_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportPaperTradesCsv(trades: PaperTrade[]): void {
  const headers = [
    'ID',
    'Symbol',
    'Side',
    'Status',
    'Notional USD',
    'Qty',
    'Entry Price',
    'Exit Price',
    'Stop Loss',
    'Take Profit',
    'Realized PnL USD',
    'Exit Reason',
    'Opened At',
    'Closed At',
    'Note',
  ];
  const rows = trades.map((t) => [
    t.id,
    t.symbol,
    t.side.toUpperCase(),
    t.status,
    t.notionalUsd.toFixed(2),
    t.qty.toFixed(6),
    t.entryPrice,
    t.exitPrice ?? '',
    t.stopLoss ?? '',
    t.takeProfit ?? '',
    t.realizedPnl !== undefined ? t.realizedPnl.toFixed(2) : '',
    t.exitReason ?? '',
    new Date(t.openedAt).toISOString(),
    t.closedAt ? new Date(t.closedAt).toISOString() : '',
    t.note ?? '',
  ]);
  const stamp = new Date().toISOString().slice(0, 10);
  downloadCsvFile(`meridian-paper-trades-${stamp}.csv`, headers, rows);
}

export function isValidWebhookUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function dispatchAlertWebhook(
  webhookUrl: string,
  payload: {
    symbol: string;
    condition: 'above' | 'below';
    targetPrice: number;
    currentPrice: number;
    note?: string;
  }
): Promise<boolean> {
  if (!isValidWebhookUrl(webhookUrl)) return false;
  const text = `[Meridian Chart Alert] ${payload.symbol} crossed ${payload.condition} ${payload.targetPrice} (last: ${payload.currentPrice})${payload.note ? ` — ${payload.note}` : ''}`;
  try {
    const res = await fetch('/api/alerts/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: webhookUrl.trim(),
        content: text,
        text,
        event: 'price_alert',
        ...payload,
        triggeredAt: new Date().toISOString(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
