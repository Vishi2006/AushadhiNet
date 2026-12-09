import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getPermissions, type RolePermissions } from '@/lib/auth/rbac';
import type { Profile } from '@/lib/engine/types';

export interface AuthenticatedContext {
  userId: string;
  isDemo: boolean;
  profile: Profile;
  permissions: RolePermissions;
}

export type PermissionKey = keyof Omit<RolePermissions, 'roles' | 'primaryRole'>;

export interface RequirePermissionOptions {
  disallowDemo?: boolean;
}

export async function getAuthenticatedContext(): Promise<AuthenticatedContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profileRow } = await supabase
    .from('profiles')
    .select('id, email, full_name, role, roles, facility_id')
    .eq('id', user.id)
    .single();

  // Never trust client-editable user_metadata for authorization roles.
  const profile: Profile = (profileRow as Profile | null) ?? {
    id: user.id,
    email: user.email ?? 'officer@jaipurhealth.in',
    full_name:
      (user.user_metadata?.full_name as string | undefined) ??
      user.email ??
      'Healthcare Officer',
    role: 'pharmacist',
    roles: ['pharmacist'],
    facility_id: null,
  };

  return {
    userId: user.id,
    isDemo: Boolean(user.app_metadata?.is_demo),
    profile,
    permissions: getPermissions(profile),
  };
}

export async function requirePermission(
  permission?: PermissionKey | ((permissions: RolePermissions) => boolean),
  forbiddenMessage = 'Forbidden',
  options?: RequirePermissionOptions
): Promise<
  | { ok: true; ctx: AuthenticatedContext }
  | { ok: false; response: NextResponse }
> {
  const ctx = await getAuthenticatedContext();
  if (!ctx) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  if (options?.disallowDemo && ctx.isDemo) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Forbidden: Destructive action is disabled for demo sessions' },
        { status: 403 }
      ),
    };
  }

  if (permission) {
    const allowed =
      typeof permission === 'function'
        ? permission(ctx.permissions)
        : Boolean(ctx.permissions[permission]);

    if (!allowed) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: forbiddenMessage },
          { status: 403 }
        ),
      };
    }
  }

  return { ok: true, ctx };
}
