import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, parseJsonBody } from '@/lib/api/http';
import { requirePermission } from '@/lib/auth/serverAuth';
import { createAdminClient } from '@/lib/supabase/admin';

const markReadSchema = z
  .object({
    id: z.string().uuid().optional(),
    markAll: z.boolean().optional(),
  })
  .strict();

export async function PATCH(request: Request) {
  const auth = await requirePermission();
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, markReadSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { ctx } = auth;
    const admin = createAdminClient();

    if (parsed.data.markAll) {
      let query = admin
        .from('notifications')
        .update({ is_read: true })
        .eq('is_read', false);

      if (ctx.permissions.isFacilityScoped) {
        if (!ctx.profile.facility_id) {
          query = query.is('facility_id', null);
        } else {
          query = query.or(
            `facility_id.eq.${ctx.profile.facility_id},facility_id.is.null`
          );
        }
      }

      await query;
    } else if (parsed.data.id) {
      const { data: notif } = await admin
        .from('notifications')
        .select('id, facility_id')
        .eq('id', parsed.data.id)
        .maybeSingle();

      if (!notif) {
        return NextResponse.json(
          { error: 'Notification not found' },
          { status: 404 }
        );
      }

      if (
        ctx.permissions.isFacilityScoped &&
        notif.facility_id !== null &&
        notif.facility_id !== ctx.profile.facility_id
      ) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }

      await admin
        .from('notifications')
        .update({ is_read: true })
        .eq('id', parsed.data.id);
    }

    revalidateTag('dashboard-data', { expire: 0 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleApiError(err, 'Failed to update notifications');
  }
}
