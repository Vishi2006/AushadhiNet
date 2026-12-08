import { createClient } from '@/lib/supabase/server';
import { getPermissions, type RolePermissions } from '@/lib/auth/rbac';
import type { CanonicalRole, Profile, UserRole } from '@/lib/engine/types';

export interface AuthenticatedContext {
  userId: string;
  profile: Profile;
  permissions: RolePermissions;
}

export async function getAuthenticatedContext(): Promise<AuthenticatedContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data: profileRow } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  const fallbackRole =
    (user.user_metadata?.role as UserRole | undefined) ?? 'pharmacist';
  const fallbackRoles = Array.isArray(user.user_metadata?.roles)
    ? (user.user_metadata.roles as CanonicalRole[])
    : undefined;

  const profile: Profile = (profileRow as Profile | null) ?? {
    id: user.id,
    email: user.email ?? 'officer@jaipurhealth.in',
    full_name:
      (user.user_metadata?.full_name as string | undefined) ??
      user.email ??
      'Healthcare Officer',
    role: fallbackRole,
    roles: fallbackRoles,
    facility_id: null,
  };

  return {
    userId: user.id,
    profile,
    permissions: getPermissions(profile),
  };
}
