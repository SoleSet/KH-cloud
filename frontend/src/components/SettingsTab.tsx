'use client';

import React, { useState, useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest } from '@/lib/api';
import {
  Bell,
  Send,
  Save,
  Check,
  AlertCircle,
  Loader2,
  Hash,
} from 'lucide-react';
import { PageHeader } from './ui';

export default function SettingsTab() {
  const { user, setUser } = useAppStore();

  const [webhookUrl, setWebhookUrl] = useState(user?.discordWebhookUrl || '');
  const [notifyDeploys, setNotifyDeploys] = useState(
    user?.discordNotifyDeploys ?? true
  );
  const [notifyErrors, setNotifyErrors] = useState(
    user?.discordNotifyErrors ?? true
  );
  const [notifyDatabases, setNotifyDatabases] = useState(
    user?.discordNotifyDatabases ?? true
  );

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [testResult, setTestResult] = useState<{
    success: boolean;
    msg: string;
  } | null>(null);

  useEffect(() => {
    if (user) {
      setWebhookUrl(user.discordWebhookUrl || '');
      setNotifyDeploys(user.discordNotifyDeploys ?? true);
      setNotifyErrors(user.discordNotifyErrors ?? true);
      setNotifyDatabases(user.discordNotifyDatabases ?? true);
    }
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setSaving(true);
    setSuccessMsg('');
    setErrorMsg('');
    setTestResult(null);

    try {
      const updatedUser = await apiRequest(`/users/${user.id}/settings`, {
        method: 'POST',
        body: JSON.stringify({
          discordWebhookUrl: webhookUrl || null,
          discordNotifyDeploys: notifyDeploys,
          discordNotifyErrors: notifyErrors,
          discordNotifyDatabases: notifyDatabases,
        }),
      });

      setUser(updatedUser);
      setSuccessMsg('Settings saved successfully!');
      setTimeout(() => setSuccessMsg(''), 4000);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    if (!webhookUrl) {
      setErrorMsg('Please enter a Discord Webhook URL to test.');
      return;
    }
    if (!user) return;

    setTesting(true);
    setTestResult(null);
    setSuccessMsg('');
    setErrorMsg('');

    try {
      await apiRequest(`/users/${user.id}/settings/test-discord`, {
        method: 'POST',
        body: JSON.stringify({
          webhookUrl,
        }),
      });

      setTestResult({
        success: true,
        msg: 'Test notification sent! Check your Discord channel.',
      });
    } catch (err: any) {
      setTestResult({
        success: false,
        msg: err.message || 'Failed to send test notification.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="cf-page">
      <PageHeader
        title="Settings"
        subtitle="Manage account preferences, webhook integrations, and real-time notification rules."
      />

      <div className="cf-page-content">
        <form onSubmit={handleSave} className="space-y-5">
          {/* Status Alerts */}
          {successMsg && (
            <div className="flex items-center gap-2.5 bg-[#F0FDF4] border border-[#BBF7D0] px-4 py-3 rounded-md text-[#16A34A] text-[13px] font-medium">
              <Check size={16} className="shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="flex items-center gap-2.5 bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 rounded-md text-[#DC2626] text-[13px] font-medium">
              <AlertCircle size={16} className="shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Profile Summary Section (Cloudflare 2-column row) */}
          <div className="bg-white border border-[#E5E7EB] rounded-lg grid grid-cols-1 lg:grid-cols-12 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
            <div className="lg:col-span-4 p-5 sm:p-6 bg-[#FAFBFB] border-b lg:border-b-0 lg:border-r border-[#E5E7EB]">
              <h2 className="text-sm font-semibold text-[#1D1F20]">Account Profile</h2>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Your identity across all KH Cloud workspaces and audit logs.
              </p>
            </div>
            <div className="lg:col-span-8 p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="cf-label">Display Name</label>
                <input type="text" value={user?.name || ''} disabled className="cf-input" />
              </div>
              <div>
                <label className="cf-label">Email Address</label>
                <input type="email" value={user?.email || ''} disabled className="cf-input" />
              </div>
            </div>
          </div>

          {/* Discord Webhook Section (Cloudflare 2-column row) */}
          <div className="bg-white border border-[#E5E7EB] rounded-lg grid grid-cols-1 lg:grid-cols-12 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
            <div className="lg:col-span-4 p-5 sm:p-6 bg-[#FAFBFB] border-b lg:border-b-0 lg:border-r border-[#E5E7EB]">
              <div className="flex items-center gap-2 mb-1">
                <Bell size={15} className="text-[#F6821F]" />
                <h2 className="text-sm font-semibold text-[#1D1F20]">Discord Integration</h2>
              </div>
              <p className="text-xs text-[#6B7280] leading-relaxed">
                Receive real-time deployment, database, and error alerts directly in your Discord channel.
              </p>
            </div>
            <div className="lg:col-span-8 p-5 sm:p-6 space-y-4">
              <div>
                <label className="cf-label">Discord Webhook URL</label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Hash size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] pointer-events-none" />
                    <input
                      type="url"
                      value={webhookUrl}
                      onChange={(e) => setWebhookUrl(e.target.value)}
                      placeholder="https://discord.com/api/webhooks/..."
                      className="cf-input pl-9"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={testing || !webhookUrl}
                    onClick={handleSendTest}
                    className="cf-btn-secondary shrink-0"
                  >
                    {testing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    <span>Send Test</span>
                  </button>
                </div>
                <p className="text-xs text-[#6B7280] mt-1.5">
                  Create a webhook in your Discord channel under Integrations → Webhooks.
                </p>
              </div>

              {testResult && (
                <div
                  className={`flex items-center gap-2 px-3.5 py-2.5 rounded-md border text-xs font-medium ${
                    testResult.success
                      ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#16A34A]'
                      : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
                  }`}
                >
                  {testResult.success ? <Check size={14} /> : <AlertCircle size={14} />}
                  <span>{testResult.msg}</span>
                </div>
              )}
            </div>
          </div>

          {/* Notification Preferences Section */}
          <div className="bg-white border border-[#E5E7EB] rounded-lg grid grid-cols-1 lg:grid-cols-12 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
            <div className="lg:col-span-4 p-5 sm:p-6 bg-[#FAFBFB] border-b lg:border-b-0 lg:border-r border-[#E5E7EB]">
              <h2 className="text-sm font-semibold text-[#1D1F20]">Notification Events</h2>
              <p className="text-xs text-[#6B7280] mt-1 leading-relaxed">
                Choose which platform events trigger webhook notifications.
              </p>
            </div>
            <div className="lg:col-span-8 divide-y divide-[#E5E7EB]">
              {[
                {
                  id: 'deploys',
                  label: 'Deployments',
                  desc: 'Notify when builds start, succeed, or fail.',
                  value: notifyDeploys,
                  setter: setNotifyDeploys,
                },
                {
                  id: 'databases',
                  label: 'Databases',
                  desc: 'Notify on database creation, deletion, or status changes.',
                  value: notifyDatabases,
                  setter: setNotifyDatabases,
                },
                {
                  id: 'errors',
                  label: 'Errors & Failures',
                  desc: 'Receive alerts when builds fail or containers crash.',
                  value: notifyErrors,
                  setter: setNotifyErrors,
                },
              ].map((item) => (
                <div
                  key={item.id}
                  className="px-5 sm:px-6 py-4 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-[#1D1F20]">{item.label}</div>
                    <div className="text-xs text-[#6B7280] mt-0.5">{item.desc}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.value}
                    onClick={() => item.setter(!item.value)}
                    className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      item.value ? 'bg-[#F6821F]' : 'bg-[#CBD5E1]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        item.value ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Save Bar */}
          <div className="flex items-center justify-end gap-3 pt-1">
            <button type="submit" disabled={saving} className="cf-btn-primary">
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{saving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
