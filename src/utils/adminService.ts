import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, type User } from '../firebase';
import { sanitizeFirestoreId } from './cloudSync';
import { DrawingObject, PaperTrade, PriceAlert } from '../types/market';

export const PRIMARY_ADMIN_EMAIL = 'dinabandhukirtania1952@gmail.com';

export interface AdminPlatformConfig {
  announcementEnabled: boolean;
  announcementText: string;
  announcementTone: 'info' | 'warning' | 'success';
  maintenanceMode: boolean;
  allowGuestMode: boolean;
  defaultPaperStartingBalance: number;
  featuredSymbols: string[];
  updatedByUid?: string;
  updatedAtMs?: number;
  exists?: boolean;
}

export const DEFAULT_PLATFORM_CONFIG: AdminPlatformConfig = {
  announcementEnabled: false,
  announcementText: '',
  announcementTone: 'info',
  maintenanceMode: false,
  allowGuestMode: true,
  defaultPaperStartingBalance: 100000,
  featuredSymbols: ['BTC', 'ETH', 'SOL', 'AAPL'],
  exists: false,
};

export interface AdminMemberRecord {
  uid: string;
  email: string;
  displayName: string;
  role: 'super_admin' | 'admin';
  addedByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AdminUserSummary {
  userId: string;
  displayName: string;
  workspaceRole: string;
  themeMode: string;
  layoutMode: string;
  paneCount: number;
  watchlistCount: number;
  templateCount: number;
  paperStartingBalance: number;
  paperBalance: number;
  createdAtMs: number;
  updatedAtMs: number;
  rawDoc: Record<string, unknown>;
}

export interface AdminAuditLogRecord {
  id: string;
  actorUid: string;
  action: string;
  targetType: 'user' | 'config' | 'admin' | 'trade' | 'drawing' | 'alert';
  targetId: string;
  summary: string;
  createdAtMs: number;
}

export interface AdminUserDetailData {
  drawings: DrawingObject[];
  alerts: PriceAlert[];
  paperTrades: PaperTrade[];
}

function toMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    try {
      return (val as Timestamp).toMillis();
    } catch {
      return 0;
    }
  }
  return 0;
}

export function isPrimaryAdminUser(user: User | null): boolean {
  return Boolean(
    user &&
      user.emailVerified &&
      user.email &&
      user.email.toLowerCase() === PRIMARY_ADMIN_EMAIL.toLowerCase()
  );
}

export async function checkIsUserAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (isPrimaryAdminUser(user)) return true;
  const safeUid = sanitizeFirestoreId(user.uid, 'user');
  try {
    const snap = await getDoc(doc(db, 'admins', safeUid));
    return snap.exists();
  } catch {
    return false;
  }
}

