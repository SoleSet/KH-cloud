'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest, getBaseDomain } from '@/lib/api';
import {
  Box, HardDrive, Trash2, RefreshCw, Check, Loader2, Search,
  Sliders, ExternalLink, Pencil, Database, ArrowLeft, Building2,
  ShieldCheck, ShieldOff
} from 'lucide-react';
import { useDialog } from './CustomDialogProvider';
import { PageHeader, StatCard, StatusBadge, SubNavTabs } from './ui';

type AdminSubTab = 'users' | 'vps-storage' | 'billing';

function getInitials(name?: string, email?: string): string {
  const src = (name || email || 'U').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

function PlanBadge({ planId }: { planId?: string }) {
  const p = (planId || 'hobby').toLowerCase();
  if (p === 'enterprise') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#0051C3] text-white uppercase tracking-wide whitespace-nowrap">
        ENTERPRISE
      </span>
    );
  }
  if (p === 'pro') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#1D1F20] text-white uppercase tracking-wide whitespace-nowrap">
        PRO
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F3F4F6] text-[#4B5563] border border-[#E5E7EB] uppercase tracking-wide whitespace-nowrap">
      {planId || 'HOBBY'}
    </span>
  );
}

export default function AdminTab() {
  const { user } = useAppStore();
  const { confirm, alert } = useDialog();
  const [subTab, setSubTab] = useState<AdminSubTab>('users');
  const [loading, setLoading] = useState(true);

  // Selected user for unified Manage User view
  const [managedUserId, setManagedUserId] = useState<string | null>(null);
  const [resourcesLoading, setResourcesLoading] = useState(false);

  // Data lists
  const [users, setUsers] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [buckets, setBuckets] = useState<any[]>([]);
  const [storageData, setStorageData] = useState<any>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  // Action pending states
  const [actingId, setActingId] = useState<string | null>(null);

  // Billing override local state
  const [overrideTeamId, setOverrideTeamId] = useState('');
  const [overridePlanId, setOverridePlanId] = useState('hobby');
  const [overrideStatus, setOverrideStatus] = useState('active');

  // Inline workspace plan override inside Manage User view
  const [inlineTeamPlans, setInlineTeamPlans] = useState<Record<string, { planId: string; status: string }>>({});

  // Custom limits editor state
  const [editingLimitId, setEditingLimitId] = useState<string | null>(null);
  const [newLimitGB, setNewLimitGB] = useState('');

  // Storage Analyzer states
  const [analyzerLoading, setAnalyzerLoading] = useState(false);
  const [analyzerResult, setAnalyzerResult] = useState<any>(null);

  // Pruning states
  const [pruning, setPruning] = useState(false);
  const [pruningMode, setPruningMode] = useState<'standard' | 'deep' | null>(null);
  const [pruningResults, setPruningResults] = useState<{ label: string; reclaimed: string; success: boolean }[]>([]);

  const formatBytes = (bytesStr: string | number) => {
    const num = typeof bytesStr === 'number' ? bytesStr : parseInt(bytesStr, 10);
    if (isNaN(num) || num <= 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(sizes.length - 1, Math.floor(Math.log(num) / Math.log(k)));
    return `${parseFloat((num / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
  };

  const fetchAllResources = useCallback(async () => {
    if (!user) return;
    setResourcesLoading(true);
    try {
      const [projData, bucketData, storageInfo] = await Promise.all([
        apiRequest(`/admin/projects?adminUserId=${user.id}`).catch(() => []),
        apiRequest(`/admin/buckets?adminUserId=${user.id}`).catch(() => []),
        apiRequest(`/admin/system/storage?adminUserId=${user.id}`).catch(() => null),
      ]);
      setProjects(Array.isArray(projData) ? projData : []);
      setBuckets(Array.isArray(bucketData) ? bucketData : []);
      if (storageInfo) setStorageData(storageInfo);
    } catch (err) {
      console.error('Failed to load admin resources:', err);
    } finally {
      setResourcesLoading(false);
    }
  }, [user]);

  const fetchAdminData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const usersData = await apiRequest(`/admin/users?adminUserId=${user.id}`);
      setUsers(Array.isArray(usersData) ? usersData : []);

      if (subTab === 'vps-storage') {
        const data = await apiRequest(`/admin/system/storage?adminUserId=${user.id}`);
        setStorageData(data);
      } else if (managedUserId) {
        await fetchAllResources();
      }
    } catch (err) {
      console.error('Failed to load admin data:', err);
    } finally {
      setLoading(false);
    }
  }, [subTab, user, managedUserId, fetchAllResources]);

  useEffect(() => {
    fetchAdminData();
  }, [fetchAdminData]);

  const handleOpenManageUser = async (targetUser: any) => {
    setManagedUserId(targetUser.id);
    const initialPlans: Record<string, { planId: string; status: string }> = {};
    (targetUser.teams || []).forEach((t: any) => {
      initialPlans[t.id] = { planId: t.planId || 'hobby', status: t.status || 'active' };
    });
    setInlineTeamPlans(initialPlans);
    setEditingLimitId(null);
    await fetchAllResources();
  };

  const handleRunAnalyzer = async () => {
    if (!user) return;
    setAnalyzerLoading(true);
    setAnalyzerResult(null);
    try {
      const data = await apiRequest(`/admin/system/storage-analyzer?adminUserId=${user.id}`);
      setAnalyzerResult(data);
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to run disk scan.', type: 'error' });
    } finally {
      setAnalyzerLoading(false);
    }
  };

  const handlePruneStorage = async (mode: 'standard' | 'deep') => {
    if (!user) return;
    const msg = mode === 'deep'
      ? 'DEEP CLEAN will remove ALL unused Docker images (including those not used in 72h). Running containers are safe, but you may need to re-pull base images on next deploy. Continue?'
      : 'Standard clean will remove dangling images, stopped containers, and build cache. Running containers are not affected. Continue?';
    const confirmed = await confirm({
      title: mode === 'deep' ? 'Deep System Prune' : 'Standard System Prune',
      message: msg,
      confirmText: mode === 'deep' ? 'Prune Deeply' : 'Prune Standard',
      isDanger: mode === 'deep',
    });
    if (!confirmed) return;

    setPruning(true);
    setPruningMode(mode);
    setPruningResults([]);
    try {
      const data = await apiRequest(`/admin/system/prune?adminUserId=${user.id}&mode=${mode}`, {
        method: 'POST',
      });
      setPruningResults(data.results || []);
      fetchAdminData();
    } catch (err: any) {
      alert({ title: 'Prune Failed', message: err.message || 'Pruning failed.', type: 'error' });
    } finally {
      setPruning(false);
      setPruningMode(null);
    }
  };

  const allSystemTeams = React.useMemo(() => {
    const teamsMap = new Map<string, any>();
    users.forEach((u) => {
      if (u.teams) {
        u.teams.forEach((t: any) => {
          teamsMap.set(t.id, { ...t, owner: u.name, email: u.email });
        });
      }
    });
    return Array.from(teamsMap.values());
  }, [users]);

  const handleToggleRole = async (targetUserId: string, currentRole: string) => {
    if (!user) return;
    const newRole = currentRole === 'ADMIN' ? 'USER' : 'ADMIN';
    setActingId(targetUserId);
    try {
      await apiRequest(`/admin/users/${targetUserId}/role?adminUserId=${user.id}`, {
        method: 'POST',
        body: JSON.stringify({ role: newRole }),
      });
      await fetchAdminData();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to update role.', type: 'error' });
    } finally {
      setActingId(null);
    }
  };

  const handleToggleApproval = async (targetUserId: string, currentApproved: boolean) => {
    if (!user) return;
    setActingId(targetUserId);
    try {
      await apiRequest(`/admin/users/${targetUserId}/approve?adminUserId=${user.id}`, {
        method: 'POST',
        body: JSON.stringify({ isApproved: !currentApproved }),
      });
      await fetchAdminData();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to update user approval.', type: 'error' });
    } finally {
      setActingId(null);
    }
  };

  const handleDeleteUser = async (targetUserId: string) => {
    if (!user) return;
    const confirmed = await confirm({
      title: 'Delete User Account',
      message: 'Are you sure you want to permanently delete this user? All their projects, teams, databases, and buckets will be destroyed!',
      confirmText: 'Delete User & Data',
      isDanger: true,
    });
    if (!confirmed) return;
    setActingId(targetUserId);
    try {
      await apiRequest(`/admin/users/${targetUserId}?adminUserId=${user.id}`, {
        method: 'DELETE',
      });
      if (managedUserId === targetUserId) {
        setManagedUserId(null);
      }
      await fetchAdminData();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to delete user.', type: 'error' });
    } finally {
      setActingId(null);
    }
  };

  const handleToggleProjectStatus = async (projectId: string, currentStatus: string) => {
    if (!user) return;
    const newStatus = currentStatus === 'SUSPENDED' ? 'READY' : 'SUSPENDED';
    setActingId(projectId);
    try {
      await apiRequest(`/admin/projects/${projectId}/status?adminUserId=${user.id}`, {
        method: 'POST',
        body: JSON.stringify({ status: newStatus }),
      });
      await fetchAllResources();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to update container state.', type: 'error' });
    } finally {
      setActingId(null);
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    if (!user) return;
    const confirmed = await confirm({
      title: 'Force Delete Project',
      message: 'Are you sure you want to force-delete this project and stop its container?',
      confirmText: 'Force Delete',
      isDanger: true,
    });
    if (!confirmed) return;
    setActingId(projectId);
    try {
      await apiRequest(`/admin/projects/${projectId}?adminUserId=${user.id}`, {
        method: 'DELETE',
      });
      await fetchAdminData();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to delete project.', type: 'error' });
    } finally {
      setActingId(null);
    }
  };

  const handleUpdateBucketLimit = async (bucketId: string) => {
    if (!user || !newLimitGB) return;
    const sizeBytes = parseFloat(newLimitGB) * 1024 * 1024 * 1024;
    if (isNaN(sizeBytes) || sizeBytes <= 0) {
      alert({ title: 'Invalid Limit', message: 'Please enter a valid positive number for storage limit.', type: 'warning' });
      return;
    }
    setActingId(bucketId);
    try {
      await apiRequest(`/admin/buckets/${bucketId}/limit?adminUserId=${user.id}`, {
        method: 'POST',
        body: JSON.stringify({ sizeLimit: sizeBytes.toString() }),
      });
      setEditingLimitId(null);
      setNewLimitGB('');
      await fetchAllResources();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to update bucket limit.', type: 'error' });
    } finally {
      setActingId(null);
    }
  };

  const handleDeleteBucket = async (bucketId: string) => {
    if (!user) return;
    const confirmed = await confirm({
      title: 'Force Delete Bucket',
      message: 'Are you sure you want to force delete this bucket? ALL stored objects will be permanently lost.',
      confirmText: 'Force Delete',
      isDanger: true,
    });
    if (!confirmed) return;
    setActingId(bucketId);
    try {
      await apiRequest(`/admin/buckets/${bucketId}?adminUserId=${user.id}`, {
        method: 'DELETE',
      });
      await fetchAdminData();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to force delete bucket.', type: 'error' });
    } finally {
      setActingId(null);
    }
  };

  const handleInlinePlanOverride = async (teamId: string) => {
    if (!user) return;
    const draft = inlineTeamPlans[teamId];
    if (!draft) return;
    setActingId(teamId);
    try {
      await apiRequest(`/admin/subscriptions/override?adminUserId=${user.id}`, {
        method: 'POST',
        body: JSON.stringify({
          teamId,
          planId: draft.planId,
          status: draft.status,
        }),
      });
      alert({ title: 'Subscription Updated', message: 'Workspace plan updated successfully!', type: 'success' });
      await fetchAdminData();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to override subscription.', type: 'error' });
    } finally {
      setActingId(null);
    }
  };

  const handleOverrideSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !overrideTeamId.trim()) return;
    setLoading(true);
    try {
      await apiRequest(`/admin/subscriptions/override?adminUserId=${user.id}`, {
        method: 'POST',
        body: JSON.stringify({
          teamId: overrideTeamId,
          planId: overridePlanId,
          status: overrideStatus,
        }),
      });
      alert({ title: 'Subscription Updated', message: 'Subscription manually updated successfully!', type: 'success' });
      setOverrideTeamId('');
      await fetchAdminData();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to override subscription.', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const managedUser = managedUserId ? users.find((u) => u.id === managedUserId) || null : null;

  // Render Unified Manage User View
  if (subTab === 'users' && managedUser) {
    const userTeamIds = new Set<string>((managedUser.teams || []).map((t: any) => t.id));
    const userTeamNames = new Set<string>((managedUser.teams || []).map((t: any) => t.name));

    const userProjects = projects.filter((p: any) => userTeamIds.has(p.teamId || p.team?.id));
    const userBuckets = buckets.filter((b: any) => userTeamIds.has(b.teamId || b.team?.id));
    const userDatabases = (storageData?.breakdown || []).filter(
      (item: any) =>
        typeof item.type === 'string' &&
        item.type.endsWith(' Database') &&
        (item.ownerEmail === managedUser.email || (item.ownerEmail === 'N/A' && userTeamNames.has(item.teamName)))
    );

    const isAdminRole = managedUser.role === 'ADMIN';
    const isApproved = managedUser.isApproved !== false;

    return (
      <div className="cf-page">
        <PageHeader
          title={managedUser.name || 'User Account'}
          subtitle={`${managedUser.email} · Joined ${managedUser.createdAt ? new Date(managedUser.createdAt).toLocaleDateString() : '—'}`}
          badge={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleToggleRole(managedUser.id, managedUser.role)}
                disabled={actingId !== null}
                title="Click to toggle Admin / User role"
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wide border transition-colors ${
                  isAdminRole
                    ? 'bg-[#FFF4ED] text-[#C25700] border-[#F6821F]/25 hover:bg-[#FFE8D6]'
                    : 'bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB] hover:bg-[#E5E7EB]'
                }`}
              >
                {managedUser.role}
              </button>
              <StatusBadge tone={isApproved ? 'green' : 'yellow'}>
                {isApproved ? 'Active' : 'Suspended'}
              </StatusBadge>
            </div>
          }
          actions={
            <>
              <button
                type="button"
                onClick={() => setManagedUserId(null)}
                className="cf-btn-secondary"
              >
                <ArrowLeft size={14} />
                <span>All Users</span>
              </button>
              <button
                type="button"
                onClick={() => fetchAllResources()}
                disabled={resourcesLoading}
                className="cf-btn-secondary"
              >
                <RefreshCw size={14} className={resourcesLoading ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
              {!isAdminRole && (
                <button
                  type="button"
                  onClick={() => handleToggleApproval(managedUser.id, isApproved)}
                  disabled={actingId !== null}
                  className="cf-btn-secondary"
                >
                  {isApproved ? <ShieldOff size={14} className="text-[#D97706]" /> : <ShieldCheck size={14} className="text-[#16A34A]" />}
                  <span>{isApproved ? 'Revoke Access' : 'Approve Access'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleDeleteUser(managedUser.id)}
                disabled={actingId !== null}
                className="cf-btn-secondary border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]"
              >
                <Trash2 size={14} />
                <span>Delete User</span>
              </button>
            </>
          }
        />

        <div className="cf-page-content space-y-5">
          {/* User Resource KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Workspaces"
              value={(managedUser.teams || []).length}
              icon={<Building2 size={15} className="text-[#6B7280]" />}
            />
            <StatCard
              label="Containers"
              value={resourcesLoading ? '—' : userProjects.length}
              icon={<Box size={15} className="text-[#F6821F]" />}
            />
            <StatCard
              label="Databases"
              value={resourcesLoading ? '—' : (userDatabases.length || managedUser.databasesCount || 0)}
              icon={<Database size={15} className="text-[#0051C3]" />}
            />
            <StatCard
              label="Storage Buckets"
              value={resourcesLoading ? '—' : userBuckets.length}
              icon={<HardDrive size={15} className="text-[#16A34A]" />}
            />
          </div>

          {resourcesLoading && projects.length === 0 && buckets.length === 0 ? (
            <div className="bg-white border border-[#E5E7EB] rounded-lg py-16 flex items-center justify-center gap-3 text-[#6B7280]">
              <Loader2 className="animate-spin text-[#F6821F]" size={20} />
              <span className="text-[13px]">Loading user resources...</span>
            </div>
          ) : (
            <>
              {/* Workspaces & Subscription Plans */}
              <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="px-5 py-3.5 border-b border-[#E5E7EB]">
                  <h2 className="text-[15px] font-semibold text-[#1D1F20]">
                    Workspaces &amp; Plans <span className="text-[#6B7280] font-normal">({(managedUser.teams || []).length})</span>
                  </h2>
                </div>
                {!managedUser.teams || managedUser.teams.length === 0 ? (
                  <div className="py-8 px-5 text-center text-[13px] text-[#6B7280]">
                    This user does not belong to any workspace.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="cf-table">
                      <thead>
                        <tr>
                          <th>Workspace</th>
                          <th>Team ID</th>
                          <th>Plan</th>
                          <th>Billing Status</th>
                          <th className="text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {managedUser.teams.map((t: any) => {
                          const draft = inlineTeamPlans[t.id] || { planId: t.planId || 'hobby', status: t.status || 'active' };
                          return (
                            <tr key={t.id}>
                              <td className="font-semibold text-[#1D1F20]">{t.name}</td>
                              <td className="font-mono text-[12px] text-[#6B7280]">{t.id}</td>
                              <td>
                                <select
                                  value={draft.planId}
                                  onChange={(e) =>
                                    setInlineTeamPlans((prev) => ({
                                      ...prev,
                                      [t.id]: { ...draft, planId: e.target.value },
                                    }))
                                  }
                                  className="cf-select h-8 w-auto min-w-[125px] text-[12.5px]"
                                >
                                  <option value="hobby">Hobby (Free)</option>
                                  <option value="pro">Pro ($29/mo)</option>
                                  <option value="enterprise">Enterprise ($250/mo)</option>
                                </select>
                              </td>
                              <td>
                                <select
                                  value={draft.status}
                                  onChange={(e) =>
                                    setInlineTeamPlans((prev) => ({
                                      ...prev,
                                      [t.id]: { ...draft, status: e.target.value },
                                    }))
                                  }
                                  className="cf-select h-8 w-auto min-w-[115px] text-[12.5px]"
                                >
                                  <option value="active">Active</option>
                                  <option value="past_due">Past Due</option>
                                  <option value="canceled">Canceled</option>
                                  <option value="unpaid">Unpaid</option>
                                </select>
                              </td>
                              <td className="text-right">
                                <button
                                  type="button"
                                  onClick={() => handleInlinePlanOverride(t.id)}
                                  disabled={actingId === t.id}
                                  className="cf-btn-secondary cf-btn-sm"
                                >
                                  {actingId === t.id ? <Loader2 size={12} className="animate-spin" /> : null}
                                  <span>Save Plan</span>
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

              {/* Containers */}
              <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="px-5 py-3.5 border-b border-[#E5E7EB]">
                  <h2 className="text-[15px] font-semibold text-[#1D1F20]">
                    Web Containers <span className="text-[#6B7280] font-normal">({userProjects.length})</span>
                  </h2>
                </div>
                {userProjects.length === 0 ? (
                  <div className="py-8 px-5 text-center text-[13px] text-[#6B7280]">
                    No web containers deployed by this user.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="cf-table">
                      <thead>
                        <tr>
                          <th>Container</th>
                          <th>Workspace</th>
                          <th>Domains</th>
                          <th>Status</th>
                          <th className="text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {userProjects.map((p: any) => {
                          const baseDomain = getBaseDomain();
                          const rawDomains: any[] = Array.isArray(p.domains) ? p.domains : [];
                          const sortedDomains = [...rawDomains].sort((a, b) => {
                            const aCustom = Boolean(a.isCustom || (a.hostname && !a.hostname.endsWith(`.${baseDomain}`)));
                            const bCustom = Boolean(b.isCustom || (b.hostname && !b.hostname.endsWith(`.${baseDomain}`)));
                            return Number(bCustom) - Number(aCustom);
                          });
                          return (
                            <tr key={p.id} className="hover:bg-[#FAFBFB] transition-colors">
                              <td className="font-semibold text-[#1D1F20]">{p.name}</td>
                              <td className="text-[#4B5563]">{p.team?.name || '—'}</td>
                              <td>
                                {sortedDomains.length > 0 ? (
                                  <div className="flex flex-col gap-1">
                                    {sortedDomains.map((d: any) => {
                                      const isCustomDom = Boolean(d.isCustom || (d.hostname && !d.hostname.endsWith(`.${baseDomain}`)));
                                      return (
                                        <div key={d.id || d.hostname} className="inline-flex items-center gap-1.5 flex-wrap">
                                          <a
                                            href={`https://${d.hostname}`}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1 font-mono text-[12.5px] text-[#0051C3] hover:underline"
                                          >
                                            <span>{d.hostname}</span>
                                            <ExternalLink size={11} className="shrink-0" />
                                          </a>
                                          {isCustomDom && (
                                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-[#F3F4F6] text-[#4B5563] border border-[#E5E7EB]">
                                              Custom
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <a
                                    href={`https://${p.slug}.${baseDomain}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 font-mono text-[12.5px] text-[#0051C3] hover:underline"
                                  >
                                    <span>{p.slug}.{baseDomain}</span>
                                    <ExternalLink size={12} />
                                  </a>
                                )}
                              </td>
                              <td>
                                <StatusBadge tone={p.status === 'READY' ? 'green' : p.status === 'SUSPENDED' ? 'red' : 'yellow'}>
                                  {p.status}
                                </StatusBadge>
                              </td>
                              <td className="text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => handleToggleProjectStatus(p.id, p.status)}
                                    disabled={actingId !== null}
                                    className="cf-btn-secondary cf-btn-sm"
                                  >
                                    {p.status === 'SUSPENDED' ? 'Resume' : 'Suspend'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteProject(p.id)}
                                    disabled={actingId !== null}
                                    className="cf-btn-secondary cf-btn-sm border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]"
                                  >
                                    Force Stop
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Databases */}
              <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="px-5 py-3.5 border-b border-[#E5E7EB]">
                  <h2 className="text-[15px] font-semibold text-[#1D1F20]">
                    Databases <span className="text-[#6B7280] font-normal">({userDatabases.length})</span>
                  </h2>
                </div>
                {userDatabases.length === 0 ? (
                  <div className="py-8 px-5 text-center text-[13px] text-[#6B7280]">
                    No managed databases found for this user.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="cf-table">
                      <thead>
                        <tr>
                          <th>Database Name</th>
                          <th>Engine</th>
                          <th>Workspace</th>
                          <th className="text-right">Disk Usage</th>
                        </tr>
                      </thead>
                      <tbody>
                        {userDatabases.map((db: any) => (
                          <tr key={db.id} className="hover:bg-[#FAFBFB] transition-colors">
                            <td>
                              <div className="inline-flex items-center gap-2 font-semibold text-[#1D1F20]">
                                <Database size={14} className="text-[#0051C3] shrink-0" />
                                <span className="font-mono text-[13px]">{db.name}</span>
                              </div>
                            </td>
                            <td>
                              <StatusBadge tone="neutral" dot={false}>
                                {String(db.type || '').replace(' Database', '')}
                              </StatusBadge>
                            </td>
                            <td className="text-[#4B5563]">{db.teamName || '—'}</td>
                            <td className="text-right font-mono font-semibold text-[#1D1F20]">
                              {formatBytes(db.sizeUsed)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Storage Buckets (S3) */}
              <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="px-5 py-3.5 border-b border-[#E5E7EB]">
                  <h2 className="text-[15px] font-semibold text-[#1D1F20]">
                    Object Storage Buckets (S3) <span className="text-[#6B7280] font-normal">({userBuckets.length})</span>
                  </h2>
                </div>
                {userBuckets.length === 0 ? (
                  <div className="py-8 px-5 text-center text-[13px] text-[#6B7280]">
                    No object storage buckets created by this user.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="cf-table">
                      <thead>
                        <tr>
                          <th>Bucket Name</th>
                          <th>Workspace</th>
                          <th>Usage</th>
                          <th>Size Limit</th>
                          <th className="text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {userBuckets.map((b: any) => (
                          <tr key={b.id} className="hover:bg-[#FAFBFB] transition-colors">
                            <td>
                              <div className="inline-flex items-center gap-2 font-semibold text-[#1D1F20]">
                                <HardDrive size={14} className="text-[#F6821F] shrink-0" />
                                <span className="font-mono text-[13px]">{b.name}</span>
                              </div>
                            </td>
                            <td className="text-[#4B5563]">{b.team?.name || '—'}</td>
                            <td className="text-[#374151] tabular-nums">
                              {b.fileCount} files · {formatBytes(b.sizeUsed)} used
                            </td>
                            <td>
                              {editingLimitId === b.id ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    placeholder="GB"
                                    value={newLimitGB}
                                    onChange={(e) => setNewLimitGB(e.target.value)}
                                    className="cf-input h-7 w-20 px-2 text-[12px]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateBucketLimit(b.id)}
                                    className="cf-btn-primary cf-btn-sm h-7 px-2.5"
                                  >
                                    Save
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-2 font-mono text-[12.5px] text-[#1D1F20]">
                                  <span>{formatBytes(b.sizeLimit)}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingLimitId(b.id);
                                      setNewLimitGB(String(parseInt(b.sizeLimit, 10) / 1024 / 1024 / 1024));
                                    }}
                                    className="text-[#6B7280] hover:text-[#1D1F20]"
                                    title="Edit quota limit"
                                  >
                                    <Pencil size={12} />
                                  </button>
                                </div>
                              )}
                            </td>
                            <td className="text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteBucket(b.id)}
                                disabled={actingId !== null}
                                className="w-8 h-8 rounded-md inline-flex items-center justify-center text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                                title="Force delete bucket"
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
            </>
          )}
        </div>
      </div>
    );
  }

  const totalContainers = users.reduce((acc: number, u: any) => acc + (u.projectsCount || 0), 0);
  const totalBuckets = users.reduce((acc: number, u: any) => acc + (u.bucketsCount || 0), 0);

  const filteredUsers = users.filter((u) => {
    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery = !q || (u.name || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q);
    return matchesRole && matchesQuery;
  });

  return (
    <div className="cf-page">
      <PageHeader
        title="System Admin"
        subtitle="Click Manage on any user to inspect and control all of their containers, databases, storage buckets, and plans."
      />

      <SubNavTabs
        activeId={subTab}
        onChange={(id) => {
          setSubTab(id as AdminSubTab);
          setManagedUserId(null);
          setSearchQuery('');
        }}
        items={[
          { id: 'users', label: 'Users' },
          { id: 'vps-storage', label: 'VPS Storage' },
          { id: 'billing', label: 'Plans' },
        ]}
      />

      <div className="cf-page-content space-y-5">
        {subTab === 'users' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StatCard label="Total Users" value={users.length} />
            <StatCard
              label="Web Containers"
              value={totalContainers}
              icon={<Box size={16} className="text-[#F6821F]" />}
            />
            <StatCard label="Storage Buckets" value={totalBuckets} />
          </div>
        )}

        {loading ? (
          <div className="bg-white border border-[#E5E7EB] rounded-lg py-20 flex flex-col items-center justify-center gap-3 text-[#6B7280]">
            <Loader2 className="animate-spin text-[#F6821F]" size={22} />
            <span className="text-[13px]">Loading system records...</span>
          </div>
        ) : subTab === 'users' ? (
          /* USERS TABLE CARD */
          <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
            <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-[#1D1F20]">
                Users <span className="text-[#6B7280] font-normal">({filteredUsers.length})</span>
              </h2>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="cf-select h-9 w-auto min-w-[112px] text-[13px]"
                >
                  <option value="ALL">All Roles</option>
                  <option value="ADMIN">Admin</option>
                  <option value="USER">User</option>
                </select>
                <div className="relative flex-1 sm:w-64">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                  <input
                    type="text"
                    placeholder="Search users by name or email..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="cf-input h-9 pl-9 pr-3 text-[13px]"
                  />
                </div>
                <button
                  type="button"
                  onClick={fetchAdminData}
                  title="Refresh"
                  className="w-9 h-9 rounded-md border border-[#E5E7EB] bg-white hover:bg-[#F9FAFB] inline-flex items-center justify-center text-[#4B5563] shrink-0 transition-colors"
                >
                  <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="cf-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>System Role</th>
                    <th>Workspaces &amp; Plan</th>
                    <th>Resources</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const isAdminRole = u.role === 'ADMIN';
                    return (
                      <tr key={u.id} className="hover:bg-[#FAFBFB] transition-colors">
                        <td>
                          <button
                            type="button"
                            onClick={() => handleOpenManageUser(u)}
                            className="flex items-center gap-3 text-left group"
                          >
                            <div className="w-9 h-9 rounded-full bg-[#F3F4F6] text-[#374151] text-[12px] font-semibold flex items-center justify-center shrink-0">
                              {getInitials(u.name, u.email)}
                            </div>
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-semibold text-[#1D1F20] group-hover:text-[#0051C3] truncate">
                                {u.name || 'Unnamed User'}
                              </div>
                              <div className="text-[12px] text-[#6B7280] truncate">{u.email}</div>
                            </div>
                          </button>
                        </td>

                        <td>
                          <button
                            type="button"
                            onClick={() => handleToggleRole(u.id, u.role)}
                            disabled={actingId !== null}
                            title="Click to toggle Admin / User role"
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold uppercase tracking-wide border transition-colors ${
                              isAdminRole
                                ? 'bg-[#FFF4ED] text-[#C25700] border-[#F6821F]/25 hover:bg-[#FFE8D6]'
                                : 'bg-[#F3F4F6] text-[#4B5563] border-[#E5E7EB] hover:bg-[#E5E7EB]'
                            }`}
                          >
                            {actingId === u.id ? <Loader2 size={10} className="animate-spin mr-1" /> : null}
                            {u.role}
                          </button>
                        </td>

                        <td>
                          {u.teams && u.teams.length > 0 ? (
                            <div className="flex flex-col gap-1.5">
                              {u.teams.map((t: any) => (
                                <div key={t.id} className="inline-flex items-center gap-2 w-fit">
                                  <span className="text-[13px] font-medium text-[#1D1F20] truncate max-w-[170px]">
                                    {t.name}
                                  </span>
                                  <PlanBadge planId={t.planId} />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-[12.5px] text-[#9CA3AF]">No workspace</span>
                          )}
                        </td>

                        <td>
                          <div className="inline-flex items-center gap-4 text-[13px] text-[#374151] tabular-nums whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5" title="Containers">
                              <Box size={14} className="text-[#6B7280]" />
                              {u.projectsCount || 0}
                            </span>
                            <span className="inline-flex items-center gap-1.5" title="Databases">
                              <Database size={14} className="text-[#6B7280]" />
                              {u.databasesCount || 0}
                            </span>
                            <span className="inline-flex items-center gap-1.5" title="Buckets">
                              <HardDrive size={14} className="text-[#6B7280]" />
                              {u.bucketsCount || 0}
                            </span>
                          </div>
                        </td>

                        <td className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleOpenManageUser(u)}
                              className="cf-btn-secondary cf-btn-sm"
                            >
                              Manage
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u.id)}
                              disabled={actingId !== null}
                              title="Delete user"
                              className="w-8 h-8 rounded-md inline-flex items-center justify-center text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors disabled:opacity-40"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-[13px] text-[#6B7280]">
                        No users match your search criteria.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : subTab === 'vps-storage' && storageData ? (
          /* VPS STORAGE METRICS */
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <StatCard label="Total VPS Disk" value={formatBytes(storageData.disk.total)} />
              <StatCard
                label="Disk Space Used"
                value={formatBytes(storageData.disk.used)}
                accent="orange"
                hint={`${storageData.disk.percentUsed}% allocated`}
              />
              <StatCard
                label="Free Space Available"
                value={formatBytes(storageData.disk.free)}
                accent="green"
              />
            </div>

            <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="flex justify-between text-[12px] font-semibold text-[#4B5563]">
                <span>Used Space ({storageData.disk.percentUsed}%)</span>
                <span>Free Space ({(100 - parseFloat(storageData.disk.percentUsed)).toFixed(1)}%)</span>
              </div>
              <div className="w-full h-2.5 bg-[#F3F4F6] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#F6821F] rounded-full transition-all duration-500"
                  style={{ width: `${storageData.disk.percentUsed}%` }}
                />
              </div>
            </div>

            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-5 py-3.5 border-b border-[#E5E7EB]">
                <h3 className="text-[15px] font-semibold text-[#1D1F20]">Storage Consumers</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="cf-table">
                  <thead>
                    <tr>
                      <th>Resource Name</th>
                      <th>Type</th>
                      <th>Organization</th>
                      <th>Owner</th>
                      <th className="text-right">Size Used</th>
                    </tr>
                  </thead>
                  <tbody>
                    {storageData.breakdown.map((item: any) => (
                      <tr key={item.id}>
                        <td className="font-mono font-semibold text-[#1D1F20]">{item.name}</td>
                        <td>
                          <StatusBadge tone="accent" dot={false}>{item.type}</StatusBadge>
                        </td>
                        <td className="text-[#374151]">{item.teamName}</td>
                        <td>
                          <div className="text-[#1D1F20] font-medium">{item.ownerName}</div>
                          <div className="text-[11.5px] font-mono text-[#6B7280]">{item.ownerEmail}</div>
                        </td>
                        <td className="text-right font-mono font-semibold text-[#1D1F20]">
                          {formatBytes(item.sizeUsed)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Disk Analyzer & Cleaner */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-[15px] font-semibold text-[#1D1F20]">VPS System Analyzer &amp; Cleaner</h3>
                  <p className="text-[12.5px] text-[#6B7280] mt-0.5">Inspect top disk directories and reclaim unused Docker layers.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleRunAnalyzer}
                    disabled={analyzerLoading || pruning}
                    className="cf-btn-secondary cf-btn-sm"
                  >
                    {analyzerLoading ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
                    <span>Scan Disk</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePruneStorage('standard')}
                    disabled={pruning}
                    className="cf-btn-secondary cf-btn-sm border-[#FDE68A] text-[#B45309] hover:bg-[#FFFBEB]"
                  >
                    {pruning && pruningMode === 'standard' ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                    <span>Prune Cache</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePruneStorage('deep')}
                    disabled={pruning}
                    className="cf-btn-secondary cf-btn-sm border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]"
                  >
                    {pruning && pruningMode === 'deep' ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                    <span>Deep Clean</span>
                  </button>
                </div>
              </div>

              {(analyzerLoading || pruning) && (
                <div className="py-10 text-center text-[#6B7280] text-[13px] flex items-center justify-center gap-2 border border-[#E5E7EB] rounded-lg bg-[#FAFBFB]">
                  <Loader2 className="animate-spin text-[#F6821F]" size={16} />
                  <span>{analyzerLoading ? 'Scanning disk layout on VPS server...' : 'Pruning unused Docker images and build caches...'}</span>
                </div>
              )}

              {pruningResults.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {pruningResults.map((r, i) => (
                    <div
                      key={i}
                      className={`flex items-center gap-2.5 p-3 rounded-lg border ${
                        r.success ? 'bg-[#F0FDF4] border-[#BBF7D0]' : 'bg-[#FEF2F2] border-[#FECACA]'
                      }`}
                    >
                      <div className={`w-6 h-6 rounded flex items-center justify-center shrink-0 ${r.success ? 'text-[#16A34A]' : 'text-[#DC2626]'}`}>
                        {r.success ? <Check size={14} /> : <Trash2 size={14} />}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-[#1D1F20] truncate">{r.label}</div>
                        <div className={`text-[11.5px] font-mono ${r.success ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                          Freed: {r.reclaimed}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {analyzerResult && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="border border-[#E5E7EB] rounded-lg overflow-hidden">
                    <div className="px-4 py-2.5 bg-[#FAFBFB] border-b border-[#E5E7EB] text-[11.5px] font-semibold uppercase tracking-wider text-[#6B7280]">
                      Top Directories
                    </div>
                    <table className="cf-table">
                      <tbody>
                        {analyzerResult.topDirs.map((dir: any, i: number) => (
                          <tr key={i}>
                            <td className="font-mono text-[12px] text-[#374151]">{dir.path}</td>
                            <td className="text-right font-mono font-semibold text-[#1D1F20]">{dir.size}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-[11.5px] font-semibold uppercase tracking-wider text-[#6B7280]">Docker System DF</div>
                    <pre className="m-0 p-4 rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] text-[#1D1F20] font-mono text-[11.5px] leading-relaxed overflow-x-auto max-h-[220px]">
                      {analyzerResult.dockerDf}
                    </pre>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : subTab === 'billing' ? (
          /* PLANS OVERRIDE */
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-5 py-4 border-b border-[#E5E7EB]">
                <h2 className="text-[15px] font-semibold text-[#1D1F20]">Set Manual Plan Override</h2>
                <p className="text-[12.5px] text-[#6B7280] mt-0.5">Override any organization&rsquo;s subscription tier and billing state.</p>
              </div>
              <form onSubmit={handleOverrideSubscription} className="p-5 space-y-4">
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">
                    Target Team ID
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 550e8400-e29b-41d4-a716-446655440000"
                    value={overrideTeamId}
                    onChange={(e) => setOverrideTeamId(e.target.value)}
                    className="cf-input h-9 px-3 text-[13px] font-mono"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">
                      Subscription Plan
                    </label>
                    <select
                      value={overridePlanId}
                      onChange={(e) => setOverridePlanId(e.target.value)}
                      className="cf-select h-9 text-[13px]"
                    >
                      <option value="hobby">Hobby (Free)</option>
                      <option value="pro">Pro ($29/mo)</option>
                      <option value="enterprise">Enterprise ($250/mo)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">
                      Billing Status
                    </label>
                    <select
                      value={overrideStatus}
                      onChange={(e) => setOverrideStatus(e.target.value)}
                      className="cf-select h-9 text-[13px]"
                    >
                      <option value="active">Active</option>
                      <option value="past_due">Past Due</option>
                      <option value="canceled">Canceled</option>
                      <option value="unpaid">Unpaid</option>
                    </select>
                  </div>
                </div>
                <div className="flex justify-end pt-1">
                  <button type="submit" className="cf-btn-primary">
                    <Sliders size={14} />
                    <span>Apply Override</span>
                  </button>
                </div>
              </form>
            </div>

            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-5 py-4 border-b border-[#E5E7EB]">
                <h3 className="text-[15px] font-semibold text-[#1D1F20]">Select Organization</h3>
              </div>
              <div className="p-3 space-y-1.5 max-h-[360px] overflow-y-auto">
                {allSystemTeams.map((t: any) => {
                  const isSelected = overrideTeamId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setOverrideTeamId(t.id);
                        setOverridePlanId(t.planId);
                        setOverrideStatus(t.status);
                      }}
                      className={`w-full text-left p-3 rounded-lg border transition-colors ${
                        isSelected
                          ? 'bg-[#FFF4ED] border-[#F6821F]'
                          : 'bg-white border-[#E5E7EB] hover:bg-[#FAFBFB]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold text-[#1D1F20] truncate">{t.name}</span>
                        <PlanBadge planId={t.planId} />
                      </div>
                      <div className="text-[11px] font-mono text-[#6B7280] truncate mt-1">{t.id}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
