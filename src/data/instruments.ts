import { AssetClass, Instrument, Timeframe } from '../types/market';

export interface TimeframeOption {
  value: Timeframe;
  label: string;
  seconds: number;
  group: 'minutes' | 'hours' | 'days' | 'weeks' | 'months';
}

export const TIMEFRAMES: TimeframeOption[] = [
  { value: '1m', label: '1m', seconds: 60, group: 'minutes' },
  { value: '2m', label: '2m', seconds: 120, group: 'minutes' },
  { value: '3m', label: '3m', seconds: 180, group: 'minutes' },
  { value: '5m', label: '5m', seconds: 300, group: 'minutes' },
  { value: '10m', label: '10m', seconds: 600, group: 'minutes' },
  { value: '15m', label: '15m', seconds: 900, group: 'minutes' },
  { value: '20m', label: '20m', seconds: 1200, group: 'minutes' },
  { value: '30m', label: '30m', seconds: 1800, group: 'minutes' },
  { value: '45m', label: '45m', seconds: 2700, group: 'minutes' },
  { value: '1h', label: '1h', seconds: 3600, group: 'hours' },
  { value: '2h', label: '2h', seconds: 7200, group: 'hours' },
  { value: '3h', label: '3h', seconds: 10800, group: 'hours' },
  { value: '4h', label: '4h', seconds: 14400, group: 'hours' },
  { value: '6h', label: '6h', seconds: 21600, group: 'hours' },
  { value: '8h', label: '8h', seconds: 28800, group: 'hours' },
  { value: '12h', label: '12h', seconds: 43200, group: 'hours' },
  { value: '1D', label: '1D', seconds: 86400, group: 'days' },
  { value: '2D', label: '2D', seconds: 172800, group: 'days' },
  { value: '3D', label: '3D', seconds: 259200, group: 'days' },
  { value: '4D', label: '4D', seconds: 345600, group: 'days' },
  { value: '5D', label: '5D', seconds: 432000, group: 'days' },
  { value: '1W', label: '1W', seconds: 604800, group: 'weeks' },
  { value: '2W', label: '2W', seconds: 1209600, group: 'weeks' },
  { value: '1M', label: '1M', seconds: 2592000, group: 'months' },
  { value: '3M', label: '3M', seconds: 7776000, group: 'months' },
  { value: '6M', label: '6M', seconds: 15552000, group: 'months' },
  { value: '12M', label: '12M', seconds: 31536000, group: 'months' },
];

export const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  stocks: 'Stocks',
  crypto: 'Crypto',
  forex: 'Forex',
  indices: 'Indices',
  commodities: 'Commodities',
};

const ISO_FX_CURRENCIES = new Set<string>([
  'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF',
  'INR', 'CNH', 'CNY', 'SGD', 'HKD', 'SEK', 'NOK', 'DKK',
  'PLN', 'CZK', 'HUF', 'TRY', 'ZAR', 'MXN', 'BRL', 'KRW',
  'TWD', 'THB', 'MYR', 'IDR', 'PHP', 'RUB', 'SAR', 'AED',
]);

const KNOWN_CRYPTO_BASES = new Set<string>([
  'BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'ADA', 'BNB', 'AVAX',
  'DOT', 'LINK', 'LTC', 'BCH', 'MATIC', 'POL', 'SUI', 'APT',
  'ARB', 'OP', 'NEAR', 'ATOM', 'UNI', 'AAVE', 'SHIB', 'PEPE',
  'HYPE', 'ENA', 'PENDLE', 'JUP', 'WIF', 'BONK', 'FET', 'RENDER',
  'RNDR', 'INJ', 'TIA', 'SEI', 'TON', 'TRX', 'XLM', 'ETC',
  'FIL', 'ICP', 'ALGO', 'VET', 'HBAR', 'MKR', 'CRV', 'LDO',
  'SNX', 'COMP', 'SUSHI', 'SAND', 'MANA', 'AXS', 'GALA', 'IMX',
]);

