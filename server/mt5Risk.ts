import {
  DEFAULT_MT5_RISK_POLICY,
  type Mt5Command,
  type Mt5ExecutionMode,
  type Mt5Position,
  type Mt5RiskPolicy,
  type Mt5TradeAction,
} from '../src/types/mt5.ts';
import { computeEffectiveConnectionStatus, getUtcDateKey, type StoredMt5Account } from './mt5Store.ts';

export const ALLOWED_MT5_ACTIONS = new Set<Mt5TradeAction>([
  'BUY',
  'SELL',
  'BUY_LIMIT',
  'SELL_LIMIT',
  'BUY_STOP',
  'SELL_STOP',
  'CLOSE_POSITION',
  'MODIFY_POSITION',
  'CANCEL_ORDER',
]);

export const OPENING_MT5_ACTIONS = new Set<Mt5TradeAction>([
  'BUY',
  'SELL',
  'BUY_LIMIT',
  'SELL_LIMIT',
  'BUY_STOP',
  'SELL_STOP',
]);

export function sanitizeMt5Symbol(raw: unknown): string {
  const sym = String(raw ?? '').trim().toUpperCase();
  if (!sym || !/^[A-Z0-9._-]{1,32}$/.test(sym)) {
    throw new Error('Invalid MT5 symbol.');
  }
  return sym;
}

export function sanitizeSymbolSuffix(raw: unknown): string {
  const suffix = String(raw ?? '').trim();
  if (!suffix) return '';
  if (!/^[A-Za-z0-9._-]{1,12}$/.test(suffix)) {
    throw new Error('Symbol suffix may only contain letters, numbers, dots, dashes, or underscores.');
  }
  return suffix;
}

export function sanitizeRiskPolicy(
  raw: Partial<Mt5RiskPolicy> | undefined,
  base: Mt5RiskPolicy = DEFAULT_MT5_RISK_POLICY
): Mt5RiskPolicy {
  const maxVolumeLots = Number(raw?.maxVolumeLots ?? base.maxVolumeLots);
  const maxOpenPositions = Number(raw?.maxOpenPositions ?? base.maxOpenPositions);
  const maxDailyLoss = Number(raw?.maxDailyLoss ?? base.maxDailyLoss);
  const commandTtlSec = Number(raw?.commandTtlSec ?? base.commandTtlSec);
  const heartbeatTimeoutSec = Number(raw?.heartbeatTimeoutSec ?? base.heartbeatTimeoutSec);

  const allowedSymbolsRaw = Array.isArray(raw?.allowedSymbols)
    ? raw!.allowedSymbols
    : base.allowedSymbols;
  const allowedSymbols = Array.from(
    new Set(
      allowedSymbolsRaw
        .map((s) => String(s || '').trim().toUpperCase())
        .filter((s) => /^[A-Z0-9._* -]{1,32}$/.test(s))
        .slice(0, 40)
    )
  );

  return {
    maxVolumeLots:
      Number.isFinite(maxVolumeLots) && maxVolumeLots >= 0.01 && maxVolumeLots <= 100
        ? Number(maxVolumeLots.toFixed(2))
        : base.maxVolumeLots,
    maxOpenPositions:
      Number.isFinite(maxOpenPositions) && maxOpenPositions >= 1 && maxOpenPositions <= 100
        ? Math.round(maxOpenPositions)
        : base.maxOpenPositions,
    maxDailyLoss:
      Number.isFinite(maxDailyLoss) && maxDailyLoss >= 0 && maxDailyLoss <= 1_000_000
        ? Number(maxDailyLoss.toFixed(2))
        : base.maxDailyLoss,
    requireStopLoss:
      typeof raw?.requireStopLoss === 'boolean' ? raw.requireStopLoss : base.requireStopLoss,
    allowedSymbols,
    commandTtlSec:
      Number.isFinite(commandTtlSec) && commandTtlSec >= 10 && commandTtlSec <= 600
        ? Math.round(commandTtlSec)
        : base.commandTtlSec,
    heartbeatTimeoutSec:
      Number.isFinite(heartbeatTimeoutSec) &&
      heartbeatTimeoutSec >= 10 &&
      heartbeatTimeoutSec <= 300
        ? Math.round(heartbeatTimeoutSec)
        : base.heartbeatTimeoutSec,
  };
}

export function isSymbolAllowedByPolicy(
  symbol: string,
  allowedSymbols: string[],
  suffix = ''
): boolean {
  if (!allowedSymbols || allowedSymbols.length === 0) return true;
  const upperSym = symbol.trim().toUpperCase();
  const cleanSuffix = suffix.trim().toUpperCase();
  const strippedSym =
    cleanSuffix && upperSym.endsWith(cleanSuffix)
      ? upperSym.slice(0, -cleanSuffix.length)
      : upperSym;

  return allowedSymbols.some((ruleRaw) => {
    const rule = ruleRaw.trim().toUpperCase();
    if (!rule) return false;
    if (rule === '*') return true;
    if (rule.endsWith('*')) {
      const prefix = rule.slice(0, -1);
      return upperSym.startsWith(prefix) || strippedSym.startsWith(prefix);
    }
    return upperSym === rule || strippedSym === rule;
  });
}

