import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Link2,
  Loader2,
  LogIn,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  TrendingDown,
  TrendingUp,
  Unplug,
  X,
  XCircle,
} from 'lucide-react';
import type { User as FirebaseUser } from '../firebase';
import {
  DEFAULT_MT5_RISK_POLICY,
  type Mt5AccountOverview,
  type Mt5Command,
  type Mt5ConnectionStatus,
  type Mt5PairingTicket,
  type Mt5Position,
  type Mt5TradeAction,
} from '../types/mt5';
import {
  approveMt5Command,
  calculateMt5RiskLots,
  disconnectMt5Account,
  fetchMt5AccountOverview,
  generateMt5PairingCode,
  mapChartSymbolToMt5,
  rejectMt5Command,
  rotateMt5DeviceToken,
  setMt5ExecutionMode,
  submitMt5Command,
  triggerMt5EmergencyStop,
  updateMt5RiskPolicy,
} from '../utils/mt5Client';
import { TRADIX_EA_DOWNLOAD_URL, TRADIX_EA_FILENAME } from '../utils/mt5Scripts';
import { useSwipeDownToClose } from '../hooks/useSwipeDownToClose';

interface MT5BrokerModalProps {
  activeChartSymbol: string;
  chartPrice: number;
  overview: Mt5AccountOverview;
  authUser: FirebaseUser | null;
  onOverviewChange: (next: Mt5AccountOverview) => void;
  onSelectSymbol?: (symbol: string) => void;
  onSignInGoogle?: () => void;
  onClose: () => void;
}

type ModalTab = 'signals' | 'risk' | 'history' | 'connect';
type OrderKind = 'market' | 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP';

function fmtMoney(val: number, currency = 'USD'): string {
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency === 'USD' ? `${sign}$${formatted}` : `${sign}${formatted} ${currency}`;
}

function formatStatusLabel(status: Mt5ConnectionStatus): { text: string; color: string } {
  switch (status) {
    case 'connected':
      return { text: 'Connected (Live Heartbeat)', color: 'var(--bullish)' };
    case 'paired':
      return { text: 'Paired (Awaiting Heartbeat)', color: 'var(--accent-primary)' };
    case 'stale':
      return { text: 'Stale Heartbeat (Protected)', color: '#d97706' };
    case 'disconnected':
      return { text: 'Disconnected', color: 'var(--text-muted)' };
    case 'revoked':
      return { text: 'Token Revoked', color: 'var(--bearish)' };
    default:
      return { text: 'Not Paired', color: 'var(--text-muted)' };
  }
}

