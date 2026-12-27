import { describe, expect, it } from 'vitest';
import {
  calculateMt5RiskLots,
  mapChartSymbolToMt5,
  mt5SymbolMatchesChart,
} from '../mt5Client';

describe('mt5Client helpers', () => {
  it('maps chart symbols to MT5 broker symbols with optional suffix', () => {
    expect(mapChartSymbolToMt5('EURUSD=X')).toBe('EURUSD');
    expect(mapChartSymbolToMt5('GC=F')).toBe('XAUUSD');
    expect(mapChartSymbolToMt5('BTC')).toBe('BTCUSD');
    expect(mapChartSymbolToMt5('^GSPC')).toBe('US500');
    expect(mapChartSymbolToMt5('EURUSD=X', '.raw')).toBe('EURUSD.raw');
  });

  it('matches MT5 broker symbols back to chart symbols', () => {
    expect(mt5SymbolMatchesChart('EURUSD.raw', 'EURUSD=X', '.raw')).toBe(true);
    expect(mt5SymbolMatchesChart('XAUUSD', 'GC=F')).toBe(true);
    expect(mt5SymbolMatchesChart('GBPUSD', 'EURUSD=X')).toBe(false);
  });

  it('calculates lot volume from equity risk percentage and stop-loss distance', () => {
    // $10,000 * 1% = $100 risk. 0.0020 SL distance * 100,000 contract size = $200/lot -> 0.50 lots
    const lots = calculateMt5RiskLots({
      equity: 10000,
      riskPercent: 1,
      entryPrice: 1.1000,
      stopLoss: 1.0980,
      contractSize: 100000,
      volumeStep: 0.01,
      minVolume: 0.01,
      maxVolume: 100,
    });
    expect(lots).toBe(0.5);
  });
});
