import { ENGINE_CONFIG } from './config';
import type {
  ExpiryRiskItem,
  Facility,
  FacilityMedicineForecast,
  InventoryBatch,
  Medicine,
} from './types';

/** Computes whole UTC calendar days between `fromDate` and an ISO date string. */
export function diffDays(fromDate: Date, toIsoDate: string): number {
  const fromUtc = Date.UTC(
    fromDate.getUTCFullYear(),
    fromDate.getUTCMonth(),
    fromDate.getUTCDate()
  );
  const parts = toIsoDate.split('-').map(Number);
  const y = parts[0] ?? 1970;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  const toUtc = Date.UTC(y, m - 1, d);
  return Math.round((toUtc - fromUtc) / ENGINE_CONFIG.MS_PER_DAY);
}

/** Scans batches in FEFO order and flags units at risk of expiring before consumption. */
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
    if (!facility || !medicine) continue;

    const forecast = forecastMap.get(`${batch.facility_id}::${batch.medicine_id}`);
    const daysUntilExpiry = diffDays(referenceDate, batch.expiry_date);
    const dailyBurnRate = forecast?.dailyBurnRate ?? 0;
    const daysToConsumeBatch =
      dailyBurnRate > 0
        ? Number((batch.quantity / dailyBurnRate).toFixed(1))
        : ENGINE_CONFIG.ZERO_BURN_DAYS_SENTINEL;

    const isWastageRisk =
      daysUntilExpiry <= 0 ||
      (dailyBurnRate > 0
        ? daysUntilExpiry < batch.quantity / dailyBurnRate
        : daysUntilExpiry <= ENGINE_CONFIG.EXPIRY_ZERO_BURN_WINDOW_DAYS);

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
