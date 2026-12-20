'use client';

import React, { useState, useEffect } from 'react';
import {
  ArrowRight,
  Server,
  Database,
  Zap,
  HardDrive,
  Mail,
  Check,
  Globe,
  Sparkles,
  ShieldCheck,
  Menu,
  X,
  GitBranch,
  Activity,
  Lock,
} from 'lucide-react';
import { getBaseDomain } from '@/lib/api';

interface LandingProps {
  onEnterApp: () => void;
}

const PRODUCT_SUITE = [
  {
    icon: GitBranch,
    title: 'GitOps Deploys',
    desc: 'Connect GitHub repositories for zero-downtime blue-green container deploys, live build logs, and instant rollbacks.',
  },
  {
    icon: Database,
    title: 'Managed Databases',
    desc: 'Isolated PostgreSQL, MySQL, Redis, and MongoDB instances with SQL console, table editor, and network firewall rules.',
  },
  {
    icon: HardDrive,
    title: 'S3 Object Storage',
    desc: 'S3-compatible buckets with per-bucket isolated access keys, quota tracking, and instant asset previews.',
  },
  {
    icon: Zap,
    title: 'Edge Functions',
    desc: 'Run sandboxed serverless JavaScript handlers in isolated V8 isolates with SSRF protection and live console logs.',
  },
  {
    icon: Mail,
    title: 'Mail Service',
    desc: 'Domain-verified transactional email routing with DKIM/SPF checks, SMTP credentials, and delivery diagnostics.',
  },
  {
    icon: Sparkles,
    title: 'AI Deploy Assistant',
    desc: 'Context-aware AI assistant that analyzes repositories, optimizes Dockerfiles, and provisions cloud resources.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Connect your repository',
    desc: 'Authorize GitHub or import any Git repository. Auto-detect frameworks, build commands, and runtime ports.',
  },
  {
    step: '02',
    title: 'Provision data & edge',
    desc: 'Attach managed PostgreSQL/Redis, S3 object buckets, and environment secrets in one unified control plane.',
  },
  {
    step: '03',
    title: 'Ship with zero downtime',
    desc: 'Every push builds in an isolated container, passes health checks, and routes live traffic with instant rollback.',
  },
];

const PLANS = [
  {
    name: 'Developer',
    price: '$0',
    period: '/month',
    desc: 'For personal projects, prototypes, and learning.',
    features: [
      'Up to 3 deployed web services',
      '1 managed database instance',
      '5 GB S3 object storage',
      'Edge Functions & GitOps deploys',
    ],
    cta: 'Start Free',
    highlighted: false,
  },
  {
    name: 'Pro',
    price: '$24',
    period: '/month',
    desc: 'For production apps and growing engineering teams.',
    features: [
      'Unlimited web services & custom domains',
      'PostgreSQL, MySQL, Redis & MongoDB',
      '100 GB S3 object storage + backups',
      'Team RBAC & AI Deploy Assistant',
    ],
    cta: 'Get Started',
    highlighted: true,
  },
  {
    name: 'Enterprise',
    price: 'Custom',
    period: '',
    desc: 'Dedicated isolation, SLAs, and priority support.',
    features: [
      'Dedicated compute & network isolation',
      'Automated cross-region snapshots',
      'Custom SSO, audit logs & compliance',
      '24/7 engineering support',
    ],
    cta: 'Contact Sales',
    highlighted: false,
  },
];

