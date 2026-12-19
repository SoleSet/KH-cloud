'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getDomainUrl } from '@/lib/api';

export default function CustomNotFound() {
  const [hostInfo, setHostInfo] = useState<string>('');
  const [rayId, setRayId] = useState<string>('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setHostInfo(`${window.location.hostname}${window.location.pathname}`);
      setRayId(
        Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('')
      );
    }
  }, []);

  return (
    <div className="min-h-screen w-full bg-white text-[#1D1F20] flex flex-col">
      {/* Minimal Top Bar */}
      <header className="h-14 border-b border-[#E2E5E9] px-6 flex items-center justify-between">
        <Link href={getDomainUrl('cloud')} className="flex items-center gap-2">
          <img
            src="/logo-transparent-512x512.png"
            alt="KH Cloud"
            className="w-6 h-6 object-contain"
          />
          <span className="text-sm font-semibold tracking-tight text-[#1D1F20]">KH Cloud</span>
        </Link>
        <Link
          href={getDomainUrl('cloud')}
          className="text-xs font-medium text-[#0051C3] hover:underline"
        >
          Control Plane →
        </Link>
      </header>

      {/* Standard Full-Page Vercel / Cloudflare Style 404 */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-16">
        <div className="max-w-lg w-full">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1F20] tabular-nums">
              404
            </h1>
            <div className="hidden sm:block w-px h-10 bg-[#E2E5E9]" />
            <div className="space-y-1">
              <p className="text-base font-medium text-[#1D1F20]">
                This page or deployment could not be found.
              </p>
              <p className="text-[13px] text-[#6B7280] leading-relaxed">
                The requested route or subdomain does not exist, has been removed, or is not currently active on KH Cloud.
              </p>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-[#E2E5E9] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <Link href={getDomainUrl('cloud')} className="cf-btn-primary">
                Go to Dashboard
              </Link>
              <Link
                href="/"
                className="text-[13px] font-medium text-[#0051C3] hover:underline"
              >
                Return Home
              </Link>
            </div>
          </div>
        </div>
      </main>

      {/* Subtle Diagnostic Footer */}
      <footer className="border-t border-[#E2E5E9] bg-[#F7F8FA] px-6 py-4">
        <div className="max-w-lg mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#6B7280]">
          <span>{hostInfo || 'khcloud.app'}</span>
          {rayId && <span>Ray ID: {rayId}</span>}
        </div>
      </footer>
    </div>
  );
}
