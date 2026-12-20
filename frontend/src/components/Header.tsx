'use client';

import React, { useState, useEffect, useMemo } from 'react';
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
  Building2,
  Sparkles,
  Search,
  Settings,
  Database,
  HardDrive,
  Zap,
  Mail,
  Users,
  CreditCard,
  Archive,
  X,
  ArrowRight,
} from 'lucide-react';
import { apiRequest, getDomainUrl } from '@/lib/api';

interface HeaderProps {
  onOpenMobileMenu?: () => void;
}

const TAB_LABELS: Record<string, string> = {
  projects: 'Projects',
  databases: 'Databases',
  'edge-functions': 'Edge Functions',
  storage: 'Object Storage',
  mail: 'Mail Service',
  teams: 'Team & Members',
  billing: 'Billing & Usage',
  backups: 'Backups & Recovery',
  settings: 'Settings',
  admin: 'System Admin',
};

const QUICK_NAV = [
  { id: 'projects', label: 'Projects', group: 'Compute & Workers', icon: Layers },
  { id: 'edge-functions', label: 'Edge Functions', group: 'Compute & Workers', icon: Zap },
  { id: 'databases', label: 'Databases', group: 'Data & Storage', icon: Database },
  { id: 'storage', label: 'Object Storage', group: 'Data & Storage', icon: HardDrive },
  { id: 'backups', label: 'Backups & Recovery', group: 'Data & Storage', icon: Archive },
  { id: 'mail', label: 'Mail Service', group: 'Network & Mail', icon: Mail },
  { id: 'teams', label: 'Team & Members', group: 'Manage Account', icon: Users },
  { id: 'billing', label: 'Billing & Usage', group: 'Manage Account', icon: CreditCard },
  { id: 'settings', label: 'Settings', group: 'Manage Account', icon: Settings },
];

