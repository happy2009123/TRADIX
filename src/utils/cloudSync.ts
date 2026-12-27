import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, type AuthProviderKind } from '../firebase';
import {
  ChartCustomSettings,
  ChartLayoutMode,
  ChartPaneState,
  ChartTemplate,
  DrawingObject,
  PaperAccount,
  PaperTrade,
  PriceAlert,
  SavedWorkspaceLayout,
  ThemeMode,
  ThemeTokens,
  UserProfilePrefs,
  WatchlistGroup,
} from '../types/market';
import { DEFAULT_CHART_CUSTOM_SETTINGS } from '../theme/themePresets';
import { PersistedAppState } from './storage';

export function sanitizeFirestoreId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  return cleaned || `${fallbackPrefix}_${Date.now()}`;
}

function sanitizeChartSettings(raw: Partial<ChartCustomSettings>): ChartCustomSettings {
  const merged = { ...DEFAULT_CHART_CUSTOM_SETTINGS, ...raw };
  const clean: Record<string, unknown> = {
    useCustomChartColors: Boolean(merged.useCustomChartColors),
    showHorizontalGrid: merged.showHorizontalGrid !== false,
    showVerticalGrid: merged.showVerticalGrid !== false,
    priceScaleMode:
      merged.priceScaleMode === 'logarithmic' ||
      merged.priceScaleMode === 'percentage' ||
      merged.priceScaleMode === 'indexed-to-100'
        ? merged.priceScaleMode
        : 'normal',
    priceScalePosition: merged.priceScalePosition === 'left' ? 'left' : 'right',
    invertScale: Boolean(merged.invertScale),
    showPriceLine: merged.showPriceLine !== false,
    showTimeScaleSeconds: Boolean(merged.showTimeScaleSeconds),
    autoScale: merged.autoScale !== false,
    magnetMode: Boolean(merged.magnetMode),
    snapMode:
      merged.snapMode === 'weak' || merged.snapMode === 'strong' ? merged.snapMode : 'off',
    timezone: merged.timezone === 'utc' ? 'utc' : 'local',
    showSessions: Boolean(merged.showSessions),
    showVolumeProfile: Boolean(merged.showVolumeProfile),
    showEvents: merged.showEvents !== false,
    extendedHours: Boolean(merged.extendedHours),
    syncCrosshair: merged.syncCrosshair !== false,
    syncSymbol: Boolean(merged.syncSymbol),
    syncDrawings: merged.syncDrawings !== false,
    syncDateRange: Boolean(merged.syncDateRange),
    syncTimeframe: Boolean(merged.syncTimeframe),
    syncReplay: Boolean(merged.syncReplay),
  };
  if (merged.chartBgOverride) clean.chartBgOverride = String(merged.chartBgOverride).slice(0, 24);
  if (merged.bullishOverride) clean.bullishOverride = String(merged.bullishOverride).slice(0, 24);
  if (merged.bearishOverride) clean.bearishOverride = String(merged.bearishOverride).slice(0, 24);
  if (merged.gridlineOverride) clean.gridlineOverride = String(merged.gridlineOverride).slice(0, 24);
  if (merged.crosshairOverride) clean.crosshairOverride = String(merged.crosshairOverride).slice(0, 24);
  return clean as unknown as ChartCustomSettings;
}

function stripUndefinedDeep<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function sanitizeWorkspacePayload(
  uid: string,
  state: Pick<
    PersistedAppState,
    | 'profile'
    | 'themeMode'
    | 'layoutMode'
    | 'activePaneId'
    | 'activeWatchlistId'
    | 'chartSettings'
    | 'customThemeOverrides'
    | 'panes'
    | 'watchlists'
    | 'templates'
    | 'savedLayouts'
    | 'paperAccount'
  >
) {
  return {
    ownerId: sanitizeFirestoreId(uid, 'user'),
    displayName: (state.profile.displayName || 'Market Analyst').trim().slice(0, 80) || 'Market Analyst',
    workspaceRole: (state.profile.workspaceRole || 'Technical Desk').trim().slice(0, 80) || 'Technical Desk',
    confirmBeforeClearDrawings: Boolean(state.profile.confirmBeforeClearDrawings),
    themeMode: state.themeMode,
    layoutMode: state.layoutMode,
    activePaneId: (state.activePaneId || 'pane-1').slice(0, 40),
    activeWatchlistId: (state.activeWatchlistId || 'wl-core').slice(0, 64),
    chartSettings: sanitizeChartSettings(state.chartSettings),
    customThemeOverrides: stripUndefinedDeep(state.customThemeOverrides || {}),
    panes: stripUndefinedDeep(state.panes.slice(0, 8)),
    watchlists: stripUndefinedDeep(state.watchlists.slice(0, 20)),
    templates: stripUndefinedDeep(state.templates.slice(0, 30)),
    savedLayouts: stripUndefinedDeep(state.savedLayouts.slice(0, 20)),
    paperStartingBalance:
      Number.isFinite(state.paperAccount.startingBalance) && state.paperAccount.startingBalance > 0
        ? state.paperAccount.startingBalance
        : 100000,
    paperBalance:
      Number.isFinite(state.paperAccount.balance) && state.paperAccount.balance >= 0
        ? state.paperAccount.balance
        : 100000,
  };
}