export interface RiskValidationResult {
  ok: boolean;
  reason?: string;
}

export function validateCommandAgainstPolicy(params: {
  account: StoredMt5Account;
  openPositions: Mt5Position[];
  command: Pick<
    Mt5Command,
    'action' | 'symbol' | 'volume' | 'price' | 'stopLoss' | 'takeProfit' | 'positionId' | 'orderId' | 'executionMode' | 'expiresAt'
  >;
  now?: number;
  allowWhileOfflineQueueing?: boolean;
}): RiskValidationResult {
  const { account, openPositions, command, now = Date.now(), allowWhileOfflineQueueing = false } =
    params;
  const policy = account.riskPolicy;

  if (account.emergencyStop) {
    return { ok: false, reason: 'Emergency stop is active. Resume trading before sending orders.' };
  }

  const conn = computeEffectiveConnectionStatus(account, now);
  if (conn === 'revoked') {
    return { ok: false, reason: 'Device token has been revoked. Re-pair MT5 before executing.' };
  }
  if (!allowWhileOfflineQueueing && conn !== 'connected') {
    return {
      ok: false,
      reason: `MT5 terminal connection is ${conn}. Disconnect protection blocked execution.`,
    };
  }
  if (conn === 'disconnected' || conn === 'stale') {
    return {
      ok: false,
      reason: `MT5 terminal heartbeat is ${conn}. Verify TRADIX_EA.mq5 is running on MT5.`,
    };
  }

  if (command.expiresAt <= now) {
    return { ok: false, reason: 'Command has expired.' };
  }

  if (command.executionMode === 'AUTOMATED') {
    if (!account.automatedOptIn || account.executionMode !== 'AUTOMATED') {
      return {
        ok: false,
        reason: 'Automated execution is disabled. Enable explicit opt-in first.',
      };
    }
  }

  if (!ALLOWED_MT5_ACTIONS.has(command.action)) {
    return { ok: false, reason: 'Unsupported trade action.' };
  }

  if (command.action === 'CLOSE_POSITION' || command.action === 'MODIFY_POSITION') {
    if (!command.positionId || !/^[A-Za-z0-9_-]{1,64}$/.test(command.positionId)) {
      return { ok: false, reason: 'Valid positionId is required.' };
    }
    return { ok: true };
  }

  if (command.action === 'CANCEL_ORDER') {
    if (!command.orderId || !/^[A-Za-z0-9_-]{1,64}$/.test(command.orderId)) {
      return { ok: false, reason: 'Valid orderId is required.' };
    }
    return { ok: true };
  }

  // Opening market or pending order checks
  if (!command.symbol) {
    return { ok: false, reason: 'Trading symbol is required.' };
  }
  if (!isSymbolAllowedByPolicy(command.symbol, policy.allowedSymbols, account.symbolSuffix)) {
    return {
      ok: false,
      reason: `Symbol ${command.symbol} is restricted by your allowed-symbols risk policy.`,
    };
  }

  const volume = Number(command.volume ?? 0);
  if (!Number.isFinite(volume) || volume < 0.01 || volume > 1000) {
    return { ok: false, reason: 'Volume must be between 0.01 and 1000 lots.' };
  }
  if (volume > policy.maxVolumeLots) {
    return {
      ok: false,
      reason: `Requested ${volume.toFixed(2)} lots exceeds max volume limit of ${policy.maxVolumeLots.toFixed(2)} lots.`,
    };
  }

  if (command.action !== 'BUY' && command.action !== 'SELL') {
    const triggerPrice = Number(command.price ?? 0);
    if (!Number.isFinite(triggerPrice) || triggerPrice <= 0) {
      return { ok: false, reason: 'Pending orders require a positive trigger price.' };
    }
  }

  if (policy.requireStopLoss && (!command.stopLoss || command.stopLoss <= 0)) {
    return {
      ok: false,
      reason: 'Risk policy requires a Stop Loss on all opening orders.',
    };
  }

  if (openPositions.length >= policy.maxOpenPositions) {
    return {
      ok: false,
      reason: `Maximum open positions limit (${policy.maxOpenPositions}) reached.`,
    };
  }

  const today = getUtcDateKey(now);
  const dailyLoss = account.dailyLossDate === today ? account.dailyLossUsed : 0;
  if (policy.maxDailyLoss > 0 && dailyLoss >= policy.maxDailyLoss) {
    return {
      ok: false,
      reason: `Maximum daily realized loss ($${policy.maxDailyLoss.toFixed(2)}) reached.`,
    };
  }

  return { ok: true };
}

export function resolveExecutionModeForRequest(
  requested: Mt5ExecutionMode | undefined,
  account: StoredMt5Account
): Mt5ExecutionMode {
  if (requested === 'AUTOMATED') {
    return 'AUTOMATED';
  }
  if (requested === 'MANUAL') {
    return 'MANUAL';
  }
  return account.executionMode === 'AUTOMATED' && account.automatedOptIn
    ? 'AUTOMATED'
    : 'MANUAL';
}
