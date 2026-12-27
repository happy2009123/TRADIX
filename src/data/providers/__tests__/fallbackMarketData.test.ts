import { describe, expect, it } from 'vitest';
import {
  aggregateBarsByTimeframe,
  bucketTimeSec,
  normalizeBinanceKlines,
  normalizeCnbcBars,
  normalizeKrakenOhlc,
  toCnbcSymbol,
  toKrakenFxOrGoldPair,
} from '../fallbackMarketData';
import { normalizeVercelApiUrl } from '../../../../server/marketApp';

describe('fallbackMarketData helpers', () => {
  it('maps Yahoo FX and Gold symbols to CNBC and Kraken pairs', () => {
    expect(toCnbcSymbol('^GSPC')).toBe('.SPX');
    expect(toCnbcSymbol('EURUSD=X')).toBe('EUR=');
    expect(toCnbcSymbol('GC=F')).toBe('@GC.1');
    expect(toKrakenFxOrGoldPair('EURUSD=X')).toBe('EURUSD');
    expect(toKrakenFxOrGoldPair('EURCHF=X')).toBe('EURCHF');
    expect(toKrakenFxOrGoldPair('EURCAD=X')).toBe('EURCAD');
    expect(toKrakenFxOrGoldPair('EURAUD=X')).toBe('EURAUD');
    expect(toKrakenFxOrGoldPair('AUDJPY=X')).toBe('AUDJPY');
    expect(toKrakenFxOrGoldPair('GC=F')).toBe('PAXGUSD');
    expect(toKrakenFxOrGoldPair('AAPL')).toBeNull();
  });

  it('normalizes Binance, Kraken, and CNBC bar payloads', () => {
    const binance = normalizeBinanceKlines([
      [1700000000000, '100', '105', '99', '103', '12.5'],
    ]);
    expect(binance).toEqual([
      { time: 1700000000, open: 100, high: 105, low: 99, close: 103, volume: 12.5 },
    ]);

    const kraken = normalizeKrakenOhlc({
      result: {
        ZEURZUSD: [[1700000000, '1.1000', '1.1020', '1.0990', '1.1010', '1.1005', '500', 42]],
        last: 1700000000,
      },
    });
    expect(kraken).toEqual([
      { time: 1700000000, open: 1.1, high: 1.102, low: 1.099, close: 1.101, volume: 500 },
    ]);

    const cnbc = normalizeCnbcBars({
      barData: {
        priceBars: [
          { tradeTimeinMills: 1700000000000, open: '50', high: '55', low: '49', close: '52', volume: '100' },
        ],
      },
    });
    expect(cnbc).toEqual([
      { time: 1700000000, open: 50, high: 55, low: 49, close: 52, volume: 100 },
    ]);
  });

  it('buckets 2W Mondays and calendar quarters/years accurately', () => {
    const wed = Math.floor(Date.UTC(2025, 0, 8, 12, 0, 0) / 1000);
    const thu = Math.floor(Date.UTC(2025, 0, 9, 12, 0, 0) / 1000);
    expect(bucketTimeSec(wed, '2W')).toBe(bucketTimeSec(thu, '2W'));
    const twoWeekDay = new Date(bucketTimeSec(wed, '2W') * 1000).getUTCDay();
    expect(twoWeekDay).toBe(1);

    const mar = Math.floor(Date.UTC(2025, 2, 15) / 1000);
    expect(bucketTimeSec(mar, '3M')).toBe(Math.floor(Date.UTC(2025, 0, 1) / 1000));
    expect(bucketTimeSec(mar, '6M')).toBe(Math.floor(Date.UTC(2025, 0, 1) / 1000));
    expect(bucketTimeSec(mar, '12M')).toBe(Math.floor(Date.UTC(2025, 0, 1) / 1000));

    const agg = aggregateBarsByTimeframe(
      [
        { time: wed, open: 10, high: 12, low: 9, close: 11, volume: 5 },
        { time: thu, open: 11, high: 15, low: 10, close: 14, volume: 7 },
      ],
      '1W'
    );
    expect(agg).toHaveLength(1);
    expect(agg[0].open).toBe(10);
    expect(agg[0].high).toBe(15);
    expect(agg[0].low).toBe(9);
    expect(agg[0].close).toBe(14);
    expect(agg[0].volume).toBe(12);
  });

  it('normalizes Vercel rewritten API URLs using __vercel_path and header fallback', () => {
    expect(
      normalizeVercelApiUrl('/api/index?__vercel_path=market/chart&yahooSymbol=EURUSD%3DX')
    ).toBe('/api/market/chart?yahooSymbol=EURUSD%3DX');
    expect(
      normalizeVercelApiUrl('/api/index', '/api/market/quotes?symbols=AAPL')
    ).toBe('/api/market/quotes?symbols=AAPL');
    expect(normalizeVercelApiUrl('/api/health')).toBe('/api/health');
  });
});
