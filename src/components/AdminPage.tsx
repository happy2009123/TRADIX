import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Check,
  FileText,
  LayoutDashboard,
  Megaphone,
  RefreshCw,
  Search,
  Shield,
  Sliders,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from '../firebase';
import { BrandMark } from './BrandMark';
import { FloatingAnnouncement } from './FloatingAnnouncement';
import {
  addAdminMember,
  AdminAuditLogRecord,
  AdminMemberRecord,
  AdminPlatformConfig,
  AdminUserDetailData,
  AdminUserSummary,
  DEFAULT_PLATFORM_CONFIG,
  deleteUserSubcollectionDoc,
  fetchAdminLogs,
  fetchAdminMembers,
  fetchAdminUsers,
  fetchPlatformConfig,
  inspectUserSubcollections,
  PRIMARY_ADMIN_EMAIL,
  removeAdminMember,
  savePlatformConfig,
  updateAdminUserWorkspace,
} from '../utils/adminService';

type AdminTab = 'overview' | 'announcements' | 'users' | 'config' | 'admins' | 'logs';

const ANNOUNCEMENT_TEMPLATES: Array<{
  label: string;
  tone: AdminPlatformConfig['announcementTone'];
  text: string;
}> = [
  {
    label: 'Maintenance',
    tone: 'warning',
    text: 'Scheduled maintenance is starting soon. Live charts remain viewable while sync may pause briefly.',
  },
  {
    label: 'Feature Update',
    tone: 'success',
    text: 'New update live: improved chart drawing alerts, backtesting controls, and paper trading analytics.',
  },
  {
    label: 'Market Notice',
    tone: 'info',
    text: 'Some stock and forex feeds may show delayed closes during weekend market hours.',
  },
];

interface AdminPageProps {
  authUser: FirebaseUser | null;
  isAdmin: boolean;
  checkingAdmin: boolean;
  onBackToChart: () => void;
  onSignInGoogle: () => void;
  onPlatformConfigUpdated?: (cfg: AdminPlatformConfig) => void;
}

