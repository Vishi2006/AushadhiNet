import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';
import { createAdminClient } from '@/lib/supabase/admin';

const createTransferSchema = z.object({
  donor_facility_id: z.string().uuid(),
  recipient_facility_id: z.string().uuid(),
  medicine_id: z.string().uuid(),
  batch_id: z.string().uuid(),
  quantity: z.number().int().positive(),
  rupees_saved: z.number().nonnegative().default(0),
  ai_brief: z.record(z.string(), z.unknown()).nullable().optional(),
  status: z.enum(['proposed', 'pending_approval']).default('pending_approval'),
  notes: z.string().optional(),
});

const patchTransferSchema = z.object({
  id: z.string().uuid(),
  status: z.enum([
    'pending_approval',
    'approved',
    'rejected',
    'in_transit',
    'completed',
    'cancelled',
  ]),
  notes: z.string().optional(),
});

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const parsed = createTransferSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid transfer request', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  if (
    ctx.permissions.isFacilityScoped &&
    ctx.profile.facility_id !== input.donor_facility_id &&
    ctx.profile.facility_id !== input.recipient_facility_id
  ) {
    return NextResponse.json(
      { error: 'Forbidden: Facility isolation policy violation' },
      { status: 403 }
    );
  }

  const admin = createAdminClient();

  const { data: order, error } = await admin
    .from('transfer_orders')
    .insert({
      donor_facility_id: input.donor_facility_id,
      recipient_facility_id: input.recipient_facility_id,
      medicine_id: input.medicine_id,
      batch_id: input.batch_id,
      quantity: input.quantity,
      status: input.status,
      rupees_saved: input.rupees_saved,
      ai_brief: input.ai_brief ?? null,
      notes: input.notes ?? null,
      created_by: ctx.userId,
    })
    .select('*')
    .single();

  if (error || !order) {
    return NextResponse.json(
      { error: error?.message ?? 'Failed to create transfer order' },
      { status: 500 }
    );
  }

  await admin.from('audit_logs').insert({
    actor_id: ctx.userId,
    actor_role: ctx.permissions.primaryRole,
    action: 'PROPOSE_TRANSFER_ORDER',
    entity_type: 'transfer_order',
    entity_id: order.id,
    metadata: {
      donor_facility_id: input.donor_facility_id,
      recipient_facility_id: input.recipient_facility_id,
      quantity: input.quantity,
      status: input.status,
    },
  });

  await admin.from('notifications').insert({
    recipient_role: 'network_coordinator',
    facility_id: input.recipient_facility_id,
    severity: 'warning',
    title: 'Transfer Request Pending Approval',
    message: `Transfer of ${input.quantity} units proposed and awaiting authorization.`,
  });

  return NextResponse.json({ ok: true, order });
}

export async function PATCH(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const parsed = patchTransferSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid status update', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { id, status, notes } = parsed.data;
  const admin = createAdminClient();

  const { data: existing, error: fetchErr } = await admin
    .from('transfer_orders')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchErr || !existing) {
    return NextResponse.json({ error: 'Transfer order not found' }, { status: 404 });
  }

  const needsApprovalRole = status === 'approved' || status === 'rejected';
  if (needsApprovalRole && !ctx.permissions.canApproveTransfers) {
    return NextResponse.json(
      { error: 'Forbidden: Only Network Coordinator, Hospital Admin, or Super Admin can approve/reject transfers' },
      { status: 403 }
    );
  }

  if (
    ctx.permissions.isFacilityScoped &&
    ctx.profile.facility_id !== existing.donor_facility_id &&
    ctx.profile.facility_id !== existing.recipient_facility_id
  ) {
    return NextResponse.json(
      { error: 'Forbidden: Facility isolation policy violation' },
      { status: 403 }
    );
  }

  // Reconcile inventory only when an authorized transfer transitions to 'completed'
  if (status === 'completed' && existing.status !== 'completed') {
    if (!ctx.permissions.canApproveTransfers && !ctx.permissions.canManageInventory) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { data: batch } = await admin
      .from('inventory_batches')
      .select('*')
      .eq('id', existing.batch_id)
      .single();

    if (!batch || batch.quantity < existing.quantity) {
      return NextResponse.json(
        { error: 'Insufficient donor batch quantity to complete transfer' },
        { status: 400 }
      );
    }

    await admin
      .from('inventory_batches')
      .update({
        quantity: batch.quantity - existing.quantity,
        updated_at: new Date().toISOString(),
      })
      .eq('id', batch.id);

    const recBatchNumber = `${batch.batch_number}-TRF`;
    const { data: existingRecBatch } = await admin
      .from('inventory_batches')
      .select('*')
      .eq('facility_id', existing.recipient_facility_id)
      .eq('medicine_id', existing.medicine_id)
      .eq('batch_number', recBatchNumber)
      .maybeSingle();

    if (existingRecBatch) {
      await admin
        .from('inventory_batches')
        .update({
          quantity: existingRecBatch.quantity + existing.quantity,
          updated_at: new Date().toISOString(),
        })
        .eq('id', existingRecBatch.id);
    } else {
      await admin.from('inventory_batches').insert({
        facility_id: existing.recipient_facility_id,
        medicine_id: existing.medicine_id,
        batch_number: recBatchNumber,
        quantity: existing.quantity,
        expiry_date: batch.expiry_date,
      });
    }
  }

  const updateFields: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  };
  if (notes !== undefined) updateFields.notes = notes;
  if (status === 'approved' || status === 'rejected') {
    updateFields.approved_by = ctx.userId;
  }

  const { data: updated, error: updateErr } = await admin
    .from('transfer_orders')
    .update(updateFields)
    .eq('id', id)
    .select('*')
    .single();

  if (updateErr || !updated) {
    return NextResponse.json(
      { error: updateErr?.message ?? 'Failed to update transfer order' },
      { status: 500 }
    );
  }

  await admin.from('audit_logs').insert({
    actor_id: ctx.userId,
    actor_role: ctx.permissions.primaryRole,
    action: `TRANSFER_${status.toUpperCase()}`,
    entity_type: 'transfer_order',
    entity_id: id,
    metadata: {
      previous_status: existing.status,
      new_status: status,
      quantity: existing.quantity,
      donor_facility_id: existing.donor_facility_id,
      recipient_facility_id: existing.recipient_facility_id,
    },
  });

  return NextResponse.json({ ok: true, order: updated });
}
