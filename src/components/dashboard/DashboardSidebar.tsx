'use client';

import React from 'react';
import { Activity, LogOut } from 'lucide-react';
import { ROLE_LABELS, type RolePermissions } from '@/lib/auth/rbac';
import type { Facility, Profile } from '@/lib/engine/types';
import { Button, StatusBadge } from '@/components/ui/primitives';

export interface DashboardNavItem<T extends string = string> {
  key: T;
  label: string;
  icon: React.ReactNode;
  visible: boolean;
  badge?: number;
}

interface DashboardSidebarProps<T extends string> {
  navItems: DashboardNavItem<T>[];
  activeSection: T;
  ownFacility: Facility | null;
  profile: Profile;
  permissions: RolePermissions;
  onSelectSection: (section: T) => void;
  onLogout: () => void;
}

export function DashboardSidebar<T extends string>({
  navItems,
  activeSection,
  ownFacility,
  profile,
  permissions,
  onSelectSection,
  onLogout,
}: DashboardSidebarProps<T>) {
  return (
    <aside
      aria-label="Workspace navigation"
      className="w-full lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col"
    >
      <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3.5 shrink-0">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-700 text-white">
          <Activity className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1 className="text-sm font-semibold tracking-tight text-slate-900">
            AushadhiNet
          </h1>
          <p className="truncate text-[11px] text-slate-600">
            {ownFacility ? ownFacility.name : 'District Supply Intelligence'}
          </p>
        </div>
      </div>

      <nav
        aria-label="Primary navigation"
        className="flex-1 space-y-1 p-3 overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto flex lg:flex-col gap-1 lg:gap-0"
      >
        {navItems
          .filter((item) => item.visible)
          .map((item) => {
            const isActive = activeSection === item.key;
            return (
              <button
                key={item.key}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectSection(item.key)}
                className={`flex items-center justify-between gap-2 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-teal-50 text-teal-800 border border-teal-200'
                    : 'text-slate-700 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  {item.label}
                </span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-semibold ${
                      isActive
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
      </nav>

      <div className="hidden lg:block border-t border-slate-200 p-3 space-y-2">
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 space-y-1">
          <p className="text-[11px] font-semibold text-slate-900 truncate">
            {profile.full_name}
          </p>
          <div className="flex flex-wrap gap-1">
            {permissions.roles.map((r) => (
              <StatusBadge key={r} variant="clinical">
                {ROLE_LABELS[r].split(' ')[0]}
              </StatusBadge>
            ))}
          </div>
          {permissions.isFacilityScoped && (
            <p className="text-[10px] text-slate-600">
              Facility-isolated view active
            </p>
          )}
        </div>
        <Button
          size="sm"
          variant="outline"
          className="w-full"
          onClick={onLogout}
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          Sign Out
        </Button>
      </div>
    </aside>
  );
}