function parseCryptoPair(upper: string): { base: string; quote: string } | null {
  const cleaned = upper.replace(/[-/_]/g, '');
  const match = /^([A-Z0-9]{2,10})(USDT|USDC|USD)$/.exec(cleaned);
  if (!match) return null;
  const [, base, quote] = match;
  if (ISO_FX_CURRENCIES.has(base)) return null;
  if (base === 'XAU' || base === 'XAG' || base === 'XPT' || base === 'XPD') return null;
  if (KNOWN_CRYPTO_BASES.has(base) || upper.includes('-') || upper.includes('/') || quote === 'USDT' || quote === 'USDC') {
    return { base, quote };
  }
  return null;
}

function isIsoFxPair(upper: string): boolean {
  const cleaned = upper.replace(/=X$/i, '');
  if (!/^[A-Z]{6}$/.test(cleaned)) return false;
  const base = cleaned.slice(0, 3);
  const quote = cleaned.slice(3, 6);
  return base !== quote && ISO_FX_CURRENCIES.has(base) && ISO_FX_CURRENCIES.has(quote);
}

const MT5_ALIAS_MAP: Record<string, string> = {
  US500: 'SPX',
  SPX500: 'SPX',
  NAS100: 'NDX',
  USTEC: 'NDX',
  US100: 'NDX',
  US30: 'DJI',
  WS30: 'DJI',
  GOLD: 'XAUUSD',
  SILVER: 'XAGUSD',
  WTI: 'USOIL',
  BRENT: 'UKOIL',
  GER40: '^GDAXI',
  DE40: '^GDAXI',
  UK100: '^FTSE',
  JP225: '^N225',
};

