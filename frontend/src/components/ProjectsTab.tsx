'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest, getBaseDomain, getApiBase } from '@/lib/api';
import { useTeamRole } from '@/lib/rbac';
import { Layers, Plus, Settings, RefreshCw, Terminal, Eye, EyeOff, Globe, Server, Play, ArrowLeft, Loader2, Database, Lock, Unlock, ChevronDown, Building2, User, ExternalLink, Link2, Check, Sparkles, FolderGit2, Trash2, Search, ArrowRight, ArrowDown, ShieldCheck, Rocket, Activity, BarChart3, KeyRound, GitBranch, CheckCircle2, XCircle, RotateCcw, X, Clock } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useDialog } from './CustomDialogProvider';
import { PageHeader, StatCard, StatusBadge, EmptyState, TableSkeleton } from './ui';
import NetworkMonitorTab from './NetworkMonitorTab';
import ProxiesPanel from './ProxiesPanel';

interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number | string;
}

const Github = ({ size = 24, ...props }: IconProps) => (
  <svg viewBox="0 0 24 24" width={size} height={size} stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
    <path d="M9 18c-4.51 2-5-2-7-2" />
  </svg>
);

import { ResponsiveContainer as RechartsContainer, AreaChart, Area, XAxis, YAxis, Tooltip } from 'recharts';

const getDeployTriggerMeta = (dep: any) => {
  const rawName = (dep?.triggeredByName || '').trim();
  const lower = rawName.toLowerCase();
  const isAi = lower.includes('ai deploy') || lower.includes('ai assistant') || lower === 'ai';
  const isRollback = lower === 'rollback';
  const isGitOps = dep?.triggeredBy === 'GITOPS';

  let actor = rawName;
  if (isGitOps && lower.startsWith('github push by ')) {
    actor = rawName.slice('GitHub Push by '.length).trim();
  } else if (isGitOps && !actor) {
    actor = dep?.commitAuthor || 'GitHub Push';
  } else if (isRollback) {
    actor = 'Rollback';
  } else if (!actor) {
    actor = dep?.commitAuthor || 'Dashboard User';
  }

  let reason = 'Manual dashboard deploy';
  if (isAi) {
    reason = 'Deployed by AI Deploy Assistant';
  } else if (isRollback) {
    reason = dep?.commitHash ? `Rolled back to ${dep.commitHash}` : 'Rolled back to previous build';
  } else if (isGitOps) {
    reason = rawName || 'Automatic GitHub push';
  } else if (rawName) {
    reason = `Triggered manually by ${rawName}`;
  }

  const kind: 'ai' | 'gitops' | 'rollback' | 'manual' = isAi
    ? 'ai'
    : isRollback
    ? 'rollback'
    : isGitOps
    ? 'gitops'
    : 'manual';

  return { kind, actor, reason, commitAuthor: (dep?.commitAuthor || '').trim() };
};

const renderDeploySourceBadge = (kind: 'ai' | 'gitops' | 'rollback' | 'manual') => {
  if (kind === 'ai') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFF4ED] text-[#C25700] border border-[#F6821F]/25 whitespace-nowrap">
        <Sparkles size={11} />
        AI Deploy
      </span>
    );
  }
  if (kind === 'gitops') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#EFF6FF] text-[#0051C3] border border-[#BFDBFE] whitespace-nowrap">
        <Github size={11} />
        GitOps
      </span>
    );
  }
  if (kind === 'rollback') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A] whitespace-nowrap">
        <RotateCcw size={11} />
        Rollback
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F3F4F6] text-[#374151] border border-[#E5E7EB] whitespace-nowrap">
      <User size={11} />
      Manual
    </span>
  );
};

const parseEnvText = (text: string) => {
  const lines = text.split('\n');
  const parsed: { key: string; value: string; isSecret: boolean }[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const key = trimmed.substring(0, eqIdx).trim();
      let value = trimmed.substring(eqIdx + 1).trim();
      if (value.startsWith('"') && value.endsWith('"')) {
        value = value.substring(1, value.length - 1);
      } else if (value.startsWith("'") && value.endsWith("'")) {
        value = value.substring(1, value.length - 1);
      }
      parsed.push({ key, value, isSecret: true });
    }
  }
  return parsed;
};

