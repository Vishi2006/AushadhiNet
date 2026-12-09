import assert from 'node:assert/strict';
import { test } from 'vitest';
import { analyzeNetwork, predictDemandSeries } from '../index';
import type { ConsumptionLog, Facility, InventoryBatch, Medicine } from '../types';

const refDate = new Date('2026-06-01T00:00:00Z');

function makeLogs(facId: string, medId: string, daily: number, days = 30): ConsumptionLog[] {
  return Array.from({ length: days }, (_, i) => ({
    facility_id: facId,
    medicine_id: medId,
    date: new Date(refDate.getTime() - i * 86400000).toISOString().slice(0, 10),
    units_consumed: daily,
  }));
}

test('Adversarial: Competing recipients cannot breach donor 14-day safety floor', () => {
  const facilities: Facility[] = [
    { id: 'donor', hfr_code: 'HFR-D', name: 'Donor Hub', type: 'warehouse', district: 'Jaipur', lat: 26.9, lng: 75.8, has_cold_chain: true },
    { id: 'rec-1', hfr_code: 'HFR-R1', name: 'PHC 1', type: 'phc', district: 'Jaipur', lat: 26.85, lng: 75.8, has_cold_chain: true },
    { id: 'rec-2', hfr_code: 'HFR-R2', name: 'PHC 2', type: 'phc', district: 'Jaipur', lat: 26.84, lng: 75.8, has_cold_chain: true },
  ];
  const medicines: Medicine[] = [
    { id: 'med-1', name: 'ORS Packets', category: 'Hydration', requires_cold_chain: false, unit_cost_inr: 18, supplier_lead_time_days: 4 },
  ];
  // Donor has 240 units, burn 10/day -> 14d floor = 140 -> max transferable = 100
  const batches: InventoryBatch[] = [
    { id: 'b-d', facility_id: 'donor', medicine_id: 'med-1', batch_number: 'D-01', quantity: 240, expiry_date: '2026-12-01' },
    { id: 'b-r1', facility_id: 'rec-1', medicine_id: 'med-1', batch_number: 'R1-01', quantity: 10, expiry_date: '2026-12-01' },
    { id: 'b-r2', facility_id: 'rec-2', medicine_id: 'med-1', batch_number: 'R2-01', quantity: 15, expiry_date: '2026-12-01' },
  ];
  const logs = [
    ...makeLogs('donor', 'med-1', 10),
    ...makeLogs('rec-1', 'med-1', 10),
    ...makeLogs('rec-2', 'med-1', 10),
  ];

  const res = analyzeNetwork({ facilities, medicines, batches, consumptionLogs: logs, referenceDate: refDate });
  const totalTransferred = res.transferProposals.reduce((s, p) => s + p.quantity, 0);
  assert.ok(totalTransferred <= 100, `Expected <= 100, got ${totalTransferred}`);
});

test('Adversarial: Expired batch is excluded and cold-chain mismatch is rejected', () => {
  const facilities: Facility[] = [
    { id: 'donor-nocold', hfr_code: 'HFR-D1', name: 'Ambient Donor', type: 'phc', district: 'Jaipur', lat: 26.9, lng: 75.8, has_cold_chain: false },
    { id: 'donor-exp', hfr_code: 'HFR-D2', name: 'Expired Donor', type: 'warehouse', district: 'Jaipur', lat: 26.9, lng: 75.8, has_cold_chain: true },
    { id: 'rec', hfr_code: 'HFR-R', name: 'Cold CHC', type: 'chc', district: 'Jaipur', lat: 26.85, lng: 75.8, has_cold_chain: true },
  ];
  const medicines: Medicine[] = [
    { id: 'ins', name: 'Insulin Glargine', category: 'Endocrine', requires_cold_chain: true, unit_cost_inr: 480, supplier_lead_time_days: 7 },
  ];
  const batches: InventoryBatch[] = [
    { id: 'b-nc', facility_id: 'donor-nocold', medicine_id: 'ins', batch_number: 'NC-1', quantity: 300, expiry_date: '2026-12-01' },
    { id: 'b-exp', facility_id: 'donor-exp', medicine_id: 'ins', batch_number: 'EXP-1', quantity: 300, expiry_date: '2026-05-01' },
    { id: 'b-rec', facility_id: 'rec', medicine_id: 'ins', batch_number: 'REC-1', quantity: 10, expiry_date: '2026-12-01' },
  ];
  const logs = [
    ...makeLogs('donor-nocold', 'ins', 5),
    ...makeLogs('donor-exp', 'ins', 5),
    ...makeLogs('rec', 'ins', 10),
  ];

  const res = analyzeNetwork({ facilities, medicines, batches, consumptionLogs: logs, referenceDate: refDate });
  assert.equal(res.transferProposals.length, 0);
});

test('Adversarial: Insufficient consumption history returns INSUFFICIENT_DATA instead of 100% accuracy', () => {
  const shortLogs = makeLogs('f1', 'm1', 12, 4);
  const ml = predictDemandSeries(shortLogs, 14);
  assert.equal(ml.backtest.dataStatus, 'INSUFFICIENT_DATA');
  assert.equal(ml.modelAccuracyPct, null);
});
