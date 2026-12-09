import { describe, expect, it } from 'vitest';
import {
  addDaysIso,
  analyzeNetwork,
  classifyRiskStatus,
  computeFacilityForecasts,
  computeWeightedBurnRate,
  diffDays,
  generateProcurementDrafts,
  haversineDistanceKm,
  predictDemandSeries,
  scanExpiryRisks,
  solveRedistribution,
} from '@/lib/engine';
import type {
  ConsumptionLog,
  Facility,
  InventoryBatch,
  Medicine,
} from '@/lib/engine/types';

const refDate = new Date('2026-12-01T00:00:00Z');

function makeFacility(overrides: Partial<Facility> = {}): Facility {
  return {
    id: 'fac-1',
    hfr_code: 'HFR-RJ-001',
    name: 'SMS District Hospital',
    type: 'district_hospital',
    district: 'Jaipur',
    lat: 26.9,
    lng: 75.8,
    has_cold_chain: true,
    ...overrides,
  };
}

function makeMedicine(overrides: Partial<Medicine> = {}): Medicine {
  return {
    id: 'med-1',
    name: 'Paracetamol 500mg',
    category: 'Analgesic',
    requires_cold_chain: false,
    unit_cost_inr: 2,
    supplier_lead_time_days: 4,
    ...overrides,
  };
}

function makeLogs(
  facilityId: string,
  medicineId: string,
  dailyUnits: number[]
): ConsumptionLog[] {
  return dailyUnits.map((units, idx) => {
    const d = new Date(refDate.getTime() - idx * 86_400_000);
    return {
      id: `log-${idx}`,
      facility_id: facilityId,
      medicine_id: medicineId,
      date: d.toISOString().slice(0, 10),
      units_consumed: units,
    };
  });
}

describe('Forecast Engine (comprehensive)', () => {
  it('returns 0 burn rate for empty history and 999 days sentinel', () => {
    expect(computeWeightedBurnRate([])).toBe(0);
    const [forecast] = computeFacilityForecasts({
      facilities: [makeFacility()],
      medicines: [makeMedicine()],
      batches: [
        {
          id: 'b1',
          facility_id: 'fac-1',
          medicine_id: 'med-1',
          batch_number: 'B1',
          quantity: 100,
          expiry_date: '2027-06-01',
        },
      ],
      consumptionLogs: [],
      referenceDate: refDate,
    });
    expect(forecast?.dailyBurnRate).toBe(0);
    expect(forecast?.daysOfStock).toBe(999);
    expect(forecast?.riskStatus).toBe('HEALTHY');
  });

  it('handles single observation and clamps negative consumption quantities to 0', () => {
    const logs: ConsumptionLog[] = [
      {
        id: 'l1',
        facility_id: 'fac-1',
        medicine_id: 'med-1',
        date: '2026-12-01',
        units_consumed: -25,
      },
    ];
    expect(computeWeightedBurnRate(logs)).toBe(0);

    const singleValid: ConsumptionLog[] = [
      {
        id: 'l2',
        facility_id: 'fac-1',
        medicine_id: 'med-1',
        date: '2026-12-01',
        units_consumed: 15,
      },
    ];
    expect(computeWeightedBurnRate(singleValid)).toBe(15);
  });

  it('computes 60/40 WMA across 7-day recent and 23-day prior windows', () => {
    // 7 recent days = 20/day, 10 prior days = 10/day => 0.6*20 + 0.4*10 = 16
    const units = [...Array(7).fill(20), ...Array(10).fill(10)];
    const logs = makeLogs('fac-1', 'med-1', units);
    expect(computeWeightedBurnRate(logs)).toBe(16);
  });

  it('classifies CRITICAL, WARNING, and HEALTHY thresholds accurately', () => {
    expect(classifyRiskStatus(8, 4)).toBe('CRITICAL');
    expect(classifyRiskStatus(14, 4)).toBe('WARNING');
    expect(classifyRiskStatus(15, 4)).toBe('HEALTHY');
  });

  it('applies extreme demand spike simulation multipliers', () => {
    const logs = makeLogs('fac-1', 'med-1', Array(10).fill(10));
    const [forecast] = computeFacilityForecasts({
      facilities: [makeFacility()],
      medicines: [makeMedicine()],
      batches: [
        {
          id: 'b1',
          facility_id: 'fac-1',
          medicine_id: 'med-1',
          batch_number: 'B1',
          quantity: 100,
          expiry_date: '2027-06-01',
        },
      ],
      consumptionLogs: logs,
      referenceDate: refDate,
      simulation: {
        affectedFacilityIds: ['fac-1'],
        medicineMultipliers: { 'med-1': 5 },
      },
    });
    expect(forecast?.dailyBurnRate).toBe(50);
    expect(forecast?.daysOfStock).toBe(2);
    expect(forecast?.riskStatus).toBe('CRITICAL');
  });
});

