import { describe, expect, it } from 'vitest';
import {
  getPermissions,
  resolveCanonicalRoles,
  scopeDashboardDataForUser,
} from '@/lib/auth/rbac';
import type { Facility, InventoryBatch, Medicine, Profile } from '@/lib/engine/types';

const facA: Facility = {
  id: 'fac-a',
  hfr_code: 'HFR-A',
  name: 'Facility A',
  type: 'phc',
  district: 'Jaipur',
  lat: 26.9,
  lng: 75.8,
  has_cold_chain: false,
};

const facB: Facility = {
  id: 'fac-b',
  hfr_code: 'HFR-B',
  name: 'Facility B',
  type: 'district_hospital',
  district: 'Jaipur',
  lat: 26.92,
  lng: 75.82,
  has_cold_chain: true,
};

const med: Medicine = {
  id: 'med-1',
  name: 'Paracetamol 500mg',
  category: 'Analgesic',
  requires_cold_chain: false,
  unit_cost_inr: 2,
  supplier_lead_time_days: 4,
};

const batches: InventoryBatch[] = [
  {
    id: 'b-a',
    facility_id: 'fac-a',
    medicine_id: 'med-1',
    batch_number: 'BA',
    quantity: 200,
    expiry_date: '2027-06-01',
  },
  {
    id: 'b-b',
    facility_id: 'fac-b',
    medicine_id: 'med-1',
    batch_number: 'BB',
    quantity: 500,
    expiry_date: '2027-06-01',
  },
];

