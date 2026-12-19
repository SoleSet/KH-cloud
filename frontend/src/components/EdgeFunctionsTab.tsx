'use client';

import React, { useState, useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest, getApiBase } from '@/lib/api';
import { useTeamRole } from '@/lib/rbac';
import {
  Zap, Plus, RefreshCw, Trash, Play, Loader2, ArrowLeft,
  Check, AlertCircle, Settings, Copy, Clock, Hash, Search
} from 'lucide-react';
import { useDialog } from './CustomDialogProvider';
import { PageHeader, StatCard, StatusBadge, SubNavTabs, EmptyState } from './ui';

const DEFAULT_CODE = `// KH Cloud Edge Function
// Available context: { req, env, storage }
// - req: { method, path, query, body, headers }
// - env: your configured environment variables
// - storage: { getObject(bucket, key), listObjects(bucket, prefix) }

export default async function handler({ req, env, storage }) {
  const { method, path, query, body, headers } = req;

  // Example: fetch external API
  // const res = await fetch('https://api.example.com/data');
  // const data = await res.json();

  // Example: read from S3/MinIO storage
  // const file = await storage.getObject('my-bucket', 'data.json');

  return {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: {
      message: 'Hello from KH Cloud Edge!',
      method,
      path,
      timestamp: new Date().toISOString(),
      env_keys: Object.keys(env),
    },
  };
}`;

