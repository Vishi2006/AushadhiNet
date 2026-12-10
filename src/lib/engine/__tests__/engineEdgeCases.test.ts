import { describe, expect, it } from 'vitest';
import { scanExpiryRisks } from '@/lib/engine/expiry';
import {
  computeFacilityForecasts,
  computeWeightedBurnRate,
} from '@/lib/engine/forecast';
import { solveRedistribution } from '@/lib/engine/redistribution';
import type {
  ConsumptionLog,
  Facility,
  InventoryBatch,
  Medicine,
} from '@/lib/engine/types';

const FAC_A: Facility = {
  id: 'fac-a',
  hfr_code: 'HFR-01',
  name: 'Jaipur DH',
  type: 'district_hospital',
  district: 'Jaipur',
  lat: 26.9,
  lng: 75.8,
  has_cold_chain: true,
};

const FAC_B: Facility = {
  id: 'fac-b',
  hfr_code: 'HFR-02',
  name: 'Bagru PHC',
  type: 'phc',
  district: 'Jaipur',
  lat: 26.81,
  lng: 75.55,
  has_cold_chain: false,
};

const MED_AMBIENT: Medicine = {
  id: 'med-1',
  name: 'ORS Packets',
  category: 'Hydration',
  requires_cold_chain: false,
  unit_cost_inr: 15,
  supplier_lead_time_days: 5,
};

const MED_COLD: Medicine = {
  id: 'med-2',
  name: 'Insulin Glargine',
  category: 'Endocrine',
  requires_cold_chain: true,
  unit_cost_inr: 450,
  supplier_lead_time_days: 7,
};

describe('Engine Edge Cases (Forecast, FEFO Expiry, Redistribution)', () => {
  it('handles zero stock, zero demand, negative/invalid quantities, and lead time > days of stock', () => {
    const negLogs: ConsumptionLog[] = [
      {
        id: 'l1',
        facility_id: FAC_A.id,
        medicine_id: MED_AMBIENT.id,
        date: '2026-12-09',
        units_consumed: -10,
      },
    ];
    expect(computeWeightedBurnRate(negLogs)).toBe(0);

    const zeroStockBatch: InventoryBatch = {
      id: 'b0',
      facility_id: FAC_A.id,
      medicine_id: MED_AMBIENT.id,
      batch_number: 'B-ZERO',
      quantity: 0,
      expiry_date: '2027-05-01',
    };

    const forecastsZero = computeFacilityForecasts({
      facilities: [FAC_A],
      medicines: [MED_AMBIENT],
      batches: [zeroStockBatch],
      consumptionLogs: [],
      referenceDate: new Date('2026-12-10T00:00:00Z'),
    });
    expect(forecastsZero[0]?.currentStock).toBe(0);
    expect(forecastsZero[0]?.dailyBurnRate).toBe(0);

    // Lead time (5d) longer than days of stock (2d) -> CRITICAL
    const spikeLogs: ConsumptionLog[] = Array.from({ length: 7 }, (_, i) => ({
      id: `s-${i}`,
      facility_id: FAC_A.id,
      medicine_id: MED_AMBIENT.id,
      date: `2026-12-0${i + 3}`,
      units_consumed: i === 6 ? 100 : 10,
    }));
    const lowBatch: InventoryBatch = {
      id: 'b-low',
      facility_id: FAC_A.id,
      medicine_id: MED_AMBIENT.id,
      batch_number: 'B-LOW',
      quantity: 40,
      expiry_date: '2027-06-01',
    };
    const forecastsSpike = computeFacilityForecasts({
      facilities: [FAC_A],
      medicines: [MED_AMBIENT],
      batches: [lowBatch],
      consumptionLogs: spikeLogs,
      referenceDate: new Date('2026-12-10T00:00:00Z'),
    });
    expect(forecastsSpike[0]?.riskStatus).toBe('CRITICAL');
  });

  it('flags same-day expiry in FEFO expiry risk engine', () => {
    const todayBatch: InventoryBatch = {
      id: 'b-today',
      facility_id: FAC_A.id,
      medicine_id: MED_AMBIENT.id,
      batch_number: 'B-TODAY',
      quantity: 50,
      expiry_date: '2026-12-10',
    };
    const risks = scanExpiryRisks({
      facilities: [FAC_A],
      medicines: [MED_AMBIENT],
      batches: [todayBatch],
      forecasts: [],
      referenceDate: new Date('2026-12-10T00:00:00Z'),
    });
    expect(risks.length).toBeGreaterThanOrEqual(1);
    expect(risks[0]?.daysUntilExpiry).toBe(0);
  });

  it('returns no proposals when no donor is available or cold-chain mismatches', () => {
    const forecasts = computeFacilityForecasts({
      facilities: [FAC_A, FAC_B],
      medicines: [MED_COLD],
      batches: [
        {
          id: 'b-cold-donor',
          facility_id: FAC_A.id,
          medicine_id: MED_COLD.id,
          batch_number: 'B-COLD',
          quantity: 500,
          expiry_date: '2027-06-01',
        },
      ],
      consumptionLogs: [
        {
          id: 'c-cold',
          facility_id: FAC_B.id,
          medicine_id: MED_COLD.id,
          date: '2026-12-09',
          units_consumed: 20,
        },
      ],
      referenceDate: new Date('2026-12-10T00:00:00Z'),
    });

    // FAC_B has_cold_chain = false, MED_COLD requires_cold_chain = true -> no feasible donor
    const proposals = solveRedistribution({
      facilities: [FAC_A, FAC_B],
      medicines: [MED_COLD],
      batches: [
        {
          id: 'b-cold-donor',
          facility_id: FAC_A.id,
          medicine_id: MED_COLD.id,
          batch_number: 'B-COLD',
          quantity: 500,
          expiry_date: '2027-06-01',
        },
      ],
      forecasts,
      expiryRisks: [],
      referenceDate: new Date('2026-12-10T00:00:00Z'),
    });
    expect(proposals).toEqual([]);
  });
});
