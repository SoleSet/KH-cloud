'use client';

import React from 'react';

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  accent?: 'default' | 'orange' | 'green' | 'blue' | 'red';
}

export function StatCard({ label, value, hint, icon, accent = 'default' }: StatCardProps) {
  const accentText =
    accent === 'orange'
      ? 'text-[#F6821F]'
      : accent === 'green'
      ? 'text-[#16A34A]'
      : accent === 'blue'
      ? 'text-[#0051C3]'
      : accent === 'red'
      ? 'text-[#DC2626]'
      : 'text-[#1D1F20]';

  return (
    <div className="bg-white border border-[#E2E5E9] rounded-md p-4 flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#6B7280]">{label}</span>
        {icon && <span className="text-[#9CA3AF] shrink-0">{icon}</span>}
      </div>
      <div className={`text-2xl font-semibold tracking-tight tabular-nums ${accentText}`}>
        {value}
      </div>
      {hint && <div className="text-xs text-[#6B7280] leading-snug">{hint}</div>}
    </div>
  );
}