const VALID_LABEL_POSITIONS = new Set([
  'top-left',
  'top',
  'top-right',
  'left',
  'middle',
  'right',
  'bottom-left',
  'bottom',
  'bottom-right',
]);

function sanitizeLabelPosition(
  raw: unknown
):
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'left'
  | 'middle'
  | 'right'
  | 'bottom-left'
  | 'bottom'
  | 'bottom-right' {
  if (typeof raw === 'string' && VALID_LABEL_POSITIONS.has(raw)) {
    return raw as
      | 'top-left'
      | 'top'
      | 'top-right'
      | 'left'
      | 'middle'
      | 'right'
      | 'bottom-left'
      | 'bottom'
      | 'bottom-right';
  }
  return 'middle';
}

function toCloudDrawingDoc(uid: string, d: DrawingObject) {
  const safeLineStyle =
    d.lineStyle === 'dashed' || d.lineStyle === 'dotted' ? d.lineStyle : 'solid';
  const rawFillOpacity = Number(d.fillOpacity);
  const safeFillOpacity = Number.isFinite(rawFillOpacity)
    ? Math.min(Math.max(rawFillOpacity, 0), 1)
    : 0.14;
  const rawFontSize = Number(d.fontSize);
  const safeFontSize = Number.isFinite(rawFontSize)
    ? Math.min(Math.max(Math.round(rawFontSize), 8), 48)
    : 11;
  return {
    ownerId: sanitizeFirestoreId(uid, 'user'),
    paneId: (d.paneId || 'pane-1').slice(0, 40),
    symbol: (d.symbol || 'BTC').slice(0, 24),
    tool: d.tool,
    points: (d.points || []).slice(0, 250).map((pt) => ({
      time: Number(pt.time) || 0,
      price: Number(pt.price) || 0,
    })),
    color: (d.color || '#9a3412').slice(0, 24),
    lineWidth: Math.min(Math.max(Number(d.lineWidth) || 1.75, 0.5), 10),
    lineStyle: safeLineStyle,
    text: String(d.text || '').slice(0, 240),
    name: String(d.name || '').slice(0, 80),
    showLabel: d.showLabel !== false,
    ...(d.labelPosition !== undefined
      ? { labelPosition: sanitizeLabelPosition(d.labelPosition) }
      : {}),
    showPrice: Boolean(d.showPrice),
    fillColor: String(d.fillColor || '').slice(0, 24),
    fillOpacity: safeFillOpacity,
    showBackground: d.showBackground !== false,
    fontSize: safeFontSize,
    extendLeft: Boolean(d.extendLeft),
    extendRight: Boolean(d.extendRight),
    ...(Array.isArray(d.fibLevels)
      ? {
          fibLevels: d.fibLevels.slice(0, 20).map((lv) => ({
            ratio: Number(lv.ratio) || 0,
            color: String(lv.color || '').slice(0, 24),
            enabled: lv.enabled !== false,
          })),
        }
      : {}),
    visible: d.visible !== false,
    locked: Boolean(d.locked),
    clientCreatedAt: Number(d.createdAt) > 0 ? Number(d.createdAt) : Date.now(),
    accountSize: Number(d.accountSize) > 0 ? Math.min(Number(d.accountSize), 1000000000) : 0,
    riskPercent: Number(d.riskPercent) > 0 ? Math.min(Number(d.riskPercent), 100) : 0,
  };
}