export const INSTRUMENTS: Instrument[] = [
  // Crypto (Perps - Hyperliquid)
  {
    symbol: 'BTC',
    name: 'Bitcoin Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 1,
    tickSize: 0.1,
    basePrice: 0,
    volatility: 0.025,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Bitcoin perpetual futures contract traded on Hyperliquid L1.',
    providerId: 'hyperliquid',
    coin: 'BTC',
    maxLeverage: 40,
  },
  {
    symbol: 'ETH',
    name: 'Ethereum Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.03,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Ethereum perpetual futures contract traded on Hyperliquid L1.',
    providerId: 'hyperliquid',
    coin: 'ETH',
    maxLeverage: 25,
  },
  {
    symbol: 'SOL',
    name: 'Solana Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.045,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Solana perpetual futures contract traded on Hyperliquid L1.',
    providerId: 'hyperliquid',
    coin: 'SOL',
    maxLeverage: 20,
  },
  {
    symbol: 'HYPE',
    name: 'Hyperliquid Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 3,
    tickSize: 0.001,
    basePrice: 0,
    volatility: 0.06,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Hyperliquid native token perpetual futures.',
    providerId: 'hyperliquid',
    coin: 'HYPE',
    maxLeverage: 10,
  },
  {
    symbol: 'XRP',
    name: 'XRP Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 4,
    tickSize: 0.0001,
    basePrice: 0,
    volatility: 0.035,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'XRP perpetual futures contract.',
    providerId: 'hyperliquid',
    coin: 'XRP',
    maxLeverage: 20,
  },
  {
    symbol: 'DOGE',
    name: 'Dogecoin Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 5,
    tickSize: 0.00001,
    basePrice: 0,
    volatility: 0.05,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Dogecoin perpetual futures contract.',
    providerId: 'hyperliquid',
    coin: 'DOGE',
    maxLeverage: 10,
  },
  {
    symbol: 'ARB',
    name: 'Arbitrum Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 4,
    tickSize: 0.0001,
    basePrice: 0,
    volatility: 0.05,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Arbitrum L2 perpetual futures contract.',
    providerId: 'hyperliquid',
    coin: 'ARB',
    maxLeverage: 10,
  },
  {
    symbol: 'OP',
    name: 'Optimism Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 4,
    tickSize: 0.0001,
    basePrice: 0,
    volatility: 0.05,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Optimism L2 perpetual futures contract.',
    providerId: 'hyperliquid',
    coin: 'OP',
    maxLeverage: 10,
  },
  {
    symbol: 'LINK',
    name: 'Chainlink Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 3,
    tickSize: 0.001,
    basePrice: 0,
    volatility: 0.04,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Chainlink oracle network perpetual futures contract.',
    providerId: 'hyperliquid',
    coin: 'LINK',
    maxLeverage: 10,
  },
  {
    symbol: 'AAVE',
    name: 'Aave Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.045,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Aave protocol perpetual futures contract.',
    providerId: 'hyperliquid',
    coin: 'AAVE',
    maxLeverage: 10,
  },
  {
    symbol: 'UNI',
    name: 'Uniswap Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 3,
    tickSize: 0.001,
    basePrice: 0,
    volatility: 0.045,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Uniswap DEX perpetual futures contract.',
    providerId: 'hyperliquid',
    coin: 'UNI',
    maxLeverage: 10,
  },
  {
    symbol: 'ENA',
    name: 'Ethena Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 4,
    tickSize: 0.0001,
    basePrice: 0,
    volatility: 0.06,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Ethena synthetic dollar perpetual futures.',
    providerId: 'hyperliquid',
    coin: 'ENA',
    maxLeverage: 10,
  },
  {
    symbol: 'PENDLE',
    name: 'Pendle Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 3,
    tickSize: 0.001,
    basePrice: 0,
    volatility: 0.055,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Pendle yield trading perpetual futures.',
    providerId: 'hyperliquid',
    coin: 'PENDLE',
    maxLeverage: 5,
  },
  {
    symbol: 'JUP',
    name: 'Jupiter Perpetual',
    assetClass: 'crypto',
    exchange: 'Hyperliquid',
    currency: 'USD',
    precision: 4,
    tickSize: 0.0001,
    basePrice: 0,
    volatility: 0.055,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Jupiter Solana aggregator perpetual futures.',
    providerId: 'hyperliquid',
    coin: 'JUP',
    maxLeverage: 10,
  },
  // Crypto (Spot - Coinbase)
  {
    symbol: 'BTC-SPOT',
    name: 'Bitcoin Spot',
    assetClass: 'crypto',
    exchange: 'Coinbase',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.025,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Bitcoin spot market (BTC-USD) on Coinbase Exchange.',
    providerId: 'coinbase',
    coin: 'BTC-USD',
  },
  {
    symbol: 'ETH-SPOT',
    name: 'Ethereum Spot',
    assetClass: 'crypto',
    exchange: 'Coinbase',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.03,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Ethereum spot market (ETH-USD) on Coinbase Exchange.',
    providerId: 'coinbase',
    coin: 'ETH-USD',
  },
  {
    symbol: 'SOL-SPOT',
    name: 'Solana Spot',
    assetClass: 'crypto',
    exchange: 'Coinbase',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.045,
    avgVolume: 0,
    tradingSession: '24/7',
    description: 'Solana spot market (SOL-USD) on Coinbase Exchange.',
    providerId: 'coinbase',
    coin: 'SOL-USD',
  },

  // Equities & ETFs
  {
    symbol: 'AAPL',
    name: 'Apple Inc.',
    assetClass: 'stocks',
    exchange: 'NASDAQ',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.015,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'Apple Inc. common stock on NASDAQ.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'AAPL',
  },
  {
    symbol: 'NVDA',
    name: 'NVIDIA Corporation',
    assetClass: 'stocks',
    exchange: 'NASDAQ',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.025,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'NVIDIA Corporation common stock on NASDAQ.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'NVDA',
  },
  {
    symbol: 'MSFT',
    name: 'Microsoft Corporation',
    assetClass: 'stocks',
    exchange: 'NASDAQ',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.015,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'Microsoft Corporation common stock on NASDAQ.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'MSFT',
  },
  {
    symbol: 'TSLA',
    name: 'Tesla Inc.',
    assetClass: 'stocks',
    exchange: 'NASDAQ',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.032,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'Tesla Inc. common stock on NASDAQ.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'TSLA',
  },
  {
    symbol: 'AMZN',
    name: 'Amazon.com Inc.',
    assetClass: 'stocks',
    exchange: 'NASDAQ',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.018,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'Amazon.com Inc. common stock on NASDAQ.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'AMZN',
  },
  {
    symbol: 'GOOGL',
    name: 'Alphabet Inc.',
    assetClass: 'stocks',
    exchange: 'NASDAQ',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.018,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'Alphabet Inc. Class A common stock on NASDAQ.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'GOOGL',
  },
  {
    symbol: 'META',
    name: 'Meta Platforms Inc.',
    assetClass: 'stocks',
    exchange: 'NASDAQ',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.022,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'Meta Platforms Inc. common stock on NASDAQ.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'META',
  },
  {
    symbol: 'SPY',
    name: 'SPDR S&P 500 ETF',
    assetClass: 'stocks',
    exchange: 'NYSE Arca',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.01,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'Exchange-traded fund tracking the S&P 500 index.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'SPY',
  },
  {
    symbol: 'QQQ',
    name: 'Invesco QQQ Trust',
    assetClass: 'stocks',
    exchange: 'NASDAQ',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.013,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'Exchange-traded fund tracking the Nasdaq-100 index.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'QQQ',
  },

  // Indices
  {
    symbol: 'SPX',
    name: 'S&P 500 Index',
    assetClass: 'indices',
    exchange: 'CBOE',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.009,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'Benchmark index of 500 leading U.S. publicly traded companies.',
    providerId: 'yahoo-finance',
    yahooSymbol: '^GSPC',
  },
  {
    symbol: 'NDX',
    name: 'Nasdaq 100 Index',
    assetClass: 'indices',
    exchange: 'NASDAQ',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.012,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'Index of 100 largest non-financial companies on NASDAQ.',
    providerId: 'yahoo-finance',
    yahooSymbol: '^NDX',
  },
  {
    symbol: 'DJI',
    name: 'Dow Jones Industrial Average',
    assetClass: 'indices',
    exchange: 'DJI',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.008,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:30–16:00 ET',
    description: 'Price-weighted index of 30 prominent U.S. companies.',
    providerId: 'yahoo-finance',
    yahooSymbol: '^DJI',
  },
  {
    symbol: 'VIX',
    name: 'CBOE Volatility Index',
    assetClass: 'indices',
    exchange: 'CBOE',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.04,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 03:15–16:15 ET',
    description: 'Implied 30-day volatility of the S&P 500 index.',
    providerId: 'yahoo-finance',
    yahooSymbol: '^VIX',
  },
  {
    symbol: 'DXY',
    name: 'U.S. Dollar Index',
    assetClass: 'indices',
    exchange: 'ICE',
    currency: 'USD',
    precision: 3,
    tickSize: 0.001,
    basePrice: 0,
    volatility: 0.005,
    avgVolume: 0,
    tradingSession: 'Sun–Fri 24/5',
    description: 'Measure of U.S. dollar strength against a basket of six currencies.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'DX-Y.NYB',
  },
  {
    symbol: 'NIFTY',
    name: 'Nifty 50 Index',
    assetClass: 'indices',
    exchange: 'NSE',
    currency: 'INR',
    precision: 2,
    tickSize: 0.05,
    basePrice: 0,
    volatility: 0.01,
    avgVolume: 0,
    tradingSession: 'Mon–Fri 09:15–15:30 IST',
    description: 'Benchmark Indian stock market index representing 50 companies on NSE.',
    providerId: 'yahoo-finance',
    yahooSymbol: '^NSEI',
  },

  // Commodities
  {
    symbol: 'XAUUSD',
    name: 'Gold Spot / Futures',
    assetClass: 'commodities',
    exchange: 'COMEX',
    currency: 'USD',
    precision: 2,
    tickSize: 0.1,
    basePrice: 0,
    volatility: 0.009,
    avgVolume: 0,
    tradingSession: 'Sun–Fri 23/5',
    description: 'Gold price benchmark (COMEX GC=F / Kraken PAXG spot fallback).',
    providerId: 'yahoo-finance',
    yahooSymbol: 'GC=F',
  },
  {
    symbol: 'XAGUSD',
    name: 'Silver Futures',
    assetClass: 'commodities',
    exchange: 'COMEX',
    currency: 'USD',
    precision: 3,
    tickSize: 0.005,
    basePrice: 0,
    volatility: 0.016,
    avgVolume: 0,
    tradingSession: 'Sun–Fri 23/5',
    description: 'Silver futures benchmark (COMEX SI=F).',
    providerId: 'yahoo-finance',
    yahooSymbol: 'SI=F',
  },
  {
    symbol: 'USOIL',
    name: 'WTI Crude Oil',
    assetClass: 'commodities',
    exchange: 'NYMEX',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.018,
    avgVolume: 0,
    tradingSession: 'Sun–Fri 23/5',
    description: 'West Texas Intermediate crude oil futures (CL=F).',
    providerId: 'yahoo-finance',
    yahooSymbol: 'CL=F',
  },
  {
    symbol: 'UKOIL',
    name: 'Brent Crude Oil',
    assetClass: 'commodities',
    exchange: 'ICE',
    currency: 'USD',
    precision: 2,
    tickSize: 0.01,
    basePrice: 0,
    volatility: 0.017,
    avgVolume: 0,
    tradingSession: 'Sun–Fri 23/5',
    description: 'Brent North Sea crude oil futures (BZ=F).',
    providerId: 'yahoo-finance',
    yahooSymbol: 'BZ=F',
  },
  {
    symbol: 'NATGAS',
    name: 'Natural Gas',
    assetClass: 'commodities',
    exchange: 'NYMEX',
    currency: 'USD',
    precision: 3,
    tickSize: 0.001,
    basePrice: 0,
    volatility: 0.03,
    avgVolume: 0,
    tradingSession: 'Sun–Fri 23/5',
    description: 'Henry Hub Natural Gas futures (NG=F).',
    providerId: 'yahoo-finance',
    yahooSymbol: 'NG=F',
  },

  // Forex (Majors & Crosses)
  {
    symbol: 'EURUSD',
    name: 'Euro / U.S. Dollar',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'USD',
    precision: 5,
    tickSize: 0.00001,
    basePrice: 0,
    volatility: 0.004,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'EUR/USD spot foreign exchange rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'EURUSD=X',
  },
  {
    symbol: 'GBPUSD',
    name: 'British Pound / U.S. Dollar',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'USD',
    precision: 5,
    tickSize: 0.00001,
    basePrice: 0,
    volatility: 0.005,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'GBP/USD spot foreign exchange rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'GBPUSD=X',
  },
  {
    symbol: 'USDJPY',
    name: 'U.S. Dollar / Japanese Yen',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'JPY',
    precision: 3,
    tickSize: 0.001,
    basePrice: 0,
    volatility: 0.005,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'USD/JPY spot foreign exchange rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'USDJPY=X',
  },
  {
    symbol: 'AUDUSD',
    name: 'Australian Dollar / U.S. Dollar',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'USD',
    precision: 5,
    tickSize: 0.00001,
    basePrice: 0,
    volatility: 0.005,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'AUD/USD spot foreign exchange rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'AUDUSD=X',
  },
  {
    symbol: 'USDCAD',
    name: 'U.S. Dollar / Canadian Dollar',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'CAD',
    precision: 5,
    tickSize: 0.00001,
    basePrice: 0,
    volatility: 0.004,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'USD/CAD spot foreign exchange rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'USDCAD=X',
  },
  {
    symbol: 'USDCHF',
    name: 'U.S. Dollar / Swiss Franc',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'CHF',
    precision: 5,
    tickSize: 0.00001,
    basePrice: 0,
    volatility: 0.004,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'USD/CHF spot foreign exchange rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'USDCHF=X',
  },
  {
    symbol: 'NZDUSD',
    name: 'New Zealand Dollar / U.S. Dollar',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'USD',
    precision: 5,
    tickSize: 0.00001,
    basePrice: 0,
    volatility: 0.005,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'NZD/USD spot foreign exchange rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'NZDUSD=X',
  },
  {
    symbol: 'EURGBP',
    name: 'Euro / British Pound',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'GBP',
    precision: 5,
    tickSize: 0.00001,
    basePrice: 0,
    volatility: 0.004,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'EUR/GBP spot foreign exchange cross rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'EURGBP=X',
  },
  {
    symbol: 'EURJPY',
    name: 'Euro / Japanese Yen',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'JPY',
    precision: 3,
    tickSize: 0.001,
    basePrice: 0,
    volatility: 0.006,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'EUR/JPY spot foreign exchange cross rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'EURJPY=X',
  },
  {
    symbol: 'GBPJPY',
    name: 'British Pound / Japanese Yen',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'JPY',
    precision: 3,
    tickSize: 0.001,
    basePrice: 0,
    volatility: 0.007,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'GBP/JPY spot foreign exchange cross rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'GBPJPY=X',
  },
  {
    symbol: 'AUDJPY',
    name: 'Australian Dollar / Japanese Yen',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'JPY',
    precision: 3,
    tickSize: 0.001,
    basePrice: 0,
    volatility: 0.006,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'AUD/JPY spot foreign exchange cross rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'AUDJPY=X',
  },
  {
    symbol: 'EURCHF',
    name: 'Euro / Swiss Franc',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'CHF',
    precision: 5,
    tickSize: 0.00001,
    basePrice: 0,
    volatility: 0.003,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'EUR/CHF spot foreign exchange cross rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'EURCHF=X',
  },
  {
    symbol: 'EURCAD',
    name: 'Euro / Canadian Dollar',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'CAD',
    precision: 5,
    tickSize: 0.00001,
    basePrice: 0,
    volatility: 0.004,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'EUR/CAD spot foreign exchange cross rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'EURCAD=X',
  },
  {
    symbol: 'EURAUD',
    name: 'Euro / Australian Dollar',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'AUD',
    precision: 5,
    tickSize: 0.00001,
    basePrice: 0,
    volatility: 0.005,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'EUR/AUD spot foreign exchange cross rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'EURAUD=X',
  },
  {
    symbol: 'USDINR',
    name: 'U.S. Dollar / Indian Rupee',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'INR',
    precision: 4,
    tickSize: 0.0001,
    basePrice: 0,
    volatility: 0.003,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'USD/INR spot foreign exchange rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'INR=X',
  },
  {
    symbol: 'USDCNH',
    name: 'U.S. Dollar / Offshore Chinese Yuan',
    assetClass: 'forex',
    exchange: 'FX Spot',
    currency: 'CNH',
    precision: 4,
    tickSize: 0.0001,
    basePrice: 0,
    volatility: 0.003,
    avgVolume: 0,
    tradingSession: 'Sun 22:00 – Fri 22:00 UTC',
    description: 'USD/CNH spot foreign exchange rate.',
    providerId: 'yahoo-finance',
    yahooSymbol: 'CNH=X',
  },
];

