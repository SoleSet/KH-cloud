'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest, getBaseDomain } from '@/lib/api';
import { useDialog } from './CustomDialogProvider';
import { PageHeader, StatCard, StatusBadge, SubNavTabs } from './ui';
import {
  Send,
  Globe,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  Plus,
  Trash2,
  Copy,
  Check,
  Code2,
  Search,
  Server,
  X,
  ArrowRight,
  Loader2,
} from 'lucide-react';

type MailSubTab = 'overview' | 'domains' | 'keys' | 'logs';

interface MailDomain {
  id: string;
  domain: string;
  dkimSelector: string;
  dkimPublicKey: string;
  spfRecord: string;
  dmarcRecord: string;
  mxRecord: string;
  status: 'PENDING_DNS' | 'VERIFIED' | 'FAILED';
  spfVerified: boolean;
  dkimVerified: boolean;
  dmarcVerified: boolean;
  mxVerified: boolean;
  createdAt: string;
}

interface MailApiKey {
  id: string;
  name: string;
  key: string;
  createdAt: string;
  lastUsedAt?: string;
}

interface MailLog {
  id: string;
  from: string;
  to: string;
  subject: string;
  status: string;
  errorMessage?: string;
  messageId?: string;
  sizeBytes?: number;
  createdAt: string;
}

