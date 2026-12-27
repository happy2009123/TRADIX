import { describe, expect, it } from 'vitest';
import { aggregateHLCandles, HL_BASE_INTERVAL, HL_NEEDS_AGG, normalizeHyperliquidCoin } from '../hyperliquidProvider';
import { toCoinbaseProductId } from '../coinbaseProvider';
import { getTimeframeBucketTime } from '../yahooProvider';
import { formatPrice, getInstrumentBySymbol, isLikelyYahooSymbol, TIMEFRAMES } from '../../instruments';
import { TF_SECONDS_MAP } from '../../marketAdapter';

describe('market data aggregation & instrument routing', () => {
  it('covers all 27 timeframes in TIMEFRAMES and TF_SECONDS_MAP', () => {
    expect(TIMEFRAMES).toHaveLength(27);
    for (const tf of TIMEFRAMES) {
      expect(TF_SECONDS_MAP[tf.value]).toBe(tf.seconds);
      expect(HL_BASE_INTERVAL[tf.value]).toBeTruthy();
    }
  });

  it('normalizes Hyperliquid coins and Coinbase product IDs', () => {
    expect(normalizeHyperliquidCoin('BTC-USD')).toBe('BTC');
    expect(normalizeHyperliquidCoin('ETH-SPOT')).toBe('ETH');
    expect(toCoinbaseProductId('BTC-SPOT')).toBe('BTC-USD');
    expect(toCoinbaseProductId('ETHUSD')).toBe('ETH-USD');
    expect(toCoinbaseProductId('ETHUSDT')).toBe('ETH-USD');
    expect(toCoinbaseProductId('SOL')).toBe('SOL-USD');
  });

  it('aggregates HL candles correctly for composite timeframes', () => {
    expect(HL_NEEDS_AGG.has('10m')).toBe(true);
    expect(HL_NEEDS_AGG.has('15m')).toBe(false);
    const base = 1700000400; // divisible by 600
    const agg = aggregateHLCandles(
      [
        { time: base, open: 100, high: 104, low: 98, close: 102, volume: 3 },
        { time: base + 300, open: 102, high: 108, low: 101, close: 106, volume: 4 },
      ],
      '10m'
    );
    expect(agg).toHaveLength(1);
    expect(agg[0]).toEqual({
      time: base,
      open: 100,
      high: 108,
      low: 98,
      close: 106,
      volume: 7,
    });
    expect(getTimeframeBucketTime(base + 300, '10m')).toBe(base);
  });

  it('resolves FX precision, crypto spot pairs, MT5 aliases, and Yahoo routing', () => {
    expect(getInstrumentBySymbol('EURUSD').precision).toBe(5);
    expect(getInstrumentBySymbol('USDJPY').precision).toBe(3);
    expect(getInstrumentBySymbol('GBPCHF').assetClass).toBe('forex');
    expect(getInstrumentBySymbol('ETHUSD').assetClass).toBe('crypto');
    expect(getInstrumentBySymbol('ETHUSD').providerId).toBe('coinbase');
    expect(getInstrumentBySymbol('ETHUSD').coin).toBe('ETH-USD');
    expect(getInstrumentBySymbol('BTCUSDT').assetClass).toBe('crypto');
    expect(getInstrumentBySymbol('US500').yahooSymbol).toBe('^GSPC');
    expect(isLikelyYahooSymbol('EURUSD')).toBe(true);
    expect(isLikelyYahooSymbol('ETHUSD')).toBe(false);
    expect(isLikelyYahooSymbol('BTC-SPOT')).toBe(false);
    expect(formatPrice(1.12345, 5)).toBe('1.12345');
    expect(formatPrice(154.321, 3)).toBe('154.321');
  });
});
