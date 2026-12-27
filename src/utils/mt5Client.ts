import { auth } from '../firebase';
import type {
  Mt5AccountInfo,
  Mt5AccountOverview,
  Mt5Command,
  Mt5CreateCommandRequest,
  Mt5ExecutionMode,
  Mt5PairingTicket,
  Mt5RiskPolicy,
} from '../types/mt5';

const CHART_TO_MT5_BASE: Record<string, string> = {
  'EURUSD=X': 'EURUSD',
  'GBPUSD=X': 'GBPUSD',
  'USDJPY=X': 'USDJPY',
  'USDCHF=X': 'USDCHF',
  'AUDUSD=X': 'AUDUSD',
  'USDCAD=X': 'USDCAD',
  'NZDUSD=X': 'NZDUSD',
  'EURGBP=X': 'EURGBP',
  'EURJPY=X': 'EURJPY',
  'GBPJPY=X': 'GBPJPY',
  'GC=F': 'XAUUSD',
  'XAU/USD': 'XAUUSD',
  'XAUUSD=X': 'XAUUSD',
  'SI=F': 'XAGUSD',
  'XAG/USD': 'XAGUSD',
  'CL=F': 'USOIL',
  'BZ=F': 'UKOIL',
  '^GSPC': 'US500',
  'SPX': 'US500',
  'ES=F': 'US500',
  '^NDX': 'NAS100',
  '^IXIC': 'NAS100',
  'NQ=F': 'NAS100',
  '^DJI': 'US30',
  'YM=F': 'US30',
  '^GDAXI': 'GER40',
  '^FTSE': 'UK100',
  '^N225': 'JP225',
  'BTC': 'BTCUSD',
  'ETH': 'ETHUSD',
  'SOL': 'SOLUSD',
  'XRP': 'XRPUSD',
  'BNB': 'BNBUSD',
  'DOGE': 'DOGEUSD',
  'ADA': 'ADAUSD',
  'LTC': 'LTCUSD',
};

export function mapChartSymbolToMt5(symbol: string, suffix = ''): string {
  const raw = symbol.trim().toUpperCase();
  let base = CHART_TO_MT5_BASE[raw];
  if (!base) {
    if (raw.endsWith('=X')) {
      base = raw.slice(0, -2);
    } else if (raw.includes('/')) {
      base = raw.replace('/', '');
    } else if (raw.includes('-USD')) {
      base = raw.replace('-USD', 'USD');
    } else {
      base = raw.replace(/^\^/, '');
    }
  }
  const cleanSuffix = suffix.trim();
  if (cleanSuffix && !base.endsWith(cleanSuffix)) {
    return `${base}${cleanSuffix}`;
  }
  return base;
}

export function normalizeMt5BaseSymbol(mt5Symbol: string, suffix = ''): string {
  let upper = mt5Symbol.trim().toUpperCase();
  const cleanSuffix = suffix.trim().toUpperCase();
  if (cleanSuffix && upper.endsWith(cleanSuffix)) {
    upper = upper.slice(0, -cleanSuffix.length);
  }
  return upper;
}

export function mt5SymbolMatchesChart(
  mt5Symbol: string,
  chartSymbol: string,
  suffix = ''
): boolean {
  const mapped = normalizeMt5BaseSymbol(mapChartSymbolToMt5(chartSymbol, suffix), suffix);
  const candidate = normalizeMt5BaseSymbol(mt5Symbol, suffix);
  return mapped === candidate;
}

export function calculateMt5RiskLots(params: {
  equity: number;
  riskPercent: number;
  entryPrice: number;
  stopLoss: number;
  contractSize?: number;
  volumeStep?: number;
  minVolume?: number;
  maxVolume?: number;
}): number | null {
  const {
    equity,
    riskPercent,
    entryPrice,
    stopLoss,
    contractSize = 100000,
    volumeStep = 0.01,
    minVolume = 0.01,
    maxVolume = 100,
  } = params;

  const dist = Math.abs(entryPrice - stopLoss);
  if (
    !Number.isFinite(equity) ||
    equity <= 0 ||
    !Number.isFinite(riskPercent) ||
    riskPercent <= 0 ||
    !Number.isFinite(dist) ||
    dist <= 0 ||
    !Number.isFinite(contractSize) ||
    contractSize <= 0
  ) {
    return null;
  }

  const riskAmount = equity * (riskPercent / 100);
  const rawLots = riskAmount / (dist * contractSize);
  const step = volumeStep > 0 ? volumeStep : 0.01;
  const stepped = Math.floor(rawLots / step + 1e-9) * step;
  const clamped = Math.max(minVolume, Math.min(maxVolume, stepped));
  return Number(clamped.toFixed(4));
}

