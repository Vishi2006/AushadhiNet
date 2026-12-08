import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';
import { createAdminClient } from '@/lib/supabase/admin';

const markReadSchema = z.object({
  id: z.string().uuid().optional(),
  markAll: z.boolean().optional(),
});

export async function PATCH(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const parsed = markReadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const admin = createAdminClient();
  if (parsed.data.markAll) {
    await admin
      .from('notifications')
      .update({ is_read: true })
      .eq('is_read', false);
  } else if (parsed.data.id) {
    await admin
      .from('notifications')
      .update({ is_read: true })
      .eq('id', parsed.data.id);
  }

  return NextResponse.json({ ok: true });
}
