import { describe, expect, it } from 'vitest';
import { buildDeterministicExplainFallback } from '@/lib/ai/explainFallback';
import { buildTransferProposalMetrics } from '@/lib/engine/transferMetrics';

describe('buildTransferProposalMetrics (no sentinels)', () => {
  it('computes exact metrics when all inputs are present', () => {
    const m = buildTransferProposalMetrics({
      donorTotalStock: 300,
      donorBurnRate: 10,
      recipientTotalStock: 20,
      recipientBurnRate: 5,
      quantity: 50,
      donorLat: 26.9,
      donorLng: 75.8,
      recipientLat: 26.82,
      recipientLng: 75.79,
      donorHfrCode: 'HFR-01',
      recipientHfrCode: 'HFR-02',
    });

    expect(m.distanceKm).toBeGreaterThan(0);
    expect(m.donorDaysRemainingAfter).toBe(25);
    expect(m.recipientDaysBefore).toBe(4);
    expect(m.recipientDaysAfter).toBe(14);
    expect(m.stockoutDaysPrevented).toBe(10);
    expect(m.donorHfrCode).toBe('HFR-01');
    expect(m.recipientHfrCode).toBe('HFR-02');
  });

  it('returns null instead of sentinels for zero recipient burn, zero donor burn, missing coordinates, and missing hfr_code', () => {
    const m = buildTransferProposalMetrics({
      donorTotalStock: 300,
      donorBurnRate: 0,
      recipientTotalStock: 20,
      recipientBurnRate: 0,
      quantity: 50,
      donorLat: null,
      donorLng: 75.8,
      recipientLat: 26.82,
      recipientLng: null,
      donorHfrCode: '',
      recipientHfrCode: null,
    });

    expect(m.distanceKm).toBeNull();
    expect(m.donorDaysRemainingAfter).toBeNull();
    expect(m.recipientDaysBefore).toBeNull();
    expect(m.recipientDaysAfter).toBeNull();
    expect(m.stockoutDaysPrevented).toBeNull();
    expect(m.recipientDailyBurnRate).toBeNull();
    expect(m.donorHfrCode).toBeNull();
    expect(m.recipientHfrCode).toBeNull();
  });

  it('builds null-aware explainFallback briefs for full-data and missing-data cases without sentinels', () => {
    const full = buildDeterministicExplainFallback({
      proposal: {
        donorFacilityName: 'Jaipur DH',
        donorHfrCode: 'HFR-01',
        recipientFacilityName: 'Sanganer PHC',
        recipientHfrCode: 'HFR-02',
        medicineName: 'Amoxicillin 500mg',
        batchNumber: 'B-101',
        batchExpiryDate: '2026-12-30',
        daysUntilExpiry: 21,
        isExpiringBatch: true,
        quantity: 50,
        unitCostInr: 12,
        rupeesSaved: 600,
        distanceKm: 8.9,
        stockoutDaysPrevented: 10,
        donorDaysRemainingAfter: 25,
        recipientDaysAfter: 14,
      },
      recipientDaysBefore: 4,
      recipientDailyBurnRate: 5,
    });
    expect(full.whyThisDonor).toContain('8.9 km away');
    expect(full.whyThisDonor).toContain('retains 25 days');
    expect(full.formalTransferOrderText).toContain('+10 days');

    const missing = buildDeterministicExplainFallback({
      proposal: {
        donorFacilityName: 'Jaipur DH',
        donorHfrCode: null,
        recipientFacilityName: 'Sanganer PHC',
        recipientHfrCode: null,
        medicineName: 'Amoxicillin 500mg',
        batchNumber: 'B-101',
        batchExpiryDate: '2026-12-30',
        daysUntilExpiry: 45,
        isExpiringBatch: false,
        quantity: 50,
        unitCostInr: 12,
        rupeesSaved: 600,
        distanceKm: null,
        stockoutDaysPrevented: null,
        donorDaysRemainingAfter: null,
        recipientDaysAfter: null,
      },
    });
    expect(missing.rootCause).toContain('no recent consumption recorded');
    expect(missing.whyThisDonor).toContain('distance unavailable');
    expect(missing.whyThisDonor).toContain('no recent donor consumption recorded');
    expect(missing.formalTransferOrderText).toContain('no recent recipient consumption recorded');
  });
});
