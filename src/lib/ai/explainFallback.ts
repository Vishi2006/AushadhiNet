interface NullableExplainProposalContext {
  donorFacilityName: string;
  donorHfrCode: string | null;
  recipientFacilityName: string;
  recipientHfrCode: string | null;
  medicineName: string;
  batchNumber: string;
  batchExpiryDate: string;
  daysUntilExpiry: number;
  isExpiringBatch: boolean;
  quantity: number;
  unitCostInr: number;
  rupeesSaved: number;
  distanceKm: number | null;
  stockoutDaysPrevented: number | null;
  donorDaysRemainingAfter: number | null;
  recipientDaysAfter: number | null;
}

export interface NullableExplainGroundingInput {
  proposal: NullableExplainProposalContext;
  recipientDaysBefore?: number;
  recipientDailyBurnRate?: number;
}

/**
 * Builds a deterministic, engine-grounded transfer brief when the LLM is
 * unavailable or fails output grounding validation. Handles missing/null
 * metrics with explicit wording instead of sentinel values.
 */
export function buildDeterministicExplainFallback(
  input: NullableExplainGroundingInput
) {
  const { proposal, recipientDaysBefore, recipientDailyBurnRate } = input;

  const donorLabel = proposal.donorHfrCode
    ? `${proposal.donorFacilityName} (${proposal.donorHfrCode})`
    : proposal.donorFacilityName;
  const recipientLabel = proposal.recipientHfrCode
    ? `${proposal.recipientFacilityName} (${proposal.recipientHfrCode})`
    : proposal.recipientFacilityName;

  const burnStr =
    recipientDailyBurnRate !== undefined && recipientDailyBurnRate > 0
      ? `${recipientDailyBurnRate} units/day`
      : 'no recent consumption recorded';

  const beforeStr =
    recipientDaysBefore !== undefined
      ? `${recipientDaysBefore} days of stock remaining`
      : 'critical stock levels';

  const distClause =
    proposal.distanceKm !== null
      ? `${proposal.distanceKm} km away`
      : 'distance unavailable';

  const donorDaysClause =
    proposal.donorDaysRemainingAfter !== null
      ? `retains ${proposal.donorDaysRemainingAfter} days of stock after releasing ${proposal.quantity} units`
      : `releases ${proposal.quantity} units (no recent donor consumption recorded)`;

  const expiryClause = proposal.isExpiringBatch
    ? `Batch ${proposal.batchNumber} expires on ${proposal.batchExpiryDate} (${proposal.daysUntilExpiry} days remaining), making it a priority FEFO rescue candidate.`
    : `Batch ${proposal.batchNumber} (exp. ${proposal.batchExpiryDate}) is available for transfer.`;

  const impactClause =
    proposal.stockoutDaysPrevented !== null &&
    proposal.recipientDaysAfter !== null
      ? `Extends recipient coverage by +${proposal.stockoutDaysPrevented} days (to ${proposal.recipientDaysAfter} days total).`
      : `Transfers ${proposal.quantity} units (no recent recipient consumption recorded).`;

  return {
    rootCause: `${recipientLabel} has ${beforeStr} for ${proposal.medicineName} (${burnStr}).`,
    whyThisDonor: `${donorLabel} (${distClause}) ${donorDaysClause}. ${expiryClause}`,
    riskIfDelayed: `Delaying this transfer risks an imminent stockout at ${proposal.recipientFacilityName} and potential wastage of ₹${Math.round(proposal.rupeesSaved).toLocaleString('en-IN')} in public health inventory.`,
    formalTransferOrderText: `GOVERNMENT OF RAJASTHAN — DISTRICT HEALTH SUPPLY ORDER\nOrder Ref: TRF-${proposal.batchNumber}\nFrom: ${donorLabel}\nTo: ${recipientLabel}\nItem: ${proposal.medicineName} | Batch: ${proposal.batchNumber} (Exp: ${proposal.batchExpiryDate})\nQuantity: ${proposal.quantity} units | Est. Value Preserved: ₹${Math.round(proposal.rupeesSaved).toLocaleString('en-IN')}\nImpact: ${impactClause}`,
    source: 'fallback' as const,
    generatedBy: 'fallback' as const,
  };
}
