import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, parseJsonBody } from '@/lib/api/http';
import { checkDemoWriteRateLimit } from '@/lib/api/rateLimit';
import { requirePermission } from '@/lib/auth/serverAuth';
import { createAdminClient } from '@/lib/supabase/admin';

const createFacilitySchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    hfr_code: z.string().trim().min(3).max(40),
    type: z.enum([
      'district_hospital',
      'chc',
      'phc',
      'warehouse',
      'jan_aushadhi',
      'local_pharmacy',
    ]),
    has_cold_chain: z.boolean(),
    load_sample_inventory: z.boolean().default(true),
  })
  .strict();

export async function POST(request: Request) {
  const auth = await requirePermission(
    'canManageFacilities',
    'Forbidden: Super Admin access required to register facilities'
  );
  if (!auth.ok) return auth.response;
  if (auth.ctx.isDemo) {
    const limited = checkDemoWriteRateLimit(auth.ctx.userId, 'demo_facilities');
    if (limited) return limited;
  }

  const parsed = await parseJsonBody(request, createFacilitySchema);
  if (!parsed.ok) return parsed.response;

  try {
    const input = parsed.data;
    const admin = createAdminClient();
    const lat = Number((26.85 + Math.random() * 0.18).toFixed(4));
    const lng = Number((75.65 + Math.random() * 0.2).toFixed(4));
    const normalizedCode = input.hfr_code.trim().toUpperCase();

    const { data: facility, error: facErr } = await admin
      .from('facilities')
      .insert({
        name: input.name.trim(),
        hfr_code: normalizedCode,
        type: input.type,
        district: 'Jaipur',
        lat,
        lng,
        has_cold_chain: input.has_cold_chain,
      })
      .select('id, hfr_code, name, type, district, lat, lng, has_cold_chain')
      .single();

    if (facErr || !facility) {
      return NextResponse.json(
        { error: 'Failed to register facility' },
        { status: 500 }
      );
    }

    if (input.load_sample_inventory) {
      const { data: medicines } = await admin
        .from('medicines')
        .select('id, requires_cold_chain');
      const eligibleMeds = (medicines ?? []).filter(
        (m) => !m.requires_cold_chain || input.has_cold_chain
      );

      const futureDate = (days: number) => {
        const d = new Date();
        d.setUTCDate(d.getUTCDate() + days);
        return d.toISOString().slice(0, 10);
      };

      const batchRows = eligibleMeds.slice(0, 3).map((med, idx) => ({
        facility_id: facility.id,
        medicine_id: med.id,
        batch_number: `${normalizedCode.slice(-3)}-SMP-${idx + 1}`,
        quantity: idx === 0 ? 45 : 320,
        expiry_date: futureDate(idx === 1 ? 25 : 150),
      }));

      if (batchRows.length > 0) {
        await admin.from('inventory_batches').insert(batchRows);
      }

      const logRows: Array<{
        facility_id: string;
        medicine_id: string;
        date: string;
        units_consumed: number;
      }> = [];

      for (const med of eligibleMeds.slice(0, 3)) {
        for (let i = 0; i < 30; i++) {
          logRows.push({
            facility_id: facility.id,
            medicine_id: med.id,
            date: futureDate(-i),
            units_consumed: med.requires_cold_chain ? 8 : 22,
          });
        }
      }

      if (logRows.length > 0) {
        await admin.from('consumption_logs').insert(logRows);
      }
    }

    await admin.from('audit_logs').insert({
      actor_id: auth.ctx.userId,
      actor_role: auth.ctx.permissions.primaryRole,
      action: 'ONBOARD_FACILITY',
      entity_type: 'facility',
      entity_id: facility.id,
      metadata: {
        hfr_code: facility.hfr_code,
        name: facility.name,
        has_cold_chain: input.has_cold_chain,
        sample_inventory_loaded: input.load_sample_inventory,
      },
    });

    revalidateTag('dashboard-data', { expire: 0 });
    return NextResponse.json({ ok: true, facility });
  } catch (err) {
    return handleApiError(err, 'Failed to register facility');
  }
}