describe('ML Forecast Engine (comprehensive)', () => {
  it('returns INSUFFICIENT_DATA for empty history and < 7 observations', () => {
    const empty = predictDemandSeries([]);
    expect(empty.backtest.dataStatus).toBe('INSUFFICIENT_DATA');
    expect(empty.backtest.observationCount).toBe(0);

    const single = predictDemandSeries(makeLogs('fac-1', 'med-1', [12]));
    expect(single.backtest.dataStatus).toBe('INSUFFICIENT_DATA');
    expect(single.backtest.observationCount).toBe(1);

    const six = predictDemandSeries(makeLogs('fac-1', 'med-1', [10, 12, 11, 9, 10, 13]));
    expect(six.backtest.dataStatus).toBe('INSUFFICIENT_DATA');
    expect(six.backtest.observationCount).toBe(6);
  });

  it('computes VALID backtest metrics (MAE, RMSE, WAPE) at >= 7 observations', () => {
    const logs = makeLogs('fac-1', 'med-1', [10, 12, 14, 16, 18, 20, 22, 24, 26, 28]);
    const res = predictDemandSeries(logs, 14);
    expect(res.backtest.dataStatus).toBe('VALID');
    expect(res.backtest.observationCount).toBe(10);
    expect(res.backtest.mae).not.toBeNull();
    expect(res.backtest.wapePct).not.toBeNull();
    expect(res.series.length).toBe(24);
  });

  it('covers DECLINING, STABLE, zero-burn, duplicate dates, and custom horizonDays in mlForecast', () => {
    const decliningLogs = makeLogs('fac-1', 'med-1', [
      10, 15, 20, 25, 30, 35, 40, 45, 50, 55,
    ]);
    const declining = predictDemandSeries(decliningLogs, 3);
    expect(declining.trendDirection).toBe('DECLINING');
    expect(declining.series.length).toBe(13);

    const stableLogs = makeLogs('fac-1', 'med-1', [
      20, 20, 20, 20, 20, 20, 20,
    ]);
    const stable = predictDemandSeries(stableLogs, 7);
    expect(stable.trendDirection).toBe('STABLE');
    expect(stable.backtest.observationCount).toBe(7);

    const zeroLogs: ConsumptionLog[] = Array.from({ length: 8 }, (_, idx) => ({
      id: `z-${idx}`,
      facility_id: 'fac-1',
      medicine_id: 'med-1',
      date: `2026-11-${String(10 + idx).padStart(2, '0')}`,
      units_consumed: 0,
    }));
    // Add duplicate date entry with negative value (clamped to 0)
    zeroLogs.push({
      id: 'z-dup',
      facility_id: 'fac-1',
      medicine_id: 'med-1',
      date: '2026-11-10',
      units_consumed: -5,
    });
    const zeroRes = predictDemandSeries(zeroLogs, 7);
    expect(zeroRes.backtest.wapePct).toBe(0);
    expect(zeroRes.trendPercent).toBe(0);

    // Zero horizonDays edge case
    const zeroHorizon = predictDemandSeries(decliningLogs, 0);
    expect(zeroHorizon.next14DayTotal).toBe(0);
  });
});

