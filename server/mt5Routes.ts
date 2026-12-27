import crypto from 'node:crypto';
import express from 'express';
import {
  DEFAULT_MT5_RISK_POLICY,
  type Mt5Command,
  type Mt5ExecutionMode,
  type Mt5ExecutionRecord,
  type Mt5Position,
  type Mt5TradeAction,
} from '../src/types/mt5.ts';
import {
  constantTimeHashEquals,
  createRateLimiter,
  extractBearerToken,
  extractDeviceToken,
  generateDeviceToken,
  generatePairingCode,
  hashSecretToken,
  maskMt5Login,
  normalizePairingCode,
  sanitizeId,
  verifyFirebaseIdToken,
  type FirebaseTokenVerifier,
  type VerifiedFirebaseUser,
} from './mt5Auth.ts';
import {
  ALLOWED_MT5_ACTIONS,
  resolveExecutionModeForRequest,
  sanitizeMt5Symbol,
  sanitizeRiskPolicy,
  sanitizeSymbolSuffix,
  validateCommandAgainstPolicy,
} from './mt5Risk.ts';
import {
  computeEffectiveConnectionStatus,
  getUtcDateKey,
  Mt5StateStore,
  toPublicMt5Account,
  type Mt5PersistedState,
  type StoredMt5Account,
} from './mt5Store.ts';

export interface Mt5RouterOptions {
  store?: Mt5StateStore;
  verifyUserToken?: FirebaseTokenVerifier;
  disableRateLimit?: boolean;
}

function findAccountByDeviceToken(
  state: Mt5PersistedState,
  rawToken: string
): StoredMt5Account | null {
  const candidateHash = hashSecretToken(rawToken);
  for (const acc of Object.values(state.accounts)) {
    if (constantTimeHashEquals(acc.tokenHash, candidateHash)) {
      return acc;
    }
  }
  return null;
}

function findOwnedAccount(
  state: Mt5PersistedState,
  ownerId: string,
  requestedAccountId?: string
): StoredMt5Account | null {
  if (requestedAccountId) {
    const acc = state.accounts[requestedAccountId];
    if (acc && acc.ownerId === ownerId) return acc;
    return null;
  }
  const owned = Object.values(state.accounts)
    .filter((a) => a.ownerId === ownerId)
    .sort((a, b) => {
      const aActive = a.connectionStatus !== 'revoked' ? 1 : 0;
      const bActive = b.connectionStatus !== 'revoked' ? 1 : 0;
      if (aActive !== bActive) return bActive - aActive;
      return (b.lastHeartbeatAt || b.pairedAt) - (a.lastHeartbeatAt || a.pairedAt);
    });
  return owned[0] || null;
}

function sanitizeIncomingPositions(rawList: unknown): Mt5Position[] {
  if (!Array.isArray(rawList)) return [];
  const out: Mt5Position[] = [];
  for (const item of rawList.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const symbol = String(raw.symbol ?? '').trim().toUpperCase().slice(0, 32);
    const ticket = String(raw.ticket ?? raw.id ?? '').trim().slice(0, 64);
    if (!symbol || !ticket) continue;
    const sideRaw = String(raw.side ?? raw.type ?? '').toLowerCase();
    const side: 'buy' | 'sell' =
      sideRaw.includes('sell') || sideRaw === '1' ? 'sell' : 'buy';
    const volume = Number(raw.volume ?? 0);
    const openPrice = Number(raw.openPrice ?? 0);
    const currentPrice = Number(raw.currentPrice ?? openPrice);
    if (!Number.isFinite(volume) || volume <= 0) continue;

    out.push({
      id: ticket,
      ticket,
      symbol,
      side,
      volume: Number(volume.toFixed(4)),
      openPrice: Number.isFinite(openPrice) ? openPrice : 0,
      currentPrice: Number.isFinite(currentPrice) ? currentPrice : 0,
      stopLoss: Number(raw.stopLoss) > 0 ? Number(raw.stopLoss) : undefined,
      takeProfit: Number(raw.takeProfit) > 0 ? Number(raw.takeProfit) : undefined,
      profit: Number.isFinite(Number(raw.profit)) ? Number(raw.profit) : 0,
      swap: Number.isFinite(Number(raw.swap)) ? Number(raw.swap) : 0,
      commission: Number.isFinite(Number(raw.commission)) ? Number(raw.commission) : 0,
      magic: Number.isFinite(Number(raw.magic)) ? Number(raw.magic) : undefined,
      openTime:
        typeof raw.openTime === 'string' && raw.openTime
          ? raw.openTime.slice(0, 40)
          : new Date().toISOString(),
      comment: typeof raw.comment === 'string' ? raw.comment.slice(0, 64) : undefined,
    });
  }
  return out;
}

