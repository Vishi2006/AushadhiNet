import type {
  ConsumptionLog,
  Facility,
  FacilityMedicineForecast,
  InventoryBatch,
  Medicine,
  RiskStatus,
  SimulationOverrides,
} from './types';

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export function addDaysIso(baseDate: Date, days: number): string {
  const result = new Date(baseDate.getTime() + Math.round(days) * MS_PER_DAY);
  return result.toISOString().slice(0, 10);
}

/**
 * Computes Weighted Moving Average (WMA) daily burn rate:
 * 60% weight on last 7 days, 40% weight on prior 23 days.
 */
export function computeWeightedBurnRate(logs: ConsumptionLog[]): number {
  if (logs.length === 0) return 0;

  // Aggregate duplicate dates before computing 60/40 WMA
  const byDate = new Map<string, number>();
  for (const entry of logs) {
    byDate.set(entry.date, (byDate.get(entry.date) ?? 0) + Math.max(0, entry.units_consumed));
  }

  const sorted = [...byDate.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([, units]) => units);

  const recent7 = sorted.slice(0, 7);
  const prior23 = sorted.slice(7, 30);

  const avgRecent = recent7.reduce((sum, u) => sum + u, 0) / recent7.length;

  if (prior23.length === 0) {
    return Number(avgRecent.toFixed(2));
  }

  const avgPrior = prior23.reduce((sum, u) => sum + u, 0) / prior23.length;

  const wma = 0.6 * avgRecent + 0.4 * avgPrior;
  return Number(wma.toFixed(2));
}

export function classifyRiskStatus(daysOfStock: number, leadTimeDays: number): RiskStatus {
  if (daysOfStock <= leadTimeDays + 4) return 'CRITICAL';
  if (daysOfStock <= leadTimeDays + 10) return 'WARNING';
  return 'HEALTHY';
}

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
      const matchingBatches = batches.filter(
        (b) =>
          b.facility_id === facility.id &&
          b.medicine_id === medicine.id &&
          b.quantity > 0
      );

      const currentStock = matchingBatches.reduce((sum, b) => sum + b.quantity, 0);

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
        dailyBurnRate > 0 ? Number((currentStock / dailyBurnRate).toFixed(1)) : 999;

      const projectedStockoutDate =
        dailyBurnRate > 0 && daysOfStock < 365
          ? addDaysIso(referenceDate, daysOfStock)
          : null;

      const riskStatus = classifyRiskStatus(daysOfStock, leadTimeDays);
      const safetyStock14Days = Math.ceil(dailyBurnRate * 14);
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