describe('Expiry Scanner (comprehensive)', () => {
  it('flags already-expired batches and batches expiring today as WASTAGE_RISK', () => {
    const fac = makeFacility();
    const med = makeMedicine({ unit_cost_inr: 10 });
    const forecasts = computeFacilityForecasts({
      facilities: [fac],
      medicines: [med],
      batches: [],
      consumptionLogs: makeLogs(fac.id, med.id, Array(10).fill(5)),
      referenceDate: refDate,
    });

    const batches: InventoryBatch[] = [
      {
        id: 'b-expired',
        facility_id: fac.id,
        medicine_id: med.id,
        batch_number: 'EXP-1',
        quantity: 40,
        expiry_date: '2026-11-25',
      },
      {
        id: 'b-today',
        facility_id: fac.id,
        medicine_id: med.id,
        batch_number: 'EXP-0',
        quantity: 25,
        expiry_date: '2026-12-01',
      },
    ];

    const risks = scanExpiryRisks({
      facilities: [fac],
      medicines: [med],
      batches,
      forecasts,
      referenceDate: refDate,
    });

    expect(risks[0]?.status).toBe('WASTAGE_RISK');
    expect(risks[0]?.atRiskUnits).toBe(40);
    expect(risks[1]?.status).toBe('WASTAGE_RISK');
    expect(risks[1]?.atRiskUnits).toBe(25);
  });

  it('flags zero-burn batch within 90 days as WASTAGE_RISK and > 90 days as SAFE', () => {
    const fac = makeFacility();
    const med = makeMedicine();
    const forecasts = computeFacilityForecasts({
      facilities: [fac],
      medicines: [med],
      batches: [],
      consumptionLogs: [],
      referenceDate: refDate,
    });

    const risks = scanExpiryRisks({
      facilities: [fac],
      medicines: [med],
      batches: [
        {
          id: 'b-soon',
          facility_id: fac.id,
          medicine_id: med.id,
          batch_number: 'SOON',
          quantity: 50,
          expiry_date: '2027-01-15',
        },
        {
          id: 'b-far',
          facility_id: fac.id,
          medicine_id: med.id,
          batch_number: 'FAR',
          quantity: 50,
          expiry_date: '2027-06-15',
        },
      ],
      forecasts,
      referenceDate: refDate,
    });

    expect(risks.find((r) => r.batchId === 'b-soon')?.status).toBe('WASTAGE_RISK');
    expect(risks.find((r) => r.batchId === 'b-far')?.status).toBe('SAFE');
  });
});

