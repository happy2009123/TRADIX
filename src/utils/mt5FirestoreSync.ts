import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { sanitizeFirestoreId } from './cloudSync';
import type { Mt5AccountInfo, Mt5ExecutionRecord } from '../types/mt5';

export async function syncMt5AccountProfileToFirestore(
  userId: string,
  account: Mt5AccountInfo
): Promise<void> {
  const safeUid = sanitizeFirestoreId(userId, 'user');
  const safeAccountId = sanitizeFirestoreId(account.accountId, 'mt5');
  const path = `users/${safeUid}/mt5Accounts/${safeAccountId}`;

  const payload = {
    ownerId: safeUid,
    accountId: safeAccountId,
    maskedLogin: String(account.maskedLogin || '••••').slice(0, 32),
    brokerName: String(account.brokerName || 'MT5 Broker').slice(0, 80),
    serverName: String(account.serverName || '').slice(0, 80),
    currency: String(account.currency || 'USD').slice(0, 12),
    isDemo: Boolean(account.isDemo),
    connectionStatus: account.connectionStatus,
    executionMode: account.executionMode,
    automatedOptIn: Boolean(account.automatedOptIn),
    emergencyStop: Boolean(account.emergencyStop),
    emergencyCloseAuthorized: Boolean(account.emergencyCloseAuthorized),
    symbolSuffix: String(account.symbolSuffix || '').slice(0, 12),
    maxVolumeLots: Math.min(100, Math.max(0.01, Number(account.riskPolicy.maxVolumeLots) || 1)),
    maxOpenPositions: Math.min(
      100,
      Math.max(1, Math.round(Number(account.riskPolicy.maxOpenPositions) || 5))
    ),
    maxDailyLoss: Math.min(
      1000000,
      Math.max(0, Number(account.riskPolicy.maxDailyLoss) || 500)
    ),
    requireStopLoss: Boolean(account.riskPolicy.requireStopLoss),
    allowedSymbols: Array.isArray(account.riskPolicy.allowedSymbols)
      ? account.riskPolicy.allowedSymbols.map((s) => String(s).slice(0, 32)).slice(0, 40)
      : [],
    lastHeartbeatMs: Math.max(0, Number(account.lastHeartbeatAt) || 0),
  };

  try {
    const parentSnap = await getDoc(doc(db, 'users', safeUid));
    if (!parentSnap.exists()) return;

    const ref = doc(db, 'users', safeUid, 'mt5Accounts', safeAccountId);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        maskedLogin: payload.maskedLogin,
        brokerName: payload.brokerName,
        serverName: payload.serverName,
        currency: payload.currency,
        isDemo: payload.isDemo,
        connectionStatus: payload.connectionStatus,
        executionMode: payload.executionMode,
        automatedOptIn: payload.automatedOptIn,
        emergencyStop: payload.emergencyStop,
        emergencyCloseAuthorized: payload.emergencyCloseAuthorized,
        symbolSuffix: payload.symbolSuffix,
        maxVolumeLots: payload.maxVolumeLots,
        maxOpenPositions: payload.maxOpenPositions,
        maxDailyLoss: payload.maxDailyLoss,
        requireStopLoss: payload.requireStopLoss,
        allowedSymbols: payload.allowedSymbols,
        lastHeartbeatMs: payload.lastHeartbeatMs,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncMt5ExecutionsToFirestore(
  userId: string,
  executions: Mt5ExecutionRecord[]
): Promise<void> {
  if (executions.length === 0) return;
  const safeUid = sanitizeFirestoreId(userId, 'user');

  try {
    const parentSnap = await getDoc(doc(db, 'users', safeUid));
    if (!parentSnap.exists()) return;

    const existingSnap = await getDocs(
      query(
        collection(db, 'users', safeUid, 'mt5Executions'),
        orderBy('executedAtMs', 'desc'),
        limit(40)
      )
    );
    const knownIds = new Set(existingSnap.docs.map((d) => d.id));

    for (const exe of executions.slice(0, 20)) {
      const safeExecId = sanitizeFirestoreId(exe.executionId, 'exe');
      if (knownIds.has(safeExecId)) continue;
      const safeAccountId = sanitizeFirestoreId(exe.accountId, 'mt5');
      await setDoc(doc(db, 'users', safeUid, 'mt5Executions', safeExecId), {
        ownerId: safeUid,
        accountId: safeAccountId,
        commandId: String(exe.commandId || '').slice(0, 64),
        symbol: String(exe.symbol || '').slice(0, 32),
        action: String(exe.action || 'BUY').slice(0, 24),
        executionMode: exe.executionMode === 'AUTOMATED' ? 'AUTOMATED' : 'MANUAL',
        filledVolume: Math.min(1000, Math.max(0, Number(exe.filledVolume) || 0)),
        fillPrice: Math.max(0, Number(exe.fillPrice) || 0),
        retcode: Number(exe.retcode) || 0,
        status: exe.status,
        realizedPnl: Number(exe.realizedPnl) || 0,
        executedAtMs: Math.max(1, Number(exe.executedAt) || Date.now()),
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${safeUid}/mt5Executions`);
  }
}
