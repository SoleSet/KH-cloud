'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest } from '@/lib/api';
import { useTeamRole } from '@/lib/rbac';
import {
  Database, Plus, RefreshCw, Copy, Check, Loader2, Trash2,
  Play, Terminal, ArrowLeft, AlertCircle, FileText, LayoutGrid,
  Table, Pencil, Save, X, ChevronLeft, ChevronRight, Search, Eye, EyeOff,
  Shield, Globe, Wifi, Server, KeyRound, Activity
} from 'lucide-react';
import { useDialog } from './CustomDialogProvider';
import { PageHeader, StatCard, StatusBadge, SubNavTabs, EmptyState } from './ui';

type DbView = 'overview' | 'sql' | 'table-editor' | 'guide' | 'network';

export default function DatabasesTab() {
  const { activeTeam, databasesCache: databases, setDatabasesCache: setDatabases } = useAppStore();
  const { confirm, alert } = useDialog();
  const { canWrite, canDelete } = useTeamRole();
  const [loading, setLoading] = useState(databases === null);
  const [provisionOpen, setProvisionOpen] = useState(false);
  const [dbName, setDbName] = useState('');
  const [dbType, setDbType] = useState<'POSTGRESQL' | 'REDIS' | 'MYSQL' | 'MONGODB'>('POSTGRESQL');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Active database manager state
  const [activeDb, setActiveDb] = useState<any | null>(null);
  const [dbSearch, setDbSearch] = useState('');
  const [dbView, setDbView] = useState<DbView>('table-editor');
  const [tables, setTables] = useState<string[]>([]);
  const [tablesLoading, setTablesLoading] = useState(false);
  const [tableCounts, setTableCounts] = useState<Record<string, number>>({});
  const [autoSelectFirst, setAutoSelectFirst] = useState(false);

  // SQL Console
  const [sqlQuery, setSqlQuery] = useState('-- Welcome to the KH Cloud SQL Console\n-- Write your SQL below and press Run Query\n\nCREATE TABLE IF NOT EXISTS users (\n  id SERIAL PRIMARY KEY,\n  name TEXT NOT NULL,\n  email TEXT UNIQUE NOT NULL,\n  created_at TIMESTAMPTZ DEFAULT NOW()\n);\n\nINSERT INTO users (name, email) VALUES (\'Alex Mercer\', \'alex@khcloud.app\');\n\nSELECT * FROM users;');
  const [queryExecuting, setQueryExecuting] = useState(false);
  const [queryResult, setQueryResult] = useState<any | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);

  // Table Editor
  const [activeTable, setActiveTable] = useState<string | null>(null);
  const [tableSchema, setTableSchema] = useState<{ columns: any[]; primaryKey: string } | null>(null);
  const [tableRows, setTableRows] = useState<any[]>([]);
  const [tableColumns, setTableColumns] = useState<string[]>([]);
  const [tableTotal, setTableTotal] = useState(0);
  const [tablePage, setTablePage] = useState(1);
  const [tablePageSize] = useState(50);
  const [tableLoading, setTableLoading] = useState(false);
  const [editingRowKey, setEditingRowKey] = useState<any | null>(null);
  const [editingRowData, setEditingRowData] = useState<Record<string, any>>({});
  const [addingRow, setAddingRow] = useState(false);
  const [newRowData, setNewRowData] = useState<Record<string, any>>({});
  const [tableFilter, setTableFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<any | null>(null);
  const [showDbPassword, setShowDbPassword] = useState(false);
  const [rotatingPassword, setRotatingPassword] = useState(false);

  // Network & Firewall state
  const [networkRules, setNetworkRules] = useState<Array<{ ip: string; description: string; addedAt?: string }>>([]);
  const [detectedClientIp, setDetectedClientIp] = useState<string>('');
  const [isAllowAll, setIsAllowAll] = useState<boolean>(true);
  const [networkLoading, setNetworkLoading] = useState<boolean>(false);
  const [networkSaving, setNetworkSaving] = useState<boolean>(false);
  const [newRuleIp, setNewRuleIp] = useState<string>('');
  const [newRuleDesc, setNewRuleDesc] = useState<string>('');

  const fetchDatabases = async (silent = false) => {
    if (!activeTeam) return;
    if (!silent && !databases) setLoading(true);
    try {
      const data = await apiRequest(`/databases?teamId=${activeTeam.id}`);
      setDatabases(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchTables = async (dbId: string) => {
    if (!activeTeam) return;
    setTablesLoading(true);
    try {
      const data = await apiRequest(`/databases/${dbId}/tables?teamId=${activeTeam.id}`);
      setTables(data);
    } catch (err) {
      console.error(err);
    } finally {
      setTablesLoading(false);
    }
  };

  /**
   * Rotates the active database password via API and updates local state only if the same database remains active.
   */
  const handleRotateDbPassword = async () => {
    if (!activeDb || rotatingPassword) return;
    const initiatingDbId = activeDb.id;
    const confirmed = await confirm({
      title: 'Rotate Database Password',
      message: `Generating a new password for "${activeDb.name}" will immediately invalidate the current password. Update your connected applications with the new URI. Continue?`,
      confirmText: 'Rotate Password',
      isDanger: true,
    });
    if (!confirmed) return;

    setRotatingPassword(true);
    try {
      const updated = await apiRequest(`/databases/${initiatingDbId}/rotate-password`, {
        method: 'POST',
      });
      setActiveDb((prev: any) =>
        prev && prev.id === initiatingDbId ? { ...prev, ...updated, password: updated.password } : prev,
      );
      if (Array.isArray(databases)) {
        setDatabases(databases.map((d: any) => (d.id === updated.id ? { ...d, password: updated.password } : d)));
      }
      setShowDbPassword(true);
      alert({
        title: updated.synced === false ? 'Password Rotated (Sync Pending)' : 'Database Password Rotated',
        message:
          updated.synced === false
            ? 'Password was updated in KH Cloud, but the database container could not be reached. Open credentials or retry later to sync.'
            : 'New database password is active. Copy your updated connection string.',
        type: updated.synced === false ? 'warning' : 'success',
      });
    } catch (err: any) {
      alert({
        title: 'Rotation Failed',
        message: err.message || 'Failed to rotate database password.',
        type: 'error',
      });
    } finally {
      setRotatingPassword(false);
    }
  };

  useEffect(() => {
    fetchDatabases();
  }, [activeTeam]);

  // Poll database status if they are creating
  useEffect(() => {
    if (databases?.some(d => d.status === 'CREATING')) {
      const interval = setInterval(() => {
        fetchDatabases(true);
      }, 3000);
      return () => clearInterval(interval);
    }
  }, [databases]);

  // Ensure active database has credentials/password loaded
  useEffect(() => {
    if (activeDb && !activeDb.password && activeTeam) {
      apiRequest(`/databases/${activeDb.id}/credentials?teamId=${activeTeam.id}`)
        .then((creds) => {
          if (creds?.password) {
            setActiveDb((prev: any) => (prev && prev.id === activeDb.id ? { ...prev, ...creds } : prev));
          }
        })
        .catch((err) => console.warn('Could not fetch database credentials:', err));
    }
  }, [activeDb?.id, activeTeam?.id]);

  // Network & Firewall rules methods
  const fetchNetworkRules = useCallback(async (dbId: string) => {
    if (!activeTeam) return;
    setNetworkLoading(true);
    try {
      const data = await apiRequest(`/databases/${dbId}/network?teamId=${activeTeam.id}`);
      setNetworkRules(data.rules || []);
      setDetectedClientIp(data.clientIp || '');
      setIsAllowAll(data.isAllowAll ?? true);
    } catch (err) {
      console.error('Failed to fetch database network rules:', err);
    } finally {
      setNetworkLoading(false);
    }
  }, [activeTeam]);

  useEffect(() => {
    if (activeDb && dbView === 'network') {
      fetchNetworkRules(activeDb.id);
    }
  }, [activeDb?.id, dbView, fetchNetworkRules]);

  const handleSaveNetworkRules = async (updatedRules: Array<{ ip: string; description?: string }>) => {
    if (!activeDb || !activeTeam) return;
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to update firewall rules.', type: 'error' });
      return;
    }
    setNetworkSaving(true);
    try {
      const res = await apiRequest(`/databases/${activeDb.id}/network`, {
        method: 'PUT',
        body: JSON.stringify({ teamId: activeTeam.id, rules: updatedRules }),
      });
      setNetworkRules(res.rules || []);
      setIsAllowAll(res.isAllowAll ?? false);
      alert({ title: 'Firewall Updated', message: `Saved ${res.rules?.length || 0} allowed IP rule(s).`, type: 'info' });
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to update network rules.', type: 'error' });
    } finally {
      setNetworkSaving(false);
    }
  };

  const handleAllowAllTraffic = async () => {
    const ok = await confirm({
      title: 'Allow All Traffic (0.0.0.0/0)?',
      message: 'This allows connections to this database from any external IP address with the correct credentials. All your client applications, external clouds, and local dev environments will be able to connect immediately without timeouts.',
      confirmText: 'Allow All Traffic',
    });
    if (ok) {
      handleSaveNetworkRules([{ ip: '0.0.0.0/0', description: 'Allow All Traffic (0.0.0.0/0)' }]);
    }
  };

  const handleAddCurrentClientIp = () => {
    if (!detectedClientIp) return;
    const cidr = detectedClientIp.includes('/') ? detectedClientIp : `${detectedClientIp}/32`;
    if (networkRules.some(r => r.ip === cidr)) {
      alert({ title: 'Already Allowed', message: `Your IP ${cidr} is already in the allowlist.`, type: 'info' });
      return;
    }
    const filtered = networkRules.filter(r => r.ip !== '0.0.0.0/0');
    const updated = [...filtered, { ip: cidr, description: 'My Current IP' }];
    handleSaveNetworkRules(updated);
  };

  const handleAddCustomRule = () => {
    const ip = newRuleIp.trim();
    if (!ip) {
      alert({ title: 'Missing IP', message: 'Please enter a valid IP address or CIDR range (e.g. 192.168.1.50/32 or 0.0.0.0/0).', type: 'error' });
      return;
    }
    if (networkRules.some(r => r.ip === ip)) {
      alert({ title: 'Duplicate IP', message: `Rule for ${ip} already exists.`, type: 'error' });
      return;
    }
    const updated = [...networkRules, { ip, description: newRuleDesc.trim() || 'Custom Allowed IP' }];
    handleSaveNetworkRules(updated);
    setNewRuleIp('');
    setNewRuleDesc('');
  };

  const handleDeleteRule = async (ipToDelete: string) => {
    const ok = await confirm({
      title: 'Remove IP Rule?',
      message: `Are you sure you want to remove ${ipToDelete} from the allowed IPs? External connections from this address will be blocked.`,
      confirmText: 'Remove Rule',
      isDanger: true,
    });
    if (ok) {
      const remaining = networkRules.filter(r => r.ip !== ipToDelete);
      handleSaveNetworkRules(remaining);
    }
  };

  // ---- Table Editor Methods ----

  const loadTableData = useCallback(async (tableName: string, page = 1, filter = '') => {
    if (!activeDb || !activeTeam) return;
    setTableLoading(true);
    try {
      const [schemaData, rowsData] = await Promise.all([
        apiRequest(`/databases/${activeDb.id}/schema/${tableName}?teamId=${activeTeam.id}`),
        apiRequest(`/databases/${activeDb.id}/rows/${tableName}?teamId=${activeTeam.id}&page=${page}&pageSize=${tablePageSize}${filter ? `&filter=${encodeURIComponent(filter)}` : ''}`),
      ]);
      setTableSchema(schemaData);
      setTableRows(rowsData.rows);
      setTableColumns(rowsData.columns);
      setTableTotal(rowsData.total);
      setTablePage(rowsData.page);
      setTableCounts((prev) => ({ ...prev, [tableName]: rowsData.total }));
    } catch (err) {
      console.error(err);
    } finally {
      setTableLoading(false);
    }
  }, [activeDb, activeTeam, tablePageSize]);

  const handleSelectTable = useCallback(async (tableName: string) => {
    setActiveTable(tableName);
    setEditingRowKey(null);
    setAddingRow(false);
    setTableFilter('');
    await loadTableData(tableName);
  }, [loadTableData]);

  useEffect(() => {
    if (autoSelectFirst && activeDb && !tablesLoading && tables.length > 0 && !activeTable) {
      setAutoSelectFirst(false);
      handleSelectTable(tables[0]);
    }
  }, [autoSelectFirst, activeDb, tablesLoading, tables, activeTable, handleSelectTable]);

  const handleSaveRow = async () => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to edit database rows.', type: 'error' });
      return;
    }
    if (!activeDb || !activeTeam || !activeTable || !tableSchema) return;
    setSaving(true);
    try {
      if (editingRowKey !== null) {
        await apiRequest(`/databases/${activeDb.id}/rows/${activeTable}/${tableSchema.primaryKey}`, {
          method: 'PUT',
          body: JSON.stringify({
            teamId: activeTeam.id,
            pkValue: editingRowKey,
            data: editingRowData,
          }),
        });
      }
      setEditingRowKey(null);
      setEditingRowData({});
      await loadTableData(activeTable, tablePage, tableFilter);
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to save row.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleInsertRow = async () => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to insert database rows.', type: 'error' });
      return;
    }
    if (!activeDb || !activeTeam || !activeTable) return;
    setSaving(true);
    try {
      await apiRequest(`/databases/${activeDb.id}/rows/${activeTable}`, {
        method: 'POST',
        body: JSON.stringify({
          teamId: activeTeam.id,
          data: newRowData,
        }),
      });
      setAddingRow(false);
      setNewRowData({});
      await loadTableData(activeTable, tablePage, tableFilter);
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to insert row.', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRow = async (pkValue: any) => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to delete database rows.', type: 'error' });
      return;
    }
    if (!activeDb || !activeTeam || !activeTable || !tableSchema) return;
    try {
      await apiRequest(
        `/databases/${activeDb.id}/rows/${activeTable}/${tableSchema.primaryKey}?teamId=${activeTeam.id}&pkValue=${pkValue}`,
        { method: 'DELETE' }
      );
      setDeleteConfirm(null);
      await loadTableData(activeTable, tablePage, tableFilter);
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to delete row.', type: 'error' });
    }
  };

  // ---- Database Actions ----

  const handleCreateDatabase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to provision databases.', type: 'error' });
      return;
    }
    if (!dbName.trim() || !activeTeam) return;
    try {
      await apiRequest('/databases', {
        method: 'POST',
        body: JSON.stringify({ name: dbName, type: dbType, teamId: activeTeam.id }),
      });
      setDbName('');
      setProvisionOpen(false);
      fetchDatabases();
    } catch (err: any) {
      console.error(err);
      alert({ title: 'Error', message: err.message || 'Failed to create database.', type: 'error' });
    }
  };

  const handleDeleteDatabase = async (id: string) => {
    if (!canDelete) {
      alert({ title: 'Permission Denied', message: 'Only Team Admins or Owners can delete databases.', type: 'error' });
      return;
    }
    if (!activeTeam) return;
    const confirmed = await confirm({
      title: 'Delete Database',
      message: 'Permanently delete this database? All tables and data will be destroyed.',
      confirmText: 'Delete Database',
      isDanger: true,
    });
    if (!confirmed) return;
    try {
      await apiRequest(`/databases/${id}?teamId=${activeTeam.id}`, { method: 'DELETE' });
      if (activeDb?.id === id) setActiveDb(null);
      fetchDatabases();
    } catch (err: any) {
      console.error(err);
      alert({ title: 'Error', message: err.message || 'Failed to delete database.', type: 'error' });
    }
  };

  const handleCopy = (str: string, id: string) => {
    navigator.clipboard.writeText(str);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const getConnectionString = (db: any) => {
    if (!db) return '';
    const user = db.username || (db.type === 'REDIS' ? 'default' : 'khclouduser');
    const pass = db.password || '••••••••';
    const dbName = db.dbName || (db.type === 'REDIS' ? '0' : db.name);
    if (db.type === 'POSTGRESQL') return `postgresql://${user}:${pass}@${db.host}:${db.port}/${dbName}`;
    if (db.type === 'REDIS') return `redis://default:${pass}@${db.host}:${db.port}`;
    if (db.type === 'MONGODB') return `mongodb://${user}:${pass}@${db.host}:${db.port}/${dbName}?authSource=${dbName}`;
    return `mysql://${user}:${pass}@${db.host}:${db.port}/${dbName}`;
  };

  const handleExecuteQuery = async (queryText?: string) => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to execute SQL queries directly.', type: 'error' });
      return;
    }
    if (!activeDb || !activeTeam) return;
    const targetQuery = queryText || sqlQuery;
    if (!targetQuery.trim()) return;
    setQueryExecuting(true);
    setQueryResult(null);
    setQueryError(null);
    try {
      const data = await apiRequest(`/databases/${activeDb.id}/query`, {
        method: 'POST',
        body: JSON.stringify({ sql: targetQuery, teamId: activeTeam.id }),
      });
      setQueryResult(data);
      fetchTables(activeDb.id);
    } catch (err: any) {
      setQueryError(err.message || 'Database query execution failed.');
    } finally {
      setQueryExecuting(false);
    }
  };

  // ---- Render: Active DB Workspace ----

  if (activeDb) {
    const isRunning = activeDb.status === 'RUNNING';
    const editorLabel = activeDb.type === 'REDIS' ? 'Key Browser' : activeDb.type === 'MONGODB' ? 'Collections' : 'Table Editor';
    const consoleLabel = activeDb.type === 'REDIS' ? 'Redis Console' : activeDb.type === 'MONGODB' ? 'Mongo Console' : 'SQL Console';
    const groupLabel = activeDb.type === 'MONGODB' ? 'Collections' : activeDb.type === 'REDIS' ? 'Keys' : 'Tables';
    const addLabel = activeDb.type === 'MONGODB' ? 'Add Document' : activeDb.type === 'REDIS' ? 'Add Key' : 'New Row';
    const connUri = getConnectionString(activeDb);

    return (
      <div className="cf-page min-h-full">
        <PageHeader
          title={activeDb.name}
          subtitle={`Managed ${activeDb.type} Instance${activeDb.port ? ` · Port ${activeDb.port}` : ''}`}
          badge={
            <StatusBadge tone={isRunning ? 'green' : 'accent'}>
              {isRunning ? 'Active' : activeDb.status}
            </StatusBadge>
          }
          actions={
            <>
              <button
                type="button"
                onClick={() => {
                  setActiveDb(null);
                  setActiveTable(null);
                  setShowDbPassword(false);
                  setTableCounts({});
                  setAutoSelectFirst(false);
                }}
                className="cf-btn-secondary"
              >
                <ArrowLeft size={14} />
                <span>All Databases</span>
              </button>
              <button
                type="button"
                onClick={() => handleCopy(connUri, `${activeDb.id}-hdr-uri`)}
                className="cf-btn-secondary"
              >
                {copiedId === `${activeDb.id}-hdr-uri` ? (
                  <Check size={14} className="text-[#16A34A]" />
                ) : (
                  <Copy size={14} />
                )}
                <span>{copiedId === `${activeDb.id}-hdr-uri` ? 'Copied URI' : 'Copy URI'}</span>
              </button>
            </>
          }
        />

        <SubNavTabs
          activeId={dbView}
          onChange={(id) => setDbView(id as DbView)}
          items={[
            { id: 'overview', label: 'Overview' },
            { id: 'table-editor', label: editorLabel },
            { id: 'sql', label: consoleLabel },
            { id: 'network', label: 'Network & Firewall' },
            { id: 'guide', label: 'Connection Guide' },
          ]}
        />

        <div className="cf-page-content flex-1 flex flex-col min-h-0">
          {/* OVERVIEW */}
          {dbView === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <StatCard
                  label="Engine & Port"
                  value={activeDb.type}
                  hint={activeDb.port ? `Listening on port ${activeDb.port}` : 'Managed endpoint'}
                  icon={<Database size={15} className="text-[#F6821F]" />}
                />
                <StatCard
                  label={groupLabel}
                  value={tables.length}
                  hint={`Detected ${groupLabel.toLowerCase()} in database`}
                  icon={<LayoutGrid size={15} />}
                />
                <StatCard
                  label="Instance Status"
                  value={isRunning ? 'Active' : activeDb.status}
                  accent={isRunning ? 'green' : 'orange'}
                  hint={isRunning ? 'Accepting authenticated connections' : 'Provisioning resources'}
                  icon={<Activity size={15} />}
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="lg:col-span-2 bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                  <div className="px-5 py-4 border-b border-[#E5E7EB]">
                    <h2 className="text-[15px] font-semibold text-[#1D1F20]">Instance Details</h2>
                    <p className="text-[12.5px] text-[#6B7280] mt-0.5">Primary host metadata and connection URI.</p>
                  </div>
                  <div className="p-5 space-y-4">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Connection URI</div>
                      <div className="flex items-center gap-2 rounded-md bg-[#FAFBFB] border border-[#E5E7EB] px-3 h-9">
                        <code className="flex-1 text-[12.5px] font-mono text-[#1D1F20] truncate">
                          {showDbPassword ? connUri : connUri.replace(/:([^:@]+)@/, ':••••••••@')}
                        </code>
                        <button
                          type="button"
                          onClick={() => setShowDbPassword((v) => !v)}
                          className="text-[#6B7280] hover:text-[#1D1F20] shrink-0"
                          title={showDbPassword ? 'Hide password' : 'Reveal password'}
                        >
                          {showDbPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(connUri, `${activeDb.id}-ov-uri`)}
                          className="text-[#6B7280] hover:text-[#1D1F20] shrink-0"
                          title="Copy URI"
                        >
                          {copiedId === `${activeDb.id}-ov-uri` ? <Check size={14} className="text-[#16A34A]" /> : <Copy size={14} />}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                      {[
                        { label: 'Host', value: activeDb.host },
                        { label: 'Port', value: String(activeDb.port || '—') },
                        { label: 'Database', value: activeDb.dbName || (activeDb.type === 'REDIS' ? '0' : activeDb.name) },
                        { label: 'Username', value: activeDb.username || (activeDb.type === 'REDIS' ? 'default' : 'khclouduser') },
                      ].map((f) => (
                        <div key={f.label} className="rounded-md border border-[#E5E7EB] bg-[#FAFBFB] px-3.5 py-2.5">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">{f.label}</div>
                          <div className="text-[13px] font-mono text-[#1D1F20] mt-0.5 truncate">{f.value}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                  <div className="px-5 py-4 border-b border-[#E5E7EB]">
                    <h2 className="text-[15px] font-semibold text-[#1D1F20]">Quick Actions</h2>
                  </div>
                  <div className="p-4 space-y-2">
                    <button
                      type="button"
                      onClick={() => setDbView('table-editor')}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-md border border-[#E5E7EB] hover:bg-[#FAFBFB] text-[13px] font-medium text-[#1D1F20] transition-colors"
                    >
                      <span className="inline-flex items-center gap-2"><LayoutGrid size={14} className="text-[#F6821F]" /> Browse {groupLabel}</span>
                      <span className="text-[#0051C3]">&rarr;</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDbView('sql')}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-md border border-[#E5E7EB] hover:bg-[#FAFBFB] text-[13px] font-medium text-[#1D1F20] transition-colors"
                    >
                      <span className="inline-flex items-center gap-2"><Terminal size={14} className="text-[#F6821F]" /> Open {consoleLabel}</span>
                      <span className="text-[#0051C3]">&rarr;</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDbView('network')}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-md border border-[#E5E7EB] hover:bg-[#FAFBFB] text-[13px] font-medium text-[#1D1F20] transition-colors"
                    >
                      <span className="inline-flex items-center gap-2"><Shield size={14} className="text-[#F6821F]" /> Firewall & Allowed IPs</span>
                      <span className="text-[#0051C3]">&rarr;</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDbView('guide')}
                      className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-md border border-[#E5E7EB] hover:bg-[#FAFBFB] text-[13px] font-medium text-[#1D1F20] transition-colors"
                    >
                      <span className="inline-flex items-center gap-2"><FileText size={14} className="text-[#F6821F]" /> Connection Snippets</span>
                      <span className="text-[#0051C3]">&rarr;</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TABLE / COLLECTION EDITOR (Unified D1-style Card) */}
          {dbView === 'table-editor' && (
            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)] flex flex-col md:flex-row flex-1 min-h-[540px]">
              {/* Left Collections / Tables Rail */}
              <aside className="w-full md:w-[228px] shrink-0 border-b md:border-b-0 md:border-r border-[#E5E7EB] bg-white flex flex-col">
                <div className="px-4 py-3 border-b border-[#F3F4F6] flex items-center justify-between shrink-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    {groupLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => fetchTables(activeDb.id)}
                    title={`Refresh ${groupLabel.toLowerCase()}`}
                    className="w-7 h-7 rounded-md inline-flex items-center justify-center text-[#6B7280] hover:text-[#1D1F20] hover:bg-[#F3F4F6] transition-colors"
                  >
                    <RefreshCw size={13} className={tablesLoading ? 'animate-spin' : ''} />
                  </button>
                </div>

                <div className="p-2 flex flex-row md:flex-col gap-1 overflow-x-auto md:overflow-y-auto flex-1">
                  {tablesLoading ? (
                    <div className="py-8 px-3 w-full text-center text-[#6B7280] text-[12px] flex items-center justify-center gap-2">
                      <Loader2 className="animate-spin text-[#F6821F]" size={13} />
                      <span>Loading...</span>
                    </div>
                  ) : tables.length === 0 ? (
                    <div className="py-6 px-3 w-full text-center text-[#6B7280] text-[12px] leading-relaxed border border-dashed border-[#E5E7EB] rounded-md m-1">
                      {activeDb.type === 'MONGODB'
                        ? 'No collections yet. Insert documents via Mongo Console.'
                        : 'No tables yet. Create schema via console.'}
                    </div>
                  ) : (
                    tables.map((t) => {
                      const isSelected = activeTable === t;
                      const countVal = tableCounts[t];
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => handleSelectTable(t)}
                          className={`w-auto md:w-full shrink-0 text-left px-3 py-2 rounded-md text-[13px] flex items-center justify-between gap-2 transition-colors ${
                            isSelected
                              ? 'bg-[#FFF4ED] text-[#C25700] font-semibold'
                              : 'text-[#374151] hover:bg-[#F9FAFB] font-medium'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Database size={14} className={isSelected ? 'text-[#F6821F] shrink-0' : 'text-[#6B7280] shrink-0'} />
                            <span className="truncate">{t}</span>
                          </span>
                          {countVal !== undefined && (
                            <span
                              className={`text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-full shrink-0 ${
                                isSelected
                                  ? 'bg-[#FFE4D1] text-[#C25700]'
                                  : 'bg-[#F3F4F6] text-[#6B7280]'
                              }`}
                            >
                              {countVal}
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </aside>

              {/* Right Data Grid Area */}
              <div className="flex-1 min-w-0 flex flex-col bg-white">
                {!activeTable ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-10">
                    <div className="w-12 h-12 rounded-xl bg-[#FAFBFB] border border-[#E5E7EB] flex items-center justify-center text-[#6B7280] mb-4">
                      <Table size={20} />
                    </div>
                    <h3 className="text-[15px] font-semibold text-[#1D1F20]">
                      Select a {activeDb.type === 'MONGODB' ? 'collection' : activeDb.type === 'REDIS' ? 'key' : 'table'}
                    </h3>
                    <p className="text-[13px] text-[#6B7280] max-w-xs mt-1 mb-5 leading-relaxed">
                      Choose an item from the left sidebar to browse, filter, edit, or insert records directly.
                    </p>
                    <button
                      type="button"
                      onClick={() => setDbView('sql')}
                      className="cf-btn-secondary"
                    >
                      <Terminal size={14} />
                      <span>Open {consoleLabel}</span>
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Toolbar */}
                    <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3 shrink-0">
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <h3 className="text-[15px] font-semibold text-[#1D1F20] truncate">
                          {activeTable}
                        </h3>
                        {tableSchema?.primaryKey && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F3F4F6] text-[#4B5563] border border-[#E5E7EB] font-mono">
                            PK: {tableSchema.primaryKey}
                          </span>
                        )}
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#F3F4F6] text-[#4B5563] border border-[#E5E7EB] tabular-nums">
                          {tableTotal} {tableTotal === 1 ? 'row' : 'rows'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        <div className="relative flex-1 sm:w-64 sm:flex-none">
                          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                          <input
                            value={tableFilter}
                            onChange={(e) => setTableFilter(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && loadTableData(activeTable, tablePage, tableFilter)}
                            placeholder="Filter query (JSON or key=value)..."
                            className="cf-input h-9 pl-9 pr-3 text-[12.5px]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => loadTableData(activeTable, tablePage, tableFilter)}
                          title="Refresh rows"
                          className="w-9 h-9 rounded-md border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] inline-flex items-center justify-center text-[#4B5563] shrink-0 transition-colors"
                        >
                          <RefreshCw size={14} className={tableLoading ? 'animate-spin' : ''} />
                        </button>
                        <button
                          type="button"
                          onClick={() => { setAddingRow(true); setNewRowData({}); }}
                          disabled={!canWrite}
                          className="cf-btn-primary h-9 whitespace-nowrap shrink-0"
                        >
                          <Plus size={14} />
                          <span>{addLabel}</span>
                        </button>
                      </div>
                    </div>

                    {/* Grid Body */}
                    <div className="flex-1 min-h-0 overflow-x-auto overflow-y-auto">
                      {tableLoading ? (
                        <div className="py-20 text-center text-[#6B7280] text-[13px] flex items-center justify-center gap-2.5">
                          <Loader2 className="animate-spin text-[#F6821F]" size={16} />
                          <span>Loading records...</span>
                        </div>
                      ) : tableColumns.length === 0 ? (
                        <div className="py-20 text-center text-[#6B7280] text-[13px]">
                          This {activeDb.type === 'MONGODB' ? 'collection' : 'table'} is empty. Click &ldquo;{addLabel}&rdquo; to insert a record.
                        </div>
                      ) : (
                        <table className="cf-table whitespace-nowrap">
                          <thead>
                            <tr>
                              {tableColumns.map((col) => {
                                const colMeta = tableSchema?.columns.find((c) => c.name === col);
                                return (
                                  <th key={col} className="normal-case tracking-normal text-[12px] font-medium text-[#6B7280]">
                                    <div className="inline-flex items-center gap-1.5">
                                      {colMeta?.pk && <KeyRound size={12} className="text-[#F6821F] shrink-0" />}
                                      <span className="font-mono text-[#374151]">{col}</span>
                                    </div>
                                  </th>
                                );
                              })}
                              <th className="text-right w-20"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {addingRow && (
                              <tr className="bg-[#F0FDF4]">
                                {tableColumns.map((col) => {
                                  const isPk = tableSchema?.columns.find((c) => c.name === col)?.pk;
                                  return (
                                    <td key={col}>
                                      <input
                                        type="text"
                                        placeholder={isPk ? '(auto)' : 'value'}
                                        disabled={isPk}
                                        value={newRowData[col] || ''}
                                        onChange={(e) => setNewRowData({ ...newRowData, [col]: e.target.value })}
                                        className="cf-input h-7 px-2 text-[12px] font-mono min-w-[110px]"
                                      />
                                    </td>
                                  );
                                })}
                                <td className="text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={handleInsertRow}
                                      disabled={saving}
                                      title="Save row"
                                      className="w-7 h-7 rounded bg-[#DCFCE7] text-[#15803D] inline-flex items-center justify-center hover:bg-[#BBF7D0]"
                                    >
                                      {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setAddingRow(false)}
                                      title="Cancel"
                                      className="w-7 h-7 rounded bg-[#F3F4F6] text-[#4B5563] inline-flex items-center justify-center hover:bg-[#E5E7EB]"
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            )}

                            {tableRows.map((row, rIdx) => {
                              const pkCol = tableSchema?.primaryKey || tableColumns[0];
                              const pkVal = row[pkCol];
                              const isEditing = editingRowKey === pkVal;

                              return (
                                <tr key={rIdx} className="hover:bg-[#FAFBFB] transition-colors">
                                  {tableColumns.map((col) => {
                                    const val = row[col];
                                    const lowerCol = col.toLowerCase();
                                    const isStatusPill =
                                      !isEditing &&
                                      lowerCol === 'status' &&
                                      typeof val === 'string' &&
                                      ['active', 'running', 'enabled', 'published', 'ok'].includes(val.toLowerCase());
                                    return (
                                      <td key={col} className="font-mono text-[12.5px] text-[#1D1F20]">
                                        {isEditing && col !== pkCol ? (
                                          <input
                                            type="text"
                                            value={editingRowData[col] ?? ''}
                                            onChange={(e) => setEditingRowData({ ...editingRowData, [col]: e.target.value })}
                                            className="cf-input h-7 px-2 text-[12px] font-mono min-w-[110px]"
                                          />
                                        ) : val === null || val === undefined ? (
                                          <em className="text-[#9CA3AF] not-italic">null</em>
                                        ) : isStatusPill ? (
                                          <StatusBadge tone="green">{String(val)}</StatusBadge>
                                        ) : (
                                          <span>{String(val)}</span>
                                        )}
                                      </td>
                                    );
                                  })}
                                  <td className="text-right">
                                    {isEditing ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={handleSaveRow}
                                          disabled={saving}
                                          title="Save changes"
                                          className="w-7 h-7 rounded bg-[#DCFCE7] text-[#15803D] inline-flex items-center justify-center hover:bg-[#BBF7D0]"
                                        >
                                          {saving ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingRowKey(null)}
                                          title="Cancel"
                                          className="w-7 h-7 rounded bg-[#F3F4F6] text-[#4B5563] inline-flex items-center justify-center hover:bg-[#E5E7EB]"
                                        >
                                          <X size={12} />
                                        </button>
                                      </div>
                                    ) : (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => { setEditingRowKey(pkVal); setEditingRowData(row); }}
                                          disabled={!canWrite}
                                          title="Edit row"
                                          className="w-7 h-7 rounded text-[#6B7280] hover:text-[#1D1F20] hover:bg-[#F3F4F6] inline-flex items-center justify-center disabled:opacity-40 transition-colors"
                                        >
                                          <Pencil size={13} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteRow(pkVal)}
                                          disabled={!canWrite}
                                          title="Delete row"
                                          className="w-7 h-7 rounded text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center justify-center disabled:opacity-40 transition-colors"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>

                    {/* Pinned Bottom Pagination Footer */}
                    <div className="px-5 py-3 border-t border-[#E5E7EB] flex items-center justify-between text-[12.5px] text-[#6B7280] shrink-0 bg-white mt-auto">
                      <span className="tabular-nums">
                        Showing {tableRows.length} of {tableTotal} records
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={tablePage === 1 || tableLoading}
                          onClick={() => {
                            const newPage = Math.max(1, tablePage - 1);
                            setTablePage(newPage);
                            loadTableData(activeTable, newPage, tableFilter);
                          }}
                          className="cf-btn-secondary cf-btn-sm"
                        >
                          Prev
                        </button>
                        <button
                          type="button"
                          disabled={tableRows.length < tablePageSize || tableLoading}
                          onClick={() => {
                            const newPage = tablePage + 1;
                            setTablePage(newPage);
                            loadTableData(activeTable, newPage, tableFilter);
                          }}
                          className="cf-btn-secondary cf-btn-sm"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* SQL / MONGO / REDIS CONSOLE */}
          {dbView === 'sql' && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="px-5 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[#1D1F20]">
                      {activeDb.type === 'REDIS' ? 'Redis Command Console' : activeDb.type === 'MONGODB' ? 'MongoDB Shell Console' : 'SQL Query Console'}
                    </h2>
                    <p className="text-[12.5px] text-[#6B7280] mt-0.5">
                      {activeDb.type === 'REDIS'
                        ? 'Execute direct Redis commands (SET, GET, HSET, KEYS, PING, INFO).'
                        : activeDb.type === 'MONGODB'
                        ? 'Execute MongoDB shell expressions (db.getCollectionNames(), db.users.find({}).toArray()).'
                        : 'Execute direct SQL statements against this database instance.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleExecuteQuery()}
                    disabled={queryExecuting || !sqlQuery.trim() || !canWrite}
                    className="cf-btn-primary"
                  >
                    {queryExecuting ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                    <span>{activeDb.type === 'REDIS' ? 'Run Command' : 'Run Query'}</span>
                  </button>
                </div>
                <div className="p-5">
                  <textarea
                    value={sqlQuery}
                    onChange={(e) => setSqlQuery(e.target.value)}
                    rows={9}
                    placeholder={
                      activeDb.type === 'REDIS'
                        ? 'SET user:100 "active"\nGET user:100\nKEYS *'
                        : activeDb.type === 'MONGODB'
                        ? 'db.getCollectionNames()\ndb.users.insertOne({ name: "Alice" })\ndb.users.find({}).toArray()'
                        : 'SELECT * FROM ...'
                    }
                    className="w-full p-4 rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] text-[#1D1F20] font-mono text-[13px] leading-relaxed outline-none resize-y focus:border-[#F6821F] focus:ring-2 focus:ring-[#F6821F]/15"
                  />
                </div>
              </div>

              {queryError && (
                <div className="px-4 py-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-[12.5px] flex items-start gap-2.5 font-mono">
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span className="whitespace-pre-wrap">{queryError}</span>
                </div>
              )}

              {queryResult && (
                <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                  <div className="px-5 py-3 bg-[#FAFBFB] border-b border-[#E5E7EB] text-[12.5px] text-[#4B5563] font-medium">
                    Query returned {queryResult.length || 0} rows
                  </div>
                  {queryResult.length > 0 && (
                    <div className="overflow-x-auto max-h-[420px]">
                      <table className="cf-table whitespace-nowrap">
                        <thead>
                          <tr>
                            {Object.keys(queryResult[0]).map((key) => (
                              <th key={key} className="font-mono normal-case">{key}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {queryResult.map((row: any, rIdx: number) => (
                            <tr key={rIdx}>
                              {Object.keys(row).map((key) => (
                                <td key={key} className="font-mono text-[12.5px] text-[#1D1F20]">
                                  {row[key] === null ? <em className="text-[#9CA3AF] not-italic">null</em> : String(row[key])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* CONNECTION GUIDE */}
          {dbView === 'guide' && (
            <div className="space-y-5">
              <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-[13px] text-[#1E40AF]">
                  <Shield size={16} className="text-[#0051C3] shrink-0" />
                  <span>
                    Connection timing out on port <span className="font-mono font-semibold">{activeDb.port}</span>? Ensure your IP or{' '}
                    <code className="px-1.5 py-0.5 rounded bg-white border border-[#BFDBFE] font-mono text-[12px]">0.0.0.0/0</code>{' '}
                    is allowed in Network &amp; Firewall.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDbView('network')}
                  className="text-[12.5px] font-semibold text-[#0051C3] hover:underline whitespace-nowrap"
                >
                  Firewall &amp; Allowed IPs &rarr;
                </button>
              </div>

              <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="px-5 py-4 border-b border-[#E5E7EB]">
                  <h2 className="text-[15px] font-semibold text-[#1D1F20]">Connection Parameters</h2>
                  <p className="text-[12.5px] text-[#6B7280] mt-0.5">Connect your applications using the standard URI or individual credentials.</p>
                </div>
                <div className="p-5 space-y-4">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">Internal URI (Used in KH Cloud apps)</div>
                    <div className="flex items-center gap-2 bg-[#FAFBFB] border border-[#E5E7EB] rounded-md px-3 h-9">
                      <code className="flex-1 text-[12.5px] font-mono text-[#1D1F20] truncate">{connUri}</code>
                      <button
                        type="button"
                        onClick={() => handleCopy(connUri, `${activeDb.id}-uri`)}
                        className="text-[#6B7280] hover:text-[#1D1F20] shrink-0"
                      >
                        {copiedId === `${activeDb.id}-uri` ? <Check size={14} className="text-[#16A34A]" /> : <Copy size={14} />}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[
                      { label: 'Host / Server', value: activeDb.host },
                      { label: 'Port', value: String(activeDb.port) },
                      { label: 'Database Name', value: activeDb.dbName || (activeDb.type === 'REDIS' ? '0 (default)' : activeDb.name) },
                      { label: 'Username', value: activeDb.username || (activeDb.type === 'REDIS' ? 'default' : 'khclouduser') },
                    ].map((f) => (
                      <div key={f.label} className="rounded-md bg-[#FAFBFB] border border-[#E5E7EB] px-3.5 py-2.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">{f.label}</div>
                        <code className="text-[13px] font-mono text-[#1D1F20] mt-0.5 block truncate">{f.value}</code>
                      </div>
                    ))}

                    <div className="sm:col-span-2 rounded-md bg-[#FAFBFB] border border-[#E5E7EB] px-3.5 py-2.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] mb-1">Password</div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <code className="font-mono text-[13px] text-[#1D1F20] flex-1 min-w-0 truncate">
                          {showDbPassword ? (activeDb.password || '—') : '••••••••••••'}
                        </code>
                        <button
                          type="button"
                          onClick={() => setShowDbPassword((v) => !v)}
                          title={showDbPassword ? 'Hide password' : 'Reveal password'}
                          className="text-[#6B7280] hover:text-[#1D1F20] p-1"
                        >
                          {showDbPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(activeDb.password || '', `${activeDb.id}-pw`)}
                          title="Copy password"
                          className="text-[#6B7280] hover:text-[#1D1F20] p-1"
                        >
                          {copiedId === `${activeDb.id}-pw` ? <Check size={14} className="text-[#16A34A]" /> : <Copy size={14} />}
                        </button>
                        {canWrite && (
                          <button
                            type="button"
                            onClick={handleRotateDbPassword}
                            disabled={rotatingPassword}
                            className="cf-btn-secondary cf-btn-sm border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]"
                          >
                            <RefreshCw size={12} className={rotatingPassword ? 'animate-spin' : ''} />
                            <span>{rotatingPassword ? 'Rotating...' : 'Rotate Password'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="px-5 py-4 border-b border-[#E5E7EB]">
                  <h2 className="text-[15px] font-semibold text-[#1D1F20]">Backend Integration Snippets</h2>
                  <p className="text-[12.5px] text-[#6B7280] mt-0.5">Ready-to-paste examples pre-configured for this instance.</p>
                </div>
                <div className="p-5 space-y-4">
                  {[
                    {
                      label: 'Node.js / TypeScript (pg driver)',
                      code: `import { Pool } from 'pg';\n\nconst pool = new Pool({\n  host:     '${activeDb.host}',\n  port:      ${activeDb.port},\n  database: '${activeDb.dbName || activeDb.name}',\n  user:     '${activeDb.username || 'khclouduser'}',\n  password: '${activeDb.password || 'YOUR_DB_PASSWORD'}',\n  ssl:      { rejectUnauthorized: false },\n});\n\nconst { rows } = await pool.query('SELECT * FROM users LIMIT 10');\nconsole.log(rows);`,
                    },
                    {
                      label: 'Prisma ORM (.env + schema.prisma)',
                      code: `# .env\nDATABASE_URL="${connUri}"\n\n# prisma/schema.prisma\ndatasource db {\n  provider = "${activeDb.type.toLowerCase() === 'mysql' ? 'mysql' : 'postgresql'}"\n  url      = env("DATABASE_URL")\n}`,
                    },
                    {
                      label: 'Python (psycopg2)',
                      code: `import psycopg2\n\nconn = psycopg2.connect(\n    host="${activeDb.host}",\n    port=${activeDb.port},\n    dbname="${activeDb.dbName || activeDb.name}",\n    user="${activeDb.username || 'khclouduser'}",\n    password="${activeDb.password || 'YOUR_DB_PASSWORD'}",\n    sslmode="require"\n)\ncur = conn.cursor()\ncur.execute("SELECT * FROM users LIMIT 10")\nrows = cur.fetchall()`,
                    },
                    {
                      label: 'Python (SQLAlchemy)',
                      code: `from sqlalchemy import create_engine, text\n\nengine = create_engine("${connUri}")\nwith engine.connect() as conn:\n    rows = conn.execute(text("SELECT * FROM users LIMIT 10")).fetchall()`,
                    },
                    {
                      label: 'Go (pgx)',
                      code: `package main\n\nimport (\n    "context"\n    "fmt"\n    "github.com/jackc/pgx/v5"\n)\n\nfunc main() {\n    conn, _ := pgx.Connect(context.Background(),\n        "${connUri}",\n    )\n    defer conn.Close(context.Background())\n    fmt.Println("Connected!")\n}`,
                    },
                  ].map((snippet) => (
                    <div key={snippet.label} className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4B5563]">
                          {snippet.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(snippet.code, `snip-${snippet.label}`)}
                          className="text-[11.5px] font-medium text-[#0051C3] hover:underline inline-flex items-center gap-1"
                        >
                          {copiedId === `snip-${snippet.label}` ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedId === `snip-${snippet.label}` ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <pre className="bg-[#FAFBFB] border border-[#E5E7EB] rounded-lg p-3.5 text-[12px] font-mono text-[#1D1F20] overflow-x-auto leading-relaxed m-0">
                        {snippet.code}
                      </pre>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* NETWORK & FIREWALL */}
          {dbView === 'network' && (
            <div className="space-y-5">
              <div
                className={`rounded-lg border p-5 flex flex-wrap items-center justify-between gap-4 ${
                  isAllowAll
                    ? 'bg-[#F0FDF4] border-[#BBF7D0]'
                    : 'bg-[#FFFBEB] border-[#FDE68A]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                      isAllowAll
                        ? 'bg-white border-[#BBF7D0] text-[#16A34A]'
                        : 'bg-white border-[#FDE68A] text-[#D97706]'
                    }`}
                  >
                    {isAllowAll ? <Globe size={18} /> : <Shield size={18} />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[14px] font-semibold text-[#1D1F20]">
                        {isAllowAll ? 'Public Access Enabled (0.0.0.0/0)' : 'Restricted by IP Allowlist'}
                      </span>
                      <StatusBadge tone={isAllowAll ? 'green' : 'yellow'} dot={false}>
                        {isAllowAll ? 'ALLOW ALL' : `${networkRules.length} ALLOWED`}
                      </StatusBadge>
                    </div>
                    <p className="text-[12.5px] text-[#4B5563] mt-0.5">
                      {isAllowAll
                        ? 'All external clients with valid credentials can connect to this instance.'
                        : `Only origins matching the ${networkRules.length} allowed IP rule(s) below can reach port ${activeDb.port}.`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {!isAllowAll && (
                    <button
                      type="button"
                      onClick={handleAllowAllTraffic}
                      disabled={networkSaving || !canWrite}
                      className="cf-btn-secondary cf-btn-sm border-[#BBF7D0] text-[#15803D] hover:bg-white"
                    >
                      <Globe size={13} />
                      <span>Allow All (0.0.0.0/0)</span>
                    </button>
                  )}
                  {detectedClientIp && (
                    <button
                      type="button"
                      onClick={handleAddCurrentClientIp}
                      disabled={networkSaving || !canWrite}
                      className="cf-btn-secondary cf-btn-sm"
                    >
                      <Wifi size={13} className="text-[#F6821F]" />
                      <span>Add My IP ({detectedClientIp})</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fetchNetworkRules(activeDb.id)}
                    title="Refresh rules"
                    className="cf-btn-secondary cf-btn-sm"
                  >
                    <RefreshCw size={13} className={networkLoading ? 'animate-spin' : ''} />
                  </button>
                </div>
              </div>

              {/* Add Rule Card */}
              <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <h3 className="text-[14px] font-semibold text-[#1D1F20]">Add Allowed IP / CIDR Block</h3>
                <div className="grid grid-cols-1 md:grid-cols-[260px_1fr_auto] gap-3">
                  <input
                    type="text"
                    placeholder="IP / CIDR (e.g. 192.168.1.50/32)"
                    value={newRuleIp}
                    onChange={(e) => setNewRuleIp(e.target.value)}
                    className="cf-input h-9 px-3 text-[13px] font-mono"
                  />
                  <input
                    type="text"
                    placeholder="Description (e.g. Office VPN, Backend server)"
                    value={newRuleDesc}
                    onChange={(e) => setNewRuleDesc(e.target.value)}
                    className="cf-input h-9 px-3 text-[13px]"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomRule}
                    disabled={networkSaving || !newRuleIp.trim() || !canWrite}
                    className="cf-btn-primary h-9 whitespace-nowrap"
                  >
                    {networkSaving ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                    <span>Add IP Rule</span>
                  </button>
                </div>
              </div>

              {/* Rules Table */}
              <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between">
                  <h3 className="text-[14px] font-semibold text-[#1D1F20]">
                    Active Allowed IP Rules <span className="text-[#6B7280] font-normal">({networkRules.length})</span>
                  </h3>
                  <span className="text-[12px] text-[#6B7280]">Port {activeDb.port} ({activeDb.type})</span>
                </div>
                {networkLoading ? (
                  <div className="py-12 text-center text-[#6B7280] text-[13px] flex items-center justify-center gap-2">
                    <Loader2 size={15} className="animate-spin text-[#F6821F]" />
                    <span>Loading firewall rules...</span>
                  </div>
                ) : networkRules.length === 0 ? (
                  <div className="py-12 px-4 text-center text-[#6B7280] text-[13px]">
                    No specific rules configured. External connections with valid credentials are allowed by default.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="cf-table">
                      <thead>
                        <tr>
                          <th>IP Address / CIDR</th>
                          <th>Description</th>
                          <th>Added On</th>
                          <th className="text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {networkRules.map((rule, idx) => {
                          const isUniversal = rule.ip === '0.0.0.0/0' || rule.ip === '::/0';
                          return (
                            <tr key={rule.ip + idx}>
                              <td>
                                <div className="inline-flex items-center gap-2">
                                  <code className="cf-code text-[12px]">{rule.ip}</code>
                                  {isUniversal && <StatusBadge tone="green" dot={false}>ALL TRAFFIC</StatusBadge>}
                                </div>
                              </td>
                              <td className="text-[#374151]">{rule.description || '—'}</td>
                              <td className="text-[#6B7280] text-[12.5px]">
                                {rule.addedAt ? new Date(rule.addedAt).toLocaleDateString() : 'Active'}
                              </td>
                              <td className="text-right">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRule(rule.ip)}
                                  disabled={networkSaving || !canWrite}
                                  title="Remove rule"
                                  className="w-7 h-7 rounded inline-flex items-center justify-center text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-40 transition-colors"
                                >
                                  <Trash2 size={14} />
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

              {/* Troubleshooting Card */}
              <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="flex items-center gap-2">
                  <Server size={15} className="text-[#F6821F]" />
                  <h3 className="text-[14px] font-semibold text-[#1D1F20]">
                    Port {activeDb.port} Connection Troubleshooting
                  </h3>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] p-4 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#C25700]">
                      1. Linux Host Firewall (UFW)
                    </div>
                    <p className="text-[12px] text-[#6B7280]">Unblock port {activeDb.port} on Ubuntu/Debian VPS:</p>
                    <pre className="bg-white border border-[#E5E7EB] rounded-md p-2.5 text-[11.5px] font-mono text-[#1D1F20] overflow-x-auto m-0">
{`sudo ufw allow ${activeDb.port}/tcp
sudo ufw reload`}
                    </pre>
                  </div>
                  <div className="rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] p-4 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0051C3]">
                      2. Cloud VPC Security Group
                    </div>
                    <p className="text-[12px] text-[#6B7280]">On AWS EC2, DigitalOcean, or Hetzner:</p>
                    <p className="text-[12px] text-[#374151] leading-relaxed">
                      Add an <strong>Inbound Rule</strong>: Custom TCP, Port <strong className="font-mono">{activeDb.port}</strong>, Source{' '}
                      <code className="cf-code text-[11px]">0.0.0.0/0</code> (or your IP).
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] p-4 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#15803D]">
                      3. Port Reachability Check
                    </div>
                    <p className="text-[12px] text-[#6B7280]">Verify TCP connectivity from your terminal:</p>
                    <pre className="bg-white border border-[#E5E7EB] rounded-md p-2.5 text-[11.5px] font-mono text-[#1D1F20] overflow-x-auto m-0">
                      {`nc -zv ${activeDb.host} ${activeDb.port}`}
                    </pre>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }


  const allDbs = databases || [];
  const runningDbs = allDbs.filter((d: any) => d.status === 'RUNNING').length;
  const filteredDbs = allDbs.filter((d: any) => {
    const q = dbSearch.trim().toLowerCase();
    if (!q) return true;
    return `${d.name} ${d.type} ${d.id}`.toLowerCase().includes(q);
  });

  // ---- Render: Database List ----
  return (
    <div className="cf-page">
      <PageHeader
        title="Databases"
        subtitle="Provision managed PostgreSQL, Redis, MySQL, and MongoDB database instances."
        actions={
          <>
            <button type="button" onClick={() => fetchDatabases()} className="cf-btn-secondary">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setProvisionOpen(true)}
              disabled={!canWrite}
              className="cf-btn-primary"
            >
              <Plus size={14} />
              <span>Provision Database</span>
            </button>
          </>
        }
      />

      <div className="cf-page-content space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard
            label="Total Databases"
            value={allDbs.length}
            icon={<Database size={16} className="text-[#F6821F]" />}
            hint="Isolated managed instances"
          />
          <StatCard
            label="Running"
            value={runningDbs}
            accent="green"
            icon={<Server size={16} />}
            hint="Healthy and accepting connections"
          />
          <StatCard
            label="Engines Supported"
            value="4"
            hint="PostgreSQL · MySQL · Redis · MongoDB"
          />
        </div>

        {loading ? (
          <div className="bg-white border border-[#E2E5E9] rounded-md py-16 flex items-center justify-center gap-3 text-[#6B7280]">
            <Loader2 size={18} className="animate-spin text-[#F6821F]" />
            <span className="text-[13px]">Loading databases...</span>
          </div>
        ) : allDbs.length === 0 ? (
          <EmptyState
            icon={<Database size={20} className="text-[#F6821F]" />}
            title="No databases provisioned"
            description="Launch production-ready PostgreSQL, MySQL, Redis, or MongoDB instances in one click."
            action={
              <button type="button" onClick={() => setProvisionOpen(true)} className="cf-btn-primary">
                <Plus size={14} />
                <span>Provision Database</span>
              </button>
            }
          />
        ) : (
          <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
            <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-[14px] font-semibold text-[#1D1F20]">Database Instances</h2>
              <div className="relative w-full sm:w-64">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] pointer-events-none" />
                <input
                  type="text"
                  value={dbSearch}
                  onChange={(e) => setDbSearch(e.target.value)}
                  placeholder="Search databases..."
                  className="cf-input pl-8 h-8 text-xs"
                />
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="cf-table">
                <thead>
                  <tr>
                    <th>Instance Name</th>
                    <th>Engine</th>
                    <th>Internal URI</th>
                    <th>Status</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDbs.map((db: any) => {
                    const connStr = getConnectionString(db);
                    const isRunning = db.status === 'RUNNING';
                    const openDb = () => {
                      if (!isRunning) return;
                      setActiveDb(db);
                      setDbView('table-editor');
                      setActiveTable(null);
                      setTableCounts({});
                      setAutoSelectFirst(true);
                      setShowDbPassword(false);
                      fetchTables(db.id);
                    };
                    return (
                      <tr key={db.id} onClick={openDb} className={isRunning ? 'cursor-pointer' : ''}>
                        <td>
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded bg-[#FFF4ED] border border-[#F6821F]/25 flex items-center justify-center text-[#F6821F] shrink-0">
                              <Database size={14} />
                            </div>
                            <div>
                              <div className="font-semibold text-[#1D1F20]">{db.name}</div>
                              <div className="text-[11px] font-mono text-[#6B7280]">{db.id.slice(0, 12)}</div>
                            </div>
                          </div>
                        </td>
                        <td>
                          <StatusBadge tone="neutral" dot={false}>{db.type}</StatusBadge>
                        </td>
                        <td onClick={(e) => e.stopPropagation()}>
                          {isRunning ? (
                            <div className="flex items-center gap-2 max-w-xs">
                              <code className="cf-code text-[11px] truncate">
                                {connStr.replace(/:([^:@]+)@/, ':*****@')}
                              </code>
                              <button
                                type="button"
                                onClick={() => handleCopy(connStr, db.id + '-uri')}
                                title="Copy full URI"
                                className="text-[#6B7280] hover:text-[#1D1F20] shrink-0"
                              >
                                {copiedId === db.id + '-uri' ? (
                                  <Check size={13} className="text-[#16A34A]" />
                                ) : (
                                  <Copy size={13} />
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-[#9CA3AF]">Provisioning...</span>
                          )}
                        </td>
                        <td>
                          <StatusBadge tone={isRunning ? 'green' : 'accent'}>{db.status}</StatusBadge>
                        </td>
                        <td className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center gap-2">
                            {isRunning && (
                              <button
                                type="button"
                                onClick={openDb}
                                className="cf-btn-secondary cf-btn-sm text-[#0051C3] border-[#E2E5E9] hover:border-[#0051C3]/40"
                              >
                                Manage →
                              </button>
                            )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDeleteDatabase(db.id)}
                                className="p-1.5 rounded border border-transparent hover:border-[#FECACA] hover:bg-[#FEF2F2] text-[#6B7280] hover:text-[#DC2626] transition-colors"
                                title="Delete database"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {provisionOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 max-w-md w-full shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[16px] font-semibold text-[#1D1F20]">Provision Managed Database</h3>
                <p className="text-[13px] text-[#6B7280] mt-0.5">Launch an instant, isolated database instance.</p>
              </div>
              <button
                type="button"
                onClick={() => setProvisionOpen(false)}
                className="text-[#6B7280] hover:text-[#1D1F20] p-1 rounded-md"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateDatabase} className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">
                  Database Name
                </label>
                <input
                  type="text"
                  required
                  value={dbName}
                  onChange={(e) => setDbName(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                  placeholder="production-db"
                  className="cf-input h-9 px-3 text-[13px]"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">
                  Database Engine
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(['POSTGRESQL', 'REDIS', 'MYSQL', 'MONGODB'] as const).map((type) => {
                    const selected = dbType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setDbType(type)}
                        className={`h-11 rounded-lg border text-[12px] font-semibold flex items-center justify-center transition-colors ${
                          selected
                            ? 'border-[#F6821F] bg-[#FFF4ED] text-[#C25700]'
                            : 'border-[#E5E7EB] bg-[#FAFBFB] text-[#4B5563] hover:bg-white hover:border-[#D1D5DB]'
                        }`}
                      >
                        {type === 'POSTGRESQL' ? 'Postgres' : type === 'REDIS' ? 'Redis' : type === 'MONGODB' ? 'MongoDB' : 'MySQL'}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setProvisionOpen(false)} className="cf-btn-secondary">
                  Cancel
                </button>
                <button type="submit" className="cf-btn-primary">
                  Provision Database
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