export const EMPTY_MT5_OVERVIEW: Mt5AccountOverview = {
  authenticated: false,
  connected: false,
  connectionStatus: 'unpaired',
  account: null,
  accounts: [],
  positions: [],
  commands: [],
  executions: [],
  auditLogs: [],
  activePairing: null,
  serverTime: 0,
};

async function buildUserHeaders(extra?: Record<string, string>): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(extra || {}),
  };
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `MT5 request failed (${res.status})`);
  }
  return data;
}

export async function fetchMt5AccountOverview(accountId?: string): Promise<Mt5AccountOverview> {
  const query = accountId ? `?accountId=${encodeURIComponent(accountId)}` : '';
  return requestJson<Mt5AccountOverview>(`/mt5/account${query}`, {
    headers: await buildUserHeaders(),
  });
}

export async function generateMt5PairingCode(params: {
  accountId?: string;
  symbolSuffix?: string;
  createNew?: boolean;
} = {}): Promise<Mt5PairingTicket> {
  return requestJson<Mt5PairingTicket>('/mt5/pairing-code', {
    method: 'POST',
    headers: await buildUserHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
}

export async function submitMt5Command(
  req: Mt5CreateCommandRequest
): Promise<{ ok: boolean; idempotent?: boolean; command: Mt5Command }> {
  return requestJson('/mt5/commands', {
    method: 'POST',
    headers: await buildUserHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
}

export async function approveMt5Command(
  commandId: string
): Promise<{ ok: boolean; command: Mt5Command }> {
  return requestJson(`/mt5/commands/${encodeURIComponent(commandId)}/approve`, {
    method: 'POST',
    headers: await buildUserHeaders({ 'Content-Type': 'application/json' }),
  });
}

export async function rejectMt5Command(
  commandId: string
): Promise<{ ok: boolean; command: Mt5Command }> {
  return requestJson(`/mt5/commands/${encodeURIComponent(commandId)}/reject`, {
    method: 'POST',
    headers: await buildUserHeaders({ 'Content-Type': 'application/json' }),
  });
}

export async function setMt5ExecutionMode(params: {
  accountId?: string;
  mode: Mt5ExecutionMode;
  explicitOptIn: boolean;
}): Promise<{ ok: boolean; account: Mt5AccountInfo }> {
  return requestJson('/mt5/mode', {
    method: 'POST',
    headers: await buildUserHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
}

export async function updateMt5RiskPolicy(
  params: Partial<Mt5RiskPolicy> & {
    accountId?: string;
    symbolSuffix?: string;
    emergencyCloseAuthorized?: boolean;
  }
): Promise<{ ok: boolean; account: Mt5AccountInfo }> {
  return requestJson('/mt5/risk-policy', {
    method: 'POST',
    headers: await buildUserHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
}

export async function triggerMt5EmergencyStop(params: {
  accountId?: string;
  active: boolean;
  closeExistingPositions?: boolean;
}): Promise<{
  ok: boolean;
  emergencyStop: boolean;
  cancelledCount: number;
  closeCommandsQueued: number;
  positionsPreserved: boolean;
  account: Mt5AccountInfo;
}> {
  return requestJson('/mt5/emergency-stop', {
    method: 'POST',
    headers: await buildUserHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(params),
  });
}

export async function rotateMt5DeviceToken(accountId?: string): Promise<{
  ok: boolean;
  pairingCode: string;
  accountId: string;
  expiresAt: number;
  tokenVersion: number;
}> {
  return requestJson('/mt5/rotate-token', {
    method: 'POST',
    headers: await buildUserHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ accountId }),
  });
}

export async function disconnectMt5Account(params: {
  accountId?: string;
  revoke?: boolean;
} = {}): Promise<{ ok: boolean; revoked?: boolean }> {
  return requestJson('/mt5/disconnect', {
    method: 'POST',
    headers: await buildUserHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ revoke: true, ...params }),
  });
}
