'use client';

import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Server,
  Database,
  Layers,
  Zap,
  HardDrive,
  Mail,
  Check,
  Globe,
  Sparkles,
  ShieldCheck,
  Menu,
  X,
} from 'lucide-react';
import { getBaseDomain } from '@/lib/api';

interface LandingProps {
  onEnterApp: () => void;
}

const fadeUp: any = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } },
};

const stagger: any = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08 } },
};

const features = [
  {
    icon: Server,
    color: '#7c3aed',
    bg: 'rgba(124,58,237,0.12)',
    border: 'rgba(124,58,237,0.2)',
    title: 'Zero-Downtime GitOps Deploys',
    desc: 'Connect GitHub repositories and deploy with blue-green container staging, live build logs, and instant rollbacks.',
  },
  {
    icon: Sparkles,
    color: '#a78bfa',
    bg: 'rgba(167,139,250,0.12)',
    border: 'rgba(167,139,250,0.2)',
    title: 'AI Deploy Assistant',
    desc: 'Tenant-isolated AI powered by NVIDIA NIM that auto-analyzes repos, suggests faster Docker builds, and provisions resources.',
  },
  {
    icon: Database,
    color: '#3b82f6',
    bg: 'rgba(59,130,246,0.12)',
    border: 'rgba(59,130,246,0.2)',
    title: 'Managed Databases',
    desc: 'Isolated PostgreSQL, MySQL, Redis, and MongoDB instances with credential rotation and built-in query tools.',
  },
  {
    icon: HardDrive,
    color: '#22c55e',
    bg: 'rgba(34,197,94,0.12)',
    border: 'rgba(34,197,94,0.2)',
    title: 'S3 Object Storage',
    desc: 'MinIO S3-compatible buckets with per-bucket isolated access keys, quota tracking, and instant asset previews.',
  },
  {
    icon: Zap,
    color: '#f59e0b',
    bg: 'rgba(245,158,11,0.12)',
    border: 'rgba(245,158,11,0.2)',
    title: 'Edge Functions',
    desc: 'Run sandboxed serverless JavaScript handlers in isolated V8 isolates with SSRF protection and live console logs.',
  },
  {
    icon: Mail,
    color: '#ec4899',
    bg: 'rgba(236,72,153,0.12)',
    border: 'rgba(236,72,153,0.2)',
    title: 'Transactional Mail & SMTP',
    desc: 'Built-in SMTP server and Resend-compatible REST API with custom domains and SPF/DKIM/DMARC verification.',
  },
  {
    icon: Globe,
    color: '#06b6d4',
    bg: 'rgba(6,182,212,0.12)',
    border: 'rgba(6,182,212,0.2)',
    title: 'Custom Domains & SSL',
    desc: 'Attach custom domains with automatic Let’s Encrypt TLS, Traefik routing, and branded 404 fallback pages.',
  },
  {
    icon: ShieldCheck,
    color: '#10b981',
    bg: 'rgba(16,185,129,0.12)',
    border: 'rgba(16,185,129,0.2)',
    title: 'Security & Encrypted Backups',
    desc: 'Admin-approved access, team RBAC, Redis DDoS rate limiting, and AES-256 encrypted disaster recovery snapshots.',
  },
];

const plans = [
  {
    name: 'Hobby',
    price: '$0',
    period: '/mo',
    desc: 'For personal projects and experiments.',
    items: ['1 active project', '1 managed database', '1 edge function', 'AI Deploy Assistant', 'Community support'],
    cta: 'Request access',
    featured: false,
  },
  {
    name: 'Pro',
    price: '$29',
    period: '/mo',
    desc: 'For teams shipping production apps.',
    items: [
      '10 active projects',
      '5 managed databases',
      '10 edge functions',
      '10 GB S3 object storage',
      'Custom domains & SSL',
      'Priority support',
    ],
    cta: 'Start Pro',
    featured: true,
  },
  {
    name: 'Enterprise',
    price: '$250',
    period: '/mo',
    desc: 'For organizations with custom scale needs.',
    items: [
      'Unlimited projects & databases',
      'Unlimited edge functions & S3',
      'Encrypted remote backups',
      'Dedicated SLA & support',
    ],
    cta: 'Contact us',
    featured: false,
  },
];

