import { generateText } from 'ai';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getOpenRouterModel } from '@/lib/ai/openrouter';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';

const chatRequestSchema = z.object({
  message: z.string().min(1).max(1000),
  context: z.object({
    scopeLabel: z.string(),
    criticalCount: z.number(),
    expiryRiskCount: z.number(),
    topCritical: z.array(
      z.object({
        facilityName: z.string(),
        medicineName: z.string(),
        currentStock: z.number(),
        dailyBurnRate: z.number(),
        daysOfStock: z.number(),
      })
    ),
    topExpiry: z.array(
      z.object({
        facilityName: z.string(),
        medicineName: z.string(),
        batchNumber: z.string(),
        daysUntilExpiry: z.number(),
        atRiskUnits: z.number(),
        atRiskValueINR: z.number(),
      })
    ),
    topTransfers: z.array(
      z.object({
        donorFacilityName: z.string(),
        recipientFacilityName: z.string(),
        medicineName: z.string(),
        quantity: z.number(),
        rupeesSaved: z.number(),
      })
    ),
  }),
});

function buildDeterministicChatReply(
  message: string,
  context: z.infer<typeof chatRequestSchema>['context']
): string {
  const lower = message.toLowerCase();

  if (lower.includes('expir') || lower.includes('wast') || lower.includes('fefo')) {
    if (context.topExpiry.length === 0) {
      return `No batches are currently flagged at FEFO expiry wastage risk in ${context.scopeLabel}.`;
    }
    const lines = context.topExpiry.slice(0, 3).map(
      (e) =>
        `• ${e.medicineName} (Batch ${e.batchNumber} at ${e.facilityName}): ${e.atRiskUnits} units at risk, expires in ${e.daysUntilExpiry} days (₹${Math.round(e.atRiskValueINR).toLocaleString('en-IN')}).`
    );
    return `Here are the top FEFO expiry risks in ${context.scopeLabel}:\n${lines.join('\n')}`;
  }

  if (lower.includes('transfer') || lower.includes('redistrib') || lower.includes('donor')) {
    if (context.topTransfers.length === 0) {
      return `There are currently no pending cross-facility redistribution proposals for ${context.scopeLabel}.`;
    }
    const lines = context.topTransfers.slice(0, 3).map(
      (t) =>
        `• ${t.medicineName}: ${t.quantity} units from ${t.donorFacilityName} → ${t.recipientFacilityName} (saves ₹${Math.round(t.rupeesSaved).toLocaleString('en-IN')}).`
    );
    return `Recommended redistribution transfers for ${context.scopeLabel}:\n${lines.join('\n')}`;
  }

  if (context.topCritical.length === 0) {
    return `Status for ${context.scopeLabel}: 0 critical stockouts predicted and ${context.expiryRiskCount} batches at expiry risk. All essential medicines are currently above safety thresholds.`;
  }

  const critLines = context.topCritical.slice(0, 3).map(
    (c) =>
      `• ${c.medicineName} at ${c.facilityName}: ${c.currentStock} units left (~${c.daysOfStock} days at ${c.dailyBurnRate}/day burn rate).`
  );
  return `Supply Summary for ${context.scopeLabel} (${context.criticalCount} critical, ${context.expiryRiskCount} expiry risks):\n${critLines.join('\n')}\n\nCheck the Redistribution Center or Procurement Center to resolve these deficits.`;
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let parsedInput: z.infer<typeof chatRequestSchema>;
  try {
    const body = await request.json();
    const parsed = chatRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid chat request' },
        { status: 400 }
      );
    }
    parsedInput = parsed.data;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const model = getOpenRouterModel();
  if (!model) {
    return NextResponse.json({
      reply: buildDeterministicChatReply(parsedInput.message, parsedInput.context),
      source: 'deterministic-fallback',
    });
  }

  try {
    const { message, context } = parsedInput;
    const { text } = await generateText({
      model,
      system: `You are the AushadhiNet Clinical Supply Intelligence Assistant.
You are answering a ${ctx.permissions.primaryRole} scoped to: ${context.scopeLabel}.
Strictly use ONLY the verified numbers provided below. Never invent quantities, prices, or facilities. Keep answers concise, clear, and actionable.

Verified Telemetry:
- Critical stockouts: ${context.criticalCount}
- Expiry risk batches: ${context.expiryRiskCount}
- Top Critical Items: ${JSON.stringify(context.topCritical)}
- Top Expiry Risks: ${JSON.stringify(context.topExpiry)}
- Top Transfer Proposals: ${JSON.stringify(context.topTransfers)}`,
      prompt: message,
    });

    return NextResponse.json({
      reply: text,
      source: 'openrouter',
    });
  } catch {
    return NextResponse.json({
      reply: buildDeterministicChatReply(parsedInput.message, parsedInput.context),
      source: 'deterministic-fallback',
    });
  }
}
