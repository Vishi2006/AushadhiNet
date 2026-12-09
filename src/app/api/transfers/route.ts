import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildDeterministicExplainFallback } from '@/lib/ai/explainFallback';
import { handleApiError, parseJsonBody } from '@/lib/api/http';
import { requirePermission } from '@/lib/auth/serverAuth';
import { ENGINE_CONFIG } from '@/lib/engine/config';
import { diffDays } from '@/lib/engine/expiry';
import { computeWeightedBurnRate } from '@/lib/engine/forecast';
import { buildTransferProposalMetrics } from '@/lib/engine/transferMetrics';
import { isValidTransferTransition } from '@/lib/engine/transfers';
import type { AIBrief, ConsumptionLog, TransferStatus } from '@/lib/engine/types';
import { createAdminClient } from '@/lib/supabase/admin';

const createTransferSchema = z
  .object({
    donor_facility_id: z.string().uuid(),
    recipient_facility_id: z.string().uuid(),
    medicine_id: z.string().uuid(),
    batch_id: z.string().uuid(),
    quantity: z.number().int().positive().max(10_000_000),
    status: z.enum(['proposed', 'pending_approval']).default('pending_approval'),
    notes: z.string().max(1000).optional(),
  })
  .strict();

const patchTransferSchema = z
  .object({
    id: z.string().uuid(),
    status: z.enum([
      'pending_approval',
      'approved',
      'rejected',
      'in_transit',
      'completed',
      'cancelled',
    ]),
    notes: z.string().max(1000).optional(),
  })
  .strict();