async function writeAdminAuditLog(
  actorUid: string,
  entry: {
    action: string;
    targetType: AdminAuditLogRecord['targetType'];
    targetId: string;
    summary: string;
  }
): Promise<void> {
  const safeActor = sanitizeFirestoreId(actorUid, 'admin');
  const logId = sanitizeFirestoreId(
    `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    'log'
  );
  const path = `adminLogs/${logId}`;
  try {
    await setDoc(doc(db, 'adminLogs', logId), {
      actorUid: safeActor,
      action: entry.action.trim().slice(0, 64) || 'admin_action',
      targetType: entry.targetType,
      targetId: entry.targetId.trim().slice(0, 128) || 'unknown',
      summary: entry.summary.trim().slice(0, 280) || 'Administrative update',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchPlatformConfig(): Promise<AdminPlatformConfig> {
  const path = 'platformConfig/global';
  try {
    const snap = await getDoc(doc(db, 'platformConfig', 'global'));
    if (!snap.exists()) {
      return { ...DEFAULT_PLATFORM_CONFIG, exists: false };
    }
    const d = snap.data() as Record<string, unknown>;
    const toneRaw = String(d.announcementTone || 'info');
    const announcementTone =
      toneRaw === 'warning' || toneRaw === 'success' ? toneRaw : 'info';
    const featuredSymbols = Array.isArray(d.featuredSymbols)
      ? d.featuredSymbols
          .map((s) => String(s || '').trim().toUpperCase().slice(0, 24))
          .filter(Boolean)
          .slice(0, 12)
      : [...DEFAULT_PLATFORM_CONFIG.featuredSymbols];
    return {
      announcementEnabled: Boolean(d.announcementEnabled),
      announcementText: String(d.announcementText || '').slice(0, 240),
      announcementTone,
      maintenanceMode: Boolean(d.maintenanceMode),
      allowGuestMode: d.allowGuestMode !== false,
      defaultPaperStartingBalance: Math.min(
        10000000,
        Math.max(100, Number(d.defaultPaperStartingBalance) || 100000)
      ),
      featuredSymbols,
      updatedByUid: String(d.updatedByUid || ''),
      updatedAtMs: toMs(d.updatedAt),
      exists: true,
    };
  } catch (err) {
    console.warn(`Unable to load ${path}:`, err);
    return { ...DEFAULT_PLATFORM_CONFIG, exists: false };
  }
}

export async function savePlatformConfig(
  actorUid: string,
  config: AdminPlatformConfig
): Promise<AdminPlatformConfig> {
  const safeActor = sanitizeFirestoreId(actorUid, 'admin');
  const ref = doc(db, 'platformConfig', 'global');
  const path = 'platformConfig/global';
  const cleanSymbols = config.featuredSymbols
    .map((s) => s.trim().toUpperCase().slice(0, 24))
    .filter(Boolean)
    .slice(0, 12);
  const sanitized = {
    announcementEnabled: Boolean(config.announcementEnabled),
    announcementText: config.announcementText.trim().slice(0, 240),
    announcementTone: (
      config.announcementTone === 'warning' || config.announcementTone === 'success'
        ? config.announcementTone
        : 'info'
    ) as AdminPlatformConfig['announcementTone'],
    maintenanceMode: Boolean(config.maintenanceMode),
    allowGuestMode: config.allowGuestMode !== false,
    defaultPaperStartingBalance: Math.min(
      10000000,
      Math.max(100, Math.round(Number(config.defaultPaperStartingBalance) || 100000))
    ),
    featuredSymbols: cleanSymbols,
    updatedByUid: safeActor,
  };

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }

  await writeAdminAuditLog(safeActor, {
    action: 'update_platform_config',
    targetType: 'config',
    targetId: 'global',
    summary: `Updated platform config (banner: ${sanitized.announcementEnabled ? 'on' : 'off'}, maintenance: ${sanitized.maintenanceMode ? 'on' : 'off'}, guest: ${sanitized.allowGuestMode ? 'on' : 'off'})`,
  });

  return {
    ...sanitized,
    updatedAtMs: Date.now(),
    exists: true,
  };
}

export async function fetchAdminUsers(maxDocs = 100): Promise<AdminUserSummary[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(maxDocs)));
    return snap.docs
      .map((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        return {
          userId: docSnap.id,
          displayName: String(d.displayName || 'Market Analyst'),
          workspaceRole: String(d.workspaceRole || 'Technical Desk'),
          themeMode: String(d.themeMode || 'light'),
          layoutMode: String(d.layoutMode || '1x1'),
          paneCount: Array.isArray(d.panes) ? d.panes.length : 1,
          watchlistCount: Array.isArray(d.watchlists) ? d.watchlists.length : 1,
          templateCount: Array.isArray(d.templates) ? d.templates.length : 0,
          paperStartingBalance: Number(d.paperStartingBalance || 100000),
          paperBalance: Number(d.paperBalance ?? 100000),
          createdAtMs: toMs(d.createdAt),
          updatedAtMs: toMs(d.updatedAt),
          rawDoc: d,
        };
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateAdminUserWorkspace(
  actorUid: string,
  targetUserId: string,
  patch: {
    displayName: string;
    workspaceRole: string;
    paperStartingBalance: number;
    paperBalance: number;
  }
): Promise<void> {
  const safeTarget = sanitizeFirestoreId(targetUserId, 'user');
  const path = `users/${safeTarget}`;
  const cleanName = patch.displayName.trim().slice(0, 80) || 'Market Analyst';
  const cleanRole = patch.workspaceRole.trim().slice(0, 80) || 'Technical Desk';
  const cleanStart = Math.min(1000000000, Math.max(1, Number(patch.paperStartingBalance) || 100000));
  const cleanBal = Math.min(1000000000, Math.max(0, Number(patch.paperBalance) || 0));

  try {
    await updateDoc(doc(db, 'users', safeTarget), {
      displayName: cleanName,
      workspaceRole: cleanRole,
      paperStartingBalance: cleanStart,
      paperBalance: cleanBal,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  await writeAdminAuditLog(actorUid, {
    action: 'update_user_workspace',
    targetType: 'user',
    targetId: safeTarget,
    summary: `Updated ${cleanName} (${cleanRole}) · Balance $${Math.round(cleanBal).toLocaleString()}`,
  });
}

export async function inspectUserSubcollections(
  userId: string
): Promise<AdminUserDetailData> {
  const safeUid = sanitizeFirestoreId(userId, 'user');
  try {
    const [drwSnap, alrSnap, trdSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', safeUid, 'drawings'), limit(50))),
      getDocs(query(collection(db, 'users', safeUid, 'alerts'), limit(50))),
      getDocs(query(collection(db, 'users', safeUid, 'paperTrades'), limit(50))),
    ]);

    const drawings: DrawingObject[] = drwSnap.docs.map((s) => {
      const d = s.data() as Record<string, unknown>;
      return {
        id: s.id,
        paneId: String(d.paneId || 'pane-1'),
        symbol: String(d.symbol || 'BTC'),
        tool: d.tool as DrawingObject['tool'],
        points: Array.isArray(d.points) ? (d.points as DrawingObject['points']) : [],
        color: String(d.color || '#9a3412'),
        lineWidth: Number(d.lineWidth || 1.75),
        lineStyle: (d.lineStyle as DrawingObject['lineStyle']) || 'solid',
        text: d.text ? String(d.text) : undefined,
        name: d.name ? String(d.name) : undefined,
        visible: d.visible !== false,
        locked: Boolean(d.locked),
        createdAt: Number(d.clientCreatedAt || 0),
      };
    });

    const alerts: PriceAlert[] = alrSnap.docs.map((s) => {
      const d = s.data() as Record<string, unknown>;
      return {
        id: s.id,
        symbol: String(d.symbol || 'BTC'),
        condition: d.condition === 'below' ? 'below' : 'above',
        targetPrice: Number(d.targetPrice || 0),
        note: d.note ? String(d.note) : undefined,
        active: Boolean(d.active),
        triggeredAt: Number(d.triggeredAtMs || 0) > 0 ? Number(d.triggeredAtMs) : undefined,
        createdAt: Number(d.clientCreatedAt || 0),
      };
    });

    const paperTrades: PaperTrade[] = trdSnap.docs
      .map((s) => {
        const d = s.data() as Record<string, unknown>;
        return {
          id: s.id,
          symbol: String(d.symbol || 'BTC'),
          side: (d.side === 'short' ? 'short' : 'long') as 'long' | 'short',
          entryPrice: Number(d.entryPrice || 0),
          qty: Number(d.qty || 0),
          notionalUsd: Number(d.notionalUsd || 0),
          stopLoss: Number(d.stopLoss || 0) > 0 ? Number(d.stopLoss) : undefined,
          takeProfit: Number(d.takeProfit || 0) > 0 ? Number(d.takeProfit) : undefined,
          note: d.note ? String(d.note) : undefined,
          status: (d.status === 'closed' ? 'closed' : 'open') as 'open' | 'closed',
          exitPrice: Number(d.exitPrice || 0) > 0 ? Number(d.exitPrice) : undefined,
          exitReason: (
            d.exitReason === 'manual' || d.exitReason === 'sl' || d.exitReason === 'tp'
              ? d.exitReason
              : undefined
          ) as PaperTrade['exitReason'],
          realizedPnl: d.status === 'closed' ? Number(d.realizedPnl || 0) : undefined,
          openedAt: Number(d.openedAtMs || 0),
          closedAt: Number(d.closedAtMs || 0) > 0 ? Number(d.closedAtMs) : undefined,
        };
      })
      .sort((a, b) => b.openedAt - a.openedAt);

    return { drawings, alerts, paperTrades };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${safeUid}/*`);
  }
}

