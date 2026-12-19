'use client';

import React, { useState } from 'react';
import { Mail, Lock, User, ArrowLeft, Loader2, ArrowRight, Eye, EyeOff, AlertCircle } from 'lucide-react';
import { apiRequest } from '@/lib/api';

interface IconProps extends React.SVGProps<SVGSVGElement> {
  size?: number | string;
}

const GithubIcon = ({ size = 16, ...props }: IconProps) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" {...props}>
    <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
  </svg>
);

const GoogleIcon = ({ size = 16, ...props }: IconProps) => (
  <svg viewBox="0 0 24 24" width={size} height={size} {...props}>
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

interface AuthPageProps {
  onBack: () => void;
  onAuthSuccess: (data: { user: any; teams: any[] }) => void;
}

export default function AuthPage({ onBack, onAuthSuccess }: AuthPageProps) {
  const [isRegister, setIsRegister] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const path = isRegister ? '/auth/register' : '/auth/login';
    const payload = isRegister ? { name, email, password } : { email, password };

    try {
      const data = await apiRequest(path, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      onAuthSuccess(
        isRegister
          ? { user: data.user, teams: [data.team] }
          : { user: data.user, teams: data.teams || [] }
      );
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleOAuthSimulate = (provider: string) => {
    if (provider === 'GitHub') {
      const clientId = process.env.NEXT_PUBLIC_GITHUB_CLIENT_ID || 'Iv23libP2nC0sNq21c8u';
      const redirectUri = `${window.location.origin}/auth/callback/github`;
      const params = new URLSearchParams(window.location.search);
      const redirectDest = params.get('redirect');
      if (redirectDest) {
        localStorage.setItem('auth_redirect_dest', redirectDest);
      }
      const state = Math.random().toString(36).substring(7);
      localStorage.setItem('github_oauth_state', state);
      window.location.href = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=repo,user&state=${state}`;
      return;
    }

    if (provider === 'Google') {
      const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || '1017835150826-placeholder.apps.googleusercontent.com';
      const redirectUri = `${window.location.origin}/auth/callback/google`;
      const params = new URLSearchParams(window.location.search);
      const redirectDest = params.get('redirect');
      if (redirectDest) {
        localStorage.setItem('auth_redirect_dest', redirectDest);
      }
      const state = Math.random().toString(36).substring(7);
      localStorage.setItem('google_oauth_state', state);
      window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=openid%20profile%20email&state=${state}`;
      return;
    }

    setLoading(true);
    setTimeout(() => {
      onAuthSuccess({
        user: { id: 'mock-oauth-user', name: `Developer via ${provider}`, email: `dev@${provider.toLowerCase()}.com` },
        teams: [{ id: 'mock-team', name: 'Personal Workspace', slug: 'personal' }],
      });
      setLoading(false);
    }, 900);
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#1D1F20] flex flex-col">
      {/* Minimal Top Bar */}
      <header className="h-14 bg-white border-b border-[#E2E5E9] px-4 sm:px-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src="/logo-transparent-512x512.png"
            alt="KH Cloud"
            className="w-7 h-7 object-contain"
          />
          <span className="text-sm font-semibold tracking-tight text-[#1D1F20]">KH Cloud</span>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4A5568] hover:text-[#1D1F20] px-2.5 py-1.5 rounded-md hover:bg-[#F7F8FA] transition-colors"
        >
          <ArrowLeft size={13} />
          <span>Back to home</span>
        </button>
      </header>

      {/* Centered Auth Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px] bg-white border border-[#E2E5E9] rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="mb-6">
            <h1 className="text-xl font-semibold text-[#1D1F20] tracking-tight">
              {isRegister ? 'Create your KH Cloud account' : 'Log in to KH Cloud'}
            </h1>
            <p className="text-[13px] text-[#6B7280] mt-1">
              {isRegister
                ? 'Deploy apps, managed databases, and edge workers in minutes.'
                : 'Enter your credentials to access your control plane.'}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-md bg-[#FEF2F2] border border-[#FECACA] flex items-start gap-2.5 text-[#DC2626]">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span className="text-xs leading-relaxed">{error}</span>
            </div>
          )}

          {/* SSO Buttons */}
          <div className="grid grid-cols-2 gap-2.5 mb-5">
            <button
              type="button"
              onClick={() => handleOAuthSimulate('GitHub')}
              disabled={loading}
              className="cf-btn-secondary h-10 w-full"
            >
              <GithubIcon size={15} />
              <span>GitHub</span>
            </button>
            <button
              type="button"
              onClick={() => handleOAuthSimulate('Google')}
              disabled={loading}
              className="cf-btn-secondary h-10 w-full"
            >
              <GoogleIcon size={15} />
              <span>Google</span>
            </button>
          </div>

          <div className="relative flex items-center justify-center mb-5">
            <div className="w-full h-px bg-[#E2E5E9]" />
            <span className="bg-white px-3 text-[11px] font-medium uppercase tracking-wider text-[#6B7280] shrink-0">
              or with email
            </span>
            <div className="w-full h-px bg-[#E2E5E9]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister && (
              <div>
                <label className="cf-label">Full name</label>
                <div className="relative">
                  <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Mercer"
                    className="cf-input pl-10 h-10"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="cf-label">Email address</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] pointer-events-none" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="cf-input pl-10 h-10"
                />
              </div>
            </div>

            <div>
              <label className="cf-label">Password</label>
              <div className="relative">
                <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9CA3AF] pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="cf-input pl-10 pr-10 h-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#1D1F20] p-1"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="cf-btn-primary w-full h-10 text-[13px] mt-2"
            >
              {loading ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <>
                  <span>{isRegister ? 'Create Account' : 'Log In'}</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-[#E2E5E9] text-center text-[13px] text-[#6B7280]">
            {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
            <button
              type="button"
              onClick={() => {
                setIsRegister(!isRegister);
                setError(null);
              }}
              className="font-semibold text-[#0051C3] hover:underline"
            >
              {isRegister ? 'Log in' : 'Sign up'}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
