import assert from 'node:assert/strict';
import { test } from 'vitest';
import { getPermissions, scopeDashboardDataForUser } from '../rbac';
import type {
  ConsumptionLog,
  Facility,
  InventoryBatch,
  Medicine,
  Profile,
} from '@/lib/engine/types';

test('getPermissions maps legacy cmo to super_admin + network_coordinator and isolates pharmacist', () => {
  const cmoPerms = getPermissions({
    role: 'cmo',
    roles: undefined,
    facility_id: null,
  });
  assert.equal(cmoPerms.isSuperAdmin, true);
  assert.equal(cmoPerms.isNetworkWide, true);
  assert.equal(cmoPerms.isFacilityScoped, false);

  const pharmPerms = getPermissions({
    role: 'pharmacist',
    roles: ['pharmacist'],
    facility_id: 'fac-bagru',
  });
  assert.equal(pharmPerms.isSuperAdmin, false);
  assert.equal(pharmPerms.isNetworkWide, false);
  assert.equal(pharmPerms.isFacilityScoped, true);
  assert.equal(pharmPerms.canManageInventory, true);
  assert.equal(pharmPerms.canManageUsers, false);
});

test('scopeDashboardDataForUser strictly isolates facility batches, logs, and forecasts for local pharmacist', () => {
  const facilities: Facility[] = [
    {
      id: 'fac-warehouse',
      hfr_code: 'HFR-W',
      name: 'Central Warehouse',
      type: 'warehouse',
      district: 'Jaipur',
      lat: 26.9,
      lng: 75.7,
      has_cold_chain: true,
    },
    {
      id: 'fac-bagru',
      hfr_code: 'HFR-B',
      name: 'Bagru PHC',
      type: 'phc',
      district: 'Jaipur',
      lat: 26.8,
      lng: 75.5,
      has_cold_chain: false,
    },
    {
      id: 'fac-unrelated',
      hfr_code: 'HFR-U',
      name: 'Unrelated Clinic',
      type: 'chc',
      district: 'Jaipur',
      lat: 27.1,
      lng: 75.8,
      has_cold_chain: true,
    },
  ];

  const medicines: Medicine[] = [
    {
      id: 'med-ors',
      name: 'ORS Packets',
      category: 'Hydration',
      requires_cold_chain: false,
      unit_cost_inr: 18,
      supplier_lead_time_days: 4,
    },
  ];

  const batches: InventoryBatch[] = [
    {
      id: 'b-w',
      facility_id: 'fac-warehouse',
      medicine_id: 'med-ors',
      batch_number: 'W1',
      quantity: 1000,
      expiry_date: '2027-01-01',
    },
    {
      id: 'b-b',
      facility_id: 'fac-bagru',
      medicine_id: 'med-ors',
      batch_number: 'B1',
      quantity: 20,
      expiry_date: '2027-01-01',
    },
    {
      id: 'b-u',
      facility_id: 'fac-unrelated',
      medicine_id: 'med-ors',
      batch_number: 'U1',
      quantity: 500,
      expiry_date: '2027-01-01',
    },
  ];

  const logs: ConsumptionLog[] = [
    { facility_id: 'fac-warehouse', medicine_id: 'med-ors', date: '2026-06-01', units_consumed: 10 },
    { facility_id: 'fac-bagru', medicine_id: 'med-ors', date: '2026-06-01', units_consumed: 25 },
    { facility_id: 'fac-unrelated', medicine_id: 'med-ors', date: '2026-06-01', units_consumed: 15 },
  ];

  const pharmacistProfile: Profile = {
    id: 'user-pharm',
    email: 'pharmacist@bagruphc.in',
    full_name: 'Meera Sharma',
    role: 'pharmacist',
    roles: ['pharmacist'],
    facility_id: 'fac-bagru',
  };

  const scoped = scopeDashboardDataForUser({
    profile: pharmacistProfile,
    facilities,
    medicines,
    batches,
    consumptionLogs: logs,
    transferOrders: [],
    purchaseOrderRecords: [],
    notifications: [],
    auditLogs: [],
  });

  // Only Bagru's batches, consumption logs, and forecasts are exposed
  assert.deepEqual(
    scoped.batches.map((b) => b.facility_id),
    ['fac-bagru']
  );
  assert.deepEqual(
    scoped.consumptionLogs.map((l) => l.facility_id),
    ['fac-bagru']
  );
  assert.deepEqual(
    scoped.analysis.forecasts.map((f) => f.facilityId),
    ['fac-bagru']
  );

  // Unrelated clinic is NOT exposed; connected warehouse IS visible as transfer partner
  const visibleIds = scoped.facilities.map((f) => f.id);
  assert.ok(visibleIds.includes('fac-bagru'));
  assert.ok(visibleIds.includes('fac-warehouse'));
  assert.ok(!visibleIds.includes('fac-unrelated'));
});
