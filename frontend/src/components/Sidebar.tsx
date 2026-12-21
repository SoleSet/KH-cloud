'use client';

import React, { useState } from 'react';
import { useAppStore } from '@/lib/store';
import { useTeamRole } from '@/lib/rbac';
import { getDomainUrl } from '@/lib/api';
import {
  Layers,
  Database,
  HardDrive,
  Users,
  CreditCard,
  Shield,
  Zap,
  Settings,
  Archive,
  Mail,
  X,
  Terminal,
  ChevronDown,
  Check,
  Sparkles,
  LogOut,
} from 'lucide-react';

interface NavGroup {
  label: string;
  items: { id: string; label: string; icon: React.ComponentType<{ size?: number; className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Compute & Workers',
    items: [
      { id: 'projects', label: 'Projects', icon: Layers },
      { id: 'edge-functions', label: 'Edge Functions', icon: Zap },
    ],
  },
  {
    label: 'Data & Storage',
    items: [
      { id: 'databases', label: 'Databases', icon: Database },
      { id: 'storage', label: 'Object Storage', icon: HardDrive },
      { id: 'backups', label: 'Backups & Recovery', icon: Archive },
    ],
  },
  {
    label: 'Network & Mail',
    items: [{ id: 'mail', label: 'Mail Service', icon: Mail }],
  },
  {
    label: 'Manage Account',
    items: [
      { id: 'teams', label: 'Team & Members', icon: Users },
      { id: 'billing', label: 'Usage & Tiers', icon: CreditCard },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

interface SidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export default function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps) {
  const {
    activeTab,
    setActiveTab,
    selectedProjectId,
    setSelectedProjectId,
    user,
    teams,
    activeTeam,
    setActiveTeam,
    logout,
  } = useAppStore();
  const [mobileTeamOpen, setMobileTeamOpen] = useState(false);
  const { isOwner, isAdmin } = useTeamRole();
  const isTeamAdmin = isOwner || isAdmin;

  // When inside a deployed project on desktop, ProjectsTab renders the Scoped Project Context Rail
  const hideDesktopRail = activeTab === 'projects' && Boolean(selectedProjectId);

  const handleSelect = (tabId: string) => {
    if (tabId !== 'projects') {
      setSelectedProjectId(null);
    }
    setActiveTab(tabId);
    onMobileClose?.();
  };

  const handleLogout = () => {
    onMobileClose?.();
    localStorage.setItem('logout_initiated', 'true');
    localStorage.removeItem('kh-cloud-session');
    logout();
    if (typeof window !== 'undefined' && !window.location.hostname.includes('localhost')) {
      window.location.href = `${getDomainUrl('auth')}?logout=true`;
    }
  };

  const renderNavGroups = () => (
    <div className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
      {NAV_GROUPS.map((group) => (
        <div key={group.label}>
          <div className="px-2.5 mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">
            {group.label}
          </div>
          <nav className="space-y-0.5">
            {group.items
              .filter((item) => item.id !== 'backups' || isTeamAdmin)
              .map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelect(item.id)}
                  className={`cf-nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon
                    size={15}
                    className={isActive ? 'text-[#F6821F] shrink-0' : 'text-[#6B7280] shrink-0'}
                  />
                  <span className="flex-1 truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      ))}

      {user?.role === 'ADMIN' && (
        <div>
          <div className="px-2.5 mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">
            Platform
          </div>
          <nav className="space-y-0.5">
            <button
              type="button"
              onClick={() => handleSelect('admin')}
              className={`cf-nav-item ${activeTab === 'admin' ? 'active' : ''}`}
            >
              <Shield
                size={15}
                className={activeTab === 'admin' ? 'text-[#F6821F] shrink-0' : 'text-[#6B7280] shrink-0'}
              />
              <span className="flex-1 truncate">System Admin</span>
            </button>
          </nav>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Rail (232px matching approved mockups) */}
      {!hideDesktopRail && (
        <aside className="hidden md:flex flex-col w-[232px] shrink-0 bg-white border-r border-[#E5E7EB]">
          {renderNavGroups()}
          <div className="p-3 border-t border-[#E5E7EB]">
            <div className="px-3 py-2 rounded-md bg-[#F9FAFB] border border-[#E5E7EB] flex items-center gap-2.5">
              <div className="w-7 h-7 rounded bg-white border border-[#E5E7EB] flex items-center justify-center text-[#4A5568] shrink-0">
                <Terminal size={13} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#1D1F20] truncate">KH Cloud CLI</div>
                <div className="text-[11px] text-[#6B7280] font-mono">v1.0.4</div>
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* Mobile Slide-Out Drawer (matches mockup_mobile_responsive) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onMobileClose}
          />
          <aside className="relative z-10 w-[285px] max-w-[85vw] bg-white h-full border-r border-[#E5E7EB] flex flex-col shadow-2xl">
            {/* Drawer Header */}
            <div className="h-14 px-4 border-b border-[#E5E7EB] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <img
                  src="/logo-transparent-512x512.png"
                  alt="KH Cloud"
                  className="w-7 h-7 object-contain"
                />
                <span className="text-[15px] font-bold text-[#1D1F20]">KH Cloud</span>
              </div>
              <button
                type="button"
                onClick={onMobileClose}
                className="w-8 h-8 rounded-md hover:bg-[#F3F4F6] flex items-center justify-center text-[#4A5568]"
                aria-label="Close navigation menu"
              >
                <X size={18} />
              </button>
            </div>

            {/* Account / Team Switcher inside mobile drawer (per mobile mockup) */}
            <div className="px-3 py-3 border-b border-[#E5E7EB]">
              <button
                type="button"
                onClick={() => setMobileTeamOpen(!mobileTeamOpen)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-[#F9FAFB] border border-[#E5E7EB] text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-[#16A34A] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-[#1D1F20] truncate">
                      {activeTeam?.name || 'Select account'}
                    </div>
                    <div className="text-[11px] text-[#6B7280]">Workspace Account</div>
                  </div>
                </div>
                <ChevronDown
                  size={14}
                  className={`text-[#6B7280] shrink-0 transition-transform ${mobileTeamOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {mobileTeamOpen && teams.length > 0 && (
                <div className="mt-1.5 space-y-0.5 max-h-40 overflow-y-auto">
                  {teams.map((t) => {
                    const active = activeTeam?.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setActiveTeam(t);
                          setMobileTeamOpen(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium ${
                          active
                            ? 'bg-[#FFF4ED] text-[#C25700]'
                            : 'text-[#374151] hover:bg-[#F9FAFB]'
                        }`}
                      >
                        <span className="truncate">{t.name}</span>
                        {active && <Check size={13} className="text-[#F6821F] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {renderNavGroups()}

            {/* Mobile Drawer Footer (per mobile mockup) */}
            <div className="p-3 border-t border-[#E5E7EB] space-y-1">
              <button
                type="button"
                onClick={() => {
                  onMobileClose?.();
                  window.dispatchEvent(new CustomEvent('kh-ai-open'));
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-medium text-[#374151] hover:bg-[#F9FAFB]"
              >
                <Sparkles size={15} className="text-[#F6821F]" />
                <span>AI Deploy Assistant</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-[13px] font-medium text-[#DC2626] hover:bg-[#FEF2F2]"
              >
                <LogOut size={15} />
                <span>Sign out</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
