import { unstable_cache } from 'next/cache';
import {
  scopeDashboardDataForUser,
  type ScopedDashboardPayload,
} from '@/lib/auth/rbac';
import type { AuthenticatedContext } from '@/lib/auth/serverAuth';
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
          'id, donor_facility_id, recipient_facility_id, medicine_id, batch_id, quantity, status, rupees_saved, ai_brief, notes, created_by, approved_by, created_at, updated_at'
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

export async function loadScopedDashboardForContext(
  ctx: AuthenticatedContext,
  options?: {
    page?: number;
    limit?: number;
    simulation?: SimulationOverrides | null;
  }
): Promise<ScopedDashboardPayload> {
  const page = options?.page ?? 1;
  const limit = options?.limit ?? 60;
  const dataset = await getCachedNetworkDataset(page, limit);
  return scopeDashboardDataForUser({
    profile: ctx.profile,
    ...dataset,
    simulation: options?.simulation ?? null,
  });
}