function formatDateTime(ms: number): string {
  if (!ms) return '—';
  try {
    return new Date(ms).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatCurrency(val: number): string {
  return `$${Number(val || 0).toLocaleString(undefined, {
    maximumFractionDigits: 0,
  })}`;
}

export const AdminPage: React.FC<AdminPageProps> = ({
  authUser,
  isAdmin,
  checkingAdmin,
  onBackToChart,
  onSignInGoogle,
  onPlatformConfigUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [admins, setAdmins] = useState<AdminMemberRecord[]>([]);
  const [logs, setLogs] = useState<AdminAuditLogRecord[]>([]);
  const [config, setConfig] = useState<AdminPlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [configDraft, setConfigDraft] = useState<AdminPlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [announcementDraft, setAnnouncementDraft] = useState<{
    announcementEnabled: boolean;
    announcementText: string;
    announcementTone: AdminPlatformConfig['announcementTone'];
  }>({
    announcementEnabled: DEFAULT_PLATFORM_CONFIG.announcementEnabled,
    announcementText: DEFAULT_PLATFORM_CONFIG.announcementText,
    announcementTone: DEFAULT_PLATFORM_CONFIG.announcementTone,
  });
  const [symbolDraft, setSymbolDraft] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);

  // User search & inspector
  const [userSearch, setUserSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<AdminUserSummary | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editStartBal, setEditStartBal] = useState('100000');
  const [editBal, setEditBal] = useState('100000');
  const [savingUser, setSavingUser] = useState(false);
  const [userDetails, setUserDetails] = useState<AdminUserDetailData | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [detailSubTab, setDetailSubTab] = useState<'trades' | 'drawings' | 'alerts'>('trades');

  // Add admin form
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'admin' | 'super_admin'>('admin');
  const [savingAdmin, setSavingAdmin] = useState(false);

  // Audit log filter
  const [logFilter, setLogFilter] = useState<'all' | AdminAuditLogRecord['targetType']>('all');

  const showNotice = (text: string) => {
    setNoticeMsg(text);
    setErrorMsg(null);
    window.setTimeout(() => {
      setNoticeMsg((curr) => (curr === text ? null : curr));
    }, 3500);
  };

  const loadAllData = useCallback(async () => {
    if (!authUser || !isAdmin) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [uList, aList, lList, cfg] = await Promise.all([
        fetchAdminUsers(100),
        fetchAdminMembers(),
        fetchAdminLogs(50),
        fetchPlatformConfig(),
      ]);
      setUsers(uList);
      setAdmins(aList);
      setLogs(lList);
      setConfig(cfg);
      setConfigDraft(cfg);
      setAnnouncementDraft({
        announcementEnabled: cfg.announcementEnabled,
        announcementText: cfg.announcementText,
        announcementTone: cfg.announcementTone,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load admin data.');
    } finally {
      setLoading(false);
    }
  }, [authUser, isAdmin]);

  useEffect(() => {
    if (isAdmin && authUser) {
      void loadAllData();
    }
  }, [isAdmin, authUser, loadAllData]);

  const openUserInspector = async (u: AdminUserSummary) => {
    setSelectedUser(u);
    setEditName(u.displayName);
    setEditRole(u.workspaceRole);
    setEditStartBal(String(u.paperStartingBalance));
    setEditBal(String(u.paperBalance));
    setDetailSubTab('trades');
    setLoadingDetails(true);
    setUserDetails(null);
    try {
      const detail = await inspectUserSubcollections(u.userId);
      setUserDetails(detail);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to inspect user records.');
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser || !selectedUser) return;
    setSavingUser(true);
    setErrorMsg(null);
    try {
      await updateAdminUserWorkspace(authUser.uid, selectedUser.userId, {
        displayName: editName,
        workspaceRole: editRole,
        paperStartingBalance: Number(editStartBal),
        paperBalance: Number(editBal),
      });
      showNotice(`Saved changes for ${editName || selectedUser.userId}.`);
      await loadAllData();
      setSelectedUser((prev) =>
        prev
          ? {
              ...prev,
              displayName: editName.trim() || prev.displayName,
              workspaceRole: editRole.trim() || prev.workspaceRole,
              paperStartingBalance: Number(editStartBal) || prev.paperStartingBalance,
              paperBalance: Number(editBal) || prev.paperBalance,
            }
          : null
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update user workspace.');
    } finally {
      setSavingUser(false);
    }
  };

  const handleDeleteSubDoc = async (
    subcollection: 'drawings' | 'alerts' | 'paperTrades',
    docId: string,
    label: string
  ) => {
    if (!authUser || !selectedUser) return;
    setErrorMsg(null);
    try {
      await deleteUserSubcollectionDoc(authUser.uid, selectedUser.userId, subcollection, docId, label);
      setUserDetails((prev) => {
        if (!prev) return prev;
        return {
          drawings:
            subcollection === 'drawings' ? prev.drawings.filter((x) => x.id !== docId) : prev.drawings,
          alerts:
            subcollection === 'alerts' ? prev.alerts.filter((x) => x.id !== docId) : prev.alerts,
          paperTrades:
            subcollection === 'paperTrades'
              ? prev.paperTrades.filter((x) => x.id !== docId)
              : prev.paperTrades,
        };
      });
      showNotice(`Removed ${label}.`);
      const nextLogs = await fetchAdminLogs(50);
      setLogs(nextLogs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove record.');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) return;
    setSavingConfig(true);
    setErrorMsg(null);
    try {
      const merged: AdminPlatformConfig = {
        ...configDraft,
        announcementEnabled: config.announcementEnabled,
        announcementText: config.announcementText,
        announcementTone: config.announcementTone,
      };
      const saved = await savePlatformConfig(authUser.uid, merged);
      setConfig(saved);
      setConfigDraft(saved);
      onPlatformConfigUpdated?.(saved);
      showNotice('Platform settings saved and published.');
      const nextLogs = await fetchAdminLogs(50);
      setLogs(nextLogs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save platform settings.');
    } finally {
      setSavingConfig(false);
    }
  };

  const commitAnnouncement = async (
    next: {
      announcementEnabled: boolean;
      announcementText: string;
      announcementTone: AdminPlatformConfig['announcementTone'];
    },
    successText: string
  ) => {
    if (!authUser) return;
    setSavingAnnouncement(true);
    setErrorMsg(null);
    try {
      const saved = await savePlatformConfig(authUser.uid, {
        ...config,
        announcementEnabled: next.announcementEnabled,
        announcementText: next.announcementText,
        announcementTone: next.announcementTone,
      });
      setConfig(saved);
      setConfigDraft((prev) => ({
        ...prev,
        announcementEnabled: saved.announcementEnabled,
        announcementText: saved.announcementText,
        announcementTone: saved.announcementTone,
        updatedAtMs: saved.updatedAtMs,
        updatedByUid: saved.updatedByUid,
        exists: saved.exists,
      }));
      setAnnouncementDraft({
        announcementEnabled: saved.announcementEnabled,
        announcementText: saved.announcementText,
        announcementTone: saved.announcementTone,
      });
      onPlatformConfigUpdated?.(saved);
      showNotice(successText);
      const nextLogs = await fetchAdminLogs(50);
      setLogs(nextLogs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update announcement.');
    } finally {
      setSavingAnnouncement(false);
    }
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = announcementDraft.announcementText.trim();
    if (announcementDraft.announcementEnabled && !trimmed) {
      setErrorMsg('Enter an announcement message before publishing.');
      return;
    }
    await commitAnnouncement(
      {
        ...announcementDraft,
        announcementText: trimmed,
      },
      announcementDraft.announcementEnabled
        ? 'Announcement saved and live across the app.'
        : 'Announcement draft saved (currently hidden).'
    );
  };

  const handleToggleAnnouncementLive = async () => {
    const targetEnabled = !config.announcementEnabled;
    const textToUse = (announcementDraft.announcementText.trim() || config.announcementText.trim());
    if (targetEnabled && !textToUse) {
      setErrorMsg('Add a message first before publishing the banner.');
      return;
    }
    await commitAnnouncement(
      {
        announcementEnabled: targetEnabled,
        announcementText: textToUse,
        announcementTone: announcementDraft.announcementTone,
      },
      targetEnabled ? 'Announcement banner is now live.' : 'Announcement banner hidden.'
    );
  };

  const handleClearAnnouncement = async () => {
    await commitAnnouncement(
      {
        announcementEnabled: false,
        announcementText: '',
        announcementTone: 'info',
      },
      'Announcement cleared and hidden.'
    );
  };

  const handleAddFeaturedSymbol = () => {
    const clean = symbolDraft.trim().toUpperCase().replace(/[^A-Z0-9._\-]/g, '').slice(0, 24);
    if (!clean) return;
    if (configDraft.featuredSymbols.includes(clean)) {
      setSymbolDraft('');
      return;
    }
    if (configDraft.featuredSymbols.length >= 12) {
      setErrorMsg('Maximum 12 featured symbols allowed.');
      return;
    }
    setConfigDraft((prev) => ({ ...prev, featuredSymbols: [...prev.featuredSymbols, clean] }));
    setSymbolDraft('');
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) return;
    if (!newAdminUid.trim() || !newAdminEmail.trim()) {
      setErrorMsg('UID and email are required.');
      return;
    }
    setSavingAdmin(true);
    setErrorMsg(null);
    try {
      await addAdminMember(authUser.uid, {
        uid: newAdminUid.trim(),
        email: newAdminEmail.trim(),
        displayName: newAdminName.trim() || newAdminEmail.split('@')[0] || 'Admin',
        role: newAdminRole,
      });
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      setNewAdminRole('admin');
      showNotice('Admin access granted.');
      const [aList, lList] = await Promise.all([fetchAdminMembers(), fetchAdminLogs(50)]);
      setAdmins(aList);
      setLogs(lList);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add admin.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleRemoveAdmin = async (member: AdminMemberRecord) => {
    if (!authUser) return;
    setErrorMsg(null);
    try {
      await removeAdminMember(authUser.uid, member.uid, `${member.displayName} (${member.email})`);
      showNotice(`Revoked admin access for ${member.displayName}.`);
      const [aList, lList] = await Promise.all([fetchAdminMembers(), fetchAdminLogs(50)]);
      setAdmins(aList);
      setLogs(lList);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove admin.');
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.workspaceRole.toLowerCase().includes(q) ||
        u.userId.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredLogs = useMemo(() => {
    if (logFilter === 'all') return logs;
    return logs.filter((l) => l.targetType === logFilter);
  }, [logs, logFilter]);

  const totalPaperEquity = useMemo(
    () => users.reduce((sum, u) => sum + (Number.isFinite(u.paperBalance) ? u.paperBalance : 0), 0),
    [users]
  );

  // Loading / Auth / Access Guard States
  if (checkingAdmin) {
    return (
      <div
        className="fixed inset-0 h-dvh w-full flex flex-col items-center justify-center gap-3"
        style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
      >
        <BrandMark className="w-8 h-8" />
        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
          Checking administrator permissions…
        </p>
      </div>
    );
  }

  if (!authUser || !isAdmin) {
    return (
      <div
        className="fixed inset-0 h-dvh w-full flex items-center justify-center p-6"
        style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
      >
        <div
          className="w-full max-w-md rounded-lg border p-6 flex flex-col gap-4"
          style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
        >
          <div className="flex items-center gap-3">
            <Shield className="w-6 h-6 shrink-0" style={{ color: 'var(--bearish)' }} />
            <div>
              <h1 className="text-base font-semibold">Admin Access Required</h1>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                This console is restricted to authorized Meridian Chart administrators.
              </p>
            </div>
          </div>

          <div
            className="p-3 rounded border text-xs"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-color)',
              color: 'var(--text-secondary)',
            }}
          >
            {authUser ? (
              <span>
                Signed in as <strong style={{ color: 'var(--text-primary)' }}>{authUser.email}</strong>. This account does not have admin privileges.
              </span>
            ) : (
              <span>You are currently not signed in. Sign in with an authorized Google account to continue.</span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onBackToChart}
              className="h-9 px-4 rounded border text-xs font-medium whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
              style={{ borderColor: 'var(--border-color)' }}
            >
              Back to Chart
            </button>
            {!authUser && (
              <button
                type="button"
                onClick={onSignInGoogle}
                className="h-9 px-4 rounded text-xs font-semibold text-white whitespace-nowrap"
                style={{ backgroundColor: 'var(--accent-primary)' }}
              >
                Sign in with Google
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { id: 'announcements', label: 'Announcements', Icon: Megaphone },
    { id: 'users', label: 'Users', Icon: Users },
    { id: 'config', label: 'Platform Controls', Icon: Sliders },
    { id: 'admins', label: 'Admins', Icon: Shield },
    { id: 'logs', label: 'Audit Log', Icon: FileText },
  ];

  const activeNavLabel = navItems.find((n) => n.id === activeTab)?.label ?? 'Overview';

  return (
    <div
      className="fixed inset-0 h-dvh w-full flex flex-col md:flex-row overflow-hidden"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      {/* Left Sidebar (Desktop) */}
      <aside
        className="hidden md:flex flex-col w-60 border-r shrink-0 select-none"
        style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
      >
        <div
          className="h-12 px-4 flex items-center gap-2 border-b"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <BrandMark className="w-5 h-5 shrink-0" />
          <span className="text-sm font-bold tracking-tight whitespace-nowrap">Meridian</span>
          <span
            className="text-[11px] font-medium px-1.5 py-0.5 rounded"
            style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }}
          >
            Admin
          </span>
        </div>

        <nav className="flex-1 p-3 flex flex-col gap-1" aria-label="Admin navigation">
          {navItems.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className="flex items-center gap-2.5 h-9 px-3 rounded text-xs font-medium text-left transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t" style={{ borderColor: 'var(--border-color)' }}>
          <button
            type="button"
            onClick={onBackToChart}
            className="w-full h-9 px-3 rounded border text-xs font-medium flex items-center justify-center gap-2 hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
            style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Chart</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Header Bar */}
        <header
          className="min-h-[48px] px-4 pt-[env(safe-area-inset-top)] flex items-center justify-between gap-4 border-b shrink-0"
          style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
        >
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <button
              type="button"
              onClick={onBackToChart}
              className="md:hidden h-8 px-2.5 rounded border flex items-center gap-1 shrink-0"
              style={{ borderColor: 'var(--border-color)' }}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Chart</span>
            </button>
            <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
              Meridian / Admin /{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{activeNavLabel}</strong>
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void loadAllData()}
              disabled={loading}
              className="h-8 px-3 rounded border text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--bg-surface-hover)] disabled:opacity-50 whitespace-nowrap"
              style={{ borderColor: 'var(--border-color)' }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <span
              className="hidden sm:inline text-xs truncate max-w-[200px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              {authUser.email}
            </span>
          </div>
        </header>

        {/* Mobile Tab Strip */}
        <div
          className="md:hidden flex items-center gap-1 px-3 py-2 border-b overflow-x-auto shrink-0"
          style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
        >
          {navItems.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className="h-8 px-3 rounded text-xs font-medium whitespace-nowrap shrink-0"
              style={{
                backgroundColor: activeTab === id ? 'var(--accent-soft)' : 'transparent',
                color: activeTab === id ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <main className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6">
          <div className="max-w-6xl mx-auto flex flex-col gap-6">
            {errorMsg && (
              <div
                className="flex items-center justify-between gap-3 px-4 py-3 rounded border text-xs"
                style={{
                  backgroundColor: 'rgba(242, 54, 69, 0.08)',
                  borderColor: 'var(--bearish)',
                  color: 'var(--bearish)',
                }}
              >
                <span>{errorMsg}</span>
                <button type="button" onClick={() => setErrorMsg(null)} aria-label="Dismiss error">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {noticeMsg && (
              <div
                className="flex items-center gap-2 px-4 py-3 rounded border text-xs font-medium"
                style={{
                  backgroundColor: 'rgba(8, 153, 129, 0.08)',
                  borderColor: 'var(--bullish)',
                  color: 'var(--bullish)',
                }}
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>{noticeMsg}</span>
              </div>
            )}

            {/* OVERVIEW */}
            {activeTab === 'overview' && (
              <>
                <div>
                  <h1 className="text-lg font-semibold tracking-tight">Platform Overview</h1>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    Live Firestore metrics across trader workspaces, delegated access, and global settings.
                  </p>
                </div>

                {/* 4-Column Flat KPI Strip */}
                <div
                  className="grid grid-cols-2 lg:grid-cols-4 gap-px rounded border overflow-hidden"
                  style={{ backgroundColor: 'var(--border-color)', borderColor: 'var(--border-color)' }}
                >
                  {[
                    {
                      label: 'Synced Workspaces',
                      value: String(users.length),
                      detail: 'Up to 100 loaded',
                    },
                    {
                      label: 'Total Paper Cash',
                      value: formatCurrency(totalPaperEquity),
                      detail: `Default ${formatCurrency(config.defaultPaperStartingBalance)}`,
                    },
                    {
                      label: 'Administrators',
                      value: String(admins.length + 1),
                      detail: `${admins.length} delegated, 1 primary`,
                    },
                    {
                      label: 'Audit Events',
                      value: String(logs.length),
                      detail: 'Recent 50 records',
                    },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className="p-4"
                      style={{ backgroundColor: 'var(--bg-panel)' }}
                    >
                      <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {kpi.label}
                      </div>
                      <div className="text-2xl font-semibold font-mono-tabular mt-1">
                        {loading && users.length === 0 ? '—' : kpi.value}
                      </div>
                      <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                        {kpi.detail}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Live Platform Settings Summary */}
                  <section
                    className="rounded border overflow-hidden"
                    style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                  >
                    <div
                      className="px-4 py-3 border-b flex items-center justify-between"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <h2 className="text-sm font-semibold">Platform Configuration</h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('config')}
                        className="text-xs font-medium whitespace-nowrap"
                        style={{ color: 'var(--accent-primary)' }}
                      >
                        Edit settings
                      </button>
                    </div>
                    <div className="divide-y text-xs" style={{ borderColor: 'var(--border-color)' }}>
                      <div className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <span style={{ color: 'var(--text-secondary)' }}>Announcement banner</span>
                        <div className="flex items-center gap-3">
                          <span
                            className="font-medium capitalize"
                            style={{
                              color: config.announcementEnabled ? 'var(--bullish)' : 'var(--text-muted)',
                            }}
                          >
                            {config.announcementEnabled ? `Active (${config.announcementTone})` : 'Hidden'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveTab('announcements')}
                            className="text-xs font-medium whitespace-nowrap"
                            style={{ color: 'var(--accent-primary)' }}
                          >
                            Manage
                          </button>
                        </div>
                      </div>
                      <div className="px-4 py-2.5 flex items-center justify-between">
                        <span style={{ color: 'var(--text-secondary)' }}>Maintenance mode</span>
                        <span
                          className="font-medium"
                          style={{
                            color: config.maintenanceMode ? 'var(--bearish)' : 'var(--bullish)',
                          }}
                        >
                          {config.maintenanceMode ? 'Enabled' : 'Normal operation'}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex items-center justify-between">
                        <span style={{ color: 'var(--text-secondary)' }}>Guest access</span>
                        <span className="font-medium">
                          {config.allowGuestMode ? 'Allowed' : 'Google sign-in required'}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex items-center justify-between">
                        <span style={{ color: 'var(--text-secondary)' }}>Default paper balance</span>
                        <span className="font-mono-tabular font-medium">
                          {formatCurrency(config.defaultPaperStartingBalance)}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex items-center justify-between gap-4">
                        <span style={{ color: 'var(--text-secondary)' }}>Featured symbols</span>
                        <span className="font-mono-tabular text-right truncate">
                          {config.featuredSymbols.length > 0
                            ? config.featuredSymbols.join(', ')
                            : 'None'}
                        </span>
                      </div>
                    </div>
                  </section>

                  {/* Recent Audit Activity */}
                  <section
                    className="rounded border overflow-hidden"
                    style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                  >
                    <div
                      className="px-4 py-3 border-b flex items-center justify-between"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <h2 className="text-sm font-semibold">Recent Admin Activity</h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab('logs')}
                        className="text-xs font-medium whitespace-nowrap"
                        style={{ color: 'var(--accent-primary)' }}
                      >
                        View all
                      </button>
                    </div>
                    {logs.length === 0 ? (
                      <div className="p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                        No administrative changes logged yet.
                      </div>
                    ) : (
                      <div className="divide-y text-xs" style={{ borderColor: 'var(--border-color)' }}>
                        {logs.slice(0, 6).map((log) => (
                          <div key={log.id} className="px-4 py-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium truncate">{log.summary}</span>
                              <span
                                className="text-[11px] font-mono-tabular shrink-0"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {formatDateTime(log.createdAtMs)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                              <span>{log.action}</span>
                              <span style={{ color: 'var(--text-muted)' }}>{log.targetType}</span>
                              <span className="font-mono-tabular truncate" style={{ color: 'var(--text-muted)' }}>{log.targetId}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>

                {/* Recent Workspaces */}
                <section
                  className="rounded border overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                >
                  <div
                    className="px-4 py-3 border-b flex items-center justify-between"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    <h2 className="text-sm font-semibold">Recently Active Workspaces</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('users')}
                      className="text-xs font-medium whitespace-nowrap"
                      style={{ color: 'var(--accent-primary)' }}
                    >
                      Manage users
                    </button>
                  </div>
                  {users.length === 0 ? (
                    <div className="p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                      No synced user workspaces found yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr
                            className="border-b text-left"
                            style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
                          >
                            <th className="py-2 px-4 font-medium">Workspace</th>
                            <th className="py-2 px-4 font-medium">Desk Role</th>
                            <th className="py-2 px-4 font-medium">Layout</th>
                            <th className="py-2 px-4 font-medium text-right">Paper Cash</th>
                            <th className="py-2 px-4 font-medium text-right">Updated</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                          {users.slice(0, 5).map((u) => (
                            <tr
                              key={u.userId}
                              onClick={() => {
                                setActiveTab('users');
                                void openUserInspector(u);
                              }}
                              className="cursor-pointer hover:bg-[var(--bg-surface-hover)]"
                            >
                              <td className="py-2.5 px-4 font-medium">{u.displayName}</td>
                              <td className="py-2.5 px-4" style={{ color: 'var(--text-secondary)' }}>
                                {u.workspaceRole}
                              </td>
                              <td className="py-2.5 px-4 font-mono-tabular">
                                {u.layoutMode} ({u.paneCount}p)
                              </td>
                              <td className="py-2.5 px-4 font-mono-tabular text-right">
                                {formatCurrency(u.paperBalance)}
                              </td>
                              <td
                                className="py-2.5 px-4 font-mono-tabular text-right"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {formatDateTime(u.updatedAtMs)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </>
            )}

            {/* ANNOUNCEMENTS TAB */}
            {activeTab === 'announcements' && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <h1 className="text-lg font-semibold tracking-tight">Announcements</h1>
                    <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                      Publish, preview, update, or hide the global banner displayed to Meridian Chart users.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={savingAnnouncement}
                      onClick={() => void handleToggleAnnouncementLive()}
                      className="h-9 px-3.5 rounded border text-xs font-medium whitespace-nowrap hover:bg-[var(--bg-surface-hover)] disabled:opacity-50"
                      style={{
                        borderColor: config.announcementEnabled ? 'var(--bearish)' : 'var(--bullish)',
                        color: config.announcementEnabled ? 'var(--bearish)' : 'var(--bullish)',
                      }}
                    >
                      {config.announcementEnabled ? 'Hide Live Banner' : 'Publish Now'}
                    </button>
                    <button
                      type="button"
                      disabled={
                        savingAnnouncement ||
                        (!config.announcementEnabled &&
                          !config.announcementText &&
                          !announcementDraft.announcementText)
                      }
                      onClick={() => void handleClearAnnouncement()}
                      className="h-9 px-3 rounded border text-xs font-medium whitespace-nowrap hover:bg-[var(--bg-surface-hover)] disabled:opacity-40"
                      style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Current Broadcast Status */}
                <div
                  className="grid grid-cols-1 sm:grid-cols-3 gap-px rounded border overflow-hidden"
                  style={{ backgroundColor: 'var(--border-color)', borderColor: 'var(--border-color)' }}
                >
                  <div className="p-4" style={{ backgroundColor: 'var(--bg-panel)' }}>
                    <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Banner Status
                    </div>
                    <div
                      className="text-lg font-semibold mt-1"
                      style={{
                        color: config.announcementEnabled ? 'var(--bullish)' : 'var(--text-muted)',
                      }}
                    >
                      {config.announcementEnabled ? 'Live' : 'Hidden'}
                    </div>
                  </div>
                  <div className="p-4" style={{ backgroundColor: 'var(--bg-panel)' }}>
                    <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Active Tone
                    </div>
                    <div className="text-lg font-semibold capitalize mt-1">
                      {config.announcementTone}
                    </div>
                  </div>
                  <div className="p-4" style={{ backgroundColor: 'var(--bg-panel)' }}>
                    <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      Last Updated
                    </div>
                    <div className="text-sm font-medium font-mono-tabular mt-1.5">
                      {formatDateTime(config.updatedAtMs || 0)}
                    </div>
                  </div>
                </div>

                <form onSubmit={handleSaveAnnouncement} className="flex flex-col gap-5">
                  <section
                    className="rounded border p-5 flex flex-col gap-4"
                    style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold">Compose Broadcast Banner</h2>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {ANNOUNCEMENT_TEMPLATES.map((tpl) => (
                          <button
                            key={tpl.label}
                            type="button"
                            onClick={() =>
                              setAnnouncementDraft({
                                announcementEnabled: true,
                                announcementTone: tpl.tone,
                                announcementText: tpl.text,
                              })
                            }
                            className="h-7 px-2.5 rounded border text-[11px] font-medium hover:bg-[var(--bg-surface-hover)] whitespace-nowrap"
                            style={{ borderColor: 'var(--border-color)', color: 'var(--text-secondary)' }}
                          >
                            {tpl.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={announcementDraft.announcementEnabled}
                        onChange={(e) =>
                          setAnnouncementDraft((prev) => ({
                            ...prev,
                            announcementEnabled: e.target.checked,
                          }))
                        }
                        className="w-4 h-4 accent-[var(--accent-primary)]"
                      />
                      <span>Display announcement banner across the app</span>
                    </label>

                    <label className="flex flex-col gap-1.5 text-xs">
                      <span className="flex items-center justify-between" style={{ color: 'var(--text-secondary)' }}>
                        <span>Announcement Message</span>
                        <span className="font-mono-tabular">
                          {announcementDraft.announcementText.length}/240
                        </span>
                      </span>
                      <textarea
                        rows={3}
                        maxLength={240}
                        value={announcementDraft.announcementText}
                        onChange={(e) =>
                          setAnnouncementDraft((prev) => ({
                            ...prev,
                            announcementText: e.target.value,
                          }))
                        }
                        placeholder="e.g. BTC feed upgraded | Separate multiple headlines with | to scroll them across the bar"
                        className="p-3 rounded border text-xs leading-relaxed resize-y"
                        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                      />
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Tip: Separate multiple updates with <span className="font-mono-tabular">|</span> to display diamond dividers across the scrolling bar.
                      </span>
                    </label>

                    <div className="flex flex-col gap-1.5 text-xs">
                      <span style={{ color: 'var(--text-secondary)' }}>Banner Tone</span>
                      <div className="grid grid-cols-3 gap-2 max-w-md">
                        {(['info', 'warning', 'success'] as const).map((tone) => {
                          const selected = announcementDraft.announcementTone === tone;
                          const toneColor =
                            tone === 'warning'
                              ? '#d97706'
                              : tone === 'success'
                                ? 'var(--bullish)'
                                : 'var(--accent-primary)';
                          return (
                            <button
                              key={tone}
                              type="button"
                              onClick={() =>
                                setAnnouncementDraft((prev) => ({
                                  ...prev,
                                  announcementTone: tone,
                                }))
                              }
                              className="h-9 px-3 rounded border text-xs font-medium capitalize transition-colors"
                              style={{
                                borderColor: selected ? toneColor : 'var(--border-color)',
                                color: selected ? toneColor : 'var(--text-secondary)',
                                backgroundColor: selected ? 'var(--bg-app)' : 'transparent',
                              }}
                            >
                              {tone}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-color)' }}>
                      <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        Live Floating Preview
                      </span>
                      <FloatingAnnouncement
                        inlinePreview
                        dimmed={!announcementDraft.announcementEnabled}
                        tone={announcementDraft.announcementTone}
                        message={
                          announcementDraft.announcementText.trim() ||
                          'Your floating announcement scrolls smoothly here | Separate items with | for multiple headlines'
                        }
                        onDismiss={() => {}}
                      />
                      {!announcementDraft.announcementEnabled && (
                        <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          Preview is dimmed because visibility is currently turned off.
                        </span>
                      )}
                    </div>
                  </section>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setAnnouncementDraft({
                          announcementEnabled: config.announcementEnabled,
                          announcementText: config.announcementText,
                          announcementTone: config.announcementTone,
                        })
                      }
                      className="h-9 px-4 rounded border text-xs font-medium whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      Revert
                    </button>
                    <button
                      type="submit"
                      disabled={savingAnnouncement}
                      className="h-9 px-5 rounded text-xs font-semibold text-white whitespace-nowrap disabled:opacity-50"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    >
                      {savingAnnouncement ? 'Saving…' : 'Save Announcement'}
                    </button>
                  </div>
                </form>

                {/* Recent Announcement & Config History */}
                <section
                  className="rounded border overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                >
                  <div
                    className="px-4 py-3 border-b flex items-center justify-between"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    <h2 className="text-sm font-semibold">Recent Broadcast History</h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('logs')}
                      className="text-xs font-medium"
                      style={{ color: 'var(--accent-primary)' }}
                    >
                      Full Audit Log
                    </button>
                  </div>
                  {(() => {
                    const recentConfigLogs = logs
                      .filter((l) => l.targetType === 'config')
                      .slice(0, 8);
                    if (recentConfigLogs.length === 0) {
                      return (
                        <div className="p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                          No announcement changes recorded yet.
                        </div>
                      );
                    }
                    return (
                      <div className="divide-y text-xs" style={{ borderColor: 'var(--border-color)' }}>
                        {recentConfigLogs.map((item) => (
                          <div
                            key={item.id}
                            className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                          >
                            <span className="truncate">{item.summary}</span>
                            <span
                              className="font-mono-tabular text-[11px] shrink-0"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {formatDateTime(item.createdAtMs)}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </section>
              </>
            )}

            {/* USERS TAB */}
            {activeTab === 'users' && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <h1 className="text-lg font-semibold tracking-tight">Trader Workspaces</h1>
                    <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                      Search synced workspaces, adjust paper account balances, and moderate saved records.
                    </p>
                  </div>
                  <div
                    className="flex items-center gap-2 h-9 px-3 rounded border w-full sm:w-72"
                    style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                  >
                    <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Filter by name, role, or UID..."
                      className="w-full bg-transparent text-xs focus:outline-none"
                    />
                  </div>
                </div>

                <div
                  className="rounded border overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                >
                  {loading && users.length === 0 ? (
                    <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                      Loading workspaces…
                    </div>
                  ) : filteredUsers.length === 0 ? (
                    <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                      No matching workspaces found.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr
                            className="border-b text-left"
                            style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
                          >
                            <th className="py-2.5 px-4 font-medium">Workspace / UID</th>
                            <th className="py-2.5 px-4 font-medium">Desk Role</th>
                            <th className="py-2.5 px-4 font-medium">Setup</th>
                            <th className="py-2.5 px-4 font-medium text-right">Paper Balance</th>
                            <th className="py-2.5 px-4 font-medium text-right">Updated</th>
                            <th className="py-2.5 px-4 font-medium text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                          {filteredUsers.map((u) => {
                            const selected = selectedUser?.userId === u.userId;
                            return (
                              <tr
                                key={u.userId}
                                style={{
                                  backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                                }}
                                className="hover:bg-[var(--bg-surface-hover)]"
                              >
                                <td className="py-2.5 px-4">
                                  <div className="font-medium">{u.displayName}</div>
                                  <div
                                    className="text-[11px] font-mono-tabular truncate max-w-[200px]"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    {u.userId}
                                  </div>
                                </td>
                                <td className="py-2.5 px-4" style={{ color: 'var(--text-secondary)' }}>
                                  {u.workspaceRole}
                                </td>
                                <td className="py-2.5 px-4 font-mono-tabular" style={{ color: 'var(--text-secondary)' }}>
                                  {u.layoutMode} · {u.watchlistCount} wl · {u.themeMode}
                                </td>
                                <td className="py-2.5 px-4 font-mono-tabular text-right font-medium">
                                  {formatCurrency(u.paperBalance)}
                                </td>
                                <td
                                  className="py-2.5 px-4 font-mono-tabular text-right"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {formatDateTime(u.updatedAtMs)}
                                </td>
                                <td className="py-2.5 px-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() => void openUserInspector(u)}
                                    className="h-7 px-3 rounded border text-[11px] font-medium whitespace-nowrap hover:bg-[var(--bg-panel)]"
                                    style={{ borderColor: 'var(--border-color)', color: 'var(--accent-primary)' }}
                                  >
                                    Inspect
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Selected User Inspector Panel */}
                {selectedUser && (
                  <section
                    className="rounded border overflow-hidden"
                    style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                  >
                    <div
                      className="px-4 py-3 border-b flex items-center justify-between gap-2"
                      style={{ borderColor: 'var(--border-color)', backgroundColor: 'var(--bg-sidebar)' }}
                    >
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold truncate">
                          {selectedUser.displayName}
                        </h2>
                        <div className="text-[11px] font-mono-tabular truncate" style={{ color: 'var(--text-muted)' }}>
                          UID: {selectedUser.userId} · Created {formatDateTime(selectedUser.createdAtMs)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedUser(null)}
                        className="p-1.5 rounded hover:bg-[var(--bg-surface-hover)]"
                        aria-label="Close inspector"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <form
                      onSubmit={handleSaveUser}
                      className="p-4 border-b grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      <label className="flex flex-col gap-1 text-xs">
                        <span style={{ color: 'var(--text-secondary)' }}>Display Name</span>
                        <input
                          type="text"
                          value={editName}
                          maxLength={80}
                          onChange={(e) => setEditName(e.target.value)}
                          className="h-9 px-2.5 rounded border text-xs"
                          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-xs">
                        <span style={{ color: 'var(--text-secondary)' }}>Workspace Role</span>
                        <input
                          type="text"
                          value={editRole}
                          maxLength={80}
                          onChange={(e) => setEditRole(e.target.value)}
                          className="h-9 px-2.5 rounded border text-xs"
                          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-xs">
                        <span style={{ color: 'var(--text-secondary)' }}>Starting Balance ($)</span>
                        <input
                          type="number"
                          min={1}
                          step="any"
                          value={editStartBal}
                          onChange={(e) => setEditStartBal(e.target.value)}
                          className="h-9 px-2.5 rounded border font-mono-tabular text-xs"
                          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                        />
                      </label>
                      <label className="flex flex-col gap-1 text-xs">
                        <span style={{ color: 'var(--text-secondary)' }}>Current Balance ($)</span>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={editBal}
                          onChange={(e) => setEditBal(e.target.value)}
                          className="h-9 px-2.5 rounded border font-mono-tabular text-xs"
                          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                        />
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const def = String(config.defaultPaperStartingBalance);
                            setEditStartBal(def);
                            setEditBal(def);
                          }}
                          className="h-9 px-3 rounded border text-xs font-medium whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
                          style={{ borderColor: 'var(--border-color)' }}
                        >
                          Reset $
                        </button>
                        <button
                          type="submit"
                          disabled={savingUser}
                          className="h-9 px-4 rounded text-xs font-semibold text-white whitespace-nowrap disabled:opacity-50"
                          style={{ backgroundColor: 'var(--accent-primary)' }}
                        >
                          {savingUser ? 'Saving…' : 'Save'}
                        </button>
                      </div>
                    </form>

                    {/* Subcollection Inspector */}
                    <div className="p-4 flex flex-col gap-3">
                      <div className="flex items-center gap-2">
                        {(
                          [
                            { id: 'trades', label: `Paper Trades (${userDetails?.paperTrades.length ?? 0})` },
                            { id: 'drawings', label: `Drawings (${userDetails?.drawings.length ?? 0})` },
                            { id: 'alerts', label: `Alerts (${userDetails?.alerts.length ?? 0})` },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setDetailSubTab(t.id)}
                            className="h-8 px-3 rounded text-xs font-medium whitespace-nowrap"
                            style={{
                              backgroundColor: detailSubTab === t.id ? 'var(--accent-soft)' : 'transparent',
                              color: detailSubTab === t.id ? 'var(--accent-primary)' : 'var(--text-secondary)',
                            }}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>

                      {loadingDetails ? (
                        <div className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                          Loading user records…
                        </div>
                      ) : !userDetails ? null : detailSubTab === 'trades' ? (
                        userDetails.paperTrades.length === 0 ? (
                          <div className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                            No paper trades recorded.
                          </div>
                        ) : (
                          <div className="divide-y border rounded text-xs" style={{ borderColor: 'var(--border-color)' }}>
                            {userDetails.paperTrades.map((tr) => (
                              <div
                                key={tr.id}
                                className="flex items-center justify-between px-3 py-2 gap-3"
                                style={{ borderColor: 'var(--border-color)' }}
                              >
                                <div className="min-w-0 font-mono-tabular">
                                  <span className="font-semibold">{tr.symbol}</span>{' '}
                                  <span
                                    className="uppercase text-[11px]"
                                    style={{ color: tr.side === 'long' ? 'var(--bullish)' : 'var(--bearish)' }}
                                  >
                                    {tr.side}
                                  </span>{' '}
                                  · {formatCurrency(tr.notionalUsd)} · {tr.status}
                                  {tr.status === 'closed' && tr.realizedPnl !== undefined && (
                                    <span
                                      style={{
                                        color: tr.realizedPnl >= 0 ? 'var(--bullish)' : 'var(--bearish)',
                                      }}
                                    >
                                      {' '}
                                      · {tr.realizedPnl >= 0 ? '+' : ''}${tr.realizedPnl.toFixed(2)}
                                    </span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteSubDoc('paperTrades', tr.id, `${tr.symbol} ${tr.side}`)}
                                  className="p-1.5 rounded hover:bg-[var(--bg-surface-hover)]"
                                  style={{ color: 'var(--bearish)' }}
                                  title="Delete trade"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )
                      ) : detailSubTab === 'drawings' ? (
                        userDetails.drawings.length === 0 ? (
                          <div className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                            No saved drawings.
                          </div>
                        ) : (
                          <div className="divide-y border rounded text-xs" style={{ borderColor: 'var(--border-color)' }}>
                            {userDetails.drawings.map((drw) => (
                              <div
                                key={drw.id}
                                className="flex items-center justify-between px-3 py-2 gap-3"
                                style={{ borderColor: 'var(--border-color)' }}
                              >
                                <div className="min-w-0 font-mono-tabular truncate">
                                  <span className="font-semibold">{drw.symbol}</span> · {drw.tool}
                                  {drw.text ? ` · "${drw.text}"` : ''}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteSubDoc('drawings', drw.id, `${drw.symbol} ${drw.tool}`)}
                                  className="p-1.5 rounded hover:bg-[var(--bg-surface-hover)]"
                                  style={{ color: 'var(--bearish)' }}
                                  title="Delete drawing"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )
                      ) : userDetails.alerts.length === 0 ? (
                        <div className="py-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                          No saved alerts.
                        </div>
                      ) : (
                        <div className="divide-y border rounded text-xs" style={{ borderColor: 'var(--border-color)' }}>
                          {userDetails.alerts.map((al) => (
                            <div
                              key={al.id}
                              className="flex items-center justify-between px-3 py-2 gap-3"
                              style={{ borderColor: 'var(--border-color)' }}
                            >
                              <div className="min-w-0 font-mono-tabular truncate">
                                <span className="font-semibold">{al.symbol}</span>{' '}
                                {al.condition === 'above' ? '≥' : '≤'} {al.targetPrice} ·{' '}
                                {al.triggeredAt ? 'Triggered' : al.active ? 'Active' : 'Paused'}
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleDeleteSubDoc('alerts', al.id, `${al.symbol} alert`)}
                                className="p-1.5 rounded hover:bg-[var(--bg-surface-hover)]"
                                style={{ color: 'var(--bearish)' }}
                                title="Delete alert"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                )}
              </>
            )}

            {/* PLATFORM CONTROLS TAB */}
            {activeTab === 'config' && (
              <>
                <div>
                  <h1 className="text-lg font-semibold tracking-tight">Platform Controls</h1>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    Manage maintenance mode, guest access, and account defaults stored in Firestore.
                  </p>
                </div>

                <form onSubmit={handleSaveConfig} className="flex flex-col gap-5">
                  <section
                    className="rounded border px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                  >
                    <div className="text-xs">
                      <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        Global Announcement Banner
                      </div>
                      <div className="mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                        {config.announcementEnabled
                          ? `Currently live (${config.announcementTone}): ${config.announcementText}`
                          : 'Currently hidden. Publish or edit banners in the dedicated Announcements section.'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('announcements')}
                      className="h-8 px-3 rounded border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[var(--bg-surface-hover)]"
                      style={{ borderColor: 'var(--border-color)', color: 'var(--accent-primary)' }}
                    >
                      <Megaphone className="w-3.5 h-3.5" />
                      <span>Open Announcements</span>
                    </button>
                  </section>

                  <section
                    className="rounded border p-5 flex flex-col gap-4"
                    style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                  >
                    <h2 className="text-sm font-semibold">Access &amp; Account Defaults</h2>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={configDraft.maintenanceMode}
                          onChange={(e) =>
                            setConfigDraft((prev) => ({ ...prev, maintenanceMode: e.target.checked }))
                          }
                          className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)]"
                        />
                        <span>
                          <strong className="block">Maintenance mode</strong>
                          <span style={{ color: 'var(--text-secondary)' }}>
                            Shows a maintenance notice banner to non-admin traders while keeping this console open.
                          </span>
                        </span>
                      </label>

                      <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={configDraft.allowGuestMode}
                          onChange={(e) =>
                            setConfigDraft((prev) => ({ ...prev, allowGuestMode: e.target.checked }))
                          }
                          className="w-4 h-4 mt-0.5 accent-[var(--accent-primary)]"
                        />
                        <span>
                          <strong className="block">Allow guest browsing</strong>
                          <span style={{ color: 'var(--text-secondary)' }}>
                            Lets visitors explore Meridian Chart locally before signing in with Google.
                          </span>
                        </span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t" style={{ borderColor: 'var(--border-color)' }}>
                      <label className="flex flex-col gap-1 text-xs">
                        <span style={{ color: 'var(--text-secondary)' }}>
                          Default Paper Starting Balance (USD)
                        </span>
                        <input
                          type="number"
                          min={100}
                          max={10000000}
                          step={500}
                          value={configDraft.defaultPaperStartingBalance}
                          onChange={(e) =>
                            setConfigDraft((prev) => ({
                              ...prev,
                              defaultPaperStartingBalance: Number(e.target.value) || 100000,
                            }))
                          }
                          className="h-9 px-3 rounded border font-mono-tabular text-xs"
                          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                        />
                      </label>

                      <div className="flex flex-col gap-1 text-xs">
                        <span style={{ color: 'var(--text-secondary)' }}>
                          Featured Symbols ({configDraft.featuredSymbols.length}/12)
                        </span>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={symbolDraft}
                            onChange={(e) => setSymbolDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddFeaturedSymbol();
                              }
                            }}
                            placeholder="Add ticker (e.g. NVDA)"
                            className="flex-1 h-9 px-3 rounded border font-mono-tabular text-xs"
                            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                          />
                          <button
                            type="button"
                            onClick={handleAddFeaturedSymbol}
                            className="h-9 px-3 rounded border text-xs font-medium whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
                            style={{ borderColor: 'var(--border-color)' }}
                          >
                            Add
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-1.5 font-mono-tabular text-[11px]">
                          {configDraft.featuredSymbols.map((sym) => (
                            <span
                              key={sym}
                              className="inline-flex items-center gap-1"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {sym}
                              <button
                                type="button"
                                onClick={() =>
                                  setConfigDraft((prev) => ({
                                    ...prev,
                                    featuredSymbols: prev.featuredSymbols.filter((s) => s !== sym),
                                  }))
                                }
                                style={{ color: 'var(--text-muted)' }}
                                aria-label={`Remove ${sym}`}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </section>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfigDraft(config)}
                      className="h-9 px-4 rounded border text-xs font-medium whitespace-nowrap hover:bg-[var(--bg-surface-hover)]"
                      style={{ borderColor: 'var(--border-color)' }}
                    >
                      Revert
                    </button>
                    <button
                      type="submit"
                      disabled={savingConfig}
                      className="h-9 px-5 rounded text-xs font-semibold text-white whitespace-nowrap disabled:opacity-50"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    >
                      {savingConfig ? 'Saving…' : 'Save Platform Controls'}
                    </button>
                  </div>
                </form>
              </>
            )}

            {/* ADMINS TAB */}
            {activeTab === 'admins' && (
              <>
                <div>
                  <h1 className="text-lg font-semibold tracking-tight">Administrators</h1>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    Manage delegated admin accounts enforced directly in Firestore security rules.
                  </p>
                </div>

                <section
                  className="rounded border overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                >
                  <div
                    className="px-4 py-3 border-b text-sm font-semibold"
                    style={{ borderColor: 'var(--border-color)' }}
                  >
                    Active Admin Directory
                  </div>
                  <div className="divide-y text-xs" style={{ borderColor: 'var(--border-color)' }}>
                    <div className="px-4 py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="font-semibold">Primary Owner</div>
                        <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                          {PRIMARY_ADMIN_EMAIL} · Super Admin · Protected
                        </div>
                      </div>
                      <span className="text-[11px] font-medium" style={{ color: 'var(--bullish)' }}>
                        Always active
                      </span>
                    </div>

                    {admins.map((m) => (
                      <div
                        key={m.uid}
                        className="px-4 py-3 flex items-center justify-between gap-4"
                        style={{ borderColor: 'var(--border-color)' }}
                      >
                        <div className="min-w-0">
                          <div className="font-medium truncate">{m.displayName}</div>
                          <div
                            className="text-[11px] font-mono-tabular truncate"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {m.email} · {m.role === 'super_admin' ? 'Super Admin' : 'Admin'} · {m.uid}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveAdmin(m)}
                          disabled={m.uid === authUser.uid}
                          className="h-7 px-3 rounded border text-[11px] font-medium whitespace-nowrap disabled:opacity-40 hover:bg-[var(--bg-surface-hover)]"
                          style={{ borderColor: 'var(--border-color)', color: 'var(--bearish)' }}
                        >
                          Revoke
                        </button>
                      </div>
                    ))}
                  </div>
                </section>

                <section
                  className="rounded border p-5"
                  style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                >
                  <h2 className="text-sm font-semibold mb-3">Grant Admin Access</h2>
                  <form
                    onSubmit={handleAddAdmin}
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
                  >
                    <label className="flex flex-col gap-1 text-xs">
                      <span style={{ color: 'var(--text-secondary)' }}>Firebase UID</span>
                      <input
                        type="text"
                        required
                        value={newAdminUid}
                        onChange={(e) => setNewAdminUid(e.target.value)}
                        placeholder="Paste user UID"
                        className="h-9 px-2.5 rounded border font-mono-tabular text-xs"
                        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span style={{ color: 'var(--text-secondary)' }}>Verified Email</span>
                      <input
                        type="email"
                        required
                        value={newAdminEmail}
                        onChange={(e) => setNewAdminEmail(e.target.value)}
                        placeholder="name@domain.com"
                        className="h-9 px-2.5 rounded border text-xs"
                        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span style={{ color: 'var(--text-secondary)' }}>Display Name</span>
                      <input
                        type="text"
                        value={newAdminName}
                        onChange={(e) => setNewAdminName(e.target.value)}
                        placeholder="Optional label"
                        className="h-9 px-2.5 rounded border text-xs"
                        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs">
                      <span style={{ color: 'var(--text-secondary)' }}>Role</span>
                      <select
                        value={newAdminRole}
                        onChange={(e) => setNewAdminRole(e.target.value as 'admin' | 'super_admin')}
                        className="h-9 px-2.5 rounded border text-xs"
                        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-color)' }}
                      >
                        <option value="admin">Admin</option>
                        <option value="super_admin">Super Admin</option>
                      </select>
                    </label>
                    <button
                      type="submit"
                      disabled={savingAdmin}
                      className="h-9 px-4 rounded text-xs font-semibold text-white whitespace-nowrap disabled:opacity-50"
                      style={{ backgroundColor: 'var(--accent-primary)' }}
                    >
                      {savingAdmin ? 'Adding…' : 'Add Admin'}
                    </button>
                  </form>
                </section>
              </>
            )}

            {/* AUDIT LOG TAB */}
            {activeTab === 'logs' && (
              <>
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <h1 className="text-lg font-semibold tracking-tight">Audit Log</h1>
                    <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                      Immutable record of administrative actions across configuration, users, and moderation.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 overflow-x-auto">
                    {(['all', 'config', 'user', 'admin', 'trade', 'drawing', 'alert'] as const).map(
                      (f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setLogFilter(f)}
                          className="h-8 px-2.5 rounded text-xs font-medium capitalize whitespace-nowrap"
                          style={{
                            backgroundColor: logFilter === f ? 'var(--accent-soft)' : 'transparent',
                            color: logFilter === f ? 'var(--accent-primary)' : 'var(--text-secondary)',
                          }}
                        >
                          {f}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div
                  className="rounded border overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-panel)', borderColor: 'var(--border-color)' }}
                >
                  {filteredLogs.length === 0 ? (
                    <div className="p-8 text-center text-xs flex flex-col items-center gap-2" style={{ color: 'var(--text-muted)' }}>
                      <Activity className="w-5 h-5" />
                      <span>No matching audit log events.</span>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr
                            className="border-b text-left"
                            style={{ borderColor: 'var(--border-color)', color: 'var(--text-muted)' }}
                          >
                            <th className="py-2.5 px-4 font-medium">Time</th>
                            <th className="py-2.5 px-4 font-medium">Action</th>
                            <th className="py-2.5 px-4 font-medium">Target</th>
                            <th className="py-2.5 px-4 font-medium">Summary</th>
                            <th className="py-2.5 px-4 font-medium">Actor UID</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y" style={{ borderColor: 'var(--border-color)' }}>
                          {filteredLogs.map((log) => (
                            <tr key={log.id}>
                              <td
                                className="py-2.5 px-4 font-mono-tabular whitespace-nowrap"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {formatDateTime(log.createdAtMs)}
                              </td>
                              <td className="py-2.5 px-4 font-mono-tabular whitespace-nowrap">
                                {log.action}
                              </td>
                              <td className="py-2.5 px-4 whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                                {log.targetType} · {log.targetId}
                              </td>
                              <td className="py-2.5 px-4">{log.summary}</td>
                              <td
                                className="py-2.5 px-4 font-mono-tabular truncate max-w-[140px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {log.actorUid}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};
