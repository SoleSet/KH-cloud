'use client';

import React, { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { getApiBase } from '@/lib/api';
import { PageHeader, StatCard, StatusBadge, EmptyState } from './ui';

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

export default function BackupsTab() {
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [config, setConfig] = useState<BackupConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const restoreCommand = 'curl -fsSL https://raw.githubusercontent.com/SoleSet/KH-cloud/main/restore.sh | bash';

  const fetchBackups = async () => {
    try {
      setLoading(true);
      const [listRes, configRes] = await Promise.all([
        fetch(`${getApiBase()}/backups/list`),
        fetch(`${getApiBase()}/backups/config`),
      ]);

      if (listRes.ok) {
        const listData = await listRes.json();
        setBackups(listData.backups || []);
      }
      if (configRes.ok) {
        const configData = await configRes.json();
        setConfig(configData.config || null);
      }
    } catch (err: any) {
      console.error('Failed to fetch backup data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBackups();
  }, []);

  const handleCreateBackup = async () => {
    try {
      setCreating(true);
      setMessage(null);
      const res = await fetch(`${getApiBase()}/backups/create`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setMessage({ type: 'success', text: `Encrypted snapshot created successfully (${data.backup?.filename})!` });
        await fetchBackups();
      } else {
        setMessage({ type: 'error', text: data.error || 'Failed to create backup snapshot.' });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Error triggering backup.' });
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteBackup = async (filename: string) => {
    if (!confirm(`Are you sure you want to delete backup snapshot "${filename}"?`)) return;
    try {
      const res = await fetch(`${getApiBase()}/backups/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setBackups((prev) => prev.filter((b) => b.filename !== filename));
        setMessage({ type: 'success', text: `Deleted backup ${filename}` });
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: 'Failed to delete backup.' });
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2500);
  };

  return (
    <div className="cf-page">
      <PageHeader
        title="Backups & Recovery"
        subtitle="Automated AES-256 encrypted snapshots with remote GitHub / S3 sync and 1-command VPS restore."
        actions={
          <>
            <button
              type="button"
              onClick={fetchBackups}
              disabled={loading}
              className="cf-btn-secondary"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleCreateBackup}
              disabled={creating}
              className="cf-btn-primary"
            >
              {creating ? (
                <>
                  <RefreshCw size={14} className="animate-spin" />
                  <span>Encrypting Snapshot...</span>
                </>
              ) : (
                <>
                  <Archive size={14} />
                  <span>Create Snapshot</span>
                </>
              )}
            </button>
          </>
        }
      />

      <div className="cf-page-content space-y-6">
        {message && (
          <div
            className={`p-3.5 rounded-md border flex items-center justify-between gap-3 text-xs font-medium ${
              message.type === 'success'
                ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#16A34A]'
                : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
            }`}
          >
            <div className="flex items-center gap-2">
              {message.type === 'success' ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              <span>{message.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setMessage(null)}
              className="text-[#6B7280] hover:text-[#1D1F20]"
            >
              ✕
            </button>
          </div>
        )}

        {/* Overview KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard
            label="Encryption Standard"
            value="AES-256-CBC"
            icon={<Lock size={15} className="text-[#16A34A]" />}
            hint="PBKDF2 100k iterations"
          />
          <StatCard
            label="Auto-Backup Schedule"
            value="Daily (24h)"
            icon={<RefreshCw size={15} className="text-[#F6821F]" />}
            hint="Automatic zero-downtime capture"
          />
          <StatCard
            label="GitHub Remote Sync"
            value={config?.githubRepoConfigured ? 'Active' : 'Unconfigured'}
            accent={config?.githubRepoConfigured ? 'green' : 'default'}
            hint={config?.githubRepo || 'Configure BACKUP_GITHUB_REPO in .env'}
          />
          <StatCard
            label="Remote S3 / R2 Sync"
            value={config?.s3Configured ? 'Active' : 'Unconfigured'}
            accent={config?.s3Configured ? 'green' : 'default'}
            icon={<Cloud size={15} />}
            hint={config?.s3Bucket ? `Bucket: ${config.s3Bucket}` : 'Cloudflare R2 / AWS S3 target'}
          />
        </div>

        {/* 1-Command Disaster Recovery Box */}
        <div className="bg-white border border-[#E2E5E9] rounded-md p-5 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-md bg-[#FFF4ED] border border-[#F6821F]/25 flex items-center justify-center text-[#F6821F] shrink-0">
              <Terminal size={17} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#1D1F20]">1-Command VPS Disaster Recovery</h3>
              <p className="text-xs text-[#6B7280] mt-0.5">
                Run this on a fresh server to restore SQLite DB, MinIO S3 buckets, SSL certificates, and environment secrets.
              </p>
            </div>
          </div>

          <div className="cf-terminal flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-x-auto select-all">
              <span className="text-[#94A3B8] select-none">$</span>
              <span className="text-[#4ADE80] whitespace-nowrap">{restoreCommand}</span>
            </div>
            <button
              type="button"
              onClick={() => copyToClipboard(restoreCommand)}
              className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded bg-[#262B33] hover:bg-[#323842] text-white text-xs font-medium shrink-0 transition-colors"
            >
              {copiedCmd ? (
                <>
                  <Check size={13} className="text-[#4ADE80]" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy size={13} />
                  <span>Copy Command</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs text-[#4A5568]">
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-[#16A34A] shrink-0" />
              <span>Restores SQLite DB &amp; Prisma Schema</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-[#16A34A] shrink-0" />
              <span>Restores MinIO S3 Files &amp; Buckets</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 size={14} className="text-[#16A34A] shrink-0" />
              <span>Restores Let&apos;s Encrypt SSL &amp; .env</span>
            </div>
          </div>
        </div>

        {/* Snapshot Archives Table */}
        <div className="bg-white border border-[#E2E5E9] rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-[#E2E5E9] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1D1F20] flex items-center gap-2">
              <HardDrive size={15} className="text-[#F6821F]" />
              Snapshot Archives ({backups.length})
            </h2>
          </div>

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#6B7280]">
              <RefreshCw size={15} className="animate-spin text-[#F6821F]" />
              <span>Loading backup archives...</span>
            </div>
          ) : backups.length === 0 ? (
            <EmptyState
              icon={<Archive size={20} className="text-[#F6821F]" />}
              title="No backup archives yet"
              description='Click "Create Snapshot" above to capture your first encrypted snapshot bundle.'
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="cf-table">
                <thead>
                  <tr>
                    <th>Archive Filename</th>
                    <th>Security</th>
                    <th>Size</th>
                    <th>Created</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {backups.map((b) => (
                    <tr key={b.id}>
                      <td className="font-mono text-xs font-medium text-[#1D1F20]">{b.filename}</td>
                      <td>
                        {b.isEncrypted ? (
                          <StatusBadge tone="green">Encrypted</StatusBadge>
                        ) : (
                          <StatusBadge tone="neutral">Standard</StatusBadge>
                        )}
                      </td>
                      <td className="tabular-nums text-xs text-[#4A5568]">{b.sizeFormatted}</td>
                      <td className="text-xs text-[#6B7280] tabular-nums">
                        {new Date(b.createdAt).toLocaleString()}
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-2">
                          <a
                            href={`${getApiBase()}/backups/download/${encodeURIComponent(b.filename)}`}
                            className="cf-btn-secondary cf-btn-sm"
                          >
                            <Download size={12} />
                            <span>Download</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => handleDeleteBackup(b.filename)}
                            className="p-1.5 rounded hover:bg-[#FEF2F2] text-[#6B7280] hover:text-[#DC2626] transition-colors"
                            title="Delete Backup"
                          >
                            <Trash2 size={14} />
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
      </div>
    </div>
  );
}
