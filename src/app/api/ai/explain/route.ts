import { generateObject } from 'ai';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getOpenRouterModel } from '@/lib/ai/openrouter';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';

const explainRequestSchema = z.object({
  proposal: z.object({
    id: z.string(),
    donorFacilityName: z.string(),
    donorHfrCode: z.string(),
    recipientFacilityName: z.string(),
    recipientHfrCode: z.string(),
    medicineName: z.string(),
    batchNumber: z.string(),
    batchExpiryDate: z.string(),
    daysUntilExpiry: z.number(),
    isExpiringBatch: z.boolean(),
    quantity: z.number(),
    unitCostInr: z.number(),
    rupeesSaved: z.number(),
    distanceKm: z.number(),
    stockoutDaysPrevented: z.number(),
    donorDaysRemainingAfter: z.number(),
    recipientDaysAfter: z.number(),
  }),
  recipientDaysBefore: z.number().optional(),
  recipientDailyBurnRate: z.number().optional(),
});

const explainResponseSchema = z.object({
  rootCause: z.string(),
  whyThisDonor: z.string(),
  riskIfDelayed: z.string(),
  formalTransferOrderText: z.string(),
});

function buildDeterministicFallback(
  input: z.infer<typeof explainRequestSchema>
) {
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
    generatedBy: 'deterministic-fallback' as const,
  };
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let parsedInput: z.infer<typeof explainRequestSchema>;
  try {
    const body = await request.json();
    const parsed = explainRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid proposal payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    parsedInput = parsed.data;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const model = getOpenRouterModel();
  if (!model) {
    return NextResponse.json(buildDeterministicFallback(parsedInput));
  }

  try {
    const { proposal, recipientDaysBefore, recipientDailyBurnRate } = parsedInput;
    const { object } = await generateObject({
      model,
      schema: explainResponseSchema,
      prompt: `You are a clinical supply chain officer for Jaipur District Health Network.
Explain this verified deterministic transfer proposal clearly and concisely. Do NOT alter any numbers.
Transfer details:
- Medicine: ${proposal.medicineName}
- Quantity: ${proposal.quantity} units (Batch ${proposal.batchNumber}, expires ${proposal.batchExpiryDate}, ${proposal.daysUntilExpiry} days left, FEFO expiring: ${proposal.isExpiringBatch})
- Donor: ${proposal.donorFacilityName} (${proposal.donorHfrCode}), retains ${proposal.donorDaysRemainingAfter} days of stock after transfer
- Recipient: ${proposal.recipientFacilityName} (${proposal.recipientHfrCode}), ${recipientDaysBefore ?? 'critical'} days remaining before transfer, daily burn ${recipientDailyBurnRate ?? 'high'} units/day, reaches ${proposal.recipientDaysAfter} days after transfer
- Distance: ${proposal.distanceKm} km
- Value Saved: INR ${proposal.rupeesSaved}
- Stockout Days Prevented: ${proposal.stockoutDaysPrevented} days

Return concise clinical statements for rootCause, whyThisDonor, riskIfDelayed, and a formalTransferOrderText suitable for CMO sign-off.`,
    });

    return NextResponse.json({
      ...object,
      generatedBy: 'openrouter' as const,
    });
  } catch {
    return NextResponse.json(buildDeterministicFallback(parsedInput));
  }
}