export default function ProjectsTab() {
  const {
    activeTeam,
    user,
    accessToken,
    projectsCache: projects,
    setProjectsCache: setProjects,
    selectedProjectId,
    setSelectedProjectId,
  } = useAppStore();
  const { alert } = useDialog();
  const { canDeploy, canDelete, canWrite, isViewer, role } = useTeamRole();
  const [loading, setLoading] = useState(projects === null);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(selectedProjectId);
  const [projectDetails, setProjectDetails] = useState<any | null>(null);

  const handleSelectProject = (id: string | null) => {
    setActiveProjectId(id);
    setSelectedProjectId(id);
    if (typeof window !== 'undefined') {
      if (id) {
        window.history.pushState({}, '', `${window.location.pathname}?project=${id}`);
      } else {
        window.history.pushState({}, '', window.location.pathname);
      }
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    
    const checkUrl = () => {
      const params = new URLSearchParams(window.location.search);
      const urlProjectId = params.get('project');

      if (urlProjectId) {
        if (activeProjectId !== urlProjectId) {
          setActiveProjectId(urlProjectId);
        }
        if (selectedProjectId !== urlProjectId) {
          setSelectedProjectId(urlProjectId);
        }
      } else {
        if (activeProjectId !== null) {
          setActiveProjectId(null);
        }
        if (selectedProjectId !== null) {
          setSelectedProjectId(null);
        }
      }
    };

    // Run on initial mount and whenever selectedProjectId changes in case of desync
    checkUrl();

    // Also listen to popstate for browser back/forward buttons
    window.addEventListener('popstate', checkUrl);
    return () => window.removeEventListener('popstate', checkUrl);
  }, [selectedProjectId, activeProjectId]);
  
  // Wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [newProjectName, setNewProjectName] = useState('');
  const [selectedRepo, setSelectedRepo] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('main');
  const [buildCommand, setBuildCommand] = useState('npm run build');
  const [startCommand, setStartCommand] = useState('npm run start');
  const [installCommand, setInstallCommand] = useState('npm install');
  const [port, setPort] = useState(3000);
  const [rootDir, setRootDir] = useState('');
  const [rawEnvText, setRawEnvText] = useState('');
  const [parsedEnvVars, setParsedEnvVars] = useState<{ key: string; value: string; isSecret: boolean }[]>([]);

  useEffect(() => {
    setParsedEnvVars(parseEnvText(rawEnvText));
  }, [rawEnvText]);

  // GitHub App integration states
  const [githubInstallations, setGithubInstallations] = useState<any[]>([]);
  const [selectedInstallationId, setSelectedInstallationId] = useState<string>('all');
  const [githubRepos, setGithubRepos] = useState<any[]>([]);
  const [githubLoading, setGithubLoading] = useState(false);
  const [githubConnecting, setGithubConnecting] = useState(false);
  const [githubConnected, setGithubConnected] = useState(false);
  const [githubAccount, setGithubAccount] = useState('');
  const [githubAccountType, setGithubAccountType] = useState('');
  const [githubRepoSelection, setGithubRepoSelection] = useState<'all' | 'selected' | string | null>(null);
  const [accountDropdownOpen, setAccountDropdownOpen] = useState(false);
  const [repoSearch, setRepoSearch] = useState('');
  const [importMode, setImportMode] = useState<'browse' | 'direct'>('browse');
  const [directGitUrl, setDirectGitUrl] = useState('');
  const [directBranch, setDirectBranch] = useState('main');
  
  // Active details tab
  const [detailsTab, setDetailsTab] = useState<'deployments' | 'env' | 'networking' | 'metrics' | 'network' | 'console' | 'terminal' | 'settings'>('deployments');
  const [deployFilter, setDeployFilter] = useState<'all' | 'gitops' | 'ai' | 'manual'>('all');
  const [deploySearch, setDeploySearch] = useState('');
  const [runtimeLogs, setRuntimeLogs] = useState<string[]>(['Fetching runtime logs...']);
  const [logFilter, setLogFilter] = useState<'all' | 'errors'>('all');
  const [logSearch, setLogSearch] = useState('');
  const [logsLoading, setLogsLoading] = useState(false);
  const [isLogStreaming, setIsLogStreaming] = useState(false);
  const [consoleInput, setConsoleInput] = useState('');
  const [consoleRunning, setConsoleRunning] = useState(false);
  const [autoScroll, setAutoScroll] = useState<boolean>(true);
  const [commandHistoryByProject, setCommandHistoryByProject] = useState<Record<string, string[]>>({});
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const commandHistory = activeProjectId ? (commandHistoryByProject[activeProjectId] || []) : [];
  const logScrollRef = useRef<HTMLDivElement>(null);
  const lastContainerTailRef = useRef<string[]>([]);
  const terminalScrollRef = useRef<HTMLDivElement>(null);

  const [terminalInput, setTerminalInput] = useState('');
  const [terminalHistory, setTerminalHistory] = useState<string[]>([
    'Welcome to KH Cloud Interactive Terminal.',
    'Commands and input are sent directly into your running container context.',
    'Try typing: ls -la, env, or enter input for your running bot.',
    ''
  ]);
  const [terminalRunning, setTerminalRunning] = useState(false);
  const [envVars, setEnvVars] = useState<{ key: string; value: string; isSecret: boolean }[]>([]);
  const [newEnvKey, setNewEnvKey] = useState('');
  const [newEnvVal, setNewEnvVal] = useState('');
  const [newEnvSecret, setNewEnvSecret] = useState(true);

  // Settings editing states
  const [editName, setEditName] = useState('');
  const [editBuildCmd, setEditBuildCmd] = useState('');
  const [editStartCmd, setEditStartCmd] = useState('');
  const [editInstallCmd, setEditInstallCmd] = useState('');
  const [editPort, setEditPort] = useState(3000);
  const [editBranch, setEditBranch] = useState('main');
  const [editRootDir, setEditRootDir] = useState('');
  const [settingsSaving, setSettingsSaving] = useState(false);

  const [detectingProject, setDetectingProject] = useState(false);
  const [aiAnalyzingRepo, setAiAnalyzingRepo] = useState(false);
  const [aiRepoAnalysis, setAiRepoAnalysis] = useState<any>(null);
  const [buildSettingsOpen, setBuildSettingsOpen] = useState(true);

  // Branch & Dockerfile inspection states
  const [repoBranches, setRepoBranches] = useState<{ name: string; protected: boolean }[]>([]);
  const [branchesLoading, setBranchesLoading] = useState(false);
  const [dockerfileInfo, setDockerfileInfo] = useState<{
    hasDockerfile: boolean;
    hasDockerignore?: boolean;
    exposedPort?: number;
    dockerfilePath?: string;
  } | null>(null);
  const [dockerfileChecking, setDockerfileChecking] = useState(false);
  const [wizardBranches, setWizardBranches] = useState<{ name: string; protected: boolean }[]>([]);
  const [wizardBranchesLoading, setWizardBranchesLoading] = useState(false);
  const [wizardDockerfileInfo, setWizardDockerfileInfo] = useState<{
    hasDockerfile: boolean;
    hasDockerignore?: boolean;
    exposedPort?: number;
    dockerfilePath?: string;
  } | null>(null);
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  const [issueTitle, setIssueTitle] = useState('');
  const [issueBody, setIssueBody] = useState('');
  const [creatingIssue, setCreatingIssue] = useState(false);
  const [createdIssue, setCreatedIssue] = useState<{ number: number; title: string; htmlUrl: string } | null>(null);

  // Fetch branches for active project repo
  useEffect(() => {
    const repo = projectDetails?.githubRepo;
    if (!repo || !repo.includes('/')) {
      setRepoBranches([]);
      return;
    }
    let cancelled = false;
    setBranchesLoading(true);
    apiRequest(`/github-app/branches?repo=${encodeURIComponent(repo)}`)
      .then((res) => {
        if (!cancelled) setRepoBranches(Array.isArray(res?.branches) ? res.branches : []);
      })
      .catch(() => {
        if (!cancelled) setRepoBranches([]);
      })
      .finally(() => {
        if (!cancelled) setBranchesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectDetails?.githubRepo]);

  // Check Dockerfile presence for active project repo + branch
  useEffect(() => {
    const repo = projectDetails?.githubRepo;
    if (!repo || !repo.includes('/')) {
      setDockerfileInfo(null);
      return;
    }
    const branch = editBranch || projectDetails?.githubBranch || 'main';
    const rDir = editRootDir ?? projectDetails?.rootDirectory ?? '';
    let cancelled = false;
    setDockerfileChecking(true);
    apiRequest(
      `/github-app/dockerfile?repo=${encodeURIComponent(repo)}&branch=${encodeURIComponent(branch)}&rootDir=${encodeURIComponent(rDir)}`,
    )
      .then((res) => {
        if (!cancelled) setDockerfileInfo(res);
      })
      .catch(() => {
        if (!cancelled) setDockerfileInfo(null);
      })
      .finally(() => {
        if (!cancelled) setDockerfileChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectDetails?.githubRepo, projectDetails?.githubBranch, projectDetails?.rootDirectory, editBranch, editRootDir]);

  // Fetch branches & Dockerfile status in New Project Wizard Step 2
  useEffect(() => {
    if (!wizardOpen || wizardStep !== 2 || !selectedRepo || !selectedRepo.includes('/')) return;
    let cancelled = false;
    setWizardBranchesLoading(true);
    apiRequest(`/github-app/branches?repo=${encodeURIComponent(selectedRepo)}`)
      .then((res) => {
        if (!cancelled) setWizardBranches(Array.isArray(res?.branches) ? res.branches : []);
      })
      .catch(() => {
        if (!cancelled) setWizardBranches([]);
      })
      .finally(() => {
        if (!cancelled) setWizardBranchesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [wizardOpen, wizardStep, selectedRepo]);

  useEffect(() => {
    if (!wizardOpen || wizardStep !== 2 || !selectedRepo || !selectedRepo.includes('/')) return;
    let cancelled = false;
    apiRequest(
      `/github-app/dockerfile?repo=${encodeURIComponent(selectedRepo)}&branch=${encodeURIComponent(selectedBranch || 'main')}&rootDir=${encodeURIComponent(rootDir || '')}`,
    )
      .then((res) => {
        if (!cancelled) {
          setWizardDockerfileInfo(res);
          if (res?.hasDockerfile && res?.exposedPort) {
            setPort(res.exposedPort);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setWizardDockerfileInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [wizardOpen, wizardStep, selectedRepo, selectedBranch, rootDir]);

  const handleCreateGithubIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectDetails?.githubRepo || !issueTitle.trim() || !issueBody.trim()) return;
    setCreatingIssue(true);
    try {
      const res = await apiRequest('/github-app/issues', {
        method: 'POST',
        body: JSON.stringify({
          repo: projectDetails.githubRepo,
          branch: editBranch || projectDetails.githubBranch || 'main',
          title: issueTitle.trim(),
          body: issueBody.trim(),
        }),
      });
      setCreatedIssue(res);
      setIssueModalOpen(false);
      setIssueTitle('');
      setIssueBody('');
    } catch (err: any) {
      alert({ title: 'GitHub Issue Error', message: err.message || 'Could not create GitHub issue.', type: 'error' });
    } finally {
      setCreatingIssue(false);
    }
  };

  // Env vars UI state
  const [envSaving, setEnvSaving] = useState(false);
  const [envSaved, setEnvSaved] = useState(false);
  const [showRedeployPrompt, setShowRedeployPrompt] = useState(false);
  const [envRevealedKeys, setEnvRevealedKeys] = useState<Set<string>>(new Set());
  const [envEditingKey, setEnvEditingKey] = useState<string | null>(null);
  const [envEditVal, setEnvEditVal] = useState('');
  const [envBulkMode, setEnvBulkMode] = useState(false);
  const [envBulkText, setEnvBulkText] = useState('');

  const toggleReveal = (key: string) => {
    setEnvRevealedKeys(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  };

  const saveEnvVars = async (vars: typeof envVars) => {
    if (!activeProjectId) return;
    setEnvSaving(true);
    setEnvSaved(false);
    try {
      const saved = await apiRequest(`/projects/${activeProjectId}/env`, {
        method: 'POST',
        body: JSON.stringify({ vars }),
      });
      // Sync state from server response so UI reflects sanitized keys (e.g. MY-KEY → MYKEY)
      if (Array.isArray(saved)) {
        setEnvVars(saved.map((v: any) => ({ key: v.key, value: v.value, isSecret: v.isSecret })));
      }
      setEnvSaved(true);
      setShowRedeployPrompt(true);
      setTimeout(() => setEnvSaved(false), 3000);
    } catch (err) {
      console.error(err);
    } finally {
      setEnvSaving(false);
    }
  };

  // Deletion modal states
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  
  // Custom domain state
  const [customDomain, setCustomDomain] = useState('');
  const [domainAdding, setDomainAdding] = useState(false);
  const [domainError, setDomainError] = useState('');
  const [removingDomainId, setRemovingDomainId] = useState<string | null>(null);
  const [verifyingDomainId, setVerifyingDomainId] = useState<string | null>(null);
  const [domainVerifyResult, setDomainVerifyResult] = useState<{ [id: string]: { success: boolean; details: string } }>({});
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const copyToClipboard = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(key);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const getDomainType = (d: string) => {
    if (!d) return null;
    const parts = d.replace(/^https?:\/\//, '').split('.');
    if (parts.length === 2) return 'apex';
    if (parts[0] === 'www') return 'www';
    return 'subdomain';
  };
  
  // Build logs state
  const [activeDeploymentId, setActiveDeploymentId] = useState<string | null>(null);
  const [selectedLogDeployment, setSelectedLogDeployment] = useState<any | null>(null);
  const [buildLogs, setBuildLogs] = useState('');
  const [logStatus, setLogStatus] = useState('');
  const [logsOpen, setLogsOpen] = useState(false);

  // Deployment pagination state (20 deployments per page)
  const [deploymentsPage, setDeploymentsPage] = useState(1);
  const [pagedDeployments, setPagedDeployments] = useState<any[] | null>(null);
  const [pagedDeploymentsTotal, setPagedDeploymentsTotal] = useState<number | null>(null);
  const [loadingDeploymentsPage, setLoadingDeploymentsPage] = useState(false);

  const fetchDeploymentsPage = async (projectId: string, page: number) => {
    setLoadingDeploymentsPage(true);
    try {
      const res = await apiRequest(`/projects/${projectId}/deployments?page=${page}&pageSize=20`);
      setPagedDeployments(res.deployments || []);
      setPagedDeploymentsTotal(res.total ?? (res.deployments?.length || 0));
    } catch (err) {
      console.error('Failed to fetch paged deployments:', err);
    } finally {
      setLoadingDeploymentsPage(false);
    }
  };

  const handleDeploymentsPageChange = (newPage: number) => {
    if (!activeProjectId || newPage === deploymentsPage) return;
    setDeploymentsPage(newPage);
    if (newPage === 1) {
      setPagedDeployments(null);
      fetchProjectDetails(activeProjectId, true);
    } else {
      fetchDeploymentsPage(activeProjectId, newPage);
    }
  };

  // Metrics state
  const [metrics, setMetrics] = useState<any | null>(null);

  const fetchGithubRepos = async (instId?: string) => {
    if (!activeTeam) return;
    setGithubLoading(true);
    const targetInstId = instId !== undefined ? instId : selectedInstallationId;
    try {
      const qs = targetInstId && targetInstId !== 'all' ? `&installationId=${encodeURIComponent(targetInstId)}` : '';
      const data = await apiRequest(`/github-app/repos?teamId=${activeTeam.id}${qs}`);
      setGithubConnected(data.connected === true);
      setGithubInstallations(data.installations || []);
      setGithubAccount(data.accountLogin || '');
      setGithubAccountType(data.accountType || '');
      setGithubRepoSelection(data.repositorySelection || null);
      setGithubRepos(data.repos || []);
    } catch (err) {
      setGithubConnected(false);
      setGithubInstallations([]);
      setGithubAccount('');
      setGithubAccountType('');
      setGithubRepoSelection(null);
      setGithubRepos([]);
    } finally {
      setGithubLoading(false);
      setGithubConnecting(false);
    }
  };

  const openGithubAppInstall = async (action?: 'install' | 'manage', installationId?: string) => {
    if (!activeTeam) return;
    let poll: ReturnType<typeof setInterval> | null = null;
    let abandonTimer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;

    const cleanup = () => {
      if (poll) clearInterval(poll);
      if (abandonTimer) clearTimeout(abandonTimer);
      window.removeEventListener('message', onMessage);
      window.removeEventListener('storage', onStorage);
    };

    const onInstalled = () => {
      if (settled) return;
      settled = true;
      cleanup();
      setGithubConnecting(false);
      fetchGithubRepos();
    };

    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === 'GITHUB_APP_INSTALLED') {
        onInstalled();
      }
    };

    const onStorage = (event: StorageEvent) => {
      if (event.key !== 'github_app_installed_event' || !event.newValue) return;
      try {
        const payload = JSON.parse(event.newValue);
        if (payload?.type === 'GITHUB_APP_INSTALLED') onInstalled();
      } catch {}
    };

    try {
      // Save teamId before opening popup — GitHub doesn't send state back via Setup URL
      localStorage.setItem('github_app_pending_teamId', activeTeam.id);
      setGithubConnecting(true);

      const qs = action === 'install'
        ? `&action=install`
        : installationId
          ? `&action=manage&installationId=${encodeURIComponent(installationId)}`
          : `&action=manage`;
      const data = await apiRequest(`/github-app/manage-url?teamId=${activeTeam.id}${qs}`);
      const targetUrl = data.url;

      const popup = window.open(
        targetUrl,
        'github-app-install',
        'width=1000,height=700,scrollbars=yes,resizable=yes'
      );

      if (!popup) {
        // Popup blocked — open in same tab instead; callback page will resume dashboard
        setGithubConnecting(false);
        window.location.href = targetUrl;
        return;
      }

      window.addEventListener('message', onMessage);
      window.addEventListener('storage', onStorage);

      // Fallback: when popup closes, refresh once (covers postMessage failures)
      poll = setInterval(() => {
        if (popup.closed) {
          if (settled) return;
          settled = true;
          cleanup();
          // Small delay so callback can finish writing the install before we list repos
          setTimeout(() => fetchGithubRepos(), 600);
        }
      }, 800);

      // Hard stop so "connecting" never spins forever if user abandons the flow
      abandonTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        setGithubConnecting(false);
      }, 5 * 60 * 1000);
    } catch (err) {
      console.error('Failed to get GitHub App URL:', err);
      setGithubConnecting(false);
    }
  };

  const handleSelectInstallation = (instId: string) => {
    setSelectedInstallationId(instId);
    setAccountDropdownOpen(false);
    fetchGithubRepos(instId);
  };

  const handleDisconnectInstallation = async (instId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!activeTeam) return;
    try {
      await apiRequest(`/github-app/installations/${instId}?teamId=${activeTeam.id}`, {
        method: 'DELETE',
      });
      if (selectedInstallationId === instId) {
        setSelectedInstallationId('all');
        fetchGithubRepos('all');
      } else {
        fetchGithubRepos();
      }
    } catch (err: any) {
      console.error('Failed to disconnect installation:', err);
    }
  };

  const handleImportDirectGit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !directGitUrl.trim()) return;

    let cleanRepo = directGitUrl.trim();
    cleanRepo = cleanRepo
      .replace(/https?:\/\/github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');

    const parts = cleanRepo.split('/');
    if (parts.length < 2) {
      alert('Please enter a valid GitHub repository format, e.g. "owner/repo" or "https://github.com/owner/repo"');
      return;
    }

    const repoName = parts[1];
    setNewProjectName(newProjectName.trim() || repoName);
    setSelectedRepo(cleanRepo);
    setSelectedBranch(directBranch || 'main');

    setDetectingProject(true);
    try {
      const res = await apiRequest(
        `/github-app/repos/detect?teamId=${activeTeam.id}&repo=${encodeURIComponent(cleanRepo)}&branch=${encodeURIComponent(directBranch || 'main')}&rootDir=${encodeURIComponent(rootDir)}`
      );
      setPort(res.port || 3000);
      setBuildCommand(res.buildCommand || 'npm run build');
      setStartCommand(res.startCommand || 'npm run start');
      setInstallCommand(res.installCommand || 'npm install');
      setWizardStep(2);
    } catch {
      setPort(3000);
      setBuildCommand('npm run build');
      setStartCommand('npm run start');
      setInstallCommand('npm install');
      setWizardStep(2);
    } finally {
      setDetectingProject(false);
    }
  };

  useEffect(() => {
    if (wizardOpen && activeTeam) {
      // Same-tab install recovery: callback page sets this flag before resuming
      if (sessionStorage.getItem('github_app_just_installed') === '1') {
        sessionStorage.removeItem('github_app_just_installed');
      }
      fetchGithubRepos();
    }
  }, [wizardOpen, activeTeam]);

  // Also catch installs completed in another tab while wizard is already open
  useEffect(() => {
    if (!wizardOpen) return;
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'github_app_installed_event' && event.newValue) {
        fetchGithubRepos();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [wizardOpen, activeTeam]);

  useEffect(() => {
    if (projectDetails) {
      setEditName(projectDetails.name || '');
      setEditBuildCmd(projectDetails.buildCommand || '');
      setEditStartCmd(projectDetails.startCommand || '');
      setEditInstallCmd(projectDetails.installCommand || '');
      setEditPort(projectDetails.port || 3000);
      setEditBranch(projectDetails.githubBranch || 'main');
      setEditRootDir(projectDetails.rootDirectory || '');
    }
  }, [projectDetails]);

  const handleConnectGithub = () => {
    const clientId = process.env.NEXT_PUBLIC_GITHUB_CLIENT_ID || 'Iv23libP2nC0sNq21c8u';
    const redirectUri = `${window.location.origin}/auth/callback/github`;
    const state = Math.random().toString(36).substring(7);
    localStorage.setItem('github_oauth_state', state);
    window.location.href = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=repo,user&state=${state}`;
  };

  const fetchProjects = async (silent = false) => {
    if (!activeTeam) return;
    if (!silent && !projects) setLoading(true);
    try {
      const data = await apiRequest(`/projects?teamId=${activeTeam.id}`);
      setProjects(data);
    } catch (err: any) {
      console.error('Failed to fetch projects:', err);
      // Do not show fake data — preserve existing projects list or set empty
      if (!projects) setProjects([]);
    } finally {
      setLoading(false);
    }
  };

  const fetchProjectDetails = async (id: string, silent = false) => {
    if (!activeTeam) return;
    try {
      const data = await apiRequest(`/projects/${id}?teamId=${activeTeam.id}`);
      setProjectDetails(data);
      if (!silent) {
        setEnvVars(data.envVars || []);
      }
      // If there's an active building deployment, auto-select it for logs
      const building = data.deployments?.find((d: any) => d.status === 'BUILDING' || d.status === 'DEPLOYING' || d.status === 'QUEUED');
      if (building && (!activeDeploymentId || activeDeploymentId !== building.id)) {
        setActiveDeploymentId(building.id);
      }
    } catch (err: any) {
      if (!silent) {
        console.error('Failed to fetch project details:', err);
        // Do not show fake data — clear details so the UI shows a real error
        setProjectDetails(null);
      }
    }
  };

  const fetchMetrics = async (id: string) => {
    try {
      const data = await apiRequest(`/projects/${id}/metrics`);
      setMetrics(data);
    } catch (err) {
      console.error('Failed to fetch metrics:', err);
      setMetrics(null);
    }
  };

  // Poll build logs if a build is running
  useEffect(() => {
    if (!activeDeploymentId) return;

    const interval = setInterval(async () => {
      try {
        const data = await apiRequest(`/deployments/${activeDeploymentId}/logs`);
        const logsString = data.logs || '';
        const lines = logsString.split('\n');
        setBuildLogs(lines.length > 200 ? lines.slice(lines.length - 200).join('\n') : logsString);
        setLogStatus(data.status);
        if (data.status === 'READY' || data.status === 'FAILED' || data.status === 'CANCELLED') {
          setActiveDeploymentId(null);
          // Refresh details
          if (activeProjectId) fetchProjectDetails(activeProjectId, true);
          fetchProjects();
        }
      } catch (err) {
        clearInterval(interval);
      }
    }, 1500);

    return () => clearInterval(interval);
  }, [activeDeploymentId]);

  // Real-time periodic polling of all projects (5s)
  useEffect(() => {
    fetchProjects();
    const interval = setInterval(() => {
      fetchProjects(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [activeTeam]);

  // Real-time periodic polling of active project details & deployments (3s)
  useEffect(() => {
    if (activeProjectId) {
      setDeploymentsPage(1);
      setPagedDeployments(null);
      setPagedDeploymentsTotal(null);
      fetchProjectDetails(activeProjectId);
      fetchMetrics(activeProjectId);

      const interval = setInterval(() => {
        fetchProjectDetails(activeProjectId, true);
      }, 3000);

      return () => clearInterval(interval);
    }
  }, [activeProjectId]);

  // Real-time periodic polling of container metrics when viewing metrics tab (3s)
  useEffect(() => {
    if (!activeProjectId || detailsTab !== 'metrics') return;
    fetchMetrics(activeProjectId);
    const interval = setInterval(() => {
      fetchMetrics(activeProjectId);
    }, 3000);
    return () => clearInterval(interval);
  }, [activeProjectId, detailsTab]);

  const isErrorConsoleLine = (line: string) =>
    !line.startsWith('[System]') && /error|exception|fail|crash|fatal/i.test(line);

  const isWarningConsoleLine = (line: string) =>
    !line.startsWith('[System]') && /warn|warning/i.test(line);

  const isErrorOrWarningLine = (line: string) =>
    isErrorConsoleLine(line) || isWarningConsoleLine(line);

  /**
   * Compute suffix-to-prefix overlap length between a tracked container log tail and a refreshed snapshot.
   */
  const computeSnapshotOverlap = (prevTail: string[], nextLines: string[]): number => {
    const maxOverlap = Math.min(prevTail.length, nextLines.length);
    for (let k = maxOverlap; k >= 1; k--) {
      const offset = prevTail.length - k;
      let matches = true;
      for (let i = 0; i < k; i++) {
        if (prevTail[offset + i] !== nextLines[i]) {
          matches = false;
          break;
        }
      }
      if (matches) return k;
    }
    return 0;
  };

  useEffect(() => {
    setHistoryIndex(-1);
    setConsoleInput('');
    lastContainerTailRef.current = [];
  }, [activeProjectId]);

  const fetchRuntimeLogs = async (silent = false) => {
    if (!activeProjectId || !activeTeam?.id) return;
    if (!silent) setLogsLoading(true);
    try {
      const data = await apiRequest(`/projects/${activeProjectId}/runtime-logs?teamId=${activeTeam.id}`);
      if (data?.logs) {
        const rawLines = (data.logs || '')
          .split('\n')
          .filter((l: string) => l.trim() !== '');

        setRuntimeLogs((prev) => {
          if (!silent || prev.length <= 1) {
            const initial = rawLines.slice(-300);
            lastContainerTailRef.current = initial;
            return initial;
          }
          const overlap = computeSnapshotOverlap(lastContainerTailRef.current, rawLines);
          const newLines = rawLines.slice(overlap);
          if (newLines.length === 0) return prev;
          lastContainerTailRef.current = [...lastContainerTailRef.current, ...newLines].slice(-500);
          const merged = [...prev, ...newLines];
          return merged.length > 500 ? merged.slice(merged.length - 500) : merged;
        });
      } else if (!silent) {
        lastContainerTailRef.current = [];
        setRuntimeLogs(['[System] No container output recorded yet.']);
      }
    } catch (err: any) {
      if (!silent) {
        setRuntimeLogs([`[System] Could not load logs: ${err.message || 'Error'}`]);
      }
    } finally {
      if (!silent) setLogsLoading(false);
    }
  };

  // Setup SSE for container runtime logs (Pterodactyl console stream)
  useEffect(() => {
    if (!activeProjectId || !activeTeam?.id || detailsTab !== 'console') return;
    
    let isSubscribed = true;
    let streamOpen = false;
    let eventSource: EventSource | null = null;
    let fallbackPollTimer: any = null;

    // 1. Immediately fetch existing logs so the console is populated instantly
    fetchRuntimeLogs(false);

    // 2. Resolve token for SSE
    let token = accessToken;
    if (!token && typeof window !== 'undefined') {
      try {
        const stored = JSON.parse(localStorage.getItem('kh-cloud-session') || '{}');
        token = stored?.state?.accessToken || null;
      } catch {}
    }

    const baseUrl = getApiBase();
    const sseUrl = `${baseUrl}/projects/${activeProjectId}/runtime-logs-stream?teamId=${activeTeam.id}&token=${encodeURIComponent(token || '')}`;

    try {
      eventSource = new EventSource(sseUrl, { withCredentials: true });

      eventSource.onopen = () => {
        if (!isSubscribed) return;
        streamOpen = true;
        setIsLogStreaming(true);
      };

      eventSource.onmessage = (event) => {
        if (!isSubscribed) return;
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'http') return; // Ignore any HTTP access traces
          if (data.chunk && data.chunk.trim() !== '') {
            const lines = data.chunk
              .split('\n')
              .filter((l: string) => l.trim() !== '');
            if (lines.length > 0) {
              lastContainerTailRef.current = [...lastContainerTailRef.current, ...lines].slice(-500);
              setRuntimeLogs((prev) => {
                const newLogs = [...prev, ...lines];
                return newLogs.length > 500 ? newLogs.slice(newLogs.length - 500) : newLogs;
              });
            }
          }
        } catch {
          if (event.data && typeof event.data === 'string' && event.data.trim()) {
            lastContainerTailRef.current = [...lastContainerTailRef.current, event.data].slice(-500);
            setRuntimeLogs((prev) => [...prev, event.data].slice(-500));
          }
        }
      };

      eventSource.onerror = () => {
        if (!isSubscribed) return;
        streamOpen = false;
        setIsLogStreaming(false);
      };
    } catch {
      streamOpen = false;
      setIsLogStreaming(false);
    }

    // 3. Fallback poll every 8 seconds only if live SSE stream is not active
    fallbackPollTimer = setInterval(() => {
      if (isSubscribed && !streamOpen) {
        fetchRuntimeLogs(true);
      }
    }, 8000);

    return () => {
      isSubscribed = false;
      streamOpen = false;
      setIsLogStreaming(false);
      if (eventSource) eventSource.close();
      if (fallbackPollTimer) clearInterval(fallbackPollTimer);
    };
  }, [activeProjectId, activeTeam?.id, detailsTab, accessToken]);

  // Smart auto-scroll: auto-scroll to bottom only when user is at the bottom (Pterodactyl behavior)
  useEffect(() => {
    if (autoScroll && logScrollRef.current) {
      logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
    }
  }, [runtimeLogs, autoScroll]);

  const handleLogScroll = () => {
    if (!logScrollRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = logScrollRef.current;
    // When distance from bottom is within 40px, user is at bottom -> keep auto-scroll active
    // If user scrolled up, pause auto-scroll so the screen doesn't jump
    const isAtBottom = scrollHeight - scrollTop - clientHeight <= 40;
    setAutoScroll(isAtBottom);
  };

  useEffect(() => {
    if (terminalScrollRef.current) {
      terminalScrollRef.current.scrollTop = terminalScrollRef.current.scrollHeight;
    }
  }, [terminalHistory]);

  const executeUnifiedCommand = async (rawCmd: string, target: 'logs' | 'terminal') => {
    const cmd = rawCmd.trim();
    if (!cmd || !activeProjectId || !activeTeam) return;

    // Immediately enable autoScroll and scroll to bottom so the user sees their command output
    setAutoScroll(true);

    const append = (msg: string) => {
      if (target === 'logs') {
        setRuntimeLogs(prev => [...prev, msg]);
      } else {
        setTerminalHistory(prev => [...prev, msg]);
      }
    };

    // 1. /clear or clear
    if (cmd.toLowerCase() === '/clear' || cmd.toLowerCase() === 'clear') {
      if (target === 'logs') setRuntimeLogs([]);
      else setTerminalHistory([]);
      return;
    }

    // 2. /help or help
    if (cmd.toLowerCase() === '/help' || cmd.toLowerCase() === 'help') {
      append(`[System] ⚡ KH Cloud Console & Shell Commands:
  /help       - Show this command reference
  /clear      - Clear the current output view
  /restart    - Restart the live Docker container
  /redeploy   - Trigger a fresh build & redeploy
  /status     - Inspect real-time container metrics & state
  /env        - List configured environment variables
  <command>   - Run any shell command in container (e.g. ls -la, python --version, env)`);
      return;
    }

    // 3. /restart
    if (cmd.toLowerCase() === '/restart') {
      append(`[System] 🔄 Restarting container for project "${projectDetails?.name || activeProjectId}"...`);
      try {
        await handleRestart();
        append(`[System] ✓ Container restart initiated.`);
      } catch (err: any) {
        append(`[System] ❌ Restart failed: ${err.message || 'Error restarting container'}`);
      }
      return;
    }

    // 4. /redeploy
    if (cmd.toLowerCase() === '/redeploy') {
      append(`[System] 🚀 Triggering new deployment for project "${projectDetails?.name || activeProjectId}"...`);
      try {
        await handleDeploy();
        append(`[System] ✓ Redeploy triggered. Track progress in Deployments tab.`);
      } catch (err: any) {
        append(`[System] ❌ Redeploy failed: ${err.message || 'Error triggering redeploy'}`);
      }
      return;
    }

    // 5. /status
    if (cmd.toLowerCase() === '/status') {
      const cleanSlug = (projectDetails?.slug || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const containerName = `kh-cloud-app-${cleanSlug}-${activeProjectId.substring(0, 8)}`;
      append(`[System] 📊 Container Status:
  Project: ${projectDetails?.name || activeProjectId}
  Status: ${projectDetails?.status || 'UNKNOWN'}
  Container: ${containerName}
  Branch: ${projectDetails?.githubBranch || 'main'}
  Domains: ${(projectDetails?.domains || []).map((d: any) => d.hostname).join(', ') || 'None'}
  CPU: ${metrics?.live?.cpuPercent || '0%'} | Memory: ${metrics?.live?.memUsageMb || 0} MB / ${metrics?.live?.memLimitMb || 0} MB`);
      return;
    }

    // 6. /env
    if (cmd.toLowerCase() === '/env') {
      const items = (envVars || []).map(v => `  ${v.key} = ${v.isSecret ? '••••••••' : v.value}`);
      append(`[System] Environment Variables (${items.length} total):\n${items.length ? items.join('\n') : '  (No environment variables configured)'}`);
      return;
    }

    // 7. General Shell Command or Input (e.g. ls -la, pwd, env, python, /sh <cmd>, etc.)
    const execCmd = cmd.startsWith('/sh ') ? cmd.substring(4).trim() : cmd;
    append(target === 'logs' ? `> ${execCmd}` : `$ ${execCmd}`);

    if (target === 'logs') setConsoleRunning(true);
    else setTerminalRunning(true);

    try {
      const res = await apiRequest(`/projects/${activeProjectId}/terminal`, {
        method: 'POST',
        body: JSON.stringify({ command: execCmd, teamId: activeTeam.id })
      });
      if (res.output) {
        append(res.output);
      }
    } catch (err: any) {
      append(`[Error] ${err.message || 'Failed to execute command'}`);
    } finally {
      if (target === 'logs') setConsoleRunning(false);
      else setTerminalRunning(false);
      if (target !== 'logs') {
        setTimeout(() => {
          if (terminalScrollRef.current) {
            terminalScrollRef.current.scrollTop = terminalScrollRef.current.scrollHeight;
          }
        }, 50);
      }
    }
  };

  const handleTerminalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!terminalInput.trim() || !activeProjectId || !activeTeam || terminalRunning) return;
    const cmd = terminalInput.trim();
    setTerminalInput('');
    void executeUnifiedCommand(cmd, 'terminal');
  };

  const handleConsoleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (commandHistory.length === 0) return;
      const nextIdx = historyIndex < commandHistory.length - 1 ? historyIndex + 1 : historyIndex;
      setHistoryIndex(nextIdx);
      setConsoleInput(commandHistory[commandHistory.length - 1 - nextIdx]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex > 0) {
        const nextIdx = historyIndex - 1;
        setHistoryIndex(nextIdx);
        setConsoleInput(commandHistory[commandHistory.length - 1 - nextIdx]);
      } else if (historyIndex === 0) {
        setHistoryIndex(-1);
        setConsoleInput('');
      }
    }
  };

  const handleConsoleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consoleInput.trim() || !activeProjectId || !activeTeam || consoleRunning) return;
    const cmd = consoleInput.trim();
    setConsoleInput('');
    setHistoryIndex(-1);
    setCommandHistoryByProject((prev) => {
      const projectHist = prev[activeProjectId] || [];
      if (projectHist[projectHist.length - 1] === cmd) return prev;
      return { ...prev, [activeProjectId]: [...projectHist, cmd].slice(-50) };
    });
    void executeUnifiedCommand(cmd, 'logs');
  };

  const handleConfigureSettings = async () => {
    if (!selectedRepo || !activeTeam) return;
    setDetectingProject(true);
    try {
      const res = await apiRequest(
        `/github-app/repos/detect?teamId=${activeTeam.id}&repo=${selectedRepo}&branch=${selectedBranch}&rootDir=${rootDir}`
      );
      setPort(res.port);
      setBuildCommand(res.buildCommand);
      setStartCommand(res.startCommand);
      setInstallCommand(res.installCommand);
      setWizardStep(2);
    } catch (err) {
      setPort(3000);
      setBuildCommand('npm run build');
      setStartCommand('npm run start');
      setInstallCommand('npm install');
      setWizardStep(2);
    } finally {
      setDetectingProject(false);
    }
  };

  const reDetectProjectConfig = async () => {
    if (!selectedRepo || !activeTeam) return;
    setDetectingProject(true);
    try {
      const res = await apiRequest(
        `/github-app/repos/detect?teamId=${activeTeam.id}&repo=${selectedRepo}&branch=${selectedBranch}&rootDir=${rootDir}`
      );
      setPort(res.port);
      setBuildCommand(res.buildCommand);
      setStartCommand(res.startCommand);
      setInstallCommand(res.installCommand);
    } catch (err) {
      // ignore
    } finally {
      setDetectingProject(false);
    }
  };

  const runAiRepoAnalysis = async () => {
    if (!selectedRepo || !activeTeam || aiAnalyzingRepo) return;
    setAiAnalyzingRepo(true);
    try {
      const res = await apiRequest('/ai/analyze-repo', {
        method: 'POST',
        body: JSON.stringify({
          teamId: activeTeam.id,
          repo: selectedRepo,
          branch: selectedBranch,
          rootDir,
        }),
      });
      if (res.port) setPort(res.port);
      if (res.installCommand !== undefined) setInstallCommand(res.installCommand);
      if (res.buildCommand !== undefined) setBuildCommand(res.buildCommand);
      if (res.startCommand !== undefined) setStartCommand(res.startCommand);
      setAiRepoAnalysis(res);
      setBuildSettingsOpen(true);
    } catch (err: any) {
      alert({ title: 'AI Analysis Note', message: err.message || 'Could not analyze repository.', type: 'error' });
    } finally {
      setAiAnalyzingRepo(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim() || !activeTeam) return;

    try {
      const project = await apiRequest('/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: newProjectName,
          teamId: activeTeam.id,
          userId: user?.id,
          githubRepo: selectedRepo,
          githubBranch: selectedBranch,
          rootDirectory: rootDir.trim(),
           buildCommand,
          startCommand,
          installCommand,
          port,
          envVars: parsedEnvVars,
        }),
      });

      // Automatically deploy it first time — attribute to the creating user
      await apiRequest(`/projects/${project.id}/deploy`, {
        method: 'POST',
        body: JSON.stringify({
          teamId: activeTeam.id,
          userName: user?.name || 'Dashboard User',
          userId: user?.id,
        }),
      });

      setWizardOpen(false);
      setWizardStep(1);
      setNewProjectName('');
      setSelectedRepo('');
      setRootDir('');
      setRawEnvText('');
      
      // Select the new project immediately
      handleSelectProject(project.id);
      fetchProjects();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeploy = async () => {
    if (!canDeploy) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to trigger deployments.', type: 'error' });
      return;
    }
    if (!activeProjectId || !activeTeam) return;
    setShowRedeployPrompt(false);
    try {
      const data = await apiRequest(`/projects/${activeProjectId}/deploy`, {
        method: 'POST',
        body: JSON.stringify({
          teamId: activeTeam.id,
          userName: user?.name || 'Dashboard User',
          userId: user?.id,
        }),
      });
      setDeploymentsPage(1);
      setPagedDeployments(null);
      setDetailsTab('deployments');
      setActiveDeploymentId(data.id);
      setSelectedLogDeployment({
        ...data,
        triggeredBy: data.triggeredBy || 'MANUAL',
        triggeredByName: data.triggeredByName || user?.name || 'Dashboard User',
      });
      setLogStatus(data.status || 'QUEUED');
      setBuildLogs('Triggering build...');
      setLogsOpen(true);
      fetchProjectDetails(activeProjectId, true);
      fetchProjects();
    } catch (err: any) {
      console.error(err);
      alert({ title: 'Deploy Failed', message: err.message || 'Failed to trigger deployment.', type: 'error' });
    }
  };

  const handleRollback = async (deploymentId: string) => {
    if (!canDeploy) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to roll back deployments.', type: 'error' });
      return;
    }
    if (!activeProjectId || !activeTeam) return;
    if (!window.confirm('Are you sure you want to rollback to this build? A new sequential deployment targeting this exact commit will be triggered.')) return;
    try {
      const rollback = await apiRequest(`/projects/${activeProjectId}/rollback`, {
        method: 'POST',
        body: JSON.stringify({
          deploymentId,
          teamId: activeTeam.id,
        }),
      });
      setDeploymentsPage(1);
      setPagedDeployments(null);
      setDetailsTab('deployments');
      setActiveDeploymentId(rollback.id);
      setSelectedLogDeployment({
        ...rollback,
        triggeredBy: 'MANUAL',
        triggeredByName: rollback.triggeredByName || 'Rollback',
      });
      setLogStatus(rollback.status || 'QUEUED');
      setBuildLogs('Initiating rollback build...');
      setLogsOpen(true);
      fetchProjectDetails(activeProjectId, true);
      fetchProjects();
    } catch (err: any) {
      console.error(err);
      alert({ title: 'Rollback Failed', message: err.message || 'Failed to rollback deployment.', type: 'error' });
    }
  };

  const handleDeleteProject = () => {
    if (!canDelete) {
      alert({ title: 'Permission Denied', message: 'Only Team Admins or Owners can delete projects.', type: 'error' });
      return;
    }
    setDeleteConfirmInput('');
    setDeleteConfirmOpen(true);
  };

  const confirmDeleteProject = async () => {
    if (!canDelete) {
      alert({ title: 'Permission Denied', message: 'Only Team Admins or Owners can delete projects.', type: 'error' });
      return;
    }
    if (!projectDetails || !activeTeam) return;
    try {
      await apiRequest(`/projects/${projectDetails.id}?teamId=${activeTeam.id}`, {
        method: 'DELETE',
      });
      setDeleteConfirmOpen(false);
      setDeleteConfirmInput('');
      handleSelectProject(null);
      setProjectDetails(null);
      fetchProjects();
    } catch (err: any) {
      console.error(err);
      alert({ title: 'Error', message: err.message || 'Failed to delete project.', type: 'error' });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to update project settings.', type: 'error' });
      return;
    }
    if (!activeProjectId || !activeTeam) return;
    setSettingsSaving(true);
    try {
      const updated = await apiRequest(`/projects/${activeProjectId}/update`, {
        method: 'POST',
        body: JSON.stringify({
          name: editName,
          buildCommand: editBuildCmd,
          startCommand: editStartCmd,
          installCommand: editInstallCmd,
          port: editPort,
          githubBranch: editBranch,
          rootDirectory: editRootDir.trim(),
          teamId: activeTeam.id,
        }),
      });
      setProjectDetails(updated);
      alert({ title: 'Settings Saved', message: 'Project settings saved successfully! Click Redeploy to rebuild with the new commands.', type: 'success' });
      fetchProjects();
    } catch (err: any) {
      console.error(err);
      alert({ title: 'Error', message: err.message || 'Failed to update project settings.', type: 'error' });
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleAddEnv = async () => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to edit environment variables.', type: 'error' });
      return;
    }
    if (!newEnvKey.trim() || !newEnvVal.trim() || !activeProjectId) return;
    // Apply the same sanitization as the backend so the key shown in the UI matches what is saved
    const key = newEnvKey.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
    if (!key) return;
    if (envVars.find(v => v.key === key)) return; // no duplicates
    const updated = [...envVars, { key, value: newEnvVal.trim(), isSecret: newEnvSecret }];
    setEnvVars(updated);
    setNewEnvKey('');
    setNewEnvVal('');
    await saveEnvVars(updated);
  };

  const handleRemoveEnv = async (keyToRemove: string) => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to edit environment variables.', type: 'error' });
      return;
    }
    const updated = envVars.filter(v => v.key !== keyToRemove);
    setEnvVars(updated);
    await saveEnvVars(updated);
  };

  const handleUpdateEnvValue = async (key: string, newVal: string) => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to edit environment variables.', type: 'error' });
      return;
    }
    const updated = envVars.map(v => v.key === key ? { ...v, value: newVal } : v);
    setEnvVars(updated);
    setEnvEditingKey(null);
    await saveEnvVars(updated);
  };

  const handleBulkPaste = async () => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to edit environment variables.', type: 'error' });
      return;
    }
    const lines = envBulkText.split('\n');
    const parsed: { key: string; value: string; isSecret: boolean }[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx < 1) continue;
      const k = trimmed.slice(0, eqIdx).trim().toUpperCase();
      const v = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
      if (k) parsed.push({ key: k, value: v, isSecret: true });
    }
    if (!parsed.length) return;
    // Merge: overwrite existing keys, add new ones
    const merged = [...envVars];
    for (const p of parsed) {
      const idx = merged.findIndex(v => v.key === p.key);
      if (idx >= 0) merged[idx] = p;
      else merged.push(p);
    }
    setEnvVars(merged);
    setEnvBulkText('');
    setEnvBulkMode(false);
    await saveEnvVars(merged);
  };

  const handleAddDomain = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to add domains.', type: 'error' });
      return;
    }
    const h = customDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (!h || !activeProjectId || !activeTeam) return;
    setDomainError('');
    setDomainAdding(true);
    try {
      await apiRequest(`/projects/${activeProjectId}/domain`, {
        method: 'POST',
        body: JSON.stringify({ hostname: h, teamId: activeTeam.id }),
      });
      setCustomDomain('');
      await fetchProjectDetails(activeProjectId);
    } catch (err: any) {
      setDomainError(err?.message || 'Failed to add domain. Please try again.');
    } finally {
      setDomainAdding(false);
    }
  };

  const handleRemoveDomain = async (domainId: string) => {
    if (!canWrite) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to remove domains.', type: 'error' });
      return;
    }
    if (!activeProjectId || !activeTeam) return;
    setRemovingDomainId(domainId);
    try {
      await apiRequest(`/projects/${activeProjectId}/domain/${domainId}`, {
        method: 'DELETE',
        body: JSON.stringify({ teamId: activeTeam.id }),
      });
      await fetchProjectDetails(activeProjectId);
    } catch (err: any) {
      console.error(err);
      alert({ title: 'Error', message: err.message || 'Failed to remove domain.', type: 'error' });
    } finally {
      setRemovingDomainId(null);
    }
  };

  const handleVerifyDomain = async (domainId: string) => {
    if (!activeProjectId || !activeTeam) return;
    setVerifyingDomainId(domainId);
    try {
      const res = await apiRequest(`/projects/${activeProjectId}/domain/${domainId}/verify`, {
        method: 'POST',
        body: JSON.stringify({ teamId: activeTeam.id }),
      });
      if (res?.health) {
        setDomainVerifyResult(prev => ({
          ...prev,
          [domainId]: {
            success: res.success,
            details: res.health.details,
          },
        }));
      }
      await fetchProjectDetails(activeProjectId);
    } catch (err: any) {
      alert({ title: 'Verification Error', message: err?.message || 'Failed to verify domain.', type: 'error' });
    } finally {
      setVerifyingDomainId(null);
    }
  };

  const handleRestart = async () => {
    if (!canDeploy) {
      alert({ title: 'Permission Denied', message: 'You need Developer or higher role to restart services.', type: 'error' });
      return;
    }
    if (!activeProjectId || !activeTeam) return;
    try {
      await apiRequest(`/projects/${activeProjectId}/restart`, {
        method: 'POST',
        body: JSON.stringify({ teamId: activeTeam.id }),
      });
      fetchProjectDetails(activeProjectId);
    } catch (err: any) {
      console.error(err);
      alert({ title: 'Error', message: err.message || 'Failed to restart container.', type: 'error' });
    }
  };

  const PROJECT_NAV_GROUPS: {
    label: string;
    items: { id: typeof detailsTab; label: string; icon: React.ComponentType<{ size?: number; className?: string }> }[];
  }[] = [
    {
      label: 'Deploy & Build',
      items: [
        { id: 'deployments' as const, label: 'Deployments', icon: Rocket },
        { id: 'env' as const, label: 'Environment Variables', icon: KeyRound },
      ],
    },
    {
      label: 'Networking & Edge',
      items: [
        { id: 'networking' as const, label: 'Domains & Proxies', icon: Globe },
        { id: 'network' as const, label: 'Network Monitor', icon: Activity },
      ],
    },
    {
      label: 'Observability & Runtime',
      items: [
        { id: 'metrics' as const, label: 'Metrics', icon: BarChart3 },
        { id: 'console' as const, label: 'Logs & Console', icon: Terminal },
        { id: 'terminal' as const, label: 'Terminal', icon: Server },
      ],
    },
    {
      label: 'Configuration',
      items: [{ id: 'settings' as const, label: 'Settings', icon: Settings }],
    },
  ];

  const DETAILS_TAB_TITLES: Record<string, { title: string; subtitle: string }> = {
    deployments: { title: 'Deployments', subtitle: 'Manage production and preview deployments for this application.' },
    env: { title: 'Environment Variables', subtitle: 'Configure encrypted runtime secrets and build-time variables.' },
    networking: { title: 'Domains & Proxies', subtitle: 'Manage custom domains, SSL certificates, and proxy routing.' },
    network: { title: 'Network Monitor', subtitle: 'Inspect HTTP traffic, DDoS mitigation, and edge latency.' },
    metrics: { title: 'Metrics', subtitle: 'Monitor CPU, memory, and request throughput over time.' },
    console: { title: 'Logs & Console', subtitle: 'Stream live runtime stdout/stderr logs from your container.' },
    terminal: { title: 'Terminal', subtitle: 'Execute commands directly inside your running container context.' },
    settings: { title: 'Settings', subtitle: 'Update build commands, runtime port, Git branch, or delete project.' },
  };

  const allProjects = projects || [];
  const liveProjectsCount = allProjects.filter((p: any) => p.status === 'READY').length;
  const buildingProjectsCount = allProjects.filter((p: any) => p.status === 'BUILDING' || p.status === 'DEPLOYING').length;

  const currentTabMeta = DETAILS_TAB_TITLES[detailsTab] || DETAILS_TAB_TITLES.deployments;
  const projectTone =
    projectDetails?.status === 'READY'
      ? 'green'
      : projectDetails?.status === 'BUILDING' || projectDetails?.status === 'DEPLOYING'
      ? 'accent'
      : projectDetails?.status === 'FAILED'
      ? 'red'
      : 'neutral';

  /* ─── RENDER ─── */
  return (
    <div className="cf-page">
      {!activeProjectId ? (
        <>
          <PageHeader
            title="Projects"
            subtitle="Create, ship, and observe production web applications from one workspace."
            actions={
              canDeploy ? (
                <button type="button" onClick={() => setWizardOpen(true)} className="cf-btn-primary">
                  <Plus size={14} />
                  <span>Deploy App</span>
                </button>
              ) : undefined
            }
          />

          <div className="cf-page-content space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatCard
                label="Total Projects"
                value={allProjects.length}
                icon={<Layers size={16} className="text-[#F6821F]" />}
                hint="Connected web applications"
              />
              <StatCard
                label="Live Production"
                value={liveProjectsCount}
                accent="green"
                icon={<Globe size={16} />}
                hint="Serving live traffic"
              />
              <StatCard
                label="Building / Deploying"
                value={buildingProjectsCount}
                accent={buildingProjectsCount > 0 ? 'orange' : 'default'}
                icon={<Rocket size={16} />}
                hint="Active CI/CD pipelines"
              />
            </div>

            {loading ? (
              <TableSkeleton rows={5} cols={5} />
            ) : allProjects.length === 0 ? (
              <EmptyState
                icon={<Layers size={20} className="text-[#F6821F]" />}
                title="No projects yet"
                description="Import code from GitHub, configure your build and runtime settings, and launch a production-ready app with zero downtime."
                action={
                  <button type="button" onClick={() => setWizardOpen(true)} className="cf-btn-primary">
                    <Plus size={14} />
                    <span>Deploy First App</span>
                  </button>
                }
              />
            ) : (
              <div className="bg-white border border-[#E2E5E9] rounded-md overflow-hidden">
                <div className="px-4 py-3 border-b border-[#E2E5E9] flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#1D1F20]">Web Applications</h2>
                  <span className="text-xs text-[#6B7280] tabular-nums">{allProjects.length} total</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="cf-table">
                    <thead>
                      <tr>
                        <th>Project</th>
                        <th>Repository</th>
                        <th>Primary Domain</th>
                        <th>Status</th>
                        <th>Last Deployed</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allProjects.map((proj: any) => {
                        const latestDep = proj.deployments?.[0];
                        const tone =
                          proj.status === 'READY'
                            ? 'green'
                            : proj.status === 'BUILDING' || proj.status === 'DEPLOYING'
                            ? 'accent'
                            : proj.status === 'FAILED'
                            ? 'red'
                            : 'neutral';
                        return (
                          <tr
                            key={proj.id}
                            onClick={() => handleSelectProject(proj.id)}
                            className="cursor-pointer"
                          >
                            <td>
                              <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded bg-[#FFF4ED] border border-[#F6821F]/25 flex items-center justify-center text-[#F6821F] shrink-0">
                                  <Server size={14} />
                                </div>
                                <div>
                                  <div className="font-semibold text-[#1D1F20]">{proj.name}</div>
                                  <div className="text-[11px] font-mono text-[#6B7280]">{proj.id.slice(0, 10)}</div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span className="inline-flex items-center gap-1.5 text-xs text-[#4A5568]">
                                <Github size={12} className="text-[#6B7280] shrink-0" />
                                <span className="truncate max-w-[200px]">{proj.githubRepo || 'Manual upload'}</span>
                              </span>
                            </td>
                            <td>
                              {proj.domains?.[0]?.hostname ? (
                                <span className="text-xs font-mono text-[#0051C3]">
                                  {proj.domains[0].hostname}
                                </span>
                              ) : (
                                <span className="text-xs text-[#9CA3AF]">No domain</span>
                              )}
                            </td>
                            <td>
                              <StatusBadge tone={tone}>{proj.status}</StatusBadge>
                            </td>
                            <td className="text-xs text-[#6B7280] tabular-nums">
                              {latestDep ? new Date(latestDep.createdAt).toLocaleDateString() : 'Never'}
                            </td>
                            <td className="text-right">
                              <span className="text-xs font-medium text-[#0051C3] hover:underline">
                                Manage →
                              </span>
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
        </>
      ) : (
        <div className="flex-1 flex min-h-0 min-w-0 bg-[#F7F8FA]">
      {/* Scoped Project Context Rail (Desktop — matches mockup_project_context_v2) */}
      <aside className="hidden md:flex flex-col w-[232px] shrink-0 bg-white border-r border-[#E5E7EB]">
        <div className="px-4 py-3.5 border-b border-[#E5E7EB] space-y-3">
          <button
            type="button"
            onClick={() => handleSelectProject(null)}
            className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#6B7280] hover:text-[#1D1F20] transition-colors"
          >
            <ArrowLeft size={13} />
            <span>Back to Projects</span>
          </button>

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-semibold text-[#1D1F20] truncate">
                {projectDetails?.name || 'Loading...'}
              </span>
              <StatusBadge tone={projectTone} dot={false}>
                {projectDetails?.status === 'READY' ? 'Production' : projectDetails?.status || '...'}
              </StatusBadge>
            </div>
            {projectDetails?.domains?.[0]?.hostname && (
              <a
                href={`https://${projectDetails.domains[0].hostname}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block text-[11.5px] text-[#6B7280] hover:text-[#0051C3] truncate"
              >
                {projectDetails.domains[0].hostname}
              </a>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5">
          {PROJECT_NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="px-2.5 mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">
                {group.label}
              </div>
              <nav className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = detailsTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setDetailsTab(item.id)}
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
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#F9FAFB]">
        <PageHeader
          title={currentTabMeta.title}
          subtitle={currentTabMeta.subtitle}
          actions={
            <>
              <button
                type="button"
                onClick={() => handleSelectProject(null)}
                className="md:hidden cf-btn-secondary"
              >
                <ArrowLeft size={14} />
                <span>Projects</span>
              </button>
              {projectDetails?.domains?.[0]?.hostname && (
                <a
                  href={`https://${projectDetails.domains[0].hostname}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="cf-btn-secondary"
                >
                  <span>Visit Site</span>
                  <ExternalLink size={13} />
                </a>
              )}
              <button type="button" onClick={handleRestart} className="cf-btn-secondary">
                <RefreshCw size={13} />
                <span className="hidden sm:inline">Restart</span>
              </button>
              <button type="button" onClick={handleDeploy} className="cf-btn-primary">
                <span>Create Deployment</span>
              </button>
            </>
          }
        />

        {/* Mobile Horizontal Sub-Tab Strip */}
        <div className="md:hidden px-4 border-b border-[#E5E7EB]">
          <div className="cf-tab-bar">
            {PROJECT_NAV_GROUPS.flatMap((g) => g.items).map((item) => {
              const isActive = detailsTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setDetailsTab(item.id)}
                  className={`cf-tab ${isActive ? 'active' : ''}`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Content Area */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 pb-8 pt-2">
          {/* ── Deployments (Exact 2-Column Cloudflare Pages Mockup Layout) ── */}
          {detailsTab === 'deployments' && (() => {
            const totalDeployments = pagedDeploymentsTotal ?? (projectDetails?.totalDeployments ?? (projectDetails?.deployments?.length || 0));
            const totalPages = Math.ceil(totalDeployments / 20) || 1;
            const currentDeploymentsList = deploymentsPage === 1 ? (projectDetails?.deployments || []) : (pagedDeployments || []);
            const latestProd = currentDeploymentsList.find((d: any) => d.status === 'READY') || currentDeploymentsList[0];
            const readyCount = currentDeploymentsList.filter((d: any) => d.status === 'READY').length;
            const successRate = currentDeploymentsList.length > 0
              ? `${Math.round((readyCount / currentDeploymentsList.length) * 100)}%`
              : '—';
            const primaryHost = projectDetails?.domains?.[0]?.hostname || '';

            const latestProdMeta = latestProd ? getDeployTriggerMeta(latestProd) : null;

            const filteredDeployments = currentDeploymentsList.filter((dep: any) => {
              const meta = getDeployTriggerMeta(dep);
              if (deployFilter === 'gitops' && meta.kind !== 'gitops') return false;
              if (deployFilter === 'ai' && meta.kind !== 'ai') return false;
              if (deployFilter === 'manual' && meta.kind !== 'manual' && meta.kind !== 'rollback') return false;
              const q = deploySearch.trim().toLowerCase();
              if (!q) return true;
              return `${dep.commitHash || ''} ${dep.commitMessage || ''} ${dep.commitAuthor || ''} ${dep.branch || ''} ${dep.triggeredByName || ''} ${meta.actor} ${meta.reason} ${dep.status || ''}`
                .toLowerCase()
                .includes(q);
            });

            return (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Left Main Column (~68%) */}
                <div className="xl:col-span-8 space-y-5 min-w-0">
                  {/* Featured Current Production Deployment Card */}
                  {latestProd && (
                    <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                      <div className="flex items-center justify-between gap-2 pb-3.5 mb-4 border-b border-[#F1F3F5]">
                        <h2 className="text-[14px] font-semibold text-[#1D1F20]">Current Production Deployment</h2>
                        <StatusBadge tone={latestProd.status === 'READY' ? 'green' : latestProd.status === 'FAILED' ? 'red' : 'accent'}>
                          {latestProd.status === 'READY' ? 'Active' : latestProd.status}
                        </StatusBadge>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-5 items-start">
                        {/* Crisp Miniature Browser Preview Thumbnail */}
                        <div className="w-full sm:w-[210px] shrink-0 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] overflow-hidden">
                          <div className="h-5 px-2 bg-[#F3F4F6] border-b border-[#E5E7EB] flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#FCA5A5]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-[#FCD34D]" />
                            <span className="w-1.5 h-1.5 rounded-full bg-[#86EFAC]" />
                            <span className="ml-1.5 text-[8px] font-mono text-[#6B7280] truncate">
                              {primaryHost || projectDetails?.name || 'app'}
                            </span>
                          </div>
                          <div className="p-3 bg-white space-y-2.5">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-1">
                                <span className="w-2.5 h-2.5 rounded-sm bg-[#F6821F]" />
                                <span className="h-1.5 w-10 rounded-full bg-[#1D1F20]/80" />
                              </div>
                              <div className="flex gap-1">
                                <span className="h-1 w-4 rounded-full bg-[#E5E7EB]" />
                                <span className="h-1 w-4 rounded-full bg-[#E5E7EB]" />
                              </div>
                            </div>
                            <div className="pt-1 space-y-1.5">
                              <div className="h-2.5 w-3/4 rounded bg-[#1D1F20]/85" />
                              <div className="h-1.5 w-full rounded bg-[#E5E7EB]" />
                              <div className="h-1.5 w-2/3 rounded bg-[#E5E7EB]" />
                            </div>
                            <div className="grid grid-cols-3 gap-1.5 pt-1">
                              <div className="h-8 rounded border border-[#E5E7EB] bg-[#F9FAFB]" />
                              <div className="h-8 rounded border border-[#E5E7EB] bg-[#F9FAFB]" />
                              <div className="h-8 rounded border border-[#E5E7EB] bg-[#F9FAFB]" />
                            </div>
                          </div>
                        </div>

                        {/* Deployment Info */}
                        <div className="flex-1 min-w-0 space-y-2.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#F0FDF4] border border-[#BBF7D0] text-[11px] font-medium text-[#16A34A]">
                              Active Production
                            </span>
                            {latestProdMeta && renderDeploySourceBadge(latestProdMeta.kind)}
                          </div>

                          {primaryHost ? (
                            <a
                              href={`https://${primaryHost}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block text-[15px] font-semibold text-[#0051C3] hover:underline break-all leading-snug"
                            >
                              https://{primaryHost}
                            </a>
                          ) : (
                            <div className="text-[14px] font-semibold text-[#1D1F20]">
                              {projectDetails?.name}
                            </div>
                          )}

                          <div className="flex items-center gap-2 flex-wrap text-xs text-[#4A5568]">
                            {latestProd.commitHash && (
                              <code className="cf-code text-[11px]">{latestProd.commitHash}</code>
                            )}
                            <span className="text-[#1D1F20] font-medium truncate max-w-[280px]">
                              {latestProd.commitMessage || 'Production Deployment'}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F3F4F6] border border-[#E5E7EB] text-[11px] font-mono text-[#4A5568]">
                              <GitBranch size={11} className="text-[#6B7280]" />
                              {latestProd.branch || projectDetails?.branch || 'main'}
                            </span>
                          </div>

                          <div className="flex items-center gap-x-2.5 gap-y-1 flex-wrap text-xs text-[#4B5563]">
                            {latestProdMeta && (
                              <span className="inline-flex items-center gap-1.5">
                                {latestProdMeta.kind === 'ai' ? (
                                  <Sparkles size={12} className="text-[#F6821F] shrink-0" />
                                ) : latestProdMeta.kind === 'gitops' ? (
                                  <Github size={12} className="text-[#0051C3] shrink-0" />
                                ) : latestProdMeta.kind === 'rollback' ? (
                                  <RotateCcw size={12} className="text-[#D97706] shrink-0" />
                                ) : (
                                  <User size={12} className="text-[#6B7280] shrink-0" />
                                )}
                                <span>
                                  Triggered by <strong className="font-semibold text-[#1D1F20]">{latestProdMeta.actor}</strong>
                                </span>
                              </span>
                            )}
                            {latestProdMeta?.commitAuthor &&
                              latestProdMeta.commitAuthor.toLowerCase() !== latestProdMeta.actor.toLowerCase() && (
                                <>
                                  <span className="text-[#D1D5DB]">·</span>
                                  <span>
                                    Author: <strong className="font-medium text-[#1D1F20]">{latestProdMeta.commitAuthor}</strong>
                                  </span>
                                </>
                              )}
                            <span className="text-[#D1D5DB]">·</span>
                            <span className="text-[#6B7280] tabular-nums">
                              Deployed {new Date(latestProd.createdAt).toLocaleString()}
                            </span>
                            {typeof latestProd.buildDuration === 'number' && (
                              <>
                                <span className="text-[#D1D5DB]">·</span>
                                <span className="text-[#6B7280] tabular-nums">{latestProd.buildDuration}s build</span>
                              </>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap pt-1">
                            <button
                              type="button"
                              onClick={async () => {
                                setSelectedLogDeployment(latestProd);
                                setLogStatus(latestProd.status);
                                setBuildLogs('Loading build logs...');
                                setLogsOpen(true);
                                const logs = await apiRequest(`/deployments/${latestProd.id}/logs`);
                                const logsString = logs.logs || '';
                                const lines = logsString.split('\n');
                                setBuildLogs(lines.length > 200 ? lines.slice(lines.length - 200).join('\n') : logsString);
                              }}
                              className="cf-btn-secondary cf-btn-sm"
                            >
                              View Build Logs
                            </button>
                            {canDeploy && currentDeploymentsList[1]?.status === 'READY' && (
                              <button
                                type="button"
                                onClick={() => handleRollback(currentDeploymentsList[1].id)}
                                className="cf-btn-secondary cf-btn-sm"
                              >
                                <RotateCcw size={12} />
                                <span>Rollback</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* All Deployments Data Table Card */}
                  <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                    <div className="px-5 py-3.5 border-b border-[#E5E7EB] space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <h2 className="text-[14px] font-semibold text-[#1D1F20]">All Deployments</h2>
                        {activeDeploymentId && (
                          <button
                            type="button"
                            onClick={() => {
                              const liveDep = currentDeploymentsList.find((d: any) => d.id === activeDeploymentId);
                              if (liveDep) setSelectedLogDeployment(liveDep);
                              setLogsOpen(true);
                            }}
                            className="cf-btn-secondary cf-btn-sm"
                          >
                            <Terminal size={12} className="text-[#F6821F]" />
                            <span>Live Logs</span>
                          </button>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="inline-flex items-center p-0.5 rounded-md bg-[#F3F4F6] border border-[#E5E7EB] self-start flex-wrap">
                          {([
                            { id: 'all', label: 'All' },
                            { id: 'gitops', label: 'GitOps' },
                            { id: 'ai', label: 'AI Deploy' },
                            { id: 'manual', label: 'Manual' },
                          ] as const).map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => setDeployFilter(f.id)}
                              className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
                                deployFilter === f.id
                                  ? 'bg-white text-[#1D1F20] shadow-sm'
                                  : 'text-[#6B7280] hover:text-[#1D1F20]'
                              }`}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>

                        <div className="relative w-full sm:w-56">
                          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF] pointer-events-none" />
                          <input
                            type="text"
                            value={deploySearch}
                            onChange={(e) => setDeploySearch(e.target.value)}
                            placeholder="Filter deployments..."
                            className="cf-input pl-8 h-8 text-xs"
                          />
                        </div>
                      </div>
                    </div>

                    {filteredDeployments.length === 0 ? (
                      <div className="p-10 text-center text-[13px] text-[#6B7280]">
                        {loadingDeploymentsPage
                          ? 'Loading deployments...'
                          : deploySearch || deployFilter !== 'all'
                          ? 'No deployments match your filter.'
                          : 'No deployments yet. Click Create Deployment to trigger the first build.'}
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="cf-table">
                          <thead>
                            <tr>
                              <th>Status</th>
                              <th>Deployment</th>
                              <th>Triggered By</th>
                              <th>Branch</th>
                              <th>Timestamp</th>
                              <th className="text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredDeployments.map((dep: any, i: number) => {
                              const isQueued = dep.status === 'QUEUED';
                              const isBuilding = dep.status === 'BUILDING' || dep.status === 'DEPLOYING';
                              const isReady = dep.status === 'READY';
                              const isFailed = dep.status === 'FAILED';
                              const meta = getDeployTriggerMeta(dep);

                              return (
                                <tr key={dep.id} className="hover:bg-[#FAFBFB] transition-colors">
                                  <td className="whitespace-nowrap">
                                    {isReady ? (
                                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16A34A]">
                                        <CheckCircle2 size={14} />
                                        Success
                                      </span>
                                    ) : isFailed ? (
                                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#DC2626]">
                                        <XCircle size={14} />
                                        Failed
                                      </span>
                                    ) : isBuilding || isQueued ? (
                                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C25700]">
                                        <Loader2 size={13} className="animate-spin" />
                                        {isQueued ? 'Queued' : 'Building'}
                                      </span>
                                    ) : (
                                      <StatusBadge tone="neutral">{dep.status}</StatusBadge>
                                    )}
                                  </td>
                                  <td>
                                    <div className="min-w-0 max-w-[260px]">
                                      <div className="font-mono text-xs font-semibold text-[#1D1F20]">
                                        {dep.commitHash || dep.id.slice(0, 7)}
                                      </div>
                                      <div className="text-xs text-[#6B7280] truncate">
                                        {dep.commitMessage || meta.reason}
                                      </div>
                                    </div>
                                  </td>
                                  <td className="whitespace-nowrap">
                                    <div className="flex flex-col">
                                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D1F20]">
                                        {meta.kind === 'ai' ? (
                                          <Sparkles size={12} className="text-[#F6821F] shrink-0" />
                                        ) : meta.kind === 'gitops' ? (
                                          <Github size={12} className="text-[#0051C3] shrink-0" />
                                        ) : meta.kind === 'rollback' ? (
                                          <RotateCcw size={12} className="text-[#D97706] shrink-0" />
                                        ) : (
                                          <User size={12} className="text-[#6B7280] shrink-0" />
                                        )}
                                        <span className="max-w-[160px] truncate">{meta.actor}</span>
                                      </span>
                                      {meta.commitAuthor &&
                                        meta.commitAuthor.toLowerCase() !== meta.actor.toLowerCase() && (
                                          <span className="text-[11px] text-[#6B7280] truncate max-w-[160px]">
                                            Author: {meta.commitAuthor}
                                          </span>
                                        )}
                                    </div>
                                  </td>
                                  <td className="whitespace-nowrap">
                                    <span className="inline-flex items-center gap-1 text-xs font-mono text-[#4A5568]">
                                      <GitBranch size={12} className="text-[#9CA3AF]" />
                                      {dep.branch || 'main'}
                                    </span>
                                  </td>
                                  <td className="text-xs text-[#6B7280] tabular-nums whitespace-nowrap">
                                    <div>{new Date(dep.createdAt).toLocaleDateString()}</div>
                                    <div className="text-[11px] text-[#9CA3AF]">
                                      {new Date(dep.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                      {typeof dep.buildDuration === 'number' ? ` · ${dep.buildDuration}s` : ''}
                                    </div>
                                  </td>
                                  <td className="text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1.5">
                                      {canDeploy && isReady && dep.commitHash && (i > 0 || deploymentsPage > 1) && (
                                        <button
                                          type="button"
                                          onClick={() => handleRollback(dep.id)}
                                          className="cf-btn-secondary cf-btn-sm text-[#D97706]"
                                        >
                                          Rollback
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          setSelectedLogDeployment(dep);
                                          setLogStatus(dep.status);
                                          setBuildLogs('Loading build logs...');
                                          setLogsOpen(true);
                                          const logs = await apiRequest(`/deployments/${dep.id}/logs`);
                                          const logsString = logs.logs || '';
                                          const lines = logsString.split('\n');
                                          setBuildLogs(lines.length > 200 ? lines.slice(lines.length - 200).join('\n') : logsString);
                                        }}
                                        className="cf-btn-secondary cf-btn-sm"
                                      >
                                        Logs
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

                    {totalPages > 1 && (
                      <div className="px-4 py-3 bg-[#FAFBFB] border-t border-[#E5E7EB] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#6B7280]">
                        <div>
                          Showing <strong className="text-[#1D1F20]">{(deploymentsPage - 1) * 20 + 1}</strong> to{' '}
                          <strong className="text-[#1D1F20]">{Math.min(deploymentsPage * 20, totalDeployments)}</strong> of{' '}
                          <strong className="text-[#1D1F20]">{totalDeployments}</strong>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleDeploymentsPageChange(deploymentsPage - 1)}
                            disabled={deploymentsPage <= 1 || loadingDeploymentsPage}
                            className="cf-btn-secondary cf-btn-sm"
                          >
                            ← Previous
                          </button>
                          <span className="tabular-nums">
                            Page {deploymentsPage} of {totalPages}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeploymentsPageChange(deploymentsPage + 1)}
                            disabled={deploymentsPage >= totalPages || loadingDeploymentsPage}
                            className="cf-btn-secondary cf-btn-sm"
                          >
                            Next →
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Summary Rail (~32% — exact mockup structure) */}
                <div className="xl:col-span-4 space-y-5">
                  <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                    <h3 className="text-[14px] font-semibold text-[#1D1F20] pb-3 mb-3 border-b border-[#F1F3F5]">
                      Project Summary
                    </h3>
                    <div className="space-y-3 text-[12.5px]">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#6B7280]">Repository</span>
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#1D1F20] truncate max-w-[180px]">
                          <Github size={12} className="text-[#4A5568] shrink-0" />
                          <span className="truncate">{projectDetails?.githubRepo || 'Manual'}</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#6B7280]">Production Branch</span>
                        <code className="cf-code text-[11px]">{projectDetails?.githubBranch || projectDetails?.branch || 'main'}</code>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#6B7280]">Build Method</span>
                        {dockerfileInfo?.hasDockerfile || projectDetails?.deployments?.[0]?.buildLogs?.includes('Dockerfile detected') ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]">
                            Dockerfile
                          </span>
                        ) : (
                          <span className="text-[12px] font-medium text-[#4A5568]">Auto-Build</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#6B7280]">Runtime Port</span>
                        <span className="font-semibold text-[#1D1F20] tabular-nums">
                          {projectDetails?.port || 3000}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#6B7280]">Custom Domains</span>
                        <button
                          type="button"
                          onClick={() => setDetailsTab('networking')}
                          className="font-medium text-[#0051C3] hover:underline tabular-nums"
                        >
                          {projectDetails?.domains?.length || 0} active
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#6B7280]">Env Variables</span>
                        <button
                          type="button"
                          onClick={() => setDetailsTab('env')}
                          className="font-medium text-[#0051C3] hover:underline tabular-nums"
                        >
                          {envVars.length} configured
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                    <h3 className="text-[14px] font-semibold text-[#1D1F20] pb-3 mb-3 border-b border-[#F1F3F5]">
                      Quick Diagnostics
                    </h3>
                    <div className="space-y-3 text-[12.5px] mb-4">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#6B7280]">Total Deployments</span>
                        <span className="font-semibold text-[#1D1F20] tabular-nums">{totalDeployments}</span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#6B7280]">Success Rate</span>
                        <span className="font-semibold text-[#16A34A] tabular-nums">{successRate}</span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-[#6B7280]">Current Status</span>
                        <span className="font-semibold text-[#1D1F20]">{projectDetails?.status || '—'}</span>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-[#F1F3F5] space-y-2">
                      <button
                        type="button"
                        onClick={() => setDetailsTab('console')}
                        className="flex items-center gap-1 text-[12.5px] font-medium text-[#0051C3] hover:underline"
                      >
                        <span>Open Runtime Logs</span>
                        <ArrowRight size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailsTab('terminal')}
                        className="flex items-center gap-1 text-[12.5px] font-medium text-[#0051C3] hover:underline"
                      >
                        <span>Open Terminal</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

              {/* ── Env Variables ── */}
              {detailsTab === 'env' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '1200px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                    <div>
                      <div style={{ fontSize: '11px', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#4b5563', marginBottom: '3px' }}>Environment Variables</div>
                      <div style={{ fontSize: '12px', color: '#6b7280' }}>Injected into your app containers at runtime & during build. Redeploy is required to apply updates.</div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button onClick={() => { setEnvBulkMode(!envBulkMode); setEnvBulkText(''); }}
                        style={{ height: '28px', padding: '0 12px', borderRadius: '6px', border: `1px solid ${envBulkMode ? 'rgba(246,130,31,0.4)' : '#e2e5e9'}`, backgroundColor: envBulkMode ? 'rgba(246,130,31,0.1)' : 'transparent', color: envBulkMode ? '#c25700' : '#4a5568', fontSize: '11px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.12s' }}>
                        {envBulkMode ? '✕ Cancel' : '⊞ Bulk Import'}
                      </button>
                      {envVars.length > 0 && (
                        <button onClick={() => saveEnvVars(envVars)} disabled={envSaving}
                          style={{ height: '28px', padding: '0 14px', borderRadius: '6px', backgroundColor: '#22c55e12', border: '1px solid #22c55e30', color: '#22c55e', fontSize: '11px', fontWeight: 600, cursor: 'pointer', transition: 'all 0.12s', opacity: envSaving ? 0.5 : 1 }}>
                          {envSaving ? 'Saving...' : envSaved ? '✓ Saved' : '↑ Save Changes'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* ⚡ Instant Redeploy Prompt Banner */}
                  {showRedeployPrompt && (
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '14px 18px',
                      borderRadius: '10px',
                      backgroundColor: 'rgba(246, 130, 31, 0.12)',
                      border: '1px solid rgba(246, 130, 31, 0.35)',
                      boxShadow: '0 4px 20px rgba(246, 130, 31, 0.15)',
                      gap: '16px',
                      flexWrap: 'wrap'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flex: 1, minWidth: '240px' }}>
                        <div style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '8px',
                          backgroundColor: '#f6821f',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0
                        }}>
                          <Rocket size={18} style={{ color: '#fff' }} />
                        </div>
                        <div>
                          <div style={{ fontSize: '13px', fontWeight: 600, color: '#1d1f20' }}>
                            Environment variables updated & saved
                          </div>
                          <div style={{ fontSize: '11px', color: '#c25700', marginTop: '2px' }}>
                            Changes are stored in the platform database. Hit <strong>Redeploy</strong> to inject them into your live container and build assets.
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                        <button
                          onClick={handleDeploy}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            height: '34px',
                            padding: '0 16px',
                            borderRadius: '7px',
                            backgroundColor: '#f6821f',
                            border: '1px solid #e2e5e9',
                            color: '#fff',
                            fontSize: '12px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            boxShadow: '0 2px 8px rgba(246,130,31,0.4)',
                            transition: 'all 0.15s'
                          }}
                        >
                          <Play size={13} fill="currentColor" /> Redeploy Now
                        </button>
                        <button
                          onClick={() => setShowRedeployPrompt(false)}
                          style={{
                            height: '34px',
                            width: '34px',
                            borderRadius: '7px',
                            backgroundColor: 'transparent',
                            border: '1px solid #cbd5e1',
                            color: '#4a5568',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                          title="Dismiss"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  )}

                  {envBulkMode ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <div style={{ fontSize: '11px', color: '#6b7280' }}>Paste raw env contents directly (e.g. `KEY=VALUE` line-by-line).</div>
                      <textarea value={envBulkText} onChange={e => setEnvBulkText(e.target.value)} rows={8} placeholder={`DATABASE_URL=postgres://...\nAPI_SECRET=supersecretkey\nPORT=8080`}
                        style={{ width: '100%', padding: '12px', borderRadius: '8px', backgroundColor: '#f7f8fa', border: '1px solid #e2e5e9', color: '#4a5568', fontFamily: 'monospace', fontSize: '12px', lineHeight: 1.6, outline: 'none', resize: 'vertical', boxSizing: 'border-box' }} />
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button onClick={handleBulkPaste} disabled={!envBulkText.trim()}
                          style={{ height: '32px', padding: '0 16px', borderRadius: '7px', backgroundColor: '#f6821f', border: 'none', color: '#fff', fontSize: '12px', fontWeight: 600, cursor: 'pointer', opacity: !envBulkText.trim() ? 0.4 : 1 }}>Import</button>
                        <button onClick={() => { setEnvBulkMode(false); setEnvBulkText(''); }}
                          style={{ height: '32px', padding: '0 16px', borderRadius: '7px', backgroundColor: 'transparent', border: '1px solid #cbd5e1', color: '#4a5568', fontSize: '12px', cursor: 'pointer' }}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Add new var row */}
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', backgroundColor: '#ffffff', padding: '16px', borderRadius: '10px', border: '1px solid #e2e5e9' }}>
                        <div style={{ flex: 1 }}>
                          <label style={{ fontSize: '10px', color: '#4b5563', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', marginBottom: '6px' }}>Variable Key</label>
                          <input type="text" placeholder="VARIABLE_NAME" value={newEnvKey} onChange={e => setNewEnvKey(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))}
                            style={{ width: '100%', height: '34px', padding: '0 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#1d1f20', fontFamily: 'monospace', fontSize: '12px', fontWeight: 700, outline: 'none', boxSizing: 'border-box' }} />
                        </div>
                        <div style={{ flex: 2 }}>
                          <label style={{ fontSize: '10px', color: '#4b5563', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', display: 'block', marginBottom: '6px' }}>Variable Value</label>
                          <input type={newEnvSecret ? 'password' : 'text'} placeholder="value" value={newEnvVal} onChange={e => setNewEnvVal(e.target.value)}
                            style={{ width: '100%', height: '34px', padding: '0 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', color: '#1d1f20', fontFamily: 'monospace', fontSize: '12px', outline: 'none', boxSizing: 'border-box' }} />
                        </div>
                        <button type="button" onClick={() => setNewEnvSecret(!newEnvSecret)} title={newEnvSecret ? 'Secret variable (encrypted)' : 'Plaintext variable'}
                          style={{ width: '34px', height: '34px', borderRadius: '6px', border: '1px solid #e2e5e9', backgroundColor: '#f7f8fa', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          {newEnvSecret ? <Lock size={13} style={{ color: '#c25700' }} /> : <Unlock size={13} style={{ color: '#6b7280' }} />}
                        </button>
                        <button onClick={handleAddEnv} disabled={!newEnvKey.trim() || !newEnvVal.trim()}
                          style={{ height: '34px', padding: '0 16px', borderRadius: '6px', backgroundColor: '#f6821f', border: 'none', color: '#fff', fontSize: '12px', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', opacity: (!newEnvKey.trim() || !newEnvVal.trim()) ? 0.4 : 1 }}>
                          Add
                        </button>
                      </div>

                      {/* Variable list */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {envVars.length === 0 ? (
                          <div style={{ padding: '32px', textAlign: 'center', color: '#4b5563', fontSize: '12px', border: '1px dashed #e2e5e9', borderRadius: '8px' }}>
                            No environment variables configured yet.
                          </div>
                        ) : (
                          envVars.map(env => (
                            <div key={env.key} style={{ display: 'flex', alignItems: 'center', minHeight: '44px', padding: '8px 12px', borderRadius: '8px', backgroundColor: '#ffffff', border: '1px solid #e2e5e9', gap: '12px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                                <span style={{ fontSize: '8px', fontWeight: 700, padding: '1px 5px', borderRadius: '4px', backgroundColor: env.isSecret ? 'rgba(245,158,11,0.1)' : '#f1f3f5', color: env.isSecret ? '#f59e0b' : '#8a929e', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                  {env.isSecret ? 'secret' : 'plain'}
                                </span>
                              </div>
                              <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '12px', color: '#1d1f20', width: '160px', flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{env.key}</span>
                              
                              {envEditingKey === env.key ? (
                                <div style={{ flex: 1, display: 'flex', gap: '6px' }}>
                                  <input autoFocus type="text" value={envEditVal} onChange={e => setEnvEditVal(e.target.value)}
                                    onKeyDown={e => { if (e.key === 'Enter') handleUpdateEnvValue(env.key, envEditVal); if (e.key === 'Escape') setEnvEditingKey(null); }}
                                    style={{ flex: 1, height: '28px', padding: '0 8px', borderRadius: '5px', backgroundColor: '#ffffff', border: '1px solid #f6821f', color: '#1d1f20', fontFamily: 'monospace', fontSize: '12px', outline: 'none' }} />
                                  <button onClick={() => handleUpdateEnvValue(env.key, envEditVal)} style={{ height: '28px', padding: '0 10px', borderRadius: '5px', backgroundColor: '#22c55e15', border: '1px solid #22c55e30', color: '#22c55e', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>Save</button>
                                  <button onClick={() => setEnvEditingKey(null)} style={{ height: '28px', width: '28px', borderRadius: '5px', border: '1px solid #e2e5e9', color: '#6b7280', cursor: 'pointer', backgroundColor: 'transparent' }}>✕</button>
                                </div>
                              ) : (
                                <span style={{ flex: 1, fontFamily: 'monospace', fontSize: '12px', color: '#8a929e', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {envRevealedKeys.has(env.key) ? env.value : (env.isSecret ? '••••••••••••••••••••••••' : env.value)}
                                </span>
                              )}
                              
                              {envEditingKey !== env.key && (
                                <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                                  {env.isSecret && (
                                    <button onClick={() => toggleReveal(env.key)} style={{ height: '26px', width: '26px', borderRadius: '5px', border: '1px solid #e2e5e9', color: '#8a929e', cursor: 'pointer', backgroundColor: 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 0.12s' }} className="hover:text-[#1D1F20] hover:bg-[#F7F8FA]">
                                      {envRevealedKeys.has(env.key) ? <EyeOff size={12} /> : <Eye size={12} />}
                                    </button>
                                  )}
                                  <button onClick={() => { setEnvEditingKey(env.key); setEnvEditVal(env.value); }} style={{ height: '26px', padding: '0 8px', borderRadius: '5px', border: '1px solid #e2e5e9', color: '#4a5568', fontSize: '11px', fontWeight: 600, cursor: 'pointer', backgroundColor: 'transparent' }} className="hover:text-[#1D1F20] hover:bg-[#F7F8FA]">Edit</button>
                                  <button onClick={() => handleRemoveEnv(env.key)} style={{ height: '26px', padding: '0 8px', borderRadius: '5px', border: '1px solid #e2e5e9', color: '#6b7280', fontSize: '11px', fontWeight: 600, cursor: 'pointer', backgroundColor: 'transparent' }} className="hover:text-[#DC2626] hover:border-red-500/30">Remove</button>
                                </div>
                              )}
                            </div>
                          ))
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* ── Networking (Domains & Proxies) ── */}
              {detailsTab === 'networking' && (
                <div className="space-y-5">
                  {/* Custom Domains Card */}
                  <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
                    <div className="px-5 py-4 border-b border-[#E5E7EB]">
                      <h2 className="text-[15px] font-semibold text-[#1D1F20]">Custom Domains</h2>
                      <p className="text-[12.5px] text-[#6B7280] mt-0.5">
                        Point your own domain name to this project container. SSL certificates are automatically provisioned via Let&apos;s Encrypt.
                      </p>
                    </div>

                    <div className="p-5 space-y-5">
                      {/* Add Domain Form */}
                      <div className="space-y-2">
                        <form onSubmit={handleAddDomain} className="flex flex-col sm:flex-row gap-2.5">
                          <div className="relative flex-1">
                            <Globe size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] pointer-events-none" />
                            <input
                              type="text"
                              required
                              placeholder="yourdomain.com or subdomain.yourdomain.com"
                              value={customDomain}
                              onChange={(e) => { setCustomDomain(e.target.value); setDomainError(''); }}
                              className="cf-input h-9 pl-9 pr-16 text-[13px]"
                            />
                            {customDomain && getDomainType(customDomain) && (
                              <span
                                className={`absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wide ${
                                  getDomainType(customDomain) === 'apex'
                                    ? 'bg-[#FEF3C7] text-[#B45309]'
                                    : 'bg-[#FFF4ED] text-[#C25700]'
                                }`}
                              >
                                {getDomainType(customDomain) === 'apex' ? 'root' : getDomainType(customDomain) === 'www' ? 'www' : 'sub'}
                              </span>
                            )}
                          </div>
                          <button
                            type="submit"
                            disabled={domainAdding || !customDomain.trim()}
                            className="cf-btn-primary h-9 whitespace-nowrap shrink-0"
                          >
                            {domainAdding ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                            <span>{domainAdding ? 'Adding...' : 'Add Domain'}</span>
                          </button>
                        </form>
                        {domainError && (
                          <div className="text-[12.5px] text-[#DC2626] flex items-center gap-1.5">
                            <XCircle size={14} className="shrink-0" />
                            <span>{domainError}</span>
                          </div>
                        )}
                      </div>

                      {/* DNS Instructions */}
                      {(() => {
                        const dtype = getDomainType(customDomain);
                        const cleanHost = customDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
                        const showApex = !customDomain || dtype === 'apex';
                        const showCname = !customDomain || dtype === 'www' || dtype === 'subdomain';
                        const nameLabel = dtype === 'www' ? 'www' : dtype === 'subdomain' ? cleanHost.split('.')[0] : '@';
                        return (
                          <div className="space-y-3">
                            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                              DNS Configuration Instructions
                            </div>
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                              {showApex && (
                                <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFBFB] overflow-hidden">
                                  <div className="px-3.5 py-2.5 border-b border-[#E5E7EB] bg-white flex items-center justify-between gap-2 flex-wrap">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10.5px] font-semibold bg-[#FEF3C7] text-[#B45309] uppercase">
                                      A Record (Recommended)
                                    </span>
                                    <span className="text-[11.5px] text-[#6B7280]">Apex / Root &amp; Subdomains</span>
                                  </div>
                                  <div className="grid grid-cols-3 divide-x divide-[#E5E7EB] text-[12px]">
                                    <div className="p-3">
                                      <div className="text-[10px] uppercase tracking-wider text-[#6B7280] font-semibold">Type</div>
                                      <div className="font-mono font-semibold text-[#B45309] mt-0.5">A</div>
                                    </div>
                                    <div className="p-3">
                                      <div className="text-[10px] uppercase tracking-wider text-[#6B7280] font-semibold">Name / Host</div>
                                      <div className="font-mono font-semibold text-[#1D1F20] mt-0.5">{dtype === 'www' ? 'www' : '@'}</div>
                                    </div>
                                    <div className="p-3">
                                      <div className="text-[10px] uppercase tracking-wider text-[#6B7280] font-semibold">Value / IPv4</div>
                                      <div className="font-mono font-semibold text-[#15803D] mt-0.5 truncate">204.168.147.13</div>
                                    </div>
                                  </div>
                                </div>
                              )}

                              {showCname && (
                                <div className="rounded-lg border border-[#E5E7EB] bg-[#FAFBFB] overflow-hidden">
                                  <div className="px-3.5 py-2.5 border-b border-[#E5E7EB] bg-white flex items-center justify-between gap-2 flex-wrap">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded text-[10.5px] font-semibold bg-[#FFF4ED] text-[#C25700] uppercase">
                                      Alternative: CNAME
                                    </span>
                                    <span className="text-[11.5px] text-[#6B7280]">Non-Cloudflare DNS only</span>
                                  </div>
                                  <div className="grid grid-cols-3 divide-x divide-[#E5E7EB] text-[12px]">
                                    <div className="p-3">
                                      <div className="text-[10px] uppercase tracking-wider text-[#6B7280] font-semibold">Type</div>
                                      <div className="font-mono font-semibold text-[#C25700] mt-0.5">CNAME</div>
                                    </div>
                                    <div className="p-3">
                                      <div className="text-[10px] uppercase tracking-wider text-[#6B7280] font-semibold">Name / Host</div>
                                      <div className="font-mono font-semibold text-[#1D1F20] mt-0.5 truncate">{nameLabel}</div>
                                    </div>
                                    <div className="p-3">
                                      <div className="text-[10px] uppercase tracking-wider text-[#6B7280] font-semibold">Target</div>
                                      <div className="font-mono font-semibold text-[#15803D] mt-0.5 truncate">cloud.{getBaseDomain()}</div>
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>

                            <div className="rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] px-4 py-3 text-[12.5px] text-[#1E3A8A] leading-relaxed space-y-1">
                              <div className="font-semibold text-[#1E40AF]">Cloudflare DNS Notice</div>
                              <div>
                                1. <strong>Do not use CNAME on Cloudflare:</strong> It triggers <strong className="text-[#B91C1C]">Error 1014 (CNAME Cross-User Banned)</strong>. Use an <strong>A Record</strong> pointing to <code className="px-1.5 py-0.5 rounded bg-white border border-[#BFDBFE] font-mono text-[11.5px] text-[#15803D]">204.168.147.13</code> for both <code className="font-mono">@</code> and <code className="font-mono">www</code>.
                              </div>
                              <div>
                                2. <strong>SSL/TLS Mode:</strong> Set mode to <strong>Full</strong> (not Full Strict) or switch Proxy status to <strong>DNS only</strong> (gray cloud) so Traefik can complete Let&apos;s Encrypt validation.
                              </div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Connected Domains Table */}
                    <div className="border-t border-[#E5E7EB]">
                      <div className="px-5 py-3 bg-[#FAFBFB] border-b border-[#E5E7EB] flex items-center justify-between">
                        <span className="text-[12.5px] font-semibold text-[#1D1F20]">
                          Connected Domains <span className="text-[#6B7280] font-normal">({projectDetails?.domains?.length || 0})</span>
                        </span>
                      </div>
                      {!projectDetails?.domains || projectDetails.domains.length === 0 ? (
                        <div className="py-10 px-5 text-center text-[13px] text-[#6B7280]">
                          No domains connected yet.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="cf-table">
                            <thead>
                              <tr>
                                <th>Hostname</th>
                                <th>Type</th>
                                <th>SSL / Routing Status</th>
                                <th className="text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {projectDetails.domains.map((dom: any) => {
                                const isSystem = dom.hostname.endsWith(`.${getBaseDomain()}`);
                                const isActive = dom.status === 'ACTIVE' || (!dom.status && !dom.isCustom);
                                const isPending = dom.status === 'PENDING';
                                const verifyRes = domainVerifyResult[dom.id];

                                return (
                                  <React.Fragment key={dom.id}>
                                    <tr className="hover:bg-[#FAFBFB] transition-colors">
                                      <td>
                                        <a
                                          href={`https://${dom.hostname}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1.5 font-semibold text-[#0051C3] hover:underline"
                                        >
                                          <span>{dom.hostname}</span>
                                          <ExternalLink size={12} />
                                        </a>
                                      </td>
                                      <td>
                                        {isSystem ? (
                                          <StatusBadge tone="accent" dot={false}>Free Subdomain</StatusBadge>
                                        ) : (
                                          <StatusBadge tone="neutral" dot={false}>Custom Domain</StatusBadge>
                                        )}
                                      </td>
                                      <td>
                                        {isPending ? (
                                          <StatusBadge tone="yellow">Provisioning SSL...</StatusBadge>
                                        ) : isActive ? (
                                          <StatusBadge tone="green">HTTPS Active</StatusBadge>
                                        ) : (
                                          <StatusBadge tone="red">Verification Pending</StatusBadge>
                                        )}
                                      </td>
                                      <td className="text-right whitespace-nowrap">
                                        {!isSystem ? (
                                          <div className="inline-flex items-center gap-2">
                                            <button
                                              type="button"
                                              onClick={() => handleVerifyDomain(dom.id)}
                                              disabled={verifyingDomainId === dom.id}
                                              className="cf-btn-secondary cf-btn-sm"
                                            >
                                              {verifyingDomainId === dom.id ? 'Checking...' : 'Check SSL'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleRemoveDomain(dom.id)}
                                              disabled={removingDomainId === dom.id}
                                              className="cf-btn-secondary cf-btn-sm border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]"
                                            >
                                              {removingDomainId === dom.id ? '...' : 'Remove'}
                                            </button>
                                          </div>
                                        ) : (
                                          <span className="text-[12px] text-[#9CA3AF]">Managed</span>
                                        )}
                                      </td>
                                    </tr>
                                    {verifyRes && (
                                      <tr className="bg-[#FAFBFB]">
                                        <td colSpan={4} className="py-2.5">
                                          <div
                                            className={`px-3.5 py-2 rounded-md border text-[12px] font-medium ${
                                              verifyRes.success
                                                ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
                                                : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                                            }`}
                                          >
                                            {verifyRes.details}
                                          </div>
                                        </td>
                                      </tr>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* WebSocket Proxy Card */}
                  <ProxiesPanel projectId={activeProjectId!} />
                </div>
              )}

              {/* ── Metrics ── */}
              {detailsTab === 'metrics' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: '16px' }}>
                    {/* CPU Usage Card */}
                    <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e5e9', borderRadius: '12px', padding: '20px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                        <div style={{ fontSize: '11px', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#9ca3af', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          CPU Usage (%)
                          {metrics?.live?.online && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '1px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 600, backgroundColor: 'rgba(16,185,129,0.12)', color: '#10b981', border: '1px solid rgba(16,185,129,0.25)', textTransform: 'none' }}>
                              <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#10b981' }} className="animate-pulse" /> Live Container
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: '#f6821f' }}>
                          {metrics?.live?.cpu !== undefined ? `${metrics.live.cpu}%` : `${metrics?.cpu?.[metrics.cpu.length - 1]?.value ?? 0}%`}
                        </div>
                      </div>
                      <div style={{ height: '180px', fontSize: '10px' }}>
                        {metrics?.cpu && (
                          <RechartsContainer width="100%" height="100%">
                            <AreaChart data={metrics.cpu}>
                              <defs><linearGradient id="colorCpu" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#f6821f" stopOpacity={0.25}/><stop offset="95%" stopColor="#f6821f" stopOpacity={0}/></linearGradient></defs>
                              <XAxis dataKey="time" stroke="#d1d5db" tick={{ fill: '#6b7280', fontSize: 9 }} />
                              <YAxis stroke="#d1d5db" tick={{ fill: '#6b7280', fontSize: 9 }} />
                              <Tooltip contentStyle={{ background: '#ffffff', border: '1px solid #e5e7eb', borderRadius: '8px', fontSize: '11px', color: '#1d1f20' }} />
                              <Area type="monotone" dataKey="value" stroke="#f6821f" fillOpacity={1} fill="url(#colorCpu)" strokeWidth={1.5} />
                            </AreaChart>
                          </RechartsContainer>
                        )}
                        {!metrics?.cpu && <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#4b5563', fontSize: '12px' }}>No metrics data available</div>}
                      </div>
                    </div>

                    {/* Memory Usage Card */}
                    <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e5e9', borderRadius: '12px', padding: '20px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                        <div style={{ fontSize: '11px', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#9ca3af', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          Memory Usage (MB)
                          {metrics?.live?.ramLimit > 0 && (
                            <span style={{ fontSize: '10px', color: '#6b7280', textTransform: 'none' }}>
                              / {metrics.live.ramLimit} MB
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '16px', fontWeight: 700, color: '#c084fc' }}>
                          {metrics?.live?.ram !== undefined ? `${metrics.live.ram} MB` : `${metrics?.ram?.[metrics.ram.length - 1]?.value ?? 0} MB`}
                        </div>
                      </div>
                      <div style={{ height: '180px', fontSize: '10px' }}>
                        {metrics?.ram && (
                          <RechartsContainer width="100%" height="100%">
                            <AreaChart data={metrics.ram}>
                              <defs><linearGradient id="colorRam" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#c084fc" stopOpacity={0.25}/><stop offset="95%" stopColor="#c084fc" stopOpacity={0}/></linearGradient></defs>
                              <XAxis dataKey="time" stroke="#374151" tick={{ fill: '#4b5563', fontSize: 9 }} />
                              <YAxis stroke="#374151" tick={{ fill: '#4b5563', fontSize: 9 }} />
                              <Tooltip contentStyle={{ background: '#fafbfc', border: '1px solid #e2e5e9', borderRadius: '8px', fontSize: '11px' }} />
                              <Area type="monotone" dataKey="value" stroke="#c084fc" fillOpacity={1} fill="url(#colorRam)" strokeWidth={1.5} />
                            </AreaChart>
                          </RechartsContainer>
                        )}
                        {!metrics?.ram && <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#4b5563', fontSize: '12px' }}>No metrics data available</div>}
                      </div>
                    </div>
                  </div>

                  {/* Container Health & I/O Bar */}
                  {metrics?.live && (
                    <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e5e9', borderRadius: '12px', padding: '14px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px', fontSize: '12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ color: '#6b7280' }}>Container:</span>
                        <code style={{ color: '#1d1f20', backgroundColor: '#f1f3f5', padding: '2px 8px', borderRadius: '4px', fontSize: '11px' }}>
                          {metrics.live.container || 'Not running'}
                        </code>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                        <div>
                          <span style={{ color: '#6b7280' }}>Net In (RX): </span>
                          <span style={{ color: '#38bdf8', fontWeight: 600 }}>{metrics.live.netRx ?? 0} KB</span>
                        </div>
                        <div>
                          <span style={{ color: '#6b7280' }}>Net Out (TX): </span>
                          <span style={{ color: '#f6821f', fontWeight: 600 }}>{metrics.live.netTx ?? 0} KB</span>
                        </div>
                        <div>
                          <span style={{ color: '#6b7280' }}>Processes (PIDs): </span>
                          <span style={{ color: '#34d399', fontWeight: 600 }}>{metrics.live.pids ?? 0}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ── Network Monitor ── */}
              {detailsTab === 'network' && (
                <NetworkMonitorTab projectId={activeProjectId!} />
              )}

              {/* ── Runtime Console (Pterodactyl Simulation) ── */}
              {detailsTab === 'console' && (() => {
                const searchTerm = logSearch.trim().toLowerCase();
                const filteredLogs = runtimeLogs.filter(line => {
                  if (logFilter === 'errors' && !isErrorOrWarningLine(line)) return false;
                  if (searchTerm && !line.toLowerCase().includes(searchTerm)) return false;
                  return true;
                });

                const cleanAppLogs = runtimeLogs;
                const errorCount = cleanAppLogs.filter(isErrorOrWarningLine).length;

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                      <div>
                        <div style={{ fontSize: '11px', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#4b5563', marginBottom: '2px' }}>
                          Container Console
                        </div>
                        <div style={{ fontSize: '12px', color: '#6b7280' }}>
                          Live stdout/stderr stream from container context and interactive execution.
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {isLogStreaming ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 600, color: '#22c55e', backgroundColor: 'rgba(34,197,94,0.1)', padding: '4px 10px', borderRadius: '9999px', border: '1px solid rgba(34,197,94,0.25)' }}>
                            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#22c55e' }} className="animate-pulse" />
                            Live Stream
                          </span>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 600, color: '#fbbf24', backgroundColor: 'rgba(245,158,11,0.1)', padding: '4px 10px', borderRadius: '9999px', border: '1px solid rgba(245,158,11,0.25)' }}>
                            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#fbbf24' }} />
                            Connecting...
                          </span>
                        )}
                        <button
                          onClick={() => fetchRuntimeLogs(false)}
                          disabled={logsLoading}
                          style={{ display: 'flex', alignItems: 'center', gap: '6px', height: '30px', padding: '0 12px', borderRadius: '7px', border: '1px solid #e2e5e9', backgroundColor: 'transparent', color: '#4a5568', fontSize: '11px', fontWeight: 500, cursor: 'pointer' }}
                          className="hover:bg-[#F7F8FA] hover:text-[#1D1F20]"
                        >
                          <RefreshCw size={11} className={logsLoading ? 'animate-spin' : ''} /> Refresh
                        </button>
                        <button
                          onClick={() => setRuntimeLogs([])}
                          style={{ display: 'flex', alignItems: 'center', gap: '6px', height: '30px', padding: '0 12px', borderRadius: '7px', border: '1px solid #e2e5e9', backgroundColor: 'transparent', color: '#4a5568', fontSize: '11px', fontWeight: 500, cursor: 'pointer' }}
                          className="hover:bg-[#F7F8FA] hover:text-[#1D1F20]"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    {/* Filter & Search Bar */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', backgroundColor: '#ffffff', padding: '8px 12px', borderRadius: '8px', border: '1px solid #e2e5e9' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {[
                          { id: 'all', label: `All Output (${cleanAppLogs.length})` },
                          { id: 'errors', label: `Errors & Warnings (${errorCount})` },
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            onClick={() => setLogFilter(tab.id as any)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '6px',
                              fontSize: '11px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              border: logFilter === tab.id ? '1px solid rgba(246,130,31,0.4)' : '1px solid transparent',
                              backgroundColor: logFilter === tab.id ? 'rgba(246,130,31,0.15)' : 'transparent',
                              color: logFilter === tab.id ? '#c25700' : '#6b7280',
                              transition: 'all 0.12s',
                            }}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="text"
                          value={logSearch}
                          onChange={(e) => setLogSearch(e.target.value)}
                          placeholder="Filter log entries..."
                          style={{
                            height: '28px',
                            width: '200px',
                            backgroundColor: '#fafbfc',
                            border: '1px solid #e2e5e9',
                            borderRadius: '6px',
                            padding: '0 10px',
                            color: '#1d1f20',
                            fontSize: '11px',
                            outline: 'none',
                          }}
                        />
                      </div>
                    </div>

                    {/* Unified Console Container (Pterodactyl-style layout) */}
                    <div style={{ position: 'relative', backgroundColor: '#fafbfc', border: '1px solid #e2e5e9', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                      {/* Main Log Window with User Scroll-Lock Detection */}
                      <div
                        ref={logScrollRef}
                        onScroll={handleLogScroll}
                        style={{
                          fontFamily: '"JetBrains Mono", "Fira Code", monospace',
                          fontSize: '12px',
                          lineHeight: 1.7,
                          padding: '16px',
                          maxHeight: '440px',
                          minHeight: '260px',
                          overflowY: 'auto',
                          whiteSpace: 'pre-wrap',
                          userSelect: 'text',
                        }}
                      >
                        {filteredLogs.length === 0 ? (
                          <div style={{ color: '#4b5563', textAlign: 'center', padding: '40px 0', fontSize: '12px' }}>
                            No matching logs found.
                          </div>
                        ) : (
                          filteredLogs.map((rawLine, idx) => {
                            const line = rawLine.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, '');
                            const isSystem = line.startsWith('[System]');
                            const isExec = line.startsWith('[Exec]') || line.startsWith('>') || line.startsWith('$');
                            const isErr = isErrorConsoleLine(line);
                            const isWarn = isWarningConsoleLine(line);

                            let color = '#e2e8f0';
                            if (isExec) color = '#c25700';
                            else if (isSystem) color = '#38bdf8';
                            else if (isErr) color = '#f87171';
                            else if (isWarn) color = '#fbbf24';

                            return (
                              <div key={idx} style={{ color, display: 'flex', gap: '8px', alignItems: 'baseline' }}>
                                <span style={{ color: '#374151', fontSize: '10px', userSelect: 'none', minWidth: '28px', textAlign: 'right' }}>
                                  {idx + 1}
                                </span>
                                <span style={{ flex: 1, wordBreak: 'break-word', fontWeight: isExec ? 600 : 400 }}>
                                  {line}
                                </span>
                              </div>
                            );
                          })
                        )}
                        {consoleRunning && (
                          <div style={{ color: '#f6821f', display: 'flex', alignItems: 'center', gap: '8px', padding: '4px 0 0 36px', fontSize: '11px' }}>
                            <Loader2 size={11} className="animate-spin" /> Executing command in container...
                          </div>
                        )}
                      </div>

                      {/* Floating Auto-Scroll Paused Indicator (Pterodactyl UX) */}
                      {!autoScroll && (
                        <button
                          type="button"
                          onClick={() => {
                            if (logScrollRef.current) {
                              logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight;
                              setAutoScroll(true);
                            }
                          }}
                          style={{
                            position: 'absolute',
                            bottom: '56px',
                            right: '16px',
                            backgroundColor: '#f6821f',
                            color: '#ffffff',
                            padding: '5px 12px',
                            borderRadius: '9999px',
                            fontSize: '11px',
                            fontWeight: 600,
                            boxShadow: '0 4px 16px rgba(0,0,0,0.6)',
                            border: '1px solid #e2e5e9',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            zIndex: 20,
                            transition: 'all 0.15s ease',
                          }}
                          className="hover:bg-[#E06D0B] active:scale-95"
                        >
                          <ArrowDown size={12} /> Auto-scroll paused • Scroll to bottom
                        </button>
                      )}

                      {/* Interactive Console Command Input Bar (with history navigation) */}
                      <form
                        onSubmit={handleConsoleSubmit}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          borderTop: '1px solid #e2e5e9',
                          padding: '8px 12px',
                          backgroundColor: '#fafbfc',
                          gap: '10px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#22c55e', fontFamily: 'monospace', fontSize: '13px', fontWeight: 700, userSelect: 'none' }}>
                          <span>❯</span>
                        </div>
                        <input
                          type="text"
                          value={consoleInput}
                          onChange={(e) => setConsoleInput(e.target.value)}
                          onKeyDown={handleConsoleKeyDown}
                          placeholder="Type command or input to container (↑/↓ for history)..."
                          disabled={consoleRunning}
                          style={{
                            flex: 1,
                            backgroundColor: 'transparent',
                            border: 'none',
                            color: '#1d1f20',
                            fontFamily: '"JetBrains Mono", "Fira Code", monospace',
                            fontSize: '12px',
                            outline: 'none',
                          }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
                          <button
                            type="submit"
                            disabled={!consoleInput.trim() || consoleRunning}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '6px',
                              backgroundColor: consoleInput.trim() && !consoleRunning ? '#f6821f' : '#f1f3f5',
                              border: 'none',
                              color: consoleInput.trim() && !consoleRunning ? '#fff' : '#4b5563',
                              fontSize: '11px',
                              fontWeight: 600,
                              cursor: consoleInput.trim() && !consoleRunning ? 'pointer' : 'default',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '4px',
                              transition: 'all 0.12s',
                            }}
                          >
                            Send ↵
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                );
              })()}

              {/* ── Interactive Terminal ── */}
              {detailsTab === 'terminal' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div>
                    <div style={{ fontSize: '11px', fontWeight: 500, textTransform: 'uppercase', letterSpacing: '0.07em', color: '#4b5563', marginBottom: '2px' }}>Interactive Shell</div>
                    <div style={{ fontSize: '12px', color: '#6b7280' }}>Execute shell commands inside the live container environment.</div>
                  </div>
                  <div style={{ backgroundColor: '#fafbfc', border: '1px solid #e2e5e9', borderRadius: '10px', overflow: 'hidden', display: 'flex', flexDirection: 'column', height: '380px' }}>
                    {/* Terminal header bar */}
                    <div style={{ height: '32px', backgroundColor: '#f7f8fa', borderBottom: '1px solid #e2e5e9', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#ef4444' }} />
                        <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#f59e0b' }} />
                        <div style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#22c55e' }} />
                        <span style={{ fontSize: '11px', color: '#4b5563', marginLeft: '8px', fontFamily: 'monospace' }}>container terminal</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <button
                          type="button"
                          onClick={() => setTerminalHistory(['$ clear', ''])}
                          disabled={terminalRunning}
                          style={{
                            padding: '1px 8px',
                            borderRadius: '4px',
                            backgroundColor: '#f1f3f5',
                            border: '1px solid #e2e5e9',
                            color: '#94a3b8',
                            fontSize: '10px',
                            fontFamily: 'monospace',
                            cursor: 'pointer',
                          }}
                          className="hover:bg-[#FFF4ED] hover:text-[#C25700]"
                        >
                          clear
                        </button>
                      </div>
                    </div>
                    <div ref={terminalScrollRef} style={{ flex: 1, padding: '12px 16px', overflowY: 'auto', fontFamily: '"JetBrains Mono", "Fira Code", monospace', fontSize: '12px', lineHeight: 1.7 }}>
                      {terminalHistory.map((line, idx) => (
                        <div key={idx} style={{ color: line.startsWith('$') ? '#c25700' : line.startsWith('Error') || line.startsWith('error') ? '#f87171' : line.startsWith('[System]') ? '#38bdf8' : '#4a5568', fontWeight: line.startsWith('$') ? 700 : 400, whiteSpace: 'pre-wrap' }}>
                          {line}
                        </div>
                      ))}
                      {terminalRunning && <div style={{ color: '#6b7280', display: 'flex', alignItems: 'center', gap: '8px' }}><Loader2 size={11} className="animate-spin" /> Executing...</div>}
                    </div>
                    <form onSubmit={handleTerminalSubmit} style={{ display: 'flex', alignItems: 'center', borderTop: '1px solid #e2e5e9', padding: '8px 14px', backgroundColor: '#fafbfc', gap: '8px' }}>
                      <span style={{ color: '#22c55e', fontFamily: 'monospace', fontSize: '13px', fontWeight: 700, userSelect: 'none' }}>❯</span>
                      <input type="text" value={terminalInput} onChange={e => setTerminalInput(e.target.value)} placeholder="Type shell command or input to running container..." disabled={terminalRunning}
                        style={{ flex: 1, backgroundColor: 'transparent', border: 'none', outline: 'none', color: '#1d1f20', fontFamily: '"JetBrains Mono", "Fira Code", monospace', fontSize: '12px' }} />
                      <button
                        type="submit"
                        disabled={!terminalInput.trim() || terminalRunning}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          backgroundColor: terminalInput.trim() && !terminalRunning ? '#f6821f' : '#f1f3f5',
                          border: 'none',
                          color: terminalInput.trim() && !terminalRunning ? '#fff' : '#4b5563',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: terminalInput.trim() && !terminalRunning ? 'pointer' : 'default',
                        }}
                      >
                        Send ↵
                      </button>
                    </form>
                  </div>
                </div>
              )}

              {/* ── Settings ── */}
              {detailsTab === 'settings' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '1200px' }}>
                  <form onSubmit={handleSaveSettings} style={{ backgroundColor: '#ffffff', border: '1px solid #e2e5e9', borderRadius: '12px', padding: '24px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: '#1d1f20' }}>Project Configuration</div>
                      {dockerfileChecking ? (
                        <span style={{ fontSize: '11px', color: '#6b7280', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <Loader2 size={12} className="animate-spin text-[#F6821F]" /> Checking deployment mode...
                        </span>
                      ) : dockerfileInfo?.hasDockerfile ? (
                        <span style={{ fontSize: '11px', fontWeight: 600, color: '#059669', backgroundColor: '#ECFDF5', border: '1px solid #A7F3D0', padding: '4px 10px', borderRadius: '9999px' }}>
                          Dockerfile detected on deployment ({dockerfileInfo.dockerfilePath || 'Dockerfile'})
                        </span>
                      ) : null}
                    </div>

                    {dockerfileInfo?.hasDockerfile && (
                      <div style={{ backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '8px', padding: '12px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
                        <div style={{ fontSize: '12px', color: '#92400E', lineHeight: 1.5 }}>
                          <strong>Deployed from Dockerfile:</strong> Your repository&apos;s <code style={{ fontFamily: 'monospace' }}>{dockerfileInfo.dockerfilePath || 'Dockerfile'}</code> controls install, build, and start steps{dockerfileInfo.exposedPort ? ` (EXPOSE ${dockerfileInfo.exposedPort})` : ''}. Manual build commands are hidden because they are not used.
                        </div>
                        {projectDetails?.githubRepo && (
                          <button
                            type="button"
                            onClick={() => {
                              setIssueTitle(`Update Dockerfile on branch ${editBranch || 'main'}`);
                              setIssueBody(`Please update \`${dockerfileInfo.dockerfilePath || 'Dockerfile'}\` on branch \`${editBranch || 'main'}\` for **${projectDetails.name}**.\n\n### Suggested Change\n- `);
                              setIssueModalOpen(true);
                            }}
                            style={{ height: '30px', padding: '0 12px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #F59E0B', color: '#92400E', fontSize: '11px', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}
                          >
                            Create GitHub Issue
                          </button>
                        )}
                      </div>
                    )}

                    {createdIssue && (
                      <div style={{ backgroundColor: '#ECFDF5', border: '1px solid #A7F3D0', borderRadius: '8px', padding: '10px 14px', fontSize: '12px', color: '#065F46', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                        <span>
                          Created GitHub Issue <strong>#{createdIssue.number}</strong>: {createdIssue.title}
                        </span>
                        <a href={createdIssue.htmlUrl} target="_blank" rel="noreferrer" style={{ color: '#0051C3', fontWeight: 600, textDecoration: 'underline', whiteSpace: 'nowrap' }}>
                          View on GitHub ↗
                        </a>
                      </div>
                    )}

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#4b5563', marginBottom: '6px' }}>Project Name</div>
                        <input type="text" required value={editName} onChange={e => setEditName(e.target.value)} placeholder="my-project"
                          style={{ width: '100%', height: '36px', padding: '0 12px', borderRadius: '7px', backgroundColor: '#f7f8fa', border: '1px solid #e2e5e9', color: '#1d1f20', fontSize: '13px', outline: 'none', boxSizing: 'border-box' }} />
                      </div>

                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#4b5563', marginBottom: '6px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <span>Git Branch</span>
                          {branchesLoading && <span style={{ fontSize: '10px', color: '#9ca3af', textTransform: 'none' }}>Loading branches...</span>}
                        </div>
                        {repoBranches.length > 0 ? (
                          <select
                            value={editBranch}
                            onChange={e => setEditBranch(e.target.value)}
                            style={{ width: '100%', height: '36px', padding: '0 10px', borderRadius: '7px', backgroundColor: '#f7f8fa', border: '1px solid #e2e5e9', color: '#1d1f20', fontSize: '13px', fontFamily: 'monospace', fontWeight: 500, outline: 'none', boxSizing: 'border-box' }}
                          >
                            {!repoBranches.some(b => b.name === editBranch) && editBranch && (
                              <option value={editBranch}>{editBranch}</option>
                            )}
                            {repoBranches.map(b => (
                              <option key={b.name} value={b.name}>{b.name}</option>
                            ))}
                          </select>
                        ) : (
                          <input type="text" required value={editBranch} onChange={e => setEditBranch(e.target.value)} placeholder="main"
                            style={{ width: '100%', height: '36px', padding: '0 12px', borderRadius: '7px', backgroundColor: '#f7f8fa', border: '1px solid #e2e5e9', color: '#1d1f20', fontSize: '13px', fontFamily: 'monospace', fontWeight: 500, outline: 'none', boxSizing: 'border-box' }} />
                        )}
                      </div>

                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#4b5563', marginBottom: '6px' }}>Root Directory</div>
                        <input type="text" value={editRootDir} onChange={e => setEditRootDir(e.target.value)} placeholder="e.g. frontend"
                          style={{ width: '100%', height: '36px', padding: '0 12px', borderRadius: '7px', backgroundColor: '#f7f8fa', border: '1px solid #e2e5e9', color: '#1d1f20', fontSize: '13px', fontFamily: 'monospace', fontWeight: 500, outline: 'none', boxSizing: 'border-box' }} />
                      </div>

                      <div>
                        <div style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#4b5563', marginBottom: '6px' }}>Target Port</div>
                        <input type="number" required value={String(editPort)} onChange={e => setEditPort(parseInt(e.target.value) || 3000)} placeholder="3000"
                          style={{ width: '100%', height: '36px', padding: '0 12px', borderRadius: '7px', backgroundColor: '#f7f8fa', border: '1px solid #e2e5e9', color: '#1d1f20', fontSize: '13px', fontFamily: 'monospace', fontWeight: 500, outline: 'none', boxSizing: 'border-box' }} />
                      </div>

                      {!dockerfileInfo?.hasDockerfile && (
                        <>
                          {[
                            { label: 'Install Command', value: editInstallCmd, setter: setEditInstallCmd, placeholder: 'npm install' },
                            { label: 'Build Command', value: editBuildCmd, setter: setEditBuildCmd, placeholder: 'npm run build' },
                            { label: 'Start Command', value: editStartCmd, setter: setEditStartCmd, placeholder: 'npm start' },
                          ].map(field => (
                            <div key={field.label}>
                              <div style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#4b5563', marginBottom: '6px' }}>{field.label}</div>
                              <input type="text" required value={field.value} onChange={e => field.setter(e.target.value)} placeholder={field.placeholder}
                                style={{ width: '100%', height: '36px', padding: '0 12px', borderRadius: '7px', backgroundColor: '#f7f8fa', border: '1px solid #e2e5e9', color: '#1d1f20', fontSize: '13px', fontFamily: 'monospace', fontWeight: 500, outline: 'none', boxSizing: 'border-box' }} />
                            </div>
                          ))}
                        </>
                      )}
                    </div>

                    {issueModalOpen && (
                      <div style={{ backgroundColor: '#f7f8fa', border: '1px solid #e2e5e9', borderRadius: '8px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, color: '#1d1f20' }}>
                          New GitHub Issue on <code style={{ fontFamily: 'monospace' }}>{projectDetails?.githubRepo}</code> (branch: <code style={{ fontFamily: 'monospace' }}>{editBranch || 'main'}</code>)
                        </div>
                        <input
                          type="text"
                          value={issueTitle}
                          onChange={e => setIssueTitle(e.target.value)}
                          placeholder="Issue title"
                          style={{ width: '100%', height: '34px', padding: '0 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #e2e5e9', fontSize: '12px', outline: 'none' }}
                        />
                        <textarea
                          rows={4}
                          value={issueBody}
                          onChange={e => setIssueBody(e.target.value)}
                          placeholder="Describe the Dockerfile or repository update needed..."
                          style={{ width: '100%', padding: '8px 10px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #e2e5e9', fontSize: '12px', fontFamily: 'monospace', outline: 'none' }}
                        />
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                          <button type="button" onClick={() => setIssueModalOpen(false)} style={{ height: '30px', padding: '0 12px', borderRadius: '6px', backgroundColor: '#ffffff', border: '1px solid #e2e5e9', fontSize: '11px', fontWeight: 600, color: '#4b5563', cursor: 'pointer' }}>
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={creatingIssue || !issueTitle.trim() || !issueBody.trim()}
                            onClick={handleCreateGithubIssue}
                            style={{ height: '30px', padding: '0 14px', borderRadius: '6px', backgroundColor: '#1d1f20', border: 'none', fontSize: '11px', fontWeight: 600, color: '#ffffff', cursor: 'pointer', opacity: creatingIssue ? 0.6 : 1 }}
                          >
                            {creatingIssue ? 'Creating...' : 'Submit Issue to GitHub'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingTop: '4px', borderTop: '1px solid #e2e5e9' }}>
                      <span style={{ fontSize: '11px', color: '#4b5563', flex: 1 }}>Repository: <strong style={{ color: '#4a5568' }}>{projectDetails?.githubRepo}</strong></span>
                      <button type="submit" disabled={settingsSaving}
                        style={{ height: '34px', padding: '0 18px', borderRadius: '7px', backgroundColor: '#f6821f', border: 'none', color: '#fff', fontSize: '12px', fontWeight: 600, cursor: 'pointer', opacity: settingsSaving ? 0.7 : 1, display: 'flex', alignItems: 'center', gap: '6px' }}>
                        {settingsSaving ? <><Loader2 size={12} className="animate-spin" /> Saving...</> : 'Save Settings'}
                      </button>
                    </div>
                  </form>

                  {/* GitOps */}
                  <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e5e9', borderRadius: '12px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Github size={15} style={{ color: '#6b7280' }} />
                      <span style={{ fontSize: '13px', fontWeight: 600, color: '#1d1f20' }}>GitOps Auto-Deployment</span>
                    </div>
                    <div style={{ fontSize: '12px', color: '#6b7280', lineHeight: 1.6 }}>Automatically trigger a rebuild on every push to your connected repository.</div>
                    <div style={{ backgroundColor: '#f7f8fa', border: '1px solid #e2e5e9', borderRadius: '8px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ fontSize: '10px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#4b5563' }}>Webhook URL</div>
                      <code style={{ fontFamily: 'monospace', fontSize: '12px', color: '#c25700' }}>{getApiBase()}/github/webhook</code>
                    </div>
                    <ol style={{ listStyleType: 'decimal', paddingLeft: '16px', fontSize: '12px', color: '#6b7280', lineHeight: 1.8, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <li>Go to your repo Settings → Webhooks → Add webhook</li>
                      <li>Paste the Webhook URL above as Payload URL</li>
                      <li>Set Content type to <code style={{ fontFamily: 'monospace', color: '#4a5568' }}>application/json</code></li>
                      <li>Select <strong>Just the push event</strong> and click Add webhook</li>
                    </ol>
                  </div>

                  {/* Danger Zone */}
                  <div style={{ border: '1px solid rgba(239,68,68,0.2)', backgroundColor: 'rgba(239,68,68,0.03)', borderRadius: '12px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#ef4444' }}>Danger Zone</div>
                    <div style={{ fontSize: '12px', color: '#6b7280', lineHeight: 1.6 }}>Permanently delete this project and stop its running Docker container. This action is irreversible.</div>
                    <button type="button" onClick={handleDeleteProject}
                      style={{ height: '34px', padding: '0 16px', borderRadius: '7px', backgroundColor: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#ef4444', fontSize: '12px', fontWeight: 600, cursor: 'pointer', alignSelf: 'flex-start' }}>
                      Delete Project
                    </button>
                  </div>
                </div>
              )}

            </div>
          </div>
        </div>
      )}

      {/* New Project Wizard Modal (Vercel/Railway Style) */}
      {wizardOpen && (
        <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-md z-50 flex items-center justify-center p-4 md:p-6 transition-all duration-300">
          <div className="bg-[#ffffff] border border-[#E2E5E9] rounded-2xl max-w-xl w-full shadow-2xl flex flex-col max-h-[85vh] overflow-hidden transform scale-100 transition-transform">
            
            {/* Modal Header */}
            <div className="p-5 border-b border-[#E2E5E9] flex items-center justify-between shrink-0 bg-[#FAFBFB]">
              <div>
                <h3 className="text-sm font-bold text-[#1D1F20] tracking-wide">Create a New Project</h3>
                <p className="text-[10px] text-[#6B7280] mt-0.5">Deploy your web application to production in seconds.</p>
              </div>
              <button
                type="button"
                onClick={() => setWizardOpen(false)}
                className="w-7 h-7 rounded-full bg-[#F7F8FA] hover:bg-[#F1F3F5] flex items-center justify-center text-[#6B7280] hover:text-[#1D1F20] transition-all text-xs"
              >
                ✕
              </button>
            </div>

            {/* Stepper indicator (Railway Style) */}
            <div className="px-6 py-4 bg-[#fafbfc] border-b border-[#E2E5E9] flex items-center justify-between shrink-0 text-[10px] font-bold tracking-wider uppercase">
              <div className="flex items-center gap-6 w-full justify-around">
                <span className={`flex items-center gap-1.5 ${wizardStep === 1 ? 'text-[#F6821F] font-extrabold' : 'text-[#6B7280]'}`}>
                  <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] ${wizardStep === 1 ? 'bg-[#FFF4ED] text-[#F6821F] border border-[#F6821F]/30' : 'bg-[#F1F3F5] text-[#6B7280] border border-[#E2E5E9]'}`}>1</span>
                  Import Repo
                </span>
                <span className="h-px bg-[#F7F8FA] flex-1 max-w-[40px]" />
                <span className={`flex items-center gap-1.5 ${wizardStep === 2 ? 'text-[#F6821F] font-extrabold' : 'text-[#6B7280]'}`}>
                  <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] ${wizardStep === 2 ? 'bg-[#FFF4ED] text-[#F6821F] border border-[#F6821F]/30' : 'bg-[#F1F3F5] text-[#6B7280] border border-[#E2E5E9]'}`}>2</span>
                  Configure
                </span>
                <span className="h-px bg-[#F7F8FA] flex-1 max-w-[40px]" />
                <span className={`flex items-center gap-1.5 ${wizardStep === 3 ? 'text-[#F6821F] font-extrabold' : 'text-[#6B7280]'}`}>
                  <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[9px] ${wizardStep === 3 ? 'bg-[#FFF4ED] text-[#F6821F] border border-[#F6821F]/30' : 'bg-[#F1F3F5] text-[#6B7280] border border-[#E2E5E9]'}`}>3</span>
                  Environment
                </span>
              </div>
            </div>

            {/* Modal Scrollable Container */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <form onSubmit={handleCreateProject} className="space-y-6">
                
                {/* STEP 1: SELECT REPOSITORY */}
                {wizardStep === 1 && (
                  <div className="space-y-5">
                    
                    {/* Project Name input */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">Project Name</label>
                      <input
                        type="text"
                        required
                        value={newProjectName}
                        onChange={(e) => setNewProjectName(e.target.value)}
                        placeholder="e.g. acme-landing-page"
                        className="w-full h-10 px-3 rounded-xl border border-[#E2E5E9] bg-[#FAFBFB] hover:border-[#E2E5E9] focus:border-[#F6821F]/50 text-xs text-[#1D1F20] placeholder-zinc-600 focus:outline-none transition-all"
                      />
                    </div>

                    {/* Mode Segmented Controls */}
                    <div className="flex items-center gap-2 p-1 bg-[#FAFBFB] border border-[#E2E5E9] rounded-xl">
                      <button
                        type="button"
                        onClick={() => setImportMode('browse')}
                        className={`flex-1 h-8 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                          importMode === 'browse'
                            ? 'bg-[#F6821F] text-white shadow-lg shadow-none'
                            : 'text-[#6B7280] hover:text-[#1D1F20] hover:bg-[#FAFBFB]'
                        }`}
                      >
                        <Github size={13} />
                        Connected Accounts ({githubInstallations.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setImportMode('direct')}
                        className={`flex-1 h-8 rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all ${
                          importMode === 'direct'
                            ? 'bg-[#F6821F] text-white shadow-lg shadow-none'
                            : 'text-[#6B7280] hover:text-[#1D1F20] hover:bg-[#FAFBFB]'
                        }`}
                      >
                        <Link2 size={13} />
                        Direct Git URL
                      </button>
                    </div>

                    {/* DIRECT GIT IMPORT MODE */}
                    {importMode === 'direct' && (
                      <div className="space-y-4 p-4 rounded-2xl border border-[#E2E5E9] bg-white/[0.01]">
                        <div className="space-y-1.5">
                          <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">
                            Repository URL or Path
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              value={directGitUrl}
                              onChange={(e) => setDirectGitUrl(e.target.value)}
                              placeholder="e.g. organization/repo or https://github.com/organization/repo"
                              className="w-full h-10 px-3 pl-9 rounded-xl border border-[#E2E5E9] bg-[#F7F8FA] text-xs text-[#1D1F20] placeholder-zinc-600 focus:outline-none focus:border-[#F6821F]/50"
                            />
                            <Github size={14} className="absolute left-3 top-3 text-[#6B7280]" />
                          </div>
                          <p className="text-[10px] text-[#6B7280]">
                            Paste any repository URL from your personal profile or any authorized organization.
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">
                              Branch
                            </label>
                            <input
                              type="text"
                              value={directBranch}
                              onChange={(e) => setDirectBranch(e.target.value)}
                              placeholder="main"
                              className="w-full h-9 px-3 rounded-xl border border-[#E2E5E9] bg-[#F7F8FA] text-xs text-[#1D1F20] placeholder-zinc-600 focus:outline-none focus:border-[#F6821F]/50 font-mono"
                            />
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">
                              Root Directory (Optional)
                            </label>
                            <input
                              type="text"
                              value={rootDir}
                              onChange={(e) => setRootDir(e.target.value)}
                              placeholder="/"
                              className="w-full h-9 px-3 rounded-xl border border-[#E2E5E9] bg-[#F7F8FA] text-xs text-[#1D1F20] placeholder-zinc-600 focus:outline-none focus:border-[#F6821F]/50 font-mono"
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!directGitUrl.trim() || detectingProject}
                          onClick={handleImportDirectGit}
                          className="w-full h-10 rounded-xl bg-[#F6821F] hover:bg-[#E06D0B] text-white font-bold text-xs transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-none"
                        >
                          {detectingProject ? (
                            <>
                              <Loader2 size={13} className="animate-spin" />
                              Detecting project framework & settings...
                            </>
                          ) : (
                            <>
                              Import & Configure
                              <ArrowRight size={13} />
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {/* BROWSE REPOSITORIES MODE */}
                    {importMode === 'browse' && (
                      <div className="space-y-3">
                        {!githubConnected && githubInstallations.length === 0 ? (
                          <div className="flex flex-col items-center justify-center p-8 text-center border border-dashed border-[#E2E5E9] rounded-2xl bg-white/[0.01] transition-all">
                            <div className="w-12 h-12 rounded-full bg-[#F7F8FA] flex items-center justify-center mb-4">
                              <Github size={24} className="text-[#4A5568]" />
                            </div>
                            <h4 className="text-xs font-bold text-[#1D1F20] mb-1.5">Connect GitHub Account or Organization</h4>
                            <p className="text-[10px] text-[#6B7280] max-w-sm mb-4 leading-relaxed">
                              Link the KH Cloud GitHub App to authorize repositories from your personal profile or organizations for automatic deployments.
                            </p>
                            <button
                              type="button"
                              onClick={() => openGithubAppInstall('install')}
                              disabled={githubConnecting}
                              className="h-9 px-5 rounded-xl bg-[#F6821F] hover:bg-[#E06D0B] text-white text-xs font-bold transition-all shadow-lg shadow-none active:scale-95 duration-100 flex items-center gap-2 disabled:opacity-60 disabled:cursor-wait"
                            >
                              {githubConnecting ? (
                                <>
                                  <Loader2 size={13} className="animate-spin" />
                                  Waiting for GitHub...
                                </>
                              ) : (
                                <>
                                  <Github size={13} />
                                  Install GitHub App
                                </>
                              )}
                            </button>
                            {(githubConnecting || githubLoading) && (
                              <p className="text-[10px] text-[#6B7280] mt-3 flex items-center gap-1.5 justify-center">
                                <Loader2 size={11} className="animate-spin text-[#F6821F]" />
                                {githubConnecting
                                  ? 'Complete install in the GitHub window — this will update automatically.'
                                  : 'Checking installation status...'}
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {/* Interactive Account & Organization Switcher Bar */}
                            <div className="relative">
                              <div className="flex items-center justify-between p-2.5 border border-[#E2E5E9] rounded-xl bg-white/[0.01] gap-2">
                                {/* Dropdown Trigger */}
                                <button
                                  type="button"
                                  onClick={() => setAccountDropdownOpen(!accountDropdownOpen)}
                                  className="flex items-center gap-2.5 min-w-0 flex-1 hover:bg-[#FAFBFB] p-1.5 rounded-lg transition-all text-left group"
                                >
                                  <div className="w-7 h-7 rounded-lg bg-[#FFF4ED] border border-[#F6821F]/20 flex items-center justify-center shrink-0 overflow-hidden">
                                    {selectedInstallationId === 'all' ? (
                                      <Globe size={13} className="text-[#F6821F]" />
                                    ) : (
                                      (() => {
                                        const cur = githubInstallations.find(i => i.installationId === selectedInstallationId);
                                        if (cur?.avatarUrl) {
                                          return <img src={cur.avatarUrl} alt="" className="w-full h-full object-cover" />;
                                        }
                                        return cur?.accountType === 'Organization' ? (
                                          <Building2 size={13} className="text-[#F6821F]" />
                                        ) : (
                                          <User size={13} className="text-[#F6821F]" />
                                        );
                                      })()
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                      <span className="text-[11px] font-bold text-[#1D1F20] truncate group-hover:text-[#1D1F20]">
                                        {selectedInstallationId === 'all' ? (
                                          'All Repositories'
                                        ) : (
                                          `@${githubInstallations.find(i => i.installationId === selectedInstallationId)?.accountLogin || githubAccount}`
                                        )}
                                      </span>
                                      <span className="text-[9px] px-1.5 py-0.5 rounded-md bg-[#F7F8FA] border border-[#E2E5E9] text-[#6B7280] font-medium shrink-0">
                                        {selectedInstallationId === 'all'
                                          ? `${githubInstallations.length} accounts`
                                          : githubInstallations.find(i => i.installationId === selectedInstallationId)?.accountType || 'Account'}
                                      </span>
                                    </div>
                                    <p className="text-[9px] text-[#6B7280] truncate">
                                      {selectedInstallationId === 'all'
                                        ? 'Showing repositories from all connected accounts & orgs'
                                        : `Filtered to @${githubInstallations.find(i => i.installationId === selectedInstallationId)?.accountLogin || githubAccount}`}
                                    </p>
                                  </div>
                                  <ChevronDown
                                    size={14}
                                    className={`text-[#6B7280] transition-transform duration-200 shrink-0 ${accountDropdownOpen ? 'rotate-180 text-[#F6821F]' : ''}`}
                                  />
                                </button>

                                {/* Quick Action Buttons */}
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openGithubAppInstall('install')}
                                    className="text-[10px] text-[#4A5568] hover:text-[#1D1F20] font-semibold transition-colors flex items-center gap-1 border border-[#E2E5E9] hover:border-[#E2E5E9] rounded-lg px-2.5 py-1.5 bg-[#FAFBFB] hover:bg-white/[0.04]"
                                    title="Connect another GitHub organization or account"
                                  >
                                    <Plus size={11} className="text-[#F6821F]" />
                                    Add org
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => fetchGithubRepos()}
                                    className="text-[10px] text-[#F6821F] hover:text-[#C25700] font-semibold transition-colors flex items-center gap-1 border border-[#E2E5E9] rounded-lg px-2.5 py-1.5 bg-[#FAFBFB]"
                                    title="Refresh repositories"
                                  >
                                    <RefreshCw size={11} className={githubLoading ? 'animate-spin' : ''} />
                                  </button>
                                </div>
                              </div>

                              {/* ACCOUNT & ORG SWITCHER DROPDOWN */}
                              {accountDropdownOpen && (
                                <>
                                  <div
                                    className="fixed inset-0 z-40"
                                    onClick={() => setAccountDropdownOpen(false)}
                                  />
                                  <div className="absolute top-full left-0 right-0 mt-2 z-50 rounded-xl border border-[#E2E5E9] bg-[#fafbfc] shadow-2xl p-2 space-y-1 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100">
                                    <div className="px-2.5 py-1 text-[9px] font-bold text-[#6B7280] uppercase tracking-wider">
                                      Switch Account or Organization
                                    </div>

                                    {/* Option: All Repositories */}
                                    <button
                                      type="button"
                                      onClick={() => handleSelectInstallation('all')}
                                      className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition-all ${
                                        selectedInstallationId === 'all'
                                          ? 'bg-[#FFF4ED] text-[#1D1F20] border border-[#F6821F]/20'
                                          : 'hover:bg-white/[0.03] text-[#4A5568]'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <div className="w-6 h-6 rounded-md bg-[#FFF4ED] flex items-center justify-center shrink-0">
                                          <Globe size={12} className="text-[#F6821F]" />
                                        </div>
                                        <div className="min-w-0">
                                          <div className="text-[11px] font-bold truncate">All Connected Repositories</div>
                                          <div className="text-[9px] text-[#6B7280]">Combine personal and organization repos</div>
                                        </div>
                                      </div>
                                      {selectedInstallationId === 'all' && (
                                        <Check size={13} className="text-[#F6821F] shrink-0" />
                                      )}
                                    </button>

                                    <div className="h-px bg-[#F7F8FA] my-1" />

                                    {/* List of Connected Accounts */}
                                    <div className="max-h-48 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
                                      {githubInstallations.map((inst) => {
                                        const isSelected = selectedInstallationId === inst.installationId;
                                        return (
                                          <div
                                            key={inst.installationId}
                                            onClick={() => handleSelectInstallation(inst.installationId)}
                                            className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition-all cursor-pointer ${
                                              isSelected
                                                ? 'bg-[#FFF4ED] text-[#1D1F20] border border-[#F6821F]/20'
                                                : 'hover:bg-white/[0.03] text-[#4A5568]'
                                            }`}
                                          >
                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                              <div className="w-6 h-6 rounded-md bg-[#F7F8FA] flex items-center justify-center shrink-0 overflow-hidden border border-[#E2E5E9]">
                                                {inst.avatarUrl ? (
                                                  <img src={inst.avatarUrl} alt="" className="w-full h-full object-cover" />
                                                ) : inst.accountType === 'Organization' ? (
                                                  <Building2 size={12} className="text-[#6B7280]" />
                                                ) : (
                                                  <User size={12} className="text-[#6B7280]" />
                                                )}
                                              </div>
                                              <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-1.5">
                                                  <span className="text-[11px] font-bold truncate">@{inst.accountLogin}</span>
                                                  <span className="text-[8px] px-1 rounded bg-[#F7F8FA] text-[#6B7280] uppercase font-semibold">
                                                    {inst.accountType === 'Organization' ? 'Org' : 'User'}
                                                  </span>
                                                </div>
                                              </div>
                                            </div>

                                            <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                                              <button
                                                type="button"
                                                onClick={() => openGithubAppInstall('manage', inst.installationId)}
                                                className="text-[9px] text-[#6B7280] hover:text-[#1D1F20] p-1 rounded hover:bg-[#F1F3F5] transition-colors"
                                                title="Configure repository permissions on GitHub"
                                              >
                                                <Settings size={11} />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={(e) => handleDisconnectInstallation(inst.installationId, e)}
                                                className="text-[9px] text-[#DC2626] hover:text-red-300 p-1 rounded hover:bg-red-500/10 transition-colors"
                                                title="Disconnect this account from this workspace"
                                              >
                                                <Trash2 size={11} />
                                              </button>
                                              {isSelected && (
                                                <Check size={13} className="text-[#F6821F]" />
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>

                                    <div className="h-px bg-[#F7F8FA] my-1" />

                                    {/* Add New Org / Account Link */}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAccountDropdownOpen(false);
                                        openGithubAppInstall('install');
                                      }}
                                      className="w-full flex items-center gap-2 p-2 rounded-lg text-left text-[11px] font-bold text-[#F6821F] hover:bg-[#FFF4ED] transition-all"
                                    >
                                      <Plus size={13} />
                                      Connect another GitHub Account / Org
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>

                            {/* Repo Search */}
                            <div className="relative">
                              <input
                                type="text"
                                placeholder="Search repositories..."
                                value={repoSearch}
                                onChange={(e) => setRepoSearch(e.target.value)}
                                className="w-full h-10 px-3 pl-9 rounded-xl border border-[#E2E5E9] bg-[#FAFBFB] hover:border-[#E2E5E9] focus:border-[#F6821F]/50 text-xs text-[#1D1F20] placeholder-zinc-600 focus:outline-none transition-all"
                              />
                              <Search size={14} className="absolute left-3 top-3 text-[#6B7280]" />
                            </div>

                            {/* Repo list container */}
                            {githubLoading ? (
                              <div className="h-40 flex flex-col items-center justify-center text-[#6B7280] text-xs">
                                <Loader2 className="w-6 h-6 animate-spin text-[#F6821F] mb-2" />
                                Loading your repositories...
                              </div>
                            ) : githubRepos.length === 0 ? (
                              <div className="h-40 flex flex-col items-center justify-center text-[#6B7280] text-xs text-center border border-[#E2E5E9] rounded-xl bg-white/[0.01] p-6">
                                <p className="font-semibold text-[#6B7280]">No repositories found</p>
                                <p className="text-[10px] text-[#6B7280] mt-1 max-w-[280px] leading-relaxed">
                                  Grant KH Cloud access to repositories on GitHub, or switch to another organization.
                                </p>
                                <div className="flex gap-3 mt-3">
                                  <button
                                    type="button"
                                    onClick={() => openGithubAppInstall('manage', selectedInstallationId !== 'all' ? selectedInstallationId : undefined)}
                                    className="text-[#F6821F] hover:underline text-[10px] font-bold"
                                  >
                                    Configure repos on GitHub →
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openGithubAppInstall('install')}
                                    className="text-[#6B7280] hover:underline text-[10px] font-bold"
                                  >
                                    + Add Organization →
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="max-h-64 overflow-y-auto grid grid-cols-1 gap-2 pr-1 custom-scrollbar">
                                {githubRepos
                                  .filter(repo =>
                                    repo.name.toLowerCase().includes(repoSearch.toLowerCase()) ||
                                    repo.fullName.toLowerCase().includes(repoSearch.toLowerCase()) ||
                                    (repo.accountLogin && repo.accountLogin.toLowerCase().includes(repoSearch.toLowerCase()))
                                  )
                                  .map(repo => (
                                    <div
                                      key={repo.fullName}
                                      className={`p-3 rounded-xl border flex items-center justify-between transition-all ${
                                        selectedRepo === repo.fullName
                                          ? 'border-[#F6821F]/50 bg-[#FFF4ED]'
                                          : 'border-[#E2E5E9] bg-white/[0.01] hover:border-[#E2E5E9] hover:bg-[#FAFBFB]'
                                      }`}
                                    >
                                      <div className="min-w-0 flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-lg bg-[#F7F8FA] border border-[#E2E5E9] flex items-center justify-center shrink-0 overflow-hidden">
                                          {repo.avatarUrl ? (
                                            <img src={repo.avatarUrl} alt="" className="w-full h-full object-cover" />
                                          ) : (
                                            <Github size={14} className="text-[#6B7280]" />
                                          )}
                                        </div>
                                        <div className="min-w-0">
                                          <div className="flex items-center gap-2">
                                            <h4 className="text-xs font-bold text-[#1D1F20] truncate leading-snug">{repo.fullName}</h4>
                                            {repo.accountLogin && (
                                              <span className="text-[8px] px-1.5 py-0.2 rounded bg-[#F7F8FA] text-[#6B7280] font-semibold shrink-0">
                                                @{repo.accountLogin}
                                              </span>
                                            )}
                                          </div>
                                          <p className="text-[9px] text-[#6B7280] flex items-center gap-1.5 mt-0.5">
                                            <span className="font-mono text-[#6B7280]">{repo.defaultBranch}</span>
                                            <span>•</span>
                                            <span>{repo.private ? 'Private' : 'Public'}</span>
                                            {repo.accountType && (
                                              <>
                                                <span>•</span>
                                                <span>{repo.accountType}</span>
                                              </>
                                            )}
                                          </p>
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        disabled={detectingProject}
                                        onClick={() => {
                                          if (!activeTeam) return;
                                          const finalName = newProjectName.trim() || repo.name;
                                          setNewProjectName(finalName);
                                          setSelectedRepo(repo.fullName);
                                          setSelectedBranch(repo.defaultBranch);
                                          
                                          setDetectingProject(true);
                                          apiRequest(`/github-app/repos/detect?teamId=${activeTeam.id}&repo=${encodeURIComponent(repo.fullName)}&branch=${encodeURIComponent(repo.defaultBranch)}&rootDir=${encodeURIComponent(rootDir)}`)
                                            .then(res => {
                                              setPort(res.port || 3000);
                                              setBuildCommand(res.buildCommand || 'npm run build');
                                              setStartCommand(res.startCommand || 'npm run start');
                                              setInstallCommand(res.installCommand || 'npm install');
                                              setWizardStep(2);
                                            })
                                            .catch(() => {
                                              setPort(3000);
                                              setBuildCommand('npm run build');
                                              setStartCommand('npm run start');
                                              setInstallCommand('npm install');
                                              setWizardStep(2);
                                            })
                                            .finally(() => {
                                              setDetectingProject(false);
                                            });
                                        }}
                                        className="cf-btn-primary cf-btn-sm shrink-0"
                                      >
                                        {detectingProject && selectedRepo === repo.fullName ? (
                                          <Loader2 size={10} className="animate-spin text-black" />
                                        ) : 'Import'}
                                      </button>
                                    </div>
                                  ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* STEP 2: CONFIGURE SETTINGS (Vercel collapsible Style) */}
                {wizardStep === 2 && (
                  <div className="space-y-5">
                    
                    {/* Selected Repository Card */}
                    <div className="p-3.5 border border-[#E2E5E9] rounded-xl bg-white/[0.01] flex items-center justify-between shrink-0">
                      <div className="flex items-center gap-2.5">
                        <Github size={14} className="text-[#F6821F]" />
                        <span className="text-[11px] font-bold text-[#1D1F20]">{selectedRepo}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setWizardStep(1)}
                        className="text-[10px] text-[#6B7280] hover:text-[#1D1F20] underline font-semibold"
                      >
                        Change Repo
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">Git Branch</label>
                          {wizardBranchesLoading && <span className="text-[10px] text-[#9CA3AF]">Loading...</span>}
                        </div>
                        {wizardBranches.length > 0 ? (
                          <select
                            value={selectedBranch}
                            onChange={(e) => setSelectedBranch(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl border border-[#E2E5E9] bg-[#FAFBFB] text-xs font-semibold text-[#1D1F20] focus:outline-none focus:border-[#F6821F]/50"
                          >
                            {!wizardBranches.some((b) => b.name === selectedBranch) && selectedBranch && (
                              <option value={selectedBranch}>{selectedBranch}</option>
                            )}
                            {wizardBranches.map((b) => (
                              <option key={b.name} value={b.name}>
                                {b.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            required
                            value={selectedBranch}
                            onChange={(e) => setSelectedBranch(e.target.value)}
                            className="w-full h-10 px-3 rounded-xl border border-[#E2E5E9] bg-[#FAFBFB] text-xs font-semibold text-[#1D1F20] focus:outline-none focus:border-[#F6821F]/50"
                          />
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">Target Port</label>
                        <input
                          type="number"
                          required
                          value={port}
                          onChange={(e) => setPort(parseInt(e.target.value))}
                          className="w-full h-10 px-3 rounded-xl border border-[#E2E5E9] bg-[#FAFBFB] text-xs font-semibold text-[#1D1F20] focus:outline-none focus:border-[#F6821F]/50"
                        />
                      </div>
                    </div>

                    {wizardDockerfileInfo?.hasDockerfile && (
                      <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2.5 text-[11px] text-[#065F46] flex items-center justify-between gap-2">
                        <span>
                          <strong>Dockerfile detected on deployment</strong> ({wizardDockerfileInfo.dockerfilePath || 'Dockerfile'}). Your Dockerfile will be used directly instead of manual build commands.
                        </span>
                      </div>
                    )}

                    {/* AI Auto-Analyze & Faster Deploy Guidance */}
                    <div className="rounded-xl border border-[#F6821F]/20 bg-[#FFF4ED] p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Sparkles size={14} className="text-[#F6821F]" />
                          <span className="text-xs font-bold text-[#1D1F20]">AI Deploy Optimizer</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              window.dispatchEvent(
                                new CustomEvent('kh-ai-open', {
                                  detail: {
                                    prompt: `Analyze my repo ${selectedRepo} (branch ${selectedBranch}) and help me configure and deploy it faster.`,
                                  },
                                }),
                              )
                            }
                            className="h-7 px-2.5 rounded-lg border border-[#E2E5E9] bg-white/[0.04] hover:bg-white/[0.08] text-[10px] font-semibold text-[#1D1F20] transition-all"
                          >
                            Ask AI Chat
                          </button>
                          <button
                            type="button"
                            onClick={runAiRepoAnalysis}
                            disabled={aiAnalyzingRepo || !selectedRepo}
                            className="h-7 px-3 rounded-lg bg-[#F6821F] hover:bg-[#E06D0B] text-white text-[10px] font-bold flex items-center gap-1.5 disabled:opacity-50 transition-all"
                          >
                            {aiAnalyzingRepo ? (
                              <>
                                <Loader2 size={11} className="animate-spin" />
                                Analyzing...
                              </>
                            ) : (
                              <>
                                <Sparkles size={11} />
                                AI Auto-Analyze
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {aiRepoAnalysis && (
                        <div className="space-y-2 text-[11px] text-[#4A5568] border-t border-[#F6821F]/15 pt-2.5">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[#C25700]">
                              Detected: {aiRepoAnalysis.framework} (Port {aiRepoAnalysis.port})
                            </span>
                          </div>
                          {aiRepoAnalysis.aiSummary && (
                            <p className="text-[#4A5568] leading-relaxed whitespace-pre-wrap">{aiRepoAnalysis.aiSummary}</p>
                          )}
                          {Array.isArray(aiRepoAnalysis.fasterDeployTips) && aiRepoAnalysis.fasterDeployTips.length > 0 && (
                            <ul className="list-disc pl-4 space-y-1 text-[#4A5568]">
                              {aiRepoAnalysis.fasterDeployTips.map((tip: string, tIdx: number) => (
                                <li key={tIdx}>{tip}</li>
                              ))}
                            </ul>
                          )}
                          {Array.isArray(aiRepoAnalysis.recommendedSnippets) &&
                            aiRepoAnalysis.recommendedSnippets.map((snip: any, sIdx: number) => (
                              <div key={sIdx} className="rounded-lg bg-[#F7F8FA] border border-[#E2E5E9] p-2 space-y-1">
                                <div className="flex items-center justify-between text-[10px] text-[#C25700] font-semibold">
                                  <span>Add `{snip.filename}` to deploy faster</span>
                                  <button
                                    type="button"
                                    onClick={() => navigator.clipboard?.writeText(snip.content)}
                                    className="px-2 py-0.5 rounded bg-[#F1F3F5] hover:bg-white/20 text-[#1D1F20]"
                                  >
                                    Copy
                                  </button>
                                </div>
                                <pre className="text-[10px] text-[#6B7280] overflow-x-auto">{snip.content}</pre>
                              </div>
                            ))}
                        </div>
                      )}
                    </div>

                    {/* Collapsible Build and Output Settings */}
                    <div className="border border-[#E2E5E9] rounded-xl overflow-hidden bg-white/[0.01]">
                      <button
                        type="button"
                        onClick={() => setBuildSettingsOpen(!buildSettingsOpen)}
                        className="w-full h-11 px-4 flex items-center justify-between text-xs font-bold text-[#4A5568] hover:bg-[#FAFBFB] transition-all"
                      >
                        <span className="flex items-center gap-2">
                          ⚡ Build and Output Settings
                        </span>
                        <span className="text-[10px] text-[#6B7280] font-semibold">{buildSettingsOpen ? 'Hide Override' : 'Show Override'}</span>
                      </button>
                      
                      {buildSettingsOpen && (
                        <div className="p-4 border-t border-[#E2E5E9] space-y-4 bg-[#FAFBFB]">
                          
                          <div className="space-y-1.5">
                            <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">Root Directory</label>
                            <div className="flex gap-2">
                              <input
                                type="text"
                                placeholder="e.g. frontend (leave blank for root)"
                                value={rootDir}
                                onChange={(e) => setRootDir(e.target.value)}
                                className="flex-1 h-10 px-3 rounded-xl border border-[#E2E5E9] bg-[#FAFBFB] text-xs font-semibold text-[#1D1F20] focus:outline-none focus:border-[#F6821F]/50"
                              />
                              <button
                                type="button"
                                onClick={reDetectProjectConfig}
                                disabled={detectingProject}
                                className="h-10 px-4 rounded-xl border border-[#E2E5E9] hover:bg-[#F7F8FA] text-[10px] font-bold text-[#6B7280] hover:text-[#1D1F20] transition-all disabled:opacity-50 shrink-0 flex items-center gap-1.5"
                              >
                                {detectingProject ? (
                                  <>
                                    <Loader2 size={10} className="animate-spin text-[#F6821F]" />
                                    Scanning...
                                  </>
                                ) : 'Detect Config'}
                              </button>
                            </div>
                          </div>

                          {!wizardDockerfileInfo?.hasDockerfile && (
                            <>
                              <div className="space-y-1.5">
                                <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">Install Command</label>
                                <input
                                  type="text"
                                  required
                                  value={installCommand}
                                  onChange={(e) => setInstallCommand(e.target.value)}
                                  className="w-full h-10 px-3 rounded-xl border border-[#E2E5E9] bg-[#FAFBFB] text-xs font-semibold text-[#1D1F20] focus:outline-none focus:border-[#F6821F]/50"
                                />
                              </div>

                              <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1.5">
                                  <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">Build Command</label>
                                  <input
                                    type="text"
                                    required
                                    value={buildCommand}
                                    onChange={(e) => setBuildCommand(e.target.value)}
                                    className="w-full h-10 px-3 rounded-xl border border-[#E2E5E9] bg-[#FAFBFB] text-xs font-semibold text-[#1D1F20] focus:outline-none focus:border-[#F6821F]/50"
                                  />
                                </div>
                                <div className="space-y-1.5">
                                  <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">Start Command</label>
                                  <input
                                    type="text"
                                    required
                                    value={startCommand}
                                    onChange={(e) => setStartCommand(e.target.value)}
                                    className="w-full h-10 px-3 rounded-xl border border-[#E2E5E9] bg-[#FAFBFB] text-xs font-semibold text-[#1D1F20] focus:outline-none focus:border-[#F6821F]/50"
                                  />
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex justify-between pt-4 border-t border-[#E2E5E9]">
                      <button
                        type="button"
                        onClick={() => setWizardStep(1)}
                        className="h-9 px-4 rounded-xl bg-[#F7F8FA] hover:bg-[#F1F3F5] text-xs font-bold text-[#4A5568]"
                      >
                        Back
                      </button>
                      <button
                        type="button"
                        onClick={() => setWizardStep(3)}
                        className="h-9 px-5 rounded-xl bg-[#F6821F] hover:bg-[#E06D0B] text-white font-bold text-xs active:scale-95 shadow-lg shadow-none transition-all"
                      >
                        Configure Environment
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 3: ENVIRONMENT VARIABLES */}
                {wizardStep === 3 && (
                  <div className="space-y-5">
                    
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">Paste .env file contents (Optional)</label>
                        <span className="text-[9px] text-[#6B7280] font-semibold">Auto-parsed into variables</span>
                      </div>
                      <textarea
                        value={rawEnvText}
                        onChange={(e) => setRawEnvText(e.target.value)}
                        placeholder="DATABASE_URL=postgresql://user:pass@host/db&#10;PORT=3000&#10;API_KEY=mysecretkey"
                        className="w-full h-36 p-3.5 rounded-xl border border-[#E2E5E9] bg-[#FAFBFB] text-xs font-mono text-[#1D1F20] placeholder-zinc-700 resize-none focus:outline-none focus:border-[#F6821F]/50 focus:bg-white/[0.03] transition-all"
                      />
                    </div>

                    {parsedEnvVars.length > 0 && (
                      <div className="space-y-2">
                        <label className="text-[10px] text-[#6B7280] font-bold uppercase tracking-wider block">Parsed Key-Value Pairs ({parsedEnvVars.length})</label>
                        <div className="max-h-36 overflow-y-auto border border-[#E2E5E9] rounded-xl p-3 bg-[#F7F8FA] space-y-1.5 pr-1 custom-scrollbar">
                          {parsedEnvVars.map((ev, idx) => (
                            <div key={idx} className="flex items-center justify-between text-[10px] bg-[#FAFBFB] border border-[#E2E5E9] px-3 py-1.5 rounded-lg">
                              <span className="font-mono text-[#F6821F] font-bold">{ev.key}</span>
                              <span className="font-mono text-[#6B7280] truncate max-w-[220px]">{ev.value}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex justify-between pt-4 border-t border-[#E2E5E9]">
                      <button
                        type="button"
                        onClick={() => setWizardStep(2)}
                        className="h-9 px-4 rounded-xl bg-[#F7F8FA] hover:bg-[#F1F3F5] text-xs font-bold text-[#4A5568]"
                      >
                        Back
                      </button>
                      <button
                        type="submit"
                        className="h-9 px-6 rounded-xl bg-[#F6821F] hover:bg-[#E06D0B] text-white font-bold text-xs active:scale-95 shadow-xl shadow-none transition-all flex items-center gap-1.5"
                      >
                        🚀 Deploy Container
                      </button>
                    </div>
                  </div>
                )}
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Deployment Logs Console Modal */}
      {logsOpen && (() => {
        const logDepMeta = selectedLogDeployment ? getDeployTriggerMeta(selectedLogDeployment) : null;
        return (
          <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] z-50 flex items-center justify-center p-4 sm:p-6">
            <div className="bg-white rounded-xl max-w-3xl w-full h-[560px] border border-[#E5E7EB] shadow-2xl flex flex-col overflow-hidden">
              <div className="h-14 border-b border-[#E5E7EB] px-5 flex items-center justify-between shrink-0 bg-white">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Terminal size={16} className="text-[#F6821F] shrink-0" />
                  <h3 className="text-[14px] font-semibold text-[#1D1F20] truncate">Deployment Build Logs</h3>
                  <StatusBadge tone={logStatus === 'READY' ? 'green' : logStatus === 'FAILED' ? 'red' : 'accent'}>
                    {logStatus || 'BUILDING'}
                  </StatusBadge>
                </div>
                <button
                  type="button"
                  onClick={() => setLogsOpen(false)}
                  className="text-[#6B7280] hover:text-[#1D1F20] p-1 rounded-md transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Deployment Attribution Header Strip */}
              {selectedLogDeployment && logDepMeta && (
                <div className="px-5 py-3 border-b border-[#E5E7EB] bg-[#F9FAFB] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12px] shrink-0">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">Source</div>
                    <div>{renderDeploySourceBadge(logDepMeta.kind)}</div>
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">Triggered By</div>
                    <div className="font-semibold text-[#1D1F20] truncate">{logDepMeta.actor}</div>
                    {logDepMeta.commitAuthor && logDepMeta.commitAuthor.toLowerCase() !== logDepMeta.actor.toLowerCase() && (
                      <div className="text-[11px] text-[#6B7280] truncate">Author: {logDepMeta.commitAuthor}</div>
                    )}
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">Commit &amp; Branch</div>
                    <div className="flex items-center gap-1.5 font-mono text-[11.5px] text-[#1D1F20] truncate">
                      <span>{selectedLogDeployment.commitHash || selectedLogDeployment.id?.slice(0, 7) || '—'}</span>
                      <span className="text-[#9CA3AF]">·</span>
                      <span className="text-[#4B5563]">{selectedLogDeployment.branch || projectDetails?.branch || 'main'}</span>
                    </div>
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#6B7280]">Deployed At</div>
                    <div className="text-[#1D1F20] tabular-nums inline-flex items-center gap-1 truncate">
                      <Clock size={11} className="text-[#9CA3AF] shrink-0" />
                      <span>
                        {selectedLogDeployment.createdAt
                          ? new Date(selectedLogDeployment.createdAt).toLocaleString()
                          : 'Just now'}
                      </span>
                    </div>
                    {typeof selectedLogDeployment.buildDuration === 'number' && (
                      <div className="text-[11px] text-[#6B7280] tabular-nums">
                        Duration: {selectedLogDeployment.buildDuration}s
                      </div>
                    )}
                  </div>
                  <div className="sm:col-span-2 lg:col-span-4 pt-2 border-t border-[#E5E7EB] text-[12px] text-[#374151] truncate">
                    <span className="text-[#6B7280] font-medium">Reason: </span>
                    <span>{selectedLogDeployment.commitMessage || logDepMeta.reason}</span>
                    {selectedLogDeployment.commitMessage && (
                      <span className="text-[#6B7280]"> ({logDepMeta.reason})</span>
                    )}
                  </div>
                </div>
              )}

              <div className="flex-1 bg-[#FAFBFB] p-5 font-mono text-[12px] text-[#1D1F20] overflow-y-auto leading-relaxed select-text whitespace-pre-wrap">
                {buildLogs || 'Awaiting log feed...'}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Delete Project Confirmation Modal */}
      {deleteConfirmOpen && (
        <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] z-50 flex items-center justify-center p-6">
          <div style={{ backgroundColor: "#ffffff", border: "1px solid #e2e5e9", borderRadius: "14px" }} className="p-6 rounded-2xl max-w-md w-full border border-[#E2E5E9] shadow-2xl space-y-4 text-left">
            <h3 className="text-sm font-bold text-[#DC2626]">Delete Project</h3>
            <p className="text-[11px] text-[#6B7280] leading-relaxed">
              This action **cannot be undone**. This will permanently delete the project **{projectDetails?.name}**, all associated deployments, database logs, and stop the running Docker container on the host VPS.
            </p>
            <div className="space-y-1.5 bg-red-500/5 border border-red-500/10 p-3.5 rounded-xl">
              <span className="text-[10px] text-[#6B7280] block leading-normal">
                To confirm deletion, please type the project name <code className="text-[#1D1F20] font-bold select-all bg-[#F7F8FA] px-1.5 py-0.5 rounded font-mono">{projectDetails?.name}</code> in the box below:
              </span>
            </div>
            <input
              type="text"
              value={deleteConfirmInput}
              onChange={(e) => setDeleteConfirmInput(e.target.value)}
              placeholder={projectDetails?.name}
              className="w-full h-10 px-3 rounded-xl glass-input text-xs font-semibold text-[#1D1F20] focus:outline-none"
            />
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteConfirmOpen(false);
                  setDeleteConfirmInput('');
                }}
                className="h-9 px-4 rounded-lg bg-[#F7F8FA] hover:bg-[#F1F3F5] text-xs font-semibold text-[#4A5568] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteConfirmInput !== projectDetails?.name}
                onClick={confirmDeleteProject}
                className="h-9 px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] disabled:bg-[#F1F3F5] disabled:text-[#9CA3AF] text-white font-semibold text-xs transition-colors"
              >
                Permanently Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
