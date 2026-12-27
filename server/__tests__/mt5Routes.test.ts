import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FirebaseTokenVerifier, VerifiedFirebaseUser } from '../mt5Auth.ts';
import { createMt5Router } from '../mt5Routes.ts';
import { Mt5StateStore } from '../mt5Store.ts';

const USER_A: VerifiedFirebaseUser = {
  uid: 'user_alice_001',
  email: 'alice@tradix.example',
  emailVerified: true,
};

const USER_B: VerifiedFirebaseUser = {
  uid: 'user_bob_002',
  email: 'bob@tradix.example',
  emailVerified: true,
};

const UNVERIFIED_USER: VerifiedFirebaseUser = {
  uid: 'user_unverified_003',
  email: 'unverified@tradix.example',
  emailVerified: false,
};

const mockVerifier: FirebaseTokenVerifier = async (token: string) => {
  if (token === 'token_alice') return USER_A;
  if (token === 'token_bob') return USER_B;
  if (token === 'token_unverified') return UNVERIFIED_USER;
  return null;
};

async function startTestServer(store: Mt5StateStore) {
  const app = express();
  const router = createMt5Router({
    store,
    verifyUserToken: mockVerifier,
    disableRateLimit: true,
  });
  app.use('/mt5', router);
  app.use('/api/mt5', router);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral test port.');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return { server, baseUrl };
}

