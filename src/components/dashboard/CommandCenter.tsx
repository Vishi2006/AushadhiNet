'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  Activity,
  AlertOctagon,
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  BrainCircuit,
  Building2,
  Clock,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  PackagePlus,
  Plus,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { ROLE_LABELS, type ScopedDashboardPayload } from '@/lib/auth/rbac';
import type { SimulationOverrides } from '@/lib/engine/types';
import { createClient } from '@/lib/supabase/client';
import { formatInr } from '@/lib/utils';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';
import { AdminDirectoryTab } from './AdminDirectoryTab';
import { InventoryBatchesTab } from './InventoryBatchesTab';
import { OnboardFacilityModal } from './OnboardFacilityModal';
import { ProcurementCenterTab } from './ProcurementCenterTab';
import { RedistributionTab } from './RedistributionTab';
import { SupplyIntelligenceTab } from './SupplyIntelligenceTab';

const AnalyticsHistoryTab = dynamic(
  () => import('./AnalyticsHistoryTab').then((mod) => mod.AnalyticsHistoryTab),
  {
    ssr: false,
    loading: () => (
      <Card className="p-6 text-xs text-slate-600">
        Loading demand analytics charts...
      </Card>
    ),
  }
);

const NetworkGraphTab = dynamic(
  () => import('./NetworkGraphTab').then((mod) => mod.NetworkGraphTab),
  {
    ssr: false,
    loading: () => (
      <Card className="p-6 text-xs text-slate-600">
        Loading network topology graph...
      </Card>
    ),
  }
);

type SectionKey =
  | 'overview'
  | 'intelligence'
  | 'inventory'
  | 'analytics'
  | 'redistribution'
  | 'procurement'
  | 'admin'
  | 'audit';

interface CommandCenterProps {
  initialPayload: ScopedDashboardPayload;
}

