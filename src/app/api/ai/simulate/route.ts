import { generateObject } from 'ai';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getOpenRouterModel } from '@/lib/ai/openrouter';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';

const simulateRequestSchema = z.object({
  prompt: z.string().min(3),
  facilities: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      hfr_code: z.string(),
      type: z.string(),
    })
  ),
  medicines: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      requires_cold_chain: z.boolean(),
    })
  ),
});

const simulateResponseSchema = z.object({
  affectedFacilityIds: z.array(z.string()),
  medicineMultipliers: z.record(z.string(), z.number().min(0.1).max(10)),
  leadTimeDeltaDays: z.number().int().min(0).max(30).optional(),
  disabledColdChainFacilityIds: z.array(z.string()).optional(),
  scenarioSummary: z.string(),
});

function buildDeterministicSimulationFallback(
  input: z.infer<typeof simulateRequestSchema>
) {
  const lower = input.prompt.toLowerCase();
  const affectedFacilityIds = input.facilities
    .filter(
      (f) =>
        lower.includes(f.name.toLowerCase()) ||
        lower.includes(f.name.split(' ')[0].toLowerCase()) ||
        lower.includes(f.hfr_code.toLowerCase())
    )
    .map((f) => f.id);

  const medicineMultipliers: Record<string, number> = {};
  for (const med of input.medicines) {
    const firstWord = med.name.split(' ')[0].toLowerCase();
    if (lower.includes(firstWord)) {
      if (lower.includes('triple') || lower.includes('3x')) {
        medicineMultipliers[med.id] = 3;
      } else if (lower.includes('double') || lower.includes('2x')) {
        medicineMultipliers[med.id] = 2;
      } else {
        medicineMultipliers[med.id] = 2.5;
      }
    }
  }

  let leadTimeDeltaDays = 0;
  const disabledColdChainFacilityIds: string[] = [];

  if (lower.includes('dengue') || lower.includes('monsoon') || lower.includes('outbreak')) {
    for (const med of input.medicines) {
      if (
        med.name.toLowerCase().includes('ors') ||
        med.name.toLowerCase().includes('paracetamol')
      ) {
        medicineMultipliers[med.id] = Math.max(medicineMultipliers[med.id] ?? 1, 2.5);
      }
    }
  }

  if (lower.includes('cold-chain') || lower.includes('cold chain') || lower.includes('power')) {
    const warehouse = input.facilities.find((f) => f.type === 'warehouse');
    if (warehouse && affectedFacilityIds.length === 0) {
      disabledColdChainFacilityIds.push(warehouse.id);
    } else {
      disabledColdChainFacilityIds.push(...affectedFacilityIds);
    }
  }

  if (lower.includes('delay') || lower.includes('supplier')) {
    const match = lower.match(/\+?\s*(\d+)\s*day/);
    leadTimeDeltaDays = match ? Math.min(30, Number(match[1])) : 10;
  }

  return {
    affectedFacilityIds,
    medicineMultipliers,
    leadTimeDeltaDays,
    disabledColdChainFacilityIds,
    scenarioSummary: `Deterministic simulation applied for: "${input.prompt}".`,
    generatedBy: 'deterministic-fallback' as const,
  };
}

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ctx.permissions.canRunSimulation) {
    return NextResponse.json(
      { error: 'Forbidden: Network Coordinator or Super Admin role required' },
      { status: 403 }
    );
  }

  let parsedInput: z.infer<typeof simulateRequestSchema>;
  try {
    const body = await request.json();
    const parsed = simulateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid simulation request', details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    parsedInput = parsed.data;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const model = getOpenRouterModel();
  if (!model) {
    return NextResponse.json(buildDeterministicSimulationFallback(parsedInput));
  }

  try {
    const { prompt, facilities, medicines } = parsedInput;
    const { object } = await generateObject({
      model,
      schema: simulateResponseSchema,
      prompt: `Translate this healthcare supply chain crisis scenario into structured simulation parameters.
Scenario: "${prompt}"

Available facilities (use exact IDs in affectedFacilityIds / disabledColdChainFacilityIds; leave affectedFacilityIds empty [] if network-wide):
${facilities.map((f) => `- ${f.id}: ${f.name} (${f.hfr_code}, type=${f.type})`).join('\n')}

Available medicines (use exact IDs as keys in medicineMultipliers with numeric multipliers like 2.0 or 3.0):
${medicines.map((m) => `- ${m.id}: ${m.name} (cold_chain=${m.requires_cold_chain})`).join('\n')}

Return JSON matching the schema.`,
    });

    return NextResponse.json({
      ...object,
      generatedBy: 'openrouter' as const,
    });
  } catch {
    return NextResponse.json(buildDeterministicSimulationFallback(parsedInput));
  }
}
