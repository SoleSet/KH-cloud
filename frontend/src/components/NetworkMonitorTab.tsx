'use client';

import React, { useState, useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest } from '@/lib/api';
import {
  Wifi,
  Globe,
  ShieldAlert,
  RefreshCw,
  Trash2,
  Search,
  Lock,
  Unlock,
  Clock,
  Loader2,
  BarChart2,
  PieChart as PieIcon,
  Radio,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { useDialog } from './CustomDialogProvider';
import { StatCard, StatusBadge, StatCardSkeleton, TableSkeleton } from './ui';

export default function NetworkMonitorTab({ projectId }: { projectId: string }) {
  const { user } = useAppStore();
  const { confirm, alert } = useDialog();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState<any | null>(null);

  // Search filters
  const [ipSearch, setIpSearch] = useState('');
  const [logSearch, setLogSearch] = useState('');

  // Auto-refresh state (default ON for live tracking)
  const [autoRefresh, setAutoRefresh] = useState(true);

  // Action pending state
  const [actionIp, setActionIp] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState(false);

  const fetchStats = async (isManual = false) => {
    if (!user || !projectId) return;
    if (isManual) setRefreshing(true);
    try {
      const data = await apiRequest(`/projects/${projectId}/network?userId=${user.id}`);
      setStats(data);
    } catch (err: any) {
      console.error('Failed to load network stats:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, [user, projectId]);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchStats();
    }, 5000);
    return () => clearInterval(interval);
  }, [autoRefresh, user, projectId]);

  const handleCleanLogs = async () => {
    if (!user) return;
    const confirmed = await confirm({
      title: 'Prune Old Network Logs',
      message: 'This will purge all network request logs older than 7 days. Continue?',
      confirmText: 'Purge Old Logs',
      isDanger: false,
    });
    if (!confirmed) return;

    setCleaning(true);
    try {
      const res = await apiRequest(`/admin/network/clean?adminUserId=${user.id}`, {
        method: 'POST',
      });
      alert({
        title: 'Cleanup Complete',
        message: res.message || 'Old logs purged successfully.',
        type: 'success',
      });
      fetchStats(true);
    } catch (err: any) {
      alert({
        title: 'Cleanup Failed',
        message: err.message || 'Failed to prune old logs.',
        type: 'error',
      });
    } finally {
      setCleaning(false);
    }
  };

  const handleToggleBan = async (ip: string, isCurrentlyBanned: boolean) => {
    if (!user) return;
    const actionText = isCurrentlyBanned ? 'unban' : 'ban';
    const confirmed = await confirm({
      title: `${isCurrentlyBanned ? 'Unban' : 'Ban'} IP Address`,
      message: `Are you sure you want to ${actionText} IP ${ip}?`,
      confirmText: isCurrentlyBanned ? 'Unban IP' : 'Ban IP',
      isDanger: !isCurrentlyBanned,
    });
    if (!confirmed) return;

    setActionIp(ip);
    try {
      if (isCurrentlyBanned) {
        await apiRequest(`/admin/network/ban/${ip}?adminUserId=${user.id}`, {
          method: 'DELETE',
        });
        alert({ title: 'IP Unbanned', message: `IP ${ip} has been unbanned.`, type: 'success' });
      } else {
        await apiRequest(`/admin/network/ban/${ip}?adminUserId=${user.id}`, {
          method: 'POST',
        });
        alert({ title: 'IP Banned', message: `IP ${ip} has been manually banned.`, type: 'success' });
      }
      fetchStats(true);
    } catch (err: any) {
      alert({ title: 'Action Failed', message: err.message || 'Failed to update IP ban status.', type: 'error' });
    } finally {
      setActionIp(null);
    }
  };

  if (loading && !stats) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
          <StatCardSkeleton />
        </div>
        <TableSkeleton rows={5} cols={4} />
      </div>
    );
  }

  const overview = stats?.overview || {};
  const dailyTrends = stats?.dailyTrends || [];
  const statusDist = stats?.statusDistribution || {};
  const topIps = (stats?.topIps || []).filter((item: any) =>
    item.ip.toLowerCase().includes(ipSearch.toLowerCase()) ||
    (item.lastPath && item.lastPath.toLowerCase().includes(ipSearch.toLowerCase()))
  );
  const recentLogs = (stats?.recentLogs || []).filter((item: any) =>
    item.ip.toLowerCase().includes(logSearch.toLowerCase()) ||
    item.path.toLowerCase().includes(logSearch.toLowerCase())
  );

  const statusChartData = [
    { name: '2xx Success', count: statusDist['2xx'] || 0, color: '#16A34A' },
    { name: '3xx Redirect', count: statusDist['3xx'] || 0, color: '#0051C3' },
    { name: '4xx Client Err', count: statusDist['4xx'] || 0, color: '#D97706' },
    { name: '429 Rate Limit', count: statusDist['429'] || 0, color: '#F6821F' },
    { name: '5xx Server Err', count: statusDist['5xx'] || 0, color: '#DC2626' },
  ];

  const getMethodBadgeClasses = (method: string) => {
    switch ((method || '').toUpperCase()) {
      case 'GET':
        return 'bg-[#EFF6FF] text-[#0051C3] border-[#BFDBFE]';
      case 'POST':
        return 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]';
      case 'DELETE':
        return 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]';
      default:
        return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
    }
  };

  const getStatusBadgeClasses = (code: number) => {
    if (code === 429) return 'bg-[#FFF4ED] text-[#C25700] border-[#F6821F]/30';
    if (code >= 500) return 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]';
    if (code >= 400) return 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
    if (code >= 300) return 'bg-[#EFF6FF] text-[#0051C3] border-[#BFDBFE]';
    return 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]';
  };

  return (
    <div className="space-y-5">
      {/* Compact Live Toolbar (no duplicate PageHeader inside ProjectsTab) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <StatusBadge tone={autoRefresh ? 'green' : 'neutral'}>
            <span className="inline-flex items-center gap-1">
              {autoRefresh ? 'Live Tracking' : 'Live Paused'}
            </span>
          </StatusBadge>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-white border border-[#E5E7EB] text-[#4B5563]">
            <Clock size={12} className="text-[#9CA3AF]" />
            <span>7-Day Auto Retention</span>
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setAutoRefresh((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md border text-[12.5px] font-medium transition-colors ${
              autoRefresh
                ? 'bg-[#FFF4ED] border-[#F6821F]/30 text-[#C25700]'
                : 'bg-white border-[#E5E7EB] text-[#4B5563] hover:bg-[#F9FAFB]'
            }`}
          >
            <Radio size={13} className={autoRefresh ? 'text-[#F6821F]' : 'text-[#9CA3AF]'} />
            <span>{autoRefresh ? 'Auto Live (5s)' : 'Live Polling Off'}</span>
          </button>

          <button
            type="button"
            onClick={() => fetchStats(true)}
            disabled={refreshing}
            className="cf-btn-secondary cf-btn-sm"
          >
            <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>

          {user?.role === 'ADMIN' && (
            <button
              type="button"
              onClick={handleCleanLogs}
              disabled={cleaning}
              className="cf-btn-secondary cf-btn-sm border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]"
            >
              {cleaning ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
              <span>Prune Logs (&gt;7d)</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Requests (7D)"
          value={(overview.totalRequests7d || 0).toLocaleString()}
          icon={<Globe size={15} className="text-[#0051C3]" />}
          hint={
            <>
              <strong className="text-[#0051C3] tabular-nums">
                {(overview.totalRequests24h || 0).toLocaleString()}
              </strong>{' '}
              in last 24 hours
            </>
          }
        />
        <StatCard
          label="Unique IPs (7D)"
          value={(overview.uniqueIps7d || 0).toLocaleString()}
          icon={<Wifi size={15} className="text-[#F6821F]" />}
          hint={
            <>
              <strong className="text-[#C25700] tabular-nums">
                {(overview.uniqueIps24h || 0).toLocaleString()}
              </strong>{' '}
              active in 24 hours
            </>
          }
        />
        <StatCard
          label="Rate Limited (429)"
          value={(overview.rateLimitedCount7d || 0).toLocaleString()}
          accent={overview.rateLimitedCount7d > 0 ? 'orange' : 'default'}
          icon={<ShieldAlert size={15} className="text-[#D97706]" />}
          hint="Blocked by rate limits"
        />
        <StatCard
          label="Active IP Bans"
          value={overview.activeBansCount || 0}
          accent={overview.activeBansCount > 0 ? 'red' : 'green'}
          icon={<Lock size={15} />}
          hint={overview.activeBansCount > 0 ? 'Enforced in edge firewall' : 'All IPs clear'}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-[14.5px] font-semibold text-[#1D1F20]">7-Day Request Volume</h3>
              <p className="text-[12.5px] text-[#6B7280] mt-0.5">
                Daily breakdown of total requests and unique IPs.
              </p>
            </div>
            <BarChart2 size={16} className="text-[#F6821F] shrink-0" />
          </div>
          <div className="w-full h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyTrends} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="cfRequestsFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#F6821F" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#F6821F" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="cfIpsFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0051C3" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0051C3" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                <XAxis dataKey="date" stroke="#9CA3AF" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#9CA3AF" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E5E7EB',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#1D1F20',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.06)',
                  }}
                />
                <Area type="monotone" dataKey="requests" name="Total Requests" stroke="#F6821F" strokeWidth={2} fillOpacity={1} fill="url(#cfRequestsFill)" />
                <Area type="monotone" dataKey="uniqueIps" name="Unique IPs" stroke="#0051C3" strokeWidth={2} fillOpacity={1} fill="url(#cfIpsFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-[#E5E7EB] rounded-lg p-5 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
          <div className="flex items-start justify-between gap-2 mb-4">
            <div>
              <h3 className="text-[14.5px] font-semibold text-[#1D1F20]">HTTP Status Code Distribution</h3>
              <p className="text-[12.5px] text-[#6B7280] mt-0.5">
                Response status breakdown over the 7-day retention window.
              </p>
            </div>
            <PieIcon size={16} className="text-[#16A34A] shrink-0" />
          </div>
          <div className="w-full h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={statusChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                <XAxis dataKey="name" stroke="#9CA3AF" fontSize={10.5} tickLine={false} axisLine={false} />
                <YAxis stroke="#9CA3AF" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E5E7EB',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#1D1F20',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.06)',
                  }}
                />
                <Bar dataKey="count" name="Count" radius={[4, 4, 0, 0]}>
                  {statusChartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Hitting IPs Table Card */}
      <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
        <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-semibold text-[#1D1F20]">
              Top Hitting IP Addresses <span className="text-[#6B7280] font-normal">({topIps.length})</span>
            </h3>
            <p className="text-[12.5px] text-[#6B7280] mt-0.5">
              Client IPs ranked by request volume across the 7-day window.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="text"
              placeholder="Search IP or path..."
              value={ipSearch}
              onChange={(e) => setIpSearch(e.target.value)}
              className="cf-input h-8 pl-9 pr-3 text-[13px]"
            />
          </div>
        </div>

        {topIps.length === 0 ? (
          <div className="py-12 px-5 text-center text-[13px] text-[#6B7280]">
            No IP traffic recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="cf-table">
              <thead>
                <tr>
                  <th>IP Address</th>
                  <th>Total Hits (7d)</th>
                  <th>24h Hits</th>
                  <th>Status Breakdown</th>
                  <th>Last Endpoint</th>
                  <th>Last Seen</th>
                  {user?.role === 'ADMIN' && <th className="text-right">Action</th>}
                </tr>
              </thead>
              <tbody>
                {topIps.map((item: any, idx: number) => {
                  const isBanned = item.isBanned;
                  return (
                    <tr
                      key={item.ip}
                      className={isBanned ? 'bg-[#FEF2F2]/60' : 'hover:bg-[#FAFBFB] transition-colors'}
                    >
                      <td className="whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <span className="text-[11.5px] text-[#9CA3AF] w-5 tabular-nums">#{idx + 1}</span>
                          <code className="font-mono text-[12.5px] font-semibold text-[#C25700]">
                            {item.ip}
                          </code>
                          {isBanned && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FEE2E2] text-[#B91C1C]">
                              BANNED ({Math.ceil(item.banExpiresInSeconds / 60)}m)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="font-semibold text-[#1D1F20] tabular-nums">
                        {item.totalHits.toLocaleString()}
                      </td>
                      <td className="text-[#374151] tabular-nums">
                        {item.hits24h.toLocaleString()}
                      </td>
                      <td>
                        <div className="inline-flex items-center gap-1.5 flex-wrap">
                          {item.status2xx > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#DCFCE7] text-[#15803D] tabular-nums">
                              2xx: {item.status2xx}
                            </span>
                          )}
                          {item.status4xx > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FEF3C7] text-[#B45309] tabular-nums">
                              4xx: {item.status4xx}
                            </span>
                          )}
                          {item.status429 > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FFF4ED] text-[#C25700] tabular-nums">
                              429: {item.status429}
                            </span>
                          )}
                          {item.status5xx > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#FEE2E2] text-[#B91C1C] tabular-nums">
                              5xx: {item.status5xx}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="font-mono text-[12px] text-[#374151] max-w-[220px] truncate">
                        {item.lastPath}
                      </td>
                      <td className="text-[#6B7280] text-[12px] whitespace-nowrap tabular-nums">
                        {new Date(item.lastSeen).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </td>
                      {user?.role === 'ADMIN' && (
                        <td className="text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleToggleBan(item.ip, isBanned)}
                            disabled={actionIp === item.ip}
                            className={`cf-btn-secondary cf-btn-sm ${
                              isBanned
                                ? 'border-[#BBF7D0] text-[#15803D] hover:bg-[#F0FDF4]'
                                : 'border-[#FECACA] text-[#DC2626] hover:bg-[#FEF2F2]'
                            }`}
                          >
                            {actionIp === item.ip ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : isBanned ? (
                              <Unlock size={12} />
                            ) : (
                              <Lock size={12} />
                            )}
                            <span>{isBanned ? 'Unban' : 'Ban'}</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Request Feed Table Card */}
      <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
        <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[15px] font-semibold text-[#1D1F20]">
              Recent Request Feed <span className="text-[#6B7280] font-normal">({recentLogs.length})</span>
            </h3>
            <p className="text-[12.5px] text-[#6B7280] mt-0.5">
              Latest 50 requests captured by the edge monitoring interceptor.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
            <input
              type="text"
              placeholder="Filter path or IP..."
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              className="cf-input h-8 pl-9 pr-3 text-[13px]"
            />
          </div>
        </div>

        {recentLogs.length === 0 ? (
          <div className="py-12 px-5 text-center text-[13px] text-[#6B7280]">
            No recent requests matching filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="cf-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Method</th>
                  <th>Path</th>
                  <th>Status</th>
                  <th>Client IP</th>
                  <th className="text-right">Latency</th>
                </tr>
              </thead>
              <tbody>
                {recentLogs.map((log: any) => (
                  <tr key={log.id} className="hover:bg-[#FAFBFB] transition-colors">
                    <td className="text-[#6B7280] text-[12px] whitespace-nowrap tabular-nums">
                      {new Date(log.createdAt).toLocaleTimeString()}
                    </td>
                    <td>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold font-mono border ${getMethodBadgeClasses(log.method)}`}
                      >
                        {log.method}
                      </span>
                    </td>
                    <td className="font-mono text-[12.5px] text-[#1D1F20] max-w-sm truncate">
                      {log.path}
                    </td>
                    <td>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold font-mono border tabular-nums ${getStatusBadgeClasses(log.statusCode)}`}
                      >
                        {log.statusCode}
                      </span>
                    </td>
                    <td className="font-mono text-[12.5px] text-[#C25700] whitespace-nowrap">
                      {log.ip}
                    </td>
                    <td className="text-right text-[#4B5563] text-[12.5px] font-mono tabular-nums whitespace-nowrap">
                      {log.responseTimeMs}ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