export function CommandCenter({ initialPayload }: CommandCenterProps) {
  const router = useRouter();
  const [payload, setPayload] = useState<ScopedDashboardPayload>(initialPayload);
  const [activeSection, setActiveSection] = useState<SectionKey>('overview');
  const [simulation, setSimulation] = useState<SimulationOverrides | null>(null);
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const {
    profile,
    permissions,
    facilities,
    medicines,
    batches,
    consumptionLogs,
    transferOrders,
    purchaseOrderRecords,
    notifications,
    auditLogs,
    analysis,
  } = payload;

  const ownFacility = profile.facility_id
    ? facilities.find((f) => f.id === profile.facility_id) ?? null
    : null;

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  async function refreshDashboard(simOverride: SimulationOverrides | null = simulation) {
    const res = await fetch('/api/dashboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ simulation: simOverride }),
    });
    if (res.ok) {
      const next = (await res.json()) as ScopedDashboardPayload;
      setPayload(next);
    }
  }

  async function handleApplySimulation(sim: SimulationOverrides | null) {
    setSimulation(sim);
    await refreshDashboard(sim);
  }

  async function handleResetDemo() {
    if (!permissions.isSuperAdmin) return;
    setResetting(true);
    try {
      const res = await fetch('/api/seed', { method: 'POST' });
      if (res.ok) {
        setSimulation(null);
        await refreshDashboard(null);
      }
    } finally {
      setResetting(false);
    }
  }

  async function handleMarkNotificationsRead() {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAll: true }),
    });
    await refreshDashboard();
  }

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/login');
    router.refresh();
  }

  const navItems: Array<{
    key: SectionKey;
    label: string;
    icon: React.ReactNode;
    visible: boolean;
    badge?: number;
  }> = [
    {
      key: 'overview',
      label: permissions.isFacilityScoped ? 'My Store Overview' : 'Network Overview',
      icon: <LayoutDashboard className="h-4 w-4" />,
      visible: true,
    },
    {
      key: 'intelligence',
      label: 'Supply Intelligence',
      icon: <BrainCircuit className="h-4 w-4" />,
      visible: true,
    },
    {
      key: 'inventory',
      label: 'Inventory & Batches',
      icon: <Boxes className="h-4 w-4" />,
      visible: true,
    },
    {
      key: 'analytics',
      label: 'Analytics & ML Forecast',
      icon: <BarChart3 className="h-4 w-4" />,
      visible: true,
    },
    {
      key: 'redistribution',
      label: 'Redistribution Center',
      icon: <ArrowLeftRight className="h-4 w-4" />,
      visible: !permissions.roles.every((r) => r === 'procurement_officer'),
      badge: analysis.transferProposals.length,
    },
    {
      key: 'procurement',
      label: 'Procurement Center',
      icon: <PackagePlus className="h-4 w-4" />,
      visible:
        permissions.canManageProcurement ||
        permissions.isNetworkWide ||
        permissions.isFacilityScoped,
      badge: analysis.purchaseOrders.length,
    },
    {
      key: 'admin',
      label: permissions.isSuperAdmin
        ? 'Facilities, Catalogue & Users'
        : 'Medicine Catalogue',
      icon: <Building2 className="h-4 w-4" />,
      visible: permissions.canManageFacilities || permissions.canManageCatalogue,
    },
    {
      key: 'audit',
      label: 'Notifications & Audit',
      icon: <Bell className="h-4 w-4" />,
      visible: true,
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
  ];

  return (
    <div className="min-h-screen bg-[#f4f7f9] text-slate-900 flex flex-col lg:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-teal-700 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>
      {/* Enterprise Sidebar */}
      <aside aria-label="Workspace navigation" className="w-full lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col">
        <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3.5 shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-teal-700 text-white">
            <Activity className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-semibold tracking-tight text-slate-900">
              AushadhiNet
            </h1>
            <p className="truncate text-[11px] text-slate-500">
              {ownFacility ? ownFacility.name : 'District Supply Intelligence'}
            </p>
          </div>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 space-y-1 p-3 overflow-x-auto lg:overflow-x-visible lg:overflow-y-auto flex lg:flex-col gap-1 lg:gap-0">
          {navItems
            .filter((item) => item.visible)
            .map((item) => {
              const isActive = activeSection === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setActiveSection(item.key)}
                  className={`flex items-center justify-between gap-2 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-teal-50 text-teal-800 border border-teal-200'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 border border-transparent'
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
              <p className="text-[10px] text-slate-500">
                Facility-isolated view active
              </p>
            )}
          </div>
          <Button
            size="sm"
            variant="outline"
            className="w-full"
            onClick={handleLogout}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white px-4 py-3 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                {navItems.find((n) => n.key === activeSection)?.label}
              </h2>
              {simulation && (
                <StatusBadge variant="warning">Simulation Active</StatusBadge>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {permissions.isFacilityScoped && ownFacility
                ? `Scoped to ${ownFacility.name} (${ownFacility.hfr_code}) + connected transfer partners`
                : 'Authorized network-wide supply chain telemetry'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permissions.canManageFacilities && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setOnboardOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Register Facility
              </Button>
            )}
            {permissions.isSuperAdmin && (
              <Button
                size="sm"
                variant="outline"
                disabled={resetting}
                onClick={handleResetDemo}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {resetting ? 'Resetting...' : 'Reset Demo Data'}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="lg:hidden"
              aria-label="Sign out"
              onClick={handleLogout}
            >
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 sm:p-6 space-y-5 max-w-7xl w-full mx-auto">
          {/* Personalized KPI Strip */}
          <section
            aria-label="Key Performance Indicators"
            aria-live="polite"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">
                  Critical Stockouts Predicted
                </p>
                <AlertOctagon className="h-4 w-4 text-red-600" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <p className="text-2xl font-semibold tracking-tight font-mono">
                  {analysis.kpis.criticalStockoutsCount}
                </p>
                <StatusBadge
                  variant={
                    analysis.kpis.criticalStockoutsCount > 0
                      ? 'critical'
                      : 'healthy'
                  }
                >
                  {analysis.kpis.criticalStockoutsCount > 0
                    ? 'CRITICAL'
                    : 'HEALTHY'}
                </StatusBadge>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">
                  Batches at Expiry Risk
                </p>
                <Clock className="h-4 w-4 text-amber-600" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <p className="text-2xl font-semibold tracking-tight font-mono">
                  {analysis.kpis.expiryRiskBatchesCount}
                </p>
                <StatusBadge
                  variant={
                    analysis.kpis.expiryRiskBatchesCount > 0
                      ? 'warning'
                      : 'healthy'
                  }
                >
                  {analysis.kpis.expiryRiskBatchesCount > 0
                    ? 'FEFO ALERT'
                    : 'SAFE'}
                </StatusBadge>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">
                  {permissions.isFacilityScoped
                    ? 'My Connected Transfers'
                    : 'Active Transfer Proposals'}
                </p>
                <ArrowLeftRight className="h-4 w-4 text-teal-700" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <p className="text-2xl font-semibold tracking-tight font-mono">
                  {analysis.kpis.activeProposalsCount}
                </p>
                <StatusBadge variant="clinical">Min-Cost Solver</StatusBadge>
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-slate-500">
                  Wastage &amp; Stockout Value Saved
                </p>
                <IndianRupee className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 flex items-baseline justify-between">
                <p className="text-2xl font-semibold tracking-tight font-mono">
                  {formatInr(analysis.kpis.totalWastagePreventedInr)}
                </p>
                <StatusBadge variant="healthy">Preserved</StatusBadge>
              </div>
            </Card>
          </section>

          {/* Section Views */}
          {activeSection === 'overview' && (
            <NetworkGraphTab
              facilities={facilities}
              medicines={medicines}
              batches={batches}
              consumptionLogs={consumptionLogs}
              forecasts={analysis.forecasts}
              transferProposals={analysis.transferProposals}
              ownFacilityId={profile.facility_id}
              isFacilityScoped={permissions.isFacilityScoped}
            />
          )}

          {activeSection === 'intelligence' && (
            <SupplyIntelligenceTab
              scopeLabel={
                ownFacility
                  ? `${ownFacility.name} (${ownFacility.hfr_code})`
                  : 'Jaipur District Health Network'
              }
              facilities={facilities}
              medicines={medicines}
              forecasts={analysis.forecasts}
              expiryRisks={analysis.expiryRisks}
              transferProposals={analysis.transferProposals}
              purchaseOrders={analysis.purchaseOrders}
              canRunSimulation={permissions.canRunSimulation}
              simulation={simulation}
              onApplySimulation={handleApplySimulation}
            />
          )}

          {activeSection === 'inventory' && (
            <InventoryBatchesTab
              facilities={facilities}
              medicines={medicines}
              batches={batches}
              expiryRisks={analysis.expiryRisks}
              ownFacilityId={profile.facility_id}
              isFacilityScoped={permissions.isFacilityScoped}
              canManageInventory={permissions.canManageInventory}
              onRefresh={() => refreshDashboard()}
            />
          )}

          {activeSection === 'analytics' && (
            <AnalyticsHistoryTab
              facilities={
                permissions.isFacilityScoped && ownFacility
                  ? [ownFacility]
                  : facilities
              }
              medicines={medicines}
              batches={batches}
              consumptionLogs={consumptionLogs}
              forecasts={analysis.forecasts}
              actorId={profile.id}
              actorRole={profile.role}
              onRefresh={() => refreshDashboard()}
            />
          )}

          {activeSection === 'redistribution' && (
            <RedistributionTab
              proposals={analysis.transferProposals}
              forecasts={analysis.forecasts}
              transferOrders={transferOrders}
              facilities={facilities}
              medicines={medicines}
              canApproveTransfers={permissions.canApproveTransfers}
              isSimulationActive={simulation !== null}
              onRefresh={() => refreshDashboard()}
            />
          )}

          {activeSection === 'procurement' && (
            <ProcurementCenterTab
              purchaseOrderDrafts={analysis.purchaseOrders}
              purchaseOrderRecords={purchaseOrderRecords}
              medicines={medicines}
              canManageProcurement={permissions.canManageProcurement}
              canApproveOrders={
                permissions.isSuperAdmin || permissions.canApproveTransfers
              }
              onRefresh={() => refreshDashboard()}
            />
          )}

          {activeSection === 'admin' && (
            <AdminDirectoryTab
              facilities={facilities}
              medicines={medicines}
              canManageFacilities={permissions.canManageFacilities}
              canManageCatalogue={permissions.canManageCatalogue}
              canManageUsers={permissions.canManageUsers}
              onOpenOnboardModal={() => setOnboardOpen(true)}
              onRefresh={() => refreshDashboard()}
            />
          )}

          {activeSection === 'audit' && (
            <div className="space-y-5">
              {/* Notifications Feed */}
              <Card className="p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Bell className="h-4 w-4 text-teal-700" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      Alerts &amp; Notifications ({notifications.length})
                    </h3>
                  </div>
                  {unreadCount > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleMarkNotificationsRead}
                    >
                      Mark All Read
                    </Button>
                  )}
                </div>
                <div className="space-y-2">
                  {notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`flex items-start justify-between rounded border px-3 py-2 text-xs ${
                        n.is_read
                          ? 'border-slate-200 bg-white text-slate-600'
                          : 'border-teal-200 bg-teal-50/40 text-slate-900'
                      }`}
                    >
                      <div>
                        <p className="font-semibold">{n.title}</p>
                        <p className="mt-0.5 text-[11px]">{n.message}</p>
                      </div>
                      <StatusBadge
                        variant={
                          n.severity === 'critical'
                            ? 'critical'
                            : n.severity === 'warning'
                              ? 'warning'
                              : 'clinical'
                        }
                      >
                        {n.severity.toUpperCase()}
                      </StatusBadge>
                    </div>
                  ))}
                  {notifications.length === 0 && (
                    <p className="text-xs text-slate-500">
                      No notifications for your facility.
                    </p>
                  )}
                </div>
              </Card>

              {/* Immutable Audit Trail */}
              <Card className="overflow-hidden">
                <div className="flex flex-col gap-2 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Immutable Audit Trail ({auditLogs.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      Append-only activity log for inventory, transfers, procurement, and RBAC changes.
                    </p>
                  </div>
                  <StatusBadge variant="healthy">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Zero Patient PII • Illustrative Facility Codes
                  </StatusBadge>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-2.5 font-medium">Timestamp</th>
                        <th className="px-4 py-2.5 font-medium">Actor Role</th>
                        <th className="px-4 py-2.5 font-medium">Action</th>
                        <th className="px-4 py-2.5 font-medium">Entity</th>
                        <th className="px-4 py-2.5 font-medium">Metadata</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {auditLogs.slice(0, 25).map((log) => (
                        <tr key={log.id}>
                          <td className="px-4 py-2.5 text-slate-500 whitespace-nowrap">
                            {new Date(log.created_at).toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusBadge variant="neutral">
                              {log.actor_role.toUpperCase()}
                            </StatusBadge>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] font-medium text-slate-900">
                            {log.action}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600">
                            {log.entity_type}:{log.entity_id.slice(0, 12)}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 max-w-md truncate">
                            {JSON.stringify(log.metadata)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}
        </main>
      </div>

      <OnboardFacilityModal
        open={onboardOpen}
        onClose={() => setOnboardOpen(false)}
        onSuccess={() => refreshDashboard()}
      />
    </div>
  );
}
