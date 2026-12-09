export interface ExplainProposalContext {
  donorFacilityName: string;
  donorHfrCode: string;
  recipientFacilityName: string;
  recipientHfrCode: string;
  medicineName: string;
  batchNumber: string;
  batchExpiryDate: string;
  daysUntilExpiry: number;
  isExpiringBatch: boolean;
  quantity: number;
  unitCostInr: number;
  rupeesSaved: number;
  distanceKm: number;
  stockoutDaysPrevented: number;
  donorDaysRemainingAfter: number;
  recipientDaysAfter: number;
}

export interface ExplainGroundingInput {
  proposal: ExplainProposalContext;
  recipientDaysBefore?: number;
  recipientDailyBurnRate?: number;
}

export interface ExplainOutput {
  rootCause: string;
  whyThisDonor: string;
  riskIfDelayed: string;
  formalTransferOrderText: string;
}

export interface GroundingValidationResult {
  valid: boolean;
  reason?: string;
}

function addNumericTokens(target: Set<string>, value: number | undefined): void {
  if (value === undefined || !Number.isFinite(value)) return;
  target.add(String(value));
  target.add(String(Math.round(value)));
  target.add(Number(value.toFixed(1)).toString());
  target.add(Number(value.toFixed(2)).toString());
}

function addEmbeddedDigits(target: Set<string>, text: string): void {
  const matches = text.match(/\d+(?:\.\d+)?/g);
  if (!matches) return;
  for (const m of matches) {
    target.add(m);
    target.add(String(Number(m)));
  }
}

function extractNumbersFromText(text: string): string[] {
  // Remove formatted commas inside numbers (e.g. 1,250 -> 1250)
  const normalized = text.replace(/(\d),(?=\d{3}\b)/g, '$1');
  const matches = normalized.match(/\d+(?:\.\d+)?/g);
  return matches ?? [];
}

function extractIsoDates(text: string): string[] {
  return text.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
}

/**
 * Verifies that every number, date, medicine, and facility in an LLM transfer
 * explanation matches the deterministic engine proposal.
 */
export function validateExplainGrounding(
  output: ExplainOutput,
  input: ExplainGroundingInput
): GroundingValidationResult {
  const { proposal, recipientDaysBefore, recipientDailyBurnRate } = input;
  const combinedText = [
    output.rootCause,
    output.whyThisDonor,
    output.riskIfDelayed,
    output.formalTransferOrderText,
  ].join('\n');

  const allowedNumbers = new Set<string>(['14', '7']);
  addNumericTokens(allowedNumbers, proposal.daysUntilExpiry);
  addNumericTokens(allowedNumbers, proposal.quantity);
  addNumericTokens(allowedNumbers, proposal.unitCostInr);
  addNumericTokens(allowedNumbers, proposal.rupeesSaved);
  addNumericTokens(allowedNumbers, proposal.distanceKm);
  addNumericTokens(allowedNumbers, proposal.stockoutDaysPrevented);
  addNumericTokens(allowedNumbers, proposal.donorDaysRemainingAfter);
  addNumericTokens(allowedNumbers, proposal.recipientDaysAfter);
  addNumericTokens(allowedNumbers, recipientDaysBefore);
  addNumericTokens(allowedNumbers, recipientDailyBurnRate);

  addEmbeddedDigits(allowedNumbers, proposal.batchNumber);
  addEmbeddedDigits(allowedNumbers, proposal.batchExpiryDate);
  addEmbeddedDigits(allowedNumbers, proposal.donorHfrCode);
  addEmbeddedDigits(allowedNumbers, proposal.recipientHfrCode);
  addEmbeddedDigits(allowedNumbers, proposal.medicineName);
  addEmbeddedDigits(allowedNumbers, proposal.donorFacilityName);
  addEmbeddedDigits(allowedNumbers, proposal.recipientFacilityName);

  for (const dateStr of extractIsoDates(combinedText)) {
    if (dateStr !== proposal.batchExpiryDate) {
      return { valid: false, reason: `ungrounded_date:${dateStr}` };
    }
  }

  for (const numToken of extractNumbersFromText(combinedText)) {
    const normalized = String(Number(numToken));
    if (!allowedNumbers.has(numToken) && !allowedNumbers.has(normalized)) {
      return { valid: false, reason: `ungrounded_number:${numToken}` };
    }
  }

  const lower = combinedText.toLowerCase();
  if (!lower.includes(proposal.medicineName.toLowerCase())) {
    return { valid: false, reason: 'missing_medicine_name' };
  }
  if (!lower.includes(proposal.donorFacilityName.toLowerCase())) {
    return { valid: false, reason: 'missing_donor_facility' };
  }
  if (!lower.includes(proposal.recipientFacilityName.toLowerCase())) {
    return { valid: false, reason: 'missing_recipient_facility' };
  }

  return { valid: true };
}

export interface ChatGroundingContext {
  scopeLabel: string;
  criticalCount: number;
  expiryRiskCount: number;
  topCritical: Array<{
    facilityName: string;
    medicineName: string;
    currentStock: number;
    dailyBurnRate: number;
    daysOfStock: number;
  }>;
  topExpiry: Array<{
    facilityName: string;
    medicineName: string;
    batchNumber: string;
    daysUntilExpiry: number;
    atRiskUnits: number;
    atRiskValueINR: number;
  }>;
  topTransfers: Array<{
    donorFacilityName: string;
    recipientFacilityName: string;
    medicineName: string;
    quantity: number;
    rupeesSaved: number;
  }>;
}

/**
 * Verifies that every number in an AI chat response appears in the verified
 * deterministic telemetry context.
 */
export function validateChatGrounding(
  reply: string,
  context: ChatGroundingContext
): GroundingValidationResult {
  if (!reply.trim()) {
    return { valid: false, reason: 'empty_reply' };
  }

  const allowedNumbers = new Set<string>(['14', '7', '1', '2', '3']);
  addNumericTokens(allowedNumbers, context.criticalCount);
  addNumericTokens(allowedNumbers, context.expiryRiskCount);

  for (const c of context.topCritical) {
    addNumericTokens(allowedNumbers, c.currentStock);
    addNumericTokens(allowedNumbers, c.dailyBurnRate);
    addNumericTokens(allowedNumbers, c.daysOfStock);
    addEmbeddedDigits(allowedNumbers, c.medicineName);
    addEmbeddedDigits(allowedNumbers, c.facilityName);
  }

  for (const e of context.topExpiry) {
    addNumericTokens(allowedNumbers, e.daysUntilExpiry);
    addNumericTokens(allowedNumbers, e.atRiskUnits);
    addNumericTokens(allowedNumbers, e.atRiskValueINR);
    addEmbeddedDigits(allowedNumbers, e.batchNumber);
    addEmbeddedDigits(allowedNumbers, e.medicineName);
    addEmbeddedDigits(allowedNumbers, e.facilityName);
  }

  for (const t of context.topTransfers) {
    addNumericTokens(allowedNumbers, t.quantity);
    addNumericTokens(allowedNumbers, t.rupeesSaved);
    addEmbeddedDigits(allowedNumbers, t.medicineName);
    addEmbeddedDigits(allowedNumbers, t.donorFacilityName);
    addEmbeddedDigits(allowedNumbers, t.recipientFacilityName);
  }

  for (const numToken of extractNumbersFromText(reply)) {
    const normalized = String(Number(numToken));
    if (!allowedNumbers.has(numToken) && !allowedNumbers.has(normalized)) {
      return { valid: false, reason: `ungrounded_number:${numToken}` };
    }
  }

  return { valid: true };
}
