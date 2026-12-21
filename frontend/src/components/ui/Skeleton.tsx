'use client';

import React from 'react';

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = '' }: SkeletonProps) {
  return <div className={`cf-skeleton rounded ${className}`} aria-hidden="true" />;
}

export function StatCardSkeleton() {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-lg px-5 py-4 flex flex-col justify-between gap-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-4 w-4 rounded" />
      </div>
      <Skeleton className="h-7 w-16" />
      <Skeleton className="h-3 w-32" />
    </div>
  );
}

interface TableSkeletonProps {
  rows?: number;
  cols?: number;
  showToolbar?: boolean;
}

export function TableSkeleton({ rows = 5, cols = 5, showToolbar = true }: TableSkeletonProps) {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.02)]">
      {showToolbar && (
        <div className="px-5 py-3.5 border-b border-[#E5E7EB] flex items-center justify-between gap-3">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-8 w-52 rounded-md" />
        </div>
      )}
      <div className="px-5 py-2.5 bg-[#FAFBFB] border-b border-[#E5E7EB] grid gap-4" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={i} className="h-3 w-20" />
        ))}
      </div>
      <div className="divide-y divide-[#F1F3F5]">
        {Array.from({ length: rows }).map((_, rIdx) => (
          <div
            key={rIdx}
            className="px-5 py-3.5 grid items-center gap-4"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((_, cIdx) => (
              <Skeleton
                key={cIdx}
                className={cIdx === 0 ? 'h-4 w-32' : cIdx === cols - 1 ? 'h-7 w-20 ml-auto rounded-md' : 'h-3.5 w-24'}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DetailWorkspaceSkeleton() {
  return (
    <div className="bg-white border border-[#E5E7EB] rounded-lg overflow-hidden grid grid-cols-1 md:grid-cols-[228px_1fr] min-h-[480px]">
      <div className="border-b md:border-b-0 md:border-r border-[#E5E7EB] p-4 space-y-3">
        <Skeleton className="h-3.5 w-24" />
        <div className="space-y-2 pt-1">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full rounded-md" />
          ))}
        </div>
      </div>
      <div className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-8 w-56 rounded-md" />
        </div>
        <TableSkeleton rows={5} cols={4} showToolbar={false} />
      </div>
    </div>
  );
}

export function DashboardShellSkeleton() {
  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F9FAFB]">
      {/* Header Skeleton */}
      <div className="h-14 bg-white border-b border-[#E5E7EB] px-4 sm:px-5 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <Skeleton className="w-7 h-7 rounded-md" />
          <Skeleton className="h-4 w-20" />
          <div className="hidden md:block w-px h-5 bg-[#E5E7EB]" />
          <Skeleton className="hidden md:block h-8 w-36 rounded-md" />
        </div>
        <div className="flex items-center gap-2.5">
          <Skeleton className="hidden md:block h-8 w-48 rounded-md" />
          <Skeleton className="h-8 w-8 rounded-full" />
        </div>
      </div>

      <div className="flex-1 flex min-h-0">
        {/* Sidebar Skeleton */}
        <aside className="hidden md:flex w-[232px] bg-white border-r border-[#E5E7EB] p-3 flex-col gap-5 shrink-0">
          {Array.from({ length: 3 }).map((_, gIdx) => (
            <div key={gIdx} className="space-y-2">
              <Skeleton className="h-2.5 w-24 mx-2" />
              <div className="space-y-1">
                {Array.from({ length: 3 }).map((_, iIdx) => (
                  <Skeleton key={iIdx} className="h-8 w-full rounded-md" />
                ))}
              </div>
            </div>
          ))}
        </aside>

        {/* Main Content Skeleton */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <Skeleton className="h-6 w-44" />
              <Skeleton className="h-3.5 w-72 max-w-full" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-9 w-24 rounded-md" />
              <Skeleton className="h-9 w-32 rounded-md" />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </div>

          <TableSkeleton rows={5} cols={5} />
        </main>
      </div>
    </div>
  );
}

export function AuthSkeleton() {
  return (
    <div className="min-h-screen w-screen bg-[#F9FAFB] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-[#E5E7EB] rounded-xl p-7 space-y-5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <Skeleton className="w-8 h-8 rounded-md" />
          <Skeleton className="h-5 w-24" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="h-3.5 w-60" />
        </div>
        <div className="space-y-3 pt-1">
          <Skeleton className="h-10 w-full rounded-md" />
          <Skeleton className="h-10 w-full rounded-md" />
          <Skeleton className="h-10 w-full rounded-md" />
        </div>
      </div>
    </div>
  );
}
