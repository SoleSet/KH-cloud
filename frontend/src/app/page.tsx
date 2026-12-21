'use client';

import React, { useState, useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import LandingPage from '@/components/LandingPage';
import AuthPage from '@/components/AuthPage';
import Header from '@/components/Header';
import Sidebar from '@/components/Sidebar';
import ProjectsTab from '@/components/ProjectsTab';
import DatabasesTab from '@/components/DatabasesTab';
import StorageTab from '@/components/StorageTab';
import TeamsTab from '@/components/TeamsTab';
import BillingTab from '@/components/BillingTab';
import AdminTab from '@/components/AdminTab';
import EdgeFunctionsTab from '@/components/EdgeFunctionsTab';
import SettingsTab from '@/components/SettingsTab';
import BackupsTab from '@/components/BackupsTab';
import MailTab from '@/components/MailTab';
import AiDeployChat from '@/components/AiDeployChat';
import CustomNotFound from '@/components/CustomNotFound';
import { DashboardShellSkeleton, AuthSkeleton, Skeleton } from '@/components/ui';
import { apiRequest, getDomainUrl, getBaseDomain, getApiBase, getSafeRedirectUrl } from '@/lib/api';
import { Shield } from 'lucide-react';

type ViewMode = 'loading' | 'landing' | 'auth' | 'dashboard';

export default function Home() {
  const { _hasHydrated, setHasHydrated, user, setUser, setTeams, activeTab, setActiveTab } = useAppStore();
  const [view, setView] = useState<ViewMode>('loading');
  const [bootHint, setBootHint] = useState<'neutral' | 'auth' | 'dashboard'>('neutral');
  const [isAuthSubdomain, setIsAuthSubdomain] = useState(false);
  const [isAdminSubdomain, setIsAdminSubdomain] = useState(false);
  const [isUnknownSubdomain, setIsUnknownSubdomain] = useState(false);
  const [loadingSession, setLoadingSession] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isInstallingGithub, setIsInstallingGithub] = useState(false);
  const [githubInstallStatus, setGithubInstallStatus] = useState<'linking' | 'success' | 'error'>('linking');
  const [githubInstallMessage, setGithubInstallMessage] = useState('Linking your GitHub App installation with KH Cloud...');

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (useAppStore.persist?.hasHydrated?.()) {
      setHasHydrated(true);
    }

    const hostname = window.location.hostname;
    const isAuth = hostname.startsWith('auth.');
    const isAdmin = hostname.startsWith('admin.');
    setIsAuthSubdomain(isAuth);
    setIsAdminSubdomain(isAdmin);

    if (isAuth) {
      setBootHint('auth');
    } else if (isAdmin || hostname.startsWith('cloud.') || Boolean(localStorage.getItem('kh-cloud-session'))) {
      setBootHint('dashboard');
    }

    const base = getBaseDomain();
    const knownHosts = new Set([
      base,
      `www.${base}`,
      `cloud.${base}`,
      `cdn.${base}`,
      `admin.${base}`,
      `auth.${base}`,
      'localhost',
      '127.0.0.1',
    ]);
    if (!knownHosts.has(hostname)) {
      setIsUnknownSubdomain(true);
      setLoadingSession(false);
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const logoutParam = params.get('logout');
    if (logoutParam === 'true') {
      localStorage.removeItem('kh-cloud-session');
      useAppStore.getState().logout();
      window.history.replaceState({}, '', window.location.pathname);
    }

    // GitHub App setup URL redirect:
    // ?installation_id=XXX&setup_action=install|update
    const installationId = params.get('installation_id');
    const setupAction = params.get('setup_action');
    if (installationId && (setupAction === 'install' || setupAction === 'update')) {
      setIsInstallingGithub(true);
      setGithubInstallStatus('linking');

      const teamId = localStorage.getItem('github_app_pending_teamId');

      const notifyOpener = (payload: Record<string, unknown>) => {
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(payload, window.location.origin);
          }
        } catch {
          // Cross-origin opener access can throw — storage event below is the backup.
        }
        // Broadcast to any open KH Cloud tab (works even when postMessage/close fail)
        try {
          localStorage.setItem(
            'github_app_installed_event',
            JSON.stringify({ ...payload, ts: Date.now() }),
          );
          // Allow storage listeners to fire, then clear
          setTimeout(() => localStorage.removeItem('github_app_installed_event'), 500);
        } catch {}
      };

      const resumeApp = () => {
        localStorage.removeItem('github_app_pending_teamId');
        window.history.replaceState({}, '', window.location.pathname);
        setIsInstallingGithub(false);
        setLoadingSession(false);
        // Mark so ProjectsTab can refresh if this was same-tab
        sessionStorage.setItem('github_app_just_installed', '1');
      };

      const finishAndCloseOrResume = (ok: boolean, message?: string) => {
        setGithubInstallStatus(ok ? 'success' : 'error');
        setGithubInstallMessage(
          message ||
            (ok
              ? 'GitHub App connected. Closing this window...'
              : 'Could not save the installation. Returning to the dashboard...'),
        );

        notifyOpener({
          type: 'GITHUB_APP_INSTALLED',
          installationId,
          teamId: teamId || null,
          success: ok,
        });

        // Try closing popup; if the browser blocks it (common after GitHub redirects),
        // fall back to resuming the app in this same tab so the spinner never hangs.
        const tryClose = () => {
          try {
            window.close();
          } catch {}
        };

        setTimeout(() => {
          tryClose();
          setTimeout(() => {
            // window.closed is unreliable for same-tab; if we're still here, resume.
            resumeApp();
          }, 400);
        }, ok ? 700 : 1200);
      };

      const saveInstallation = async () => {
        const stateFromParam = params.get('state') || '';
        const pendingTeamId = localStorage.getItem('github_app_pending_teamId') || '';

        const queryParts = [
          `installation_id=${encodeURIComponent(installationId)}`,
          stateFromParam ? `state=${encodeURIComponent(stateFromParam)}` : '',
          pendingTeamId ? `teamId=${encodeURIComponent(pendingTeamId)}` : '',
          'format=json',
        ].filter(Boolean);

        try {
          await apiRequest(`/github-app/callback?${queryParts.join('&')}`);
          finishAndCloseOrResume(true, 'GitHub App connected successfully!');
        } catch (err: any) {
          console.error('GitHub App callback failed:', err);
          finishAndCloseOrResume(false, err?.message || 'Failed to link GitHub App.');
        }
      };

      saveInstallation();
      return;
    }

    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const sessionDataParam = hashParams.get('session_data') || params.get('session_data');
    if (sessionDataParam) {
      try {
        const data = JSON.parse(decodeURIComponent(sessionDataParam));
        setUser(data.user);
        setTeams(data.teams);
        if (data.accessToken) {
          useAppStore.getState().setAccessToken(data.accessToken);
        }
        window.history.replaceState({}, '', window.location.pathname);
      } catch (e) {
        console.error('Session parse failed:', e);
      }
    }
    setLoadingSession(false);
  }, []);

  // Resolve view only after Zustand persist hydration AND session checks finish
  useEffect(() => {
    if (!_hasHydrated || loadingSession) return;

    if (!window.location.hostname.includes('localhost')) {
      if (isAuthSubdomain) {
        if (user) {
          const { accessToken } = useAppStore.getState();
          if (!accessToken) {
            useAppStore.getState().logout();
            setView('auth');
            return;
          }
          const params = new URLSearchParams(window.location.search);
          const redirectDest = getSafeRedirectUrl(params.get('redirect'), getDomainUrl('cloud'));
          const baseRedirect = redirectDest.split('#')[0].split('?')[0];
          const sessionPayload = encodeURIComponent(JSON.stringify({ user, teams: useAppStore.getState().teams, accessToken }));
          window.location.href = `${baseRedirect}#session_data=${sessionPayload}`;
        } else {
          setView('auth');
        }
      } else {
        if (user) {
          // If user is in store but accessToken is missing, this is a stale session
          // from before JWT auth was implemented. Force re-login.
          const { accessToken } = useAppStore.getState();
          if (!accessToken) {
            useAppStore.getState().logout();
            setView('landing');
            return;
          }
          setView('dashboard');
          if (isAdminSubdomain && user.role === 'ADMIN') {
            setActiveTab('admin');
          }
        } else {
          if (isAdminSubdomain) {
            const currentOrigin = window.location.origin;
            const isLoggingOut = localStorage.getItem('logout_initiated') === 'true';
            localStorage.removeItem('logout_initiated');
            if (isLoggingOut) {
              window.location.href = `${getDomainUrl('auth')}?logout=true&redirect=${encodeURIComponent(currentOrigin)}`;
            } else {
              window.location.href = `${getDomainUrl('auth')}?redirect=${encodeURIComponent(currentOrigin)}`;
            }
          } else {
            setView('landing');
          }
        }
      }
    } else {
      if (user) {
        setView('dashboard');
      } else {
        setView('landing');
      }
    }
  }, [_hasHydrated, user, isAuthSubdomain, isAdminSubdomain, loadingSession, setActiveTab]);

  const handleAuthSuccess = (data: { user: any; teams: any[] }) => {
    setUser(data.user);
    setTeams(data.teams);
    setView('dashboard');
  };

  const renderActiveTab = () => {
    switch (activeTab) {
      case 'projects':
        return <ProjectsTab />;
      case 'databases':
        return <DatabasesTab />;
      case 'edge-functions':
        return <EdgeFunctionsTab />;
      case 'storage':
        return <StorageTab />;
      case 'mail':
        return <MailTab />;
      case 'teams':
        return <TeamsTab />;
      case 'billing':
        return <BillingTab />;
      case 'settings':
        return <SettingsTab />;
      case 'backups':
        return <BackupsTab />;
      case 'admin':
        return <AdminTab />;
      default:
        return <ProjectsTab />;
    }
  };

  if (isInstallingGithub) {
    const isSuccess = githubInstallStatus === 'success';
    const isError = githubInstallStatus === 'error';
    return (
      <div className="min-h-screen w-screen flex flex-col items-center justify-center bg-[#F7F8FA] text-[#1D1F20] px-4">
        <div className="bg-white border border-[#E2E5E9] rounded-xl p-8 flex flex-col items-center space-y-4 max-w-sm w-full text-center shadow-sm">
          <div className="relative">
            {githubInstallStatus === 'linking' ? (
              <div className="w-14 h-14 rounded-full border-2 border-[#E2E5E9] border-t-2 border-t-[#F6821F] animate-spin" />
            ) : (
              <div
                className={`w-14 h-14 rounded-full flex items-center justify-center border ${
                  isSuccess
                    ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#16A34A]'
                    : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]'
                }`}
              >
                <span className="text-xl font-bold">{isSuccess ? '✓' : '!'}</span>
              </div>
            )}
          </div>
          <h2 className="text-base font-semibold text-[#1D1F20]">
            {isSuccess ? 'Connected' : isError ? 'Connection issue' : 'Connecting GitHub App...'}
          </h2>
          <p className="text-[13px] text-[#6B7280] leading-relaxed">{githubInstallMessage}</p>
          {(isSuccess || isError) && (
            <button
              type="button"
              onClick={() => {
                localStorage.removeItem('github_app_pending_teamId');
                window.history.replaceState({}, '', window.location.pathname);
                setIsInstallingGithub(false);
                setLoadingSession(false);
                sessionStorage.setItem('github_app_just_installed', '1');
              }}
              className="cf-btn-primary w-full mt-2"
            >
              Continue to dashboard
            </button>
          )}
        </div>
      </div>
    );
  }

  if (view === 'dashboard' && isAdminSubdomain && user?.role !== 'ADMIN') {
    return (
      <div className="min-h-screen w-screen flex items-center justify-center px-6 text-center bg-[#F7F8FA]">
        <div className="bg-white border border-[#E2E5E9] mx-auto flex max-w-md flex-col items-center gap-5 rounded-xl p-8 shadow-sm">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]">
            <Shield size={22} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-lg font-semibold text-[#1D1F20]">Access denied</h3>
            <p className="text-[13px] leading-relaxed text-[#4A5568]">
              The domain <strong className="text-[#1D1F20]">admin.{getBaseDomain()}</strong> is reserved for system administrators. Your account does not have admin privileges.
            </p>
          </div>
          <button
            onClick={() => {
              localStorage.setItem('logout_initiated', 'true');
              localStorage.removeItem('kh-cloud-session');
              useAppStore.getState().logout();
              if (typeof window !== 'undefined' && !window.location.hostname.includes('localhost')) {
                window.location.href = `${getDomainUrl('auth')}?logout=true`;
              }
            }}
            className="cf-btn-primary"
          >
            Sign out and log in as admin
          </button>
        </div>
      </div>
    );
  }

  if (isUnknownSubdomain) {
    return <CustomNotFound />;
  }

  if (view === 'loading' || !_hasHydrated || loadingSession) {
    if (bootHint === 'auth' || isAuthSubdomain) {
      return <AuthSkeleton />;
    }
    if (bootHint === 'dashboard') {
      return <DashboardShellSkeleton />;
    }
    return (
      <div className="min-h-screen w-screen bg-[#F9FAFB] flex flex-col">
        <header className="h-14 bg-white border-b border-[#E5E7EB] px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img src="/logo-transparent-512x512.png" alt="KH Cloud" className="w-7 h-7 object-contain" />
            <span className="text-[15px] font-bold text-[#1D1F20] tracking-tight">KH Cloud</span>
          </div>
          <Skeleton className="h-8 w-24 rounded-md" />
        </header>
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md space-y-3 text-center">
            <Skeleton className="h-6 w-48 mx-auto" />
            <Skeleton className="h-4 w-72 mx-auto" />
          </div>
        </div>
      </div>
    );
  }

  if (view === 'landing') {
    return (
      <LandingPage
        onEnterApp={() => {
          if (typeof window !== 'undefined' && !window.location.hostname.includes('localhost')) {
            const currentOrigin = window.location.origin;
            window.location.href = `${getDomainUrl('auth')}?redirect=${encodeURIComponent(currentOrigin)}`;
          } else {
            setView('auth');
          }
        }}
      />
    );
  }

  if (view === 'auth') {
    return <AuthPage onBack={() => {
      if (isAdminSubdomain) {
        // Can't go back to landing on admin subdomain
      } else {
        setView('landing');
      }
    }} onAuthSuccess={handleAuthSuccess} />;}

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F7F8FA] text-[#1D1F20]">
      <Header onOpenMobileMenu={() => setMobileMenuOpen(true)} />

      <div className="flex-1 flex min-h-0 min-w-0">
        <Sidebar mobileOpen={mobileMenuOpen} onMobileClose={() => setMobileMenuOpen(false)} />
        <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#F7F8FA]">
          <div key={activeTab} className="flex-1 flex flex-col min-w-0 min-h-0 cf-tab-enter">
            {renderActiveTab()}
          </div>
        </main>
      </div>
      <AiDeployChat />
    </div>
  );
}
