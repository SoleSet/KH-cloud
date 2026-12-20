'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { useDialog } from './CustomDialogProvider';
import {
  Loader2, ShieldCheck, Activity, Copy, Check, Eye, EyeOff,
  RefreshCw, Trash2, AlertCircle, Server, Terminal, Wrench
} from 'lucide-react';
import { StatusBadge } from './ui';

export default function ProxiesPanel({ projectId }: { projectId: string }) {
  const { confirm, alert } = useDialog();

  const [loading, setLoading] = useState(true);
  const [resources, setResources] = useState<any[]>([]);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);

  // Connection info state
  const [connectionInfo, setConnectionInfo] = useState<any | null>(null);
  const [showUri, setShowUri] = useState(false);
  const [copied, setCopied] = useState(false);

  // Diagnostics state
  const [diagnostics, setDiagnostics] = useState<any | null>(null);
  const [diagnosing, setDiagnosing] = useState(false);

  const fetchResources = async () => {
    try {
      const data = await apiRequest(`/projects/${projectId}/networking/resources`);
      setResources(data);
    } catch (err: any) {
      if (err.status !== 401 && err.status !== 403) {
        console.error('Failed to load proxy resources:', err);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchResources();
  }, [projectId]);

  useEffect(() => {
    const isBusy = resources.some((r) => r.status === 'PROVISIONING' || r.status === 'REMOVING');
    if (!isBusy) return;

    const interval = setInterval(() => {
      fetchResources();
    }, 2500);
    return () => clearInterval(interval);
  }, [resources, projectId]);

  const handleEnableProxy = async () => {
    setActionInProgress('enable');
    try {
      await apiRequest(`/projects/${projectId}/networking/resources`, {
        method: 'POST',
        body: JSON.stringify({ type: 'WEBSOCKET_PROXY', provider: 'XRAY' }),
      });
      await fetchResources();
    } catch (err: any) {
      alert({
        title: 'Provisioning Failed',
        message: err.message || 'Failed to enable proxy.',
        type: 'error',
      });
    } finally {
      setActionInProgress(null);
    }
  };

  const handleReconcile = async (resourceId: string) => {
    setActionInProgress(`reconcile-${resourceId}`);
    try {
      await apiRequest(`/projects/${projectId}/networking/resources/${resourceId}/reconcile`, {
        method: 'POST',
      });
      await fetchResources();
      alert({
        title: 'Reconciliation Started',
        message: 'Proxy configuration has been synchronized with Traefik edge routing.',
        type: 'info',
      });
    } catch (err: any) {
      alert({
        title: 'Reconciliation Failed',
        message: err.message || 'Failed to re-sync proxy.',
        type: 'error',
      });
    } finally {
      setActionInProgress(null);
    }
  };

  const handleDisableProxy = async (resourceId: string) => {
    const confirmed = await confirm({
      title: 'Disable Proxy',
      message: 'Are you sure you want to disable this proxy? All current connections will be dropped.',
      confirmText: 'Disable',
      isDanger: true,
    });
    if (!confirmed) return;

    setActionInProgress(`disable-${resourceId}`);
    try {
      await apiRequest(`/projects/${projectId}/networking/resources/${resourceId}`, {
        method: 'DELETE',
      });
      await fetchResources();
      if (connectionInfo?.id === resourceId) setConnectionInfo(null);
      setDiagnostics(null);
    } catch (err: any) {
      alert({
        title: 'Action Failed',
        message: err.message || 'Failed to disable proxy.',
        type: 'error',
      });
    } finally {
      setActionInProgress(null);
    }
  };

  const handleRegenerate = async (resourceId: string) => {
    const confirmed = await confirm({
      title: 'Regenerate Credential',
      message: 'All existing proxy connections using the current credential will immediately stop working. Continue?',
      confirmText: 'Regenerate',
      isDanger: true,
    });
    if (!confirmed) return;

    setActionInProgress(`regenerate-${resourceId}`);
    try {
      await apiRequest(`/projects/${projectId}/networking/resources/${resourceId}/regenerate`, {
        method: 'POST',
      });
      await fetchResources();
      setConnectionInfo(null);
      setShowUri(false);
      setDiagnostics(null);
    } catch (err: any) {
      alert({
        title: 'Regeneration Failed',
        message: err.message || 'Failed to rotate credential.',
        type: 'error',
      });
    } finally {
      setActionInProgress(null);
    }
  };

  const handleShowConnection = async (resourceId: string) => {
    if (connectionInfo?.id === resourceId) {
      setConnectionInfo(null);
      return;
    }

    setActionInProgress(`fetch-conn-${resourceId}`);
    try {
      const data = await apiRequest(`/projects/${projectId}/networking/resources/${resourceId}`);
      setConnectionInfo(data);
      setShowUri(false);
    } catch (err: any) {
      alert({
        title: 'Access Denied',
        message: err.message || 'Failed to retrieve connection information.',
        type: 'error',
      });
    } finally {
      setActionInProgress(null);
    }
  };

  const handleDiagnose = async (resourceId: string) => {
    setDiagnosing(true);
    try {
      const data = await apiRequest(`/projects/${projectId}/networking/resources/${resourceId}/diagnose`);
      setDiagnostics(data);
    } catch (err: any) {
      alert({
        title: 'Diagnostics Failed',
        message: err.message || 'Unable to query proxy container status.',
        type: 'error',
      });
    } finally {
      setDiagnosing(false);
    }
  };

  const copyToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  const wsProxy = resources.find((r) => r.type === 'WEBSOCKET_PROXY');

  if (loading) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-lg px-5 py-6 flex items-center gap-2.5 text-[13px] text-[#6B7280]">
        <Loader2 size={15} className="animate-spin text-[#F6821F]" />
        <span>Loading proxy configuration...</span>
      </div>
    );
  }

  const proxyBadgeTone =
    wsProxy?.status === 'READY' ? 'green' : wsProxy?.status === 'ERROR' ? 'red' : 'yellow';

  return (
    <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
      {/* Card Header */}
      <div className="px-5 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-[15px] font-semibold text-[#1D1F20]">WebSocket Proxy</h2>
            {wsProxy && (
              <StatusBadge tone={proxyBadgeTone}>
                {wsProxy.status}
              </StatusBadge>
            )}
          </div>
          <p className="text-[12.5px] text-[#6B7280] mt-0.5">
            Deploy a VLESS WebSocket proxy routed directly via Traefik edge (TLS port 443).
          </p>
        </div>

        {!wsProxy && (
          <button
            type="button"
            className="cf-btn-primary shrink-0"
            onClick={handleEnableProxy}
            disabled={actionInProgress === 'enable'}
          >
            {actionInProgress === 'enable' ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <ShieldCheck size={14} />
            )}
            <span>Enable Proxy</span>
          </button>
        )}
      </div>

      {wsProxy ? (
        <div className="p-5 space-y-5">
          {/* 4-Column Metadata Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Provider', value: wsProxy.provider || 'XRAY', mono: false },
              { label: 'Protocol', value: 'VLESS', mono: false },
              { label: 'Transport', value: 'WS (TLS 443)', mono: false },
              { label: 'Path', value: '/v2ray-ws', mono: true },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] px-4 py-3"
              >
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">
                  {item.label}
                </div>
                <div
                  className={`text-[13.5px] font-semibold mt-1 ${
                    item.mono ? 'font-mono text-[#C25700]' : 'text-[#1D1F20]'
                  }`}
                >
                  {item.value}
                </div>
              </div>
            ))}
          </div>

          {/* Error Banner */}
          {wsProxy.status === 'ERROR' && (
            <div className="p-4 rounded-lg bg-[#FEF2F2] border border-[#FECACA] space-y-3">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#B91C1C]">
                <AlertCircle size={15} />
                <span>Proxy provisioning encountered an error</span>
              </div>
              {wsProxy.errorDetails && (
                <pre className="m-0 p-3 rounded-md bg-white border border-[#FECACA] text-[12px] font-mono text-[#991B1B] whitespace-pre-wrap break-all">
                  {wsProxy.errorDetails}
                </pre>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="cf-btn-primary cf-btn-sm"
                  onClick={() => handleReconcile(wsProxy.id)}
                  disabled={actionInProgress !== null}
                >
                  <RefreshCw size={12} className={actionInProgress?.startsWith('reconcile') ? 'animate-spin' : ''} />
                  <span>Retry Provisioning</span>
                </button>
                <button
                  type="button"
                  className="cf-btn-secondary cf-btn-sm"
                  onClick={() => handleDiagnose(wsProxy.id)}
                  disabled={diagnosing}
                >
                  <Wrench size={12} />
                  <span>Run Diagnostics</span>
                </button>
              </div>
            </div>
          )}

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="cf-btn-secondary cf-btn-sm"
              onClick={() => handleShowConnection(wsProxy.id)}
              disabled={wsProxy.status !== 'READY' || actionInProgress?.startsWith('fetch-conn')}
            >
              {actionInProgress === `fetch-conn-${wsProxy.id}` ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Activity size={13} />
              )}
              <span>{connectionInfo?.id === wsProxy.id ? 'Hide Connection' : 'Show Connection'}</span>
            </button>

            <button
              type="button"
              className="cf-btn-secondary cf-btn-sm"
              onClick={() => handleDiagnose(wsProxy.id)}
              disabled={diagnosing || actionInProgress !== null}
              title="Inspect Docker runtime container and health"
            >
              {diagnosing ? <Loader2 size={13} className="animate-spin" /> : <Server size={13} />}
              <span>Diagnose</span>
            </button>

            <button
              type="button"
              className="cf-btn-secondary cf-btn-sm"
              onClick={() => handleRegenerate(wsProxy.id)}
              disabled={wsProxy.status === 'PROVISIONING' || wsProxy.status === 'REMOVING' || actionInProgress !== null}
            >
              {actionInProgress === `regenerate-${wsProxy.id}` ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <RefreshCw size={13} />
              )}
              <span>Regenerate Credential</span>
            </button>

            <button
              type="button"
              className="cf-btn-secondary cf-btn-sm border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]"
              onClick={() => handleDisableProxy(wsProxy.id)}
              disabled={wsProxy.status === 'PROVISIONING' || wsProxy.status === 'REMOVING' || actionInProgress !== null}
            >
              {actionInProgress === `disable-${wsProxy.id}` ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Trash2 size={13} />
              )}
              <span>Disable</span>
            </button>
          </div>

          {/* Diagnostics Panel */}
          {diagnostics && (
            <div className="rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#1D1F20]">
                  <Server size={14} className={diagnostics.running ? 'text-[#16A34A]' : 'text-[#DC2626]'} />
                  <span>Proxy Runtime Health</span>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge tone={diagnostics.running ? 'green' : 'red'}>
                    Container: {diagnostics.containerStatus || (diagnostics.running ? 'running' : 'stopped')}
                  </StatusBadge>
                  <button
                    type="button"
                    onClick={() => setDiagnostics(null)}
                    className="text-[12px] font-medium text-[#6B7280] hover:text-[#1D1F20]"
                  >
                    Dismiss
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12.5px] bg-white border border-[#E5E7EB] rounded-md p-3">
                <div>
                  <span className="text-[#6B7280]">Edge Domain: </span>
                  <span className="font-mono text-[#1D1F20] break-all">{diagnostics.canonicalDomain}</span>
                </div>
                <div>
                  <span className="text-[#6B7280]">Internal Port: </span>
                  <span className="font-mono text-[#1D1F20]">10000 (ws)</span>
                </div>
                <div>
                  <span className="text-[#6B7280]">Exit Code: </span>
                  <span
                    className={`font-mono font-semibold ${
                      diagnostics.exitCode === 0 || diagnostics.running ? 'text-[#15803D]' : 'text-[#B91C1C]'
                    }`}
                  >
                    {diagnostics.exitCode ?? (diagnostics.running ? 0 : 'N/A')}
                  </span>
                </div>
              </div>

              {diagnostics.logs && (
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    <Terminal size={12} />
                    <span>Container Logs</span>
                  </div>
                  <pre className="m-0 p-3 bg-white border border-[#E5E7EB] rounded-md text-[12px] text-[#1D1F20] font-mono max-h-[180px] overflow-y-auto overflow-x-auto leading-relaxed">
                    {diagnostics.logs}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* Connection Information Panel */}
          {connectionInfo?.id === wsProxy.id && connectionInfo.connectionInfo && (
            <div className="rounded-lg bg-[#FFF9F4] border border-[#F6821F]/30 p-4 space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[13.5px] font-semibold text-[#C25700]">
                    VLESS Connection String (URI)
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(connectionInfo.connectionInfo.uri)}
                    className="cf-btn-secondary cf-btn-sm"
                  >
                    {copied ? <Check size={13} className="text-[#16A34A]" /> : <Copy size={13} />}
                    <span>{copied ? 'Copied' : 'Copy URI'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 rounded-md bg-white border border-[#E5E7EB] px-3 h-10">
                  <input
                    type={showUri ? 'text' : 'password'}
                    readOnly
                    value={connectionInfo.connectionInfo.uri}
                    className="flex-1 bg-transparent border-0 outline-none font-mono text-[12.5px] text-[#1D1F20] min-w-0"
                  />
                  <button
                    type="button"
                    onClick={() => setShowUri((prev) => !prev)}
                    className="text-[#6B7280] hover:text-[#1D1F20] shrink-0"
                    title={showUri ? 'Hide URI' : 'Reveal URI'}
                  >
                    {showUri ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                  Manual Client Parameters
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 bg-white border border-[#E5E7EB] rounded-md p-3.5 text-[12.5px]">
                  <div>
                    <div className="text-[10.5px] uppercase tracking-wider text-[#6B7280] font-semibold">Address</div>
                    <div className="font-mono text-[#1D1F20] mt-0.5 break-all">{connectionInfo.connectionInfo.address}</div>
                  </div>
                  <div>
                    <div className="text-[10.5px] uppercase tracking-wider text-[#6B7280] font-semibold">Port</div>
                    <div className="font-mono text-[#1D1F20] mt-0.5">{connectionInfo.connectionInfo.port}</div>
                  </div>
                  <div>
                    <div className="text-[10.5px] uppercase tracking-wider text-[#6B7280] font-semibold">Transport</div>
                    <div className="font-mono text-[#1D1F20] mt-0.5">{connectionInfo.connectionInfo.transport} (WebSocket)</div>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-2">
                    <div className="text-[10.5px] uppercase tracking-wider text-[#6B7280] font-semibold">UUID</div>
                    <div className="font-mono text-[#C25700] mt-0.5 break-all">{connectionInfo.connectionInfo.uuid}</div>
                  </div>
                  <div>
                    <div className="text-[10.5px] uppercase tracking-wider text-[#6B7280] font-semibold">Path</div>
                    <div className="font-mono text-[#C25700] mt-0.5">{connectionInfo.connectionInfo.path}</div>
                  </div>
                  <div className="sm:col-span-2 lg:col-span-3 pt-1 border-t border-[#F3F4F6]">
                    <span className="text-[#6B7280]">TLS / SNI: </span>
                    <span className="font-mono text-[#1D1F20]">{connectionInfo.connectionInfo.sni}</span>
                  </div>
                </div>
              </div>

              <p className="text-[12px] text-[#4B5563] leading-relaxed m-0">
                Import this URI or parameters into <strong className="text-[#1D1F20]">v2rayN</strong>,{' '}
                <strong className="text-[#1D1F20]">Shadowrocket</strong>,{' '}
                <strong className="text-[#1D1F20]">Nekobox</strong>, or{' '}
                <strong className="text-[#1D1F20]">Sing-box</strong>. Ensure your project domain DNS resolves to this server and SSL is active.
              </p>
            </div>
          )}
        </div>
      ) : (
        <div className="px-5 py-8 text-[13px] text-[#6B7280] flex items-center gap-3">
          <ShieldCheck size={18} className="text-[#9CA3AF] shrink-0" />
          <span>No WebSocket proxy is enabled for this project yet. Click <strong className="text-[#1D1F20]">Enable Proxy</strong> to provision an Xray VLESS endpoint over TLS 443.</span>
        </div>
      )}
    </div>
  );
}
