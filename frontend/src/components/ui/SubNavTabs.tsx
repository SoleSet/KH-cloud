'use client';

import React from 'react';

export interface SubNavTabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  count?: number | string;
}

interface SubNavTabsProps {
  items: SubNavTabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}

export function SubNavTabs({ items, activeId, onChange, className = '' }: SubNavTabsProps) {
  return (
    <div className={`px-4 sm:px-6 lg:px-8 shrink-0 ${className}`}>
      <div className="cf-tab-bar" role="tablist">
        {items.map((item) => {
          const isActive = activeId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(item.id)}
              className={`cf-tab inline-flex items-center gap-1.5 ${isActive ? 'active' : ''}`}
            >
              {item.icon && (
                <span className={isActive ? 'text-[#F6821F]' : 'text-[#6B7280]'}>
                  {item.icon}
                </span>
              )}
              <span>{item.label}</span>
              {item.count !== undefined && (
                <span
                  className={`text-[11px] px-1.5 py-0.5 rounded-full tabular-nums ${
                    isActive
                      ? 'bg-[#FFF4ED] text-[#C25700] font-semibold'
                      : 'bg-[#F3F4F6] text-[#6B7280]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
