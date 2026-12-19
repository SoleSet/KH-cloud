'use client';

import React from 'react';

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="bg-white border border-[#E2E5E9] rounded-md cf-empty">
      <div className="cf-empty-icon">{icon}</div>
      <h3 className="text-sm font-semibold text-[#1D1F20]">{title}</h3>
      <p className="text-[13px] text-[#6B7280] max-w-md leading-relaxed">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
