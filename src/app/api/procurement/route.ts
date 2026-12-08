import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';
import { createAdminClient } from '@/lib/supabase/admin';

const createPoSchema = z.object({
  medicine_id: z.string().uuid(),
  facility_id: z.string().uuid().nullable().optional(),
  supplier_name: z.string().min(2).default('State Medical Supplies Corp.'),
  quantity: z.number().int().positive(),
  estimated_cost_inr: z.number().nonnegative(),
  lead_time_days: z.number().int().positive().default(5),
  status: z.enum(['draft', 'pending_approval']).default('pending_approval'),
  notes: z.string().optional(),
});

const patchPoSchema = z.object({
  id: z.string().uuid(),
  status: z.enum([
    'pending_approval',
    'approved',
    'ordered',
    'in_transit',
    'received',
    'cancelled',
  ]),
  notes: z.string().optional(),
});

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ctx.permissions.canManageProcurement) {
    return NextResponse.json(
      { error: 'Forbidden: Procurement permissions required' },
      { status: 403 }
    );
  }

  const body = await request.json();
  const parsed = createPoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid purchase order payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const admin = createAdminClient();
  const expectedDate = new Date();
  expectedDate.setUTCDate(expectedDate.getUTCDate() + input.lead_time_days);

  const { data: po, error } = await admin
    .from('purchase_orders')
    .insert({
      medicine_id: input.medicine_id,
      facility_id:
        ctx.permissions.isFacilityScoped
          ? ctx.profile.facility_id
          : input.facility_id ?? null,
      supplier_name: input.supplier_name,
      quantity: input.quantity,
      estimated_cost_inr: input.estimated_cost_inr,
      lead_time_days: input.lead_time_days,
      status: input.status,
      notes: input.notes ?? null,
      created_by: ctx.userId,
      expected_delivery_date: expectedDate.toISOString().slice(0, 10),
    })
    .select('*')
    .single();

  if (error || !po) {
    return NextResponse.json(
      { error: error?.message ?? 'Failed to create purchase order' },
      { status: 500 }
    );
  }

  await admin.from('audit_logs').insert({
    actor_id: ctx.userId,
    actor_role: ctx.permissions.primaryRole,
    action: 'CREATE_PURCHASE_ORDER',
    entity_type: 'purchase_order',
    entity_id: po.id,
    metadata: {
      medicine_id: input.medicine_id,
      quantity: input.quantity,
      supplier_name: input.supplier_name,
      status: input.status,
    },
  });

  return NextResponse.json({ ok: true, purchaseOrder: po });
}

export async function PATCH(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ctx.permissions.canManageProcurement && !ctx.permissions.canApproveTransfers) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json();
  const parsed = patchPoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid purchase order update' },
      { status: 400 }
    );
  }

  const { id, status, notes } = parsed.data;
  const admin = createAdminClient();

  const { data: existing } = await admin
    .from('purchase_orders')
    .select('*')
    .eq('id', id)
    .single();

  if (!existing) {
    return NextResponse.json({ error: 'Purchase order not found' }, { status: 404 });
  }

  // If received, add stock batch to target facility (or warehouse if network-wide)
  if (status === 'received' && existing.status !== 'received') {
    let targetFacilityId = existing.facility_id as string | null;
    if (!targetFacilityId) {
      const { data: warehouse } = await admin
        .from('facilities')
        .select('id')
        .eq('type', 'warehouse')
        .limit(1)
        .maybeSingle();
      targetFacilityId = warehouse?.id ?? null;
    }

    if (targetFacilityId) {
      const exp = new Date();
      exp.setUTCDate(exp.getUTCDate() + 365);
      await admin.from('inventory_batches').insert({
        facility_id: targetFacilityId,
        medicine_id: existing.medicine_id,
        batch_number: `PO-${id.slice(0, 6).toUpperCase()}`,
        quantity: existing.quantity,
        expiry_date: exp.toISOString().slice(0, 10),
      });
    }
  }

  const updateFields: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  };
  if (notes !== undefined) updateFields.notes = notes;
  if (status === 'approved') updateFields.approved_by = ctx.userId;

  const { data: updated, error } = await admin
    .from('purchase_orders')
    .update(updateFields)
    .eq('id', id)
    .select('*')
    .single();

  if (error || !updated) {
    return NextResponse.json(
      { error: error?.message ?? 'Failed to update purchase order' },
      { status: 500 }
    );
  }

  await admin.from('audit_logs').insert({
    actor_id: ctx.userId,
    actor_role: ctx.permissions.primaryRole,
    action: `PO_${status.toUpperCase()}`,
    entity_type: 'purchase_order',
    entity_id: id,
    metadata: {
      previous_status: existing.status,
      new_status: status,
      quantity: existing.quantity,
    },
  });

  return NextResponse.json({ ok: true, purchaseOrder: updated });
}
