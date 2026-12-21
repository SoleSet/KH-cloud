'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Shield,
  Download,
  RefreshCw,
  HardDrive,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Terminal,
  Copy,
  Check,
  Cloud,
  Trash2,
  KeyRound,
  ExternalLink,
  Archive,
  RotateCcw,
  Plus,
  Unplug,
  FolderGit2,
  Database,
} from 'lucide-react';
import { apiRequest, getApiBase } from '@/lib/api';
import { useAppStore } from '@/lib/store';
import { useDialog } from './CustomDialogProvider';
import { PageHeader, StatCard, StatusBadge, EmptyState, TableSkeleton } from './ui';

interface BackupItem {
  id: string;
  filename: string;
  sizeBytes: number;
  sizeFormatted: string;
  createdAt: string;
  isEncrypted: boolean;
}

interface BackupConfig {
  scheduleEnabled: boolean;
  scheduleInterval: string;
  encryptionKeyConfigured: boolean;
  githubRepoConfigured: boolean;
  githubRepo?: string;
  s3Configured: boolean;
  s3Bucket?: string;
  s3Endpoint?: string;
}

interface TeamDestination {
  id: string;
  provider: 'GOOGLE_DRIVE' | 'GITHUB_RELEASE' | 'S3';
  label: string | null;
  enabled: boolean;
  scheduleEnabled: boolean;
  scheduleInterval: string;
  retentionCount: number;
  lastBackupAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
}

interface TeamSnapshot {
  id: string;
  provider: 'GOOGLE_DRIVE' | 'GITHUB_RELEASE' | 'S3';
  filename: string;
  remoteFileId: string;
  remoteUrl: string | null;
  sizeBytes: number;
  includes: string;
  status: string;
  createdAt: string;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function providerLabel(p: string): string {
  if (p === 'GOOGLE_DRIVE') return 'Google Drive';
  if (p === 'GITHUB_RELEASE') return 'GitHub Release';
  if (p === 'S3') return 'S3 / R2';
  return p;
}

export default function BackupsTab() {
  const { activeTeam, user } = useAppStore();
  const { confirm } = useDialog();
  const isPlatformAdmin = user?.role === 'ADMIN';

  // Per-team zero-VPS-storage backup state
  const [destinations, setDestinations] = useState<TeamDestination[]>([]);
  const [snapshots, setSnapshots] = useState<TeamSnapshot[]>([]);
  const [googleDriveConfigured, setGoogleDriveConfigured] = useState(true);
  const [teamLoading, setTeamLoading] = useState(true);
  const [runningBackup, setRunningBackup] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoreModalSnap, setRestoreModalSnap] = useState<TeamSnapshot | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [snapshotManifest, setSnapshotManifest] = useState<{
    projects: { id: string; name: string; envCount: number }[];
    databases: { id: string; name: string; type: string; hasDump: boolean }[];
    s3Buckets: { name: string; files: { key: string; sizeBytes: number }[] }[];
  } | null>(null);
  const [selectedProjectIds, setSelectedProjectIds] = useState<Set<string>>(new Set());
  const [selectedDatabaseIds, setSelectedDatabaseIds] = useState<Set<string>>(new Set());
  const [selectedBucketNames, setSelectedBucketNames] = useState<Set<string>>(new Set());
  const [selectedS3Files, setSelectedS3Files] = useState<Set<string>>(new Set());

  // Provider connection forms
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [githubRepos, setGithubRepos] = useState<any[]>([]);
  const [githubRepoInput, setGithubRepoInput] = useState('');
  const [connectingProvider, setConnectingProvider] = useState<string | null>(null);

  const [s3ModalOpen, setS3ModalOpen] = useState(false);
  const [s3Form, setS3Form] = useState({
    endpoint: '',
    bucket: '',
    region: 'auto',
    accessKeyId: '',
    secretAccessKey: '',
    label: '',
  });

  // Platform Admin VPS Disaster Recovery state
  const [vpsBackups, setVpsBackups] = useState<BackupItem[]>([]);
  const [vpsConfig, setVpsConfig] = useState<BackupConfig | null>(null);
  const [vpsLoading, setVpsLoading] = useState(false);
  const [creatingVps, setCreatingVps] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const restoreCommand = 'curl -fsSL https://raw.githubusercontent.com/SoleSet/KH-cloud/main/restore.sh | bash';

  const fetchTeamBackups = useCallback(async () => {
    if (!activeTeam?.id) return;
    try {
      setTeamLoading(true);
      const data = await apiRequest(`/backups/team/overview?teamId=${encodeURIComponent(activeTeam.id)}`);
      setDestinations(data.destinations || []);
      setSnapshots(data.snapshots || []);
      setGoogleDriveConfigured(data.googleDriveConfigured !== false);
    } catch (err: any) {
      console.error('Failed to fetch team backups:', err);
    } finally {
      setTeamLoading(false);
    }
  }, [activeTeam?.id]);

