import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAuthenticatedContext } from '@/lib/auth/serverAuth';
import { createAdminClient } from '@/lib/supabase/admin';

const updateUserSchema = z.object({
  user_id: z.string().uuid(),
  roles: z
    .array(
      z.enum([
        'super_admin',
        'hospital_admin',
        'pharmacist',
        'procurement_officer',
        'network_coordinator',
      ])
    )
    .min(1),
  facility_id: z.string().uuid().nullable(),
});

export async function GET() {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ctx.permissions.canManageUsers) {
    return NextResponse.json(
      { error: 'Forbidden: Super Admin access required' },
      { status: 403 }
    );
  }

  const admin = createAdminClient();
  const { data: users, error } = await admin
    .from('profiles')
    .select('*')
    .order('email');

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ users: users ?? [] });
}

export async function PATCH(request: Request) {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!ctx.permissions.canManageUsers) {
    return NextResponse.json(
      { error: 'Forbidden: Super Admin access required' },
      { status: 403 }
    );
  }

  const body = await request.json();
  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid user role update', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { user_id, roles, facility_id } = parsed.data;
  const admin = createAdminClient();

  const { data: updated, error } = await admin
    .from('profiles')
    .update({
      role: roles[0],
      roles,
      facility_id,
    })
    .eq('id', user_id)
    .select('*')
    .single();

  if (error || !updated) {
    return NextResponse.json(
      { error: error?.message ?? 'Failed to update user permissions' },
      { status: 500 }
    );
  }

  await admin.from('audit_logs').insert({
    actor_id: ctx.userId,
    actor_role: ctx.permissions.primaryRole,
    action: 'UPDATE_USER_RBAC',
    entity_type: 'profile',
    entity_id: user_id,
    metadata: { roles, facility_id },
  });

  return NextResponse.json({ ok: true, user: updated });
}
