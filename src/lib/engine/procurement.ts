import type {
  FacilityMedicineForecast,
  Medicine,
  PurchaseOrderDraft,
  SimulationOverrides,
  TransferProposal,
} from './types';

/**
 * Computes Purchase Order drafts for network-wide net deficits remaining AFTER redistribution:
 * OrderQty = (DailyBurnRate * LeadTime + SafetyStock14Days) - (CurrentStock + IncomingTransfers)
 */
export function generateProcurementDrafts(params: {
  medicines: Medicine[];
  forecasts: FacilityMedicineForecast[];
  transferProposals: TransferProposal[];
  simulation?: SimulationOverrides | null;
}): PurchaseOrderDraft[] {
  const { medicines, forecasts, transferProposals, simulation = null } = params;

  const incomingByFacilityMed = new Map<string, number>();
  for (const proposal of transferProposals) {
    const key = `${proposal.recipientFacilityId}::${proposal.medicineId}`;
    incomingByFacilityMed.set(
      key,
      (incomingByFacilityMed.get(key) ?? 0) + proposal.quantity
    );
  }

  const drafts: PurchaseOrderDraft[] = [];

  for (const medicine of medicines) {
    const medForecasts = forecasts.filter((f) => f.medicineId === medicine.id);
    const leadTimeDays = Math.max(
      1,
      medicine.supplier_lead_time_days + (simulation?.leadTimeDeltaDays ?? 0)
    );

    let totalOrderQty = 0;
    let totalDailyBurnRate = 0;
    let totalCurrentStock = 0;
    let totalIncomingTransfers = 0;
    const criticalFacilities: string[] = [];

    for (const f of medForecasts) {
      const incoming =
        incomingByFacilityMed.get(`${f.facilityId}::${medicine.id}`) ?? 0;

      const requiredTarget = f.dailyBurnRate * leadTimeDays + f.safetyStock14Days;
      const netFacilityDeficit = Math.ceil(
        requiredTarget - (f.currentStock + incoming)
      );

      totalDailyBurnRate += f.dailyBurnRate;
      totalCurrentStock += f.currentStock;
      totalIncomingTransfers += incoming;

      if (netFacilityDeficit > 0) {
        totalOrderQty += netFacilityDeficit;
        criticalFacilities.push(`${f.facilityName} (+${netFacilityDeficit})`);
      }
    }

    if (totalOrderQty <= 0) continue;

    const unitCostInr = Number(medicine.unit_cost_inr);

    drafts.push({
      id: `PO-${medicine.id.slice(0, 8).toUpperCase()}`,
      medicineId: medicine.id,
      medicineName: medicine.name,
      requiresColdChain: medicine.requires_cold_chain,
      leadTimeDays,
      unitCostInr,
      totalDailyBurnRate: Number(totalDailyBurnRate.toFixed(2)),
      totalCurrentStock,
      totalIncomingTransfers,
      recommendedOrderQty: totalOrderQty,
      estimatedCostInr: Number((totalOrderQty * unitCostInr).toFixed(2)),
      affectedFacilityCount: criticalFacilities.length,
      criticalFacilities,
    });
  }

  return drafts.sort((a, b) => b.estimatedCostInr - a.estimatedCostInr);
}