export default function LandingPage({ onEnterApp }: LandingProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [baseDomain, setBaseDomain] = useState('khcloud.app');

  useEffect(() => {
    setBaseDomain(getBaseDomain());
  }, []);

  return (
    <div className="min-h-screen bg-white text-[#1D1F20] flex flex-col">
      {/* Top Sticky Navigation (matches landing mockup: logo | centered links | Log in + Get Started) */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <a href="#" className="flex items-center gap-2.5 shrink-0">
            <img
              src="/logo-transparent-512x512.png"
              alt="KH Cloud"
              className="w-8 h-8 object-contain"
            />
            <span className="text-[17px] font-bold tracking-tight text-[#1D1F20]">KH Cloud</span>
          </a>

          <nav className="hidden md:flex items-center gap-8 text-[13.5px] font-medium text-[#4A5568]">
            <a href="#products" className="hover:text-[#1D1F20] transition-colors">
              Products
            </a>
            <a href="#pricing" className="hover:text-[#1D1F20] transition-colors">
              Pricing
            </a>
            <a href="#architecture" className="hover:text-[#1D1F20] transition-colors">
              Workflow
            </a>
            <button
              type="button"
              onClick={onEnterApp}
              className="hover:text-[#1D1F20] transition-colors"
            >
              Console
            </button>
          </nav>

          <div className="hidden md:flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={onEnterApp}
              className="text-[13.5px] font-medium text-[#374151] hover:text-[#1D1F20] transition-colors"
            >
              Log in
            </button>
            <button
              type="button"
              onClick={onEnterApp}
              className="cf-btn-primary h-9 px-4 text-[13px]"
            >
              Get Started
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileNavOpen(!mobileNavOpen)}
            className="md:hidden w-9 h-9 rounded-md border border-[#E5E7EB] flex items-center justify-center text-[#4A5568]"
            aria-label="Toggle navigation"
          >
            {mobileNavOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        {/* Mobile Nav Dropdown */}
        {mobileNavOpen && (
          <div className="md:hidden border-t border-[#E2E5E9] bg-white px-4 py-4 space-y-3">
            <a
              href="#products"
              onClick={() => setMobileNavOpen(false)}
              className="block py-2 text-sm font-medium text-[#1D1F20]"
            >
              Products
            </a>
            <a
              href="#architecture"
              onClick={() => setMobileNavOpen(false)}
              className="block py-2 text-sm font-medium text-[#1D1F20]"
            >
              Architecture
            </a>
            <a
              href="#pricing"
              onClick={() => setMobileNavOpen(false)}
              className="block py-2 text-sm font-medium text-[#1D1F20]"
            >
              Pricing
            </a>
            <div className="pt-2 border-t border-[#E2E5E9] flex flex-col gap-2">
              <button type="button" onClick={onEnterApp} className="cf-btn-secondary w-full">
                Log in
              </button>
              <button type="button" onClick={onEnterApp} className="cf-btn-primary w-full">
                Get Started
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Enterprise Split Hero (matches landing mockup) */}
      <section className="border-b border-[#E5E7EB] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-22 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <div className="lg:col-span-6 space-y-5">
            <h1 className="text-4xl sm:text-[46px] lg:text-[52px] font-bold tracking-tight text-[#1D1F20] leading-[1.08]">
              Enterprise Cloud, Simplified at the Edge
            </h1>

            <p className="text-base sm:text-[17px] text-[#4A5568] leading-relaxed max-w-lg">
              Unified GitOps deployments, managed databases, and global edge compute in one control plane.
            </p>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 pt-2">
              <button
                type="button"
                onClick={onEnterApp}
                className="cf-btn-primary h-11 px-6 text-[14px]"
              >
                Get Started Free
              </button>
              <button
                type="button"
                onClick={onEnterApp}
                className="inline-flex items-center justify-center gap-1.5 h-11 px-2 text-[14px] font-semibold text-[#0051C3] hover:text-[#003E99] hover:underline transition-colors"
              >
                <span>Open Control Plane</span>
                <ArrowRight size={14} />
              </button>
            </div>
          </div>

          {/* Right: Clean Control Plane Preview Card */}
          <div className="lg:col-span-6">
            <div className="bg-white border border-[#E5E7EB] rounded-2xl shadow-[0_4px_24px_rgba(15,23,42,0.04)] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3 pb-4 mb-4 border-b border-[#F1F3F5]">
                <div className="text-[14px] font-semibold text-[#1D1F20]">
                  Control Plane <span className="text-[#9CA3AF] mx-1">•</span> Production
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#F3F4F6] border border-[#E5E7EB] text-[11px] font-medium text-[#4A5568]">
                  Active · Global
                </span>
              </div>

              <div className="space-y-3">
                <div className="p-4 rounded-xl border border-[#E5E7EB] bg-white flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Server size={20} className="text-[#374151] shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[14px] font-semibold text-[#1D1F20]">Live Deployment</span>
                        <span className="cf-badge-green">Active</span>
                      </div>
                      <div className="text-xs text-[#6B7280] font-mono mt-0.5 truncate">
                        v2.4.1 · main · {baseDomain}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-[#E5E7EB] bg-white flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Globe size={20} className="text-[#374151] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[#1D1F20]">Edge Workers</div>
                      <div className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] text-[11px] font-medium text-[#0051C3]">
                        V8 Isolates · Global
                      </div>
                    </div>
                  </div>
                  <Activity size={18} className="text-[#CBD5E1] shrink-0" />
                </div>

                <div className="p-4 rounded-xl border border-[#E5E7EB] bg-white flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <Database size={20} className="text-[#374151] shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[14px] font-semibold text-[#1D1F20]">Managed Databases</span>
                        <span className="cf-badge-green">Healthy</span>
                      </div>
                      <div className="text-xs text-[#6B7280] font-mono mt-0.5">
                        PostgreSQL 16 · Automated Backups
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Product Suite Grid (matches landing mockup: centered header + bare orange icons) */}
      <section id="products" className="py-16 sm:py-20 bg-[#F9FAFB] border-b border-[#E5E7EB]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#F6821F] mb-2">
              Product Suite
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1D1F20] tracking-tight">
              Enterprise cloud platform, built for modern developers
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {PRODUCT_SUITE.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  type="button"
                  onClick={onEnterApp}
                  className="text-left bg-white border border-[#E5E7EB] hover:border-[#D1D5DB] hover:shadow-[0_2px_10px_rgba(15,23,42,0.04)] rounded-xl p-6 transition-all"
                >
                  <Icon size={22} className="text-[#F6821F] mb-4" />
                  <h3 className="text-[15px] font-semibold text-[#1D1F20] mb-1.5">{item.title}</h3>
                  <p className="text-[13px] text-[#6B7280] leading-relaxed">{item.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Architecture / 3-Step Flow */}
      <section id="architecture" className="py-16 sm:py-20 bg-white border-b border-[#E2E5E9]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#F6821F] mb-2">
              Workflow
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1D1F20] tracking-tight">
              From Git push to production in three clear steps
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {WORKFLOW_STEPS.map((s) => (
              <div
                key={s.step}
                className="border border-[#E2E5E9] rounded-lg p-6 bg-[#FAFBFB]"
              >
                <div className="text-xs font-mono font-semibold text-[#F6821F] mb-3">
                  STEP {s.step}
                </div>
                <h3 className="text-base font-semibold text-[#1D1F20] mb-2">{s.title}</h3>
                <p className="text-[13px] text-[#4A5568] leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="py-16 sm:py-20 bg-[#F7F8FA] border-b border-[#E2E5E9]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <div className="text-xs font-semibold uppercase tracking-wider text-[#F6821F] mb-2">
              Pricing
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#1D1F20] tracking-tight">
              Transparent plans that scale with your infrastructure
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`bg-white rounded-lg p-6 flex flex-col justify-between ${
                  plan.highlighted
                    ? 'border-2 border-[#F6821F] shadow-sm'
                    : 'border border-[#E2E5E9]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <h3 className="text-base font-semibold text-[#1D1F20]">{plan.name}</h3>
                    {plan.highlighted && <span className="cf-badge-accent">Recommended</span>}
                  </div>
                  <div className="flex items-baseline gap-1 mb-2">
                    <span className="text-3xl font-bold text-[#1D1F20] tabular-nums">
                      {plan.price}
                    </span>
                    {plan.period && (
                      <span className="text-xs text-[#6B7280]">{plan.period}</span>
                    )}
                  </div>
                  <p className="text-[13px] text-[#4A5568] mb-5">{plan.desc}</p>
                  <ul className="space-y-2.5 mb-6">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-[13px] text-[#1D1F20]">
                        <Check size={15} className="text-[#16A34A] shrink-0 mt-0.5" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onEnterApp}
                  className={plan.highlighted ? 'cf-btn-primary w-full' : 'cf-btn-secondary w-full'}
                >
                  {plan.cta}
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-white py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo-transparent-512x512.png"
              alt="KH Cloud"
              className="w-6 h-6 object-contain"
            />
            <span className="text-sm font-semibold text-[#1D1F20]">KH Cloud</span>
            <span className="text-xs text-[#6B7280]">· Cloud Control Plane</span>
          </div>
          <div className="flex items-center gap-5 text-xs text-[#6B7280]">
            <span className="inline-flex items-center gap-1.5">
              <Activity size={13} className="text-[#16A34A]" />
              All systems operational
            </span>
            <span>© {new Date().getFullYear()} KH Cloud</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