function fromCloudDrawingDoc(id: string, data: Record<string, unknown>): DrawingObject {
  const nameStr = typeof data.name === 'string' ? data.name : '';
  const fillColorStr = typeof data.fillColor === 'string' ? data.fillColor : '';
  return {
    id,
    paneId: String(data.paneId || 'pane-1'),
    symbol: String(data.symbol || 'BTC'),
    tool: data.tool as DrawingObject['tool'],
    points: Array.isArray(data.points)
      ? data.points.map((pt) => ({
          time: Number((pt as { time?: number }).time || 0),
          price: Number((pt as { price?: number }).price || 0),
        }))
      : [],
    color: String(data.color || '#9a3412'),
    lineWidth: Number(data.lineWidth || 1.75),
    lineStyle: (data.lineStyle as DrawingObject['lineStyle']) || 'solid',
    text: data.text ? String(data.text) : undefined,
    name: nameStr || undefined,
    showLabel: typeof data.showLabel === 'boolean' ? data.showLabel : undefined,
    labelPosition:
      data.labelPosition !== undefined ? sanitizeLabelPosition(data.labelPosition) : undefined,
    showPrice: typeof data.showPrice === 'boolean' ? data.showPrice : undefined,
    fillColor: fillColorStr || undefined,
    fillOpacity: typeof data.fillOpacity === 'number' ? data.fillOpacity : undefined,
    showBackground: typeof data.showBackground === 'boolean' ? data.showBackground : undefined,
    fontSize: typeof data.fontSize === 'number' ? data.fontSize : undefined,
    extendLeft: typeof data.extendLeft === 'boolean' ? data.extendLeft : undefined,
    extendRight: typeof data.extendRight === 'boolean' ? data.extendRight : undefined,
    fibLevels: Array.isArray(data.fibLevels)
      ? data.fibLevels.slice(0, 20).map((lv) => {
          const item = lv as { ratio?: number; color?: string; enabled?: boolean };
          return {
            ratio: Number(item.ratio || 0),
            color: item.color ? String(item.color) : undefined,
            enabled: item.enabled !== false,
          };
        })
      : undefined,
    visible: data.visible !== false,
    locked: Boolean(data.locked),
    createdAt: Number(data.clientCreatedAt || Date.now()),
    accountSize: Number(data.accountSize) > 0 ? Number(data.accountSize) : undefined,
    riskPercent: Number(data.riskPercent) > 0 ? Number(data.riskPercent) : undefined,
  };
}

function toCloudAlertDoc(uid: string, a: PriceAlert) {
  const safeKind =
    a.kind === 'drawing' || a.kind === 'indicator' ? a.kind : 'price';
  return {
    ownerId: sanitizeFirestoreId(uid, 'user'),
    symbol: (a.symbol || 'BTC').slice(0, 24),
    condition: a.condition === 'below' ? 'below' : 'above',
    targetPrice: Math.max(Number(a.targetPrice) || 0, 0),
    kind: safeKind,
    ...(a.drawingId ? { drawingId: String(a.drawingId).slice(0, 128) } : {}),
    ...(a.indicatorUid ? { indicatorUid: String(a.indicatorUid).slice(0, 128) } : {}),
    ...(typeof a.indicatorThreshold === 'number' && Number.isFinite(a.indicatorThreshold)
      ? { indicatorThreshold: a.indicatorThreshold }
      : {}),
    ...(a.webhookUrl ? { webhookUrl: String(a.webhookUrl).slice(0, 400) } : {}),
    ...(a.browserNotify !== undefined ? { browserNotify: Boolean(a.browserNotify) } : {}),
    note: String(a.note || '').slice(0, 200),
    active: Boolean(a.active),
    triggeredAtMs: Number(a.triggeredAt) > 0 ? Number(a.triggeredAt) : 0,
    clientCreatedAt: Number(a.createdAt) > 0 ? Number(a.createdAt) : Date.now(),
  };
}

function fromCloudAlertDoc(id: string, data: Record<string, unknown>): PriceAlert {
  const triggeredAtMs = Number(data.triggeredAtMs || 0);
  const noteStr = String(data.note || '');
  const rawKind = data.kind;
  const kind = rawKind === 'drawing' || rawKind === 'indicator' ? rawKind : 'price';
  return {
    id,
    symbol: String(data.symbol || 'BTC'),
    condition: data.condition === 'below' ? 'below' : 'above',
    targetPrice: Number(data.targetPrice || 0),
    kind,
    drawingId: typeof data.drawingId === 'string' && data.drawingId ? data.drawingId : undefined,
    indicatorUid:
      typeof data.indicatorUid === 'string' && data.indicatorUid ? data.indicatorUid : undefined,
    indicatorThreshold:
      typeof data.indicatorThreshold === 'number' ? data.indicatorThreshold : undefined,
    webhookUrl:
      typeof data.webhookUrl === 'string' && data.webhookUrl ? data.webhookUrl : undefined,
    browserNotify: typeof data.browserNotify === 'boolean' ? data.browserNotify : undefined,
    note: noteStr || undefined,
    active: Boolean(data.active),
    triggeredAt: triggeredAtMs > 0 ? triggeredAtMs : undefined,
    createdAt: Number(data.clientCreatedAt || Date.now()),
  };
}