  const fetchAdminVpsBackups = useCallback(async () => {
    if (!isPlatformAdmin) return;
    try {
      setVpsLoading(true);
      const [listData, configData] = await Promise.all([
        apiRequest('/backups/list'),
        apiRequest('/backups/config'),
      ]);
      setVpsBackups(listData.backups || []);
      setVpsConfig(configData.config || null);
    } catch {
      // Ignore if non-admin or disabled
    } finally {
      setVpsLoading(false);
    }
  }, [isPlatformAdmin]);

  useEffect(() => {
    void fetchTeamBackups();
  }, [fetchTeamBackups]);

  useEffect(() => {
    void fetchAdminVpsBackups();
  }, [fetchAdminVpsBackups]);

  // Show OAuth callback banner if redirected back from Google Drive
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('connected') === 'google_drive') {
      setMessage({ type: 'success', text: 'Google Drive connected! Daily backups will be stored in your KH-Cloud-Backups folder.' });
      window.history.replaceState({}, '', `${window.location.pathname}?tab=backups`);
    } else if (params.get('error')) {
      setMessage({ type: 'error', text: decodeURIComponent(params.get('error') || 'Connection failed') });
      window.history.replaceState({}, '', `${window.location.pathname}?tab=backups`);
    }
  }, []);

  const handleConnectGoogleDrive = async () => {
    if (!activeTeam?.id) return;
    try {
      setConnectingProvider('GOOGLE_DRIVE');
      setMessage(null);
      const res = await apiRequest(`/backups/google-drive/auth-url?teamId=${encodeURIComponent(activeTeam.id)}`);
      if (res?.url) {
        window.location.href = res.url;
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Could not start Google Drive connection.' });
      setConnectingProvider(null);
    }
  };

  const openGithubConnect = async () => {
    setGithubModalOpen(true);
    if (!activeTeam?.id) return;
    try {
      const res = await apiRequest(`/github-app/repos?teamId=${encodeURIComponent(activeTeam.id)}`);
      const repos = res?.repos || [];
      setGithubRepos(repos);
      if (repos.length > 0 && !githubRepoInput) {
        setGithubRepoInput(repos[0].fullName);
      }
    } catch {
      setGithubRepos([]);
    }
  };

  const handleConnectGithub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam?.id || !githubRepoInput.trim()) return;
    try {
      setConnectingProvider('GITHUB_RELEASE');
      setMessage(null);
      await apiRequest('/backups/team/destinations/github', {
        method: 'POST',
        body: JSON.stringify({ teamId: activeTeam.id, repo: githubRepoInput.trim() }),
      });
      setGithubModalOpen(false);
      setMessage({ type: 'success', text: `Connected GitHub repository ${githubRepoInput.trim()} for encrypted backup releases.` });
      await fetchTeamBackups();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to connect GitHub repository.' });
    } finally {
      setConnectingProvider(null);
    }
  };

  const handleConnectS3 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam?.id) return;
    try {
      setConnectingProvider('S3');
      setMessage(null);
      await apiRequest('/backups/team/destinations/s3', {
        method: 'POST',
        body: JSON.stringify({ teamId: activeTeam.id, ...s3Form }),
      });
      setS3ModalOpen(false);
      setS3Form({ endpoint: '', bucket: '', region: 'auto', accessKeyId: '', secretAccessKey: '', label: '' });
      setMessage({ type: 'success', text: 'Connected external S3 / R2 bucket successfully.' });
      await fetchTeamBackups();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to verify S3 / R2 bucket credentials.' });
    } finally {
      setConnectingProvider(null);
    }
  };

  const handleUpdateSchedule = async (destId: string, scheduleInterval: string, retentionCount?: number) => {
    if (!activeTeam?.id) return;
    try {
      await apiRequest(`/backups/team/destinations/${destId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          teamId: activeTeam.id,
          scheduleInterval,
          scheduleEnabled: scheduleInterval !== 'manual',
          ...(retentionCount !== undefined ? { retentionCount } : {}),
        }),
      });
      await fetchTeamBackups();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to update schedule.' });
    }
  };

  const handleDisconnectDestination = async (dest: TeamDestination) => {
    if (!activeTeam?.id) return;
    const ok = await confirm({
      title: `Disconnect ${providerLabel(dest.provider)}?`,
      message: 'Existing backup files in your external account will remain untouched, but automated backups to this destination will stop.',
      confirmText: 'Disconnect',
    });
    if (!ok) return;
    try {
      await apiRequest(`/backups/team/destinations/${dest.id}?teamId=${encodeURIComponent(activeTeam.id)}`, {
        method: 'DELETE',
      });
      await fetchTeamBackups();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to disconnect destination.' });
    }
  };

  const handleRunTeamBackup = async (destinationId?: string) => {
    if (!activeTeam?.id) return;
    try {
      setRunningBackup(true);
      setMessage(null);
      const res = await apiRequest('/backups/team/run', {
        method: 'POST',
        body: JSON.stringify({ teamId: activeTeam.id, destinationId }),
      });
      const count = res?.snapshots?.length || 1;
      setMessage({
        type: 'success',
        text: `Encrypted backup uploaded directly to ${count} external destination(s). Zero bytes stored on VPS.`,
      });
      await fetchTeamBackups();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to run cloud backup.' });
    } finally {
      setRunningBackup(false);
    }
  };

  const handleRestoreSnapshot = async (snap: TeamSnapshot) => {
    if (!activeTeam?.id) return;
    setRestoreModalSnap(snap);
    setInspectLoading(true);
    setSnapshotManifest(null);
    try {
      const manifest = await apiRequest(
        `/backups/team/snapshots/${snap.id}/inspect?teamId=${encodeURIComponent(activeTeam.id)}`,
      );
      setSnapshotManifest(manifest);
      setSelectedProjectIds(new Set((manifest.projects || []).map((p: any) => p.id)));
      setSelectedDatabaseIds(new Set((manifest.databases || []).filter((d: any) => d.hasDump).map((d: any) => d.id)));
      setSelectedBucketNames(new Set((manifest.s3Buckets || []).map((b: any) => b.name)));
      setSelectedS3Files(new Set());
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Could not inspect snapshot contents.' });
      setRestoreModalSnap(null);
    } finally {
      setInspectLoading(false);
    }
  };

  const executeSelectiveRestore = async () => {
    if (!activeTeam?.id || !restoreModalSnap) return;
    try {
      setRestoringId(restoreModalSnap.id);
      setMessage(null);
      const s3Files = Array.from(selectedS3Files).map((item) => {
        const idx = item.indexOf('::');
        return { bucketName: item.slice(0, idx), key: item.slice(idx + 2) };
      });
      const res = await apiRequest(`/backups/team/snapshots/${restoreModalSnap.id}/restore`, {
        method: 'POST',
        body: JSON.stringify({
          teamId: activeTeam.id,
          projectIds: Array.from(selectedProjectIds),
          databaseIds: Array.from(selectedDatabaseIds),
          bucketNames: Array.from(selectedBucketNames),
          s3Files,
        }),
      });
      setMessage({
        type: 'success',
        text: `Restored ${res.restoredEnvCount || 0} env var(s), ${res.restoredDbCount || 0} database(s), and ${res.restoredS3Count || 0} S3 file(s).`,
      });
      setRestoreModalSnap(null);
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Restore failed.' });
    } finally {
      setRestoringId(null);
    }
  };

  const handleDeleteSnapshot = async (snap: TeamSnapshot) => {
    if (!activeTeam?.id) return;
    const ok = await confirm({
      title: 'Delete Remote Snapshot?',
      message: `Delete "${snap.filename}" from ${providerLabel(snap.provider)}? This cannot be undone.`,
      confirmText: 'Delete',
    });
    if (!ok) return;
    try {
      await apiRequest(`/backups/team/snapshots/${snap.id}?teamId=${encodeURIComponent(activeTeam.id)}`, {
        method: 'DELETE',
      });
      setSnapshots((prev) => prev.filter((s) => s.id !== snap.id));
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to delete snapshot.' });
    }
  };

  // Admin VPS-level backup handlers
  const handleCreateVpsBackup = async () => {
    try {
      setCreatingVps(true);
      setMessage(null);
      const data = await apiRequest('/backups/create', { method: 'POST' });
      if (data.success) {
        setMessage({ type: 'success', text: `VPS snapshot created (${data.backup?.filename}).` });
        await fetchAdminVpsBackups();
      } else {
        setMessage({ type: 'error', text: data.error || 'Failed to create VPS snapshot.' });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Error creating VPS snapshot.' });
    } finally {
      setCreatingVps(false);
    }
  };

  const handleDeleteVpsBackup = async (filename: string) => {
    const ok = await confirm({
      title: 'Delete VPS Snapshot?',
      message: `Are you sure you want to delete "${filename}"?`,
      confirmText: 'Delete',
    });
    if (!ok) return;
    try {
      await apiRequest(`/backups/${encodeURIComponent(filename)}`, { method: 'DELETE' });
      setVpsBackups((prev) => prev.filter((b) => b.filename !== filename));
    } catch {
      setMessage({ type: 'error', text: 'Failed to delete VPS backup.' });
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2500);
  };

  const gdriveDest = destinations.find((d) => d.provider === 'GOOGLE_DRIVE');
  const githubDest = destinations.find((d) => d.provider === 'GITHUB_RELEASE');
  const s3Dest = destinations.find((d) => d.provider === 'S3');

  return (
    <div className="cf-page">
      <PageHeader
        title="Backups & Recovery"
        subtitle="Connect your own free cloud storage (Google Drive, GitHub, or R2/S3) for automated AES-256 encrypted daily backups with zero VPS storage load."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                void fetchTeamBackups();
                if (isPlatformAdmin) void fetchAdminVpsBackups();
              }}
              disabled={teamLoading}
              className="cf-btn-secondary"
            >
              <RefreshCw size={14} className={teamLoading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => void handleRunTeamBackup()}
              disabled={runningBackup || destinations.length === 0}
              className="cf-btn-primary"
            >
              {runningBackup ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  <span>Uploading Encrypted Backup...</span>
                </>
              ) : (
                <>
                  <Archive size={14} />
                  <span>Backup Now</span>
                </>
              )}
            </button>
          </>
        }
      />

      <div className="cf-page-content space-y-5">
        {message && (
          <div
            className={`px-4 py-3 rounded-md border flex items-center justify-between gap-3 text-xs font-medium ${
              message.type === 'success'
                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
            }`}
          >
            <div className="flex items-center gap-2">
              {message.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              <span>{message.text}</span>
            </div>
            <button type="button" onClick={() => setMessage(null)} className="text-current opacity-60 hover:opacity-100">
              ✕
            </button>
          </div>
        )}

        {/* Overview KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Connected Destinations"
            value={destinations.length}
            hint="Zero VPS disk usage"
            icon={<Cloud size={15} className="text-[#F6821F]" />}
          />
          <StatCard
            label="Encryption"
            value="AES-256-GCM"
            hint="Encrypted before upload"
            icon={<Lock size={15} className="text-[#059669]" />}
          />
          <StatCard
            label="Cloud Snapshots"
            value={snapshots.length}
            hint="Stored in your own account"
            icon={<Database size={15} className="text-[#0051C3]" />}
          />
          <StatCard
            label="Auto-Backup"
            value={destinations.some((d) => d.scheduleEnabled) ? 'Daily' : 'Manual'}
            hint="Staggered zero-spike queue"
            icon={<RefreshCw size={15} className="text-[#F6821F]" />}
          />
        </div>

        {/* 3 Free External Storage Destinations */}
        <div className="bg-white border border-[#E2E5E9] rounded-md p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-[#1D1F20]">External Backup Destinations (Free Tier Friendly)</h2>
            <p className="text-xs text-[#6B7280] mt-0.5">
              Connect any destination below. Backups are encrypted in memory, uploaded directly to your account, and never stored on the KH Cloud VPS.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* 1. Google Drive */}
            <div className="border border-[#E2E5E9] rounded-lg p-4 flex flex-col justify-between gap-3 bg-[#FAFBFB]">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[#1D1F20]">Google Drive</span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#0051C3]">
                    15 GB Free
                  </span>
                </div>
                <p className="text-xs text-[#6B7280]">
                  Uploads encrypted snapshots to a dedicated <code className="cf-code">KH-Cloud-Backups</code> folder in your Drive.
                </p>
                {gdriveDest && (
                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#059669] font-medium truncate">{gdriveDest.label}</span>
                      <StatusBadge tone={gdriveDest.lastStatus === 'FAILED' ? 'red' : 'green'}>
                        {gdriveDest.lastStatus === 'FAILED' ? 'Failed' : 'Connected'}
                      </StatusBadge>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={gdriveDest.scheduleInterval}
                        onChange={(e) => void handleUpdateSchedule(gdriveDest.id, e.target.value)}
                        className="cf-input h-7 text-[11px]"
                      >
                        <option value="daily">Daily Auto</option>
                        <option value="weekly">Weekly Auto</option>
                        <option value="manual">Manual Only</option>
                      </select>
                      <select
                        value={gdriveDest.retentionCount || 7}
                        onChange={(e) => void handleUpdateSchedule(gdriveDest.id, gdriveDest.scheduleInterval, Number(e.target.value))}
                        className="cf-input h-7 text-[11px]"
                      >
                        <option value={7}>Delete &gt; 7 days</option>
                        <option value={14}>Delete &gt; 14 days</option>
                        <option value={30}>Delete &gt; 30 days</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-[#E2E5E9]">
                {gdriveDest ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleRunTeamBackup(gdriveDest.id)}
                      disabled={runningBackup}
                      className="cf-btn-secondary flex-1 text-xs h-8"
                    >
                      Backup Now
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDisconnectDestination(gdriveDest)}
                      className="p-1.5 rounded border border-[#E2E5E9] text-[#DC2626] hover:bg-[#FEF2F2]"
                      title="Disconnect"
                    >
                      <Unplug size={13} />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleConnectGoogleDrive()}
                    disabled={!googleDriveConfigured || connectingProvider === 'GOOGLE_DRIVE'}
                    className="cf-btn-primary w-full text-xs h-8"
                  >
                    <Plus size={13} />
                    <span>{googleDriveConfigured ? 'Connect Google Drive' : 'Google OAuth Not Configured'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* 2. GitHub Private Repo Releases */}
            <div className="border border-[#E2E5E9] rounded-lg p-4 flex flex-col justify-between gap-3 bg-[#FAFBFB]">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[#1D1F20]">GitHub Private Repo</span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#059669]">
                    Free Releases
                  </span>
                </div>
                <p className="text-xs text-[#6B7280]">
                  Stores encrypted <code className="cf-code">.khbak</code> snapshots as Releases inside a private GitHub repository (up to 2 GB/file).
                </p>
                {githubDest && (
                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#059669] font-medium truncate">{githubDest.label}</span>
                      <StatusBadge tone={githubDest.lastStatus === 'FAILED' ? 'red' : 'green'}>
                        {githubDest.lastStatus === 'FAILED' ? 'Failed' : 'Connected'}
                      </StatusBadge>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={githubDest.scheduleInterval}
                        onChange={(e) => void handleUpdateSchedule(githubDest.id, e.target.value)}
                        className="cf-input h-7 text-[11px]"
                      >
                        <option value="daily">Daily Auto</option>
                        <option value="weekly">Weekly Auto</option>
                        <option value="manual">Manual Only</option>
                      </select>
                      <select
                        value={githubDest.retentionCount || 7}
                        onChange={(e) => void handleUpdateSchedule(githubDest.id, githubDest.scheduleInterval, Number(e.target.value))}
                        className="cf-input h-7 text-[11px]"
                      >
                        <option value={7}>Delete &gt; 7 days</option>
                        <option value={14}>Delete &gt; 14 days</option>
                        <option value={30}>Delete &gt; 30 days</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-[#E2E5E9]">
                {githubDest ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleRunTeamBackup(githubDest.id)}
                      disabled={runningBackup}
                      className="cf-btn-secondary flex-1 text-xs h-8"
                    >
                      Backup Now
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDisconnectDestination(githubDest)}
                      className="p-1.5 rounded border border-[#E2E5E9] text-[#DC2626] hover:bg-[#FEF2F2]"
                      title="Disconnect"
                    >
                      <Unplug size={13} />
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => void openGithubConnect()} className="cf-btn-primary w-full text-xs h-8">
                    <FolderGit2 size={13} />
                    <span>Connect GitHub Repo</span>
                  </button>
                )}
              </div>
            </div>

            {/* 3. BYO S3 / Cloudflare R2 / Backblaze B2 */}
            <div className="border border-[#E2E5E9] rounded-lg p-4 flex flex-col justify-between gap-3 bg-[#FAFBFB]">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[13px] font-semibold text-[#1D1F20]">Cloudflare R2 / S3 / B2</span>
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FFF4ED] text-[#C25700]">
                    10 GB Free
                  </span>
                </div>
                <p className="text-xs text-[#6B7280]">
                  Bring your own Cloudflare R2, Backblaze B2, or S3-compatible bucket for encrypted off-site backups.
                </p>
                {s3Dest && (
                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#059669] font-medium truncate">{s3Dest.label}</span>
                      <StatusBadge tone={s3Dest.lastStatus === 'FAILED' ? 'red' : 'green'}>
                        {s3Dest.lastStatus === 'FAILED' ? 'Failed' : 'Connected'}
                      </StatusBadge>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={s3Dest.scheduleInterval}
                        onChange={(e) => void handleUpdateSchedule(s3Dest.id, e.target.value)}
                        className="cf-input h-7 text-[11px]"
                      >
                        <option value="daily">Daily Auto</option>
                        <option value="weekly">Weekly Auto</option>
                        <option value="manual">Manual Only</option>
                      </select>
                      <select
                        value={s3Dest.retentionCount || 7}
                        onChange={(e) => void handleUpdateSchedule(s3Dest.id, s3Dest.scheduleInterval, Number(e.target.value))}
                        className="cf-input h-7 text-[11px]"
                      >
                        <option value={7}>Delete &gt; 7 days</option>
                        <option value={14}>Delete &gt; 14 days</option>
                        <option value={30}>Delete &gt; 30 days</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2 pt-2 border-t border-[#E2E5E9]">
                {s3Dest ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleRunTeamBackup(s3Dest.id)}
                      disabled={runningBackup}
                      className="cf-btn-secondary flex-1 text-xs h-8"
                    >
                      Backup Now
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDisconnectDestination(s3Dest)}
                      className="p-1.5 rounded border border-[#E2E5E9] text-[#DC2626] hover:bg-[#FEF2F2]"
                      title="Disconnect"
                    >
                      <Unplug size={13} />
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => setS3ModalOpen(true)} className="cf-btn-primary w-full text-xs h-8">
                    <Plus size={13} />
                    <span>Connect R2 / S3 Bucket</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* GitHub Repo Modal */}
          {githubModalOpen && (
            <form onSubmit={handleConnectGithub} className="p-4 rounded-lg border border-[#E2E5E9] bg-[#F7F8FA] space-y-3">
              <div className="text-xs font-semibold text-[#1D1F20]">Select Private GitHub Repository for Backups</div>
              {githubRepos.length > 0 ? (
                <select
                  value={githubRepoInput}
                  onChange={(e) => setGithubRepoInput(e.target.value)}
                  className="cf-input h-9 text-xs"
                >
                  {githubRepos.map((r) => (
                    <option key={r.fullName} value={r.fullName}>
                      {r.fullName} {r.private ? '(Private)' : '(Public)'}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  required
                  value={githubRepoInput}
                  onChange={(e) => setGithubRepoInput(e.target.value)}
                  placeholder="owner/my-private-backups"
                  className="cf-input h-9 text-xs"
                />
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setGithubModalOpen(false)} className="cf-btn-secondary h-8 text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={connectingProvider === 'GITHUB_RELEASE'} className="cf-btn-primary h-8 text-xs">
                  {connectingProvider === 'GITHUB_RELEASE' ? 'Connecting...' : 'Save GitHub Repo'}
                </button>
              </div>
            </form>
          )}

          {/* BYO S3 / R2 Modal */}
          {s3ModalOpen && (
            <form onSubmit={handleConnectS3} className="p-4 rounded-lg border border-[#E2E5E9] bg-[#F7F8FA] space-y-3">
              <div className="text-xs font-semibold text-[#1D1F20]">Connect Cloudflare R2 / Backblaze B2 / S3 Bucket</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="url"
                  required
                  placeholder="Endpoint (e.g. https://<account>.r2.cloudflarestorage.com)"
                  value={s3Form.endpoint}
                  onChange={(e) => setS3Form((p) => ({ ...p, endpoint: e.target.value }))}
                  className="cf-input h-9 text-xs"
                />
                <input
                  type="text"
                  required
                  placeholder="Bucket Name"
                  value={s3Form.bucket}
                  onChange={(e) => setS3Form((p) => ({ ...p, bucket: e.target.value }))}
                  className="cf-input h-9 text-xs"
                />
                <input
                  type="text"
                  required
                  placeholder="Access Key ID"
                  value={s3Form.accessKeyId}
                  onChange={(e) => setS3Form((p) => ({ ...p, accessKeyId: e.target.value }))}
                  className="cf-input h-9 text-xs"
                />
                <input
                  type="password"
                  required
                  placeholder="Secret Access Key"
                  value={s3Form.secretAccessKey}
                  onChange={(e) => setS3Form((p) => ({ ...p, secretAccessKey: e.target.value }))}
                  className="cf-input h-9 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setS3ModalOpen(false)} className="cf-btn-secondary h-8 text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={connectingProvider === 'S3'} className="cf-btn-primary h-8 text-xs">
                  {connectingProvider === 'S3' ? 'Verifying...' : 'Verify & Connect'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Selective Restore Modal */}
        {restoreModalSnap && (
          <div className="bg-white border border-[#E2E5E9] rounded-lg p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-[#E2E5E9] pb-3">
              <div>
                <h3 className="text-sm font-semibold text-[#1D1F20]">
                  Selective Restore — <span className="font-mono text-xs">{restoreModalSnap.filename}</span>
                </h3>
                <p className="text-xs text-[#6B7280]">
                  Choose specific projects, databases, S3 buckets, or individual files to restore.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRestoreModalSnap(null)}
                className="cf-btn-secondary h-8 text-xs"
              >
                Close
              </button>
            </div>

            {inspectLoading || !snapshotManifest ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#6B7280]">
                <RefreshCw size={14} className="animate-spin text-[#F6821F]" />
                <span>Downloading &amp; decrypting snapshot manifest...</span>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Projects */}
                  <div className="border border-[#E2E5E9] rounded-md p-3 space-y-2 bg-[#FAFBFB]">
                    <div className="text-xs font-semibold text-[#1D1F20]">Projects &amp; Env Vars ({snapshotManifest.projects.length})</div>
                    {snapshotManifest.projects.length === 0 ? (
                      <div className="text-[11px] text-[#6B7280]">No projects in snapshot.</div>
                    ) : (
                      <div className="space-y-1.5 max-h-44 overflow-y-auto">
                        {snapshotManifest.projects.map((p) => (
                          <label key={p.id} className="flex items-center gap-2 text-xs text-[#1D1F20] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={selectedProjectIds.has(p.id)}
                              onChange={(e) => {
                                const next = new Set(selectedProjectIds);
                                e.target.checked ? next.add(p.id) : next.delete(p.id);
                                setSelectedProjectIds(next);
                              }}
                            />
                            <span className="truncate">{p.name}</span>
                            <span className="text-[10px] text-[#6B7280] ml-auto">{p.envCount} vars</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Databases */}
                  <div className="border border-[#E2E5E9] rounded-md p-3 space-y-2 bg-[#FAFBFB]">
                    <div className="text-xs font-semibold text-[#1D1F20]">Databases ({snapshotManifest.databases.length})</div>
                    {snapshotManifest.databases.length === 0 ? (
                      <div className="text-[11px] text-[#6B7280]">No databases in snapshot.</div>
                    ) : (
                      <div className="space-y-1.5 max-h-44 overflow-y-auto">
                        {snapshotManifest.databases.map((d) => (
                          <label key={d.id} className="flex items-center gap-2 text-xs text-[#1D1F20] cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={!d.hasDump}
                              checked={selectedDatabaseIds.has(d.id)}
                              onChange={(e) => {
                                const next = new Set(selectedDatabaseIds);
                                e.target.checked ? next.add(d.id) : next.delete(d.id);
                                setSelectedDatabaseIds(next);
                              }}
                            />
                            <span className="truncate">{d.name}</span>
                            <span className="text-[10px] text-[#6B7280] ml-auto">{d.hasDump ? d.type : 'No dump'}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* S3 Buckets & Individual Files */}
                  <div className="border border-[#E2E5E9] rounded-md p-3 space-y-2 bg-[#FAFBFB]">
                    <div className="text-xs font-semibold text-[#1D1F20]">S3 Buckets &amp; Files ({snapshotManifest.s3Buckets.length})</div>
                    {snapshotManifest.s3Buckets.length === 0 ? (
                      <div className="text-[11px] text-[#6B7280]">No S3 buckets in snapshot.</div>
                    ) : (
                      <div className="space-y-2 max-h-44 overflow-y-auto">
                        {snapshotManifest.s3Buckets.map((b) => (
                          <div key={b.name} className="space-y-1">
                            <label className="flex items-center gap-2 text-xs font-medium text-[#1D1F20] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedBucketNames.has(b.name)}
                                onChange={(e) => {
                                  const next = new Set(selectedBucketNames);
                                  e.target.checked ? next.add(b.name) : next.delete(b.name);
                                  setSelectedBucketNames(next);
                                }}
                              />
                              <span className="truncate">{b.name}</span>
                              <span className="text-[10px] text-[#6B7280] ml-auto">{b.files.length} files</span>
                            </label>
                            {!selectedBucketNames.has(b.name) && b.files.length > 0 && (
                              <div className="pl-5 space-y-1">
                                {b.files.map((f) => {
                                  const composite = `${b.name}::${f.key}`;
                                  return (
                                    <label key={composite} className="flex items-center gap-1.5 text-[11px] text-[#4A5568] cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={selectedS3Files.has(composite)}
                                        onChange={(e) => {
                                          const next = new Set(selectedS3Files);
                                          e.target.checked ? next.add(composite) : next.delete(composite);
                                          setSelectedS3Files(next);
                                        }}
                                      />
                                      <span className="truncate font-mono">{f.key}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E5E9]">
                  <button type="button" onClick={() => setRestoreModalSnap(null)} className="cf-btn-secondary h-8 text-xs">
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={restoringId === restoreModalSnap.id}
                    onClick={() => void executeSelectiveRestore()}
                    className="cf-btn-primary h-8 text-xs"
                  >
                    {restoringId === restoreModalSnap.id ? 'Restoring Selected...' : 'Restore Selected Items'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Team Cloud Snapshots Table */}
        <div className="bg-white border border-[#E2E5E9] rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E5E9] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1D1F20] flex items-center gap-2">
              <HardDrive size={15} className="text-[#F6821F]" />
              Workspace Cloud Snapshots ({snapshots.length})
            </h2>
          </div>

          {teamLoading ? (
            <TableSkeleton rows={4} cols={5} showToolbar={false} />
          ) : snapshots.length === 0 ? (
            <EmptyState
              icon={<Archive size={20} className="text-[#F6821F]" />}
              title="No cloud snapshots yet"
              description='Connect Google Drive, a private GitHub repo, or Cloudflare R2 above, then click "Backup Now".'
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="cf-table">
                <thead>
                  <tr>
                    <th>Snapshot</th>
                    <th>Destination</th>
                    <th>Includes</th>
                    <th>Size</th>
                    <th>Created</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshots.map((snap) => (
                    <tr key={snap.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          <Lock size={13} className="text-[#059669] shrink-0" />
                          <span className="font-mono text-xs text-[#1D1F20]">{snap.filename}</span>
                        </div>
                      </td>
                      <td>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F3F4F6] text-[#374151]">
                          {providerLabel(snap.provider)}
                        </span>
                      </td>
                      <td className="text-xs text-[#6B7280]">{snap.includes}</td>
                      <td className="text-xs text-[#4A5568] tabular-nums">{formatBytes(snap.sizeBytes)}</td>
                      <td className="text-xs text-[#6B7280] tabular-nums">
                        {new Date(snap.createdAt).toLocaleString()}
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {snap.remoteUrl && (
                            <a
                              href={snap.remoteUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E2E5E9] bg-white hover:bg-[#F7F8FA] text-xs font-medium text-[#1D1F20]"
                            >
                              <ExternalLink size={12} />
                              <span>View</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleRestoreSnapshot(snap)}
                            disabled={restoringId === snap.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E2E5E9] bg-white hover:bg-[#F7F8FA] text-xs font-medium text-[#0051C3]"
                          >
                            <RotateCcw size={12} className={restoringId === snap.id ? 'animate-spin' : ''} />
                            <span>{restoringId === snap.id ? 'Restoring...' : 'Restore'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteSnapshot(snap)}
                            className="p-1.5 rounded border border-[#E2E5E9] text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                            title="Delete Remote Snapshot"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Platform Admin Only: Full VPS Disaster Recovery */}
        {isPlatformAdmin && (
          <div className="space-y-4 pt-4 border-t border-[#E2E5E9]">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#1D1F20]">Platform Admin — Full VPS Disaster Recovery</h2>
                <p className="text-xs text-[#6B7280]">Server-wide SQLite/MinIO/SSL snapshots stored on the host.</p>
              </div>
              <button
                type="button"
                onClick={() => void handleCreateVpsBackup()}
                disabled={creatingVps}
                className="cf-btn-secondary text-xs"
              >
                <Shield size={13} />
                <span>{creatingVps ? 'Creating VPS Snapshot...' : 'Create VPS Snapshot'}</span>
              </button>
            </div>

            <div className="bg-white border border-[#E2E5E9] rounded-md p-4">
              <div className="flex items-start gap-3 mb-3">
                <div className="w-8 h-8 rounded-md bg-[#FFF4ED] flex items-center justify-center text-[#F6821F] shrink-0">
                  <Terminal size={15} />
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-[#1D1F20]">1-Command VPS Disaster Recovery</h3>
                  <p className="text-[11px] text-[#6B7280]">
                    Run this on a fresh server to restore platform DB, MinIO S3 buckets, SSL certificates, and secrets.
                  </p>
                </div>
              </div>
              <div className="bg-[#FAFBFB] border border-[#E2E5E9] rounded-md px-3.5 py-2.5 flex items-center justify-between gap-3">
                <code className="font-mono text-xs text-[#1D1F20] overflow-x-auto whitespace-nowrap">
                  <span className="text-[#F6821F] select-none mr-2">$</span>
                  {restoreCommand}
                </code>
                <button type="button" onClick={() => copyToClipboard(restoreCommand)} className="cf-btn-secondary shrink-0 text-xs">
                  {copiedCmd ? <Check size={12} className="text-[#059669]" /> : <Copy size={12} />}
                  <span>{copiedCmd ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {vpsLoading ? (
              <TableSkeleton rows={3} cols={4} showToolbar={false} />
            ) : vpsBackups.length > 0 && (
              <div className="bg-white border border-[#E2E5E9] rounded-md overflow-hidden">
                <table className="cf-table">
                  <thead>
                    <tr>
                      <th>VPS Archive Filename</th>
                      <th>Size</th>
                      <th>Created</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vpsBackups.map((b) => (
                      <tr key={b.id}>
                        <td className="font-mono text-xs text-[#1D1F20]">{b.filename}</td>
                        <td className="text-xs text-[#4A5568] tabular-nums">{b.sizeFormatted}</td>
                        <td className="text-xs text-[#6B7280] tabular-nums">{new Date(b.createdAt).toLocaleString()}</td>
                        <td className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <a
                              href={`${getApiBase()}/backups/download/${encodeURIComponent(b.filename)}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E2E5E9] bg-white hover:bg-[#F7F8FA] text-xs font-medium text-[#1D1F20]"
                            >
                              <Download size={12} />
                              <span>Download</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleDeleteVpsBackup(b.filename)}
                              className="p-1.5 rounded border border-[#E2E5E9] text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2]"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
