import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';
import { scopeDashboardDataForUser } from '@/lib/auth/rbac';
import type {
  AuditLog,
  ConsumptionLog,
  Facility,
  InventoryBatch,
  Medicine,
  NotificationItem,
  PurchaseOrderRecord,
  SimulationOverrides,
  TransferOrder,
} from '@/lib/engine/types';
import { createAdminClient } from '@/lib/supabase/admin';

const simulationSchema = z
  .object({
    affectedFacilityIds: z.array(z.string()),
    medicineMultipliers: z.record(z.string(), z.number()),
    leadTimeDeltaDays: z.number().optional(),
    disabledColdChainFacilityIds: z.array(z.string()).optional(),
    scenarioSummary: z.string().optional(),
  })
  .nullable()
  .optional();

async function buildScopedResponse(simulation: SimulationOverrides | null) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const admin = createAdminClient();
  const [facRes, medRes, batchRes, logRes, trfRes, poRes, notifRes, auditRes] =
    await Promise.all([
      admin.from('facilities').select('*').order('hfr_code'),
      admin.from('medicines').select('*').order('name'),
      admin.from('inventory_batches').select('*'),
      admin.from('consumption_logs').select('*'),
      admin
        .from('transfer_orders')
        .select('*')
        .order('created_at', { ascending: false }),
      admin
        .from('purchase_orders')
        .select('*')
        .order('created_at', { ascending: false }),
      admin
        .from('notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(40),
      admin
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(60),
    ]);

  const payload = scopeDashboardDataForUser({
    profile: ctx.profile,
    facilities: (facRes.data as Facility[]) ?? [],
    medicines: (medRes.data as Medicine[]) ?? [],
    batches: (batchRes.data as InventoryBatch[]) ?? [],
    consumptionLogs: (logRes.data as ConsumptionLog[]) ?? [],
    transferOrders: (trfRes.data as TransferOrder[]) ?? [],
    purchaseOrderRecords: (poRes.data as PurchaseOrderRecord[]) ?? [],
    notifications: (notifRes.data as NotificationItem[]) ?? [],
    auditLogs: (auditRes.data as AuditLog[]) ?? [],
    simulation,
  });

  return NextResponse.json(payload);
}

export async function GET() {
  return buildScopedResponse(null);
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { simulation?: unknown };
    const parsed = simulationSchema.safeParse(body?.simulation ?? null);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid simulation payload' },
        { status: 400 }
      );
    }
    return buildScopedResponse(parsed.data ?? null);
  } catch {
    return buildScopedResponse(null);
  }
}
