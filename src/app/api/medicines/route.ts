import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';
import { createAdminClient } from '@/lib/supabase/admin';

const medicineSchema = z.object({
  name: z.string().min(2),
  category: z.string().min(2),
  requires_cold_chain: z.boolean(),
  unit_cost_inr: z.number().nonnegative(),
  supplier_lead_time_days: z.number().int().positive(),
});

export async function POST(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ctx.permissions.canManageCatalogue) {
    return NextResponse.json(
      { error: 'Forbidden: Catalogue management requires Super Admin or Procurement Officer' },
      { status: 403 }
    );
  }

  const body = await request.json();
  const parsed = medicineSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid medicine payload', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  const { data: medicine, error } = await admin
    .from('medicines')
    .upsert(parsed.data, { onConflict: 'name' })
    .select('*')
    .single();

  if (error || !medicine) {
    return NextResponse.json(
      { error: error?.message ?? 'Failed to save medicine' },
      { status: 500 }
    );
  }

  await admin.from('audit_logs').insert({
    actor_id: ctx.userId,
    actor_role: ctx.permissions.primaryRole,
    action: 'UPSERT_MEDICINE_CATALOGUE',
    entity_type: 'medicine',
    entity_id: medicine.id,
    metadata: parsed.data,
  });

  return NextResponse.json({ ok: true, medicine });
}
