'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  BrainCircuit,
  Building2,
  LayoutDashboard,
  LogOut,
  PackagePlus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import type { ScopedDashboardPayload } from '@/lib/auth/rbac';
import type { SimulationOverrides } from '@/lib/engine/types';
import { createClient } from '@/lib/supabase/client';
import { Button, Card, StatusBadge } from '@/components/ui/primitives';
import { AdminDirectoryTab } from './AdminDirectoryTab';
import { AuditNotificationsTab } from './AuditNotificationsTab';
import { DashboardKpiStrip } from './DashboardKpiStrip';
import { DashboardSidebar, type DashboardNavItem } from './DashboardSidebar';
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
  isDemo?: boolean;
}

export function CommandCenter({ initialPayload, isDemo = false }: CommandCenterProps) {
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

  const navItems: DashboardNavItem<SectionKey>[] = [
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
      <DashboardSidebar
        navItems={navItems}
        activeSection={activeSection}
        ownFacility={ownFacility}
        profile={profile}
        permissions={permissions}
        onSelectSection={setActiveSection}
        onLogout={handleLogout}
      />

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
              {isDemo && (
                <StatusBadge variant="clinical">Demo session</StatusBadge>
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
          <DashboardKpiStrip
            kpis={analysis.kpis}
            isFacilityScoped={permissions.isFacilityScoped}
          />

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
            <AuditNotificationsTab
              notifications={notifications}
              auditLogs={auditLogs}
              unreadCount={unreadCount}
              onMarkAllRead={handleMarkNotificationsRead}
            />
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
