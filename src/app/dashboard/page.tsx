import { redirect } from 'next/navigation';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';
import { scopeDashboardDataForUser } from '@/lib/auth/rbac';
import { createAdminClient } from '@/lib/supabase/admin';
import type {
  AuditLog,
  ConsumptionLog,
  Facility,
  InventoryBatch,
  Medicine,
  NotificationItem,
  PurchaseOrderRecord,
  TransferOrder,
} from '@/lib/engine/types';
import { CommandCenter } from '@/components/dashboard/CommandCenter';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    redirect('/login');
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

  const initialPayload = scopeDashboardDataForUser({
    profile: ctx.profile,
    facilities: (facRes.data as Facility[]) ?? [],
    medicines: (medRes.data as Medicine[]) ?? [],
    batches: (batchRes.data as InventoryBatch[]) ?? [],
    consumptionLogs: (logRes.data as ConsumptionLog[]) ?? [],
    transferOrders: (trfRes.data as TransferOrder[]) ?? [],
    purchaseOrderRecords: (poRes.data as PurchaseOrderRecord[]) ?? [],
    notifications: (notifRes.data as NotificationItem[]) ?? [],
    auditLogs: (auditRes.data as AuditLog[]) ?? [],
  });

  return <CommandCenter initialPayload={initialPayload} isDemo={ctx.isDemo} />;
}
