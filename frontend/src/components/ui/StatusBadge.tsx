'use client';

import React from 'react';

export type BadgeTone = 'green' | 'red' | 'yellow' | 'blue' | 'neutral' | 'accent';

interface StatusBadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}

const TONE_MAP: Record<BadgeTone, string> = {
  green: 'cf-badge-green',
  red: 'cf-badge-red',
  yellow: 'cf-badge-yellow',
  blue: 'cf-badge-blue',
  neutral: 'cf-badge-neutral',
  accent: 'cf-badge-accent',
};

const DOT_MAP: Record<BadgeTone, string> = {
  green: 'cf-dot-green',
  red: 'cf-dot-red',
  yellow: 'cf-dot-yellow',
  blue: 'cf-dot-blue',
  neutral: 'cf-dot-muted',
  accent: 'bg-[#F6821F]',
};

export function StatusBadge({ tone = 'neutral', dot = true, children, className = '' }: StatusBadgeProps) {
  return (
    <span className={`${TONE_MAP[tone]} ${className}`}>
      {dot && <span className={`cf-dot ${DOT_MAP[tone]}`} />}
      {children}
    </span>
  );
}
