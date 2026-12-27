import { AssetClass, OHLCVBar, Timeframe } from '../../types/market';

export interface HistoricalFetchParams {
  symbol: string;
  coin?: string;
  yahooSymbol?: string;
  timeframe: Timeframe;
  count: number;
  endTimeSec?: number;
  forceRefresh?: boolean;
}

export interface HistoricalFetchResponse {
  bars: OHLCVBar[];
  hasMoreHistory: boolean;
  marketStatus?: 'open' | 'closed';
  lastMarketTime?: number;
  note?: string;
  previousDailyClose?: number;
  exchangeName?: string;
  providerLabel?: string;
}

export interface IMarketDataProvider {
  id: string;
  name: string;
  assetClasses: AssetClass[];
  requiresBackendProxy: boolean;
  description: string;
  fetchHistoricalOHLCV(params: HistoricalFetchParams): Promise<HistoricalFetchResponse>;
}
