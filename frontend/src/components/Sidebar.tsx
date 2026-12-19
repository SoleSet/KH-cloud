'use client';

import React from 'react';
import { useAppStore } from '@/lib/store';
import {
  Layers,
  Database,
  HardDrive,
  Users,
  CreditCard,
  Shield,
  Zap,
  ChevronRight,
  Settings,
  Archive,
  Mail,
  X,
  Terminal,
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
      { id: 'billing', label: 'Billing & Usage', icon: CreditCard },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

interface SidebarProps {
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

export default function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps) {
  const { activeTab, setActiveTab, selectedProjectId, setSelectedProjectId, user } = useAppStore();

  // When inside a deployed project on desktop, ProjectsTab renders the Scoped Project Context Rail
  const hideDesktopRail = activeTab === 'projects' && Boolean(selectedProjectId);

  const handleSelect = (tabId: string) => {
    if (tabId !== 'projects') {
      setSelectedProjectId(null);
    }
    setActiveTab(tabId);
    onMobileClose?.();
  };

  const renderNavContent = () => (
    <>
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <div className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
              {group.label}
            </div>
            <nav className="space-y-0.5">
              {group.items.map((item) => {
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
                    {isActive && <ChevronRight size={13} className="text-[#F6821F] opacity-75 shrink-0" />}
                  </button>
                );
              })}
            </nav>
          </div>
        ))}

        {user?.role === 'ADMIN' && (
          <div>
            <div className="px-2.5 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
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
                {activeTab === 'admin' && (
                  <ChevronRight size={13} className="text-[#F6821F] opacity-75 shrink-0" />
                )}
              </button>
            </nav>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-[#E2E5E9]">
        <div className="px-3 py-2.5 rounded-md bg-[#F7F8FA] border border-[#E2E5E9] flex items-center gap-2.5">
          <div className="w-7 h-7 rounded bg-white border border-[#E2E5E9] flex items-center justify-center text-[#4A5568] shrink-0">
            <Terminal size={13} />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#1D1F20] truncate">KH Cloud CLI</div>
            <div className="text-[11px] text-[#6B7280] font-mono">v1.0.4</div>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop Rail */}
      {!hideDesktopRail && (
        <aside className="hidden md:flex flex-col w-60 shrink-0 bg-white border-r border-[#E2E5E9]">
          {renderNavContent()}
        </aside>
      )}

      {/* Mobile Slide-Out Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]"
            onClick={onMobileClose}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full border-r border-[#E2E5E9] flex flex-col shadow-xl">
            <div className="h-14 px-4 border-b border-[#E2E5E9] flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <img
                  src="/logo.png"
                  alt="KH Cloud"
                  className="w-7 h-7 rounded-md border border-[#E2E5E9]"
                />
                <span className="text-sm font-semibold text-[#1D1F20]">KH Cloud</span>
              </div>
              <button
                type="button"
                onClick={onMobileClose}
                className="w-8 h-8 rounded-md hover:bg-[#F7F8FA] flex items-center justify-center text-[#6B7280]"
                aria-label="Close navigation menu"
              >
                <X size={16} />
              </button>
            </div>
            {renderNavContent()}
          </aside>
        </div>
      )}
    </>
  );
}
