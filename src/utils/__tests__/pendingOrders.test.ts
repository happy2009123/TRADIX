import { describe, expect, it } from 'vitest';
import {
  escapeCsvCell,
  isValidWebhookUrl,
  shouldTriggerPendingOrder,
} from '../pendingOrders';

describe('pendingOrders helpers', () => {
  it('triggers limit long when price drops to or below trigger', () => {
    const ord = {
      id: '1',
      symbol: 'BTC',
      side: 'long' as const,
      orderType: 'limit' as const,
      triggerPrice: 50000,
      notionalUsd: 1000,
      createdAt: 1,
    };
    expect(shouldTriggerPendingOrder(ord, 50500)).toBe(false);
    expect(shouldTriggerPendingOrder(ord, 50000)).toBe(true);
    expect(shouldTriggerPendingOrder(ord, 49500)).toBe(true);
  });

  it('triggers limit short when price rises to or above trigger', () => {
    const ord = {
      id: '2',
      symbol: 'BTC',
      side: 'short' as const,
      orderType: 'limit' as const,
      triggerPrice: 52000,
      notionalUsd: 1000,
      createdAt: 1,
    };
    expect(shouldTriggerPendingOrder(ord, 51500)).toBe(false);
    expect(shouldTriggerPendingOrder(ord, 52000)).toBe(true);
    expect(shouldTriggerPendingOrder(ord, 52500)).toBe(true);
  });

  it('triggers stop breakout orders in trend direction', () => {
    const longStop = {
      id: '3',
      symbol: 'BTC',
      side: 'long' as const,
      orderType: 'stop' as const,
      triggerPrice: 51000,
      notionalUsd: 1000,
      createdAt: 1,
    };
    expect(shouldTriggerPendingOrder(longStop, 50900)).toBe(false);
    expect(shouldTriggerPendingOrder(longStop, 51000)).toBe(true);

    const shortStop = {
      id: '4',
      symbol: 'BTC',
      side: 'short' as const,
      orderType: 'stop' as const,
      triggerPrice: 49000,
      notionalUsd: 1000,
      createdAt: 1,
    };
    expect(shouldTriggerPendingOrder(shortStop, 49100)).toBe(false);
    expect(shouldTriggerPendingOrder(shortStop, 48900)).toBe(true);
  });

  it('escapes CSV cells with commas, quotes, or newlines', () => {
    expect(escapeCsvCell('simple')).toBe('simple');
    expect(escapeCsvCell('a,b')).toBe('"a,b"');
    expect(escapeCsvCell('he said "hi"')).toBe('"he said ""hi"""');
  });

  it('validates webhook URLs strictly by protocol', () => {
    expect(isValidWebhookUrl('https://discord.com/api/webhooks/123')).toBe(true);
    expect(isValidWebhookUrl('http://example.com/hook')).toBe(true);
    expect(isValidWebhookUrl('javascript:alert(1)')).toBe(false);
    expect(isValidWebhookUrl('not-a-url')).toBe(false);
    expect(isValidWebhookUrl('')).toBe(false);
  });
});