const dynamicInstrumentMap = new Map<string, Instrument>();
const curatedBySymbolUpper = new Map<string, Instrument>();
const curatedByYahooUpper = new Map<string, Instrument>();

for (const inst of INSTRUMENTS) {
  curatedBySymbolUpper.set(inst.symbol.toUpperCase(), inst);
  if (inst.yahooSymbol) {
    curatedByYahooUpper.set(inst.yahooSymbol.toUpperCase(), inst);
  }
}

export function registerDynamicInstruments(items: Instrument[]): void {
  for (const item of items) {
    if (!item || !item.symbol) continue;
    const key = item.symbol.toUpperCase();
    const existing = dynamicInstrumentMap.get(key);
    dynamicInstrumentMap.set(key, existing ? { ...existing, ...item } : item);
  }
}

export function getDynamicInstruments(): Instrument[] {
  return Array.from(dynamicInstrumentMap.values());
}

export function isLikelyYahooSymbol(symbol: string): boolean {
  const upper = symbol.trim().toUpperCase();
  if (!upper) return false;
  if (upper.endsWith('-SPOT')) return false;
  if (parseCryptoPair(upper)) return false;
  if (curatedByYahooUpper.has(upper)) return true;
  const curated = curatedBySymbolUpper.get(upper);
  if (curated) return Boolean(curated.yahooSymbol);
  if (dynamicInstrumentMap.has(upper)) {
    const dyn = dynamicInstrumentMap.get(upper)!;
    return dyn.providerId === 'yahoo-finance' || Boolean(dyn.yahooSymbol);
  }
  return (
    upper.startsWith('^') ||
    upper.endsWith('=X') ||
    upper.endsWith('=F') ||
    upper.includes('.') ||
    isIsoFxPair(upper) ||
    Boolean(MT5_ALIAS_MAP[upper])
  );
}

