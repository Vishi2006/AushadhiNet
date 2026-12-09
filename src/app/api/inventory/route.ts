import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, parseJsonBody } from '@/lib/api/http';
import { checkDemoWriteRateLimit } from '@/lib/api/rateLimit';
import { requirePermission } from '@/lib/auth/serverAuth';
import { dispatchCriticalAlerts } from '@/lib/notify';
import { createAdminClient } from '@/lib/supabase/admin';

const addBatchSchema = z
  .object({
    action: z.literal('add_batch'),
    facility_id: z.string().uuid(),
    medicine_id: z.string().uuid(),
    batch_number: z.string().trim().min(2).max(64),
    quantity: z.number().int().positive().max(10_000_000),
    expiry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();

const updateBatchSchema = z
  .object({
    action: z.literal('update_batch'),
    batch_id: z.string().uuid(),
    quantity: z.number().int().min(0).max(10_000_000),
  })
  .strict();

const logConsumptionSchema = z
  .object({
    action: z.literal('log_consumption'),
    facility_id: z.string().uuid(),
    medicine_id: z.string().uuid(),
    units_consumed: z.number().int().positive().max(1_000_000),
  })
  .strict();

const inventorySchema = z.discriminatedUnion('action', [
  addBatchSchema,
  updateBatchSchema,
  logConsumptionSchema,
]);

export async function POST(request: Request) {
  const auth = await requirePermission(
    'canManageInventory',
    'Forbidden: Inventory management role required'
  );
  if (!auth.ok) return auth.response;
  if (auth.ctx.isDemo) {
    const limited = checkDemoWriteRateLimit(auth.ctx.userId, 'demo_inventory');
    if (limited) return limited;
  }

  const parsed = await parseJsonBody(request, inventorySchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { ctx } = auth;
    const admin = createAdminClient();
    const input = parsed.data;

    if (input.action === 'add_batch') {
      if (
        ctx.permissions.isFacilityScoped &&
        ctx.profile.facility_id !== input.facility_id
      ) {
        return NextResponse.json(
          { error: 'Forbidden: Facility isolation policy violation' },
          { status: 403 }
        );
      }

      const targetFacilityId = ctx.permissions.isFacilityScoped
        ? ctx.profile.facility_id
        : input.facility_id;

      if (!targetFacilityId) {
        return NextResponse.json(
          { error: 'Facility assignment required' },
          { status: 400 }
        );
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
        .select(
          'id, facility_id, medicine_id, batch_number, quantity, expiry_date, updated_at'
        )
        .single();

      if (error || !batch) {
        return NextResponse.json(
          { error: 'Failed to save inventory batch' },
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

      revalidateTag('dashboard-data', { expire: 0 });
      return NextResponse.json({ ok: true, batch });
    }

    if (input.action === 'update_batch') {
      const { data: existing } = await admin
        .from('inventory_batches')
        .select('id, facility_id, quantity')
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
        .select(
          'id, facility_id, medicine_id, batch_number, quantity, expiry_date, updated_at'
        )
        .single();

      if (error || !updated) {
        return NextResponse.json(
          { error: 'Failed to update inventory batch' },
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

      revalidateTag('dashboard-data', { expire: 0 });
      return NextResponse.json({ ok: true, batch: updated });
    }

    // log_consumption
    if (
      ctx.permissions.isFacilityScoped &&
      ctx.profile.facility_id !== input.facility_id
    ) {
      return NextResponse.json(
        { error: 'Forbidden: Facility isolation policy violation' },
        { status: 403 }
      );
    }

    const targetFacilityId = ctx.permissions.isFacilityScoped
      ? ctx.profile.facility_id
      : input.facility_id;

    if (!targetFacilityId) {
      return NextResponse.json(
        { error: 'Facility assignment required' },
        { status: 400 }
      );
    }

    const today = new Date().toISOString().slice(0, 10);
    const { data: existingLog } = await admin
      .from('consumption_logs')
      .select('id, units_consumed')
      .eq('facility_id', targetFacilityId)
      .eq('medicine_id', input.medicine_id)
      .eq('date', today)
      .maybeSingle();

    if (existingLog) {
      await admin
        .from('consumption_logs')
        .update({
          units_consumed: existingLog.units_consumed + input.units_consumed,
        })
        .eq('id', existingLog.id);
    } else {
      await admin.from('consumption_logs').insert({
        facility_id: targetFacilityId,
        medicine_id: input.medicine_id,
        date: today,
        units_consumed: input.units_consumed,
      });
    }

    const { data: fefoBatches } = await admin
      .from('inventory_batches')
      .select('id, quantity')
      .eq('facility_id', targetFacilityId)
      .eq('medicine_id', input.medicine_id)
      .gt('quantity', 0)
      .order('expiry_date', { ascending: true })
      .limit(1);

    const fefoBatch = fefoBatches?.[0];
    if (fefoBatch) {
      const nextQty = Math.max(0, fefoBatch.quantity - input.units_consumed);
      await admin
        .from('inventory_batches')
        .update({
          quantity: nextQty,
          updated_at: new Date().toISOString(),
        })
        .eq('id', fefoBatch.id);

      if (nextQty <= 20) {
        void dispatchCriticalAlerts([
          {
            type: 'CRITICAL_STOCKOUT',
            facilityId: targetFacilityId,
            facilityName: targetFacilityId,
            medicineName: input.medicine_id,
            severity: 'critical',
            message: `Remaining batch quantity dropped to ${nextQty} units after dispensing.`,
          },
        ]).catch(() => undefined);
      }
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

    revalidateTag('dashboard-data', { expire: 0 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'Inventory operation failed');
  }
}
