export type Mt5ExecutionMode = 'MANUAL' | 'AUTOMATED';

export type Mt5ConnectionStatus =
  | 'unpaired'
  | 'paired'
  | 'connected'
  | 'stale'
  | 'disconnected'
  | 'revoked';

export type Mt5TradeAction =
  | 'BUY'
  | 'SELL'
  | 'BUY_LIMIT'
  | 'SELL_LIMIT'
  | 'BUY_STOP'
  | 'SELL_STOP'
  | 'CLOSE_POSITION'
  | 'MODIFY_POSITION'
  | 'CANCEL_ORDER';

export interface Mt5RiskPolicy {
  maxVolumeLots: number;
  maxOpenPositions: number;
  maxDailyLoss: number;
  requireStopLoss: boolean;
  allowedSymbols: string[];
  commandTtlSec: number;
  heartbeatTimeoutSec: number;
}

export const DEFAULT_MT5_RISK_POLICY: Mt5RiskPolicy = {
  maxVolumeLots: 1.0,
  maxOpenPositions: 5,
  maxDailyLoss: 500,
  requireStopLoss: true,
  allowedSymbols: [],
  commandTtlSec: 60,
  heartbeatTimeoutSec: 30,
};

export interface Mt5AccountInfo {
  accountId: string;
  deviceId: string;
  maskedLogin: string;
  brokerName: string;
  serverName: string;
  currency: string;
  leverage: number;
  balance: number;
  equity: number;
  margin: number;
  freeMargin: number;
  marginLevel?: number;
  isDemo: boolean;
  tradeAllowed: boolean;
  eaVersion?: string;
  platform: 'mt5';
  connectionStatus: Mt5ConnectionStatus;
  executionMode: Mt5ExecutionMode;
  automatedOptIn: boolean;
  emergencyStop: boolean;
  emergencyCloseAuthorized: boolean;
  symbolSuffix: string;
  dailyLossDate: string;
  dailyLossUsed: number;
  pairedAt: number;
  lastHeartbeatAt: number;
  tokenVersion: number;
  tokenPrefix: string;
  riskPolicy: Mt5RiskPolicy;
}

export interface Mt5Position {
  id: string;
  ticket: string;
  symbol: string;
  side: 'buy' | 'sell';
  volume: number;
  openPrice: number;
  currentPrice: number;
  stopLoss?: number;
  takeProfit?: number;
  profit: number;
  swap: number;
  commission: number;
  magic?: number;
  openTime: string;
  comment?: string;
}

export type Mt5CommandStatus =
  | 'pending_approval'
  | 'queued'
  | 'acked'
  | 'executed'
  | 'rejected'
  | 'expired'
  | 'cancelled';

export interface Mt5Command {
  commandId: string;
  accountId: string;
  ownerId: string;
  action: Mt5TradeAction;
  symbol?: string;
  volume?: number;
  price?: number;
  stopLoss?: number;
  takeProfit?: number;
  positionId?: string;
  orderId?: string;
  comment?: string;
  executionMode: Mt5ExecutionMode;
  status: Mt5CommandStatus;
  idempotencyKey: string;
  createdAt: number;
  expiresAt: number;
  approvedAt?: number;
  ackedAt?: number;
  executedAt?: number;
  errorMessage?: string;
  riskChecksPassed: boolean;
}

export interface Mt5ExecutionRecord {
  executionId: string;
  commandId: string;
  accountId: string;
  ownerId: string;
  symbol: string;
  action: Mt5TradeAction;
  executionMode: Mt5ExecutionMode;
  requestedVolume: number;
  filledVolume: number;
  fillPrice: number;
  retcode: number;
  brokerOrderId?: string;
  brokerPositionId?: string;
  status: 'filled' | 'rejected' | 'failed';
  errorMessage?: string;
  realizedPnl: number;
  executedAt: number;
}

export interface Mt5AuditEntry {
  id: string;
  accountId: string;
  ownerId: string;
  actor: 'user' | 'ea' | 'system';
  event: string;
  detail: string;
  createdAt: number;
}

export interface Mt5PairingTicket {
  pairingCode: string;
  accountId: string;
  expiresAt: number;
  symbolSuffix: string;
  endpointUrl: string;
}

export interface Mt5AccountOverview {
  authenticated: boolean;
  connected: boolean;
  connectionStatus: Mt5ConnectionStatus;
  account: Mt5AccountInfo | null;
  accounts: Mt5AccountInfo[];
  positions: Mt5Position[];
  commands: Mt5Command[];
  executions: Mt5ExecutionRecord[];
  auditLogs: Mt5AuditEntry[];
  activePairing: {
    accountId: string;
    expiresAt: number;
    symbolSuffix: string;
  } | null;
  serverTime: number;
}

export interface Mt5CreateCommandRequest {
  accountId?: string;
  action: Mt5TradeAction;
  symbol?: string;
  volume?: number;
  price?: number;
  stopLoss?: number;
  takeProfit?: number;
  positionId?: string;
  orderId?: string;
  comment?: string;
  executionMode?: Mt5ExecutionMode;
  approveNow?: boolean;
  idempotencyKey?: string;
}
