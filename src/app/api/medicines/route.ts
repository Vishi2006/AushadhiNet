import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, parseJsonBody } from '@/lib/api/http';
import { requirePermission } from '@/lib/auth/serverAuth';
import { createAdminClient } from '@/lib/supabase/admin';

const medicineSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    category: z.string().trim().min(2).max(80),
    requires_cold_chain: z.boolean(),
    unit_cost_inr: z.number().nonnegative().max(1_000_000),
    supplier_lead_time_days: z.number().int().positive().max(365),
  })
  .strict();

export async function POST(request: Request) {
  const auth = await requirePermission(
    'canManageCatalogue',
    'Forbidden: Catalogue management requires Super Admin or Procurement Officer',
    { disallowDemo: true }
  );
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, medicineSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const admin = createAdminClient();
    const { data: medicine, error } = await admin
      .from('medicines')
      .upsert(parsed.data, { onConflict: 'name' })
      .select(
        'id, name, category, requires_cold_chain, unit_cost_inr, supplier_lead_time_days'
      )
      .single();

    if (error || !medicine) {
      return NextResponse.json(
        { error: 'Failed to save medicine' },
        { status: 500 }
      );
    }

    await admin.from('audit_logs').insert({
      actor_id: auth.ctx.userId,
      actor_role: auth.ctx.permissions.primaryRole,
      action: 'UPSERT_MEDICINE_CATALOGUE',
      entity_type: 'medicine',
      entity_id: medicine.id,
      metadata: parsed.data,
    });

    revalidateTag('dashboard-data', { expire: 0 });
    return NextResponse.json({ ok: true, medicine });
  } catch (err) {
    return handleApiError(err, 'Failed to save medicine');
  }
}
