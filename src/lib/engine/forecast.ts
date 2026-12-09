import { ENGINE_CONFIG } from './config';
import type {
  ConsumptionLog,
  Facility,
  FacilityMedicineForecast,
  InventoryBatch,
  Medicine,
  RiskStatus,
  SimulationOverrides,
} from './types';

/** Returns an ISO date string (YYYY-MM-DD) offset by `days` from `baseDate`. */
export function addDaysIso(baseDate: Date, days: number): string {
  const result = new Date(
    baseDate.getTime() + Math.round(days) * ENGINE_CONFIG.MS_PER_DAY
  );
  return result.toISOString().slice(0, 10);
}

/** Computes 60/40 Weighted Moving Average daily burn rate across 7-day and 23-day windows. */
export function computeWeightedBurnRate(logs: ConsumptionLog[]): number {
  if (logs.length === 0) return 0;

  const byDate = new Map<string, number>();
  for (const entry of logs) {
    byDate.set(
      entry.date,
      (byDate.get(entry.date) ?? 0) + Math.max(0, entry.units_consumed)
    );
  }

  const sorted = [...byDate.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([, units]) => units);

  const recentEnd = ENGINE_CONFIG.WMA_RECENT_WINDOW_DAYS;
  const priorEnd = recentEnd + ENGINE_CONFIG.WMA_PRIOR_WINDOW_DAYS;
  const recent7 = sorted.slice(0, recentEnd);
  const prior23 = sorted.slice(recentEnd, priorEnd);

  if (recent7.length === 0) return 0;
  const avgRecent = recent7.reduce((sum, u) => sum + u, 0) / recent7.length;

  if (prior23.length === 0) {
    return Number(avgRecent.toFixed(2));
  }

  const avgPrior = prior23.reduce((sum, u) => sum + u, 0) / prior23.length;
  const wma =
    ENGINE_CONFIG.WMA_RECENT_WEIGHT * avgRecent +
    ENGINE_CONFIG.WMA_PRIOR_WEIGHT * avgPrior;
  return Number(wma.toFixed(2));
}

/** Classifies facility-medicine stock status as CRITICAL, WARNING, or HEALTHY. */
export function classifyRiskStatus(
  daysOfStock: number,
  leadTimeDays: number
): RiskStatus {
  if (
    daysOfStock <=
    leadTimeDays + ENGINE_CONFIG.CRITICAL_LEAD_TIME_BUFFER_DAYS
  ) {
    return 'CRITICAL';
  }
  if (
    daysOfStock <=
    leadTimeDays + ENGINE_CONFIG.WARNING_LEAD_TIME_BUFFER_DAYS
  ) {
    return 'WARNING';
  }
  return 'HEALTHY';
}

/** Computes stockout forecasts, burn rates, and safety reserves for every facility-medicine pair. */
export function computeFacilityForecasts(params: {
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  consumptionLogs: ConsumptionLog[];
  referenceDate?: Date;
  simulation?: SimulationOverrides | null;
}): FacilityMedicineForecast[] {
  const {
    facilities,
    medicines,
    batches,
    consumptionLogs,
    referenceDate = new Date(),
    simulation = null,
  } = params;

  const forecasts: FacilityMedicineForecast[] = [];

  for (const facility of facilities) {
    const isAffectedFacility =
      simulation &&
      (simulation.affectedFacilityIds.length === 0 ||
        simulation.affectedFacilityIds.includes(facility.id));

    for (const medicine of medicines) {
      const currentStock = batches
        .filter(
          (b) =>
            b.facility_id === facility.id &&
            b.medicine_id === medicine.id &&
            b.quantity > 0
        )
        .reduce((sum, b) => sum + b.quantity, 0);

      const logs = consumptionLogs.filter(
        (l) => l.facility_id === facility.id && l.medicine_id === medicine.id
      );

      let dailyBurnRate = computeWeightedBurnRate(logs);

      if (isAffectedFacility && simulation) {
        const multiplier =
          simulation.medicineMultipliers[medicine.id] ??
          simulation.medicineMultipliers[medicine.name] ??
          1;
        if (multiplier > 0) {
          dailyBurnRate = Number((dailyBurnRate * multiplier).toFixed(2));
        }
      }

      const leadTimeDays = Math.max(
        1,
        medicine.supplier_lead_time_days + (simulation?.leadTimeDeltaDays ?? 0)
      );

      const daysOfStock =
        dailyBurnRate > 0
          ? Number((currentStock / dailyBurnRate).toFixed(1))
          : ENGINE_CONFIG.ZERO_BURN_DAYS_SENTINEL;

      const projectedStockoutDate =
        dailyBurnRate > 0 && daysOfStock < 365
          ? addDaysIso(referenceDate, daysOfStock)
          : null;

      const riskStatus = classifyRiskStatus(daysOfStock, leadTimeDays);
      const safetyStock14Days = Math.ceil(
        dailyBurnRate * ENGINE_CONFIG.DONOR_SAFETY_FLOOR_DAYS
      );
      const netSurplusUnits = Math.max(0, currentStock - safetyStock14Days);

      forecasts.push({
        facilityId: facility.id,
        facilityName: facility.name,
        hfrCode: facility.hfr_code,
        medicineId: medicine.id,
        medicineName: medicine.name,
        requiresColdChain: medicine.requires_cold_chain,
        unitCostInr: Number(medicine.unit_cost_inr),
        leadTimeDays,
        currentStock,
        dailyBurnRate,
        daysOfStock,
        projectedStockoutDate,
        riskStatus,
        safetyStock14Days,
        netSurplusUnits,
      });
    }
  }

  return forecasts;
}