export async function POST(request: Request) {
  const auth = await requirePermission();
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, createTransferSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { ctx } = auth;
    const input = parsed.data;

    if (input.donor_facility_id === input.recipient_facility_id) {
      return NextResponse.json(
        { error: 'Donor and recipient facilities must differ' },
        { status: 400 }
      );
    }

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

    const thirtyDaysAgoIso = new Date(Date.now() - 30 * 86_400_000)
      .toISOString()
      .slice(0, 10);

    const [
      { data: batch },
      { data: medicine },
      { data: facilities },
      { data: donorBatches },
      { data: donorLogs },
      { data: recipientBatches },
      { data: recipientLogs },
      { data: duplicate },
    ] = await Promise.all([
      admin
        .from('inventory_batches')
        .select('id, facility_id, medicine_id, batch_number, quantity, expiry_date')
        .eq('id', input.batch_id)
        .maybeSingle(),
      admin
        .from('medicines')
        .select('id, name, requires_cold_chain, unit_cost_inr')
        .eq('id', input.medicine_id)
        .maybeSingle(),
      admin
        .from('facilities')
        .select('id, hfr_code, name, lat, lng, has_cold_chain')
        .in('id', [input.donor_facility_id, input.recipient_facility_id]),
      admin
        .from('inventory_batches')
        .select('quantity')
        .eq('facility_id', input.donor_facility_id)
        .eq('medicine_id', input.medicine_id)
        .gt('quantity', 0),
      admin
        .from('consumption_logs')
        .select('id, facility_id, medicine_id, date, units_consumed')
        .eq('facility_id', input.donor_facility_id)
        .eq('medicine_id', input.medicine_id)
        .gte('date', thirtyDaysAgoIso),
      admin
        .from('inventory_batches')
        .select('quantity')
        .eq('facility_id', input.recipient_facility_id)
        .eq('medicine_id', input.medicine_id)
        .gt('quantity', 0),
      admin
        .from('consumption_logs')
        .select('id, facility_id, medicine_id, date, units_consumed')
        .eq('facility_id', input.recipient_facility_id)
        .eq('medicine_id', input.medicine_id)
        .gte('date', thirtyDaysAgoIso),
      admin
        .from('transfer_orders')
        .select('id')
        .eq('donor_facility_id', input.donor_facility_id)
        .eq('recipient_facility_id', input.recipient_facility_id)
        .eq('batch_id', input.batch_id)
        .in('status', ['proposed', 'pending_approval', 'approved', 'in_transit'])
        .maybeSingle(),
    ]);

    if (duplicate) {
      return NextResponse.json(
        {
          error:
            'An active transfer order already exists for this batch and route',
        },
        { status: 409 }
      );
    }

    if (
      !batch ||
      batch.facility_id !== input.donor_facility_id ||
      batch.medicine_id !== input.medicine_id
    ) {
      return NextResponse.json(
        { error: 'Batch does not belong to the specified donor facility and medicine' },
        { status: 400 }
      );
    }

    if (input.quantity > batch.quantity) {
      return NextResponse.json(
        { error: 'Requested quantity exceeds available batch stock' },
        { status: 400 }
      );
    }

    if (diffDays(new Date(), batch.expiry_date) <= 0) {
      return NextResponse.json(
        { error: 'Cannot transfer an expired batch' },
        { status: 400 }
      );
    }

    if (!medicine) {
      return NextResponse.json({ error: 'Medicine not found' }, { status: 400 });
    }

    const donorFac = (facilities ?? []).find((f) => f.id === input.donor_facility_id);
    const recipientFac = (facilities ?? []).find(
      (f) => f.id === input.recipient_facility_id
    );
    if (!donorFac || !recipientFac) {
      return NextResponse.json({ error: 'Facility not found' }, { status: 400 });
    }

    if (
      medicine.requires_cold_chain &&
      (!donorFac.has_cold_chain || !recipientFac.has_cold_chain)
    ) {
      return NextResponse.json(
        { error: 'Cold-chain compatibility required at both donor and recipient' },
        { status: 400 }
      );
    }

    const donorTotalStock = (donorBatches ?? []).reduce(
      (sum, b) => sum + b.quantity,
      0
    );
    const donorBurnRate = computeWeightedBurnRate(
      (donorLogs as ConsumptionLog[] | null) ?? []
    );
    const donorSafetyFloor = Math.ceil(
      donorBurnRate * ENGINE_CONFIG.DONOR_SAFETY_FLOOR_DAYS
    );
    if (donorTotalStock - input.quantity < donorSafetyFloor) {
      return NextResponse.json(
        { error: 'Transfer would breach donor 14-day safety stock floor' },
        { status: 400 }
      );
    }

    const serverRupeesSaved = Number(
      (input.quantity * Number(medicine.unit_cost_inr)).toFixed(2)
    );

    const daysUntilExpiry = Math.max(0, diffDays(new Date(), batch.expiry_date));
    const recipientTotalStock = (recipientBatches ?? []).reduce(
      (sum, b) => sum + b.quantity,
      0
    );
    const recipientBurnRate = computeWeightedBurnRate(
      (recipientLogs as ConsumptionLog[] | null) ?? []
    );
    const metrics = buildTransferProposalMetrics({
      donorTotalStock,
      donorBurnRate,
      recipientTotalStock,
      recipientBurnRate,
      quantity: input.quantity,
      donorLat: donorFac.lat,
      donorLng: donorFac.lng,
      recipientLat: recipientFac.lat,
      recipientLng: recipientFac.lng,
      donorHfrCode: donorFac.hfr_code,
      recipientHfrCode: recipientFac.hfr_code,
    });

    const donorLabel = metrics.donorHfrCode
      ? `${donorFac.name ?? 'Donor Facility'} (${metrics.donorHfrCode})`
      : donorFac.name ?? 'Donor Facility';
    const recipientLabel = metrics.recipientHfrCode
      ? `${recipientFac.name ?? 'Recipient Facility'} (${metrics.recipientHfrCode})`
      : recipientFac.name ?? 'Recipient Facility';
    const distClause =
      metrics.distanceKm !== null
        ? `${metrics.distanceKm} km away`
        : 'distance unavailable';
    const donorDaysClause =
      metrics.donorDaysRemainingAfter !== null
        ? `retains ${metrics.donorDaysRemainingAfter} days of stock after releasing ${input.quantity} units`
        : `releases ${input.quantity} units (no recent donor consumption recorded)`;
    const recipientImpactClause =
      metrics.stockoutDaysPrevented !== null && metrics.recipientDaysAfter !== null
        ? `Extends recipient coverage by +${metrics.stockoutDaysPrevented} days (to ${metrics.recipientDaysAfter} days total).`
        : `Transfers ${input.quantity} units (no recent recipient consumption recorded).`;

    const serverAiBrief: AIBrief =
      metrics.distanceKm !== null &&
      metrics.donorDaysRemainingAfter !== null &&
      metrics.recipientDaysAfter !== null &&
      metrics.stockoutDaysPrevented !== null &&
      metrics.donorHfrCode !== null &&
      metrics.recipientHfrCode !== null
        ? buildDeterministicExplainFallback({
            proposal: {
              donorFacilityName: donorFac.name ?? 'Donor Facility',
              donorHfrCode: metrics.donorHfrCode,
              recipientFacilityName: recipientFac.name ?? 'Recipient Facility',
              recipientHfrCode: metrics.recipientHfrCode,
              medicineName: medicine.name ?? 'Essential Medicine',
              batchNumber: batch.batch_number ?? batch.id,
              batchExpiryDate: batch.expiry_date,
              daysUntilExpiry,
              isExpiringBatch: daysUntilExpiry <= 30,
              quantity: input.quantity,
              unitCostInr: Number(medicine.unit_cost_inr),
              rupeesSaved: serverRupeesSaved,
              distanceKm: metrics.distanceKm,
              stockoutDaysPrevented: metrics.stockoutDaysPrevented,
              donorDaysRemainingAfter: metrics.donorDaysRemainingAfter,
              recipientDaysAfter: metrics.recipientDaysAfter,
            },
            recipientDaysBefore: metrics.recipientDaysBefore ?? undefined,
            recipientDailyBurnRate: metrics.recipientDailyBurnRate ?? undefined,
          })
        : {
            rootCause: `${recipientLabel} requires ${medicine.name ?? 'Essential Medicine'} (${metrics.recipientDailyBurnRate !== null ? `burn rate ${metrics.recipientDailyBurnRate} units/day` : 'no recent consumption recorded'}).`,
            whyThisDonor: `${donorLabel} (${distClause}) ${donorDaysClause} from batch ${batch.batch_number ?? batch.id} (exp. ${batch.expiry_date}).`,
            riskIfDelayed: `Delaying this transfer risks an imminent stockout at ${recipientFac.name ?? 'Recipient Facility'} and potential wastage of ₹${Math.round(serverRupeesSaved).toLocaleString('en-IN')}.`,
            formalTransferOrderText: `GOVERNMENT OF RAJASTHAN — DISTRICT HEALTH SUPPLY ORDER\nOrder Ref: TRF-${batch.batch_number ?? batch.id}\nFrom: ${donorLabel}\nTo: ${recipientLabel}\nItem: ${medicine.name ?? 'Essential Medicine'} | Batch: ${batch.batch_number ?? batch.id} (Exp: ${batch.expiry_date})\nQuantity: ${input.quantity} units | Est. Value Preserved: ₹${Math.round(serverRupeesSaved).toLocaleString('en-IN')}\nImpact: ${recipientImpactClause}`,
            source: 'fallback',
            generatedBy: 'fallback',
          };

    const { data: order, error } = await admin
      .from('transfer_orders')
      .insert({
        donor_facility_id: input.donor_facility_id,
        recipient_facility_id: input.recipient_facility_id,
        medicine_id: input.medicine_id,
        batch_id: input.batch_id,
        quantity: input.quantity,
        status: input.status,
        rupees_saved: serverRupeesSaved,
        ai_brief: serverAiBrief,
        notes: input.notes ?? null,
        created_by: ctx.userId,
      })
      .select(
        'id, donor_facility_id, recipient_facility_id, medicine_id, batch_id, quantity, status, rupees_saved, ai_brief, notes, created_by, approved_by, created_at, updated_at'
      )
      .single();

    if (error || !order) {
      return NextResponse.json(
        { error: 'Failed to create transfer order' },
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
        rupees_saved: serverRupeesSaved,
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

    revalidateTag('dashboard-data', { expire: 0 });
    return NextResponse.json({ ok: true, order });
  } catch (err) {
    return handleApiError(err, 'Failed to create transfer order', '/api/transfers');
  }
}

export async function PATCH(request: Request) {
  const auth = await requirePermission();
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, patchTransferSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { ctx } = auth;
    const { id, status, notes } = parsed.data;
    const admin = createAdminClient();

    const { data: existing, error: fetchErr } = await admin
      .from('transfer_orders')
      .select(
        'id, donor_facility_id, recipient_facility_id, medicine_id, batch_id, quantity, status, created_by'
      )
      .eq('id', id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json(
        { error: 'Transfer order not found' },
        { status: 404 }
      );
    }

    if (!isValidTransferTransition(existing.status as TransferStatus, status)) {
      return NextResponse.json(
        { error: 'Invalid transfer state transition' },
        { status: 400 }
      );
    }

    const needsApprovalRole = status === 'approved' || status === 'rejected';
    if (needsApprovalRole && !ctx.permissions.canApproveTransfers) {
      return NextResponse.json(
        {
          error:
            'Forbidden: Only Network Coordinator, Hospital Admin, or Super Admin can approve/reject transfers',
        },
        { status: 403 }
      );
    }

    if (needsApprovalRole && existing.created_by === ctx.userId) {
      return NextResponse.json(
        { error: 'Forbidden: Transfer creator cannot approve or reject their own order' },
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

    if (status === 'completed') {
      if (
        !ctx.permissions.canApproveTransfers &&
        !ctx.permissions.canManageInventory
      ) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      const { error: rpcErr } = await admin.rpc('complete_transfer_order', {
        p_transfer_id: id,
        p_actor_id: ctx.userId,
        p_actor_role: ctx.permissions.primaryRole,
      });

      if (rpcErr) {
        return NextResponse.json(
          { error: 'Unable to complete transfer order' },
          { status: 409 }
        );
      }

      const { data: completedOrder } = await admin
        .from('transfer_orders')
        .select(
          'id, donor_facility_id, recipient_facility_id, medicine_id, batch_id, quantity, status, rupees_saved, ai_brief, notes, created_by, approved_by, created_at, updated_at'
        )
        .eq('id', id)
        .single();

      revalidateTag('dashboard-data', { expire: 0 });
      return NextResponse.json({ ok: true, order: completedOrder });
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
      .select(
        'id, donor_facility_id, recipient_facility_id, medicine_id, batch_id, quantity, status, rupees_saved, ai_brief, notes, created_by, approved_by, created_at, updated_at'
      )
      .single();

    if (updateErr || !updated) {
      return NextResponse.json(
        { error: 'Failed to update transfer order' },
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

    revalidateTag('dashboard-data', { expire: 0 });
    return NextResponse.json({ ok: true, order: updated });
  } catch (err) {
    return handleApiError(err, 'Failed to update transfer order', '/api/transfers');
  }
}
