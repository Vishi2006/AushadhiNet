import { diffDays } from './expiry';
import type {
  ExpiryRiskItem,
  Facility,
  FacilityMedicineForecast,
  InventoryBatch,
  Medicine,
  SimulationOverrides,
  TransferProposal,
} from './types';

const EARTH_RADIUS_KM = 6371;

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(1));
}

/**
 * Weighted Min-Cost Redistribution Solver:
 * - Hard constraint 1: Never drop donor below 14 days of safety stock.
 * - Hard constraint 2: Prioritize expiring batches (FEFO) before fresh stock.
 * - Hard constraint 3: Enforce cold-chain compatibility & minimize Haversine distance.
 */
export function solveRedistribution(params: {
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  forecasts: FacilityMedicineForecast[];
  expiryRisks: ExpiryRiskItem[];
  referenceDate?: Date;
  simulation?: SimulationOverrides | null;
}): TransferProposal[] {
  const {
    facilities,
    medicines,
    batches,
    forecasts,
    expiryRisks,
    referenceDate = new Date(),
    simulation = null,
  } = params;

  const facilityMap = new Map(facilities.map((f) => [f.id, f]));
  const medicineMap = new Map(medicines.map((m) => [m.id, m]));
  const expiryMap = new Map(expiryRisks.map((e) => [e.batchId, e]));
  const disabledColdChain = new Set(simulation?.disabledColdChainFacilityIds ?? []);

  const hasValidColdChain = (facility: Facility): boolean =>
    facility.has_cold_chain && !disabledColdChain.has(facility.id);

  // Track mutable remaining batch quantities and donor total stock during matching
  const batchRemaining = new Map<string, number>();
  for (const b of batches) {
    batchRemaining.set(b.id, b.quantity);
  }

  const facilityMedStock = new Map<string, number>();
  for (const f of forecasts) {
    facilityMedStock.set(`${f.facilityId}::${f.medicineId}`, f.currentStock);
  }

  // Identify recipient deficits (CRITICAL first, then WARNING)
  const deficitForecasts = forecasts
    .filter((f) => f.riskStatus === 'CRITICAL' || f.riskStatus === 'WARNING')
    .sort((a, b) => {
      if (a.riskStatus !== b.riskStatus) {
        return a.riskStatus === 'CRITICAL' ? -1 : 1;
      }
      return a.daysOfStock - b.daysOfStock;
    });

  const proposals: TransferProposal[] = [];

  for (const recipientForecast of deficitForecasts) {
    const recipient = facilityMap.get(recipientForecast.facilityId);
    const medicine = medicineMap.get(recipientForecast.medicineId);
    if (!recipient || !medicine) continue;

    // Cold-chain compatibility for recipient
    if (medicine.requires_cold_chain && !hasValidColdChain(recipient)) {
      continue;
    }

    const targetStock = Math.ceil(
      recipientForecast.dailyBurnRate * (recipientForecast.leadTimeDays + 14)
    );
    let neededQty = Math.max(0, targetStock - recipientForecast.currentStock);
    if (neededQty <= 0) continue;

    // Collect eligible donor batches for this medicine
    interface CandidateBatch {
      batch: InventoryBatch;
      donor: Facility;
      donorForecast: FacilityMedicineForecast;
      distanceKm: number;
      daysUntilExpiry: number;
      isExpiring: boolean;
      score: number;
    }

    const candidates: CandidateBatch[] = [];
    const rejectedReasons = new Set<string>();

    for (const batch of batches) {
      if (batch.medicine_id !== medicine.id) continue;
      if (batch.facility_id === recipient.id) continue;
      if ((batchRemaining.get(batch.id) ?? 0) <= 0) continue;

      const donor = facilityMap.get(batch.facility_id);
      if (!donor) continue;

      // Cold-chain compatibility for donor
      if (medicine.requires_cold_chain && !hasValidColdChain(donor)) {
        rejectedReasons.add(`${donor.name} excluded: cold-chain storage unavailable`);
        continue;
      }

      const donorForecast = forecasts.find(
        (f) => f.facilityId === donor.id && f.medicineId === medicine.id
      );
      if (!donorForecast) continue;

      const currentDonorTotal =
        facilityMedStock.get(`${donor.id}::${medicine.id}`) ?? 0;
      const donorSafetyFloor = donorForecast.safetyStock14Days;
      const donorSurplus = currentDonorTotal - donorSafetyFloor;

      if (donorSurplus <= 0) {
        rejectedReasons.add(`${donor.name} excluded: 14-day donor safety reserve would be breached`);
        continue;
      }

      const daysUntilExpiry = diffDays(referenceDate, batch.expiry_date);
      if (daysUntilExpiry <= 0) {
        rejectedReasons.add(`${donor.name} batch ${batch.batch_number} excluded: expired`);
        continue;
      }

      const expiryInfo = expiryMap.get(batch.id);
      const isExpiring = expiryInfo?.status === 'WASTAGE_RISK' || daysUntilExpiry <= 60;
      const distanceKm = haversineDistanceKm(
        donor.lat,
        donor.lng,
        recipient.lat,
        recipient.lng
      );

      // Lower score is better: prioritize FEFO expiring batches, then shortest Haversine distance
      const score = (isExpiring ? -10000 : 0) + daysUntilExpiry * 2 + distanceKm;

      candidates.push({
        batch,
        donor,
        donorForecast,
        distanceKm,
        daysUntilExpiry,
        isExpiring,
        score,
      });
    }

    candidates.sort((a, b) => a.score - b.score);

    for (const candidate of candidates) {
      if (neededQty <= 0) break;

      const batchQtyLeft = batchRemaining.get(candidate.batch.id) ?? 0;
      const donorTotalLeft =
        facilityMedStock.get(`${candidate.donor.id}::${medicine.id}`) ?? 0;
      const donorSafetyFloor = candidate.donorForecast.safetyStock14Days;
      const donorAvailableSurplus = Math.max(0, donorTotalLeft - donorSafetyFloor);

      const transferQty = Math.min(neededQty, batchQtyLeft, donorAvailableSurplus);
      if (transferQty <= 0) continue;

      // Apply transfer in solver state
      batchRemaining.set(candidate.batch.id, batchQtyLeft - transferQty);
      facilityMedStock.set(
        `${candidate.donor.id}::${medicine.id}`,
        donorTotalLeft - transferQty
      );

      const currentRecipientTotal =
        facilityMedStock.get(`${recipient.id}::${medicine.id}`) ?? 0;
      const newRecipientTotal = currentRecipientTotal + transferQty;
      facilityMedStock.set(
        `${recipient.id}::${medicine.id}`,
        newRecipientTotal
      );

      neededQty -= transferQty;

      const unitCost = Number(medicine.unit_cost_inr);
      const rupeesSaved = Number((transferQty * unitCost).toFixed(2));
      const stockoutDaysPrevented =
        recipientForecast.dailyBurnRate > 0
          ? Number((transferQty / recipientForecast.dailyBurnRate).toFixed(1))
          : 0;

      const donorDaysRemainingAfter =
        candidate.donorForecast.dailyBurnRate > 0
          ? Number(
              (
                (donorTotalLeft - transferQty) /
                candidate.donorForecast.dailyBurnRate
              ).toFixed(1)
            )
          : 999;

      const recipientDaysAfter =
        recipientForecast.dailyBurnRate > 0
          ? Number(
              (newRecipientTotal / recipientForecast.dailyBurnRate).toFixed(1)
            )
          : 999;

      proposals.push({
        id: `${candidate.batch.id}__${recipient.id}`,
        donorFacilityId: candidate.donor.id,
        donorFacilityName: candidate.donor.name,
        donorHfrCode: candidate.donor.hfr_code,
        recipientFacilityId: recipient.id,
        recipientFacilityName: recipient.name,
        recipientHfrCode: recipient.hfr_code,
        medicineId: medicine.id,
        medicineName: medicine.name,
        batchId: candidate.batch.id,
        batchNumber: candidate.batch.batch_number,
        batchExpiryDate: candidate.batch.expiry_date,
        daysUntilExpiry: candidate.daysUntilExpiry,
        isExpiringBatch: candidate.isExpiring,
        quantity: transferQty,
        unitCostInr: unitCost,
        rupeesSaved,
        distanceKm: candidate.distanceKm,
        stockoutDaysPrevented,
        donorDaysRemainingAfter,
        recipientDaysAfter,
        selectionReason: `${candidate.donor.name} selected: ${transferQty} transferable units (${candidate.distanceKm} km straight-line) while retaining ${donorDaysRemainingAfter}d safety reserve.${candidate.isExpiring ? ' Prioritized via FEFO expiry rescue.' : ''}`,
        rejectedAlternatives: [...rejectedReasons].slice(0, 3),
      });
    }
  }

  return proposals;
}
