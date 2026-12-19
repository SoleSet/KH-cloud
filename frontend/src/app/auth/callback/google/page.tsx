'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAppStore } from '@/lib/store';
import { apiRequest, getSafeRedirectUrl } from '@/lib/api';
import { Loader2, ShieldAlert } from 'lucide-react';

function GoogleCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setUser, setTeams, setAccessToken } = useAppStore();
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<'exchanging' | 'verifying' | 'success'>('exchanging');

  useEffect(() => {
    const code = searchParams.get('code');
    const state = searchParams.get('state') || '';

    if (!code) {
      setError('Authorization code not found from Google. Please try signing in again.');
      return;
    }

    // CSRF verification
    const savedState = localStorage.getItem('google_oauth_state');
    if (state && savedState && state !== savedState) {
      setError('CSRF validation failed. Security token mismatch. Please try again.');
      return;
    }
    localStorage.removeItem('google_oauth_state');

    const exchangeCode = async () => {
      try {
        setStatus('verifying');

        // Google needs the exact redirect URI sent to exchange code
        const redirectUri = `${window.location.origin}/auth/callback/google`;

        // Exchange code with backend
        const data = await apiRequest('/auth/google/callback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, redirectUri }),
        });

        // Check if we need to forward this session back to a redirected subdomain
        const rawRedirectDest = localStorage.getItem('auth_redirect_dest');
        if (rawRedirectDest) {
          localStorage.removeItem('auth_redirect_dest');
          const safeDest = getSafeRedirectUrl(rawRedirectDest).split('#')[0].split('?')[0];
          const sessionPayload = encodeURIComponent(JSON.stringify(data));
          window.location.href = `${safeDest}#session_data=${sessionPayload}`;
        } else {
          // Save session in Zustand store locally
          setUser(data.user);
          setTeams(data.teams);
          if (data.accessToken) setAccessToken(data.accessToken);
          setStatus('success');
          router.push('/');
        }
      } catch (err: any) {
        setError(err.message || 'Failed to authenticate with Google.');
      }
    };

    exchangeCode();
  }, [searchParams, setUser, setTeams, setAccessToken, router]);

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#1D1F20] flex flex-col font-sans">
      <header className="h-14 bg-white border-b border-[#E2E5E9] px-4 sm:px-6 flex items-center">
        <div className="flex items-center gap-2.5">
          <img
            src="/logo-transparent-512x512.png"
            alt="KH Cloud"
            className="w-7 h-7 object-contain"
          />
          <span className="text-sm font-semibold tracking-tight text-[#1D1F20]">KH Cloud</span>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center items-center px-4 py-10">
        {error ? (
          <div className="w-full max-w-[420px] p-6 sm:p-8 bg-white border border-[#FECACA] rounded-xl text-center flex flex-col items-center gap-4 shadow-sm">
            <div className="w-12 h-12 rounded-full bg-[#FEF2F2] flex items-center justify-center border border-[#FECACA] text-[#DC2626]">
              <ShieldAlert size={22} />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold text-[#1D1F20]">Google Authentication Error</h2>
              <p className="text-[13px] text-[#6B7280] leading-relaxed">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => router.push('/')}
              className="cf-btn-primary w-full h-10 mt-1"
            >
              Back to Sign In
            </button>
          </div>
        ) : (
          <div className="w-full max-w-[400px] p-8 bg-white border border-[#E2E5E9] rounded-xl text-center flex flex-col items-center gap-5 shadow-sm">
            <div className="relative flex items-center justify-center">
              <div className="w-14 h-14 rounded-full bg-[#FFF4ED] border border-[#F6821F]/20 flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-[#F6821F] animate-spin" />
              </div>
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[#1D1F20]">Connecting to Google</h2>
              <p className="text-[13px] text-[#6B7280]">
                {status === 'exchanging'
                  ? 'Exchanging authentication token...'
                  : status === 'success'
                  ? 'Redirecting to your control plane...'
                  : 'Retrieving profile details...'}
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F7F8FA] text-[#1D1F20] flex flex-col justify-center items-center px-4 font-sans">
          <div className="w-full max-w-[400px] p-8 bg-white border border-[#E2E5E9] rounded-xl text-center flex flex-col items-center gap-5 shadow-sm">
            <div className="w-14 h-14 rounded-full bg-[#FFF4ED] border border-[#F6821F]/20 flex items-center justify-center">
              <Loader2 className="w-7 h-7 text-[#F6821F] animate-spin" />
            </div>
            <h2 className="text-base font-semibold text-[#1D1F20]">Loading Google session...</h2>
          </div>
        </div>
      }
    >
      <GoogleCallbackContent />
    </Suspense>
  );
}
