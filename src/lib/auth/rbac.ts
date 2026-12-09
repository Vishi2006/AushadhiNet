import { analyzeNetwork } from '@/lib/engine';
import type {
  AuditLog,
  CanonicalRole,
  ConsumptionLog,
  Facility,
  InventoryBatch,
  Medicine,
  NetworkAnalysisResult,
  NotificationItem,
  Profile,
  PurchaseOrderRecord,
  SimulationOverrides,
  TransferOrder,
} from '@/lib/engine/types';

export interface RolePermissions {
  roles: CanonicalRole[];
  primaryRole: CanonicalRole;
  isSuperAdmin: boolean;
  isNetworkWide: boolean;
  isFacilityScoped: boolean;
  canManageFacilities: boolean;
  canManageUsers: boolean;
  canManageCatalogue: boolean;
  canManageInventory: boolean;
  canApproveTransfers: boolean;
  canManageProcurement: boolean;
  canRunSimulation: boolean;
}

export const ROLE_LABELS: Record<CanonicalRole, string> = {
  super_admin: 'Super Administrator',
  hospital_admin: 'Hospital Administrator',
  pharmacist: 'Pharmacist / Inventory Manager',
  procurement_officer: 'Procurement Officer',
  network_coordinator: 'Network Coordinator',
};

export function resolveCanonicalRoles(profile: Pick<Profile, 'role' | 'roles'>): CanonicalRole[] {
  const validSet = new Set<CanonicalRole>([
    'super_admin',
    'hospital_admin',
    'pharmacist',
    'procurement_officer',
    'network_coordinator',
  ]);

  const collected = new Set<CanonicalRole>();

  if (Array.isArray(profile.roles)) {
    for (const r of profile.roles) {
      if (validSet.has(r)) collected.add(r);
    }
  }

  if (profile.role === 'cmo') {
    collected.add('super_admin');
    collected.add('network_coordinator');
  } else if (validSet.has(profile.role as CanonicalRole)) {
    collected.add(profile.role as CanonicalRole);
  }

  if (collected.size === 0) {
    collected.add('pharmacist');
  }

  return [...collected];
}

export function getPermissions(profile: Pick<Profile, 'role' | 'roles' | 'facility_id'>): RolePermissions {
  const roles = resolveCanonicalRoles(profile);
  const has = (r: CanonicalRole) => roles.includes(r);

  const isSuperAdmin = has('super_admin');
  const isNetworkWide =
    isSuperAdmin || has('network_coordinator') || has('procurement_officer');
  const isFacilityScoped = !isNetworkWide;

  return {
    roles,
    primaryRole: roles[0] ?? 'pharmacist',
    isSuperAdmin,
    isNetworkWide,
    isFacilityScoped,
    canManageFacilities: isSuperAdmin,
    canManageUsers: isSuperAdmin,
    canManageCatalogue: isSuperAdmin || has('procurement_officer'),
    canManageInventory: isSuperAdmin || has('hospital_admin') || has('pharmacist'),
    canApproveTransfers:
      isSuperAdmin || has('network_coordinator') || has('hospital_admin'),
    canManageProcurement:
      isSuperAdmin || has('procurement_officer') || has('hospital_admin'),
    canRunSimulation: isSuperAdmin || has('network_coordinator'),
  };
}

