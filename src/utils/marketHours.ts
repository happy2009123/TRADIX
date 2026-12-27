import { Instrument } from '../types/market';

export interface MarketSessionGuide {
  statusLabel: string;
  reopenText?: string;
  detailText: string;
}

function formatDurationShort(ms: number): string {
  if (ms <= 0) return 'shortly';
  const totalMins = Math.ceil(ms / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function getNextUtcSessionOpen(
  nowMs: number,
  openHourUtc: number,
  openMinUtc: number,
  includeSundayNight: boolean
): number {
  const now = new Date(nowMs);
  for (let offsetDays = 0; offsetDays <= 7; offsetDays++) {
    const candMs = Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + offsetDays,
      openHourUtc,
      openMinUtc,
      0
    );
    if (candMs <= nowMs) continue;
    const day = new Date(candMs).getUTCDay();
    if (includeSundayNight) {
      if (day === 0) return candMs;
    } else if (day >= 1 && day <= 5) {
      return candMs;
    }
  }
  return nowMs + 24 * 3600 * 1000;
}

export function getMarketSessionGuide(
  instrument: Instrument,
  marketStatus?: 'open' | 'closed',
  nowMs = Date.now()
): MarketSessionGuide {
  if (instrument.assetClass === 'crypto') {
    return {
      statusLabel: '24/7 Live',
      detailText: 'Crypto markets trade 24/7 with continuous live ticks',
    };
  }

  if (marketStatus !== 'closed') {
    if (instrument.assetClass === 'forex') {
      return {
        statusLabel: 'Live · Interbank FX',
        detailText: 'Open Sun 22:00 UTC – Fri 22:00 UTC',
      };
    }
    return {
      statusLabel: 'Live Session',
      detailText: instrument.tradingSession || 'Exchange regular trading hours',
    };
  }

  const upperSym = instrument.yahooSymbol?.toUpperCase() || instrument.symbol.toUpperCase();

  if (instrument.assetClass === 'forex') {
    const nextOpenMs = getNextUtcSessionOpen(nowMs, 22, 0, true);
    const countdown = formatDurationShort(nextOpenMs - nowMs);
    return {
      statusLabel: 'Closed',
      reopenText: `Reopens Sun 22:00 UTC (in ${countdown})`,
      detailText: `Forex closed for the weekend · Showing Friday close · Reopens Sun 22:00 UTC (in ${countdown})`,
    };
  }

  // Indian Equities / Indices (NSE / BSE: 03:45–10:00 UTC = 09:15–15:30 IST)
  if (
    upperSym === '^NSEI' ||
    upperSym === '^NSEBANK' ||
    upperSym === '^BSESN' ||
    upperSym === '^INDIAVIX' ||
    upperSym.endsWith('.NS') ||
    upperSym.endsWith('.BO')
  ) {
    const nextOpenMs = getNextUtcSessionOpen(nowMs, 3, 45, false);
    const countdown = formatDurationShort(nextOpenMs - nowMs);
    return {
      statusLabel: 'Closed',
      reopenText: `Opens in ${countdown} (09:15 IST)`,
      detailText: `NSE/BSE closed · Regular hours 09:15–15:30 IST Mon–Fri · Opens in ${countdown}`,
    };
  }

  // European Indices (08:00 UTC London / Frankfurt open)
  if (
    upperSym === '^GDAXI' ||
    upperSym === '^FTSE' ||
    upperSym === '^FCHI' ||
    upperSym === '^STOXX50E' ||
    upperSym === '^SSMI' ||
    upperSym === '^IBEX'
  ) {
    const nextOpenMs = getNextUtcSessionOpen(nowMs, 8, 0, false);
    const countdown = formatDurationShort(nextOpenMs - nowMs);
    return {
      statusLabel: 'Closed',
      reopenText: `Opens in ${countdown} (08:00 UTC)`,
      detailText: `European session closed · Opens in ${countdown}`,
    };
  }

  // Commodities / Index Futures (CME Globex reopens Sun 23:00 UTC or Mon-Fri)
  if (instrument.assetClass === 'commodities' || upperSym.endsWith('=F')) {
    const day = new Date(nowMs).getUTCDay();
    const hour = new Date(nowMs).getUTCHours();
    const nextOpenMs =
      day === 6 || (day === 5 && hour >= 22) || (day === 0 && hour < 23)
        ? getNextUtcSessionOpen(nowMs, 23, 0, true)
        : getNextUtcSessionOpen(nowMs, 23, 0, false);
    const countdown = formatDurationShort(nextOpenMs - nowMs);
    return {
      statusLabel: 'Closed',
      reopenText: `Reopens in ${countdown}`,
      detailText: `Futures market closed · Reopens in ${countdown}`,
    };
  }

  // US Equities & Indices (14:30–21:00 UTC standard)
  const nextOpenMs = getNextUtcSessionOpen(nowMs, 14, 30, false);
  const countdown = formatDurationShort(nextOpenMs - nowMs);
  return {
    statusLabel: 'Closed',
    reopenText: `Opens in ${countdown} (9:30 ET)`,
    detailText: `Market closed · Regular hours 9:30–16:00 ET Mon–Fri · Opens in ${countdown}`,
  };
}
