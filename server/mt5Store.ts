import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  Mt5AccountInfo,
  Mt5AuditEntry,
  Mt5Command,
  Mt5ConnectionStatus,
  Mt5ExecutionRecord,
  Mt5Position,
} from '../src/types/mt5.ts';

export interface StoredPairingTicket {
  id: string;
  ownerId: string;
  accountId: string;
  codeHash: string;
  symbolSuffix: string;
  createdAt: number;
  expiresAt: number;
  usedAt?: number;
}

export interface StoredMt5Account extends Mt5AccountInfo {
  ownerId: string;
  tokenHash: string;
  revokedAt?: number;
  userDisconnected?: boolean;
}

export interface Mt5PersistedState {
  version: number;
  pairingTickets: StoredPairingTicket[];
  accounts: Record<string, StoredMt5Account>;
  positionsByAccount: Record<string, Mt5Position[]>;
  commandsByAccount: Record<string, Mt5Command[]>;
  executionsByAccount: Record<string, Mt5ExecutionRecord[]>;
  auditLogsByAccount: Record<string, Mt5AuditEntry[]>;
}

const EMPTY_STATE = (): Mt5PersistedState => ({
  version: 1,
  pairingTickets: [],
  accounts: {},
  positionsByAccount: {},
  commandsByAccount: {},
  executionsByAccount: {},
  auditLogsByAccount: {},
});

const MAX_COMMANDS_PER_ACCOUNT = 120;
const MAX_EXECUTIONS_PER_ACCOUNT = 150;
const MAX_AUDIT_PER_ACCOUNT = 200;

export function getUtcDateKey(ts = Date.now()): string {
  return new Date(ts).toISOString().slice(0, 10);
}

export function computeEffectiveConnectionStatus(
  acc: StoredMt5Account,
  now = Date.now()
): Mt5ConnectionStatus {
  if (acc.connectionStatus === 'revoked') return 'revoked';
  if (acc.connectionStatus === 'disconnected') return 'disconnected';
  if (!acc.lastHeartbeatAt) {
    return acc.connectionStatus === 'paired' ? 'paired' : 'disconnected';
  }
  const timeoutMs = Math.max(10, acc.riskPolicy.heartbeatTimeoutSec || 30) * 1000;
  if (now - acc.lastHeartbeatAt > timeoutMs) {
    return 'stale';
  }
  return 'connected';
}

export function toPublicMt5Account(acc: StoredMt5Account, now = Date.now()): Mt5AccountInfo {
  const today = getUtcDateKey(now);
  const dailyLossUsed = acc.dailyLossDate === today ? acc.dailyLossUsed : 0;
  return {
    accountId: acc.accountId,
    deviceId: acc.deviceId,
    maskedLogin: acc.maskedLogin,
    brokerName: acc.brokerName,
    serverName: acc.serverName,
    currency: acc.currency,
    leverage: acc.leverage,
    balance: acc.balance,
    equity: acc.equity,
    margin: acc.margin,
    freeMargin: acc.freeMargin,
    marginLevel: acc.marginLevel,
    isDemo: acc.isDemo,
    tradeAllowed: acc.tradeAllowed,
    eaVersion: acc.eaVersion,
    platform: 'mt5',
    connectionStatus: computeEffectiveConnectionStatus(acc, now),
    executionMode: acc.executionMode,
    automatedOptIn: acc.automatedOptIn,
    emergencyStop: acc.emergencyStop,
    emergencyCloseAuthorized: acc.emergencyCloseAuthorized,
    symbolSuffix: acc.symbolSuffix,
    dailyLossDate: today,
    dailyLossUsed,
    pairedAt: acc.pairedAt,
    lastHeartbeatAt: acc.lastHeartbeatAt,
    tokenVersion: acc.tokenVersion,
    tokenPrefix: acc.tokenPrefix,
    riskPolicy: {
      ...acc.riskPolicy,
      allowedSymbols: [...acc.riskPolicy.allowedSymbols],
    },
  };
}

