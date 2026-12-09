import { unstable_cache } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, parseJsonBody } from '@/lib/api/http';
import { scopeDashboardDataForUser } from '@/lib/auth/rbac';
import { requirePermission } from '@/lib/auth/serverAuth';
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

const getCachedNetworkDataset = unstable_cache(
  async (page: number, limit: number) => {
    const admin = createAdminClient();
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const [
      facRes,
      medRes,
      batchRes,
      logRes,
      trfRes,
      poRes,
      notifRes,
      auditRes,
    ] = await Promise.all([
      admin
        .from('facilities')
        .select('id, hfr_code, name, type, district, lat, lng, has_cold_chain')
        .order('hfr_code'),
      admin
        .from('medicines')
        .select(
          'id, name, category, requires_cold_chain, unit_cost_inr, supplier_lead_time_days'
        )
        .order('name'),
      admin
        .from('inventory_batches')
        .select(
          'id, facility_id, medicine_id, batch_number, quantity, expiry_date, updated_at'
        ),
      admin
        .from('consumption_logs')
        .select('id, facility_id, medicine_id, date, units_consumed'),
      admin
        .from('transfer_orders')
        .select(
          'id, donor_facility_id, recipient_facility_id, medicine_id, batch_id, quantity, status, rupees_saved, ai_brief, notes, created_at, updated_at'
        )
        .order('created_at', { ascending: false })
        .range(0, 99),
      admin
        .from('purchase_orders')
        .select(
          'id, medicine_id, facility_id, supplier_name, quantity, estimated_cost_inr, lead_time_days, status, notes, expected_delivery_date, created_at, updated_at'
        )
        .order('created_at', { ascending: false })
        .range(0, 99),
      admin
        .from('notifications')
        .select(
          'id, recipient_role, facility_id, severity, title, message, is_read, created_at'
        )
        .order('created_at', { ascending: false })
        .range(from, Math.min(to, from + 39)),
      admin
        .from('audit_logs')
        .select(
          'id, actor_id, actor_role, action, entity_type, entity_id, metadata, created_at'
        )
        .order('created_at', { ascending: false })
        .range(from, to),
    ]);

    return {
      facilities: (facRes.data as Facility[]) ?? [],
      medicines: (medRes.data as Medicine[]) ?? [],
      batches: (batchRes.data as InventoryBatch[]) ?? [],
      consumptionLogs: (logRes.data as ConsumptionLog[]) ?? [],
      transferOrders: (trfRes.data as TransferOrder[]) ?? [],
      purchaseOrderRecords: (poRes.data as PurchaseOrderRecord[]) ?? [],
      notifications: (notifRes.data as NotificationItem[]) ?? [],
      auditLogs: (auditRes.data as AuditLog[]) ?? [],
    };
  },
  ['network-dashboard-dataset'],
  { tags: ['dashboard-data'], revalidate: 60 }
);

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

    const dataset = await getCachedNetworkDataset(page, limit);
    const payload = scopeDashboardDataForUser({
      profile: auth.ctx.profile,
      ...dataset,
      simulation,
    });

    return NextResponse.json({
      ...payload,
      pagination: { page, limit },
    });
  } catch (err) {
    return handleApiError(err, 'Unable to load dashboard data');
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
