'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest } from '@/lib/api';
import { useTeamRole } from '@/lib/rbac';
import {
  Plus, Loader2, Mail, Clock, Copy, Check, UserPlus, Shield,
  UserCheck, UserX, Trash2, Sparkles, Key, RefreshCw, Search, X, ArrowRight
} from 'lucide-react';
import { useDialog } from './CustomDialogProvider';
import { PageHeader, StatCard, StatusBadge, SubNavTabs, StatCardSkeleton, TableSkeleton } from './ui';

type TeamSubTab = 'members' | 'keys' | 'audit';

const ROLE_BADGE_CLASSES: Record<string, string> = {
  OWNER: 'bg-[#FFF4ED] text-[#C25700] border-[#F6821F]/25',
  ADMIN: 'bg-[#EFF6FF] text-[#0051C3] border-[#BFDBFE]',
  DEVELOPER: 'bg-[#F3F4F6] text-[#374151] border-[#E5E7EB]',
  VIEWER: 'bg-[#F9FAFB] text-[#4B5563] border-[#E5E7EB]',
  SERVICE_ROLE: 'bg-[#FFF4ED] text-[#C25700] border-[#F6821F]/25',
  ANON: 'bg-[#F3F4F6] text-[#374151] border-[#E5E7EB]',
};

const AVATAR_CLASSES: Record<string, string> = {
  OWNER: 'bg-[#FFF4ED] text-[#C25700]',
  ADMIN: 'bg-[#EFF6FF] text-[#0051C3]',
  DEVELOPER: 'bg-[#F3F4F6] text-[#374151]',
  VIEWER: 'bg-[#F3F4F6] text-[#4B5563]',
};