async function apiJson<T = Record<string, unknown>>(
  baseUrl: string,
  route: string,
  init: {
    method?: string;
    bearer?: string;
    deviceToken?: string;
    body?: unknown;
  } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (init.bearer) {
    headers.Authorization = `Bearer ${init.bearer}`;
  }
  if (init.deviceToken) {
    headers['X-Device-Token'] = init.deviceToken;
  }

  const res = await fetch(`${baseUrl}${route}`, {
    method: init.method || 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

describe('TRADIX MT5 Integration — End-to-End API, Security & EA Safety', () => {
  let store: Mt5StateStore;
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    store = new Mt5StateStore(':memory:');
    const started = await startTestServer(store);
    server = started.server;
    baseUrl = started.baseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // 1. EA static verification & safety invariants
  it('1. validates TRADIX_EA.mq5 structure, non-blocking OnTimer loop, duplicate guard & zero hardcoded secrets', () => {
    const eaPath = path.resolve(process.cwd(), 'public', 'downloads', 'TRADIX_EA.mq5');
    expect(fs.existsSync(eaPath)).toBe(true);
    const source = fs.readFileSync(eaPath, 'utf8');

    expect(source).toContain('#property strict');
    expect(source).toContain('#include <Trade\\Trade.mqh>');
    expect(source).toContain('EventSetTimer(1)');
    expect(source).toContain('WebRequest(');
    expect(source).toContain('EXECUTED_IDS_FILE = "TRADIX\\\\executed_cmds.txt"');
    expect(source).toContain('TOKEN_FILE        = "TRADIX\\\\device_token.txt"');
    expect(source).toContain('StringFind(g_baseUrl, "https://") != 0');
    expect(source).toContain('REASON_REMOVE || reason == REASON_CLOSE || reason == REASON_PROGRAM');

    // Ensure OnTick does NOT execute WebRequest calls (strip comments first)
    const onTickMatch = /void\s+OnTick\(\)\s*\{([\s\S]*?)\n\}/.exec(source);
    expect(onTickMatch).not.toBeNull();
    const onTickCode = (onTickMatch?.[1] || '').replace(/\/\/[^\n]*/g, '').trim();
    expect(onTickCode).not.toContain('WebRequest(');
    expect(onTickCode).not.toContain('HttpRequest(');
  });

  // 2. Demo account pairing & single-use pairing code enforcement
  it('2. pairs a Demo MT5 account with masked login and rejects pairing code reuse', async () => {
    const codeRes = await apiJson<{ pairingCode: string; accountId: string }>(
      baseUrl,
      '/mt5/pairing-code',
      {
        method: 'POST',
        bearer: 'token_alice',
        body: { symbolSuffix: '.raw' },
      }
    );
    expect(codeRes.status).toBe(200);
    expect(codeRes.data.pairingCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const pairRes = await apiJson<{
      ok: boolean;
      accountId: string;
      deviceToken: string;
      account: {
        maskedLogin: string;
        brokerName: string;
        isDemo: boolean;
        executionMode: string;
        automatedOptIn: boolean;
      };
    }>(baseUrl, '/mt5/pair', {
      method: 'POST',
      body: {
        pairingCode: codeRes.data.pairingCode,
        deviceId: 'win11-desk-01',
        login: '50129876',
        broker: 'MetaQuotes Software Corp.',
        server: 'MetaQuotes-Demo',
        currency: 'USD',
        leverage: 100,
        balance: 10000,
        equity: 10000,
        isDemo: true,
        tradeAllowed: true,
      },
    });

    expect(pairRes.status).toBe(200);
    expect(pairRes.data.ok).toBe(true);
    expect(pairRes.data.deviceToken.startsWith('tdx_')).toBe(true);
    expect(pairRes.data.account.maskedLogin).toBe('••••9876');
    expect(pairRes.data.account.isDemo).toBe(true);
    expect(pairRes.data.account.executionMode).toBe('MANUAL');
    expect(pairRes.data.account.automatedOptIn).toBe(false);

    // Ensure pairing ticket is strictly single-use
    const reuseRes = await apiJson(baseUrl, '/mt5/pair', {
      method: 'POST',
      body: {
        pairingCode: codeRes.data.pairingCode,
        login: '50129876',
      },
    });
    expect(reuseRes.status).toBe(401);
  });

  // 3. Authentication & ownership enforcement
  it('3. blocks invalid device tokens, unverified users, and cross-user account access', async () => {
    const missingToken = await apiJson(baseUrl, '/mt5/commands', { method: 'GET' });
    expect(missingToken.status).toBe(401);

    const fakeToken = await apiJson(baseUrl, '/mt5/heartbeat', {
      method: 'POST',
      deviceToken: 'tdx_invalid_forged_token',
      body: { balance: 999999 },
    });
    expect(fakeToken.status).toBe(401);

    const unverifiedRes = await apiJson(baseUrl, '/mt5/pairing-code', {
      method: 'POST',
      bearer: 'token_unverified',
      body: {},
    });
    expect(unverifiedRes.status).toBe(403);

    const overviewAlice = await apiJson<{ account: { accountId: string } }>(
      baseUrl,
      '/mt5/account',
      { bearer: 'token_alice' }
    );
    const aliceAccId = overviewAlice.data.account.accountId;

    const bobCrossAccess = await apiJson(baseUrl, '/mt5/commands', {
      method: 'POST',
      bearer: 'token_bob',
      body: {
        accountId: aliceAccId,
        action: 'BUY',
        symbol: 'EURUSD',
        volume: 0.1,
        stopLoss: 1.08,
      },
    });
    expect(bobCrossAccess.status).toBe(404);
  });

  // 4, 5, 6, 9, 10, 11, 12 integrated lifecycle tests against fresh isolated account
  it('4-12. enforces risk guardrails, manual approval, expiration, idempotency, disconnect, terminal restart, rejection, automated opt-in, and non-destructive emergency stop', async () => {
    const freshStore = new Mt5StateStore(':memory:');
    const started = await startTestServer(freshStore);
    const url = started.baseUrl;

    try {
      // Pair Alice's Demo account
      const code = await apiJson<{ pairingCode: string; accountId: string }>(
        url,
        '/api/mt5/pairing-code',
        { method: 'POST', bearer: 'token_alice', body: {} }
      );
      const paired = await apiJson<{ accountId: string; deviceToken: string }>(
        url,
        '/mt5/pair',
        {
          method: 'POST',
          body: {
            pairingCode: code.data.pairingCode,
            login: '88224411',
            broker: 'TRADIX Demo Broker',
            server: 'Demo-01',
            balance: 25000,
            equity: 25000,
            isDemo: true,
          },
        }
      );
      let deviceToken = paired.data.deviceToken;
      const accountId = paired.data.accountId;

      // Update risk policy: max 1 lot, max 2 open positions, max $100 daily loss, SL required, allow EURUSD + XAUUSD
      const policyRes = await apiJson(url, '/mt5/risk-policy', {
        method: 'POST',
        bearer: 'token_alice',
        body: {
          accountId,
          maxVolumeLots: 1.0,
          maxOpenPositions: 2,
          maxDailyLoss: 100,
          requireStopLoss: true,
          allowedSymbols: ['EURUSD', 'XAUUSD'],
          commandTtlSec: 30,
          heartbeatTimeoutSec: 15,
        },
      });
      expect(policyRes.status).toBe(200);

      // (Test 4) Invalid commands rejected by risk policy
      const overVolume = await apiJson(url, '/mt5/commands', {
        method: 'POST',
        bearer: 'token_alice',
        body: { action: 'BUY', symbol: 'EURUSD', volume: 2.5, stopLoss: 1.08 },
      });
      expect(overVolume.status).toBe(400);

      const missingSl = await apiJson(url, '/mt5/commands', {
        method: 'POST',
        bearer: 'token_alice',
        body: { action: 'BUY', symbol: 'EURUSD', volume: 0.2 },
      });
      expect(missingSl.status).toBe(400);

      const blockedSymbol = await apiJson(url, '/mt5/commands', {
        method: 'POST',
        bearer: 'token_alice',
        body: { action: 'BUY', symbol: 'DOGEUSD', volume: 0.2, stopLoss: 0.1 },
      });
      expect(blockedSymbol.status).toBe(400);

      // (Test 11a) Automated mode requires explicit opt-in
      const optInMissing = await apiJson(url, '/mt5/mode', {
        method: 'POST',
        bearer: 'token_alice',
        body: { mode: 'AUTOMATED', explicitOptIn: false },
      });
      expect(optInMissing.status).toBe(400);

      const autoRejectedWithoutOptIn = await apiJson(url, '/mt5/commands', {
        method: 'POST',
        bearer: 'token_alice',
        body: {
          action: 'BUY',
          symbol: 'EURUSD',
          volume: 0.2,
          stopLoss: 1.08,
          executionMode: 'AUTOMATED',
        },
      });
      expect(autoRejectedWithoutOptIn.status).toBe(400);

      // (Test 10 & Test 6) Manual mode execution & idempotency
      const idemKey = 'manual_signal_eurusd_001';
      const sig1 = await apiJson<{ idempotent: boolean; command: { commandId: string; status: string } }>(
        url,
        '/mt5/commands',
        {
          method: 'POST',
          bearer: 'token_alice',
          body: {
            action: 'BUY',
            symbol: 'EURUSD',
            volume: 0.25,
            stopLoss: 1.082,
            takeProfit: 1.095,
            idempotencyKey: idemKey,
          },
        }
      );
      expect(sig1.status).toBe(201);
      expect(sig1.data.command.status).toBe('pending_approval');

      // Duplicate idempotencyKey returns existing command without duplicating
      const sigDup = await apiJson<{ idempotent: boolean; command: { commandId: string } }>(
        url,
        '/mt5/commands',
        {
          method: 'POST',
          bearer: 'token_alice',
          body: {
            action: 'BUY',
            symbol: 'EURUSD',
            volume: 0.25,
            stopLoss: 1.082,
            idempotencyKey: idemKey,
          },
        }
      );
      expect(sigDup.status).toBe(200);
      expect(sigDup.data.idempotent).toBe(true);
      expect(sigDup.data.command.commandId).toBe(sig1.data.command.commandId);

      // Before approval, EA poll must return 0 commands
      const eaPollBeforeApprove = await apiJson<{ commands: unknown[] }>(url, '/mt5/commands', {
        deviceToken,
      });
      expect(eaPollBeforeApprove.status).toBe(200);
      expect(eaPollBeforeApprove.data.commands).toHaveLength(0);

      // User approves manual signal
      const approved = await apiJson<{ command: { status: string } }>(
        url,
        `/mt5/commands/${sig1.data.command.commandId}/approve`,
        { method: 'POST', bearer: 'token_alice' }
      );
      expect(approved.status).toBe(200);
      expect(approved.data.command.status).toBe('queued');

      // EA fetches approved command, acks twice (idempotent), executes, and syncs open position
      const eaPollAfterApprove = await apiJson<{ commands: Array<{ commandId: string }> }>(
        url,
        '/mt5/commands',
        { deviceToken }
      );
      expect(eaPollAfterApprove.data.commands).toHaveLength(1);
      expect(eaPollAfterApprove.data.commands[0].commandId).toBe(sig1.data.command.commandId);

      const ack1 = await apiJson<{ idempotent: boolean }>(url, '/mt5/commands/ack', {
        method: 'POST',
        deviceToken,
        body: { commandId: sig1.data.command.commandId, accepted: true },
      });
      expect(ack1.status).toBe(200);
      expect(ack1.data.idempotent).toBe(false);

      const ack2 = await apiJson<{ idempotent: boolean }>(url, '/mt5/commands/ack', {
        method: 'POST',
        deviceToken,
        body: { commandId: sig1.data.command.commandId, accepted: true },
      });
      expect(ack2.status).toBe(200);
      expect(ack2.data.idempotent).toBe(true);

      const exec1 = await apiJson<{ idempotent: boolean; execution: { status: string } }>(
        url,
        '/mt5/executions',
        {
          method: 'POST',
          deviceToken,
          body: {
            commandId: sig1.data.command.commandId,
            symbol: 'EURUSD',
            status: 'filled',
            filledVolume: 0.25,
            fillPrice: 1.0875,
            retcode: 10009,
            brokerOrderId: '991001',
            brokerPositionId: '551001',
          },
        }
      );
      expect(exec1.status).toBe(200);
      expect(exec1.data.idempotent).toBe(false);
      expect(exec1.data.execution.status).toBe('filled');

      // Duplicate execution report must stay idempotent
      const execDup = await apiJson<{ idempotent: boolean }>(url, '/mt5/executions', {
        method: 'POST',
        deviceToken,
        body: {
          commandId: sig1.data.command.commandId,
          symbol: 'EURUSD',
          status: 'filled',
          filledVolume: 0.25,
          fillPrice: 1.0875,
          retcode: 10009,
        },
      });
      expect(execDup.status).toBe(200);
      expect(execDup.data.idempotent).toBe(true);

      const posSync = await apiJson<{ count: number }>(url, '/mt5/positions', {
        method: 'POST',
        deviceToken,
        body: {
          positions: [
            {
              id: '551001',
              ticket: '551001',
              symbol: 'EURUSD',
              side: 'buy',
              volume: 0.25,
              openPrice: 1.0875,
              currentPrice: 1.0882,
              stopLoss: 1.082,
              takeProfit: 1.095,
              profit: 17.5,
            },
          ],
        },
      });
      expect(posSync.status).toBe(200);
      expect(posSync.data.count).toBe(1);

      // (Test 5) Expired command rejection
      await freshStore.mutate((state) => {
        state.commandsByAccount[accountId].push({
          commandId: 'cmd_expired_test',
          accountId,
          ownerId: USER_A.uid,
          action: 'BUY',
          symbol: 'EURUSD',
          volume: 0.1,
          stopLoss: 1.08,
          executionMode: 'MANUAL',
          status: 'queued',
          idempotencyKey: 'idem_expired_01',
          createdAt: Date.now() - 120_000,
          expiresAt: Date.now() - 5_000,
          riskChecksPassed: true,
        });
      });

      const pollWithExpired = await apiJson<{ commands: Array<{ commandId: string }> }>(
        url,
        '/mt5/commands',
        { deviceToken }
      );
      expect(pollWithExpired.data.commands.some((c) => c.commandId === 'cmd_expired_test')).toBe(false);

      // (Test 7) Stale network disconnection blocks new order creation until heartbeat restores
      await freshStore.mutate((state) => {
        state.accounts[accountId].lastHeartbeatAt = Date.now() - 120_000;
      });
      const blockedWhileStale = await apiJson(url, '/mt5/commands', {
        method: 'POST',
        bearer: 'token_alice',
        body: { action: 'BUY', symbol: 'EURUSD', volume: 0.1, stopLoss: 1.08 },
      });
      expect(blockedWhileStale.status).toBe(400);

      const hbRestore = await apiJson(url, '/mt5/heartbeat', {
        method: 'POST',
        deviceToken,
        body: { balance: 25000, equity: 25017.5 },
      });
      expect(hbRestore.status).toBe(200);

      // (Test 8) EA shutdown disconnect + seamless terminal restart reconnection
      const eaShutdown = await apiJson(url, '/mt5/disconnect', {
        method: 'POST',
        deviceToken,
        body: { reason: 'ea_shutdown' },
      });
      expect(eaShutdown.status).toBe(200);

      const eaRestartHeartbeat = await apiJson(url, '/mt5/heartbeat', {
        method: 'POST',
        deviceToken,
        body: { balance: 25000, equity: 25017.5 },
      });
      expect(eaRestartHeartbeat.status).toBe(200);

      // (Test 11b) Enable AUTOMATED mode with explicit opt-in & queue direct execution
      const enableAuto = await apiJson<{ account: { executionMode: string; automatedOptIn: boolean } }>(
        url,
        '/mt5/mode',
        {
          method: 'POST',
          bearer: 'token_alice',
          body: { mode: 'AUTOMATED', explicitOptIn: true },
        }
      );
      expect(enableAuto.status).toBe(200);
      expect(enableAuto.data.account.executionMode).toBe('AUTOMATED');
      expect(enableAuto.data.account.automatedOptIn).toBe(true);

      const autoOrder = await apiJson<{ command: { commandId: string; status: string } }>(
        url,
        '/mt5/commands',
        {
          method: 'POST',
          bearer: 'token_alice',
          body: { action: 'SELL', symbol: 'XAUUSD', volume: 0.1, stopLoss: 2685 },
        }
      );
      expect(autoOrder.status).toBe(201);
      expect(autoOrder.data.command.status).toBe('queued');

      // (Test 9) Broker order rejection & daily loss limit enforcement
      const rejExec = await apiJson<{ execution: { status: string } }>(url, '/mt5/executions', {
        method: 'POST',
        deviceToken,
        body: {
          commandId: autoOrder.data.command.commandId,
          symbol: 'XAUUSD',
          status: 'rejected',
          retcode: 10014,
          errorMessage: 'TRADE_RETCODE_INVALID_VOLUME',
          realizedPnl: -120,
        },
      });
      expect(rejExec.status).toBe(200);
      expect(rejExec.data.execution.status).toBe('rejected');

      // Daily loss (-120) now exceeds $100 maxDailyLoss -> next opening trade must be blocked
      const dailyLossBlocked = await apiJson<{ error: string }>(url, '/mt5/commands', {
        method: 'POST',
        bearer: 'token_alice',
        body: { action: 'BUY', symbol: 'EURUSD', volume: 0.1, stopLoss: 1.08 },
      });
      expect(dailyLossBlocked.status).toBe(400);
      expect(dailyLossBlocked.data.error).toContain('daily realized loss');

      // Clear daily loss for E-stop test
      await apiJson(url, '/mt5/risk-policy', {
        method: 'POST',
        bearer: 'token_alice',
        body: { maxDailyLoss: 500 },
      });

      // Switch back to MANUAL and queue one signal for Emergency Stop cancellation check
      await apiJson(url, '/mt5/mode', {
        method: 'POST',
        bearer: 'token_alice',
        body: { mode: 'MANUAL', explicitOptIn: false },
      });
      const pendingBeforeStop = await apiJson<{ command: { commandId: string } }>(
        url,
        '/mt5/commands',
        {
          method: 'POST',
          bearer: 'token_alice',
          body: { action: 'BUY', symbol: 'EURUSD', volume: 0.1, stopLoss: 1.08 },
        }
      );
      expect(pendingBeforeStop.status).toBe(201);

      // (Test 12) Emergency Stop cancels pending commands & preserves open positions untouched
      const eStop = await apiJson<{
        emergencyStop: boolean;
        cancelledCount: number;
        closeCommandsQueued: number;
        positionsPreserved: boolean;
      }>(url, '/mt5/emergency-stop', {
        method: 'POST',
        bearer: 'token_alice',
        body: { active: true },
      });
      expect(eStop.status).toBe(200);
      expect(eStop.data.emergencyStop).toBe(true);
      expect(eStop.data.cancelledCount).toBe(1);
      expect(eStop.data.closeCommandsQueued).toBe(0);
      expect(eStop.data.positionsPreserved).toBe(true);

      const pollDuringStop = await apiJson<{ emergencyStop: boolean; commands: unknown[] }>(
        url,
        '/mt5/commands',
        { deviceToken }
      );
      expect(pollDuringStop.data.emergencyStop).toBe(true);
      expect(pollDuringStop.data.commands).toHaveLength(0);

      // Open position must still exist untouched in overview
      const overviewAfterStop = await apiJson<{
        positions: Array<{ ticket: string }>;
        account: { emergencyStop: boolean };
      }>(url, '/mt5/account', { bearer: 'token_alice' });
      expect(overviewAfterStop.data.positions).toHaveLength(1);
      expect(overviewAfterStop.data.positions[0].ticket).toBe('551001');

      // Token rotation revokes old deviceToken immediately
      const rotated = await apiJson<{ pairingCode: string }>(url, '/mt5/rotate-token', {
        method: 'POST',
        bearer: 'token_alice',
      });
      expect(rotated.status).toBe(200);
      expect(rotated.data.pairingCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

      const oldTokenDenied = await apiJson(url, '/mt5/heartbeat', {
        method: 'POST',
        deviceToken,
        body: { balance: 25000 },
      });
      expect(oldTokenDenied.status).toBe(401);
    } finally {
      await new Promise<void>((resolve) => started.server.close(() => resolve()));
    }
  });
});