export function createMt5Router(options: Mt5RouterOptions = {}): express.Router {
  const store = options.store ?? new Mt5StateStore();
  const verifyUserToken = options.verifyUserToken ?? verifyFirebaseIdToken;
  const router = express.Router();

  router.use(express.json({ limit: '64kb' }));

  const noopLimiter: express.RequestHandler = (_req, _res, next) => next();
  const authRateLimit = options.disableRateLimit
    ? noopLimiter
    : createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: 'mt5-auth' });
  const eaRateLimit = options.disableRateLimit
    ? noopLimiter
    : createRateLimiter({ windowMs: 60_000, max: 240, keyPrefix: 'mt5-ea' });
  const tradeRateLimit = options.disableRateLimit
    ? noopLimiter
    : createRateLimiter({ windowMs: 60_000, max: 60, keyPrefix: 'mt5-trade' });

  async function requireVerifiedUser(
    req: express.Request,
    res: express.Response
  ): Promise<VerifiedFirebaseUser | null> {
    const bearer = extractBearerToken(req);
    if (!bearer || bearer.startsWith('tdx_')) {
      res.status(401).json({ error: 'Authentication required. Sign in with Google to access MT5.' });
      return null;
    }
    const user = await verifyUserToken(bearer);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired authentication session.' });
      return null;
    }
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Verified email required for MT5 trading controls.' });
      return null;
    }
    return user;
  }

  // Generate single-use device pairing code for authenticated TRADIX user
  router.post('/pairing-code', authRateLimit, async (req, res) => {
    const user = await requireVerifiedUser(req, res);
    if (!user) return;

    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const symbolSuffix = sanitizeSymbolSuffix(body.symbolSuffix);
      const requestedAccountId = body.accountId ? sanitizeId(body.accountId, 64) : null;

      const result = await store.mutate((state) => {
        const now = Date.now();
        let targetAccountId = requestedAccountId || `mt5_${crypto.randomBytes(6).toString('hex')}`;

        if (requestedAccountId) {
          const existing = state.accounts[requestedAccountId];
          if (existing && existing.ownerId !== user.uid) {
            throw new Error('ACCOUNT_FORBIDDEN');
          }
        } else {
          // Reuse most recent non-revoked account ID if user already has one, or mint fresh one
          const owned = findOwnedAccount(state, user.uid);
          if (owned && body.createNew !== true) {
            targetAccountId = owned.accountId;
          }
        }

        // Invalidate previous unused tickets for this owner + account
        state.pairingTickets = state.pairingTickets.filter(
          (t) => !(t.ownerId === user.uid && t.accountId === targetAccountId)
        );

        const pairingCode = generatePairingCode();
        const normalizedCode = normalizePairingCode(pairingCode);
        const expiresAt = now + 10 * 60 * 1000;

        state.pairingTickets.push({
          id: `pair_${crypto.randomBytes(6).toString('hex')}`,
          ownerId: user.uid,
          accountId: targetAccountId,
          codeHash: hashSecretToken(normalizedCode),
          symbolSuffix,
          createdAt: now,
          expiresAt,
        });

        store.appendAudit(state, {
          accountId: targetAccountId,
          ownerId: user.uid,
          actor: 'user',
          event: 'pairing_code_generated',
          detail: `Generated 10-minute single-use MT5 pairing code for account ${targetAccountId}`,
        });

        return { pairingCode, accountId: targetAccountId, expiresAt, symbolSuffix };
      });

      const host = req.get('host') || '';
      const proto = req.headers['x-forwarded-proto'] === 'https' || req.secure ? 'https' : req.protocol || 'https';
      const endpointUrl = host ? `${proto}://${host}/mt5` : '/mt5';

      res.json({
        ...result,
        endpointUrl,
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'ACCOUNT_FORBIDDEN') {
        res.status(403).json({ error: 'You do not own the requested MT5 account.' });
        return;
      }
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to generate pairing code.',
      });
    }
  });

  // POST /mt5/pair — Called by customer TRADIX_EA.mq5 with single-use pairingCode
  router.post('/pair', authRateLimit, async (req, res) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const rawCode = String(body.pairingCode ?? '');
      const normalized = normalizePairingCode(rawCode);
      if (normalized.length < 6 || normalized.length > 32) {
        res.status(400).json({ error: 'Valid pairingCode is required.' });
        return;
      }

      const deviceId = sanitizeId(body.deviceId || `mt5-win-${crypto.randomBytes(4).toString('hex')}`, 64);
      if (!deviceId) {
        res.status(400).json({ error: 'Invalid deviceId format.' });
        return;
      }

      const brokerName = String(body.broker || body.brokerName || 'MT5 Broker')
        .trim()
        .slice(0, 80) || 'MT5 Broker';
      const serverName = String(body.server || body.serverName || '')
        .trim()
        .slice(0, 80);
      const maskedLogin = maskMt5Login(body.login);
      const currency = String(body.currency || 'USD').trim().toUpperCase().slice(0, 12) || 'USD';
      const leverage = Math.max(1, Math.min(5000, Number(body.leverage || 100) || 100));
      const balance = Number.isFinite(Number(body.balance)) ? Number(body.balance) : 0;
      const equity = Number.isFinite(Number(body.equity)) ? Number(body.equity) : balance;
      const margin = Number.isFinite(Number(body.margin)) ? Number(body.margin) : 0;
      const freeMargin = Number.isFinite(Number(body.freeMargin))
        ? Number(body.freeMargin)
        : Math.max(0, equity - margin);
      const isDemo = body.isDemo !== false;
      const tradeAllowed = body.tradeAllowed !== false;
      const eaVersion = String(body.eaVersion || '1.0.0').trim().slice(0, 24);

      const candidateCodeHash = hashSecretToken(normalized);

      const outcome = await store.mutate((state) => {
        const now = Date.now();
        const ticket = state.pairingTickets.find(
          (t) =>
            !t.usedAt &&
            t.expiresAt > now &&
            constantTimeHashEquals(t.codeHash, candidateCodeHash)
        );
        if (!ticket) {
          return null;
        }

        ticket.usedAt = now;
        const { rawToken, tokenPrefix, tokenHash } = generateDeviceToken();
        const existing = state.accounts[ticket.accountId];
        const today = getUtcDateKey(now);

        const nextAccount: StoredMt5Account = {
          accountId: ticket.accountId,
          ownerId: ticket.ownerId,
          deviceId,
          maskedLogin,
          brokerName,
          serverName,
          currency,
          leverage,
          balance,
          equity,
          margin,
          freeMargin,
          marginLevel: margin > 0 ? Number(((equity / margin) * 100).toFixed(2)) : undefined,
          isDemo,
          tradeAllowed,
          eaVersion,
          platform: 'mt5',
          connectionStatus: 'connected',
          // Safe defaults: automated mode stays OFF by default
          executionMode: existing?.executionMode === 'AUTOMATED' && existing?.automatedOptIn ? 'AUTOMATED' : 'MANUAL',
          automatedOptIn: Boolean(existing?.automatedOptIn),
          emergencyStop: Boolean(existing?.emergencyStop),
          emergencyCloseAuthorized: Boolean(existing?.emergencyCloseAuthorized),
          symbolSuffix: ticket.symbolSuffix || existing?.symbolSuffix || '',
          dailyLossDate: existing?.dailyLossDate === today ? today : today,
          dailyLossUsed: existing?.dailyLossDate === today ? existing.dailyLossUsed : 0,
          pairedAt: existing?.pairedAt || now,
          lastHeartbeatAt: now,
          tokenVersion: (existing?.tokenVersion || 0) + 1,
          tokenPrefix,
          tokenHash,
          userDisconnected: false,
          riskPolicy: existing?.riskPolicy || { ...DEFAULT_MT5_RISK_POLICY },
        };

        state.accounts[ticket.accountId] = nextAccount;

        store.appendAudit(state, {
          accountId: ticket.accountId,
          ownerId: ticket.ownerId,
          actor: 'ea',
          event: 'device_paired',
          detail: `Paired MT5 terminal (${brokerName}${serverName ? ` · ${serverName}` : ''} · ${maskedLogin} · ${isDemo ? 'DEMO' : 'LIVE'})`,
        });

        return {
          accountId: ticket.accountId,
          deviceToken: rawToken,
          tokenVersion: nextAccount.tokenVersion,
          account: toPublicMt5Account(nextAccount, now),
          pollIntervalSec: 2,
          heartbeatIntervalSec: 5,
        };
      });

      if (!outcome) {
        res.status(401).json({ error: 'Invalid, used, or expired pairing code.' });
        return;
      }

      res.json({ ok: true, ...outcome });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to pair MT5 device.',
      });
    }
  });

  // POST /mt5/heartbeat — EA heartbeat updating balance, equity, margin & connection freshness
  router.post('/heartbeat', eaRateLimit, async (req, res) => {
    const rawToken = extractDeviceToken(req);
    if (!rawToken) {
      res.status(401).json({ error: 'Missing X-Device-Token header.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const outcome = await store.mutate((state) => {
      const account = findAccountByDeviceToken(state, rawToken);
      if (!account) return { status: 401 as const, error: 'Invalid device token.' };
      if (account.connectionStatus === 'revoked') {
        return { status: 401 as const, error: 'Device token has been revoked. Re-pair MT5 terminal.' };
      }
      if (account.connectionStatus === 'disconnected' && account.userDisconnected) {
        return {
          status: 409 as const,
          error: 'Account disconnected by user. Generate a new pairing code to reconnect.',
        };
      }
      const wasEaShutdown = account.connectionStatus === 'disconnected' && !account.userDisconnected;

      const now = Date.now();
      const today = getUtcDateKey(now);
      if (account.dailyLossDate !== today) {
        account.dailyLossDate = today;
        account.dailyLossUsed = 0;
      }

      if (typeof body.broker === 'string' && body.broker.trim()) {
        account.brokerName = body.broker.trim().slice(0, 80);
      }
      if (typeof body.server === 'string' && body.server.trim()) {
        account.serverName = body.server.trim().slice(0, 80);
      }
      if (body.login !== undefined) {
        account.maskedLogin = maskMt5Login(body.login);
      }
      if (typeof body.currency === 'string' && body.currency.trim()) {
        account.currency = body.currency.trim().toUpperCase().slice(0, 12);
      }
      if (Number.isFinite(Number(body.leverage)) && Number(body.leverage) > 0) {
        account.leverage = Number(body.leverage);
      }
      if (Number.isFinite(Number(body.balance))) account.balance = Number(body.balance);
      if (Number.isFinite(Number(body.equity))) account.equity = Number(body.equity);
      if (Number.isFinite(Number(body.margin))) account.margin = Number(body.margin);
      if (Number.isFinite(Number(body.freeMargin))) {
        account.freeMargin = Number(body.freeMargin);
      } else {
        account.freeMargin = Math.max(0, account.equity - account.margin);
      }
      account.marginLevel =
        account.margin > 0
          ? Number(((account.equity / account.margin) * 100).toFixed(2))
          : undefined;
      if (typeof body.tradeAllowed === 'boolean') account.tradeAllowed = body.tradeAllowed;
      if (typeof body.isDemo === 'boolean') account.isDemo = body.isDemo;
      if (typeof body.eaVersion === 'string' && body.eaVersion.trim()) {
        account.eaVersion = body.eaVersion.trim().slice(0, 24);
      }

      const wasStale = computeEffectiveConnectionStatus(account, now) === 'stale';
      account.lastHeartbeatAt = now;
      account.connectionStatus = 'connected';
      account.userDisconnected = false;

      if (wasEaShutdown) {
        store.appendAudit(state, {
          accountId: account.accountId,
          ownerId: account.ownerId,
          actor: 'ea',
          event: 'ea_reconnected',
          detail: 'MT5 EA reconnected automatically after terminal restart.',
        });
      } else if (wasStale) {
        store.appendAudit(state, {
          accountId: account.accountId,
          ownerId: account.ownerId,
          actor: 'ea',
          event: 'connection_restored',
          detail: 'MT5 EA heartbeat restored after stale interval',
        });
      }

      return {
        status: 200 as const,
        payload: {
          ok: true,
          accountId: account.accountId,
          emergencyStop: account.emergencyStop,
          executionMode: account.executionMode,
          automatedOptIn: account.automatedOptIn,
          riskPolicy: account.riskPolicy,
          serverTime: now,
        },
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.payload);
  });

  // GET /mt5/commands — EA retrieves validated queued commands (never sends expired or unauthorized commands)
  router.get('/commands', eaRateLimit, async (req, res) => {
    const rawToken = extractDeviceToken(req);
    if (!rawToken) {
      res.status(401).json({ error: 'Missing X-Device-Token header.' });
      return;
    }

    const outcome = await store.mutate((state) => {
      const account = findAccountByDeviceToken(state, rawToken);
      if (!account) return { status: 401 as const, error: 'Invalid device token.' };
      if (account.connectionStatus === 'revoked') {
        return { status: 401 as const, error: 'Device token revoked.' };
      }
      if (account.connectionStatus === 'disconnected') {
        return {
          status: 409 as const,
          error: account.userDisconnected ? 'Account disconnected by user.' : 'Account offline. Send heartbeat to resume.',
        };
      }

      const now = Date.now();
      // Refresh heartbeat freshness on active poll only if previously connected
      if (account.lastHeartbeatAt === 0) account.lastHeartbeatAt = now;

      const allCommands = state.commandsByAccount[account.accountId] || [];
      const openPositions = state.positionsByAccount[account.accountId] || [];

      if (account.emergencyStop) {
        return {
          status: 200 as const,
          payload: {
            ok: true,
            accountId: account.accountId,
            emergencyStop: true,
            commands: [] as Mt5Command[],
            serverTime: now,
          },
        };
      }

      const dispatchable: Mt5Command[] = [];
      for (const cmd of allCommands) {
        if (cmd.status !== 'queued') continue;
        if (cmd.expiresAt <= now) {
          cmd.status = 'expired';
          cmd.errorMessage = 'Command expired prior to EA pickup.';
          continue;
        }
        const check = validateCommandAgainstPolicy({
          account,
          openPositions,
          command: cmd,
          now,
        });
        if (!check.ok) {
          cmd.status = 'rejected';
          cmd.errorMessage = check.reason;
          store.appendAudit(state, {
            accountId: account.accountId,
            ownerId: account.ownerId,
            actor: 'system',
            event: 'command_risk_blocked',
            detail: `Blocked ${cmd.action} ${cmd.symbol || cmd.positionId || ''}: ${check.reason}`,
          });
          continue;
        }
        dispatchable.push(cmd);
      }

      return {
        status: 200 as const,
        payload: {
          ok: true,
          accountId: account.accountId,
          emergencyStop: account.emergencyStop,
          executionMode: account.executionMode,
          commands: dispatchable,
          serverTime: now,
        },
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.payload);
  });

  // POST /mt5/commands — Authenticated user submits Manual signal or Automated order
  router.post('/commands', tradeRateLimit, async (req, res) => {
    const user = await requireVerifiedUser(req, res);
    if (!user) return;

    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const action = String(body.action || '').trim() as Mt5TradeAction;
      if (!ALLOWED_MT5_ACTIONS.has(action)) {
        res.status(400).json({ error: 'Unsupported MT5 trade action.' });
        return;
      }

      const requestedAccountId = body.accountId ? sanitizeId(body.accountId, 64) : undefined;
      const requestedMode =
        body.executionMode === 'AUTOMATED'
          ? 'AUTOMATED'
          : body.executionMode === 'MANUAL'
            ? 'MANUAL'
            : undefined;
      const approveNow = body.approveNow === true;

      let symbol: string | undefined;
      if (action !== 'CLOSE_POSITION' && action !== 'MODIFY_POSITION' && action !== 'CANCEL_ORDER') {
        symbol = sanitizeMt5Symbol(body.symbol);
      } else if (body.symbol) {
        symbol = sanitizeMt5Symbol(body.symbol);
      }

      const volume = body.volume !== undefined ? Number(body.volume) : undefined;
      const price = body.price !== undefined && Number(body.price) > 0 ? Number(body.price) : undefined;
      const stopLoss =
        body.stopLoss !== undefined && body.stopLoss !== null && Number(body.stopLoss) > 0
          ? Number(body.stopLoss)
          : undefined;
      const takeProfit =
        body.takeProfit !== undefined && body.takeProfit !== null && Number(body.takeProfit) > 0
          ? Number(body.takeProfit)
          : undefined;
      const positionId = body.positionId ? sanitizeId(body.positionId, 64) || undefined : undefined;
      const orderId = body.orderId ? sanitizeId(body.orderId, 64) || undefined : undefined;
      const comment = typeof body.comment === 'string' ? body.comment.trim().slice(0, 48) : 'TRADIX';
      const idempotencyKey =
        typeof body.idempotencyKey === 'string' && /^[A-Za-z0-9_.:-]{6,96}$/.test(body.idempotencyKey.trim())
          ? body.idempotencyKey.trim()
          : `idem_${crypto.randomBytes(8).toString('hex')}`;

      const outcome = await store.mutate((state) => {
        const account = findOwnedAccount(state, user.uid, requestedAccountId || undefined);
        if (!account) {
          return { status: 404 as const, error: 'No paired MT5 account found for this user.' };
        }

        const existingList = state.commandsByAccount[account.accountId] || [];
        const duplicate = existingList.find((c) => c.idempotencyKey === idempotencyKey);
        if (duplicate) {
          return {
            status: 200 as const,
            payload: { ok: true, idempotent: true, command: duplicate },
          };
        }

        const now = Date.now();
        const executionMode = resolveExecutionModeForRequest(requestedMode, account);
        const expiresAt = now + (account.riskPolicy.commandTtlSec || 60) * 1000;
        const openPositions = state.positionsByAccount[account.accountId] || [];

        // Validate against risk policy and mode rules before accepting
        const policyCheck = validateCommandAgainstPolicy({
          account,
          openPositions,
          command: {
            action,
            symbol,
            volume,
            price,
            stopLoss,
            takeProfit,
            positionId,
            orderId,
            executionMode,
            expiresAt,
          },
          now,
        });

        if (!policyCheck.ok) {
          return { status: 400 as const, error: policyCheck.reason || 'Risk check failed.' };
        }

        const shouldQueueImmediately =
          executionMode === 'AUTOMATED' || (executionMode === 'MANUAL' && approveNow);

        const command: Mt5Command = {
          commandId: `cmd_${crypto.randomBytes(8).toString('hex')}`,
          accountId: account.accountId,
          ownerId: user.uid,
          action,
          symbol,
          volume,
          price,
          stopLoss,
          takeProfit,
          positionId,
          orderId,
          comment,
          executionMode,
          status: shouldQueueImmediately ? 'queued' : 'pending_approval',
          idempotencyKey,
          createdAt: now,
          expiresAt,
          approvedAt: shouldQueueImmediately ? now : undefined,
          riskChecksPassed: true,
        };

        existingList.push(command);
        state.commandsByAccount[account.accountId] = existingList;

        store.appendAudit(state, {
          accountId: account.accountId,
          ownerId: user.uid,
          actor: 'user',
          event: shouldQueueImmediately ? 'command_queued' : 'manual_signal_created',
          detail: `${executionMode} ${action} ${symbol || positionId || orderId || ''} ${volume ? `${volume} lots` : ''} (${command.status})`,
        });

        return {
          status: 201 as const,
          payload: { ok: true, idempotent: false, command },
        };
      });

      if (outcome.status >= 400) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.status(outcome.status).json(outcome.payload);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid command payload.',
      });
    }
  });

  // Approve a pending MANUAL signal -> queues it for TRADIX_EA.mq5 pickup
  router.post('/commands/:commandId/approve', tradeRateLimit, async (req, res) => {
    const user = await requireVerifiedUser(req, res);
    if (!user) return;

    const commandId = sanitizeId(req.params.commandId, 64);
    if (!commandId) {
      res.status(400).json({ error: 'Invalid commandId.' });
      return;
    }

    const outcome = await store.mutate((state) => {
      const now = Date.now();
      for (const acc of Object.values(state.accounts)) {
        if (acc.ownerId !== user.uid) continue;
        const cmds = state.commandsByAccount[acc.accountId] || [];
        const cmd = cmds.find((c) => c.commandId === commandId);
        if (!cmd) continue;

        if (cmd.status !== 'pending_approval') {
          return {
            status: 409 as const,
            error: `Command cannot be approved in "${cmd.status}" state.`,
          };
        }

        // Refresh TTL from approval moment so manual review time doesn't prematurely expire execution
        const freshExpiresAt = now + (acc.riskPolicy.commandTtlSec || 60) * 1000;
        const openPositions = state.positionsByAccount[acc.accountId] || [];
        const riskCheck = validateCommandAgainstPolicy({
          account: acc,
          openPositions,
          command: { ...cmd, expiresAt: freshExpiresAt },
          now,
        });
        if (!riskCheck.ok) {
          return { status: 400 as const, error: riskCheck.reason || 'Risk check failed.' };
        }

        cmd.expiresAt = freshExpiresAt;
        cmd.approvedAt = now;
        cmd.status = 'queued';
        store.appendAudit(state, {
          accountId: acc.accountId,
          ownerId: user.uid,
          actor: 'user',
          event: 'manual_signal_approved',
          detail: `Approved manual signal ${cmd.action} ${cmd.symbol || cmd.positionId || ''} (${cmd.commandId})`,
        });

        return { status: 200 as const, payload: { ok: true, command: cmd } };
      }
      return { status: 404 as const, error: 'Command not found.' };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.payload);
  });

  // Reject/cancel a pending or queued command
  router.post('/commands/:commandId/reject', tradeRateLimit, async (req, res) => {
    const user = await requireVerifiedUser(req, res);
    if (!user) return;

    const commandId = sanitizeId(req.params.commandId, 64);
    if (!commandId) {
      res.status(400).json({ error: 'Invalid commandId.' });
      return;
    }

    const outcome = await store.mutate((state) => {
      for (const acc of Object.values(state.accounts)) {
        if (acc.ownerId !== user.uid) continue;
        const cmds = state.commandsByAccount[acc.accountId] || [];
        const cmd = cmds.find((c) => c.commandId === commandId);
        if (!cmd) continue;

        if (cmd.status !== 'pending_approval' && cmd.status !== 'queued') {
          return {
            status: 409 as const,
            error: `Command already in terminal state "${cmd.status}".`,
          };
        }

        cmd.status = 'cancelled';
        cmd.errorMessage = 'Rejected by customer.';
        store.appendAudit(state, {
          accountId: acc.accountId,
          ownerId: user.uid,
          actor: 'user',
          event: 'command_cancelled',
          detail: `Cancelled command ${cmd.commandId} (${cmd.action} ${cmd.symbol || ''})`,
        });

        return { status: 200 as const, payload: { ok: true, command: cmd } };
      }
      return { status: 404 as const, error: 'Command not found.' };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.payload);
  });

  // POST /mt5/commands/ack — EA acknowledges receipt/validation idempotently
  router.post('/commands/ack', eaRateLimit, async (req, res) => {
    const rawToken = extractDeviceToken(req);
    if (!rawToken) {
      res.status(401).json({ error: 'Missing X-Device-Token header.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const commandId = sanitizeId(body.commandId, 64);
    if (!commandId) {
      res.status(400).json({ error: 'Valid commandId is required.' });
      return;
    }

    const accepted = body.accepted !== false;
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 200) : undefined;

    const outcome = await store.mutate((state) => {
      const account = findAccountByDeviceToken(state, rawToken);
      if (!account || account.connectionStatus === 'revoked') {
        return { status: 401 as const, error: 'Invalid or revoked device token.' };
      }

      const cmds = state.commandsByAccount[account.accountId] || [];
      const cmd = cmds.find((c) => c.commandId === commandId);
      if (!cmd) {
        return { status: 404 as const, error: 'Command not found for this MT5 account.' };
      }

      // Idempotent guard: never downgrade executed/rejected/expired/cancelled
      if (
        cmd.status === 'acked' ||
        cmd.status === 'executed' ||
        cmd.status === 'rejected' ||
        cmd.status === 'expired' ||
        cmd.status === 'cancelled'
      ) {
        return {
          status: 200 as const,
          payload: { ok: true, idempotent: true, command: cmd },
        };
      }

      const now = Date.now();
      if (cmd.expiresAt <= now) {
        cmd.status = 'expired';
        cmd.errorMessage = 'Command expired before EA acknowledgement.';
        return {
          status: 410 as const,
          error: 'Command expired.',
        };
      }

      cmd.ackedAt = now;
      cmd.status = accepted ? 'acked' : 'rejected';
      if (!accepted && reason) {
        cmd.errorMessage = reason;
      }

      return {
        status: 200 as const,
        payload: { ok: true, idempotent: false, command: cmd },
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.payload);
  });

  // POST /mt5/executions — EA reports fill or broker rejection idempotently
  router.post('/executions', eaRateLimit, async (req, res) => {
    const rawToken = extractDeviceToken(req);
    if (!rawToken) {
      res.status(401).json({ error: 'Missing X-Device-Token header.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const commandId = sanitizeId(body.commandId, 64);
    if (!commandId) {
      res.status(400).json({ error: 'Valid commandId is required.' });
      return;
    }

    const execStatusRaw = String(body.status || '').toLowerCase();
    const execStatus: 'filled' | 'rejected' | 'failed' =
      execStatusRaw === 'filled'
        ? 'filled'
        : execStatusRaw === 'rejected'
          ? 'rejected'
          : 'failed';

    const outcome = await store.mutate((state) => {
      const account = findAccountByDeviceToken(state, rawToken);
      if (!account || account.connectionStatus === 'revoked') {
        return { status: 401 as const, error: 'Invalid or revoked device token.' };
      }

      const cmds = state.commandsByAccount[account.accountId] || [];
      const cmd = cmds.find((c) => c.commandId === commandId);
      if (!cmd) {
        return { status: 404 as const, error: 'Referenced commandId not found for this account.' };
      }

      const execList = state.executionsByAccount[account.accountId] || [];
      const existingExec = execList.find((e) => e.commandId === commandId);
      if (existingExec) {
        return {
          status: 200 as const,
          payload: { ok: true, idempotent: true, execution: existingExec, command: cmd },
        };
      }

      const now = Date.now();
      const realizedPnl = Number.isFinite(Number(body.realizedPnl)) ? Number(body.realizedPnl) : 0;
      const filledVolume = Number.isFinite(Number(body.filledVolume))
        ? Number(body.filledVolume)
        : execStatus === 'filled'
          ? Number(cmd.volume || 0)
          : 0;
      const fillPrice = Number.isFinite(Number(body.fillPrice)) ? Number(body.fillPrice) : 0;
      const retcode = Number.isFinite(Number(body.retcode)) ? Number(body.retcode) : 0;
      const errorMessage =
        typeof body.errorMessage === 'string' && body.errorMessage.trim()
          ? body.errorMessage.trim().slice(0, 240)
          : undefined;

      const execution: Mt5ExecutionRecord = {
        executionId: `exe_${crypto.randomBytes(8).toString('hex')}`,
        commandId: cmd.commandId,
        accountId: account.accountId,
        ownerId: account.ownerId,
        symbol: String(cmd.symbol || body.symbol || '').trim().toUpperCase().slice(0, 32),
        action: cmd.action,
        executionMode: cmd.executionMode,
        requestedVolume: Number(cmd.volume || 0),
        filledVolume,
        fillPrice,
        retcode,
        brokerOrderId: body.brokerOrderId ? String(body.brokerOrderId).slice(0, 64) : undefined,
        brokerPositionId: body.brokerPositionId ? String(body.brokerPositionId).slice(0, 64) : undefined,
        status: execStatus,
        errorMessage,
        realizedPnl,
        executedAt: now,
      };

      execList.unshift(execution);
      state.executionsByAccount[account.accountId] = execList;

      cmd.executedAt = now;
      cmd.status = execStatus === 'filled' ? 'executed' : 'rejected';
      if (errorMessage) cmd.errorMessage = errorMessage;

      // Track daily realized loss for daily risk cap
      const today = getUtcDateKey(now);
      if (account.dailyLossDate !== today) {
        account.dailyLossDate = today;
        account.dailyLossUsed = 0;
      }
      if (realizedPnl < 0) {
        account.dailyLossUsed = Number((account.dailyLossUsed + Math.abs(realizedPnl)).toFixed(2));
      }

      store.appendAudit(state, {
        accountId: account.accountId,
        ownerId: account.ownerId,
        actor: 'ea',
        event: execStatus === 'filled' ? 'order_executed' : 'order_rejected',
        detail: `${cmd.action} ${execution.symbol || cmd.positionId || ''} ${filledVolume} lots -> ${execStatus}${errorMessage ? `: ${errorMessage}` : ''}`,
      });

      return {
        status: 200 as const,
        payload: { ok: true, idempotent: false, execution, command: cmd },
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.payload);
  });

  // POST /mt5/positions — EA syncs open MT5 broker positions
  router.post('/positions', eaRateLimit, async (req, res) => {
    const rawToken = extractDeviceToken(req);
    if (!rawToken) {
      res.status(401).json({ error: 'Missing X-Device-Token header.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const positions = sanitizeIncomingPositions(body.positions);

    const outcome = await store.mutate((state) => {
      const account = findAccountByDeviceToken(state, rawToken);
      if (!account || account.connectionStatus === 'revoked') {
        return { status: 401 as const, error: 'Invalid or revoked device token.' };
      }
      if (account.connectionStatus === 'disconnected' && account.userDisconnected) {
        return { status: 409 as const, error: 'Account disconnected by user.' };
      }

      state.positionsByAccount[account.accountId] = positions;
      account.lastHeartbeatAt = Date.now();
      account.connectionStatus = 'connected';
      account.userDisconnected = false;
      return {
        status: 200 as const,
        payload: { ok: true, count: positions.length, syncedAt: account.lastHeartbeatAt },
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.payload);
  });

  // POST /mt5/disconnect — Disconnects EA or revokes device token safely
  router.post('/disconnect', authRateLimit, async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const deviceToken = extractDeviceToken(req);

    if (deviceToken) {
      const outcome = await store.mutate((state) => {
        const account = findAccountByDeviceToken(state, deviceToken);
        if (!account) return { status: 401 as const, error: 'Invalid device token.' };
        account.connectionStatus = 'disconnected';
        account.userDisconnected = false;
        const cmds = state.commandsByAccount[account.accountId] || [];
        for (const cmd of cmds) {
          if (cmd.status === 'queued' || cmd.status === 'pending_approval') {
            cmd.status = 'cancelled';
            cmd.errorMessage = 'Cancelled on EA disconnect.';
          }
        }
        store.appendAudit(state, {
          accountId: account.accountId,
          ownerId: account.ownerId,
          actor: 'ea',
          event: 'ea_disconnected',
          detail: 'TRADIX_EA.mq5 initiated safe disconnect shutdown.',
        });
        return { status: 200 as const, payload: { ok: true } };
      });
      if (outcome.status !== 200) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome.payload);
      return;
    }

    const user = await requireVerifiedUser(req, res);
    if (!user) return;
    const requestedAccountId = body.accountId ? sanitizeId(body.accountId, 64) || undefined : undefined;
    const revoke = body.revoke !== false;

    const outcome = await store.mutate((state) => {
      const account = findOwnedAccount(state, user.uid, requestedAccountId);
      if (!account) {
        return { status: 404 as const, error: 'MT5 account not found.' };
      }
      account.connectionStatus = revoke ? 'revoked' : 'disconnected';
      account.userDisconnected = true;
      if (revoke) {
        account.revokedAt = Date.now();
        account.tokenHash = crypto.randomBytes(32).toString('hex');
      }
      account.automatedOptIn = false;
      account.executionMode = 'MANUAL';

      const cmds = state.commandsByAccount[account.accountId] || [];
      for (const cmd of cmds) {
        if (cmd.status === 'queued' || cmd.status === 'pending_approval') {
          cmd.status = 'cancelled';
          cmd.errorMessage = revoke
            ? 'Cancelled when device token was revoked.'
            : 'Cancelled when user disconnected MT5.';
        }
      }

      store.appendAudit(state, {
        accountId: account.accountId,
        ownerId: user.uid,
        actor: 'user',
        event: revoke ? 'device_revoked' : 'account_disconnected',
        detail: revoke
          ? 'User disconnected account and revoked EA device token.'
          : 'User disconnected MT5 account.',
      });

      return { status: 200 as const, payload: { ok: true, revoked: revoke } };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.payload);
  });

  // POST /mt5/rotate-token — Revokes current token and generates fresh pairing code
  router.post('/rotate-token', authRateLimit, async (req, res) => {
    const user = await requireVerifiedUser(req, res);
    if (!user) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const requestedAccountId = body.accountId ? sanitizeId(body.accountId, 64) || undefined : undefined;

    const outcome = await store.mutate((state) => {
      const account = findOwnedAccount(state, user.uid, requestedAccountId);
      if (!account) {
        return { status: 404 as const, error: 'MT5 account not found.' };
      }

      const now = Date.now();
      account.connectionStatus = 'revoked';
      account.revokedAt = now;
      account.tokenHash = crypto.randomBytes(32).toString('hex');
      account.tokenVersion += 1;

      const cmds = state.commandsByAccount[account.accountId] || [];
      for (const cmd of cmds) {
        if (cmd.status === 'queued' || cmd.status === 'pending_approval') {
          cmd.status = 'cancelled';
          cmd.errorMessage = 'Cancelled during device token rotation.';
        }
      }

      state.pairingTickets = state.pairingTickets.filter(
        (t) => !(t.ownerId === user.uid && t.accountId === account.accountId)
      );

      const pairingCode = generatePairingCode();
      const expiresAt = now + 10 * 60 * 1000;
      state.pairingTickets.push({
        id: `pair_${crypto.randomBytes(6).toString('hex')}`,
        ownerId: user.uid,
        accountId: account.accountId,
        codeHash: hashSecretToken(normalizePairingCode(pairingCode)),
        symbolSuffix: account.symbolSuffix,
        createdAt: now,
        expiresAt,
      });

      store.appendAudit(state, {
        accountId: account.accountId,
        ownerId: user.uid,
        actor: 'user',
        event: 'token_rotated',
        detail: `Rotated device token (v${account.tokenVersion}); issued new pairing code.`,
      });

      return {
        status: 200 as const,
        payload: {
          ok: true,
          pairingCode,
          accountId: account.accountId,
          expiresAt,
          tokenVersion: account.tokenVersion,
        },
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.payload);
  });

  // POST /mt5/mode — Switch MANUAL vs AUTOMATED execution mode (AUTOMATED requires explicitOptIn: true)
  router.post('/mode', authRateLimit, async (req, res) => {
    const user = await requireVerifiedUser(req, res);
    if (!user) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const requestedMode: Mt5ExecutionMode = body.mode === 'AUTOMATED' ? 'AUTOMATED' : 'MANUAL';
    const explicitOptIn = body.explicitOptIn === true;
    const requestedAccountId = body.accountId ? sanitizeId(body.accountId, 64) || undefined : undefined;

    if (requestedMode === 'AUTOMATED' && !explicitOptIn) {
      res.status(400).json({
        error: 'Enabling automated trading requires explicit customer opt-in confirmation.',
      });
      return;
    }

    const outcome = await store.mutate((state) => {
      const account = findOwnedAccount(state, user.uid, requestedAccountId);
      if (!account) {
        return { status: 404 as const, error: 'MT5 account not found.' };
      }

      if (requestedMode === 'AUTOMATED' && account.emergencyStop) {
        return {
          status: 409 as const,
          error: 'Clear Emergency Stop before enabling automated execution.',
        };
      }

      account.executionMode = requestedMode;
      account.automatedOptIn = requestedMode === 'AUTOMATED' ? explicitOptIn : false;

      store.appendAudit(state, {
        accountId: account.accountId,
        ownerId: user.uid,
        actor: 'user',
        event: 'execution_mode_changed',
        detail: `Execution mode set to ${requestedMode} (automatedOptIn=${account.automatedOptIn})`,
      });

      return {
        status: 200 as const,
        payload: { ok: true, account: toPublicMt5Account(account) },
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.payload);
  });

  // POST /mt5/risk-policy — Update risk limits & symbol suffix
  router.post('/risk-policy', authRateLimit, async (req, res) => {
    const user = await requireVerifiedUser(req, res);
    if (!user) return;

    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const requestedAccountId = body.accountId ? sanitizeId(body.accountId, 64) || undefined : undefined;
      const symbolSuffix =
        body.symbolSuffix !== undefined ? sanitizeSymbolSuffix(body.symbolSuffix) : undefined;

      const outcome = await store.mutate((state) => {
        const account = findOwnedAccount(state, user.uid, requestedAccountId);
        if (!account) {
          return { status: 404 as const, error: 'MT5 account not found.' };
        }

        account.riskPolicy = sanitizeRiskPolicy(body as Record<string, unknown>, account.riskPolicy);
        if (symbolSuffix !== undefined) {
          account.symbolSuffix = symbolSuffix;
        }
        if (typeof body.emergencyCloseAuthorized === 'boolean') {
          account.emergencyCloseAuthorized = body.emergencyCloseAuthorized;
        }

        store.appendAudit(state, {
          accountId: account.accountId,
          ownerId: user.uid,
          actor: 'user',
          event: 'risk_policy_updated',
          detail: `Max ${account.riskPolicy.maxVolumeLots} lots · Max ${account.riskPolicy.maxOpenPositions} pos · Daily loss $${account.riskPolicy.maxDailyLoss} · SL req=${account.riskPolicy.requireStopLoss}`,
        });

        return {
          status: 200 as const,
          payload: { ok: true, account: toPublicMt5Account(account) },
        };
      });

      if (outcome.status !== 200) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome.payload);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid risk policy update.',
      });
    }
  });

  // POST /mt5/emergency-stop — Activate/clear emergency stop; NEVER auto-closes positions unless separately authorized
  router.post('/emergency-stop', authRateLimit, async (req, res) => {
    const user = await requireVerifiedUser(req, res);
    if (!user) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const active = body.active !== false;
    const closeExistingPositions = body.closeExistingPositions === true;
    const requestedAccountId = body.accountId ? sanitizeId(body.accountId, 64) || undefined : undefined;

    const outcome = await store.mutate((state) => {
      const account = findOwnedAccount(state, user.uid, requestedAccountId);
      if (!account) {
        return { status: 404 as const, error: 'MT5 account not found.' };
      }

      const now = Date.now();
      account.emergencyStop = active;
      let cancelledCount = 0;
      let closeCommandsQueued = 0;

      if (active) {
        account.automatedOptIn = false;
        account.executionMode = 'MANUAL';

        const cmds = state.commandsByAccount[account.accountId] || [];
        for (const cmd of cmds) {
          if (cmd.status === 'pending_approval' || cmd.status === 'queued') {
            cmd.status = 'cancelled';
            cmd.errorMessage = 'Cancelled by Emergency Stop.';
            cancelledCount += 1;
          }
        }

        // Only emit close commands if BOTH user explicitly requested AND separately pre-authorized in policy
        if (closeExistingPositions && account.emergencyCloseAuthorized) {
          const openPositions = state.positionsByAccount[account.accountId] || [];
          for (const pos of openPositions) {
            cmds.push({
              commandId: `cmd_${crypto.randomBytes(8).toString('hex')}`,
              accountId: account.accountId,
              ownerId: user.uid,
              action: 'CLOSE_POSITION',
              symbol: pos.symbol,
              positionId: pos.id,
              comment: 'TRADIX E-STOP CLOSE',
              executionMode: 'MANUAL',
              status: 'queued',
              idempotencyKey: `estop_${account.accountId}_${pos.id}_${now}`,
              createdAt: now,
              expiresAt: now + 60_000,
              approvedAt: now,
              riskChecksPassed: true,
            });
            closeCommandsQueued += 1;
          }
          state.commandsByAccount[account.accountId] = cmds;
        }
      }

      store.appendAudit(state, {
        accountId: account.accountId,
        ownerId: user.uid,
        actor: 'user',
        event: active ? 'emergency_stop_activated' : 'emergency_stop_cleared',
        detail: active
          ? `Emergency stop engaged; cancelled ${cancelledCount} pending command(s); existing broker positions ${closeCommandsQueued > 0 ? `close queued (${closeCommandsQueued})` : 'preserved untouched'}.`
          : 'Emergency stop cleared; execution remains in MANUAL mode.',
      });

      return {
        status: 200 as const,
        payload: {
          ok: true,
          emergencyStop: account.emergencyStop,
          cancelledCount,
          closeCommandsQueued,
          positionsPreserved: closeCommandsQueued === 0,
          account: toPublicMt5Account(account, now),
        },
      };
    });

    if (outcome.status !== 200) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json(outcome.payload);
  });

  // GET /mt5/account — Full account state, positions, commands, executions, and audit logs
  router.get('/account', eaRateLimit, async (req, res) => {
    const deviceToken = extractDeviceToken(req);
    if (deviceToken) {
      const outcome = await store.read((state) => {
        const account = findAccountByDeviceToken(state, deviceToken);
        if (!account || account.connectionStatus === 'revoked') {
          return { status: 401 as const, error: 'Invalid or revoked device token.' };
        }
        const now = Date.now();
        const pub = toPublicMt5Account(account, now);
        return {
          status: 200 as const,
          payload: {
            authenticated: true,
            connected: pub.connectionStatus === 'connected',
            connectionStatus: pub.connectionStatus,
            account: pub,
            positions: state.positionsByAccount[account.accountId] || [],
            serverTime: now,
          },
        };
      });
      if (outcome.status !== 200) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json(outcome.payload);
      return;
    }

    const bearer = extractBearerToken(req);
    if (!bearer) {
      res.json({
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
        serverTime: Date.now(),
      });
      return;
    }

    const user = await verifyUserToken(bearer);
    if (!user || !user.emailVerified) {
      res.status(401).json({ error: 'Invalid or unverified session token.' });
      return;
    }

    const requestedAccountId =
      typeof req.query.accountId === 'string' && req.query.accountId.trim()
        ? sanitizeId(req.query.accountId, 64) || undefined
        : undefined;

    const overview = await store.read((state) => {
      const now = Date.now();
      const ownedAccounts = Object.values(state.accounts)
        .filter((a) => a.ownerId === user.uid)
        .sort((a, b) => (b.lastHeartbeatAt || b.pairedAt) - (a.lastHeartbeatAt || a.pairedAt));

      const selected = findOwnedAccount(state, user.uid, requestedAccountId);
      const activeTicket = state.pairingTickets
        .filter((t) => t.ownerId === user.uid && !t.usedAt && t.expiresAt > now)
        .sort((a, b) => b.createdAt - a.createdAt)[0];

      if (!selected) {
        return {
          authenticated: true,
          connected: false,
          connectionStatus: 'unpaired' as const,
          account: null,
          accounts: [],
          positions: [],
          commands: [],
          executions: [],
          auditLogs: [],
          activePairing: activeTicket
            ? {
                accountId: activeTicket.accountId,
                expiresAt: activeTicket.expiresAt,
                symbolSuffix: activeTicket.symbolSuffix,
              }
            : null,
          serverTime: now,
        };
      }

      const pub = toPublicMt5Account(selected, now);
      return {
        authenticated: true,
        connected: pub.connectionStatus === 'connected',
        connectionStatus: pub.connectionStatus,
        account: pub,
        accounts: ownedAccounts.map((a) => toPublicMt5Account(a, now)),
        positions: state.positionsByAccount[selected.accountId] || [],
        commands: [...(state.commandsByAccount[selected.accountId] || [])].reverse().slice(0, 60),
        executions: (state.executionsByAccount[selected.accountId] || []).slice(0, 80),
        auditLogs: [...(state.auditLogsByAccount[selected.accountId] || [])].reverse().slice(0, 80),
        activePairing: activeTicket
          ? {
              accountId: activeTicket.accountId,
              expiresAt: activeTicket.expiresAt,
              symbolSuffix: activeTicket.symbolSuffix,
            }
          : null,
        serverTime: now,
      };
    });

    res.json(overview);
  });

  return router;
}