function toCloudTradeDoc(uid: string, tr: PaperTrade) {
  const isClosed = tr.status === 'closed';
  const exitReason =
    isClosed && (tr.exitReason === 'manual' || tr.exitReason === 'sl' || tr.exitReason === 'tp')
      ? tr.exitReason
      : isClosed
        ? 'manual'
        : 'none';
  return {
    ownerId: sanitizeFirestoreId(uid, 'user'),
    symbol: (tr.symbol || 'BTC').slice(0, 24),
    side: tr.side === 'short' ? 'short' : 'long',
    entryPrice: Math.max(Number(tr.entryPrice) || 0.00001, 0.0000001),
    qty: Math.max(Number(tr.qty) || 0.00001, 0.0000001),
    notionalUsd: Math.max(Number(tr.notionalUsd) || 1, 0.01),
    stopLoss: Number(tr.stopLoss) > 0 ? Number(tr.stopLoss) : 0,
    takeProfit: Number(tr.takeProfit) > 0 ? Number(tr.takeProfit) : 0,
    note: String(tr.note || '').slice(0, 200),
    status: isClosed ? 'closed' : 'open',
    exitPrice: isClosed && Number(tr.exitPrice) > 0 ? Number(tr.exitPrice) : 0,
    exitReason,
    realizedPnl: isClosed && Number.isFinite(Number(tr.realizedPnl)) ? Number(tr.realizedPnl) : 0,
    openedAtMs: Number(tr.openedAt) > 0 ? Number(tr.openedAt) : Date.now(),
    closedAtMs: isClosed ? Math.max(Number(tr.closedAt) || Date.now(), 1) : 0,
  };
}

function fromCloudTradeDoc(id: string, data: Record<string, unknown>): PaperTrade {
  const sl = Number(data.stopLoss || 0);
  const tp = Number(data.takeProfit || 0);
  const exitPrice = Number(data.exitPrice || 0);
  const closedAtMs = Number(data.closedAtMs || 0);
  const exitReasonRaw = String(data.exitReason || 'none');
  const noteStr = String(data.note || '');
  return {
    id,
    symbol: String(data.symbol || 'BTC'),
    side: data.side === 'short' ? 'short' : 'long',
    entryPrice: Number(data.entryPrice || 0),
    qty: Number(data.qty || 0),
    notionalUsd: Number(data.notionalUsd || 0),
    stopLoss: sl > 0 ? sl : undefined,
    takeProfit: tp > 0 ? tp : undefined,
    note: noteStr || undefined,
    status: data.status === 'closed' ? 'closed' : 'open',
    exitPrice: exitPrice > 0 ? exitPrice : undefined,
    exitReason:
      exitReasonRaw === 'manual' || exitReasonRaw === 'sl' || exitReasonRaw === 'tp'
        ? exitReasonRaw
        : undefined,
    realizedPnl: data.status === 'closed' ? Number(data.realizedPnl || 0) : undefined,
    openedAt: Number(data.openedAtMs || Date.now()),
    closedAt: closedAtMs > 0 ? closedAtMs : undefined,
  };
}

export interface CloudWorkspaceSnapshot {
  themeMode: ThemeMode;
  customThemeOverrides: Partial<Record<'light' | 'dark', Partial<ThemeTokens>>>;
  chartSettings: ChartCustomSettings;
  layoutMode: ChartLayoutMode;
  panes: ChartPaneState[];
  activePaneId: string;
  watchlists: WatchlistGroup[];
  activeWatchlistId: string;
  templates: ChartTemplate[];
  savedLayouts: SavedWorkspaceLayout[];
  profile: UserProfilePrefs;
  paperStartingBalance: number;
  paperBalance: number;
}

