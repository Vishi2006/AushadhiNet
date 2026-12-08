import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';
import { createAdminClient } from '@/lib/supabase/admin';

const addBatchSchema = z.object({
  action: z.literal('add_batch'),
  facility_id: z.string().uuid(),
  medicine_id: z.string().uuid(),
  batch_number: z.string().min(2),
  quantity: z.number().int().positive(),
  expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const updateBatchSchema = z.object({
  action: z.literal('update_batch'),
  batch_id: z.string().uuid(),
  quantity: z.number().int().min(0),
});

const logConsumptionSchema = z.object({
  action: z.literal('log_consumption'),
  facility_id: z.string().uuid(),
  medicine_id: z.string().uuid(),
  units_consumed: z.number().int().positive(),
});

const inventorySchema = z.discriminatedUnion('action', [
  addBatchSchema,
  updateBatchSchema,
  logConsumptionSchema,
]);

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ctx.permissions.canManageInventory) {
    return NextResponse.json(
      { error: 'Forbidden: Inventory management role required' },
      { status: 403 }
    );
  }

  const body = await request.json();
  const parsed = inventorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid inventory payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const input = parsed.data;

  if (input.action === 'add_batch') {
    const targetFacilityId = ctx.permissions.isFacilityScoped
      ? ctx.profile.facility_id
      : input.facility_id;

    if (!targetFacilityId) {
      return NextResponse.json({ error: 'Facility required' }, { status: 400 });
    }

    const { data: batch, error } = await admin
      .from('inventory_batches')
      .upsert(
        {
          facility_id: targetFacilityId,
          medicine_id: input.medicine_id,
          batch_number: input.batch_number.trim().toUpperCase(),
          quantity: input.quantity,
          expiry_date: input.expiry_date,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'facility_id,medicine_id,batch_number' }
      )
      .select('*')
      .single();

    if (error || !batch) {
      return NextResponse.json(
        { error: error?.message ?? 'Failed to add batch' },
        { status: 500 }
      );
    }

    await admin.from('audit_logs').insert({
      actor_id: ctx.userId,
      actor_role: ctx.permissions.primaryRole,
      action: 'ADD_INVENTORY_BATCH',
      entity_type: 'inventory_batch',
      entity_id: batch.id,
      metadata: {
        facility_id: targetFacilityId,
        batch_number: batch.batch_number,
        quantity: input.quantity,
      },
    });

    return NextResponse.json({ ok: true, batch });
  }

  if (input.action === 'update_batch') {
    const { data: existing } = await admin
      .from('inventory_batches')
      .select('*')
      .eq('id', input.batch_id)
      .single();

    if (!existing) {
      return NextResponse.json({ error: 'Batch not found' }, { status: 404 });
    }

    if (
      ctx.permissions.isFacilityScoped &&
      existing.facility_id !== ctx.profile.facility_id
    ) {
      return NextResponse.json(
        { error: 'Forbidden: Cannot modify another facility batch' },
        { status: 403 }
      );
    }

    const { data: updated, error } = await admin
      .from('inventory_batches')
      .update({
        quantity: input.quantity,
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.batch_id)
      .select('*')
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: error?.message ?? 'Failed to update batch' },
        { status: 500 }
      );
    }

    await admin.from('audit_logs').insert({
      actor_id: ctx.userId,
      actor_role: ctx.permissions.primaryRole,
      action: 'UPDATE_BATCH_QUANTITY',
      entity_type: 'inventory_batch',
      entity_id: input.batch_id,
      metadata: {
        facility_id: existing.facility_id,
        previous_qty: existing.quantity,
        new_qty: input.quantity,
      },
    });

    return NextResponse.json({ ok: true, batch: updated });
  }

  // log_consumption
  const targetFacilityId = ctx.permissions.isFacilityScoped
    ? ctx.profile.facility_id
    : input.facility_id;

  if (!targetFacilityId) {
    return NextResponse.json({ error: 'Facility required' }, { status: 400 });
  }

  const today = new Date().toISOString().slice(0, 10);
  const { data: existingLog } = await admin
    .from('consumption_logs')
    .select('*')
    .eq('facility_id', targetFacilityId)
    .eq('medicine_id', input.medicine_id)
    .eq('date', today)
    .maybeSingle();

  if (existingLog) {
    await admin
      .from('consumption_logs')
      .update({ units_consumed: existingLog.units_consumed + input.units_consumed })
      .eq('id', existingLog.id);
  } else {
    await admin.from('consumption_logs').insert({
      facility_id: targetFacilityId,
      medicine_id: input.medicine_id,
      date: today,
      units_consumed: input.units_consumed,
    });
  }

  // FEFO deduct from earliest expiring batch
  const { data: fefoBatches } = await admin
    .from('inventory_batches')
    .select('*')
    .eq('facility_id', targetFacilityId)
    .eq('medicine_id', input.medicine_id)
    .gt('quantity', 0)
    .order('expiry_date', { ascending: true })
    .limit(1);

  const fefoBatch = fefoBatches?.[0];
  if (fefoBatch) {
    await admin
      .from('inventory_batches')
      .update({
        quantity: Math.max(0, fefoBatch.quantity - input.units_consumed),
        updated_at: new Date().toISOString(),
      })
      .eq('id', fefoBatch.id);
  }

  await admin.from('audit_logs').insert({
    actor_id: ctx.userId,
    actor_role: ctx.permissions.primaryRole,
    action: 'LOG_DISPENSING',
    entity_type: 'consumption_log',
    entity_id: targetFacilityId,
    metadata: {
      medicine_id: input.medicine_id,
      units_dispensed: input.units_consumed,
      date: today,
    },
  });

  return NextResponse.json({ ok: true });
}
