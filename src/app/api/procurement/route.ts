import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, parseJsonBody } from '@/lib/api/http';
import { checkDemoWriteRateLimit } from '@/lib/api/rateLimit';
import { requirePermission } from '@/lib/auth/serverAuth';
import { createAdminClient } from '@/lib/supabase/admin';

const createPoSchema = z
  .object({
    medicine_id: z.string().uuid(),
    facility_id: z.string().uuid().nullable().optional(),
    supplier_name: z
      .string()
      .trim()
      .min(2)
      .max(120)
      .default('State Medical Supplies Corp.'),
    quantity: z.number().int().positive().max(10_000_000),
    estimated_cost_inr: z.number().nonnegative().max(1_000_000_000),
    lead_time_days: z.number().int().positive().max(365).default(5),
    status: z.enum(['draft', 'pending_approval']).default('pending_approval'),
    notes: z.string().max(1000).optional(),
  })
  .strict();

const patchPoSchema = z
  .object({
    id: z.string().uuid(),
    status: z.enum([
      'pending_approval',
      'approved',
      'ordered',
      'in_transit',
      'received',
      'cancelled',
    ]),
    notes: z.string().max(1000).optional(),
  })
  .strict();

export async function POST(request: Request) {
  const auth = await requirePermission(
    'canManageProcurement',
    'Forbidden: Procurement permissions required'
  );
  if (!auth.ok) return auth.response;
  if (auth.ctx.isDemo) {
    const limited = checkDemoWriteRateLimit(auth.ctx.userId, 'demo_procurement');
    if (limited) return limited;
  }

  const parsed = await parseJsonBody(request, createPoSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { ctx } = auth;
    const input = parsed.data;
    const admin = createAdminClient();
    const expectedDate = new Date();
    expectedDate.setUTCDate(expectedDate.getUTCDate() + input.lead_time_days);

    const { data: po, error } = await admin
      .from('purchase_orders')
      .insert({
        medicine_id: input.medicine_id,
        facility_id: ctx.permissions.isFacilityScoped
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
      .select(
        'id, medicine_id, facility_id, supplier_name, quantity, estimated_cost_inr, lead_time_days, status, notes, expected_delivery_date, created_at, updated_at'
      )
      .single();

    if (error || !po) {
      return NextResponse.json(
        { error: 'Failed to create purchase order' },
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

    revalidateTag('dashboard-data', { expire: 0 });
    return NextResponse.json({ ok: true, purchaseOrder: po });
  } catch (err) {
    return handleApiError(err, 'Failed to create purchase order');
  }
}

export async function PATCH(request: Request) {
  const auth = await requirePermission(
    (p) => p.canManageProcurement || p.canApproveTransfers,
    'Forbidden'
  );
  if (!auth.ok) return auth.response;
  if (auth.ctx.isDemo) {
    const limited = checkDemoWriteRateLimit(auth.ctx.userId, 'demo_procurement');
    if (limited) return limited;
  }

  const parsed = await parseJsonBody(request, patchPoSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { ctx } = auth;
    const { id, status, notes } = parsed.data;
    const admin = createAdminClient();

    const { data: existing } = await admin
      .from('purchase_orders')
      .select('id, facility_id, medicine_id, quantity, status')
      .eq('id', id)
      .single();

    if (!existing) {
      return NextResponse.json(
        { error: 'Purchase order not found' },
        { status: 404 }
      );
    }

    if (
      ctx.permissions.isFacilityScoped &&
      existing.facility_id !== ctx.profile.facility_id
    ) {
      return NextResponse.json(
        { error: 'Forbidden: Facility isolation policy violation' },
        { status: 403 }
      );
    }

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
      .select(
        'id, medicine_id, facility_id, supplier_name, quantity, estimated_cost_inr, lead_time_days, status, notes, expected_delivery_date, created_at, updated_at'
      )
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: 'Failed to update purchase order' },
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

    revalidateTag('dashboard-data', { expire: 0 });
    return NextResponse.json({ ok: true, purchaseOrder: updated });
  } catch (err) {
    return handleApiError(err, 'Failed to update purchase order');
  }
}
