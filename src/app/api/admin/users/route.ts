import { NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, parseJsonBody } from '@/lib/api/http';
import { requirePermission } from '@/lib/auth/serverAuth';
import { createAdminClient } from '@/lib/supabase/admin';

const updateUserSchema = z
  .object({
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
  })
  .strict();

export async function GET(request: Request) {
  const auth = await requirePermission(
    'canManageUsers',
    'Forbidden: Super Admin access required'
  );
  if (!auth.ok) return auth.response;

  try {
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get('page') ?? '1') || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number(url.searchParams.get('limit') ?? '50') || 50)
    );
    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const admin = createAdminClient();
    const { data: users, error, count } = await admin
      .from('profiles')
      .select('id, email, full_name, role, roles, facility_id', {
        count: 'exact',
      })
      .order('email')
      .range(from, to);

    if (error) {
      return NextResponse.json(
        { error: 'Unable to load user directory' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      users: users ?? [],
      pagination: { page, limit, total: count ?? (users?.length ?? 0) },
    });
  } catch (err) {
    return handleApiError(err, 'Unable to load user directory');
  }
}

export async function PATCH(request: Request) {
  const auth = await requirePermission(
    'canManageUsers',
    'Forbidden: Super Admin access required',
    { disallowDemo: true }
  );
  if (!auth.ok) return auth.response;

  const parsed = await parseJsonBody(request, updateUserSchema);
  if (!parsed.ok) return parsed.response;

  try {
    const { user_id, roles, facility_id } = parsed.data;
    const primaryRole = roles[0];
    if (!primaryRole) {
      return NextResponse.json(
        { error: 'At least one role is required' },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: updated, error } = await admin
      .from('profiles')
      .update({
        role: primaryRole,
        roles,
        facility_id,
      })
      .eq('id', user_id)
      .select('id, email, full_name, role, roles, facility_id')
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: 'Failed to update user permissions' },
        { status: 500 }
      );
    }

    await admin.from('audit_logs').insert({
      actor_id: auth.ctx.userId,
      actor_role: auth.ctx.permissions.primaryRole,
      action: 'UPDATE_USER_RBAC',
      entity_type: 'profile',
      entity_id: user_id,
      metadata: { roles, facility_id },
    });

    return NextResponse.json({ ok: true, user: updated });
  } catch (err) {
    return handleApiError(err, 'Failed to update user permissions');
  }
}