export const MT5BrokerModal: React.FC<MT5BrokerModalProps> = ({
  activeChartSymbol,
  chartPrice,
  overview,
  authUser,
  onOverviewChange,
  onSelectSymbol,
  onSignInGoogle,
  onClose,
}) => {
  const swipe = useSwipeDownToClose({ onClose });
  const account = overview.account;
  const hasPairedAccount = Boolean(account && account.connectionStatus !== 'revoked');

  const [tab, setTab] = useState<ModalTab>(hasPairedAccount ? 'signals' : 'connect');
  const [syncBusy, setSyncBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Pairing & EA state
  const [pairingSuffix, setPairingSuffix] = useState(account?.symbolSuffix || '');
  const [pairingTicket, setPairingTicket] = useState<Mt5PairingTicket | null>(null);
  const [pairingBusy, setPairingBusy] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Order / Signal Ticket state
  const [mt5Symbol, setMt5Symbol] = useState(() =>
    mapChartSymbolToMt5(activeChartSymbol, account?.symbolSuffix || '')
  );
  const [orderKind, setOrderKind] = useState<OrderKind>('market');
  const [lots, setLots] = useState('0.10');
  const [riskPct, setRiskPct] = useState('1.0');
  const [triggerPrice, setTriggerPrice] = useState('');
  const [slInput, setSlInput] = useState('');
  const [tpInput, setTpInput] = useState('');
  const [commentInput, setCommentInput] = useState('TRADIX');
  const [tradeBusy, setTradeBusy] = useState(false);

  // Inline position SL/TP editor
  const [editingPosId, setEditingPosId] = useState<string | null>(null);
  const [editSl, setEditSl] = useState('');
  const [editTp, setEditTp] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Risk & Execution Mode state
  const [autoOptInChecked, setAutoOptInChecked] = useState(false);
  const [modeBusy, setModeBusy] = useState(false);
  const [riskForm, setRiskForm] = useState(() => ({
    maxVolumeLots: String(account?.riskPolicy.maxVolumeLots ?? DEFAULT_MT5_RISK_POLICY.maxVolumeLots),
    maxOpenPositions: String(
      account?.riskPolicy.maxOpenPositions ?? DEFAULT_MT5_RISK_POLICY.maxOpenPositions
    ),
    maxDailyLoss: String(account?.riskPolicy.maxDailyLoss ?? DEFAULT_MT5_RISK_POLICY.maxDailyLoss),
    requireStopLoss: account?.riskPolicy.requireStopLoss ?? DEFAULT_MT5_RISK_POLICY.requireStopLoss,
    allowedSymbolsText: (account?.riskPolicy.allowedSymbols || []).join(', '),
    commandTtlSec: String(account?.riskPolicy.commandTtlSec ?? DEFAULT_MT5_RISK_POLICY.commandTtlSec),
    heartbeatTimeoutSec: String(
      account?.riskPolicy.heartbeatTimeoutSec ?? DEFAULT_MT5_RISK_POLICY.heartbeatTimeoutSec
    ),
    symbolSuffix: account?.symbolSuffix || '',
    emergencyCloseAuthorized: Boolean(account?.emergencyCloseAuthorized),
  }));
  const [riskBusy, setRiskBusy] = useState(false);
  const [estopBusy, setEstopBusy] = useState(false);

  useEffect(() => {
    setMt5Symbol(mapChartSymbolToMt5(activeChartSymbol, account?.symbolSuffix || pairingSuffix));
  }, [activeChartSymbol, account?.symbolSuffix, pairingSuffix]);

  useEffect(() => {
    if (!account) return;
    setRiskForm({
      maxVolumeLots: String(account.riskPolicy.maxVolumeLots),
      maxOpenPositions: String(account.riskPolicy.maxOpenPositions),
      maxDailyLoss: String(account.riskPolicy.maxDailyLoss),
      requireStopLoss: account.riskPolicy.requireStopLoss,
      allowedSymbolsText: account.riskPolicy.allowedSymbols.join(', '),
      commandTtlSec: String(account.riskPolicy.commandTtlSec),
      heartbeatTimeoutSec: String(account.riskPolicy.heartbeatTimeoutSec),
      symbolSuffix: account.symbolSuffix || '',
      emergencyCloseAuthorized: Boolean(account.emergencyCloseAuthorized),
    });
  }, [account]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const floatingPnl = useMemo(
    () => overview.positions.reduce((sum, p) => sum + (p.profit || 0), 0),
    [overview.positions]
  );

  const pendingApprovals = useMemo(
    () => overview.commands.filter((c) => c.status === 'pending_approval'),
    [overview.commands]
  );

  const activeQueue = useMemo(
    () => overview.commands.filter((c) => c.status === 'queued' || c.status === 'acked'),
    [overview.commands]
  );

  const currency = account?.currency || 'USD';
  const statusInfo = formatStatusLabel(overview.connectionStatus);
  const eaEndpointUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/mt5` : 'https://your-domain/mt5';

  const refreshOverview = async () => {
    setSyncBusy(true);
    try {
      const next = await fetchMt5AccountOverview(account?.accountId);
      onOverviewChange(next);
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to refresh MT5 state.',
      });
    } finally {
      setSyncBusy(false);
    }
  };

  const handleGeneratePairingCode = async (createNew = false) => {
    setPairingBusy(true);
    setFeedback(null);
    try {
      const ticket = await generateMt5PairingCode({
        accountId: createNew ? undefined : account?.accountId,
        symbolSuffix: pairingSuffix.trim(),
        createNew,
      });
      setPairingTicket(ticket);
      await refreshOverview();
      setFeedback({
        tone: 'ok',
        text: 'Single-use pairing code generated (valid for 10 minutes). Paste it into TRADIX_EA.mq5.',
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to generate pairing code.',
      });
    } finally {
      setPairingBusy(false);
    }
  };

  const handleRotateToken = async () => {
    if (!account) return;
    setPairingBusy(true);
    setFeedback(null);
    try {
      const res = await rotateMt5DeviceToken(account.accountId);
      setPairingTicket({
        pairingCode: res.pairingCode,
        accountId: res.accountId,
        expiresAt: res.expiresAt,
        symbolSuffix: account.symbolSuffix,
        endpointUrl: eaEndpointUrl,
      });
      await refreshOverview();
      setFeedback({
        tone: 'ok',
        text: `Previous device token revoked (v${res.tokenVersion}). Enter the new pairing code into TRADIX_EA.mq5.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to rotate device token.',
      });
    } finally {
      setPairingBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (!account) return;
    setPairingBusy(true);
    setFeedback(null);
    try {
      await disconnectMt5Account({ accountId: account.accountId, revoke: true });
      setPairingTicket(null);
      await refreshOverview();
      setTab('connect');
      setFeedback({
        tone: 'ok',
        text: 'MT5 account disconnected and device token revoked.',
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to disconnect account.',
      });
    } finally {
      setPairingBusy(false);
    }
  };

  const handleAutoCalculateLots = () => {
    const equity = account?.equity || account?.balance || 0;
    const entry = orderKind === 'market' ? chartPrice : Number(triggerPrice) || chartPrice;
    const sl = Number(slInput);
    const pct = Number(riskPct);
    const computed = calculateMt5RiskLots({
      equity,
      riskPercent: pct,
      entryPrice: entry,
      stopLoss: sl,
      contractSize: mt5Symbol.includes('XAU') ? 100 : 100000,
      maxVolume: account?.riskPolicy.maxVolumeLots ?? 100,
    });
    if (computed !== null) {
      setLots(computed.toFixed(2));
      setFeedback({
        tone: 'ok',
        text: `Calculated ${computed.toFixed(2)} lots for ${pct}% equity risk.`,
      });
    } else {
      setFeedback({
        tone: 'err',
        text: 'Enter a valid Stop Loss price and connect an MT5 account with equity to size lots.',
      });
    }
  };

  const handleSubmitOrder = async (action: Mt5TradeAction, approveNow: boolean) => {
    if (!account) return;
    const vol = Number(lots);
    if (!Number.isFinite(vol) || vol <= 0) {
      setFeedback({ tone: 'err', text: 'Enter a valid lot volume (minimum 0.01).' });
      return;
    }
    const sl = slInput.trim() ? Number(slInput) : undefined;
    const tp = tpInput.trim() ? Number(tpInput) : undefined;
    const price = orderKind !== 'market' ? Number(triggerPrice) : undefined;
    if (orderKind !== 'market' && (!price || !Number.isFinite(price) || price <= 0)) {
      setFeedback({ tone: 'err', text: 'Pending orders require a positive trigger price.' });
      return;
    }

    setTradeBusy(true);
    setFeedback(null);
    try {
      const res = await submitMt5Command({
        accountId: account.accountId,
        action,
        symbol: mt5Symbol.trim().toUpperCase(),
        volume: vol,
        price,
        stopLoss: sl && Number.isFinite(sl) && sl > 0 ? sl : undefined,
        takeProfit: tp && Number.isFinite(tp) && tp > 0 ? tp : undefined,
        comment: commentInput.trim() || 'TRADIX',
        executionMode: account.executionMode,
        approveNow,
      });
      await refreshOverview();
      setFeedback({
        tone: 'ok',
        text:
          res.command.status === 'pending_approval'
            ? `Manual signal created (${res.command.commandId}). Approve it below to send to MT5.`
            : `Command ${res.command.commandId} queued for TRADIX_EA.mq5.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Command rejected by risk policy.',
      });
    } finally {
      setTradeBusy(false);
    }
  };

  const handleApproveCommand = async (cmd: Mt5Command) => {
    setActionBusyId(cmd.commandId);
    setFeedback(null);
    try {
      await approveMt5Command(cmd.commandId);
      await refreshOverview();
      setFeedback({
        tone: 'ok',
        text: `Approved ${cmd.action} ${cmd.symbol || cmd.positionId || ''}; awaiting EA pickup.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to approve command.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRejectCommand = async (cmd: Mt5Command) => {
    setActionBusyId(cmd.commandId);
    setFeedback(null);
    try {
      await rejectMt5Command(cmd.commandId);
      await refreshOverview();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Unable to cancel command.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handlePositionAction = async (
    pos: Mt5Position,
    action: 'CLOSE_POSITION' | 'MODIFY_POSITION',
    sl?: number,
    tp?: number
  ) => {
    if (!account) return;
    setActionBusyId(pos.id);
    setFeedback(null);
    try {
      const res = await submitMt5Command({
        accountId: account.accountId,
        action,
        symbol: pos.symbol,
        positionId: pos.id,
        stopLoss: sl,
        takeProfit: tp,
        executionMode: account.executionMode,
        approveNow: true,
      });
      setEditingPosId(null);
      await refreshOverview();
      setFeedback({
        tone: 'ok',
        text: `${action === 'CLOSE_POSITION' ? 'Close' : 'Modify'} command queued (${res.command.commandId}).`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Position command rejected.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleToggleExecutionMode = async (nextMode: 'MANUAL' | 'AUTOMATED') => {
    if (!account) return;
    if (nextMode === 'AUTOMATED' && !autoOptInChecked) {
      setFeedback({
        tone: 'err',
        text: 'Confirm the Automated Trading Opt-In checkbox before enabling AUTOMATED mode.',
      });
      return;
    }
    setModeBusy(true);
    setFeedback(null);
    try {
      await setMt5ExecutionMode({
        accountId: account.accountId,
        mode: nextMode,
        explicitOptIn: nextMode === 'AUTOMATED' ? autoOptInChecked : false,
      });
      await refreshOverview();
      setFeedback({
        tone: 'ok',
        text:
          nextMode === 'AUTOMATED'
            ? 'Automated execution enabled under your active risk policy guardrails.'
            : 'Switched back to MANUAL execution mode (customer approval required).',
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to change execution mode.',
      });
    } finally {
      setModeBusy(false);
    }
  };

  const handleSaveRiskPolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) return;
    setRiskBusy(true);
    setFeedback(null);
    try {
      const allowedSymbols = riskForm.allowedSymbolsText
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      await updateMt5RiskPolicy({
        accountId: account.accountId,
        maxVolumeLots: Number(riskForm.maxVolumeLots),
        maxOpenPositions: Number(riskForm.maxOpenPositions),
        maxDailyLoss: Number(riskForm.maxDailyLoss),
        requireStopLoss: riskForm.requireStopLoss,
        allowedSymbols,
        commandTtlSec: Number(riskForm.commandTtlSec),
        heartbeatTimeoutSec: Number(riskForm.heartbeatTimeoutSec),
        symbolSuffix: riskForm.symbolSuffix.trim(),
        emergencyCloseAuthorized: riskForm.emergencyCloseAuthorized,
      });
      await refreshOverview();
      setFeedback({ tone: 'ok', text: 'MT5 risk policy saved and enforced on server.' });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Failed to update risk policy.',
      });
    } finally {
      setRiskBusy(false);
    }
  };

  const handleEmergencyStop = async (active: boolean) => {
    if (!account) return;
    setEstopBusy(true);
    setFeedback(null);
    try {
      const res = await triggerMt5EmergencyStop({
        accountId: account.accountId,
        active,
        closeExistingPositions: false,
      });
      await refreshOverview();
      setFeedback({
        tone: active ? 'err' : 'ok',
        text: active
          ? `EMERGENCY STOP ACTIVE — cancelled ${res.cancelledCount} pending command(s). Existing broker positions were preserved untouched.`
          : 'Emergency stop cleared. Execution reset to MANUAL mode.',
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Emergency stop request failed.',
      });
    } finally {
      setEstopBusy(false);
    }
  };

  const handleExportExecutionsCsv = () => {
    const header = [
      'ExecutionID',
      'CommandID',
      'Mode',
      'Symbol',
      'Action',
      'RequestedLots',
      'FilledLots',
      'FillPrice',
      'Retcode',
      'Status',
      'RealizedPnL',
      'Time',
    ];
    const lines = [
      header.join(','),
      ...overview.executions.map((e) =>
        [
          e.executionId,
          e.commandId,
          e.executionMode,
          e.symbol,
          e.action,
          e.requestedVolume,
          e.filledVolume,
          e.fillPrice,
          e.retcode,
          e.status,
          e.realizedPnl.toFixed(2),
          new Date(e.executedAt).toISOString(),
        ].join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tradix-mt5-executions-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyText = async (text: string, which: 'url' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'url') {
        setCopiedUrl(true);
        window.setTimeout(() => setCopiedUrl(false), 1800);
      } else {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1800);
      }
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'var(--backdrop-scrim)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="TRADIX MetaTrader 5 Integration"
    >
      <div
        ref={swipe.panelRef}
        className="meridian-modal-enter w-full max-w-5xl max-h-[94dvh] sm:max-h-[89vh] flex flex-col rounded-t-2xl sm:rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-panel)',
          borderColor: 'var(--border-color)',
          boxShadow: 'var(--shadow-modal)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          className="sm:hidden flex justify-center pt-2 pb-1 shrink-0 touch-none"
          {...swipe.swipeHandlers}
        >
          <span className="w-10 h-1 rounded-full" style={{ backgroundColor: 'var(--border-strong)' }} />
        </div>

        {/* Header */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b shrink-0"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0"
              style={{
                backgroundColor: overview.connected ? 'var(--bullish-soft)' : 'var(--accent-soft)',
                borderColor: 'var(--border-color)',
                color: overview.connected ? 'var(--bullish)' : 'var(--accent-primary)',
              }}
            >
              <Link2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-bold tracking-tight truncate">
                  TRADIX MetaTrader 5 Connector
                </h2>
                {account && (
                  <span
                    className="text-[11px] font-mono-tabular font-semibold px-2 py-0.5 rounded border"
                    style={{
                      borderColor: 'var(--border-color)',
                      backgroundColor: 'var(--bg-panel)',
                      color: account.isDemo ? 'var(--accent-primary)' : 'var(--bearish)',
                    }}
                  >
                    {account.isDemo ? 'DEMO' : 'LIVE'}
                  </span>
                )}
              </div>
              <div
                className="flex flex-wrap items-center gap-1.5 text-[11px] truncate mt-0.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span className="font-semibold" style={{ color: statusInfo.color }}>
                  {statusInfo.text}
                </span>
                {account && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">
                      {account.brokerName}
                      {account.serverName ? ` (${account.serverName})` : ''}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">{account.maskedLogin}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">Mode: {account.executionMode}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {account && (
              <button
                type="button"
                disabled={estopBusy}
                onClick={() => handleEmergencyStop(!account.emergencyStop)}
                className="meridian-pressable h-9 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 text-white"
                style={{
                  backgroundColor: account.emergencyStop ? '#b45309' : 'var(--bearish)',
                }}
                title="Halt queued and new commands immediately without closing existing positions"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>{account.emergencyStop ? 'Resume Trading' : 'Emergency Stop'}</span>
              </button>
            )}
            {authUser && (
              <button
                type="button"
                onClick={refreshOverview}
                disabled={syncBusy}
                className="meridian-btn-secondary h-9 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
                title="Refresh MT5 heartbeat, positions, and execution logs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Sync</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="meridian-btn-icon w-9 h-9 shrink-0"
              aria-label="Close MetaTrader 5 modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Emergency Stop Banner */}
        {account?.emergencyStop && (
          <div
            className="px-4 sm:px-5 py-2.5 border-b flex items-center justify-between gap-3 text-xs font-medium shrink-0"
            style={{
              backgroundColor: 'var(--bearish-soft)',
              borderColor: 'var(--bearish)',
              color: 'var(--bearish)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Emergency Stop is active. All new and queued orders are blocked. Existing MT5 positions remain untouched.
              </span>
            </div>
          </div>
        )}

        {/* Account Metrics Strip */}
        {account && account.connectionStatus !== 'revoked' && (
          <div
            className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x border-b shrink-0"
            style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
          >
            <div className="px-4 py-2.5">
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Balance
              </div>
              <div className="text-sm font-semibold font-mono-tabular mt-0.5">
                {fmtMoney(account.balance, currency)}
              </div>
            </div>
            <div className="px-4 py-2.5" style={{ borderColor: 'var(--border-color)' }}>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Equity
              </div>
              <div className="text-sm font-semibold font-mono-tabular mt-0.5">
                {fmtMoney(account.equity, currency)}
              </div>
            </div>
            <div className="px-4 py-2.5" style={{ borderColor: 'var(--border-color)' }}>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Floating P&amp;L
              </div>
              <div
                className="text-sm font-semibold font-mono-tabular mt-0.5"
                style={{
                  color:
                    floatingPnl > 0
                      ? 'var(--bullish)'
                      : floatingPnl < 0
                        ? 'var(--bearish)'
                        : 'var(--text-primary)',
                }}
              >
                {floatingPnl >= 0 ? '+' : ''}
                {fmtMoney(floatingPnl, currency)}
              </div>
            </div>
            <div className="px-4 py-2.5" style={{ borderColor: 'var(--border-color)' }}>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Daily Loss Used
              </div>
              <div className="text-sm font-semibold font-mono-tabular mt-0.5">
                {fmtMoney(account.dailyLossUsed, currency)} / {fmtMoney(account.riskPolicy.maxDailyLoss, currency)}
              </div>
            </div>
            <div className="px-4 py-2.5 col-span-2 sm:col-span-1" style={{ borderColor: 'var(--border-color)' }}>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Last Heartbeat
              </div>
              <div className="text-xs font-semibold font-mono-tabular mt-1">
                {account.lastHeartbeatAt > 0
                  ? new Date(account.lastHeartbeatAt).toLocaleTimeString()
                  : 'Waiting for EA'}
              </div>
            </div>
          </div>
        )}

        {/* Tabs */}
        <div
          className="flex items-center gap-1 px-4 sm:px-5 py-2 border-b overflow-x-auto no-scrollbar shrink-0"
          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
        >
          {(
            [
              {
                id: 'signals',
                label: `Trade & Positions (${overview.positions.length})`,
              },
              {
                id: 'risk',
                label: `Mode & Risk (${account?.executionMode || 'MANUAL'})`,
              },
              {
                id: 'history',
                label: `History & Audit (${overview.executions.length})`,
              },
              {
                id: 'connect',
                label: hasPairedAccount ? 'Device & EA Setup' : 'Connect MT5',
              },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className="meridian-pressable h-9 px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Feedback alert */}
        {feedback && (
          <div className="px-4 sm:px-5 pt-3 shrink-0">
            <div
              className="text-xs font-medium px-3.5 py-2.5 rounded-lg border flex items-center justify-between gap-2"
              style={{
                borderColor: feedback.tone === 'ok' ? 'var(--bullish)' : 'var(--bearish)',
                backgroundColor:
                  feedback.tone === 'ok' ? 'var(--bullish-soft)' : 'var(--bearish-soft)',
                color: feedback.tone === 'ok' ? 'var(--bullish)' : 'var(--bearish)',
              }}
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="p-0.5 opacity-80 hover:opacity-100"
                aria-label="Dismiss notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5">
          {!authUser && (
            <div
              className="p-6 rounded-xl border text-center space-y-3"
              style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
            >
              <div className="text-sm font-semibold">Sign In Required for MT5 Pairing</div>
              <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-secondary)' }}>
                Customer-side MT5 device pairing binds revocable EA tokens to your verified account so no one else can view positions or submit execution commands.
              </p>
              {onSignInGoogle && (
                <button
                  type="button"
                  onClick={onSignInGoogle}
                  className="meridian-btn-primary h-10 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Sign in with Google</span>
                </button>
              )}
            </div>
          )}

          {authUser && tab === 'signals' && (
            <>
              {!hasPairedAccount || !account ? (
                <div
                  className="p-6 rounded-xl border text-center space-y-3"
                  style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
                >
                  <div className="text-sm font-semibold">No Paired MT5 Terminal</div>
                  <p className="text-xs max-w-lg mx-auto" style={{ color: 'var(--text-secondary)' }}>
                    Run <span className="font-mono-tabular font-semibold">TRADIX_EA.mq5</span> inside your own MetaTrader 5 terminal on Windows with zero VPS or third-party cloud fees. Pair your terminal first to queue orders and sync live positions.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTab('connect')}
                    className="meridian-btn-primary h-10 px-4 rounded-lg text-xs font-semibold"
                  >
                    Pair MetaTrader 5 Terminal
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-[330px_1fr] gap-5 items-start">
                  {/* Left: Command / Signal Ticket */}
                  <div
                    className="p-4 rounded-xl border space-y-3.5"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">
                        {account.executionMode === 'AUTOMATED'
                          ? 'Automated Order Dispatch'
                          : 'Manual Trade Signal'}
                      </span>
                      <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
                        Max {account.riskPolicy.maxVolumeLots} lots
                      </span>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        MT5 Broker Symbol (from {activeChartSymbol})
                      </span>
                      <input
                        type="text"
                        value={mt5Symbol}
                        onChange={(e) => setMt5Symbol(e.target.value.toUpperCase())}
                        placeholder="e.g. EURUSD or XAUUSD"
                        className="w-full h-10 px-3 rounded-lg border text-xs font-mono-tabular font-semibold focus:outline-none focus:border-[var(--accent-primary)]"
                        style={{
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-color)',
                        }}
                      />
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        Order Type
                      </span>
                      <select
                        value={orderKind}
                        onChange={(e) => setOrderKind(e.target.value as OrderKind)}
                        className="w-full h-10 px-3 rounded-lg border text-xs font-medium focus:outline-none focus:border-[var(--accent-primary)]"
                        style={{
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-color)',
                        }}
                      >
                        <option value="market">Market Execution</option>
                        <option value="BUY_LIMIT">Buy Limit</option>
                        <option value="SELL_LIMIT">Sell Limit</option>
                        <option value="BUY_STOP">Buy Stop</option>
                        <option value="SELL_STOP">Sell Stop</option>
                      </select>
                    </label>

                    {orderKind !== 'market' && (
                      <label className="block space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Trigger Price
                        </span>
                        <input
                          type="number"
                          step="any"
                          value={triggerPrice}
                          onChange={(e) => setTriggerPrice(e.target.value)}
                          placeholder={chartPrice > 0 ? String(chartPrice) : 'Entry price'}
                          className="w-full h-10 px-3 rounded-lg border text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                          style={{
                            backgroundColor: 'var(--bg-panel)',
                            borderColor: 'var(--border-color)',
                          }}
                        />
                      </label>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span style={{ color: 'var(--text-secondary)' }}>Volume (Lots)</span>
                        <span className="font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
                          Cap {account.riskPolicy.maxVolumeLots.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        value={lots}
                        onChange={(e) => setLots(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg border text-xs font-mono-tabular font-semibold focus:outline-none focus:border-[var(--accent-primary)]"
                        style={{
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-color)',
                        }}
                      />
                      <div className="grid grid-cols-5 gap-1">
                        {['0.01', '0.05', '0.10', '0.25', '0.50'].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setLots(preset)}
                            className="h-7 rounded border text-[11px] font-mono-tabular font-medium hover:bg-[var(--bg-surface-hover)]"
                            style={{
                              borderColor:
                                lots === preset ? 'var(--accent-primary)' : 'var(--border-color)',
                              backgroundColor:
                                lots === preset ? 'var(--accent-soft)' : 'var(--bg-panel)',
                              color:
                                lots === preset ? 'var(--accent-primary)' : 'var(--text-secondary)',
                            }}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Stop Loss {account.riskPolicy.requireStopLoss ? '(Required)' : ''}
                        </span>
                        <input
                          type="number"
                          step="any"
                          value={slInput}
                          onChange={(e) => setSlInput(e.target.value)}
                          placeholder={account.riskPolicy.requireStopLoss ? 'Required' : 'Optional'}
                          className="w-full h-10 px-3 rounded-lg border text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                          style={{
                            backgroundColor: 'var(--bg-panel)',
                            borderColor: 'var(--border-color)',
                          }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Take Profit
                        </span>
                        <input
                          type="number"
                          step="any"
                          value={tpInput}
                          onChange={(e) => setTpInput(e.target.value)}
                          placeholder="Optional"
                          className="w-full h-10 px-3 rounded-lg border text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                          style={{
                            backgroundColor: 'var(--bg-panel)',
                            borderColor: 'var(--border-color)',
                          }}
                        />
                      </label>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.25"
                        min="0.1"
                        max="25"
                        value={riskPct}
                        onChange={(e) => setRiskPct(e.target.value)}
                        className="w-20 h-9 px-2.5 rounded-lg border text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-primary)]"
                        style={{
                          backgroundColor: 'var(--bg-panel)',
                          borderColor: 'var(--border-color)',
                        }}
                        aria-label="Risk percent"
                      />
                      <button
                        type="button"
                        onClick={handleAutoCalculateLots}
                        className="meridian-btn-secondary flex-1 h-9 px-3 rounded-lg text-xs font-medium whitespace-nowrap"
                      >
                        Size Lots by % Risk
                      </button>
                    </div>

                    <input
                      type="text"
                      value={commentInput}
                      onChange={(e) => setCommentInput(e.target.value)}
                      placeholder="Order comment"
                      className="w-full h-9 px-3 rounded-lg border text-xs focus:outline-none focus:border-[var(--accent-primary)]"
                      style={{
                        backgroundColor: 'var(--bg-panel)',
                        borderColor: 'var(--border-color)',
                      }}
                    />

                    {orderKind === 'market' ? (
                      <div className="space-y-2 pt-1">
                        {account.executionMode === 'MANUAL' && (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={tradeBusy || account.emergencyStop}
                              onClick={() => handleSubmitOrder('SELL', false)}
                              className="meridian-btn-secondary h-9 rounded-lg text-xs font-semibold disabled:opacity-50"
                            >
                              Queue Sell Signal
                            </button>
                            <button
                              type="button"
                              disabled={tradeBusy || account.emergencyStop}
                              onClick={() => handleSubmitOrder('BUY', false)}
                              className="meridian-btn-secondary h-9 rounded-lg text-xs font-semibold disabled:opacity-50"
                            >
                              Queue Buy Signal
                            </button>
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            disabled={tradeBusy || account.emergencyStop}
                            onClick={() => handleSubmitOrder('SELL', true)}
                            className="meridian-pressable h-10 rounded-lg text-xs font-semibold text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
                            style={{ backgroundColor: 'var(--bearish)' }}
                          >
                            <TrendingDown className="w-4 h-4" />
                            <span>
                              {account.executionMode === 'AUTOMATED' ? 'Auto Sell' : 'Approve & Sell'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={tradeBusy || account.emergencyStop}
                            onClick={() => handleSubmitOrder('BUY', true)}
                            className="meridian-pressable h-10 rounded-lg text-xs font-semibold text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
                            style={{ backgroundColor: 'var(--bullish)' }}
                          >
                            <TrendingUp className="w-4 h-4" />
                            <span>
                              {account.executionMode === 'AUTOMATED' ? 'Auto Buy' : 'Approve & Buy'}
                            </span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={tradeBusy || account.emergencyStop}
                        onClick={() => handleSubmitOrder(orderKind, account.executionMode === 'AUTOMATED')}
                        className="meridian-btn-primary w-full h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        {tradeBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>
                          {account.executionMode === 'AUTOMATED'
                            ? `Auto Place ${orderKind.replace('_', ' ')}`
                            : `Queue ${orderKind.replace('_', ' ')} for Approval`}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Right: Pending Manual Signals + Active EA Queue + Open Positions */}
                  <div className="space-y-4 min-w-0">
                    {pendingApprovals.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-semibold">
                          Pending Manual Approval ({pendingApprovals.length})
                        </h3>
                        <div className="space-y-2">
                          {pendingApprovals.map((cmd) => {
                            const busy = actionBusyId === cmd.commandId;
                            return (
                              <div
                                key={cmd.commandId}
                                className="p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3"
                                style={{
                                  borderColor: 'var(--accent-primary)',
                                  backgroundColor: 'var(--accent-soft)',
                                }}
                              >
                                <div className="text-xs space-y-0.5">
                                  <div className="font-semibold">
                                    {cmd.action} {cmd.symbol || cmd.positionId} ·{' '}
                                    <span className="font-mono-tabular">
                                      {cmd.volume ? `${cmd.volume.toFixed(2)} lots` : 'Position'}
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
                                    SL {cmd.stopLoss ?? '—'} · TP {cmd.takeProfit ?? '—'} · Expires{' '}
                                    {new Date(cmd.expiresAt).toLocaleTimeString()}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleRejectCommand(cmd)}
                                    className="meridian-btn-secondary h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1"
                                  >
                                    <XCircle className="w-3.5 h-3.5" />
                                    <span>Reject</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy || account.emergencyStop}
                                    onClick={() => handleApproveCommand(cmd)}
                                    className="meridian-btn-primary h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>{busy ? 'Sending…' : 'Approve & Execute'}</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {activeQueue.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-semibold">
                          In-Flight EA Command Queue ({activeQueue.length})
                        </h3>
                        <div
                          className="border rounded-xl divide-y"
                          style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
                        >
                          {activeQueue.map((cmd) => (
                            <div
                              key={cmd.commandId}
                              className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                              style={{ borderColor: 'var(--border-color)' }}
                            >
                              <div className="min-w-0">
                                <span className="font-semibold">
                                  {cmd.action} {cmd.symbol || cmd.positionId}
                                </span>{' '}
                                <span className="font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
                                  {cmd.volume ? `${cmd.volume.toFixed(2)} lots` : ''} · {cmd.status.toUpperCase()}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRejectCommand(cmd)}
                                className="text-[11px] font-medium hover:underline"
                                style={{ color: 'var(--bearish)' }}
                              >
                                Cancel
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-xs font-semibold">
                          Open MT5 Positions ({overview.positions.length} / {account.riskPolicy.maxOpenPositions})
                        </h3>
                        <span className="text-[11px] font-mono-tabular" style={{ color: 'var(--text-muted)' }}>
                          Synced by EA
                        </span>
                      </div>

                      {overview.positions.length === 0 ? (
                        <div
                          className="p-5 rounded-xl border text-center text-xs"
                          style={{
                            borderColor: 'var(--border-color)',
                            backgroundColor: 'var(--bg-app)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          No open positions reported by TRADIX_EA.mq5.
                        </div>
                      ) : (
                        <div className="border rounded-xl overflow-x-auto" style={{ borderColor: 'var(--border-color)' }}>
                          <table className="w-full text-xs border-collapse">
                            <thead>
                              <tr
                                className="border-b text-[11px]"
                                style={{
                                  borderColor: 'var(--border-color)',
                                  backgroundColor: 'var(--bg-sidebar)',
                                  color: 'var(--text-secondary)',
                                }}
                              >
                                <th className="text-left font-medium px-3 py-2">Symbol</th>
                                <th className="text-left font-medium px-2 py-2">Side</th>
                                <th className="text-right font-medium px-2 py-2">Lots</th>
                                <th className="text-right font-medium px-2 py-2">Open</th>
                                <th className="text-right font-medium px-2 py-2">SL / TP</th>
                                <th className="text-right font-medium px-2 py-2">P&amp;L</th>
                                <th className="text-right font-medium px-3 py-2">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                              {overview.positions.map((pos) => {
                                const isEditing = editingPosId === pos.id;
                                const busy = actionBusyId === pos.id;
                                return (
                                  <React.Fragment key={pos.id}>
                                    <tr className="hover:bg-[var(--bg-surface-hover)]">
                                      <td className="px-3 py-2.5 font-semibold whitespace-nowrap">
                                        <button
                                          type="button"
                                          onClick={() => onSelectSymbol?.(pos.symbol)}
                                          className="hover:underline"
                                        >
                                          {pos.symbol}
                                        </button>
                                      </td>
                                      <td
                                        className="px-2 py-2.5 font-semibold uppercase whitespace-nowrap"
                                        style={{
                                          color: pos.side === 'buy' ? 'var(--bullish)' : 'var(--bearish)',
                                        }}
                                      >
                                        {pos.side}
                                      </td>
                                      <td className="px-2 py-2.5 text-right font-mono-tabular">
                                        {pos.volume.toFixed(2)}
                                      </td>
                                      <td className="px-2 py-2.5 text-right font-mono-tabular">
                                        {pos.openPrice}
                                      </td>
                                      <td
                                        className="px-2 py-2.5 text-right font-mono-tabular text-[11px]"
                                        style={{ color: 'var(--text-secondary)' }}
                                      >
                                        {pos.stopLoss || '—'} / {pos.takeProfit || '—'}
                                      </td>
                                      <td
                                        className="px-2 py-2.5 text-right font-mono-tabular font-semibold whitespace-nowrap"
                                        style={{
                                          color: pos.profit >= 0 ? 'var(--bullish)' : 'var(--bearish)',
                                        }}
                                      >
                                        {pos.profit >= 0 ? '+' : ''}
                                        {fmtMoney(pos.profit, currency)}
                                      </td>
                                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                                        <div className="inline-flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              if (isEditing) {
                                                setEditingPosId(null);
                                              } else {
                                                setEditingPosId(pos.id);
                                                setEditSl(pos.stopLoss ? String(pos.stopLoss) : '');
                                                setEditTp(pos.takeProfit ? String(pos.takeProfit) : '');
                                              }
                                            }}
                                            className="px-2 py-1 rounded border text-[11px] font-medium hover:bg-[var(--bg-surface)]"
                                            style={{ borderColor: 'var(--border-color)' }}
                                          >
                                            SL/TP
                                          </button>
                                          <button
                                            type="button"
                                            disabled={busy}
                                            onClick={() => handlePositionAction(pos, 'CLOSE_POSITION')}
                                            className="px-2 py-1 rounded text-[11px] font-semibold text-white disabled:opacity-50"
                                            style={{ backgroundColor: 'var(--bearish)' }}
                                          >
                                            {busy ? '…' : 'Close'}
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                    {isEditing && (
                                      <tr style={{ backgroundColor: 'var(--bg-app)' }}>
                                        <td colSpan={7} className="px-3 py-2">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <input
                                              type="number"
                                              step="any"
                                              value={editSl}
                                              onChange={(e) => setEditSl(e.target.value)}
                                              placeholder="Stop Loss"
                                              className="w-32 h-8 px-2.5 rounded border text-xs font-mono-tabular"
                                              style={{
                                                backgroundColor: 'var(--bg-panel)',
                                                borderColor: 'var(--border-color)',
                                              }}
                                            />
                                            <input
                                              type="number"
                                              step="any"
                                              value={editTp}
                                              onChange={(e) => setEditTp(e.target.value)}
                                              placeholder="Take Profit"
                                              className="w-32 h-8 px-2.5 rounded border text-xs font-mono-tabular"
                                              style={{
                                                backgroundColor: 'var(--bg-panel)',
                                                borderColor: 'var(--border-color)',
                                              }}
                                            />
                                            <button
                                              type="button"
                                              disabled={busy}
                                              onClick={() =>
                                                handlePositionAction(
                                                  pos,
                                                  'MODIFY_POSITION',
                                                  editSl.trim() ? Number(editSl) : 0,
                                                  editTp.trim() ? Number(editTp) : 0
                                                )
                                              }
                                              className="meridian-btn-primary h-8 px-3 rounded text-xs font-semibold"
                                            >
                                              Queue Modify
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setEditingPosId(null)}
                                              className="meridian-btn-secondary h-8 px-2.5 rounded text-xs"
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        </td>
                                      </tr>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {authUser && tab === 'risk' && (
            <>
              {!account ? (
                <div
                  className="p-6 rounded-xl border text-center text-xs"
                  style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }}
                >
                  Pair an MT5 terminal first to configure execution modes and risk guardrails.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {/* Execution Mode Card */}
                  <div
                    className="p-4 rounded-xl border space-y-4"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
                  >
                    <div className="flex items-center gap-2">
                      <Sliders className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                      <h3 className="text-xs font-bold uppercase tracking-wider">Execution Mode</h3>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        disabled={modeBusy}
                        onClick={() => handleToggleExecutionMode('MANUAL')}
                        className="p-3 rounded-xl border text-left space-y-1 transition-colors"
                        style={{
                          borderColor:
                            account.executionMode === 'MANUAL'
                              ? 'var(--accent-primary)'
                              : 'var(--border-color)',
                          backgroundColor:
                            account.executionMode === 'MANUAL'
                              ? 'var(--accent-soft)'
                              : 'var(--bg-panel)',
                        }}
                      >
                        <div className="text-xs font-bold">MANUAL (Default)</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Displays signal details and requires customer approval before dispatch.
                        </div>
                      </button>

                      <div
                        className="p-3 rounded-xl border text-left space-y-1"
                        style={{
                          borderColor:
                            account.executionMode === 'AUTOMATED'
                              ? 'var(--bullish)'
                              : 'var(--border-color)',
                          backgroundColor:
                            account.executionMode === 'AUTOMATED'
                              ? 'var(--bullish-soft)'
                              : 'var(--bg-panel)',
                        }}
                      >
                        <div className="text-xs font-bold">AUTOMATED</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Dispatches validated commands automatically inside strict risk caps.
                        </div>
                      </div>
                    </div>

                    {account.executionMode === 'MANUAL' && (
                      <div
                        className="p-3 rounded-lg border space-y-2.5 text-xs"
                        style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-panel)' }}
                      >
                        <label className="flex items-start gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={autoOptInChecked}
                            onChange={(e) => setAutoOptInChecked(e.target.checked)}
                            className="mt-0.5"
                          />
                          <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                            I explicitly opt in to automated MT5 execution, accept real-market execution risk, and verify I have tested with a Demo account first.
                          </span>
                        </label>
                        <button
                          type="button"
                          disabled={modeBusy || !autoOptInChecked || account.emergencyStop}
                          onClick={() => handleToggleExecutionMode('AUTOMATED')}
                          className="meridian-btn-primary h-9 px-3.5 rounded-lg text-xs font-semibold disabled:opacity-50"
                        >
                          {modeBusy ? 'Updating…' : 'Enable Automated Mode'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Risk Policy Card */}
                  <form
                    onSubmit={handleSaveRiskPolicy}
                    className="p-4 rounded-xl border space-y-3.5"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
                  >
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
                      <h3 className="text-xs font-bold uppercase tracking-wider">Server &amp; EA Risk Guardrails</h3>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Max Volume (Lots)
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max="100"
                          value={riskForm.maxVolumeLots}
                          onChange={(e) => setRiskForm((f) => ({ ...f, maxVolumeLots: e.target.value }))}
                          className="w-full h-9 px-3 rounded-lg border text-xs font-mono-tabular"
                          style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Max Open Positions
                        </span>
                        <input
                          type="number"
                          min="1"
                          max="100"
                          value={riskForm.maxOpenPositions}
                          onChange={(e) => setRiskForm((f) => ({ ...f, maxOpenPositions: e.target.value }))}
                          className="w-full h-9 px-3 rounded-lg border text-xs font-mono-tabular"
                          style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Max Daily Loss ({currency})
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="10"
                          value={riskForm.maxDailyLoss}
                          onChange={(e) => setRiskForm((f) => ({ ...f, maxDailyLoss: e.target.value }))}
                          className="w-full h-9 px-3 rounded-lg border text-xs font-mono-tabular"
                          style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Command TTL (sec)
                        </span>
                        <input
                          type="number"
                          min="10"
                          max="600"
                          value={riskForm.commandTtlSec}
                          onChange={(e) => setRiskForm((f) => ({ ...f, commandTtlSec: e.target.value }))}
                          className="w-full h-9 px-3 rounded-lg border text-xs font-mono-tabular"
                          style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Heartbeat Timeout (sec)
                        </span>
                        <input
                          type="number"
                          min="10"
                          max="300"
                          value={riskForm.heartbeatTimeoutSec}
                          onChange={(e) => setRiskForm((f) => ({ ...f, heartbeatTimeoutSec: e.target.value }))}
                          className="w-full h-9 px-3 rounded-lg border text-xs font-mono-tabular"
                          style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          Broker Symbol Suffix
                        </span>
                        <input
                          type="text"
                          value={riskForm.symbolSuffix}
                          onChange={(e) => setRiskForm((f) => ({ ...f, symbolSuffix: e.target.value }))}
                          placeholder="e.g. .m or .raw"
                          className="w-full h-9 px-3 rounded-lg border text-xs font-mono-tabular"
                          style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                        />
                      </label>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        Allowed Symbols (comma-separated, leave blank for any symbol)
                      </span>
                      <input
                        type="text"
                        value={riskForm.allowedSymbolsText}
                        onChange={(e) =>
                          setRiskForm((f) => ({ ...f, allowedSymbolsText: e.target.value.toUpperCase() }))
                        }
                        placeholder="e.g. EURUSD, XAUUSD, US500"
                        className="w-full h-9 px-3 rounded-lg border text-xs font-mono-tabular"
                        style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                      />
                    </label>

                    <div className="space-y-2 pt-1">
                      <label className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={riskForm.requireStopLoss}
                          onChange={(e) =>
                            setRiskForm((f) => ({ ...f, requireStopLoss: e.target.checked }))
                          }
                        />
                        <span>Require Stop Loss on every opening order</span>
                      </label>
                      <label className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={riskForm.emergencyCloseAuthorized}
                          onChange={(e) =>
                            setRiskForm((f) => ({
                              ...f,
                              emergencyCloseAuthorized: e.target.checked,
                            }))
                          }
                        />
                        <span style={{ color: 'var(--text-secondary)' }}>
                          Separately authorize Emergency Stop to close open positions when explicitly requested
                        </span>
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={riskBusy}
                      className="meridian-btn-primary h-9 px-4 rounded-lg text-xs font-semibold"
                    >
                      {riskBusy ? 'Saving…' : 'Save Risk Policy'}
                    </button>
                  </form>
                </div>
              )}
            </>
          )}

          {authUser && tab === 'history' && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold">
                    Execution History ({overview.executions.length})
                  </h3>
                  {overview.executions.length > 0 && (
                    <button
                      type="button"
                      onClick={handleExportExecutionsCsv}
                      className="meridian-btn-secondary h-8 px-3 rounded-lg text-xs font-medium flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export CSV</span>
                    </button>
                  )}
                </div>

                {overview.executions.length === 0 ? (
                  <div
                    className="p-6 rounded-xl border text-center text-xs"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)', color: 'var(--text-muted)' }}
                  >
                    No MT5 executions recorded yet.
                  </div>
                ) : (
                  <div className="border rounded-xl overflow-x-auto" style={{ borderColor: 'var(--border-color)' }}>
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr
                          className="border-b text-[11px]"
                          style={{
                            borderColor: 'var(--border-color)',
                            backgroundColor: 'var(--bg-sidebar)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          <th className="text-left font-medium px-3 py-2">Time</th>
                          <th className="text-left font-medium px-2 py-2">Mode</th>
                          <th className="text-left font-medium px-2 py-2">Symbol</th>
                          <th className="text-left font-medium px-2 py-2">Action</th>
                          <th className="text-right font-medium px-2 py-2">Lots</th>
                          <th className="text-right font-medium px-2 py-2">Fill</th>
                          <th className="text-left font-medium px-2 py-2">Status</th>
                          <th className="text-right font-medium px-3 py-2">Retcode</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                        {overview.executions.map((ex) => (
                          <tr key={ex.executionId} className="hover:bg-[var(--bg-surface-hover)]">
                            <td className="px-3 py-2 font-mono-tabular text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                              {new Date(ex.executedAt).toLocaleString()}
                            </td>
                            <td className="px-2 py-2 font-mono-tabular text-[11px]">{ex.executionMode}</td>
                            <td className="px-2 py-2 font-semibold">{ex.symbol || '—'}</td>
                            <td className="px-2 py-2 font-mono-tabular">{ex.action}</td>
                            <td className="px-2 py-2 text-right font-mono-tabular">
                              {ex.filledVolume.toFixed(2)}
                            </td>
                            <td className="px-2 py-2 text-right font-mono-tabular">{ex.fillPrice || '—'}</td>
                            <td
                              className="px-2 py-2 font-semibold uppercase"
                              style={{
                                color: ex.status === 'filled' ? 'var(--bullish)' : 'var(--bearish)',
                              }}
                            >
                              {ex.status}
                              {ex.errorMessage ? ` · ${ex.errorMessage}` : ''}
                            </td>
                            <td className="px-3 py-2 text-right font-mono-tabular">{ex.retcode}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold">Security &amp; Operations Audit Log</h3>
                {overview.auditLogs.length === 0 ? (
                  <div
                    className="p-5 rounded-xl border text-center text-xs"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)', color: 'var(--text-muted)' }}
                  >
                    Audit log entries will appear after generating a pairing code.
                  </div>
                ) : (
                  <div
                    className="border rounded-xl divide-y max-h-60 overflow-y-auto"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
                  >
                    {overview.auditLogs.map((log) => (
                      <div
                        key={log.id}
                        className="px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                        style={{ borderColor: 'var(--border-color)' }}
                      >
                        <div className="min-w-0">
                          <span className="font-mono-tabular font-semibold uppercase text-[11px]" style={{ color: 'var(--accent-primary)' }}>
                            [{log.actor}] {log.event}
                          </span>
                          <span className="ml-2" style={{ color: 'var(--text-secondary)' }}>
                            {log.detail}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono-tabular shrink-0" style={{ color: 'var(--text-muted)' }}>
                          {new Date(log.createdAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {authUser && tab === 'connect' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              {/* Step 1 & 2: Download EA & WebRequest */}
              <div
                className="p-4 rounded-xl border space-y-4"
                style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
              >
                <div className="space-y-1">
                  <div className="text-xs font-bold">1. Install TRADIX_EA.mq5 on Your Windows MT5</div>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Customer-side execution runs directly inside your own MetaTrader 5 terminal (₹0 infrastructure cost). Your broker trading password never leaves MT5.
                  </p>
                </div>

                <a
                  href={TRADIX_EA_DOWNLOAD_URL}
                  download={TRADIX_EA_FILENAME}
                  className="meridian-btn-primary h-10 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  <span>Download {TRADIX_EA_FILENAME}</span>
                </a>

                <div
                  className="p-3 rounded-lg border space-y-2 text-xs"
                  style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-panel)' }}
                >
                  <div className="font-semibold">2. Allow HTTPS WebRequest in MetaTrader 5</div>
                  <ol className="list-decimal list-inside space-y-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    <li>In MT5, open <strong>Tools → Options → Expert Advisors</strong>.</li>
                    <li>Enable <strong>Allow Algorithmic Trading</strong> and <strong>Allow WebRequest for listed URL</strong>.</li>
                    <li>Add this exact backend URL to the allowlist and set it as <code>InpBackendUrl</code>:</li>
                  </ol>
                  <div className="flex items-center gap-2 pt-1">
                    <code
                      className="flex-1 px-2.5 py-1.5 rounded border text-[11px] font-mono-tabular truncate"
                      style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
                    >
                      {eaEndpointUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText(eaEndpointUrl, 'url')}
                      className="meridian-btn-secondary h-8 px-2.5 rounded text-xs inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Step 3: Device Pairing & Lifecycle */}
              <div
                className="p-4 rounded-xl border space-y-4"
                style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-app)' }}
              >
                <div className="space-y-1">
                  <div className="text-xs font-bold">3. Pair Device with Single-Use Code</div>
                  <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Generate a 10-minute single-use code, attach <code>TRADIX_EA</code> to any MT5 chart, and paste the code into <code>InpPairingCode</code>.
                  </p>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    Optional Broker Symbol Suffix (e.g. <code>.m</code>, <code>.raw</code>)
                  </span>
                  <input
                    type="text"
                    value={pairingSuffix}
                    onChange={(e) => setPairingSuffix(e.target.value)}
                    placeholder="Leave blank if standard (EURUSD, XAUUSD)"
                    className="w-full h-9 px-3 rounded-lg border text-xs font-mono-tabular"
                    style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                  />
                </label>

                <button
                  type="button"
                  disabled={pairingBusy}
                  onClick={() => handleGeneratePairingCode(false)}
                  className="meridian-btn-primary w-full h-10 rounded-lg text-xs font-semibold flex items-center justify-center gap-2"
                >
                  {pairingBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                  <span>Generate Pairing Code</span>
                </button>

                {pairingTicket && (
                  <div
                    className="p-3.5 rounded-xl border space-y-2"
                    style={{ borderColor: 'var(--accent-primary)', backgroundColor: 'var(--accent-soft)' }}
                  >
                    <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-primary)' }}>
                      Single-Use Pairing Code (expires {new Date(pairingTicket.expiresAt).toLocaleTimeString()})
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-lg font-bold font-mono-tabular tracking-widest">
                        {pairingTicket.pairingCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText(pairingTicket.pairingCode, 'code')}
                        className="meridian-btn-secondary h-8 px-2.5 rounded text-xs inline-flex items-center gap-1"
                      >
                        {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {account && (
                  <div
                    className="p-3.5 rounded-xl border space-y-3"
                    style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-panel)' }}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold">Paired Device Controls</span>
                      <span className="font-mono-tabular text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Token {account.tokenPrefix}… (v{account.tokenVersion})
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={pairingBusy}
                        onClick={handleRotateToken}
                        className="meridian-btn-secondary h-9 px-3 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5"
                      >
                        <RotateCw className="w-3.5 h-3.5" />
                        <span>Rotate Token</span>
                      </button>
                      <button
                        type="button"
                        disabled={pairingBusy}
                        onClick={handleDisconnect}
                        className="meridian-pressable h-9 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5"
                        style={{
                          borderColor: 'var(--bearish)',
                          color: 'var(--bearish)',
                          backgroundColor: 'var(--bearish-soft)',
                        }}
                      >
                        <Unplug className="w-3.5 h-3.5" />
                        <span>Disconnect &amp; Revoke</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
