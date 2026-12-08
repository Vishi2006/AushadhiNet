import type {
  ExpiryRiskItem,
  Facility,
  FacilityMedicineForecast,
  InventoryBatch,
  Medicine,
} from './types';

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export function diffDays(fromDate: Date, toIsoDate: string): number {
  const fromUtc = Date.UTC(
    fromDate.getUTCFullYear(),
    fromDate.getUTCMonth(),
    fromDate.getUTCDate()
  );
  const [y, m, d] = toIsoDate.split('-').map(Number);
  const toUtc = Date.UTC(y, (m ?? 1) - 1, d ?? 1);
  return Math.round((toUtc - fromUtc) / MS_PER_DAY);
}

/**
 * Batch-level FEFO expiry scanner.
 * Flags any batch where daysUntilExpiry < (batch.quantity / dailyBurnRate) as WASTAGE_RISK.
 */
export function scanExpiryRisks(params: {
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  forecasts: FacilityMedicineForecast[];
  referenceDate?: Date;
}): ExpiryRiskItem[] {
  const {
    facilities,
    medicines,
    batches,
    forecasts,
    referenceDate = new Date(),
  } = params;

  const facilityMap = new Map(facilities.map((f) => [f.id, f]));
  const medicineMap = new Map(medicines.map((m) => [m.id, m]));
  const forecastMap = new Map(
    forecasts.map((f) => [`${f.facilityId}::${f.medicineId}`, f])
  );

  const items: ExpiryRiskItem[] = [];

  const sortedBatches = [...batches]
    .filter((b) => b.quantity > 0)
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));

  for (const batch of sortedBatches) {
    const facility = facilityMap.get(batch.facility_id);
    const medicine = medicineMap.get(batch.medicine_id);
    const forecast = forecastMap.get(`${batch.facility_id}::${batch.medicine_id}`);

    if (!facility || !medicine) continue;

    const daysUntilExpiry = diffDays(referenceDate, batch.expiry_date);
    const dailyBurnRate = forecast?.dailyBurnRate ?? 0;
    const daysToConsumeBatch =
      dailyBurnRate > 0 ? Number((batch.quantity / dailyBurnRate).toFixed(1)) : 999;

    const isWastageRisk =
      daysUntilExpiry <= 0 ||
      (dailyBurnRate > 0
        ? daysUntilExpiry < batch.quantity / dailyBurnRate
        : daysUntilExpiry <= 90);

    const consumableUnits =
      daysUntilExpiry > 0 && dailyBurnRate > 0
        ? Math.floor(daysUntilExpiry * dailyBurnRate)
        : 0;

    const atRiskUnits = isWastageRisk
      ? Math.max(0, batch.quantity - consumableUnits)
      : 0;

    const atRiskValueINR = Number(
      (atRiskUnits * Number(medicine.unit_cost_inr)).toFixed(2)
    );

    items.push({
      batchId: batch.id,
      facilityId: facility.id,
      facilityName: facility.name,
      hfrCode: facility.hfr_code,
      medicineId: medicine.id,
      medicineName: medicine.name,
      batchNumber: batch.batch_number,
      quantity: batch.quantity,
      expiryDate: batch.expiry_date,
      daysUntilExpiry,
      dailyBurnRate,
      daysToConsumeBatch,
      atRiskUnits,
      atRiskValueINR,
      status: isWastageRisk && atRiskUnits > 0 ? 'WASTAGE_RISK' : 'SAFE',
    });
  }

  return items;
}
