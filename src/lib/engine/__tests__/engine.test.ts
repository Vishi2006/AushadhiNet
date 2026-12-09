import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  analyzeNetwork,
  classifyRiskStatus,
  computeWeightedBurnRate,
  haversineDistanceKm,
} from '../index';
import type { ConsumptionLog, Facility, InventoryBatch, Medicine } from '../types';

const refDate = new Date('2026-06-01T00:00:00Z');

function makeLogs(
  facilityId: string,
  medicineId: string,
  recent7Val: number,
  prior23Val: number
): ConsumptionLog[] {
  const logs: ConsumptionLog[] = [];
  for (let i = 0; i < 30; i++) {
    const d = new Date(refDate.getTime() - i * 86400000);
    logs.push({
      facility_id: facilityId,
      medicine_id: medicineId,
      date: d.toISOString().slice(0, 10),
      units_consumed: i < 7 ? recent7Val : prior23Val,
    });
  }
  return logs;
}

test('computeWeightedBurnRate uses 60% last 7 days and 40% prior 23 days', () => {
  const logs = makeLogs('f1', 'm1', 20, 10);
  // 0.6 * 20 + 0.4 * 10 = 12 + 4 = 16
  assert.equal(computeWeightedBurnRate(logs), 16);
});

test('classifyRiskStatus applies leadTime + 4 and leadTime + 10 thresholds', () => {
  assert.equal(classifyRiskStatus(9, 5), 'CRITICAL');
  assert.equal(classifyRiskStatus(15, 5), 'WARNING');
  assert.equal(classifyRiskStatus(16, 5), 'HEALTHY');
});

test('analyzeNetwork enforces 14-day donor floor, FEFO priority, cold-chain rules, and PO math', () => {
  const facilities: Facility[] = [
    {
      id: 'fac-donor-near',
      hfr_code: 'HFR-01',
      name: 'Near Warehouse',
      type: 'warehouse',
      district: 'Jaipur',
      lat: 26.9124,
      lng: 75.7873,
      has_cold_chain: true,
    },
    {
      id: 'fac-recipient-cold',
      hfr_code: 'HFR-02',
      name: 'Recipient CHC',
      type: 'chc',
      district: 'Jaipur',
      lat: 26.82,
      lng: 75.8,
      has_cold_chain: true,
    },
    {
      id: 'fac-recipient-nocold',
      hfr_code: 'HFR-03',
      name: 'No Cold PHC',
      type: 'phc',
      district: 'Jaipur',
      lat: 26.81,
      lng: 75.55,
      has_cold_chain: false,
    },
  ];

  const medicines: Medicine[] = [
    {
      id: 'med-ors',
      name: 'ORS Packets',
      category: 'Hydration',
      requires_cold_chain: false,
      unit_cost_inr: 15,
      supplier_lead_time_days: 5,
    },
    {
      id: 'med-insulin',
      name: 'Insulin Glargine',
      category: 'Endocrine',
      requires_cold_chain: true,
      unit_cost_inr: 450,
      supplier_lead_time_days: 7,
    },
  ];

  const batches: InventoryBatch[] = [
    // Donor has 500 ORS total across an expiring batch (200) and fresh batch (300)
    // Donor burn rate = 10/day -> 14-day safety floor = 140 -> max surplus = 360
    {
      id: 'b-ors-exp',
      facility_id: 'fac-donor-near',
      medicine_id: 'med-ors',
      batch_number: 'ORS-EXP',
      quantity: 200,
      expiry_date: '2026-06-15', // 14 days until expiry -> 14 * 10 = 140 consumable, 60 at risk!
    },
    {
      id: 'b-ors-fresh',
      facility_id: 'fac-donor-near',
      medicine_id: 'med-ors',
      batch_number: 'ORS-FRESH',
      quantity: 300,
      expiry_date: '2027-01-01',
    },
    // Recipient CHC has 20 ORS (burn 10/day -> 2 days -> CRITICAL)
    {
      id: 'b-ors-rec',
      facility_id: 'fac-recipient-cold',
      medicine_id: 'med-ors',
      batch_number: 'ORS-REC',
      quantity: 20,
      expiry_date: '2026-12-01',
    },
    // Donor has 200 Insulin (burn 5/day -> 14-day floor = 70 -> surplus = 130)
    {
      id: 'b-ins-donor',
      facility_id: 'fac-donor-near',
      medicine_id: 'med-insulin',
      batch_number: 'INS-01',
      quantity: 200,
      expiry_date: '2026-11-01',
    },
    // No Cold PHC has 0 Insulin (burn 5/day) -> must NOT receive Insulin because has_cold_chain=false
  ];

  const consumptionLogs: ConsumptionLog[] = [
    ...makeLogs('fac-donor-near', 'med-ors', 10, 10),
    ...makeLogs('fac-recipient-cold', 'med-ors', 10, 10),
    ...makeLogs('fac-donor-near', 'med-insulin', 5, 5),
    ...makeLogs('fac-recipient-nocold', 'med-insulin', 5, 5),
  ];

  const result = analyzeNetwork({
    facilities,
    medicines,
    batches,
    consumptionLogs,
    referenceDate: refDate,
  });

  // Expiry check: b-ors-exp has 60 units at risk (60 * 15 = 900 INR)
  const expItem = result.expiryRisks.find((e) => e.batchId === 'b-ors-exp');
  assert.ok(expItem);
  assert.equal(expItem.status, 'WASTAGE_RISK');
  assert.equal(expItem.atRiskUnits, 60);
  assert.equal(expItem.atRiskValueINR, 900);

  // Redistribution check: ORS target for recipient = (5 + 14) * 10 = 190, needs 170
  // Should pull from expiring batch b-ors-exp first!
  const orsProposal = result.transferProposals.find(
    (p) => p.medicineId === 'med-ors' && p.recipientFacilityId === 'fac-recipient-cold'
  );
  assert.ok(orsProposal);
  assert.equal(orsProposal.batchId, 'b-ors-exp');
  assert.equal(orsProposal.quantity, 170);

  // Cold-chain check: No Cold PHC must NOT receive Insulin transfer
  const illegalColdTransfer = result.transferProposals.find(
    (p) => p.medicineId === 'med-insulin' && p.recipientFacilityId === 'fac-recipient-nocold'
  );
  assert.equal(illegalColdTransfer, undefined);

  // Procurement check: Insulin deficit at No Cold PHC = (5 * 7 + 5 * 14) - 0 = 105
  const insulinPO = result.purchaseOrders.find((po) => po.medicineId === 'med-insulin');
  assert.ok(insulinPO);
  assert.equal(insulinPO.recommendedOrderQty, 105);

  // Distance sanity check
  assert.ok(haversineDistanceKm(26.9124, 75.7873, 26.82, 75.8) > 0);
});
