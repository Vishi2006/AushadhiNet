import type { ExplainGroundingInput } from './grounding';

/**
 * Builds a deterministic, engine-grounded transfer brief when the LLM is
 * unavailable or fails output grounding validation.
 */
export function buildDeterministicExplainFallback(input: ExplainGroundingInput) {
  const { proposal, recipientDaysBefore, recipientDailyBurnRate } = input;
  const burnStr = recipientDailyBurnRate
    ? `${recipientDailyBurnRate} units/day`
    : 'elevated 7-day weighted consumption';
  const beforeStr =
    recipientDaysBefore !== undefined
      ? `${recipientDaysBefore} days of stock remaining`
      : 'critical stock levels below lead-time safety threshold';

  const expiryClause = proposal.isExpiringBatch
    ? `Batch ${proposal.batchNumber} expires on ${proposal.batchExpiryDate} (${proposal.daysUntilExpiry} days remaining), making it a priority FEFO rescue candidate.`
    : `Batch ${proposal.batchNumber} (exp. ${proposal.batchExpiryDate}) is available above the donor's 14-day safety stock floor.`;

  return {
    rootCause: `${proposal.recipientFacilityName} (${proposal.recipientHfrCode}) has ${beforeStr} for ${proposal.medicineName} against a burn rate of ${burnStr}.`,
    whyThisDonor: `${proposal.donorFacilityName} (${proposal.donorHfrCode}) is ${proposal.distanceKm} km away and retains ${proposal.donorDaysRemainingAfter} days of stock after releasing ${proposal.quantity} units. ${expiryClause}`,
    riskIfDelayed: `Delaying this transfer risks an imminent stockout at ${proposal.recipientFacilityName} and potential wastage of ₹${Math.round(proposal.rupeesSaved).toLocaleString('en-IN')} in public health inventory.`,
    formalTransferOrderText: `GOVERNMENT OF RAJASTHAN — DISTRICT HEALTH SUPPLY ORDER\nOrder Ref: TRF-${proposal.batchNumber}\nFrom: ${proposal.donorFacilityName} (${proposal.donorHfrCode})\nTo: ${proposal.recipientFacilityName} (${proposal.recipientHfrCode})\nItem: ${proposal.medicineName} | Batch: ${proposal.batchNumber} (Exp: ${proposal.batchExpiryDate})\nQuantity: ${proposal.quantity} units | Est. Value Preserved: ₹${Math.round(proposal.rupeesSaved).toLocaleString('en-IN')}\nImpact: Extends recipient coverage by +${proposal.stockoutDaysPrevented} days (to ${proposal.recipientDaysAfter} days total) while keeping donor above 14-day safety stock.`,
    source: 'fallback' as const,
    generatedBy: 'fallback' as const,
  };
}
