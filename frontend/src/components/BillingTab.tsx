'use client';

import React, { useState, useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest } from '@/lib/api';
import { Loader2, Layers, Database, HardDrive, Check, Lock, ShieldCheck } from 'lucide-react';
import { PageHeader, StatCard, StatusBadge, TableSkeleton } from './ui';

const WORKSPACE_TIERS = [
  {
    id: 'hobby',
    name: 'Developer',
    description: 'Self-hosted workspace access for individual builders and open-source projects, bounded by your VPS capacity.',
  },
  {
    id: 'pro',
    name: 'Pro',
    description: 'Team-ready workspace tier for collaborative deployments and multi-service stacks on your own VPS.',
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    description: 'Organization-wide tier for production workloads across dedicated self-hosted infrastructure.',
  },
] as const;

export default function BillingTab() {
  const { activeTeam, billingCache: billing, setBillingCache: setBilling } = useAppStore();
  const [loading, setLoading] = useState(billing === null);

  const fetchBillingInfo = async () => {
    if (!activeTeam) return;
    if (!billing) setLoading(true);
    try {
      const data = await apiRequest(`/billing?teamId=${activeTeam.id}`);
      setBilling(data);
    } catch {
      setBilling({
        subscription: { planId: 'hobby' },
        usage: { activeProjects: 0, databasesCount: 0, storageGB: '0.00' },
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBillingInfo();
  }, [activeTeam]);

  const activeTierId = (billing?.subscription?.planId || 'hobby').toLowerCase();
  const activeTier = WORKSPACE_TIERS.find((t) => t.id === activeTierId) || WORKSPACE_TIERS[0];

  return (
    <div className="cf-page">
      <PageHeader
        title="Usage & Tiers"
        subtitle="View current workspace resource consumption and your admin-assigned access tier."
      />

      <div className="cf-page-content space-y-5">
        {loading ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="cf-skeleton h-28 rounded-lg" />
              <div className="cf-skeleton h-28 rounded-lg" />
              <div className="cf-skeleton h-28 rounded-lg" />
            </div>
            <TableSkeleton rows={4} cols={4} showToolbar={false} />
          </div>
        ) : (
          <>
            {/* Current Tier Banner */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg px-6 py-4 flex flex-wrap items-center justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-lg bg-[#FFF4ED] border border-[#F6821F]/20 flex items-center justify-center shrink-0">
                  <ShieldCheck size={18} className="text-[#F6821F]" />
                </div>
                <div>
                  <div className="text-[15px] font-semibold text-[#1D1F20]">
                    {activeTier.name} Tier
                  </div>
                  <div className="text-[12.5px] text-[#6B7280] mt-0.5">
                    Self-hosted open-source workspace · Capacity governed by your VPS
                  </div>
                </div>
              </div>
              <StatusBadge tone="green">Active</StatusBadge>
            </div>

            {/* 3-Column Current Usage Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <StatCard
                label="Projects"
                value={billing?.usage?.activeProjects ?? '—'}
                icon={<Layers size={15} className="text-[#F6821F]" />}
              />
              <StatCard
                label="Databases"
                value={billing?.usage?.databasesCount ?? '—'}
                icon={<Database size={15} className="text-[#0051C3]" />}
              />
              <StatCard
                label="Storage Used"
                value={`${billing?.usage?.storageGB ?? '0.00'} GB`}
                icon={<HardDrive size={15} className="text-[#16A34A]" />}
              />
            </div>

            {/* Workspace Tiers */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-6 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-[#1D1F20]">Workspace Tiers</h2>
                  <p className="text-[12.5px] text-[#6B7280] mt-0.5 inline-flex items-center gap-1.5">
                    <Lock size={12} className="text-[#9CA3AF]" />
                    <span>Workspace tiers are assigned by your System Admin.</span>
                  </p>
                </div>
              </div>
              <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
                {WORKSPACE_TIERS.map((tier) => {
                  const isCurrent = activeTier.id === tier.id;
                  return (
                    <div
                      key={tier.id}
                      className={`rounded-lg border p-5 flex flex-col justify-between gap-5 ${
                        isCurrent
                          ? 'bg-[#FFF9F4] border-[#F6821F]/40'
                          : 'bg-white border-[#E5E7EB]'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[16px] font-semibold text-[#1D1F20]">{tier.name}</span>
                          {isCurrent && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#FFF4ED] text-[#C25700] border border-[#F6821F]/25 uppercase tracking-wide">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-[13px] text-[#4B5563] leading-relaxed">{tier.description}</p>
                      </div>
                      <button
                        type="button"
                        disabled
                        className={`h-9 w-full rounded-md border text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-not-allowed ${
                          isCurrent
                            ? 'bg-[#FFF4ED] border-[#F6821F]/30 text-[#C25700]'
                            : 'bg-[#F9FAFB] border-[#E5E7EB] text-[#6B7280]'
                        }`}
                      >
                        {isCurrent ? (
                          <>
                            <Check size={14} />
                            <span>Current Tier</span>
                          </>
                        ) : (
                          <>
                            <Lock size={13} />
                            <span>Managed by Admin</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