export default function Header({ onOpenMobileMenu }: HeaderProps) {
  const {
    user,
    teams,
    activeTeam,
    setActiveTeam,
    activeTab,
    setActiveTab,
    selectedProjectId,
    setSelectedProjectId,
    projectsCache,
    databasesCache,
    edgeFunctionsCache,
    logout,
  } = useAppStore();

  const [teamMenuOpen, setTeamMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [newTeamOpen, setNewTeamOpen] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [creating, setCreating] = useState(false);

  // Cmd+K / Ctrl+K shortcut for global search palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setTeamMenuOpen(false);
        setUserMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectedProjectName = useMemo(() => {
    if (!selectedProjectId || !projectsCache) return null;
    const found = projectsCache.find((p: any) => p.id === selectedProjectId);
    return found?.name || null;
  }, [selectedProjectId, projectsCache]);

  const isAdminWorkspace =
    activeTab === 'admin' ||
    (typeof window !== 'undefined' && window.location.hostname.startsWith('admin.'));

  const handleSwitchWorkspace = () => {
    if (typeof window !== 'undefined') {
      const isLocalhost = window.location.hostname.includes('localhost');
      if (isLocalhost) {
        setSelectedProjectId(null);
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

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const pages = QUICK_NAV.concat(
      user?.role === 'ADMIN'
        ? [{ id: 'admin', label: 'System Admin', group: 'Platform', icon: Shield }]
        : []
    ).filter((item) => !q || item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q));

    const projects = (projectsCache || []).filter(
      (p: any) => !q || p.name?.toLowerCase().includes(q)
    );
    const dbs = (databasesCache || []).filter(
      (d: any) => !q || d.name?.toLowerCase().includes(q)
    );
    const fns = (edgeFunctionsCache || []).filter(
      (f: any) => !q || f.name?.toLowerCase().includes(q)
    );
    return { pages, projects: projects.slice(0, 5), dbs: dbs.slice(0, 4), fns: fns.slice(0, 4) };
  }, [searchQuery, projectsCache, databasesCache, edgeFunctionsCache, user?.role]);

  const userInitial = (user?.name || user?.email || 'U').charAt(0).toUpperCase();

  return (
    <>
      <header className="h-14 bg-white border-b border-[#E5E7EB] flex items-center justify-between px-3 sm:px-5 shrink-0 sticky top-0 z-40">
        {/* Mobile Header Layout (matches mobile mockup: hamburger | logo centered | avatar) */}
        <div className="flex md:hidden items-center justify-between w-full">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="w-9 h-9 rounded-md hover:bg-[#F3F4F6] flex items-center justify-center text-[#374151] shrink-0"
            aria-label="Open navigation menu"
          >
            <Menu size={20} />
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedProjectId(null);
              setActiveTab('projects');
            }}
            className="flex items-center gap-2"
          >
            <img
              src="/logo-transparent-512x512.png"
              alt="KH Cloud"
              className="w-7 h-7 object-contain"
            />
            <span className="text-[15px] font-semibold text-[#1D1F20] tracking-tight">
              KH Cloud
            </span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className="relative w-8 h-8 rounded-full bg-[#FFF4ED] border border-[#F6821F]/30 text-[#C25700] text-xs font-semibold flex items-center justify-center shrink-0"
              aria-label="Account menu"
            >
              {userInitial}
              <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-[#16A34A] ring-2 ring-white" />
            </button>
          </div>
        </div>

        {/* Desktop Header Layout (matches Cloudflare mockup) */}
        <div className="hidden md:flex items-center gap-3 min-w-0">
          {/* Brand */}
          <button
            type="button"
            onClick={() => {
              setSelectedProjectId(null);
              setActiveTab('projects');
            }}
            className="flex items-center gap-2 shrink-0 pr-1"
          >
            <img
              src="/logo-transparent-512x512.png"
              alt="KH Cloud"
              className="w-7 h-7 object-contain shrink-0"
            />
            <span className="text-[15px] font-bold text-[#1D1F20] tracking-tight">
              KH Cloud
            </span>
          </button>

          <div className="w-px h-5 bg-[#E5E7EB] shrink-0" />

          {/* Account / Team Switcher */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setTeamMenuOpen(!teamMenuOpen)}
              className="flex items-center gap-2 h-8 px-2.5 rounded-md bg-white hover:bg-[#F9FAFB] border border-[#E5E7EB] hover:border-[#D1D5DB] text-[#1D1F20] text-[12.5px] font-medium transition-colors"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] shrink-0" />
              <span className="max-w-[150px] truncate">
                {activeTeam?.name || 'Select account'}
              </span>
              <ChevronDown size={13} className="text-[#6B7280] shrink-0" />
            </button>

            {teamMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setTeamMenuOpen(false)} />
                <div className="absolute top-10 left-0 z-20 w-64 bg-white border border-[#E5E7EB] rounded-lg p-1.5 shadow-lg">
                  <div className="px-2.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Accounts &amp; Teams
                  </div>
                  <div className="max-h-64 overflow-y-auto space-y-0.5">
                    {teams.map((t) => {
                      const active = activeTeam?.id === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setActiveTeam(t);
                            setTeamMenuOpen(false);
                          }}
                          className={`flex items-center justify-between gap-2 w-full px-2.5 py-2 rounded-md text-[13px] font-medium text-left transition-colors ${
                            active
                              ? 'bg-[#FFF4ED] text-[#C25700]'
                              : 'text-[#1D1F20] hover:bg-[#F9FAFB]'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <Building2
                              size={13}
                              className={active ? 'text-[#F6821F] shrink-0' : 'text-[#6B7280] shrink-0'}
                            />
                            <span className="truncate">{t.name}</span>
                          </span>
                          {active && <Check size={13} className="text-[#F6821F] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <div className="h-px bg-[#E5E7EB] my-1.5" />
                  <button
                    type="button"
                    onClick={() => {
                      setNewTeamOpen(true);
                      setTeamMenuOpen(false);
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

          {/* Slash Breadcrumb (exact Cloudflare style: Team / Section / Resource) */}
          <nav className="hidden lg:flex items-center gap-2 text-[12.5px] text-[#6B7280] min-w-0 pl-1">
            <span className="text-[#D1D5DB]">/</span>
            <button
              type="button"
              onClick={() => {
                if (activeTab === 'projects' && selectedProjectId) {
                  setSelectedProjectId(null);
                  if (typeof window !== 'undefined') {
                    window.history.pushState({}, '', window.location.pathname);
                  }
                }
              }}
              className={`truncate transition-colors ${
                selectedProjectId && activeTab === 'projects'
                  ? 'hover:text-[#1D1F20] text-[#6B7280]'
                  : 'text-[#1D1F20] font-medium cursor-default'
              }`}
            >
              {TAB_LABELS[activeTab] || 'Projects'}
            </button>
            {activeTab === 'projects' && selectedProjectId && (
              <>
                <span className="text-[#D1D5DB]">/</span>
                <span className="text-[#1D1F20] font-semibold truncate max-w-[180px]">
                  {selectedProjectName || selectedProjectId.slice(0, 10)}
                </span>
              </>
            )}
          </nav>
        </div>

        {/* Desktop Right Utility Group */}
        <div className="hidden md:flex items-center gap-2.5 shrink-0">
          {/* Quick Search Trigger (⌘K) */}
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSearchOpen(true);
            }}
            className="flex items-center gap-2 h-8 w-44 lg:w-56 px-2.5 rounded-md bg-[#F9FAFB] hover:bg-[#F3F4F6] border border-[#E5E7EB] text-[#6B7280] text-xs transition-colors"
          >
            <Search size={13} className="text-[#9CA3AF] shrink-0" />
            <span className="flex-1 text-left truncate">Search...</span>
            <kbd className="text-[10px] font-mono text-[#6B7280] bg-white border border-[#E5E7EB] rounded px-1 py-0.5 leading-none">
              ⌘K
            </kbd>
          </button>

          {/* AI Assistant Trigger */}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('kh-ai-open'))}
            title="Open AI Deploy Assistant"
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md bg-white hover:bg-[#FFF4ED] border border-[#E5E7EB] hover:border-[#F6821F]/40 text-[#374151] hover:text-[#C25700] text-xs font-medium transition-colors"
          >
            <Sparkles size={13} className="text-[#F6821F]" />
            <span className="hidden xl:inline">AI</span>
          </button>

          {user?.role === 'ADMIN' && (
            <button
              type="button"
              onClick={handleSwitchWorkspace}
              title={isAdminWorkspace ? 'Switch to Cloud Console' : 'Switch to System Admin'}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md bg-[#FFF4ED] hover:bg-[#FFE8D6] border border-[#F6821F]/30 text-[#C25700] text-xs font-semibold transition-colors"
            >
              {isAdminWorkspace ? <Layers size={13} /> : <Shield size={13} />}
              <span className="hidden lg:inline">{isAdminWorkspace ? 'Console' : 'Admin'}</span>
            </button>
          )}

          {/* User Avatar Dropdown */}
          {user && (
            <div className="relative pl-1">
              <button
                type="button"
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className="flex items-center gap-1.5 rounded-full hover:ring-2 hover:ring-[#E5E7EB] transition-all"
                aria-label="User menu"
              >
                <div className="relative w-8 h-8 rounded-full bg-[#FFF4ED] border border-[#F6821F]/30 text-[#C25700] text-xs font-semibold flex items-center justify-center shrink-0">
                  {userInitial}
                  <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-[#16A34A] ring-2 ring-white" />
                </div>
                <ChevronDown size={12} className="text-[#6B7280] hidden lg:block" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* User Dropdown Menu (shared desktop + mobile) */}
      {userMenuOpen && user && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
          <div className="fixed top-14 right-3 sm:right-5 mt-1.5 z-50 w-60 bg-white border border-[#E5E7EB] rounded-lg p-1.5 shadow-lg">
            <div className="px-2.5 py-2 border-b border-[#E5E7EB] mb-1">
              <div className="text-[13px] font-semibold text-[#1D1F20] truncate">{user.name}</div>
              <div className="text-xs text-[#6B7280] truncate">{user.email}</div>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedProjectId(null);
                setActiveTab('settings');
                setUserMenuOpen(false);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-[13px] text-[#374151] hover:bg-[#F9FAFB] transition-colors"
            >
              <Settings size={14} className="text-[#6B7280]" />
              <span>Account Settings</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUserMenuOpen(false);
                window.dispatchEvent(new CustomEvent('kh-ai-open'));
              }}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-[13px] text-[#374151] hover:bg-[#F9FAFB] transition-colors"
            >
              <Sparkles size={14} className="text-[#F6821F]" />
              <span>AI Deploy Assistant</span>
            </button>
            <div className="h-px bg-[#E5E7EB] my-1" />
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-[13px] text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
            >
              <LogOut size={14} />
              <span>Sign out</span>
            </button>
          </div>
        </>
      )}

      {/* Command Palette Search Modal (⌘K) */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-900/35 backdrop-blur-[1px]"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white border border-[#E5E7EB] rounded-xl shadow-2xl overflow-hidden animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 h-12 border-b border-[#E5E7EB]">
              <Search size={15} className="text-[#6B7280] shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Jump to a service, project, database, or worker..."
                className="flex-1 bg-transparent border-none outline-none text-[13.5px] text-[#1D1F20] placeholder-[#9CA3AF]"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="text-[#6B7280] hover:text-[#1D1F20] p-1"
                aria-label="Close search"
              >
                <X size={15} />
              </button>
            </div>

            <div className="max-h-[360px] overflow-y-auto p-2 space-y-3">
              {searchResults.projects.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Projects
                  </div>
                  {searchResults.projects.map((p: any) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setActiveTab('projects');
                        setSelectedProjectId(p.id);
                        if (typeof window !== 'undefined') {
                          window.history.pushState({}, '', `${window.location.pathname}?project=${p.id}`);
                        }
                        setSearchOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-md hover:bg-[#F9FAFB] text-[13px] text-[#1D1F20]"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Layers size={14} className="text-[#F6821F]" />
                        <span className="font-medium truncate">{p.name}</span>
                      </span>
                      <ArrowRight size={13} className="text-[#9CA3AF]" />
                    </button>
                  ))}
                </div>
              )}

              {searchResults.dbs.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Databases
                  </div>
                  {searchResults.dbs.map((d: any) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setSelectedProjectId(null);
                        setActiveTab('databases');
                        setSearchOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-md hover:bg-[#F9FAFB] text-[13px] text-[#1D1F20]"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Database size={14} className="text-[#6B7280]" />
                        <span className="font-medium truncate">{d.name}</span>
                        <span className="text-[10.5px] font-mono text-[#6B7280]">{d.type}</span>
                      </span>
                      <ArrowRight size={13} className="text-[#9CA3AF]" />
                    </button>
                  ))}
                </div>
              )}

              {searchResults.fns.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Edge Functions
                  </div>
                  {searchResults.fns.map((f: any) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setSelectedProjectId(null);
                        setActiveTab('edge-functions');
                        setSearchOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-md hover:bg-[#F9FAFB] text-[13px] text-[#1D1F20]"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Zap size={14} className="text-[#F6821F]" />
                        <span className="font-medium truncate">{f.name}</span>
                      </span>
                      <ArrowRight size={13} className="text-[#9CA3AF]" />
                    </button>
                  ))}
                </div>
              )}

              {searchResults.pages.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">
                    Navigation
                  </div>
                  {searchResults.pages.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSelectedProjectId(null);
                          setActiveTab(item.id);
                          setSearchOpen(false);
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-2 rounded-md hover:bg-[#F9FAFB] text-[13px] text-[#1D1F20]"
                      >
                        <span className="flex items-center gap-2">
                          <Icon size={14} className="text-[#6B7280]" />
                          <span className="font-medium">{item.label}</span>
                        </span>
                        <span className="text-[11px] text-[#9CA3AF]">{item.group}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  window.dispatchEvent(new CustomEvent('kh-ai-open', { detail: { prompt: searchQuery } }));
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2.5 rounded-md bg-[#FFF4ED] hover:bg-[#FFE8D6] text-[#C25700] text-[13px] font-medium transition-colors"
              >
                <Sparkles size={14} className="text-[#F6821F]" />
                <span>Ask AI Assistant{searchQuery ? `: "${searchQuery}"` : ''}</span>
              </button>
            </div>
          </div>
        </div>
      )}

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