export default function LandingPage({ onEnterApp }: LandingProps) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-[#0b0d11] text-[#f1f3f6] overflow-x-hidden">
      {/* ─── Navigation ─────────────────────────────────────────────────── */}
      <header
        className={`sticky top-0 z-50 border-b transition-all duration-200 ${
          scrolled
            ? 'border-white/10 bg-[#0b0d11]/90 backdrop-blur-md'
            : 'border-transparent bg-transparent'
        }`}
      >
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <img src="/logo.png" alt="KH Cloud" className="w-8 h-8 rounded-lg" />
            <span className="text-[15px] font-bold tracking-tight text-[#f1f3f6]">KH Cloud</span>
          </div>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center gap-1.5">
            <a
              href="#features"
              className="px-3 py-1.5 rounded-md text-[13px] font-medium text-[#9ba3af] hover:text-[#f1f3f6] hover:bg-white/[0.06] transition-colors"
            >
              Features
            </a>
            <a
              href="#pricing"
              className="px-3 py-1.5 rounded-md text-[13px] font-medium text-[#9ba3af] hover:text-[#f1f3f6] hover:bg-white/[0.06] transition-colors"
            >
              Pricing
            </a>
            <a
              href="https://github.com/SoleSet/KH-cloud"
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-md text-[13px] font-medium text-[#9ba3af] hover:text-[#f1f3f6] hover:bg-white/[0.06] transition-colors"
            >
              Docs
            </a>
            <button
              onClick={onEnterApp}
              className="ml-2 inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-[#7c3aed] hover:bg-[#6d28d9] border border-[#7c3aed]/50 text-white text-[13px] font-medium shadow-sm transition-all cursor-pointer"
            >
              Launch console <ArrowRight size={13} />
            </button>
          </nav>

          {/* Mobile Menu Toggle */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={onEnterApp}
              className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-[#7c3aed] text-white text-xs font-medium"
            >
              Console <ArrowRight size={12} />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="p-2 rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300"
            >
              {mobileMenuOpen ? <X size={16} /> : <Menu size={16} />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-white/10 bg-[#0e1015] px-4 py-3 flex flex-col gap-2">
            <a
              href="#features"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg text-sm text-[#9ba3af] hover:text-white hover:bg-white/[0.05]"
            >
              Features
            </a>
            <a
              href="#pricing"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg text-sm text-[#9ba3af] hover:text-white hover:bg-white/[0.05]"
            >
              Pricing
            </a>
            <a
              href="https://github.com/SoleSet/KH-cloud"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="px-3 py-2 rounded-lg text-sm text-[#9ba3af] hover:text-white hover:bg-white/[0.05]"
            >
              Docs &amp; GitHub
            </a>
          </div>
        )}
      </header>

      {/* ─── Hero ───────────────────────────────────────────────────────── */}
      <motion.section
        variants={stagger}
        initial="hidden"
        animate="visible"
        className="max-w-[1100px] mx-auto px-4 sm:px-6 pt-14 sm:pt-24 pb-12 sm:pb-20 text-center"
      >
        <motion.div variants={fadeUp} className="flex justify-center mb-6 sm:mb-7">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#7c3aed]/15 border border-[#7c3aed]/30 text-xs font-medium text-[#c4b5fd]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#7c3aed] shadow-[0_0_8px_rgba(124,58,237,0.8)]" />
            Self-hosted PaaS + AI Deploy Assistant
          </div>
        </motion.div>

        <motion.h1
          variants={fadeUp}
          className="text-3xl sm:text-5xl md:text-6xl font-bold tracking-tight leading-[1.1] text-[#f1f3f6] max-w-[820px] mx-auto mb-5"
        >
          The cloud platform built for{' '}
          <span className="bg-gradient-to-br from-[#a78bfa] to-[#7c3aed] bg-clip-text text-transparent">
            teams that ship.
          </span>
        </motion.h1>

        <motion.p
          variants={fadeUp}
          className="text-sm sm:text-base text-[#9ba3af] leading-relaxed max-w-[600px] mx-auto mb-8 sm:mb-9 px-2"
        >
          Deploy GitHub apps with zero-downtime blue-green builds, provision PostgreSQL, MySQL, Redis, and MongoDB,
          store S3 objects, run Edge Functions, send transactional mail, and get instant help from your isolated AI Deploy Assistant.
        </motion.p>

        <motion.div variants={fadeUp} className="flex flex-col sm:flex-row gap-3 justify-center items-center">
          <button
            onClick={onEnterApp}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-11 px-6 rounded-[10px] bg-[#7c3aed] hover:bg-[#6d28d9] border border-[#7c3aed]/50 text-white text-sm font-semibold shadow-[0_4px_20px_rgba(124,58,237,0.35)] transition-all cursor-pointer"
          >
            Get started <ArrowRight size={15} />
          </button>
          <a
            href="#features"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 h-11 px-6 rounded-[10px] bg-[#181b22] hover:bg-[#1e222c] border border-white/10 hover:border-white/20 text-[#d1d5db] text-sm font-medium transition-all"
          >
            Explore platform
          </a>
        </motion.div>

        <motion.div
          variants={fadeUp}
          className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-10 max-w-[700px] mx-auto mt-12 sm:mt-16"
        >
          {[
            ['4 Engines', 'Postgres · MySQL · Redis · Mongo'],
            ['Zero-Downtime', 'Blue-Green Deploys'],
            ['V8 Isolates', 'Sandboxed Edge Functions'],
            ['AI Guided', 'Repo Auto-Analyze'],
          ].map(([val, label]) => (
            <div key={label} className="text-center">
              <div className="text-lg sm:text-[22px] font-bold text-[#f1f3f6] tracking-tight">{val}</div>
              <div className="text-[11px] sm:text-xs text-[#6b7280] mt-1">{label}</div>
            </div>
          ))}
        </motion.div>
      </motion.section>

      {/* ─── Dashboard preview card ───────────────────────────────────── */}
      <section className="max-w-[1100px] mx-auto px-4 sm:px-6 pb-14 sm:pb-20">
        <div className="bg-[#111318] border border-white/[0.08] rounded-2xl overflow-hidden shadow-[0_32px_80px_rgba(0,0,0,0.5)]">
          <div className="h-10 bg-[#0e1015] border-b border-white/[0.06] flex items-center px-4 gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#ef4444]/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]/70" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#22c55e]/70" />
            <div className="flex-1 ml-2 h-6 bg-[#181b22] rounded-md border border-white/[0.06] flex items-center px-3 text-[11px] text-[#6b7280] truncate">
              cloud.{getBaseDomain()}
            </div>
          </div>

          <div className="p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Active Projects', value: '12', color: '#7c3aed', icon: Layers },
              { label: 'Managed Databases', value: '4 Engines', color: '#3b82f6', icon: Database },
              { label: 'S3 Object Storage', value: 'MinIO S3', color: '#22c55e', icon: HardDrive },
              { label: 'Edge & Mail APIs', value: 'Isolated', color: '#f59e0b', icon: Zap },
            ].map(({ label, value, color, icon: Icon }) => (
              <div key={label} className="bg-[#181b22] border border-white/[0.07] rounded-[10px] p-4">
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-[11px] text-[#6b7280] font-medium uppercase tracking-wider">{label}</span>
                  <div
                    className="w-7 h-7 rounded-[7px] flex items-center justify-center"
                    style={{ backgroundColor: `${color}20` }}
                  >
                    <Icon size={13} style={{ color }} />
                  </div>
                </div>
                <div className="text-xl sm:text-2xl font-bold text-[#f1f3f6] tracking-tight">{value}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ─── Features ───────────────────────────────────────────────────── */}
      <section id="features" className="max-w-[1100px] mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <div className="mb-10 sm:mb-12">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-widest text-[#7c3aed] mb-3">
            <Zap size={11} /> Platform features
          </div>
          <h2 className="text-2xl sm:text-[32px] font-bold tracking-tight text-[#f1f3f6] mb-3">
            Everything in one control plane
          </h2>
          <p className="text-sm sm:text-[15px] text-[#9ba3af] max-w-[560px]">
            Built for speed, strict multi-tenant isolation, and full-stack productivity — from Git push to production SSL.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <div
                key={f.title}
                className="bg-[#111318] border border-white/[0.07] hover:border-white/[0.15] rounded-xl p-5 transition-colors"
              >
                <div
                  className="w-9 h-9 rounded-[9px] flex items-center justify-center mb-3.5"
                  style={{ backgroundColor: f.bg, border: `1px solid ${f.border}` }}
                >
                  <Icon size={16} style={{ color: f.color }} />
                </div>
                <h3 className="text-sm font-semibold text-[#f1f3f6] mb-1.5">{f.title}</h3>
                <p className="text-[13px] text-[#8a929e] leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ─── Pricing ────────────────────────────────────────────────────── */}
      <section id="pricing" className="max-w-[1100px] mx-auto px-4 sm:px-6 py-10 sm:py-16 pb-20">
        <div className="mb-10 sm:mb-12">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-widest text-[#7c3aed] mb-3">
            Pricing
          </div>
          <h2 className="text-2xl sm:text-[32px] font-bold tracking-tight text-[#f1f3f6] mb-3">
            Simple, transparent plans
          </h2>
          <p className="text-sm sm:text-[15px] text-[#9ba3af]">
            Start on Hobby once approved by an admin. Upgrade your workspace anytime.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-stretch">
          {plans.map((plan) => (
            <div
              key={plan.name}
              className={`relative rounded-[14px] p-6 flex flex-col justify-between ${
                plan.featured
                  ? 'bg-[#13111a] border border-[#7c3aed]/40 shadow-[0_8px_32px_rgba(124,58,237,0.15)]'
                  : 'bg-[#111318] border border-white/[0.07]'
              }`}
            >
              {plan.featured && (
                <>
                  <div
                    className="absolute -top-px left-5 right-5 h-[2px]"
                    style={{ background: 'linear-gradient(90deg, transparent, #7c3aed, transparent)' }}
                  />
                  <div className="absolute top-4 right-4 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-[#7c3aed]/20 text-[#a78bfa] border border-[#7c3aed]/30">
                    Popular
                  </div>
                </>
              )}

              <div>
                <div className="mb-5">
                  <div className={`text-[13px] font-medium mb-2 ${plan.featured ? 'text-[#c4b5fd]' : 'text-[#9ba3af]'}`}>
                    {plan.name}
                  </div>
                  <div className="flex items-baseline gap-1 mb-2">
                    <span className="text-4xl font-bold tracking-tight text-[#f1f3f6]">{plan.price}</span>
                    <span className="text-[13px] text-[#6b7280]">{plan.period}</span>
                  </div>
                  <p className="text-xs text-[#6b7280]">{plan.desc}</p>
                </div>

                <div className="mb-6 flex flex-col gap-2.5">
                  {plan.items.map((item) => (
                    <div key={item} className="flex items-center gap-2.5 text-[13px] text-[#d1d5db]">
                      <div
                        className={`w-4 h-4 rounded-full shrink-0 flex items-center justify-center ${
                          plan.featured ? 'bg-[#7c3aed]/20' : 'bg-white/[0.06]'
                        }`}
                      >
                        <Check size={9} className={plan.featured ? 'text-[#a78bfa]' : 'text-[#6b7280]'} />
                      </div>
                      {item}
                    </div>
                  ))}
                </div>
              </div>

              <button
                onClick={onEnterApp}
                className={`w-full h-10 rounded-lg text-[13px] font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  plan.featured
                    ? 'bg-[#7c3aed] hover:bg-[#6d28d9] border border-[#7c3aed]/50 text-white shadow-[0_2px_8px_rgba(124,58,237,0.3)]'
                    : 'bg-[#181b22] hover:bg-[#1e222c] border border-white/10 text-[#d1d5db]'
                }`}
              >
                {plan.cta} <ArrowRight size={13} />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* ─── Footer ────────────────────────────────────────────────────── */}
      <footer className="border-t border-white/[0.06] bg-[#0e1015] px-4 sm:px-6 py-8">
        <div className="max-w-[1100px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-[7px] bg-gradient-to-br from-[#7c3aed] to-[#6d28d9] flex items-center justify-center">
              <span className="text-[9px] font-extrabold text-white">KH</span>
            </div>
            <span className="text-[13px] text-[#6b7280]">© 2026 KH Cloud by SoleSet. All rights reserved.</span>
          </div>
          <div className="flex flex-wrap justify-center gap-5">
            <a
              href="https://github.com/SoleSet/KH-cloud"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13px] text-[#6b7280] hover:text-[#9ba3af] transition-colors"
            >
              GitHub
            </a>
            <a
              href="https://github.com/SoleSet/KH-cloud/blob/main/SECURITY.md"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13px] text-[#6b7280] hover:text-[#9ba3af] transition-colors"
            >
              Security
            </a>
            <a
              href="https://github.com/SoleSet/KH-cloud/blob/main/CONTRIBUTING.md"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13px] text-[#6b7280] hover:text-[#9ba3af] transition-colors"
            >
              Contributing
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