function RoleBadge({ role }: { role: string }) {
  const cls = ROLE_BADGE_CLASSES[role?.toUpperCase()] || ROLE_BADGE_CLASSES.VIEWER;
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border uppercase tracking-wide whitespace-nowrap ${cls}`}>
      {role}
    </span>
  );
}

function titleCaseRole(role?: string): string {
  if (!role) return 'Member';
  const r = role.toLowerCase();
  return r.charAt(0).toUpperCase() + r.slice(1);
}

function getInitials(name?: string, email?: string): string {
  const src = (name || email || 'KH').trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

function formatAuditDetails(raw?: string | Record<string, any>): string {
  if (!raw) return '—';
  let parsed: any = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return '—';
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        return trimmed;
      }
    } else {
      return trimmed;
    }
  }
  if (typeof parsed === 'object' && parsed !== null) {
    const primary =
      parsed.name ||
      parsed.projectName ||
      parsed.bucketName ||
      parsed.dbName ||
      parsed.domain ||
      parsed.email ||
      parsed.target ||
      parsed.resource;
    const extras: string[] = [];
    if (typeof parsed.isPublic === 'boolean') {
      extras.push(parsed.isPublic ? 'Public access' : 'Private access');
    }
    if (parsed.type) extras.push(String(parsed.type));
    if (parsed.role) extras.push(`Role: ${parsed.role}`);
    if (parsed.planId) extras.push(`Plan: ${parsed.planId}`);
    if (primary) {
      return extras.length > 0 ? `${primary} · ${extras.join(', ')}` : String(primary);
    }
    const entries = Object.entries(parsed)
      .filter(([, v]) => v !== undefined && v !== null && typeof v !== 'object')
      .slice(0, 3)
      .map(([k, v]) => `${k.replace(/([A-Z])/g, ' $1').trim()}: ${v}`);
    return entries.length > 0 ? entries.join(' · ') : 'Action completed';
  }
  return String(parsed);
}

function formatActionLabel(action?: string): string {
  if (!action) return 'EVENT';
  return action.replace(/[_.-]+/g, ' ').trim().toUpperCase();
}

function formatJoinedDate(raw?: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
}

function formatRelativeTime(raw?: string): string {
  if (!raw) return '—';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return '—';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) {
    const hrs = Math.floor(diffSec / 3600);
    return `${hrs} ${hrs === 1 ? 'hour' : 'hours'} ago`;
  }
  if (diffSec < 172800) {
    return `Yesterday, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
  }
  const days = Math.floor(diffSec / 86400);
  if (days < 14) return `${days} days ago`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function TeamsTab() {
  const { activeTeam, setActiveTeam, teams, setTeams, user } = useAppStore();
  const activeTeamIdRef = useRef<string | null>(null);
  activeTeamIdRef.current = activeTeam?.id ?? null;
  const { confirm, alert } = useDialog();
  const { canManageTeam } = useTeamRole();

  const [currentTab, setCurrentTab] = useState<TeamSubTab>('members');
  const [members, setMembers] = useState<any[]>([]);
  const [invites, setInvites] = useState<any[]>([]);
  const [incomingInvites, setIncomingInvites] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [apiKeys, setApiKeys] = useState<any[]>([]);
  const [freshRawKeys, setFreshRawKeys] = useState<any[] | null>(null);
  const [rotatingKeys, setRotatingKeys] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [memberSearch, setMemberSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [auditSearch, setAuditSearch] = useState('');

  // Invite Modal State
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'ADMIN' | 'DEVELOPER' | 'VIEWER'>('DEVELOPER');
  const [inviting, setInviting] = useState(false);

  // New Team Modal
  const [createTeamOpen, setCreateTeamOpen] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [creatingTeam, setCreatingTeam] = useState(false);

  const currentMember = members.find((m) => m.userId === user?.id || m.user?.email === user?.email);
  const isOwnerOrAdmin = canManageTeam || currentMember?.role === 'OWNER' || currentMember?.role === 'ADMIN';

  const handleCopyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const fetchIncomingInvites = async () => {
    if (!user?.email) return;
    try {
      const data = await apiRequest(`/user/invites?email=${encodeURIComponent(user.email)}`);
      setIncomingInvites(Array.isArray(data) ? data : []);
    } catch {
      setIncomingInvites([]);
    }
  };

  const fetchData = async () => {
    if (!activeTeam) return;
    setLoading(true);
    try {
      const [membersData, invitesData, auditData, keysData] = await Promise.all([
        apiRequest(`/teams/${activeTeam.id}/members`),
        apiRequest(`/teams/${activeTeam.id}/invites`),
        apiRequest(`/teams/${activeTeam.id}/audit`),
        apiRequest(`/teams/${activeTeam.id}/keys`).catch(() => []),
      ]);
      setMembers(Array.isArray(membersData) ? membersData : []);
      setInvites(Array.isArray(invitesData) ? invitesData : []);
      setAuditLogs(Array.isArray(auditData) ? auditData : []);
      setApiKeys(Array.isArray(keysData) ? keysData : []);
    } catch (err) {
      console.error('Failed to fetch team data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setFreshRawKeys(null);
    fetchData();
    fetchIncomingInvites();
  }, [activeTeam, user]);

  /**
   * Rotates ANON and SERVICE_ROLE API keys for the initiating team and reveals raw keys once if still active.
   */
  const handleRotateApiKeys = async () => {
    if (!activeTeam || rotatingKeys) return;
    const initiatingTeamId = activeTeam.id;
    const confirmed = await confirm({
      title: 'Rotate Team API Keys',
      message: 'This immediately invalidates your current ANON and SERVICE_ROLE API keys across storage REST endpoints and edge functions. You will only see the new raw keys once. Continue?',
      confirmText: 'Rotate API Keys',
      isDanger: true,
    });
    if (!confirmed) return;

    setRotatingKeys(true);
    try {
      const rotated = await apiRequest(`/teams/${initiatingTeamId}/keys/rotate`, {
        method: 'POST',
      });
      if (Array.isArray(rotated) && activeTeamIdRef.current === initiatingTeamId) {
        setFreshRawKeys(rotated);
      }
      if (activeTeamIdRef.current === initiatingTeamId) {
        await fetchData();
      }
      alert({
        title: 'Team API Keys Rotated',
        message: 'Copy and store your new raw ANON and SERVICE_ROLE keys now — they will not be shown again.',
        type: 'success',
      });
    } catch (err: any) {
      alert({
        title: 'Rotation Failed',
        message: err.message || 'Failed to rotate team API keys.',
        type: 'error',
      });
    } finally {
      setRotatingKeys(false);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim() || !activeTeam || !user) return;
    setInviting(true);
    try {
      await apiRequest(`/teams/${activeTeam.id}/invites`, {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole, inviterId: user.id }),
      });
      setInviteEmail('');
      setInviteOpen(false);
      alert({
        title: 'Invitation Sent',
        message: `Successfully invited ${inviteEmail} as ${inviteRole}.`,
        type: 'success',
      });
      fetchData();
    } catch (err: any) {
      alert({ title: 'Invite Failed', message: err.message || 'Failed to send invite.', type: 'error' });
    } finally {
      setInviting(false);
    }
  };

  const handleCancelInvite = async (inviteId: string) => {
    if (!activeTeam || !user) return;
    const ok = await confirm({
      title: 'Revoke Invitation',
      message: 'Are you sure you want to revoke this pending invitation?',
      confirmText: 'Revoke',
      isDanger: true,
    });
    if (!ok) return;

    try {
      await apiRequest(`/teams/${activeTeam.id}/invites/${inviteId}?userId=${user.id}`, { method: 'DELETE' });
      fetchData();
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to revoke invite.', type: 'error' });
    }
  };

  const handleAcceptInvite = async (invite: any) => {
    if (!user) return;
    try {
      const res = await apiRequest(`/teams/invites/${invite.id}/accept`, {
        method: 'POST',
        body: JSON.stringify({ userId: user.id }),
      });

      if (res.teams) {
        useAppStore.setState({ teams: res.teams, activeTeam: res.team || res.teams[0] });
      }

      alert({
        title: 'Invitation Accepted',
        message: `Welcome to ${invite.team?.name || 'the team'}!`,
        type: 'success',
      });

      fetchIncomingInvites();
      fetchData();
    } catch (err: any) {
      alert({ title: 'Accept Failed', message: err.message || 'Failed to accept invitation.', type: 'error' });
    }
  };

  const handleRejectInvite = async (invite: any) => {
    if (!user) return;
    try {
      await apiRequest(`/teams/invites/${invite.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ userId: user.id }),
      });
      setIncomingInvites((prev) => prev.filter((i) => i.id !== invite.id));
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to decline invitation.', type: 'error' });
    }
  };

  const handleUpdateRole = async (targetUserId: string, newRole: string) => {
    if (!activeTeam || !user) return;
    try {
      await apiRequest(`/teams/${activeTeam.id}/members/${targetUserId}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role: newRole, actorUserId: user.id }),
      });
      fetchData();
    } catch (err: any) {
      alert({ title: 'Role Update Failed', message: err.message || 'Could not update role.', type: 'error' });
    }
  };

  const handleRemoveMember = async (member: any) => {
    if (!activeTeam || !user) return;
    const isSelf = member.userId === user.id;
    const ok = await confirm({
      title: isSelf ? 'Leave Team' : 'Remove Member',
      message: isSelf
        ? `Are you sure you want to leave ${activeTeam.name}?`
        : `Are you sure you want to remove ${member.user?.name || member.user?.email} from ${activeTeam.name}?`,
      confirmText: isSelf ? 'Leave Team' : 'Remove Member',
      isDanger: true,
    });
    if (!ok) return;

    try {
      await apiRequest(`/teams/${activeTeam.id}/members/${member.userId}?actorUserId=${user.id}`, {
        method: 'DELETE',
      });

      if (isSelf) {
        const updatedTeams = teams.filter((t) => t.id !== activeTeam.id);
        setTeams(updatedTeams);
        setActiveTeam(updatedTeams.length > 0 ? updatedTeams[0] : null);
      } else {
        fetchData();
      }
    } catch (err: any) {
      alert({ title: 'Action Failed', message: err.message || 'Failed to remove member.', type: 'error' });
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim() || !user) return;
    setCreatingTeam(true);
    try {
      const team = await apiRequest('/teams', {
        method: 'POST',
        body: JSON.stringify({ name: newTeamName.trim(), ownerUserId: user.id }),
      });
      const updated = [...teams, team];
      useAppStore.setState({ teams: updated, activeTeam: team });
      setNewTeamName('');
      setCreateTeamOpen(false);
      alert({ title: 'Team Created', message: `Team "${team.name}" has been created!`, type: 'success' });
    } catch (err: any) {
      alert({ title: 'Error', message: err.message || 'Failed to create team.', type: 'error' });
    } finally {
      setCreatingTeam(false);
    }
  };

  const filteredMembers = members.filter((m) => {
    const matchesRole = roleFilter === 'ALL' || m.role === roleFilter;
    const q = memberSearch.trim().toLowerCase();
    const matchesQuery = !q || `${m.user?.name || ''} ${m.user?.email || ''}`.toLowerCase().includes(q);
    return matchesRole && matchesQuery;
  });

  const filteredAudit = auditLogs.filter((log) => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    const text = `${formatActionLabel(log.action)} ${log.user?.name || ''} ${formatAuditDetails(log.details)}`.toLowerCase();
    return text.includes(q);
  });

  return (
    <div className="cf-page">
      <PageHeader
        title="Team & Members"
        subtitle="Manage workspace members, RBAC permissions, API keys, and audit logs."
        actions={
          <>
            <button
              type="button"
              onClick={() => setCreateTeamOpen(true)}
              className="cf-btn-secondary"
            >
              <span>Create Team</span>
            </button>
            <button
              type="button"
              onClick={() => setInviteOpen(true)}
              disabled={!isOwnerOrAdmin}
              className="cf-btn-primary"
            >
              <Plus size={14} />
              <span>Invite Member</span>
            </button>
          </>
        }
      />

      <SubNavTabs
        activeId={currentTab}
        onChange={(id) => setCurrentTab(id as TeamSubTab)}
        items={[
          { id: 'members', label: `Members (${members.length})` },
          { id: 'keys', label: `API Keys (${apiKeys.length})` },
          { id: 'audit', label: 'Audit Log' },
        ]}
      />

      {/* Main Content — Full Width */}
      <div className="cf-page-content space-y-5">
        {/* Incoming Invitations Banner */}
        {incomingInvites.length > 0 && (
          <div className="bg-[#FFF8F2] border border-[#F6821F]/30 rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[#1D1F20]">
                <Sparkles size={16} className="text-[#F6821F]" />
                <span>Pending Invitations ({incomingInvites.length})</span>
              </div>
              <span className="text-[12px] font-medium text-[#C25700]">You were invited to collaborate</span>
            </div>
            <div className="space-y-2">
              {incomingInvites.map((inv) => (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#E5E7EB] rounded-lg px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-[#FFF4ED] text-[#C25700] font-semibold text-[12px] flex items-center justify-center">
                      {getInitials(inv.team?.name)}
                    </div>
                    <div>
                      <div className="text-[13.5px] font-semibold text-[#1D1F20]">{inv.team?.name}</div>
                      <div className="text-[12px] text-[#6B7280] flex items-center gap-1.5 mt-0.5">
                        Invited as <RoleBadge role={inv.role} />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAcceptInvite(inv)}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#16A34A] hover:bg-[#15803D] text-white text-[12.5px] font-medium transition-colors"
                    >
                      <UserCheck size={13} />
                      <span>Accept</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRejectInvite(inv)}
                      className="cf-btn-secondary cf-btn-sm border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]"
                    >
                      <UserX size={13} />
                      <span>Decline</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <StatCardSkeleton />
              <StatCardSkeleton />
              <StatCardSkeleton />
            </div>
            <TableSkeleton rows={5} cols={4} />
          </div>
        ) : currentTab === 'members' ? (
          <>
            {/* 3-Column Summary Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <StatCard label="Total Members" value={members.length} />
              <StatCard label="Active API Keys" value={apiKeys.length} />
              <StatCard label="Your Role" value={titleCaseRole(currentMember?.role || 'MEMBER')} />
            </div>

            {/* Full-Width Members Table Card */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-[15px] font-semibold text-[#1D1F20]">Members</h2>
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-60">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                    <input
                      type="text"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="Search members..."
                      className="cf-input h-8 pl-9 pr-3 text-[13px]"
                    />
                  </div>
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="cf-select h-8 w-auto min-w-[116px] text-[12.5px]"
                  >
                    <option value="ALL">All Roles</option>
                    <option value="OWNER">Owner</option>
                    <option value="ADMIN">Admin</option>
                    <option value="DEVELOPER">Developer</option>
                    <option value="VIEWER">Viewer</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="cf-table">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Role</th>
                      <th>Joined</th>
                      <th>Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMembers.map((member) => {
                      const isSelf = member.userId === user?.id || member.user?.email === user?.email;
                      const avatarCls = AVATAR_CLASSES[member.role] || AVATAR_CLASSES.DEVELOPER;
                      return (
                        <tr key={member.id} className="hover:bg-[#FAFBFB] transition-colors">
                          <td>
                            <div className="flex items-center gap-3">
                              <div className={`w-9 h-9 rounded-full flex items-center justify-center text-[12px] font-semibold shrink-0 ${avatarCls}`}>
                                {getInitials(member.user?.name, member.user?.email)}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[13.5px] font-semibold text-[#1D1F20] truncate">
                                    {member.user?.name || 'Unnamed User'}
                                  </span>
                                  {isSelf && (
                                    <span className="text-[11px] font-medium text-[#C25700]">(You)</span>
                                  )}
                                </div>
                                <div className="text-[12px] text-[#6B7280] truncate">{member.user?.email}</div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <RoleBadge role={member.role} />
                          </td>
                          <td className="text-[#374151] whitespace-nowrap">
                            {formatJoinedDate(member.createdAt || member.joinedAt)}
                          </td>
                          <td>
                            <StatusBadge tone="green">Active</StatusBadge>
                          </td>
                          <td className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {isOwnerOrAdmin && !isSelf && member.role !== 'OWNER' ? (
                                <select
                                  value={member.role}
                                  onChange={(e) => handleUpdateRole(member.userId, e.target.value)}
                                  className="cf-select h-8 w-auto min-w-[108px] text-[12.5px] font-medium"
                                >
                                  <option value="ADMIN">Admin</option>
                                  <option value="DEVELOPER">Developer</option>
                                  <option value="VIEWER">Viewer</option>
                                </select>
                              ) : (
                                <span className="inline-flex items-center h-8 px-3 rounded-md border border-[#E5E7EB] bg-[#FAFBFB] text-[12.5px] font-medium text-[#4B5563]">
                                  {titleCaseRole(member.role)}
                                </span>
                              )}

                              {isOwnerOrAdmin && !isSelf && member.role !== 'OWNER' && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMember(member)}
                                  title="Remove member"
                                  className="w-8 h-8 rounded-md inline-flex items-center justify-center text-[#6B7280] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}

                              {isSelf && member.role !== 'OWNER' && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMember(member)}
                                  className="cf-btn-secondary cf-btn-sm border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]"
                                >
                                  Leave
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredMembers.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-[13px] text-[#6B7280]">
                          No members match your filter criteria.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Outgoing Pending Invitations */}
            {invites.length > 0 && (
              <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between">
                  <h3 className="text-[15px] font-semibold text-[#1D1F20]">
                    Pending Outgoing Invitations <span className="text-[#6B7280] font-normal">({invites.length})</span>
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="cf-table">
                    <thead>
                      <tr>
                        <th>Email</th>
                        <th>Role</th>
                        <th>Status</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invites.map((invite) => (
                        <tr key={invite.id}>
                          <td>
                            <div className="flex items-center gap-2.5 text-[#1D1F20] font-medium">
                              <Mail size={14} className="text-[#6B7280]" />
                              <span>{invite.email}</span>
                            </div>
                          </td>
                          <td><RoleBadge role={invite.role} /></td>
                          <td>
                            <StatusBadge tone="yellow">Pending</StatusBadge>
                          </td>
                          <td className="text-right">
                            {isOwnerOrAdmin && (
                              <button
                                type="button"
                                onClick={() => handleCancelInvite(invite.id)}
                                className="cf-btn-secondary cf-btn-sm border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]"
                              >
                                Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Recent Audit Activity Card (Human-Readable, Zero Raw JSON) */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between">
                <h3 className="text-[15px] font-semibold text-[#1D1F20]">Recent Audit Activity</h3>
                <button
                  type="button"
                  onClick={() => setCurrentTab('audit')}
                  className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#0051C3] hover:underline"
                >
                  <span>View all logs</span>
                  <ArrowRight size={14} />
                </button>
              </div>

              {auditLogs.length === 0 ? (
                <div className="py-10 px-5 text-center text-[13px] text-[#6B7280]">
                  No actions logged yet.
                </div>
              ) : (
                <div className="divide-y divide-[#F3F4F6]">
                  {auditLogs.slice(0, 5).map((log) => (
                    <div
                      key={log.id}
                      className="px-5 py-3.5 grid grid-cols-1 sm:grid-cols-[190px_180px_1fr_auto] items-center gap-2 sm:gap-4 text-[13px] hover:bg-[#FAFBFB] transition-colors"
                    >
                      <div>
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#F3F4F6] text-[#374151] tracking-wide whitespace-nowrap">
                          {formatActionLabel(log.action)}
                        </span>
                      </div>
                      <div className="font-medium text-[#1D1F20] truncate">
                        {log.user?.name || 'System'}
                      </div>
                      <div className="text-[#4B5563] truncate">
                        {formatAuditDetails(log.details)}
                      </div>
                      <div className="text-[12.5px] text-[#6B7280] whitespace-nowrap sm:text-right tabular-nums">
                        {formatRelativeTime(log.createdAt)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : currentTab === 'keys' ? (
          /* API KEYS SUB-TAB */
          <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
            <div className="px-5 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold text-[#1D1F20]">Team API Keys (REST &amp; Edge)</h2>
                <p className="text-[12.5px] text-[#6B7280] mt-0.5">
                  Shared workspace keys used for Storage REST API and Edge Function invocations.
                </p>
              </div>
              {isOwnerOrAdmin && (
                <button
                  type="button"
                  onClick={handleRotateApiKeys}
                  disabled={rotatingKeys}
                  className="cf-btn-secondary cf-btn-sm border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2] whitespace-nowrap"
                >
                  <RefreshCw size={13} className={rotatingKeys ? 'animate-spin' : ''} />
                  <span>{rotatingKeys ? 'Rotating...' : 'Rotate API Keys'}</span>
                </button>
              )}
            </div>

            {freshRawKeys && (
              <div className="m-5 p-4 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] space-y-2.5">
                <div className="text-[12.5px] font-semibold text-[#B45309]">
                  New raw API keys generated — copy them now; only SHA-256 fingerprints are shown after reload.
                </div>
                {freshRawKeys.map((k: any) => (
                  <div
                    key={k.role}
                    className="flex items-center gap-2.5 bg-white border border-[#E5E7EB] rounded-md px-3 py-2"
                  >
                    <RoleBadge role={k.role} />
                    <code className="flex-1 text-[12px] font-mono text-[#1D1F20] truncate select-all">
                      {k.key}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopyText(k.key, `raw-${k.role}`)}
                      className="text-[#6B7280] hover:text-[#1D1F20] shrink-0"
                      title="Copy raw API key"
                    >
                      {copiedId === `raw-${k.role}` ? <Check size={14} className="text-[#16A34A]" /> : <Copy size={14} />}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {apiKeys.length === 0 ? (
              <div className="py-12 px-5 text-center text-[13px] text-[#6B7280]">
                No API key records visible for your role.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="cf-table">
                  <thead>
                    <tr>
                      <th>Key Name</th>
                      <th>Scope</th>
                      <th>Fingerprint</th>
                      <th className="text-right">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {apiKeys.map((k: any) => (
                      <tr key={k.id || k.role}>
                        <td>
                          <div className="flex items-center gap-2.5 font-semibold text-[#1D1F20]">
                            <div className="w-7 h-7 rounded-md bg-[#FFF4ED] border border-[#F6821F]/20 flex items-center justify-center shrink-0">
                              <Key size={13} className="text-[#F6821F]" />
                            </div>
                            <span>{k.name}</span>
                          </div>
                        </td>
                        <td><RoleBadge role={k.role} /></td>
                        <td>
                          <code className="cf-code text-[12px]">
                            {typeof k.key === 'string' ? `sha256:${k.key.substring(0, 18)}...` : 'Stored'}
                          </code>
                        </td>
                        <td className="text-right text-[#6B7280] whitespace-nowrap">
                          {k.createdAt ? formatJoinedDate(k.createdAt) : 'Active'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          /* AUDIT LOG SUB-TAB */
          <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
            <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-[#1D1F20]">
                Workspace Audit Log <span className="text-[#6B7280] font-normal">({filteredAudit.length})</span>
              </h2>
              <div className="relative w-full sm:w-64">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                <input
                  type="text"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter audit events..."
                  className="cf-input h-8 pl-9 pr-3 text-[13px]"
                />
              </div>
            </div>

            {filteredAudit.length === 0 ? (
              <div className="py-12 px-5 text-center text-[13px] text-[#6B7280]">
                {auditSearch.trim() ? `No audit events match "${auditSearch}".` : 'No actions logged yet.'}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="cf-table">
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Actor</th>
                      <th>Details</th>
                      <th className="text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAudit.map((log) => (
                      <tr key={log.id} className="hover:bg-[#FAFBFB] transition-colors">
                        <td>
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#F3F4F6] text-[#374151] tracking-wide whitespace-nowrap">
                            {formatActionLabel(log.action)}
                          </span>
                        </td>
                        <td className="font-medium text-[#1D1F20] whitespace-nowrap">
                          {log.user?.name || 'System'}
                        </td>
                        <td className="text-[#4B5563]">
                          {formatAuditDetails(log.details)}
                        </td>
                        <td className="text-right text-[#6B7280] whitespace-nowrap tabular-nums">
                          {formatRelativeTime(log.createdAt)}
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

      {/* Invite Member Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 max-w-md w-full shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#FFF4ED] border border-[#F6821F]/20 flex items-center justify-center shrink-0">
                  <UserPlus size={15} className="text-[#F6821F]" />
                </div>
                <div>
                  <h3 className="text-[16px] font-semibold text-[#1D1F20]">Invite Team Member</h3>
                  <p className="text-[12.5px] text-[#6B7280]">Grant access to {activeTeam?.name || 'this workspace'}.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="text-[#6B7280] hover:text-[#1D1F20] p-1"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSendInvite} className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@company.com"
                  className="cf-input h-9 px-3 text-[13px]"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">
                  Role
                </label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as 'ADMIN' | 'DEVELOPER' | 'VIEWER')}
                  className="cf-select h-9 text-[13px]"
                >
                  <option value="DEVELOPER">Developer (Deploy &amp; Manage Projects)</option>
                  <option value="ADMIN">Administrator (Full Team Access)</option>
                  <option value="VIEWER">Viewer (Read Only)</option>
                </select>
              </div>

              <div className="p-3.5 rounded-lg bg-[#FAFBFB] border border-[#E5E7EB] space-y-2">
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">Role Permissions</div>
                {[
                  { role: 'Admin', desc: 'Manage projects, databases, and members' },
                  { role: 'Developer', desc: 'Deploy code, query DB, and upload assets' },
                  { role: 'Viewer', desc: 'Read-only dashboard access' },
                ].map((item) => (
                  <div key={item.role} className="flex items-start gap-2 text-[12px] text-[#4B5563]">
                    <Shield size={12} className="text-[#9CA3AF] mt-0.5 shrink-0" />
                    <span><strong className="text-[#1D1F20]">{item.role}</strong> — {item.desc}</span>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={() => setInviteOpen(false)} className="cf-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={inviting || !isOwnerOrAdmin} className="cf-btn-primary">
                  {inviting ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                  <span>{inviting ? 'Sending...' : 'Send Invitation'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Team Modal */}
      {createTeamOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 max-w-md w-full shadow-xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[16px] font-semibold text-[#1D1F20]">Create New Team</h3>
                <p className="text-[13px] text-[#6B7280] mt-0.5">
                  Create a separate workspace with dedicated members and resources.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreateTeamOpen(false)}
                className="text-[#6B7280] hover:text-[#1D1F20] p-1"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreateTeam} className="space-y-4">
              <div>
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] block mb-1.5">
                  Team Name
                </label>
                <input
                  type="text"
                  required
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="Acme Engineering"
                  className="cf-input h-9 px-3 text-[13px]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateTeamOpen(false)} className="cf-btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={creatingTeam} className="cf-btn-primary">
                  {creatingTeam ? 'Creating...' : 'Create Team'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
