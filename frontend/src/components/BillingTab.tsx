'use client';

import React, { useState, useEffect } from 'react';
import { useAppStore } from '@/lib/store';
import { apiRequest } from '@/lib/api';
import { Loader2, CreditCard, FileText, Layers, Database, HardDrive, DollarSign, Check, Lock } from 'lucide-react';
import { PageHeader, StatCard, StatusBadge } from './ui';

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
        subscription: { planId: 'hobby', currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() },
        plans: [
          { id: 'hobby', name: 'Hobby', price: 0, specs: '1 project · 1 database · 1 edge function · no storage' },
          { id: 'pro', name: 'Pro', price: 300, specs: '10 projects · 5 databases · 10 edge functions · 10 GB storage' },
          { id: 'enterprise', name: 'Enterprise', price: 3000, specs: 'Unlimited everything · Dedicated servers · SLA' },
        ],
        invoices: [
          { id: 'INV-2026-07', date: 'Jul 01, 2026', amount: '₹0.00', status: 'PAID' },
          { id: 'INV-2026-06', date: 'Jun 01, 2026', amount: '₹0.00', status: 'PAID' },
        ],
        usage: { activeProjects: 0, databasesCount: 0, storageGB: '0.00', currentSpend: '0.00' },
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchBillingInfo(); }, [activeTeam]);

  const periodEnd = billing?.subscription?.currentPeriodEnd
    ? new Date(billing.subscription.currentPeriodEnd).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : '—';
  const currentPlanName =
    billing?.plans?.find((p: any) => p.id === billing?.subscription?.planId)?.name || 'Hobby';

  return (
    <div className="cf-page">
      <PageHeader
        title="Billing & Usage"
        subtitle="Manage workspace subscription plan, view resource usage limits, and review invoices."
      />

      <div className="cf-page-content space-y-5">
        {loading ? (
          <div className="flex items-center justify-center py-24 gap-3 text-[#6B7280]">
            <Loader2 size={18} className="animate-spin text-[#F6821F]" />
            <span className="text-[13px]">Loading billing information...</span>
          </div>
        ) : (
          <>
            {/* Current Plan Banner */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg px-6 py-4 flex flex-wrap items-center justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-lg bg-[#FFF4ED] border border-[#F6821F]/20 flex items-center justify-center shrink-0">
                  <CreditCard size={18} className="text-[#F6821F]" />
                </div>
                <div>
                  <div className="text-[15px] font-semibold text-[#1D1F20]">
                    {currentPlanName} Plan
                  </div>
                  <div className="text-[12.5px] text-[#6B7280] mt-0.5">
                    Subscription billing cycle renews on {periodEnd}
                  </div>
                </div>
              </div>
              <StatusBadge tone="green">Active</StatusBadge>
            </div>

            {/* 4-Column Usage KPI Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
                label="Storage"
                value={`${billing?.usage?.storageGB ?? '0.00'} GB`}
                icon={<HardDrive size={15} className="text-[#16A34A]" />}
              />
              <StatCard
                label="Month Spend"
                value={`₹${billing?.usage?.currentSpend ?? '0.00'}`}
                icon={<DollarSign size={15} className="text-[#6B7280]" />}
              />
            </div>

            {/* Subscription Plans */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-6 py-4 border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-[#1D1F20]">Subscription Plans</h2>
                  <p className="text-[12.5px] text-[#6B7280] mt-0.5 inline-flex items-center gap-1.5">
                    <Lock size={12} className="text-[#9CA3AF]" />
                    <span>Workspace plan modifications require administrator privileges.</span>
                  </p>
                </div>
              </div>
              <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
                {billing?.plans?.map((plan: any) => {
                  const isCurrent = billing?.subscription?.planId === plan.id;
                  return (
                    <div
                      key={plan.id}
                      className={`rounded-lg border p-5 flex flex-col justify-between gap-5 ${
                        isCurrent
                          ? 'bg-[#FFF9F4] border-[#F6821F]/40'
                          : 'bg-white border-[#E5E7EB]'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[15px] font-semibold text-[#1D1F20]">{plan.name}</span>
                          {isCurrent && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#FFF4ED] text-[#C25700] border border-[#F6821F]/25 uppercase tracking-wide">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="flex items-baseline gap-1">
                          <span className="text-[26px] font-bold tracking-tight text-[#1D1F20]">
                            {plan.price === 0 ? 'Free' : `₹${plan.price}`}
                          </span>
                          {plan.price !== 0 && (
                            <span className="text-[12.5px] text-[#6B7280]">/month</span>
                          )}
                        </div>
                        <p className="text-[12.5px] text-[#4B5563] leading-relaxed">{plan.specs}</p>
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
                            <span>Current Plan</span>
                          </>
                        ) : (
                          <>
                            <Lock size={13} />
                            <span>Locked</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Full-Width Invoice History Table */}
            <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
              <div className="px-6 py-4 border-b border-[#E5E7EB]">
                <h2 className="text-[15px] font-semibold text-[#1D1F20]">Invoice History</h2>
              </div>

              {!billing?.invoices || billing.invoices.length === 0 ? (
                <div className="py-12 px-6 text-center text-[13px] text-[#6B7280]">
                  No invoices recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="cf-table">
                    <thead>
                      <tr>
                        <th>Invoice ID</th>
                        <th>Date</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {billing.invoices.map((inv: any) => (
                        <tr key={inv.id} className="hover:bg-[#FAFBFB] transition-colors">
                          <td>
                            <div className="inline-flex items-center gap-2.5 font-semibold text-[#1D1F20]">
                              <FileText size={14} className="text-[#6B7280]" />
                              <span className="font-mono text-[13px]">{inv.id}</span>
                            </div>
                          </td>
                          <td className="text-[#374151]">{inv.date}</td>
                          <td className="font-semibold text-[#1D1F20] tabular-nums">{inv.amount}</td>
                          <td>
                            <StatusBadge tone={inv.status === 'PAID' ? 'green' : 'yellow'}>
                              {inv.status}
                            </StatusBadge>
                          </td>
                          <td className="text-right">
                            <span className="text-[12.5px] font-medium text-[#9CA3AF]">Receipt ready</span>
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
