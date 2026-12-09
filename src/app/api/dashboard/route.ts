import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, parseJsonBody } from '@/lib/api/http';
import { requirePermission } from '@/lib/auth/serverAuth';
import { loadScopedDashboardForContext } from '@/lib/dashboard/loadScopedDashboard';
import type { SimulationOverrides } from '@/lib/engine/types';

const simulationRequestSchema = z
  .object({
    simulation: z
      .object({
        affectedFacilityIds: z.array(z.string()),
        medicineMultipliers: z.record(z.string(), z.number()),
        leadTimeDeltaDays: z.number().optional(),
        disabledColdChainFacilityIds: z.array(z.string()).optional(),
        scenarioSummary: z.string().optional(),
      })
      .strict()
      .nullable()
      .optional(),
  })
  .strict();

async function buildScopedResponse(
  request: Request,
  simulation: SimulationOverrides | null
) {
  const auth = await requirePermission();
  if (!auth.ok) return auth.response;

  try {
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get('page') ?? '1') || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number(url.searchParams.get('limit') ?? '60') || 60)
    );

    const payload = await loadScopedDashboardForContext(auth.ctx, {
      page,
      limit,
      simulation,
    });

    return NextResponse.json({
      ...payload,
      pagination: { page, limit },
    });
  } catch (err) {
    return handleApiError(err, 'Unable to load dashboard data', '/api/dashboard');
  }
}

export async function GET(request: Request) {
  return buildScopedResponse(request, null);
}

export async function POST(request: Request) {
  const auth = await requirePermission();
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, simulationRequestSchema);
  if (!parsed.ok) return parsed.response;

  return buildScopedResponse(request, parsed.data.simulation ?? null);
}