describe('Redistribution & Procurement Engines (comprehensive)', () => {
  it('enforces 14-day donor floor and handles no feasible donor', () => {
    const donor = makeFacility({ id: 'donor', name: 'Donor PHC' });
    const recipient = makeFacility({ id: 'recip', name: 'Recipient PHC', lat: 26.95, lng: 75.85 });
    const med = makeMedicine();

    const batches: InventoryBatch[] = [
      {
        id: 'b-donor',
        facility_id: donor.id,
        medicine_id: med.id,
        batch_number: 'D1',
        quantity: 140, // exactly 14 days * 10/day -> 0 surplus
        expiry_date: '2027-06-01',
      },
      {
        id: 'b-recip',
        facility_id: recipient.id,
        medicine_id: med.id,
        batch_number: 'R1',
        quantity: 10,
        expiry_date: '2027-06-01',
      },
    ];

    const logs = [
      ...makeLogs(donor.id, med.id, Array(10).fill(10)),
      ...makeLogs(recipient.id, med.id, Array(10).fill(10)),
    ];

    const forecasts = computeFacilityForecasts({
      facilities: [donor, recipient],
      medicines: [med],
      batches,
      consumptionLogs: logs,
      referenceDate: refDate,
    });
    const expiryRisks = scanExpiryRisks({
      facilities: [donor, recipient],
      medicines: [med],
      batches,
      forecasts,
      referenceDate: refDate,
    });

    const proposals = solveRedistribution({
      facilities: [donor, recipient],
      medicines: [med],
      batches,
      forecasts,
      expiryRisks,
      referenceDate: refDate,
    });

    expect(proposals).toHaveLength(0);
  });

  it('blocks cold-chain transfers to ambient-only recipient', () => {
    const donor = makeFacility({ id: 'donor', has_cold_chain: true });
    const ambientRecipient = makeFacility({
      id: 'recip',
      has_cold_chain: false,
      lat: 26.95,
      lng: 75.85,
    });
    const insulin = makeMedicine({ id: 'ins', name: 'Insulin', requires_cold_chain: true });

    const batches: InventoryBatch[] = [
      {
        id: 'b1',
        facility_id: donor.id,
        medicine_id: insulin.id,
        batch_number: 'INS-1',
        quantity: 500,
        expiry_date: '2027-06-01',
      },
      {
        id: 'b2',
        facility_id: ambientRecipient.id,
        medicine_id: insulin.id,
        batch_number: 'INS-2',
        quantity: 5,
        expiry_date: '2027-06-01',
      },
    ];

    const logs = [
      ...makeLogs(donor.id, insulin.id, Array(10).fill(5)),
      ...makeLogs(ambientRecipient.id, insulin.id, Array(10).fill(10)),
    ];

    const forecasts = computeFacilityForecasts({
      facilities: [donor, ambientRecipient],
      medicines: [insulin],
      batches,
      consumptionLogs: logs,
      referenceDate: refDate,
    });
    const proposals = solveRedistribution({
      facilities: [donor, ambientRecipient],
      medicines: [insulin],
      batches,
      forecasts,
      expiryRisks: [],
      referenceDate: refDate,
    });

    expect(proposals).toHaveLength(0);
  });

  it('breaks ties deterministically in the min-cost solver', () => {
    const d1 = makeFacility({ id: 'd1', name: 'Donor A', lat: 26.91, lng: 75.81 });
    const d2 = makeFacility({ id: 'd2', name: 'Donor B', lat: 26.91, lng: 75.81 });
    const rec = makeFacility({ id: 'rec', name: 'Recipient', lat: 26.95, lng: 75.85 });
    const med = makeMedicine();

    const batches: InventoryBatch[] = [
      {
        id: 'batch-b',
        facility_id: d2.id,
        medicine_id: med.id,
        batch_number: 'BB',
        quantity: 500,
        expiry_date: '2027-06-01',
      },
      {
        id: 'batch-a',
        facility_id: d1.id,
        medicine_id: med.id,
        batch_number: 'BA',
        quantity: 500,
        expiry_date: '2027-06-01',
      },
    ];

    const logs = [
      ...makeLogs(d1.id, med.id, Array(10).fill(5)),
      ...makeLogs(d2.id, med.id, Array(10).fill(5)),
      ...makeLogs(rec.id, med.id, Array(10).fill(10)),
    ];

    const forecasts = computeFacilityForecasts({
      facilities: [d1, d2, rec],
      medicines: [med],
      batches,
      consumptionLogs: logs,
      referenceDate: refDate,
    });

    const proposals = solveRedistribution({
      facilities: [d1, d2, rec],
      medicines: [med],
      batches,
      forecasts,
      expiryRisks: [],
      referenceDate: refDate,
    });

    expect(proposals[0]?.batchId).toBe('batch-a');
  });

  it('never produces negative OrderQty when incoming transfers exceed deficit', () => {
    const med = makeMedicine();
    const forecasts = computeFacilityForecasts({
      facilities: [makeFacility({ id: 'rec' })],
      medicines: [med],
      batches: [
        {
          id: 'b1',
          facility_id: 'rec',
          medicine_id: med.id,
          batch_number: 'B1',
          quantity: 100,
          expiry_date: '2027-06-01',
        },
      ],
      consumptionLogs: makeLogs('rec', med.id, Array(10).fill(10)),
      referenceDate: refDate,
    });

    const drafts = generateProcurementDrafts({
      medicines: [med],
      forecasts,
      transferProposals: [
        {
          id: 't1',
          donorFacilityId: 'd1',
          donorFacilityName: 'Donor',
          donorHfrCode: 'HFR-1',
          recipientFacilityId: 'rec',
          recipientFacilityName: 'Rec',
          recipientHfrCode: 'HFR-2',
          medicineId: med.id,
          medicineName: med.name,
          batchId: 'b2',
          batchNumber: 'B2',
          batchExpiryDate: '2027-06-01',
          daysUntilExpiry: 180,
          isExpiringBatch: false,
          quantity: 1000, // far exceeds deficit
          unitCostInr: 2,
          rupeesSaved: 2000,
          distanceKm: 5,
          stockoutDaysPrevented: 100,
          donorDaysRemainingAfter: 20,
          recipientDaysAfter: 110,
          selectionReason: 'test',
          rejectedAlternatives: [],
        },
      ],
    });

    expect(drafts).toHaveLength(0);
  });

  it('computes Haversine distance, ISO date offsets, and full analyzeNetwork KPIs', () => {
    expect(haversineDistanceKm(26.9, 75.8, 26.9, 75.8)).toBe(0);
    expect(haversineDistanceKm(26.9025, 75.8147, 26.8195, 75.5453)).toBeGreaterThan(25);
    expect(addDaysIso(refDate, 10)).toBe('2026-12-11');
    expect(diffDays(refDate, '2026-12-11')).toBe(10);

    const donor = makeFacility({ id: 'd1', name: 'Donor', lat: 26.9, lng: 75.8 });
    const rec = makeFacility({ id: 'r1', name: 'Rec', lat: 26.95, lng: 75.85 });
    const med = makeMedicine({ unit_cost_inr: 10 });
    const result = analyzeNetwork({
      facilities: [donor, rec],
      medicines: [med],
      batches: [
        {
          id: 'b1',
          facility_id: donor.id,
          medicine_id: med.id,
          batch_number: 'D1',
          quantity: 400,
          expiry_date: '2026-12-20',
        },
        {
          id: 'b2',
          facility_id: rec.id,
          medicine_id: med.id,
          batch_number: 'R1',
          quantity: 10,
          expiry_date: '2027-06-01',
        },
      ],
      consumptionLogs: [
        ...makeLogs(donor.id, med.id, Array(10).fill(5)),
        ...makeLogs(rec.id, med.id, Array(10).fill(10)),
      ],
      referenceDate: refDate,
    });

    expect(result.kpis.criticalStockoutsCount).toBe(1);
    expect(result.kpis.activeProposalsCount).toBe(1);
    expect(result.kpis.totalWastagePreventedInr).toBeGreaterThan(0);
  });

  it('generates procurement drafts for remaining net deficit after transfers', () => {
    const med = makeMedicine({ unit_cost_inr: 5, supplier_lead_time_days: 4 });
    const forecasts = computeFacilityForecasts({
      facilities: [makeFacility({ id: 'rec' })],
      medicines: [med],
      batches: [
        {
          id: 'b1',
          facility_id: 'rec',
          medicine_id: med.id,
          batch_number: 'B1',
          quantity: 20,
          expiry_date: '2027-06-01',
        },
      ],
      consumptionLogs: makeLogs('rec', med.id, Array(10).fill(10)),
      referenceDate: refDate,
    });

    const drafts = generateProcurementDrafts({
      medicines: [med],
      forecasts,
      transferProposals: [],
    });

    // requiredTarget = 10*4 + 140 = 180; deficit = 180 - 20 = 160
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.recommendedOrderQty).toBe(160);
    expect(drafts[0]?.estimatedCostInr).toBe(800);
  });
});