export async function deleteUserSubcollectionDoc(
  actorUid: string,
  userId: string,
  subcollection: 'drawings' | 'alerts' | 'paperTrades',
  docId: string,
  label: string
): Promise<void> {
  const safeUid = sanitizeFirestoreId(userId, 'user');
  const safeId = sanitizeFirestoreId(docId, 'item');
  const path = `users/${safeUid}/${subcollection}/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid, subcollection, safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  const targetType =
    subcollection === 'drawings'
      ? 'drawing'
      : subcollection === 'alerts'
        ? 'alert'
        : 'trade';
  await writeAdminAuditLog(actorUid, {
    action: `delete_${targetType}`,
    targetType,
    targetId: `${safeUid}:${safeId}`.slice(0, 128),
    summary: `Removed ${targetType} ${label} for user ${safeUid}`,
  });
}

export async function fetchAdminMembers(): Promise<AdminMemberRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(50)));
    return snap.docs.map((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      return {
        uid: String(d.uid || docSnap.id),
        email: String(d.email || ''),
        displayName: String(d.displayName || 'Admin'),
        role: d.role === 'super_admin' ? 'super_admin' : 'admin',
        addedByUid: String(d.addedByUid || ''),
        createdAtMs: toMs(d.createdAt),
        updatedAtMs: toMs(d.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admins');
  }
}

export async function addAdminMember(
  actorUid: string,
  input: { uid: string; email: string; displayName: string; role: 'super_admin' | 'admin' }
): Promise<void> {
  const safeUid = sanitizeFirestoreId(input.uid, 'admin');
  const safeActor = sanitizeFirestoreId(actorUid, 'admin');
  const cleanEmail = input.email.trim().toLowerCase().slice(0, 160);
  const cleanName = input.displayName.trim().slice(0, 80) || 'Admin';
  if (!cleanEmail || cleanEmail.length < 3 || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  const path = `admins/${safeUid}`;
  try {
    await setDoc(doc(db, 'admins', safeUid), {
      uid: safeUid,
      email: cleanEmail,
      displayName: cleanName,
      role: input.role,
      addedByUid: safeActor,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
  await writeAdminAuditLog(safeActor, {
    action: 'grant_admin',
    targetType: 'admin',
    targetId: safeUid,
    summary: `Granted ${input.role} access to ${cleanName} (${cleanEmail})`,
  });
}

export async function removeAdminMember(
  actorUid: string,
  targetUid: string,
  label: string
): Promise<void> {
  const safeTarget = sanitizeFirestoreId(targetUid, 'admin');
  const safeActor = sanitizeFirestoreId(actorUid, 'admin');
  if (safeTarget === safeActor) {
    throw new Error('You cannot remove your own admin access.');
  }
  try {
    await deleteDoc(doc(db, 'admins', safeTarget));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `admins/${safeTarget}`);
  }
  await writeAdminAuditLog(safeActor, {
    action: 'revoke_admin',
    targetType: 'admin',
    targetId: safeTarget,
    summary: `Revoked admin access for ${label}`,
  });
}

export async function fetchAdminLogs(maxLogs = 50): Promise<AdminAuditLogRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'adminLogs'), orderBy('createdAt', 'desc'), limit(maxLogs))
    );
    return snap.docs.map((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const tRaw = String(d.targetType || 'config');
      const targetType: AdminAuditLogRecord['targetType'] =
        tRaw === 'user' ||
        tRaw === 'config' ||
        tRaw === 'admin' ||
        tRaw === 'trade' ||
        tRaw === 'drawing' ||
        tRaw === 'alert'
          ? tRaw
          : 'config';
      return {
        id: docSnap.id,
        actorUid: String(d.actorUid || ''),
        action: String(d.action || 'admin_action'),
        targetType,
        targetId: String(d.targetId || ''),
        summary: String(d.summary || ''),
        createdAtMs: toMs(d.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'adminLogs');
  }
}