export async function ensureCloudWorkspaceBootstrapped(
  uid: string,
  localState: PersistedAppState
): Promise<boolean> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const userPath = `users/${safeUid}`;
  const userRef = doc(db, 'users', safeUid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (snap.exists()) {
    return false; // Existing cloud workspace found; listeners will load remote data
  }

  // First time signing in on this account: create cloud workspace & migrate current local workspace
  const payload = sanitizeWorkspacePayload(safeUid, localState);
  try {
    await setDoc(userRef, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, userPath);
  }

  // Migrate local drawings, alerts, and paper trades in bounded batches
  const batch = writeBatch(db);
  let ops = 0;

  for (const d of localState.drawings.slice(0, 120)) {
    const did = sanitizeFirestoreId(d.id, 'drw');
    batch.set(doc(db, 'users', safeUid, 'drawings', did), {
      ...toCloudDrawingDoc(safeUid, d),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    ops++;
  }
  for (const a of localState.alerts.slice(0, 60)) {
    const aid = sanitizeFirestoreId(a.id, 'alr');
    batch.set(doc(db, 'users', safeUid, 'alerts', aid), {
      ...toCloudAlertDoc(safeUid, a),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    ops++;
  }
  for (const tr of localState.paperAccount.trades.slice(0, 120)) {
    const tid = sanitizeFirestoreId(tr.id, 'pt');
    batch.set(doc(db, 'users', safeUid, 'paperTrades', tid), {
      ...toCloudTradeDoc(safeUid, tr),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    ops++;
  }

  if (ops > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${userPath}/migration`);
    }
  }
  return true;
}

export function subscribeCloudWorkspace(
  uid: string,
  callbacks: {
    onWorkspace: (ws: CloudWorkspaceSnapshot) => void;
    onDrawings: (drawings: DrawingObject[]) => void;
    onAlerts: (alerts: PriceAlert[]) => void;
    onPaperTrades: (trades: PaperTrade[]) => void;
    onError: (err: Error) => void;
  }
): Unsubscribe {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const unsubs: Unsubscribe[] = [];

  const handleErr = (op: OperationType, path: string, err: unknown) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      callbacks.onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  };

  unsubs.push(
    onSnapshot(
      doc(db, 'users', safeUid),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Record<string, unknown>;
        callbacks.onWorkspace({
          themeMode: (data.themeMode as ThemeMode) || 'light',
          customThemeOverrides:
            (data.customThemeOverrides as PersistedAppState['customThemeOverrides']) || {},
          chartSettings: sanitizeChartSettings(
            (data.chartSettings as Partial<ChartCustomSettings>) || {}
          ),
          layoutMode: (data.layoutMode as ChartLayoutMode) || '1x1',
          panes: Array.isArray(data.panes) ? (data.panes as ChartPaneState[]) : [],
          activePaneId: String(data.activePaneId || 'pane-1'),
          watchlists: Array.isArray(data.watchlists)
            ? (data.watchlists as WatchlistGroup[])
            : [],
          activeWatchlistId: String(data.activeWatchlistId || 'wl-core'),
          templates: Array.isArray(data.templates) ? (data.templates as ChartTemplate[]) : [],
          savedLayouts: Array.isArray(data.savedLayouts)
            ? (data.savedLayouts as SavedWorkspaceLayout[])
            : [],
          profile: {
            displayName: String(data.displayName || 'Market Analyst'),
            workspaceRole: String(data.workspaceRole || 'Technical Desk'),
            confirmBeforeClearDrawings: data.confirmBeforeClearDrawings !== false,
          },
          paperStartingBalance: Number(data.paperStartingBalance || 100000),
          paperBalance: Number(data.paperBalance ?? 100000),
        });
      },
      (err) => handleErr(OperationType.GET, `users/${safeUid}`, err)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', safeUid, 'drawings'),
        where('ownerId', '==', safeUid),
        limit(200)
      ),
      (snap) => {
        const items = snap.docs
          .map((d) => fromCloudDrawingDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => a.createdAt - b.createdAt);
        callbacks.onDrawings(items);
      },
      (err) => handleErr(OperationType.LIST, `users/${safeUid}/drawings`, err)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', safeUid, 'alerts'),
        where('ownerId', '==', safeUid),
        limit(100)
      ),
      (snap) => {
        const items = snap.docs
          .map((d) => fromCloudAlertDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt - a.createdAt);
        callbacks.onAlerts(items);
      },
      (err) => handleErr(OperationType.LIST, `users/${safeUid}/alerts`, err)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'users', safeUid, 'paperTrades'),
        where('ownerId', '==', safeUid),
        limit(200)
      ),
      (snap) => {
        const items = snap.docs
          .map((d) => fromCloudTradeDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.openedAt - a.openedAt);
        callbacks.onPaperTrades(items);
      },
      (err) => handleErr(OperationType.LIST, `users/${safeUid}/paperTrades`, err)
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

export async function saveCloudWorkspaceDoc(
  uid: string,
  state: PersistedAppState
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const path = `users/${safeUid}`;
  const ref = doc(db, 'users', safeUid);
  const payload = sanitizeWorkspacePayload(safeUid, state);
  try {
    await updateDoc(ref, {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function syncDrawingsDiffToCloud(
  uid: string,
  prevList: DrawingObject[],
  nextList: DrawingObject[]
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const prevMap = new Map(prevList.map((d) => [sanitizeFirestoreId(d.id, 'drw'), d]));
  const nextMap = new Map(nextList.map((d) => [sanitizeFirestoreId(d.id, 'drw'), d]));

  const batch = writeBatch(db);
  let ops = 0;

  for (const [id, nextDoc] of nextMap) {
    const prevDoc = prevMap.get(id);
    if (!prevDoc) {
      batch.set(doc(db, 'users', safeUid, 'drawings', id), {
        ...toCloudDrawingDoc(safeUid, nextDoc),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops++;
    } else if (JSON.stringify(prevDoc) !== JSON.stringify(nextDoc)) {
      const payload = toCloudDrawingDoc(safeUid, nextDoc);
      const ptsChanged = JSON.stringify(prevDoc.points) !== JSON.stringify(nextDoc.points);
      const updateFields: Record<string, unknown> = {
        text: payload.text,
        name: payload.name,
        showLabel: payload.showLabel,
        ...(payload.labelPosition !== undefined
          ? { labelPosition: payload.labelPosition }
          : {}),
        showPrice: payload.showPrice,
        fillColor: payload.fillColor,
        fillOpacity: payload.fillOpacity,
        showBackground: payload.showBackground,
        fontSize: payload.fontSize,
        extendLeft: payload.extendLeft,
        extendRight: payload.extendRight,
        ...(payload.fibLevels !== undefined ? { fibLevels: payload.fibLevels } : {}),
        color: payload.color,
        lineWidth: payload.lineWidth,
        lineStyle: payload.lineStyle,
        visible: payload.visible,
        locked: payload.locked,
        accountSize: payload.accountSize,
        riskPercent: payload.riskPercent,
        updatedAt: serverTimestamp(),
      };
      if (ptsChanged) {
        updateFields.points = payload.points;
      }
      batch.update(doc(db, 'users', safeUid, 'drawings', id), updateFields);
      ops++;
    }
  }

  for (const id of prevMap.keys()) {
    if (!nextMap.has(id)) {
      batch.delete(doc(db, 'users', safeUid, 'drawings', id));
      ops++;
    }
  }

  if (ops > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${safeUid}/drawings`);
    }
  }
}

export async function syncAlertsDiffToCloud(
  uid: string,
  prevList: PriceAlert[],
  nextList: PriceAlert[]
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const prevMap = new Map(prevList.map((a) => [sanitizeFirestoreId(a.id, 'alr'), a]));
  const nextMap = new Map(nextList.map((a) => [sanitizeFirestoreId(a.id, 'alr'), a]));

  const batch = writeBatch(db);
  let ops = 0;

  for (const [id, nextAlert] of nextMap) {
    const prevAlert = prevMap.get(id);
    if (!prevAlert) {
      batch.set(doc(db, 'users', safeUid, 'alerts', id), {
        ...toCloudAlertDoc(safeUid, nextAlert),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops++;
    } else if (JSON.stringify(prevAlert) !== JSON.stringify(nextAlert)) {
      const payload = toCloudAlertDoc(safeUid, nextAlert);
      const statusChanged =
        Boolean(prevAlert.active) !== Boolean(nextAlert.active) ||
        Number(prevAlert.triggeredAt || 0) !== Number(nextAlert.triggeredAt || 0);
      const targetChanged =
        prevAlert.targetPrice !== nextAlert.targetPrice ||
        prevAlert.condition !== nextAlert.condition ||
        (prevAlert.note || '') !== (nextAlert.note || '') ||
        prevAlert.kind !== nextAlert.kind ||
        prevAlert.drawingId !== nextAlert.drawingId ||
        prevAlert.indicatorUid !== nextAlert.indicatorUid ||
        prevAlert.indicatorThreshold !== nextAlert.indicatorThreshold ||
        (prevAlert.webhookUrl || '') !== (nextAlert.webhookUrl || '') ||
        Boolean(prevAlert.browserNotify) !== Boolean(nextAlert.browserNotify);
      if (targetChanged) {
        const updateAlertPatch: Record<string, unknown> = {
          note: payload.note,
          targetPrice: payload.targetPrice,
          condition: payload.condition,
          kind: payload.kind,
          updatedAt: serverTimestamp(),
        };
        if (payload.drawingId !== undefined) updateAlertPatch.drawingId = payload.drawingId;
        if (payload.indicatorUid !== undefined) updateAlertPatch.indicatorUid = payload.indicatorUid;
        if (payload.indicatorThreshold !== undefined)
          updateAlertPatch.indicatorThreshold = payload.indicatorThreshold;
        if (payload.webhookUrl !== undefined) updateAlertPatch.webhookUrl = payload.webhookUrl;
        if (payload.browserNotify !== undefined)
          updateAlertPatch.browserNotify = payload.browserNotify;
        batch.update(doc(db, 'users', safeUid, 'alerts', id), updateAlertPatch);
        ops++;
      }
      if (statusChanged || !targetChanged) {
        batch.update(doc(db, 'users', safeUid, 'alerts', id), {
          active: payload.active,
          triggeredAtMs: payload.triggeredAtMs,
          updatedAt: serverTimestamp(),
        });
        ops++;
      }
    }
  }

  for (const id of prevMap.keys()) {
    if (!nextMap.has(id)) {
      batch.delete(doc(db, 'users', safeUid, 'alerts', id));
      ops++;
    }
  }

  if (ops > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${safeUid}/alerts`);
    }
  }
}

export async function syncPaperTradesDiffToCloud(
  uid: string,
  prevTrades: PaperTrade[],
  nextTrades: PaperTrade[]
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const prevMap = new Map(prevTrades.map((t) => [sanitizeFirestoreId(t.id, 'pt'), t]));
  const nextMap = new Map(nextTrades.map((t) => [sanitizeFirestoreId(t.id, 'pt'), t]));

  const batch = writeBatch(db);
  let ops = 0;

  for (const [id, nextTr] of nextMap) {
    const prevTr = prevMap.get(id);
    if (!prevTr) {
      batch.set(doc(db, 'users', safeUid, 'paperTrades', id), {
        ...toCloudTradeDoc(safeUid, nextTr),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      ops++;
    } else if (prevTr.status === 'open' && JSON.stringify(prevTr) !== JSON.stringify(nextTr)) {
      const payload = toCloudTradeDoc(safeUid, nextTr);
      if (payload.status === 'closed') {
        batch.update(doc(db, 'users', safeUid, 'paperTrades', id), {
          status: 'closed',
          exitPrice: payload.exitPrice,
          exitReason: payload.exitReason,
          realizedPnl: payload.realizedPnl,
          closedAtMs: payload.closedAtMs,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(doc(db, 'users', safeUid, 'paperTrades', id), {
          stopLoss: payload.stopLoss,
          takeProfit: payload.takeProfit,
          note: payload.note,
          updatedAt: serverTimestamp(),
        });
      }
      ops++;
    }
  }

  for (const id of prevMap.keys()) {
    if (!nextMap.has(id)) {
      batch.delete(doc(db, 'users', safeUid, 'paperTrades', id));
      ops++;
    }
  }

  if (ops > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${safeUid}/paperTrades`);
    }
  }
}

export async function clearCloudPaperTrades(uid: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const colPath = `users/${safeUid}/paperTrades`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', safeUid, 'paperTrades'), where('ownerId', '==', safeUid), limit(200))
    );
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}

export async function deleteSingleCloudDrawing(uid: string, drawingId: string): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const safeId = sanitizeFirestoreId(drawingId, 'drw');
  try {
    await deleteDoc(doc(db, 'users', safeUid, 'drawings', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${safeUid}/drawings/${safeId}`);
  }
}

export interface UserSessionRecord {
  sessionId: string;
  authProvider: AuthProviderKind;
  deviceLabel: string;
  platform: 'desktop' | 'mobile' | 'tablet';
  status: 'active' | 'signed_out' | 'revoked';
  createdAtMs: number;
  lastSeenAtMs: number;
}

const SESSION_STORAGE_KEY = 'meridian_auth_session_id';

export function getOrCreateClientSessionId(forceNew = false): string {
  try {
    if (!forceNew && typeof window !== 'undefined' && window.sessionStorage) {
      const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (existing) {
        return sanitizeFirestoreId(existing, 'sess');
      }
    }
  } catch {
    // Ignore storage read error
  }
  const fresh = sanitizeFirestoreId(
    `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    'sess'
  );
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, fresh);
    }
  } catch {
    // Ignore storage write error
  }
  return fresh;
}

export function clearClientSessionId(): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage remove error
  }
}