export interface ScopedDashboardPayload {
  profile: Profile;
  permissions: RolePermissions;
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  consumptionLogs: ConsumptionLog[];
  transferOrders: TransferOrder[];
  purchaseOrderRecords: PurchaseOrderRecord[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
  analysis: NetworkAnalysisResult;
}

/**
 * Enforces backend facility-level data isolation.
 * Facility-scoped users (Pharmacist, Hospital Admin) receive ONLY their own
 * facility's inventory, consumption history, ML forecasts, and expiry risks,
 * plus connected partner nodes directly involved in their transfer proposals/orders.
 */
export function scopeDashboardDataForUser(params: {
  profile: Profile;
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  consumptionLogs: ConsumptionLog[];
  transferOrders: TransferOrder[];
  purchaseOrderRecords: PurchaseOrderRecord[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
  simulation?: SimulationOverrides | null;
}): ScopedDashboardPayload {
  const {
    profile,
    facilities,
    medicines,
    batches,
    consumptionLogs,
    transferOrders,
    purchaseOrderRecords,
    notifications,
    auditLogs,
    simulation = null,
  } = params;

  const permissions = getPermissions(profile);
  const fullAnalysis = analyzeNetwork({
    facilities,
    medicines,
    batches,
    consumptionLogs,
    simulation: permissions.canRunSimulation ? simulation : null,
  });

  if (!permissions.isFacilityScoped) {
    return {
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
      analysis: fullAnalysis,
    };
  }

  if (!profile.facility_id) {
    return {
      profile,
      permissions,
      facilities: [],
      medicines,
      batches: [],
      consumptionLogs: [],
      transferOrders: [],
      purchaseOrderRecords: [],
      notifications: notifications.filter((n) => n.facility_id === null),
      auditLogs: auditLogs.filter((l) => l.actor_id === profile.id),
      analysis: {
        forecasts: [],
        expiryRisks: [],
        transferProposals: [],
        purchaseOrders: [],
        kpis: {
          criticalStockoutsCount: 0,
          expiryRiskBatchesCount: 0,
          activeProposalsCount: 0,
          totalWastagePreventedInr: 0,
        },
      },
    };
  }

  const ownId = profile.facility_id;
  const ownFacility = facilities.find((f) => f.id === ownId);

  const scopedProposals = fullAnalysis.transferProposals.filter(
    (p) => p.donorFacilityId === ownId || p.recipientFacilityId === ownId
  );

  const scopedOrders = transferOrders.filter(
    (o) => o.donor_facility_id === ownId || o.recipient_facility_id === ownId
  );

  const connectedFacilityIds = new Set<string>([ownId]);
  for (const p of scopedProposals) {
    connectedFacilityIds.add(p.donorFacilityId);
    connectedFacilityIds.add(p.recipientFacilityId);
  }
  for (const o of scopedOrders) {
    connectedFacilityIds.add(o.donor_facility_id);
    connectedFacilityIds.add(o.recipient_facility_id);
  }

  const scopedFacilities = facilities.filter((f) =>
    connectedFacilityIds.has(f.id)
  );
  const scopedBatches = batches.filter((b) => b.facility_id === ownId);
  const scopedLogs = consumptionLogs.filter((l) => l.facility_id === ownId);
  const scopedForecasts = fullAnalysis.forecasts.filter(
    (f) => f.facilityId === ownId
  );
  const scopedExpiryRisks = fullAnalysis.expiryRisks.filter(
    (e) => e.facilityId === ownId
  );
  const scopedPoDrafts = ownFacility
    ? fullAnalysis.purchaseOrders.filter((po) =>
        po.criticalFacilities.some((label) => label.startsWith(ownFacility.name))
      )
    : [];

  const scopedPoRecords = purchaseOrderRecords.filter(
    (po) => po.facility_id === ownId || po.facility_id === null
  );

  const scopedNotifications = notifications.filter(
    (n) => n.facility_id === ownId || n.facility_id === null
  );

  const scopedAuditLogs = auditLogs.filter(
    (log) =>
      log.actor_id === profile.id ||
      log.entity_id === ownId ||
      JSON.stringify(log.metadata).includes(ownId)
  );

  const scopedAnalysis: NetworkAnalysisResult = {
    forecasts: scopedForecasts,
    expiryRisks: scopedExpiryRisks,
    transferProposals: scopedProposals,
    purchaseOrders: scopedPoDrafts,
    kpis: {
      criticalStockoutsCount: scopedForecasts.filter(
        (f) => f.riskStatus === 'CRITICAL'
      ).length,
      expiryRiskBatchesCount: scopedExpiryRisks.filter(
        (e) => e.status === 'WASTAGE_RISK'
      ).length,
      activeProposalsCount: scopedProposals.length,
      totalWastagePreventedInr: Number(
        scopedProposals.reduce((sum, p) => sum + p.rupeesSaved, 0).toFixed(2)
      ),
    },
  };

  return {
    profile,
    permissions,
    facilities: scopedFacilities,
    medicines,
    batches: scopedBatches,
    consumptionLogs: scopedLogs,
    transferOrders: scopedOrders,
    purchaseOrderRecords: scopedPoRecords,
    notifications: scopedNotifications,
    auditLogs: scopedAuditLogs,
    analysis: scopedAnalysis,
  };
}
