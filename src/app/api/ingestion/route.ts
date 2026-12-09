import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  CSV_MAX_BODY_BYTES,
  handleApiError,
  parseJsonBody,
} from '@/lib/api/http';
import { checkDemoWriteRateLimit } from '@/lib/api/rateLimit';
import { requirePermission } from '@/lib/auth/serverAuth';
import {
  parseIngestionCsv,
  type CsvRowError,
  type ValidBatchCsvRow,
  type ValidConsumptionCsvRow,
} from '@/lib/ingestion/csv';
import { createAdminClient } from '@/lib/supabase/admin';

const ingestionRequestSchema = z
  .object({
    kind: z.enum(['inventory_batches', 'consumption_logs']),
    csv: z.string().min(1).max(1_500_000),
  })
  .strict();

export async function POST(request: Request) {
  const auth = await requirePermission(
    (p) => p.isSuperAdmin || p.roles.includes('pharmacist'),
    'Forbidden: Super Admin or Pharmacist role required for CSV ingestion'
  );
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(
    request,
    ingestionRequestSchema,
    CSV_MAX_BODY_BYTES
  );
  if (!parsed.ok) return parsed.response;

  try {
    const { ctx } = auth;
    if (ctx.isDemo) {
      const limited = checkDemoWriteRateLimit(ctx.userId, 'demo_ingestion');
      if (limited) return limited;
    }
    const { kind, csv } = parsed.data;
    const admin = createAdminClient();

    const [{ data: facilities }, { data: medicines }] = await Promise.all([
      admin.from('facilities').select('id, hfr_code'),
      admin.from('medicines').select('id, name'),
    ]);

    const facilityByCode = new Map(
      (facilities ?? []).map((f) => [f.hfr_code.toUpperCase(), f.id])
    );
    const medicineByName = new Map(
      (medicines ?? []).map((m) => [m.name.toLowerCase(), m.id])
    );

    const csvResult = parseIngestionCsv(kind, csv);
    if (ctx.isDemo && csvResult.rows.length > 200) {
      return NextResponse.json(
        { error: 'Demo CSV uploads are capped at 200 rows per request' },
        { status: 400 }
      );
    }
    const errors: CsvRowError[] = [...csvResult.errors];
    let insertedCount = 0;

    if (kind === 'inventory_batches') {
      const validUpserts: Array<{
        facility_id: string;
        medicine_id: string;
        batch_number: string;
        quantity: number;
        expiry_date: string;
        updated_at: string;
      }> = [];

      for (const item of csvResult.rows) {
        const row = item.data as ValidBatchCsvRow;
        const facilityId = facilityByCode.get(row.facility_code.toUpperCase());
        const medicineId = medicineByName.get(row.medicine_name.toLowerCase());

        if (!facilityId) {
          errors.push({
            row: item.rowNumber,
            message: `Unknown facility_code: ${row.facility_code}`,
          });
          continue;
        }
        if (
          ctx.permissions.isFacilityScoped &&
          facilityId !== ctx.profile.facility_id
        ) {
          errors.push({
            row: item.rowNumber,
            message: 'Forbidden: facility_code outside your assigned facility',
          });
          continue;
        }
        if (!medicineId) {
          errors.push({
            row: item.rowNumber,
            message: `Unknown medicine_name: ${row.medicine_name}`,
          });
          continue;
        }

        validUpserts.push({
          facility_id: facilityId,
          medicine_id: medicineId,
          batch_number: row.batch_number.toUpperCase(),
          quantity: row.quantity,
          expiry_date: row.expiry_date,
          updated_at: new Date().toISOString(),
        });
      }

      if (validUpserts.length > 0) {
        const { error: upsertErr } = await admin
          .from('inventory_batches')
          .upsert(validUpserts, {
            onConflict: 'facility_id,medicine_id,batch_number',
          });

        if (upsertErr) {
          return NextResponse.json(
            { error: 'Failed to ingest inventory batches' },
            { status: 500 }
          );
        }
        insertedCount = validUpserts.length;
      }
    } else {
      const validLogs: Array<{
        facility_id: string;
        medicine_id: string;
        date: string;
        units_consumed: number;
      }> = [];

      for (const item of csvResult.rows) {
        const row = item.data as ValidConsumptionCsvRow;
        const facilityId = facilityByCode.get(row.facility_code.toUpperCase());
        const medicineId = medicineByName.get(row.medicine_name.toLowerCase());

        if (!facilityId) {
          errors.push({
            row: item.rowNumber,
            message: `Unknown facility_code: ${row.facility_code}`,
          });
          continue;
        }
        if (
          ctx.permissions.isFacilityScoped &&
          facilityId !== ctx.profile.facility_id
        ) {
          errors.push({
            row: item.rowNumber,
            message: 'Forbidden: facility_code outside your assigned facility',
          });
          continue;
        }
        if (!medicineId) {
          errors.push({
            row: item.rowNumber,
            message: `Unknown medicine_name: ${row.medicine_name}`,
          });
          continue;
        }

        validLogs.push({
          facility_id: facilityId,
          medicine_id: medicineId,
          date: row.date,
          units_consumed: row.units_consumed,
        });
      }

      if (validLogs.length > 0) {
        const { error: insertErr } = await admin
          .from('consumption_logs')
          .upsert(validLogs, {
            onConflict: 'facility_id,medicine_id,date',
          });

        if (insertErr) {
          return NextResponse.json(
            { error: 'Failed to ingest consumption logs' },
            { status: 500 }
          );
        }
        insertedCount = validLogs.length;
      }
    }

    await admin.from('audit_logs').insert({
      actor_id: ctx.userId,
      actor_role: ctx.permissions.primaryRole,
      action: 'CSV_DATA_INGESTION',
      entity_type: kind,
      entity_id: ctx.profile.facility_id ?? 'network',
      metadata: {
        kind,
        insertedCount,
        errorCount: errors.length,
      },
    });

    revalidateTag('dashboard-data', { expire: 0 });
    return NextResponse.json({
      ok: true,
      insertedCount,
      errorCount: errors.length,
      errors,
    });
  } catch (err) {
    return handleApiError(err, 'CSV ingestion failed');
  }
}