describe('RBAC & Facility Scoping (comprehensive)', () => {
  it('resolves legacy cmo alias to super_admin + network_coordinator', () => {
    const roles = resolveCanonicalRoles({ role: 'cmo', roles: [] });
    expect(roles).toContain('super_admin');
    expect(roles).toContain('network_coordinator');
  });

  it('defaults to pharmacist when profile has empty or unknown roles', () => {
    const roles = resolveCanonicalRoles({
      role: 'unknown_role' as Profile['role'],
      roles: [],
    });
    expect(roles).toEqual(['pharmacist']);
  });

  it('grants network-wide permissions to super_admin, network_coordinator, and procurement_officer', () => {
    const sa = getPermissions({ role: 'super_admin', roles: ['super_admin'], facility_id: null });
    expect(sa.isSuperAdmin).toBe(true);
    expect(sa.isNetworkWide).toBe(true);
    expect(sa.canManageUsers).toBe(true);
    expect(sa.canManageFacilities).toBe(true);

    const nc = getPermissions({ role: 'network_coordinator', roles: ['network_coordinator'], facility_id: null });
    expect(nc.isNetworkWide).toBe(true);
    expect(nc.canApproveTransfers).toBe(true);
    expect(nc.canRunSimulation).toBe(true);
    expect(nc.canManageUsers).toBe(false);

    const po = getPermissions({ role: 'procurement_officer', roles: ['procurement_officer'], facility_id: null });
    expect(po.isNetworkWide).toBe(true);
    expect(po.canManageProcurement).toBe(true);
    expect(po.canManageCatalogue).toBe(true);
    expect(po.canApproveTransfers).toBe(false);
  });

  it('grants facility-scoped permissions to hospital_admin and pharmacist', () => {
    const ha = getPermissions({ role: 'hospital_admin', roles: ['hospital_admin'], facility_id: 'fac-a' });
    expect(ha.isFacilityScoped).toBe(true);
    expect(ha.canApproveTransfers).toBe(true);
    expect(ha.canManageProcurement).toBe(true);
    expect(ha.canManageInventory).toBe(true);

    const ph = getPermissions({ role: 'pharmacist', roles: ['pharmacist'], facility_id: 'fac-a' });
    expect(ph.isFacilityScoped).toBe(true);
    expect(ph.canManageInventory).toBe(true);
    expect(ph.canApproveTransfers).toBe(false);
    expect(ph.canManageProcurement).toBe(false);
  });

  it('returns empty scoped data for unassigned facility_id: null pharmacist', () => {
    const payload = scopeDashboardDataForUser({
      profile: {
        id: 'u1',
        email: 'pending@jaipurhealth.in',
        full_name: 'Pending User',
        role: 'pharmacist',
        roles: ['pharmacist'],
        facility_id: null,
      },
      facilities: [facA, facB],
      medicines: [med],
      batches,
      consumptionLogs: [],
      transferOrders: [],
      purchaseOrderRecords: [],
      notifications: [
        {
          id: 'n1',
          recipient_role: 'pharmacist',
          facility_id: 'fac-a',
          severity: 'warning',
          title: 'Private',
          message: 'Secret',
          is_read: false,
          created_at: '2026-12-01',
        },
        {
          id: 'n2',
          recipient_role: 'all',
          facility_id: null,
          severity: 'info',
          title: 'Global',
          message: 'Public',
          is_read: false,
          created_at: '2026-12-01',
        },
      ],
      auditLogs: [],
    });

    expect(payload.facilities).toHaveLength(0);
    expect(payload.batches).toHaveLength(0);
    expect(payload.notifications).toHaveLength(1);
    expect(payload.notifications[0]?.id).toBe('n2');
  });

  it('isolates facility-scoped batches and forecasts to own facility', () => {
    const payload = scopeDashboardDataForUser({
      profile: {
        id: 'u2',
        email: 'ph@fac-a.in',
        full_name: 'PH A',
        role: 'pharmacist',
        roles: ['pharmacist'],
        facility_id: 'fac-a',
      },
      facilities: [facA, facB],
      medicines: [med],
      batches,
      consumptionLogs: [],
      transferOrders: [],
      purchaseOrderRecords: [],
      notifications: [],
      auditLogs: [],
    });

    expect(payload.batches.every((b) => b.facility_id === 'fac-a')).toBe(true);
    expect(payload.analysis.forecasts.every((f) => f.facilityId === 'fac-a')).toBe(true);
  });

  it('ignores simulation overrides for facility-scoped pharmacist but applies for network_coordinator', () => {
    const sim = {
      affectedFacilityIds: ['fac-a'],
      medicineMultipliers: { 'med-1': 4 },
    };
    const pharmPayload = scopeDashboardDataForUser({
      profile: {
        id: 'u2',
        email: 'ph@fac-a.in',
        full_name: 'PH A',
        role: 'pharmacist',
        roles: ['pharmacist'],
        facility_id: 'fac-a',
      },
      facilities: [facA, facB],
      medicines: [med],
      batches,
      consumptionLogs: [
        {
          id: 'l1',
          facility_id: 'fac-a',
          medicine_id: 'med-1',
          date: '2026-12-01',
          units_consumed: 10,
        },
      ],
      transferOrders: [],
      purchaseOrderRecords: [],
      notifications: [],
      auditLogs: [],
      simulation: sim,
    });
    expect(pharmPayload.analysis.forecasts[0]?.dailyBurnRate).toBe(10);

    const ncPayload = scopeDashboardDataForUser({
      profile: {
        id: 'u3',
        email: 'nc@jaipurhealth.in',
        full_name: 'NC',
        role: 'network_coordinator',
        roles: ['network_coordinator'],
        facility_id: null,
      },
      facilities: [facA, facB],
      medicines: [med],
      batches,
      consumptionLogs: [
        {
          id: 'l1',
          facility_id: 'fac-a',
          medicine_id: 'med-1',
          date: '2026-12-01',
          units_consumed: 10,
        },
      ],
      transferOrders: [],
      purchaseOrderRecords: [],
      notifications: [],
      auditLogs: [],
      simulation: sim,
    });
    expect(
      ncPayload.analysis.forecasts.find((f) => f.facilityId === 'fac-a')
        ?.dailyBurnRate
    ).toBe(40);
  });

  it('includes connected transfer partner facilities in scoped pharmacist view', () => {
    const payload = scopeDashboardDataForUser({
      profile: {
        id: 'u2',
        email: 'ph@fac-a.in',
        full_name: 'PH A',
        role: 'pharmacist',
        roles: ['pharmacist'],
        facility_id: 'fac-a',
      },
      facilities: [facA, facB],
      medicines: [med],
      batches,
      consumptionLogs: [],
      transferOrders: [
        {
          id: 't1',
          donor_facility_id: 'fac-b',
          recipient_facility_id: 'fac-a',
          medicine_id: 'med-1',
          batch_id: 'b-b',
          quantity: 20,
          status: 'pending_approval',
          rupees_saved: 40,
          ai_brief: null,
          created_by: null,
          approved_by: null,
          created_at: '2026-12-01',
        },
      ],
      purchaseOrderRecords: [],
      notifications: [],
      auditLogs: [],
    });

    expect(payload.facilities.map((f) => f.id).sort()).toEqual(['fac-a', 'fac-b']);
    expect(payload.transferOrders).toHaveLength(1);
  });
});