export function detectClientDeviceInfo(): {
  deviceLabel: string;
  platform: 'desktop' | 'mobile' | 'tablet';
} {
  if (typeof navigator === 'undefined') {
    return { deviceLabel: 'Web Terminal', platform: 'desktop' };
  }
  const ua = navigator.userAgent || '';
  const platform: 'desktop' | 'mobile' | 'tablet' = /iPad|Tablet|PlayBook|Silk/i.test(ua)
    ? 'tablet'
    : /Mobi|Android|iPhone|iPod/i.test(ua)
      ? 'mobile'
      : 'desktop';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let os = 'Web';
  if (/Mac OS X|Macintosh/i.test(ua)) os = /iPhone|iPad|iPod/i.test(ua) ? 'iOS' : 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return {
    deviceLabel: `${browser} · ${os}`.slice(0, 80),
    platform,
  };
}

export async function touchWorkspaceLoginMetadata(
  uid: string,
  authProvider: AuthProviderKind
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const userRef = doc(db, 'users', safeUid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return;
    const data = snap.data() as Record<string, unknown>;
    const prevCount = typeof data.loginCount === 'number' && Number.isFinite(data.loginCount)
      ? Math.max(0, Math.floor(data.loginCount))
      : 0;
    await updateDoc(userRef, {
      authProvider,
      lastLoginAtMs: Date.now(),
      loginCount: Math.min(prevCount + 1, 10000000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${safeUid}`);
  }
}

export async function recordUserLoginSession(
  uid: string,
  sessionId: string,
  authProvider: AuthProviderKind
): Promise<string> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  let safeSessId = sanitizeFirestoreId(sessionId, 'sess');
  const { deviceLabel, platform } = detectClientDeviceInfo();
  const nowMs = Date.now();
  const existingRef = doc(db, 'users', safeUid, 'sessions', safeSessId);

  try {
    const snap = await getDoc(existingRef);
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      if (data.status === 'active') {
        await updateDoc(existingRef, {
          deviceLabel,
          lastSeenAtMs: nowMs,
          updatedAt: serverTimestamp(),
        });
        return safeSessId;
      }
      // Terminal session cannot be reactivated per security rules; mint a new session ID
      safeSessId = getOrCreateClientSessionId(true);
    }

    const targetRef = doc(db, 'users', safeUid, 'sessions', safeSessId);
    await setDoc(targetRef, {
      ownerId: safeUid,
      sessionId: safeSessId,
      authProvider,
      deviceLabel,
      platform,
      status: 'active',
      createdAtMs: nowMs,
      lastSeenAtMs: nowMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return safeSessId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${safeUid}/sessions/${safeSessId}`);
  }
}

export async function markUserSessionStatus(
  uid: string,
  sessionId: string,
  status: 'signed_out' | 'revoked'
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  const safeSessId = sanitizeFirestoreId(sessionId, 'sess');
  const ref = doc(db, 'users', safeUid, 'sessions', safeSessId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    const data = snap.data() as Record<string, unknown>;
    if (data.status !== 'active') return;
    await updateDoc(ref, {
      status,
      lastSeenAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${safeUid}/sessions/${safeSessId}`);
  }
}

export function subscribeUserSessions(
  uid: string,
  onChange: (sessions: UserSessionRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeUid = sanitizeFirestoreId(uid, 'user');
  return onSnapshot(
    query(
      collection(db, 'users', safeUid, 'sessions'),
      where('ownerId', '==', safeUid),
      limit(25)
    ),
    (snap) => {
      const items: UserSessionRecord[] = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          const rawProv = String(data.authProvider || 'password');
          const authProvider: AuthProviderKind =
            rawProv === 'google' || rawProv === 'multi' ? rawProv : 'password';
          const rawPlatform = String(data.platform || 'desktop');
          const platform: UserSessionRecord['platform'] =
            rawPlatform === 'mobile' || rawPlatform === 'tablet' ? rawPlatform : 'desktop';
          const rawStatus = String(data.status || 'active');
          const status: UserSessionRecord['status'] =
            rawStatus === 'signed_out' || rawStatus === 'revoked' ? rawStatus : 'active';
          return {
            sessionId: String(data.sessionId || d.id),
            authProvider,
            deviceLabel: String(data.deviceLabel || 'Web Terminal'),
            platform,
            status,
            createdAtMs: Number(data.createdAtMs || 0),
            lastSeenAtMs: Number(data.lastSeenAtMs || 0),
          };
        })
        .sort((a, b) => b.lastSeenAtMs - a.lastSeenAtMs);
      onChange(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, `users/${safeUid}/sessions`);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

