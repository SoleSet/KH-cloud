'use client';

import React, { useState } from 'react';
import { useAppStore } from '@/lib/store';
import {
  LogOut,
  ChevronDown,
  Plus,
  Check,
  Loader2,
  Shield,
  Layers,
  Menu,
  ChevronRight,
  Building2,
  Sparkles,
} from 'lucide-react';
import { apiRequest, getDomainUrl } from '@/lib/api';

interface HeaderProps {
  onOpenMobileMenu?: () => void;
}

const TAB_LABELS: Record<string, string> = {
  projects: 'Projects',
  databases: 'Databases',
  'edge-functions': 'Edge Functions',
  storage: 'Storage',
  mail: 'Mail Service',
  teams: 'Team & Members',
  billing: 'Billing & Usage',
  backups: 'Backups & Recovery',
  settings: 'Settings',
  admin: 'Admin',
};

export default function Header({ onOpenMobileMenu }: HeaderProps) {
  const { user, teams, activeTeam, setActiveTeam, activeTab, setActiveTab, selectedProjectId, logout } =
    useAppStore();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [newTeamOpen, setNewTeamOpen] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [creating, setCreating] = useState(false);

  const isAdminWorkspace =
    activeTab === 'admin' ||
    (typeof window !== 'undefined' && window.location.hostname.startsWith('admin.'));

  const handleSwitchWorkspace = () => {
    if (typeof window !== 'undefined') {
      const isLocalhost = window.location.hostname.includes('localhost');
      if (isLocalhost) {
        setActiveTab(isAdminWorkspace ? 'projects' : 'admin');
      } else {
        window.location.href = isAdminWorkspace ? getDomainUrl('cloud') : getDomainUrl('admin');
      }
    }
  };

  const handleLogout = () => {
    localStorage.setItem('logout_initiated', 'true');
    localStorage.removeItem('kh-cloud-session');
    logout();
    if (typeof window !== 'undefined' && !window.location.hostname.includes('localhost')) {
      window.location.href = `${getDomainUrl('auth')}?logout=true`;
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim() || !user) return;
    setCreating(true);
    try {
      const team = await apiRequest('/teams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newTeamName, ownerUserId: user.id }),
      });
      const updatedTeams = [...teams, team];
      useAppStore.setState({ teams: updatedTeams, activeTeam: team });
      setNewTeamName('');
      setNewTeamOpen(false);
    } catch (err) {
      console.error('Failed to create team:', err);
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <header className="h-14 bg-white border-b border-[#E2E5E9] flex items-center justify-between px-3 sm:px-5 shrink-0 sticky top-0 z-40">
        {/* Left: Mobile Menu + Brand + Team Switcher + Breadcrumb */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="md:hidden w-9 h-9 rounded-md border border-[#E2E5E9] bg-white hover:bg-[#F7F8FA] flex items-center justify-center text-[#4A5568] shrink-0"
            aria-label="Open navigation menu"
          >
            <Menu size={18} />
          </button>

          {/* Brand */}
          <div className="flex items-center gap-2 shrink-0">
            <img
              src="/logo-transparent-512x512.png"
              alt="KH Cloud"
              className="w-7 h-7 object-contain shrink-0"
            />
            <span className="text-sm font-semibold text-[#1D1F20] tracking-tight hidden sm:block">
              KH Cloud
            </span>
          </div>

          <div className="w-px h-5 bg-[#E2E5E9] hidden sm:block shrink-0" />

          {/* Account / Team Switcher */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setDropdownOpen(!dropdownOpen)}
              className="flex items-center gap-2 h-8 px-2.5 rounded-md bg-[#F7F8FA] hover:bg-[#F1F3F5] border border-[#E2E5E9] text-[#1D1F20] text-[13px] font-medium transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-[#16A34A] shrink-0" />
              <span className="max-w-[110px] sm:max-w-[160px] truncate">
                {activeTeam?.name || 'Select account'}
              </span>
              <ChevronDown size={13} className="text-[#6B7280] shrink-0" />
            </button>

            {dropdownOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setDropdownOpen(false)} />
                <div className="absolute top-10 left-0 z-20 w-60 bg-white border border-[#E2E5E9] rounded-lg p-1.5 shadow-lg">
                  <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Accounts & Teams
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {teams.map((t) => {
                      const active = activeTeam?.id === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setActiveTeam(t);
                            setDropdownOpen(false);
                          }}
                          className={`flex items-center justify-between gap-2 w-full px-2.5 py-2 rounded-md text-[13px] font-medium text-left transition-colors ${
                            active
                              ? 'bg-[#FFF4ED] text-[#C25700]'
                              : 'text-[#1D1F20] hover:bg-[#F7F8FA]'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <Building2 size={13} className={active ? 'text-[#F6821F]' : 'text-[#6B7280]'} />
                            <span className="truncate">{t.name}</span>
                          </span>
                          {active && <Check size={13} className="text-[#F6821F] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <div className="h-px bg-[#E2E5E9] my-1.5" />
                  <button
                    type="button"
                    onClick={() => {
                      setNewTeamOpen(true);
                      setDropdownOpen(false);
                    }}
                    className="flex items-center gap-2 w-full px-2.5 py-2 rounded-md text-[13px] font-medium text-[#0051C3] hover:bg-[#EFF6FF] transition-colors"
                  >
                    <Plus size={14} />
                    <span>Create account</span>
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Breadcrumb Context (Desktop) */}
          <div className="hidden lg:flex items-center gap-1.5 text-[13px] text-[#6B7280] min-w-0">
            <ChevronRight size={14} className="text-[#9CA3AF] shrink-0" />
            <span className="font-medium text-[#1D1F20] truncate">
              {TAB_LABELS[activeTab] || 'Projects'}
            </span>
            {activeTab === 'projects' && selectedProjectId && (
              <>
                <ChevronRight size={14} className="text-[#9CA3AF] shrink-0" />
                <span className="font-mono text-xs text-[#4A5568] bg-[#F1F3F5] px-2 py-0.5 rounded border border-[#E2E5E9] truncate max-w-[160px]">
                  {selectedProjectId}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right: AI trigger + Admin switch + User + Logout */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('kh-ai-open'))}
            title="Open AI Deploy Assistant"
            className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md bg-white hover:bg-[#FFF4ED] border border-[#E2E5E9] hover:border-[#F6821F]/40 text-[#4A5568] hover:text-[#C25700] text-xs font-medium transition-colors"
          >
            <Sparkles size={13} className="text-[#F6821F]" />
            <span className="hidden lg:inline">AI Assistant</span>
          </button>

          {user?.role === 'ADMIN' && (
            <button
              type="button"
              onClick={handleSwitchWorkspace}
              title={isAdminWorkspace ? 'Switch to Cloud Dashboard' : 'Switch to System Admin'}
              className="flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-md bg-[#FFF4ED] hover:bg-[#FFE8D6] border border-[#F6821F]/30 text-[#C25700] text-xs font-semibold transition-colors"
            >
              {isAdminWorkspace ? <Layers size={13} /> : <Shield size={13} />}
              <span className="hidden sm:inline">{isAdminWorkspace ? 'Console' : 'Admin'}</span>
            </button>
          )}

          {user && (
            <div className="hidden md:flex items-center gap-2.5 pl-2 border-l border-[#E2E5E9]">
              <div className="flex flex-col items-end leading-tight">
                <span className="text-[12.5px] font-medium text-[#1D1F20]">{user.name}</span>
                <span className="text-[11px] text-[#6B7280]">{user.email}</span>
              </div>
              <div className="relative w-8 h-8 rounded-full bg-[#FFF4ED] border border-[#F6821F]/30 text-[#C25700] text-xs font-semibold flex items-center justify-center shrink-0">
                {(user.name || user.email || 'U').charAt(0).toUpperCase()}
                <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-[#16A34A] ring-2 ring-white" />
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="w-8 h-8 rounded-md bg-white hover:bg-[#FEF2F2] border border-[#E2E5E9] hover:border-[#FECACA] flex items-center justify-center text-[#6B7280] hover:text-[#DC2626] transition-colors"
          >
            <LogOut size={14} />
          </button>
        </div>
      </header>

      {/* New Team Modal */}
      {newTeamOpen && (
        <div className="cf-modal-backdrop" onClick={() => setNewTeamOpen(false)}>
          <div className="cf-modal animate-scale-in" onClick={(e) => e.stopPropagation()}>
            <div className="mb-5">
              <h3 className="text-base font-semibold text-[#1D1F20] mb-1">
                Create account workspace
              </h3>
              <p className="text-[13px] text-[#6B7280]">
                Accounts isolate your projects, managed databases, storage buckets, and team members.
              </p>
            </div>

            <form onSubmit={handleCreateTeam}>
              <div className="mb-5">
                <label className="cf-label">Account name</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  placeholder="e.g. Acme Production"
                  className="cf-input"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewTeamOpen(false)}
                  className="cf-btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={creating} className="cf-btn-primary">
                  {creating && <Loader2 size={14} className="animate-spin" />}
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