interface MailStats {
  totalSent: number;
  totalDelivered: number;
  totalFailed: number;
  deliveryRate: number;
  domainsCount: number;
  verifiedDomainsCount: number;
}

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (isNaN(date.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function MailTab() {
  const { activeTeam } = useAppStore();
  const { alert, confirm } = useDialog();

  const [currentTab, setCurrentTab] = useState<MailSubTab>('overview');
  const [stats, setStats] = useState<MailStats | null>(null);
  const [domains, setDomains] = useState<MailDomain[]>([]);
  const [keys, setKeys] = useState<MailApiKey[]>([]);
  const [logs, setLogs] = useState<MailLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Add domain state
  const [addDomainOpen, setAddDomainOpen] = useState(false);
  const [newDomainName, setNewDomainName] = useState('');
  const [selectedDomain, setSelectedDomain] = useState<MailDomain | null>(null);

  // Add API Key state
  const [addKeyOpen, setAddKeyOpen] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [createdKey, setCreatedKey] = useState<string | null>(null);

  // Send Test Email modal
  const [sendOpen, setSendOpen] = useState(false);
  const [sendFrom, setSendFrom] = useState('');
  const [sendTo, setSendTo] = useState('');
  const [sendSubject, setSendSubject] = useState('Welcome to KH Cloud Mail');
  const [sendBody, setSendBody] = useState('<p>Hello from KH Cloud Mail Delivery System!</p><p>This email was delivered via our self-hosted transactional email infrastructure.</p>');
  const [sending, setSending] = useState(false);

  // Copy helper
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Logs filter
  const [logSearch, setLogSearch] = useState('');
  const [logStatus, setLogStatus] = useState('ALL');
  const [selectedLog, setSelectedLog] = useState<MailLog | null>(null);

  const baseDomain = getBaseDomain();

  const loadData = useCallback(async () => {
    if (!activeTeam) return;
    setLoading(true);
    try {
      const [statsRes, domainsRes, keysRes, logsRes] = await Promise.all([
        apiRequest(`/mail/stats?teamId=${activeTeam.id}`).catch(() => null),
        apiRequest(`/mail/domains?teamId=${activeTeam.id}`).catch(() => []),
        apiRequest(`/mail/keys?teamId=${activeTeam.id}`).catch(() => []),
        apiRequest(`/mail/logs?teamId=${activeTeam.id}&status=${logStatus}&search=${encodeURIComponent(logSearch)}`).catch(() => ({ logs: [] })),
      ]);

      if (statsRes) setStats(statsRes);
      if (Array.isArray(domainsRes)) {
        setDomains(domainsRes);
        if (domainsRes.length > 0 && !selectedDomain) {
          setSelectedDomain(domainsRes[0]);
        }
      }
      if (Array.isArray(keysRes)) setKeys(keysRes);
      if (logsRes && Array.isArray(logsRes.logs)) setLogs(logsRes.logs);
    } catch (err: any) {
      console.error('Failed to load mail data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeTeam, logStatus, logSearch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Add Domain
  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDomainName.trim() || !activeTeam) return;
    try {
      const res = await apiRequest('/mail/domains', {
        method: 'POST',
        body: JSON.stringify({ domain: newDomainName.trim(), teamId: activeTeam.id }),
      });
      setDomains((prev) => [res, ...prev]);
      setSelectedDomain(res);
      setAddDomainOpen(false);
      setNewDomainName('');
      setCurrentTab('domains');
      alert({ title: 'Domain Added', message: `Domain ${res.domain} has been registered! Please add the DNS records to verify ownership.`, type: 'success' });
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to add domain', type: 'error' });
    }
  };

  // Verify Domain
  const handleVerifyDomain = async (domainId: string) => {
    if (!activeTeam) return;
    setRefreshing(true);
    try {
      const res = await apiRequest(`/mail/domains/${domainId}/verify?teamId=${activeTeam.id}`, {
        method: 'POST',
      });
      setDomains((prev) => prev.map((d) => (d.id === domainId ? res.domain : d)));
      if (selectedDomain?.id === domainId) {
        setSelectedDomain(res.domain);
      }
      if (res.results.status === 'VERIFIED') {
        alert({ title: 'Domain Verified!', message: `Congratulations! ${res.domain.domain} is verified and ready to send emails.`, type: 'success' });
      } else {
        alert({
          title: 'Verification Incomplete',
          message: `DNS check results:\n• SPF: ${res.results.spf ? '✓ Verified' : '✗ Not Found'}\n• DKIM: ${res.results.dkim ? '✓ Verified' : '✗ Not Found'}\n• DMARC: ${res.results.dmarc ? '✓ Verified' : '○ Pending'}\n\nDNS changes can take several minutes to propagate. Please check your DNS provider.`,
          type: 'warning',
        });
      }
    } catch (err: any) {
      alert({ title: 'Verification Error', message: err.message || 'Failed to verify DNS', type: 'error' });
    } finally {
      setRefreshing(false);
    }
  };

  // Delete Domain
  const handleDeleteDomain = async (domainId: string, domainName: string) => {
    const ok = await confirm({
      title: 'Delete Mail Domain',
      message: `Are you sure you want to remove "${domainName}"? You will not be able to send emails from this domain until re-added.`,
    });
    if (!ok || !activeTeam) return;

    try {
      await apiRequest(`/mail/domains/${domainId}?teamId=${activeTeam.id}`, {
        method: 'DELETE',
      });
      setDomains((prev) => prev.filter((d) => d.id !== domainId));
      if (selectedDomain?.id === domainId) {
        setSelectedDomain(null);
      }
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to delete domain', type: 'error' });
    }
  };

  // Create API Key
  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam) return;
    try {
      const res = await apiRequest('/mail/keys', {
        method: 'POST',
        body: JSON.stringify({ name: newKeyName.trim() || 'Production Mail Key', teamId: activeTeam.id }),
      });
      setKeys((prev) => [res, ...prev]);
      setCreatedKey(res.key);
      setNewKeyName('');
      setAddKeyOpen(false);
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to create API key', type: 'error' });
    }
  };

  // Delete API Key
  const handleDeleteKey = async (keyId: string, name: string) => {
    const ok = await confirm({
      title: 'Revoke API Key',
      message: `Are you sure you want to revoke API key "${name}"? Applications using this key will immediately lose access.`,
    });
    if (!ok || !activeTeam) return;

    try {
      await apiRequest(`/mail/keys/${keyId}?teamId=${activeTeam.id}`, {
        method: 'DELETE',
      });
      setKeys((prev) => prev.filter((k) => k.id !== keyId));
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to revoke key', type: 'error' });
    }
  };

  // Send Test Email
  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !sendFrom || !sendTo) return;
    setSending(true);
    try {
      const res = await apiRequest('/mail/send', {
        method: 'POST',
        body: JSON.stringify({
          from: sendFrom,
          to: sendTo,
          subject: sendSubject,
          html: sendBody,
          teamId: activeTeam.id,
        }),
      });
      alert({ title: 'Email Dispatched', message: `Test email successfully queued/dispatched! Message ID: ${res.messageId}`, type: 'success' });
      setSendOpen(false);
      loadData();
    } catch (err: any) {
      alert({ title: 'Send Failed', message: err.message || 'Could not send test email', type: 'error' });
    } finally {
      setSending(false);
    }
  };

  const renderLogStatusBadge = (status: string) => {
    const upper = (status || '').toUpperCase();
    if (upper === 'SENT' || upper === 'DELIVERED') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-medium bg-[#DCFCE7] text-[#15803D]">
          {upper === 'DELIVERED' ? 'Delivered' : 'Sent'}
        </span>
      );
    }
    if (upper === 'QUEUED') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-medium bg-[#FEF3C7] text-[#B45309]">
          Queued
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-medium bg-[#FEE2E2] text-[#B91C1C]">
        {status || 'Failed'}
      </span>
    );
  };

  return (
    <div className="cf-page">
      <PageHeader
        title="Mail Service"
        subtitle="Transactional email delivery, custom domain SPF/DKIM verification, and SMTP credentials"
        badge={
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#DCFCE7] text-[#15803D]">
            Active
          </span>
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setRefreshing(true);
                loadData();
              }}
              className="cf-btn-secondary"
              title="Refresh"
            >
              <RefreshCw size={14} className={refreshing || loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (domains.length > 0 && !sendFrom) {
                  setSendFrom(`hello@${domains[0].domain}`);
                }
                setSendOpen(true);
              }}
              className="cf-btn-primary"
            >
              <span>Send Test Email</span>
            </button>
          </>
        }
      />

      <SubNavTabs
        activeId={currentTab}
        onChange={(id) => setCurrentTab(id as MailSubTab)}
        items={[
          { id: 'overview', label: 'Overview' },
          { id: 'domains', label: `Domains (${domains.length})` },
          { id: 'keys', label: 'API & SMTP' },
          { id: 'logs', label: 'Logs & Outbox' },
        ]}
      />

      {/* Main Content Area — Full Width */}
      <div className="cf-page-content space-y-5">
        {/* OVERVIEW TAB */}
        {currentTab === 'overview' && (
          <>
            {/* 4-Column KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Total Emails Sent"
                value={(stats?.totalSent ?? 0).toLocaleString()}
              />
              <StatCard
                label="Delivered"
                value={(stats?.totalDelivered ?? 0).toLocaleString()}
                accent="green"
              />
              <StatCard
                label="Success Rate"
                value={`${stats?.deliveryRate ?? 100}%`}
              />
              <StatCard
                label="Verified Domains"
                value={`${stats?.verifiedDomainsCount ?? 0} / ${stats?.domainsCount ?? 0}`}
                accent="blue"
              />
            </div>

            {/* Single-Row 3-Step Onboarding Strip */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg px-6 py-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                <h2 className="text-[15px] font-semibold text-[#1D1F20]">
                  Get started with KH Cloud Mail
                </h2>
                <button
                  type="button"
                  onClick={() => setAddDomainOpen(true)}
                  className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#0051C3] hover:underline"
                >
                  <span>Add Domain</span>
                  <ArrowRight size={14} />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <button
                  type="button"
                  onClick={() => setAddDomainOpen(true)}
                  className="flex items-start gap-3.5 text-left group"
                >
                  <div className="w-8 h-8 rounded-full bg-[#F6821F] text-white font-semibold text-[13px] flex items-center justify-center shrink-0">
                    1
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#1D1F20] group-hover:text-[#0051C3] transition-colors">
                      Add Custom Domain
                    </div>
                    <p className="text-[12.5px] text-[#6B7280] mt-0.5 leading-snug">
                      Configure your sending domain
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentTab('domains')}
                  className="flex items-start gap-3.5 text-left group"
                >
                  <div className="w-8 h-8 rounded-full bg-[#F6821F] text-white font-semibold text-[13px] flex items-center justify-center shrink-0">
                    2
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#1D1F20] group-hover:text-[#0051C3] transition-colors">
                      Configure SPF / DKIM / DMARC
                    </div>
                    <p className="text-[12.5px] text-[#6B7280] mt-0.5 leading-snug">
                      Verify DNS records for authenticity
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setCurrentTab('keys')}
                  className="flex items-start gap-3.5 text-left group"
                >
                  <div className="w-8 h-8 rounded-full bg-[#F6821F] text-white font-semibold text-[13px] flex items-center justify-center shrink-0">
                    3
                  </div>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#1D1F20] group-hover:text-[#0051C3] transition-colors">
                      Send via API or SMTP
                    </div>
                    <p className="text-[12.5px] text-[#6B7280] mt-0.5 leading-snug">
                      Integrate using credentials or HTTP API
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Full-Width Recent Outbox Table */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-6 py-4 border-b border-[#E5E7EB] flex items-center justify-between">
                <h3 className="text-[15px] font-semibold text-[#1D1F20]">Recent Outbox</h3>
                <button
                  type="button"
                  onClick={() => setCurrentTab('logs')}
                  className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#0051C3] hover:underline"
                >
                  <span>View All Logs</span>
                  <ArrowRight size={14} />
                </button>
              </div>

              {logs.length === 0 ? (
                <div className="py-12 px-6 text-center text-[#6B7280] text-[13px]">
                  No emails sent yet. Click &ldquo;Send Test Email&rdquo; to dispatch your first message.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="cf-table">
                    <thead>
                      <tr>
                        <th>Recipient</th>
                        <th>Subject</th>
                        <th>Domain</th>
                        <th>Status</th>
                        <th className="text-right">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody>
                      {logs.slice(0, 8).map((log) => {
                        const senderDomain = log.from?.includes('@') ? log.from.split('@')[1] : '—';
                        return (
                          <tr
                            key={log.id}
                            onClick={() => setSelectedLog(log)}
                            className="cursor-pointer hover:bg-[#FAFBFB] transition-colors"
                          >
                            <td className="font-medium text-[#1D1F20]">{log.to}</td>
                            <td className="text-[#374151] max-w-sm truncate">{log.subject}</td>
                            <td className="text-[#4B5563] font-mono text-[12.5px]">{senderDomain}</td>
                            <td>{renderLogStatusBadge(log.status)}</td>
                            <td className="text-right text-[#6B7280] tabular-nums whitespace-nowrap">
                              {formatRelativeTime(log.createdAt)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {/* DOMAINS TAB */}
        {currentTab === 'domains' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[#1D1F20]">Sending Domains</h2>
                <p className="text-[13px] text-[#6B7280] mt-0.5">
                  Configure custom domains to sign emails with 2048-bit DKIM and pass DMARC/SPF checks.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddDomainOpen(true)}
                className="cf-btn-primary"
              >
                <Plus size={14} />
                <span>Add Domain</span>
              </button>
            </div>

            {domains.length === 0 ? (
              <div className="p-14 text-center rounded-lg bg-white border border-dashed border-[#D1D5DB]">
                <div className="w-12 h-12 rounded-xl bg-[#FFF4ED] text-[#F6821F] mx-auto flex items-center justify-center mb-3">
                  <Globe size={22} />
                </div>
                <h3 className="text-[15px] font-semibold text-[#1D1F20]">No Domains Configured</h3>
                <p className="text-[13px] text-[#6B7280] max-w-sm mx-auto mt-1">
                  Add your sending domain (e.g. <code className="cf-code">mydomain.com</code>) to generate DKIM and SPF verification records.
                </p>
                <button
                  type="button"
                  onClick={() => setAddDomainOpen(true)}
                  className="cf-btn-primary mt-5"
                >
                  <Plus size={14} />
                  <span>Add First Domain</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Domain Selector Column */}
                <div className="space-y-2">
                  {domains.map((dom) => {
                    const isSelected = selectedDomain?.id === dom.id;
                    const isVerified = dom.status === 'VERIFIED';

                    return (
                      <button
                        key={dom.id}
                        type="button"
                        onClick={() => setSelectedDomain(dom)}
                        className={`w-full text-left p-4 rounded-lg border transition-all ${
                          isSelected
                            ? 'bg-[#FFF4ED] border-[#F6821F]/50 text-[#1D1F20]'
                            : 'bg-white border-[#E5E7EB] text-[#374151] hover:bg-[#FAFBFB]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[13.5px] truncate">{dom.domain}</span>
                          <StatusBadge tone={isVerified ? 'green' : 'yellow'} dot={false}>
                            {isVerified ? 'Verified' : 'Pending DNS'}
                          </StatusBadge>
                        </div>
                        <div className="flex items-center gap-3 mt-2 text-[11.5px] text-[#6B7280]">
                          <span>DKIM: <strong className={dom.dkimVerified ? 'text-[#15803D]' : 'text-[#B45309]'}>{dom.dkimVerified ? '✓' : 'Pending'}</strong></span>
                          <span>SPF: <strong className={dom.spfVerified ? 'text-[#15803D]' : 'text-[#B45309]'}>{dom.spfVerified ? '✓' : 'Pending'}</strong></span>
                          <span>DMARC: <strong className={dom.dmarcVerified ? 'text-[#15803D]' : 'text-[#6B7280]'}>{dom.dmarcVerified ? '✓' : 'Optional'}</strong></span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Domain Details & DNS Configuration */}
                {selectedDomain && (
                  <div className="lg:col-span-2 rounded-lg bg-white border border-[#E5E7EB] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                    <div className="px-5 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h3 className="text-[16px] font-semibold text-[#1D1F20]">{selectedDomain.domain}</h3>
                          <StatusBadge tone={selectedDomain.status === 'VERIFIED' ? 'green' : 'yellow'} dot={false}>
                            {selectedDomain.status === 'VERIFIED' ? 'Verified' : 'DNS Pending'}
                          </StatusBadge>
                        </div>
                        <p className="text-[12.5px] text-[#6B7280] mt-0.5">
                          Add these DNS records at your registrar (Cloudflare, GoDaddy, Namecheap).
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleVerifyDomain(selectedDomain.id)}
                          disabled={refreshing}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#16A34A] hover:bg-[#15803D] text-white text-[12.5px] font-medium transition-colors disabled:opacity-60"
                        >
                          <ShieldCheck size={14} />
                          <span>Verify DNS</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDomain(selectedDomain.id, selectedDomain.domain)}
                          className="w-8 h-8 rounded-md border border-[#E5E7EB] text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] hover:border-[#FECACA] inline-flex items-center justify-center transition-colors"
                          title="Delete Domain"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    <div className="p-5 space-y-4">
                      {[
                        {
                          type: 'TXT',
                          title: 'SPF Record',
                          badgeTone: 'bg-[#EFF6FF] text-[#0051C3]',
                          statusText: selectedDomain.spfVerified ? 'Validated' : 'Pending verification',
                          statusClass: selectedDomain.spfVerified ? 'text-[#15803D]' : 'text-[#B45309]',
                          host: '@ (or domain)',
                          hostCopy: undefined,
                          value: selectedDomain.spfRecord,
                          copyId: 'spf',
                        },
                        {
                          type: 'TXT',
                          title: 'DKIM Record (2048-bit RSA)',
                          badgeTone: 'bg-[#FFF4ED] text-[#C25700]',
                          statusText: selectedDomain.dkimVerified ? 'Validated' : 'Pending verification',
                          statusClass: selectedDomain.dkimVerified ? 'text-[#15803D]' : 'text-[#B45309]',
                          host: `${selectedDomain.dkimSelector}._domainkey`,
                          hostCopy: 'dkim_host',
                          value: selectedDomain.dkimPublicKey,
                          copyId: 'dkim_val',
                        },
                        {
                          type: 'TXT',
                          title: 'DMARC Policy',
                          badgeTone: 'bg-[#FEF3C7] text-[#B45309]',
                          statusText: selectedDomain.dmarcVerified ? 'Validated' : 'Recommended',
                          statusClass: selectedDomain.dmarcVerified ? 'text-[#15803D]' : 'text-[#6B7280]',
                          host: '_dmarc',
                          hostCopy: undefined,
                          value: selectedDomain.dmarcRecord,
                          copyId: 'dmarc',
                        },
                        {
                          type: 'MX',
                          title: 'Inbound / MX Routing',
                          badgeTone: 'bg-[#F3F4F6] text-[#374151]',
                          statusText: 'Priority 10',
                          statusClass: 'text-[#6B7280]',
                          host: '@',
                          hostCopy: undefined,
                          value: selectedDomain.mxRecord,
                          copyId: 'mx',
                        },
                      ].map((rec) => (
                        <div key={rec.copyId} className="p-4 rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold ${rec.badgeTone}`}>
                                {rec.type}
                              </span>
                              <span className="text-[13px] font-semibold text-[#1D1F20]">{rec.title}</span>
                            </div>
                            <span className={`text-[12px] font-medium ${rec.statusClass}`}>
                              {rec.statusText}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12px]">
                            <div>
                              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1">Host / Name</div>
                              <div className="flex items-center justify-between bg-white px-2.5 h-8 rounded border border-[#E5E7EB]">
                                <code className="text-[#1D1F20] font-mono text-[12px] truncate">{rec.host}</code>
                                {rec.hostCopy && (
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(rec.host, rec.hostCopy!)}
                                    className="ml-2 text-[#6B7280] hover:text-[#1D1F20] shrink-0"
                                  >
                                    {copiedKey === rec.hostCopy ? <Check size={13} className="text-[#16A34A]" /> : <Copy size={13} />}
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="sm:col-span-2">
                              <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1">Value / Target</div>
                              <div className="flex items-center justify-between bg-white px-2.5 h-8 rounded border border-[#E5E7EB]">
                                <code className="text-[#1D1F20] font-mono text-[12px] truncate select-all">{rec.value}</code>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(rec.value, rec.copyId)}
                                  className="ml-2 text-[#6B7280] hover:text-[#1D1F20] shrink-0"
                                >
                                  {copiedKey === rec.copyId ? <Check size={13} className="text-[#16A34A]" /> : <Copy size={13} />}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* API & SMTP TAB */}
        {currentTab === 'keys' && (
          <div className="space-y-5">
            {/* SMTP Server Connection Card */}
            <div className="p-5 rounded-lg bg-white border border-[#E5E7EB] space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-[#FFF4ED] border border-[#F6821F]/20 text-[#F6821F] flex items-center justify-center shrink-0">
                  <Server size={17} />
                </div>
                <div>
                  <h3 className="text-[15px] font-semibold text-[#1D1F20]">SMTP Server Connection</h3>
                  <p className="text-[12.5px] text-[#6B7280]">
                    Compatible with Nodemailer, Python, Rails, Django, and WordPress.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="p-3.5 rounded-lg bg-[#FAFBFB] border border-[#E5E7EB]">
                  <div className="text-[10.5px] text-[#6B7280] uppercase tracking-wider font-semibold">SMTP Host</div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <code className="text-[12.5px] font-mono text-[#1D1F20] truncate">mail.{baseDomain}</code>
                    <button
                      type="button"
                      onClick={() => handleCopy(`mail.${baseDomain}`, 'smtp_host')}
                      className="text-[#6B7280] hover:text-[#1D1F20] shrink-0"
                    >
                      {copiedKey === 'smtp_host' ? <Check size={13} className="text-[#16A34A]" /> : <Copy size={13} />}
                    </button>
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-[#FAFBFB] border border-[#E5E7EB]">
                  <div className="text-[10.5px] text-[#6B7280] uppercase tracking-wider font-semibold">Ports</div>
                  <div className="text-[12.5px] font-mono text-[#1D1F20] mt-1">
                    2525 <span className="text-[#6B7280]">(Standard)</span> · 587
                  </div>
                </div>

                <div className="p-3.5 rounded-lg bg-[#FAFBFB] border border-[#E5E7EB]">
                  <div className="text-[10.5px] text-[#6B7280] uppercase tracking-wider font-semibold">Username</div>
                  <div className="text-[12.5px] font-mono text-[#374151] mt-1 truncate">Your Mail API Key</div>
                </div>

                <div className="p-3.5 rounded-lg bg-[#FAFBFB] border border-[#E5E7EB]">
                  <div className="text-[10.5px] text-[#6B7280] uppercase tracking-wider font-semibold">Password</div>
                  <div className="text-[12.5px] font-mono text-[#374151] mt-1 truncate">Your Mail API Key</div>
                </div>
              </div>
            </div>

            {/* API Keys Table Card */}
            <div className="rounded-lg bg-white border border-[#E5E7EB] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-5 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#1D1F20]">Mail API Keys</h3>
                  <p className="text-[12.5px] text-[#6B7280]">
                    Authenticate sending via REST API or SMTP credentials.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddKeyOpen(true)}
                  className="cf-btn-primary"
                >
                  <Plus size={14} />
                  <span>Create API Key</span>
                </button>
              </div>

              {createdKey && (
                <div className="m-5 p-4 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-[13px]">
                  <div className="font-semibold text-[#15803D] flex items-center gap-2">
                    <CheckCircle2 size={16} />
                    <span>API Key Created Successfully</span>
                  </div>
                  <p className="text-[#374151] mt-1 text-[12.5px]">
                    Copy this key now. For security, it will not be shown in full again.
                  </p>
                  <div className="flex items-center justify-between gap-2 mt-3 bg-white px-3 py-2 rounded-md border border-[#BBF7D0]">
                    <code className="text-[#15803D] font-mono text-[12.5px] select-all truncate">{createdKey}</code>
                    <button
                      type="button"
                      onClick={() => handleCopy(createdKey, 'new_created_key')}
                      className="cf-btn-secondary cf-btn-sm shrink-0"
                    >
                      {copiedKey === 'new_created_key' ? <Check size={13} className="text-[#16A34A]" /> : <Copy size={13} />}
                      <span>{copiedKey === 'new_created_key' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>
              )}

              {keys.length === 0 ? (
                <div className="py-12 px-5 text-center text-[#6B7280] text-[13px]">
                  No API keys created yet. Create an API key to send emails programmatically.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="cf-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>Key Prefix</th>
                        <th>Created</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {keys.map((k) => (
                        <tr key={k.id}>
                          <td className="font-semibold text-[#1D1F20]">{k.name}</td>
                          <td>
                            <div className="inline-flex items-center gap-2">
                              <code className="cf-code text-[12px]">
                                {k.key.substring(0, 16)}••••••••••••
                              </code>
                              <button
                                type="button"
                                onClick={() => handleCopy(k.key, k.id)}
                                className="text-[#6B7280] hover:text-[#1D1F20]"
                                title="Copy Key"
                              >
                                {copiedKey === k.id ? <Check size={13} className="text-[#16A34A]" /> : <Copy size={13} />}
                              </button>
                            </div>
                          </td>
                          <td className="text-[#6B7280]">
                            {new Date(k.createdAt).toLocaleDateString()}
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteKey(k.id, k.name)}
                              className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                              title="Revoke Key"
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Code Snippets Card */}
            <div className="rounded-lg bg-white border border-[#E5E7EB] overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-5 py-4 border-b border-[#E5E7EB] flex items-center gap-2">
                <Code2 size={16} className="text-[#F6821F]" />
                <h3 className="text-[15px] font-semibold text-[#1D1F20]">Integration Code Examples</h3>
              </div>
              <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-[#4B5563]">
                    Node.js / TypeScript (Nodemailer)
                  </div>
                  <pre className="p-4 rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] text-[12px] font-mono text-[#1D1F20] overflow-x-auto leading-relaxed m-0">
{`import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  host: 'mail.${baseDomain}',
  port: 2525,
  secure: false,
  auth: {
    user: 'kh_mail_live_YOUR_API_KEY',
    pass: 'kh_mail_live_YOUR_API_KEY',
  },
});

await transporter.sendMail({
  from: 'hello@${domains[0]?.domain || 'yourdomain.com'}',
  to: 'user@example.com',
  subject: 'Hello from KH Cloud!',
  html: '<p>Sent with KH Cloud Mail!</p>',
});`}
                  </pre>
                </div>

                <div className="space-y-2">
                  <div className="text-[12px] font-semibold uppercase tracking-wider text-[#4B5563]">
                    cURL / Resend-Compatible REST API
                  </div>
                  <pre className="p-4 rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] text-[12px] font-mono text-[#1D1F20] overflow-x-auto leading-relaxed m-0">
{`curl -X POST https://api.${baseDomain}/api/v1/emails \\
  -H "Authorization: Bearer kh_mail_live_YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "from": "hello@${domains[0]?.domain || 'yourdomain.com'}",
    "to": ["user@example.com"],
    "subject": "Hello via KH Cloud REST API",
    "html": "<strong>It works!</strong>"
  }'`}
                  </pre>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* LOGS TAB */}
        {currentTab === 'logs' && (
          <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
            <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[#1D1F20]">
                  Mail Delivery Logs <span className="text-[#6B7280] font-normal">({logs.length})</span>
                </h2>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                  <input
                    type="text"
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                    placeholder="Search by recipient, subject..."
                    className="cf-input h-8 pl-9 pr-3 text-[13px]"
                  />
                </div>

                <select
                  value={logStatus}
                  onChange={(e) => setLogStatus(e.target.value)}
                  className="cf-select h-8 w-auto min-w-[130px] text-[12.5px]"
                >
                  <option value="ALL">All Status</option>
                  <option value="SENT">Sent / Delivered</option>
                  <option value="QUEUED">Queued</option>
                  <option value="FAILED">Failed</option>
                </select>
              </div>
            </div>

            {logs.length === 0 ? (
              <div className="py-16 text-center text-[#6B7280] text-[13px]">
                No matching mail logs found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="cf-table">
                  <thead>
                    <tr>
                      <th>Status</th>
                      <th>Recipient</th>
                      <th>Subject</th>
                      <th>Sender</th>
                      <th className="text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log) => (
                      <tr
                        key={log.id}
                        onClick={() => setSelectedLog(log)}
                        className="cursor-pointer hover:bg-[#FAFBFB] transition-colors"
                      >
                        <td>{renderLogStatusBadge(log.status)}</td>
                        <td className="font-medium text-[#1D1F20]">{log.to}</td>
                        <td className="text-[#374151] max-w-xs truncate">{log.subject}</td>
                        <td className="text-[#6B7280] font-mono text-[12px]">{log.from}</td>
                        <td className="text-right text-[#6B7280] whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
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

      {/* ADD DOMAIN MODAL */}
      {addDomainOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white border border-[#E5E7EB] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[16px] font-semibold text-[#1D1F20]">Add Custom Sending Domain</h3>
                <p className="text-[13px] text-[#6B7280] mt-0.5">
                  We&rsquo;ll generate DKIM, SPF, and DMARC records for your DNS provider.
                </p>
              </div>
              <button type="button" onClick={() => setAddDomainOpen(false)} className="text-[#6B7280] hover:text-[#1D1F20] p-1">
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleAddDomain} className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">Domain Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. yourdomain.com or mail.yourdomain.com"
                  value={newDomainName}
                  onChange={(e) => setNewDomainName(e.target.value)}
                  className="cf-input h-9 px-3 text-[13px]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAddDomainOpen(false)} className="cf-btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="cf-btn-primary">
                  Add Domain
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE API KEY MODAL */}
      {addKeyOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-xl bg-white border border-[#E5E7EB] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[16px] font-semibold text-[#1D1F20]">Create Mail API Key</h3>
                <p className="text-[13px] text-[#6B7280] mt-0.5">
                  Generate a credential to authenticate HTTP API or SMTP traffic.
                </p>
              </div>
              <button type="button" onClick={() => setAddKeyOpen(false)} className="text-[#6B7280] hover:text-[#1D1F20] p-1">
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateKey} className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">Key Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Production Next.js App"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  className="cf-input h-9 px-3 text-[13px]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setAddKeyOpen(false)} className="cf-btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="cf-btn-primary">
                  Create Key
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SEND TEST EMAIL MODAL */}
      {sendOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl bg-white border border-[#E5E7EB] p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-[16px] font-semibold text-[#1D1F20]">Send Test Email</h3>
              <button type="button" onClick={() => setSendOpen(false)} className="text-[#6B7280] hover:text-[#1D1F20] p-1">
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSendTestEmail} className="space-y-3.5">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1">From</label>
                <input
                  type="text"
                  required
                  placeholder={`hello@${domains[0]?.domain || 'yourdomain.com'}`}
                  value={sendFrom}
                  onChange={(e) => setSendFrom(e.target.value)}
                  className="cf-input h-9 px-3 text-[13px]"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1">To (Recipient)</label>
                <input
                  type="email"
                  required
                  placeholder="your.personal@email.com"
                  value={sendTo}
                  onChange={(e) => setSendTo(e.target.value)}
                  className="cf-input h-9 px-3 text-[13px]"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1">Subject</label>
                <input
                  type="text"
                  required
                  value={sendSubject}
                  onChange={(e) => setSendSubject(e.target.value)}
                  className="cf-input h-9 px-3 text-[13px]"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1">HTML Content</label>
                <textarea
                  rows={4}
                  value={sendBody}
                  onChange={(e) => setSendBody(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-[#FAFBFB] border border-[#E5E7EB] text-[12.5px] text-[#1D1F20] font-mono focus:outline-none focus:border-[#F6821F] focus:ring-2 focus:ring-[#F6821F]/15"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setSendOpen(false)} className="cf-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={sending} className="cf-btn-primary">
                  {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                  <span>{sending ? 'Sending...' : 'Send Message'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LOG DETAILS MODAL */}
      {selectedLog && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-xl bg-white border border-[#E5E7EB] p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between border-b border-[#E5E7EB] pb-3">
              <div className="min-w-0">
                <h3 className="text-[15px] font-semibold text-[#1D1F20]">Email Delivery Details</h3>
                {selectedLog.messageId && (
                  <code className="text-[11px] text-[#6B7280] font-mono truncate block mt-0.5">{selectedLog.messageId}</code>
                )}
              </div>
              <button type="button" onClick={() => setSelectedLog(null)} className="text-[#6B7280] hover:text-[#1D1F20] p-1">
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-[13px]">
              <div className="grid grid-cols-3 gap-2 items-center">
                <div className="text-[#6B7280]">Status</div>
                <div className="col-span-2">{renderLogStatusBadge(selectedLog.status)}</div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="text-[#6B7280]">To</div>
                <div className="col-span-2 font-medium text-[#1D1F20]">{selectedLog.to}</div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="text-[#6B7280]">From</div>
                <div className="col-span-2 text-[#374151] font-mono text-[12px]">{selectedLog.from}</div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="text-[#6B7280]">Subject</div>
                <div className="col-span-2 text-[#1D1F20]">{selectedLog.subject}</div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="text-[#6B7280]">Timestamp</div>
                <div className="col-span-2 text-[#6B7280]">{new Date(selectedLog.createdAt).toLocaleString()}</div>
              </div>

              {selectedLog.errorMessage && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[12.5px]">
                  <div className="font-semibold">Error Message</div>
                  <div className="font-mono mt-0.5">{selectedLog.errorMessage}</div>
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button type="button" onClick={() => setSelectedLog(null)} className="cf-btn-secondary">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