export class Mt5StateStore {
  private state: Mt5PersistedState = EMPTY_STATE();
  private loaded = false;
  private filePath: string | null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(storePath?: string) {
    if (storePath === ':memory:') {
      this.filePath = null;
      this.loaded = true;
    } else if (storePath) {
      this.filePath = storePath;
    } else if (process.env.MT5_STORE_PATH) {
      this.filePath = process.env.MT5_STORE_PATH;
    } else if (process.env.VERCEL) {
      this.filePath = '/tmp/tradix-mt5-state.json';
    } else {
      this.filePath = path.resolve(process.cwd(), 'data', 'mt5-state.json');
    }
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    if (!this.filePath) return;

    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<Mt5PersistedState>;
      if (parsed && typeof parsed === 'object') {
        this.state = {
          version: 1,
          pairingTickets: Array.isArray(parsed.pairingTickets) ? parsed.pairingTickets : [],
          accounts:
            parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
          positionsByAccount:
            parsed.positionsByAccount && typeof parsed.positionsByAccount === 'object'
              ? parsed.positionsByAccount
              : {},
          commandsByAccount:
            parsed.commandsByAccount && typeof parsed.commandsByAccount === 'object'
              ? parsed.commandsByAccount
              : {},
          executionsByAccount:
            parsed.executionsByAccount && typeof parsed.executionsByAccount === 'object'
              ? parsed.executionsByAccount
              : {},
          auditLogsByAccount:
            parsed.auditLogsByAccount && typeof parsed.auditLogsByAccount === 'object'
              ? parsed.auditLogsByAccount
              : {},
        };
      }
    } catch {
      // Fresh state when file does not exist yet
      this.state = EMPTY_STATE();
    }
  }

  private pruneState(now = Date.now()): void {
    this.state.pairingTickets = this.state.pairingTickets.filter(
      (t) => !t.usedAt && t.expiresAt > now - 60_000
    );

    for (const accId of Object.keys(this.state.commandsByAccount)) {
      const cmds = this.state.commandsByAccount[accId] || [];
      for (const cmd of cmds) {
        if (
          (cmd.status === 'queued' || cmd.status === 'pending_approval') &&
          cmd.expiresAt <= now
        ) {
          cmd.status = 'expired';
          cmd.errorMessage = cmd.errorMessage || 'Command expired before execution.';
        }
      }
      if (cmds.length > MAX_COMMANDS_PER_ACCOUNT) {
        this.state.commandsByAccount[accId] = cmds.slice(-MAX_COMMANDS_PER_ACCOUNT);
      }
    }

    for (const accId of Object.keys(this.state.executionsByAccount)) {
      const execs = this.state.executionsByAccount[accId] || [];
      if (execs.length > MAX_EXECUTIONS_PER_ACCOUNT) {
        this.state.executionsByAccount[accId] = execs.slice(-MAX_EXECUTIONS_PER_ACCOUNT);
      }
    }

    for (const accId of Object.keys(this.state.auditLogsByAccount)) {
      const logs = this.state.auditLogsByAccount[accId] || [];
      if (logs.length > MAX_AUDIT_PER_ACCOUNT) {
        this.state.auditLogsByAccount[accId] = logs.slice(-MAX_AUDIT_PER_ACCOUNT);
      }
    }
  }

  private async persist(): Promise<void> {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      await fs.mkdir(dir, { recursive: true });
      const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmpPath, JSON.stringify(this.state), {
        encoding: 'utf8',
        mode: 0o600,
      });
      await fs.rename(tmpPath, this.filePath);
    } catch {
      // Fallback safely to /tmp if workspace directory is read-only
      if (this.filePath !== '/tmp/tradix-mt5-state.json') {
        this.filePath = '/tmp/tradix-mt5-state.json';
        try {
          const tmpPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
          await fs.writeFile(tmpPath, JSON.stringify(this.state), {
            encoding: 'utf8',
            mode: 0o600,
          });
          await fs.rename(tmpPath, this.filePath);
        } catch {
          // Keep in memory if filesystem is completely locked down
        }
      }
    }
  }

  async read<T>(fn: (state: Mt5PersistedState) => T | Promise<T>): Promise<T> {
    const task = this.queue.then(async () => {
      await this.ensureLoaded();
      this.pruneState();
      return await fn(this.state);
    });
    this.queue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  async mutate<T>(fn: (state: Mt5PersistedState) => T | Promise<T>): Promise<T> {
    const task = this.queue.then(async () => {
      await this.ensureLoaded();
      this.pruneState();
      const result = await fn(this.state);
      this.pruneState();
      await this.persist();
      return result;
    });
    this.queue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  appendAudit(
    state: Mt5PersistedState,
    entry: Omit<Mt5AuditEntry, 'id' | 'createdAt'> & { createdAt?: number }
  ): void {
    const list = state.auditLogsByAccount[entry.accountId] || [];
    const createdAt = entry.createdAt ?? Date.now();
    list.push({
      id: `aud_${createdAt}_${Math.random().toString(36).slice(2, 8)}`,
      accountId: entry.accountId,
      ownerId: entry.ownerId,
      actor: entry.actor,
      event: entry.event.slice(0, 64),
      detail: entry.detail.slice(0, 320),
      createdAt,
    });
    state.auditLogsByAccount[entry.accountId] = list.slice(-MAX_AUDIT_PER_ACCOUNT);
  }
}