export function getInstrumentBySymbol(symbol: string): Instrument {
  const raw = (symbol || '').trim();
  const upper = raw.toUpperCase();

  const curated = curatedBySymbolUpper.get(upper) || curatedByYahooUpper.get(upper);
  if (curated) return curated;

  const dyn = dynamicInstrumentMap.get(upper);
  if (dyn) return dyn;

  // Handle MT5 commodity/index aliases like US500, NAS100, US30, GOLD, SILVER
  const aliasTarget = MT5_ALIAS_MAP[upper];
  if (aliasTarget) {
    const aliasCurated = curatedBySymbolUpper.get(aliasTarget.toUpperCase());
    if (aliasCurated) return { ...aliasCurated, symbol: raw };
    return {
      symbol: raw,
      name: `${raw} Index`,
      assetClass: 'indices',
      exchange: 'Yahoo Finance',
      currency: 'USD',
      precision: 2,
      tickSize: 0.01,
      basePrice: 0,
      volatility: 0.01,
      avgVolume: 0,
      tradingSession: 'Regular Market Hours',
      description: `${raw} index (${aliasTarget}).`,
      providerId: 'yahoo-finance',
      yahooSymbol: aliasTarget,
    };
  }

  // Handle common FX alias without =X
  const withFxSuffix = upper.endsWith('=X') ? upper : `${upper}=X`;
  const fxMatch = curatedByYahooUpper.get(withFxSuffix);
  if (fxMatch) return fxMatch;

  // Handle crypto spot pairs like ETHUSD, BTCUSD, SOLUSD, ETH-USD, BTCUSDT, ETHUSDT
  const cryptoPair = parseCryptoPair(upper);
  if (cryptoPair) {
    const baseInst = curatedBySymbolUpper.get(cryptoPair.base);
    const precision = baseInst?.precision ?? (cryptoPair.base === 'BTC' || cryptoPair.base === 'ETH' ? 2 : 4);
    return {
      symbol: raw,
      name: `${cryptoPair.base} / ${cryptoPair.quote} Spot`,
      assetClass: 'crypto',
      exchange: 'Coinbase',
      currency: 'USD',
      precision,
      tickSize: Math.pow(10, -precision),
      basePrice: baseInst?.basePrice ?? 0,
      volatility: baseInst?.volatility ?? 0.035,
      avgVolume: 0,
      tradingSession: '24/7',
      description: `${cryptoPair.base}/${cryptoPair.quote} spot crypto market.`,
      providerId: 'coinbase',
      coin: `${cryptoPair.base}-USD`,
      yahooSymbol: undefined,
    };
  }

  // Fallback synthetic metadata for arbitrary live tickers entered by user
  const isFx = upper.endsWith('=X') || isIsoFxPair(upper);
  const isJpy = upper.includes('JPY');
  const isIndex = upper.startsWith('^');
  const isFuture = upper.endsWith('=F');
  const isSpot = upper.endsWith('-SPOT');
  const assetClass: AssetClass = isFx
    ? 'forex'
    : isIndex
      ? 'indices'
      : isFuture
        ? 'commodities'
        : isSpot
          ? 'crypto'
          : 'stocks';
  const precision = isFx ? (isJpy ? 3 : 5) : 2;
  const tickSize = Math.pow(10, -precision);
  const useYahoo = !isSpot && (isFx || isIndex || isFuture || upper.includes('.'));

  return {
    symbol: raw || 'BTC',
    name: raw || 'Unknown Instrument',
    assetClass,
    exchange: isSpot ? 'Coinbase' : useYahoo ? 'Yahoo Finance' : 'Market',
    currency: isJpy ? 'JPY' : 'USD',
    precision,
    tickSize,
    basePrice: 0,
    volatility: isFx ? 0.005 : 0.02,
    avgVolume: 0,
    tradingSession: isFx ? 'Sun 22:00 – Fri 22:00 UTC' : isSpot ? '24/7' : 'Regular Market Hours',
    description: `${raw} live market instrument.`,
    providerId: isSpot ? 'coinbase' : 'yahoo-finance',
    yahooSymbol: isSpot ? undefined : isFx && !upper.endsWith('=X') ? `${upper}=X` : upper,
    coin: isSpot ? `${upper.replace(/-SPOT$/, '')}-USD` : undefined,
  };
}

export function formatPrice(price: number, precision = 2): string {
  if (!Number.isFinite(price)) return '—';
  const safePrec = Math.min(Math.max(0, Math.round(precision)), 8);
  const abs = Math.abs(price);
  if (safePrec <= 2 && abs >= 1000) {
    return price.toLocaleString('en-US', {
      minimumFractionDigits: safePrec,
      maximumFractionDigits: safePrec,
    });
  }
  return price.toFixed(safePrec);
}

export function formatCompactVolume(vol: number): string {
  if (!Number.isFinite(vol) || vol === 0) return '0';
  const abs = Math.abs(vol);
  if (abs >= 1_000_000_000_000) return `${(vol / 1_000_000_000_000).toFixed(2)}T`;
  if (abs >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  if (abs >= 1) return vol.toFixed(0);
  return vol.toFixed(2);
}