export default function EdgeFunctionsTab() {
  const { activeTeam, edgeFunctionsCache: functions, setEdgeFunctionsCache: setFunctions } = useAppStore();
  const { confirm, alert } = useDialog();
  const { canWrite, canDelete, isViewer } = useTeamRole();
  const [loading, setLoading] = useState(functions === null);
  const [activeFn, setActiveFn] = useState<any | null>(null);
  const [code, setCode] = useState(DEFAULT_CODE);
  const [envVarsRaw, setEnvVarsRaw] = useState('{}');
  const [envVarsError, setEnvVarsError] = useState('');
  const [saving, setSaving] = useState(false);
  const [invoking, setInvoking] = useState(false);
  const [invokeResult, setInvokeResult] = useState<any | null>(null);
  const [invokePayload, setInvokePayload] = useState('{\n  "method": "GET",\n  "path": "/",\n  "body": null\n}');
  const [createOpen, setCreateOpen] = useState(false);
  const [newFnName, setNewFnName] = useState('');
  const [sidePanel, setSidePanel] = useState<'env' | 'invoke' | 'guide'>('invoke');
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [apiKeys, setApiKeys] = useState<any[]>([]);

  const fetchFunctions = async () => {
    if (!activeTeam) return;
    if (!functions) setLoading(true);
    try {
      const [fns, keys] = await Promise.all([
        apiRequest(`/edge-functions?teamId=${activeTeam.id}`),
        apiRequest(`/teams/${activeTeam.id}/keys`),
      ]);
      setFunctions(fns);
      setApiKeys(keys);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchFunctions(); }, [activeTeam]);

  useEffect(() => {
    if (activeFn) {
      setCode(activeFn.code || DEFAULT_CODE);
      setEnvVarsRaw(activeFn.envVars || '{}');
      setInvokeResult(null);
    }
  }, [activeFn]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to create edge functions.', type: 'error' });
      return;
    }
    if (!newFnName.trim() || !activeTeam) return;
    try {
      const fn = await apiRequest('/edge-functions', {
        method: 'POST',
        body: JSON.stringify({ name: newFnName, teamId: activeTeam.id }),
      });
      setNewFnName('');
      setCreateOpen(false);
      await fetchFunctions();
      setActiveFn(fn);
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to create function.', type: 'error' });
    }
  };

  const handleSave = async () => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to update edge functions.', type: 'error' });
      return;
    }
    if (!activeFn || !activeTeam) return;
    try { JSON.parse(envVarsRaw); setEnvVarsError(''); }
    catch { setEnvVarsError('Invalid JSON in environment variables.'); return; }

    setSaving(true);
    try {
      const updated = await apiRequest(`/edge-functions/${activeFn.id}`, {
        method: 'PUT',
        body: JSON.stringify({ teamId: activeTeam.id, code, envVars: envVarsRaw }),
      });
      setActiveFn(updated);
      setFunctions((functions || []).map((f: any) => f.id === updated.id ? updated : f));
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to save function.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!canDelete) {
      alert({ title: 'Permission Denied', message: 'Only Team Admins or Owners can delete edge functions.', type: 'error' });
      return;
    }
    if (!activeTeam) return;
    const confirmed = await confirm({
      title: 'Delete Edge Function',
      message: 'Delete this edge function permanently?',
      confirmText: 'Delete Function',
      isDanger: true,
    });
    if (!confirmed) return;
    try {
      await apiRequest(`/edge-functions/${id}?teamId=${activeTeam.id}`, { method: 'DELETE' });
      if (activeFn?.id === id) setActiveFn(null);
      fetchFunctions();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to delete.', type: 'error' });
    }
  };

  const handleInvoke = async () => {
    if (!activeFn || !activeTeam) return;
    let payloadData: any = {};
    try { payloadData = JSON.parse(invokePayload); }
    catch {
      alert({ title: 'Validation Error', message: 'Invalid JSON in test payload.', type: 'warning' });
      return;
    }

    const serviceKeyObj = apiKeys.find(k => k.role === 'SERVICE_ROLE');
    setInvoking(true);
    setInvokeResult(null);
    try {
      const res = await apiRequest(`/edge-functions/${activeFn.id}/invoke${serviceKeyObj ? `?apikey=${serviceKeyObj.key}` : ''}`, {
        method: 'POST',
        body: JSON.stringify({ teamId: activeTeam.id, ...payloadData }),
      });
      setInvokeResult(res);
    } catch (err: any) {
      setInvokeResult({ success: false, error: err.message });
    } finally {
      setInvoking(false);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(id);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const getInvokeUrl = (fn: any) => {
    return `${getApiBase()}/edge-functions/${fn.id}/invoke`;
  };

  const [searchQuery, setSearchQuery] = useState('');

  /* ─── EDITOR VIEW ─── */
  if (activeFn) {
    return (
      <div className="cf-page">
        <PageHeader
          breadcrumbs={[
            { label: 'Edge Functions', onClick: () => setActiveFn(null) },
            { label: activeFn.name },
          ]}
          title={activeFn.name}
          subtitle={`Slug: ${activeFn.slug} · KH Cloud Edge Runtime v1`}
          badge={<StatusBadge tone="green">Active</StatusBadge>}
          actions={
            <>
              <div className="hidden sm:flex items-center gap-1.5 h-9 px-3 rounded-md bg-[#F7F8FA] border border-[#E2E5E9] text-xs font-medium text-[#4A5568] tabular-nums">
                <Hash size={12} className="text-[#6B7280]" />
                {activeFn.invokeCount || 0} calls
              </div>
              <button
                type="button"
                onClick={() => setActiveFn(null)}
                className="cf-btn-secondary"
              >
                <ArrowLeft size={14} />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving || isViewer}
                className="cf-btn-primary"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                <span>{saving ? 'Deploying...' : 'Save & Deploy'}</span>
              </button>
            </>
          }
        />

        {/* Responsive Split Editor */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Code Editor (Clean Light Cloudflare Surface) */}
          <div className="flex-1 flex flex-col min-w-0 min-h-[320px] lg:min-h-0 border-b lg:border-b-0 lg:border-r border-[#E2E5E9] bg-white">
            <div className="h-10 bg-[#FAFBFB] border-b border-[#E2E5E9] px-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#F6821F]" />
                <span className="text-xs font-mono font-semibold text-[#1D1F20]">handler.js</span>
              </div>
              <span className="text-[11px] font-mono text-[#6B7280]">V8 Isolate</span>
            </div>
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              spellCheck={false}
              className="flex-1 w-full bg-[#FAFBFB] p-4 font-mono text-xs leading-relaxed text-[#1D1F20] outline-none resize-none border-none"
            />
          </div>

          {/* Right Panel: Test / Env / Guide */}
          <div className="w-full lg:w-[390px] flex flex-col min-h-0 shrink-0 bg-white">
            <SubNavTabs
              className="px-4"
              activeId={sidePanel}
              onChange={(id) => setSidePanel(id as any)}
              items={[
                { id: 'invoke', label: 'Test', icon: <Play size={13} /> },
                { id: 'env', label: 'Environment', icon: <Settings size={13} /> },
                { id: 'guide', label: 'Guide', icon: <Zap size={13} /> },
              ]}
            />

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {sidePanel === 'invoke' ? (
                <>
                  <div>
                    <label className="cf-label">Invoke Endpoint</label>
                    <div className="flex items-center gap-2 bg-[#F7F8FA] border border-[#E2E5E9] rounded-md px-3 py-2">
                      <code className="flex-1 text-[11px] font-mono text-[#1D1F20] truncate">
                        {getInvokeUrl(activeFn)}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(getInvokeUrl(activeFn), 'url')}
                        className="text-[#6B7280] hover:text-[#1D1F20] shrink-0"
                        aria-label="Copy invoke URL"
                      >
                        {copiedText === 'url' ? (
                          <Check size={13} className="text-[#16A34A]" />
                        ) : (
                          <Copy size={13} />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="cf-label">Test Payload (JSON)</label>
                    <textarea
                      value={invokePayload}
                      onChange={(e) => setInvokePayload(e.target.value)}
                      rows={5}
                      className="cf-textarea font-mono text-xs bg-[#FAFBFB]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleInvoke}
                    disabled={invoking}
                    className="cf-btn-primary w-full"
                  >
                    {invoking ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                    <span>{invoking ? 'Running...' : 'Run Test'}</span>
                  </button>

                  {invokeResult && (
                    <div
                      className={`p-3.5 rounded-md border ${
                        invokeResult.success
                          ? 'bg-[#F0FDF4] border-[#BBF7D0]'
                          : 'bg-[#FEF2F2] border-[#FECACA]'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-2 text-xs font-semibold">
                        {invokeResult.success ? (
                          <>
                            <Check size={13} className="text-[#16A34A]" />
                            <span className="text-[#16A34A]">Invocation Succeeded</span>
                          </>
                        ) : (
                          <>
                            <AlertCircle size={13} className="text-[#DC2626]" />
                            <span className="text-[#DC2626]">Invocation Failed</span>
                          </>
                        )}
                        {invokeResult.duration && (
                          <span className="ml-auto text-[11px] font-mono text-[#6B7280] tabular-nums">
                            {invokeResult.duration}ms
                          </span>
                        )}
                      </div>
                      {invokeResult.error && (
                        <p className="text-xs font-mono text-[#DC2626] break-all mb-2">
                          {invokeResult.error}
                        </p>
                      )}
                      {invokeResult.logs?.length > 0 && (
                        <div className="bg-white border border-[#E2E5E9] rounded p-2.5 font-mono text-[11px] text-[#1D1F20] mb-2 space-y-0.5">
                          {invokeResult.logs.map((log: string, i: number) => (
                            <div key={i}>{log}</div>
                          ))}
                        </div>
                      )}
                      {invokeResult.result && (
                        <pre className="bg-white border border-[#E2E5E9] rounded p-2.5 text-[11px] font-mono text-[#1D1F20] overflow-auto max-h-44">
                          {JSON.stringify(invokeResult.result, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </>
              ) : sidePanel === 'env' ? (
                <>
                  <div>
                    <label className="cf-label">Environment Variables (JSON)</label>
                    <p className="text-xs text-[#6B7280] mb-2">
                      Accessible inside your handler via the <code className="cf-code">env</code> object.
                    </p>
                    <textarea
                      value={envVarsRaw}
                      onChange={(e) => {
                        setEnvVarsRaw(e.target.value);
                        setEnvVarsError('');
                      }}
                      rows={8}
                      placeholder='{"API_KEY": "...", "SECRET": "..."}'
                      className={`cf-textarea font-mono text-xs ${
                        envVarsError ? 'border-[#DC2626]' : ''
                      }`}
                    />
                    {envVarsError && (
                      <p className="text-xs text-[#DC2626] mt-1">{envVarsError}</p>
                    )}
                  </div>
                  <div className="bg-[#F7F8FA] border border-[#E2E5E9] rounded-md p-3 font-mono text-[11px] text-[#4A5568] space-y-1">
                    <div className="font-sans font-semibold text-[#1D1F20] mb-1">Access in code:</div>
                    <div>{'env.API_KEY → "sk-..."'}</div>
                    <div>{'env.DATABASE_URL → "..."'}</div>
                  </div>
                </>
              ) : (
                <div className="space-y-4 text-xs text-[#4A5568]">
                  <div>
                    <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1.5">
                      Edge Function Context
                    </h4>
                    <pre className="cf-terminal text-[11px] overflow-x-auto">{`export default async function handler({ req, env, storage, db }) {
  // your code here
}`}</pre>
                  </div>
                  {[
                    {
                      title: 'Database (SQLite / Connect)',
                      code: `const res = await db.query('SELECT * FROM storage_buckets');\nconst conn = db.connect('DB_ID');`,
                    },
                    {
                      title: 'Object Storage (S3)',
                      code: `const file = await storage.getObject('bucket-name', 'uploads/avatar.png');\nconst files = await storage.listObjects('bucket-name', 'uploads/');`,
                    },
                    {
                      title: 'External API',
                      code: `const res = await fetch('https://api.github.com/users');\nconst data = await res.json();`,
                    },
                    {
                      title: 'Invoke via cURL',
                      code: `curl -X POST "${getInvokeUrl(activeFn)}?apikey=YOUR_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"body": {"hello": "world"}}'`,
                    },
                  ].map(({ title, code: snippet }) => (
                    <div key={title}>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#1D1F20] mb-1.5">
                        {title}
                      </div>
                      <pre className="cf-terminal text-[11px] whitespace-pre-wrap overflow-x-auto">
                        {snippet}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const allFunctions = functions || [];
  const filteredFunctions = allFunctions.filter((fn: any) =>
    `${fn.name} ${fn.slug}`.toLowerCase().includes(searchQuery.toLowerCase())
  );
  const totalInvocations = allFunctions.reduce(
    (sum: number, fn: any) => sum + (fn.invokeCount || 0),
    0
  );

  /* ─── LIST VIEW ─── */
  return (
    <div className="cf-page">
      <PageHeader
        title="Edge Functions"
        subtitle="Deploy serverless JavaScript handlers in isolated V8 runtimes."
        actions={
          <>
            <button
              type="button"
              onClick={fetchFunctions}
              className="cf-btn-secondary"
              aria-label="Refresh edge functions"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              disabled={isViewer}
              className="cf-btn-primary"
            >
              <Plus size={14} />
              <span>Create Worker</span>
            </button>
          </>
        }
      />

      <div className="cf-page-content space-y-5">
        {/* KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard
            label="Active Edge Functions"
            value={allFunctions.length}
            icon={<Zap size={16} className="text-[#F6821F]" />}
            hint="Isolated V8 JavaScript workers"
          />
          <StatCard
            label="Total Invocations"
            value={totalInvocations.toLocaleString()}
            icon={<Hash size={16} />}
            hint="Across all deployed functions"
          />
          <StatCard
            label="Runtime Status"
            value="Operational"
            accent="green"
            hint="SSRF protection & sandboxing active"
          />
        </div>

        {loading ? (
          <div className="bg-white border border-[#E2E5E9] rounded-md py-16 flex items-center justify-center gap-3 text-[#6B7280]">
            <Loader2 size={18} className="animate-spin text-[#F6821F]" />
            <span className="text-[13px]">Loading edge functions...</span>
          </div>
        ) : allFunctions.length === 0 ? (
          <EmptyState
            icon={<Zap size={20} className="text-[#F6821F]" />}
            title="No edge functions yet"
            description="Write serverless JavaScript functions that run at the edge. Access storage, call APIs, and process webhooks in milliseconds."
            action={
              <button type="button" onClick={() => setCreateOpen(true)} className="cf-btn-primary">
                <Plus size={14} />
                <span>Deploy First Function</span>
              </button>
            }
          />
        ) : (
          <div className="bg-white border border-[#E2E5E9] rounded-md overflow-hidden">
            {/* Table Toolbar */}
            <div className="px-4 py-3 border-b border-[#E2E5E9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-[#1D1F20]">Deployed Workers</h2>
              <div className="relative w-full sm:w-64">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter functions..."
                  className="cf-input pl-8 h-8 text-xs"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="cf-table">
                <thead>
                  <tr>
                    <th>Function</th>
                    <th>Endpoint</th>
                    <th>Invocations</th>
                    <th>Last Invoked</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFunctions.map((fn: any) => (
                    <tr
                      key={fn.id}
                      onClick={() => setActiveFn(fn)}
                      className="cursor-pointer"
                    >
                      <td>
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded bg-[#FFF4ED] border border-[#F6821F]/25 flex items-center justify-center text-[#F6821F] shrink-0">
                            <Zap size={14} />
                          </div>
                          <div>
                            <div className="font-semibold text-[#1D1F20]">{fn.name}</div>
                            <div className="text-[11px] font-mono text-[#6B7280]">{fn.slug}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <code className="cf-code text-[11px]">
                          POST /api/edge-functions/{fn.id}/invoke
                        </code>
                      </td>
                      <td className="tabular-nums font-medium text-[#1D1F20]">
                        {(fn.invokeCount || 0).toLocaleString()}
                      </td>
                      <td className="text-xs text-[#6B7280]">
                        {fn.lastInvokedAt ? (
                          <span className="inline-flex items-center gap-1">
                            <Clock size={12} />
                            {new Date(fn.lastInvokedAt).toLocaleDateString()}
                          </span>
                        ) : (
                          'Never'
                        )}
                      </td>
                      <td>
                        <StatusBadge tone="green">Active</StatusBadge>
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveFn(fn);
                            }}
                            className="cf-btn-secondary cf-btn-sm text-[#0051C3] border-[#E2E5E9] hover:border-[#0051C3]/40"
                          >
                            Manage →
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(fn.id);
                              }}
                              className="p-1.5 rounded border border-transparent hover:border-[#FECACA] hover:bg-[#FEF2F2] text-[#6B7280] hover:text-[#DC2626] transition-colors"
                              aria-label={`Delete ${fn.name}`}
                            >
                              <Trash size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Create modal */}
      {createOpen && (
        <div className="cf-modal-backdrop" onClick={() => setCreateOpen(false)}>
          <div className="cf-modal animate-scale-in" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-base font-semibold text-[#1D1F20] mb-1">New edge function</h3>
            <p className="text-[13px] text-[#6B7280] mb-5">
              Give your serverless worker a name to deploy it.
            </p>
            <form onSubmit={handleCreate}>
              <label className="cf-label">Function name</label>
              <input
                type="text"
                required
                autoFocus
                value={newFnName}
                onChange={(e) => setNewFnName(e.target.value)}
                placeholder="e.g. process-webhook"
                className="cf-input mb-2"
              />
              <p className="text-xs text-[#6B7280] mb-5">
                Slug:{' '}
                <code className="cf-code">
                  {newFnName.toLowerCase().replace(/[^a-z0-9]/g, '-') || 'my-worker'}
                </code>
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="cf-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" className="cf-btn-primary">
                  Create Function
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
