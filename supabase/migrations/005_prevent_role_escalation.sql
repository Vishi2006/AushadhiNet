-- Migration 005: Prevent Role & Facility Privilege Escalation on Profiles

create or replace function public.current_user_is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and (role = 'super_admin' or 'super_admin' = any(roles))
  );
$$;

create or replace function public.prevent_non_admin_profile_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow service_role (server admin client) and authenticated super_admin
  if auth.role() = 'service_role' or public.current_user_is_super_admin() then
    return new;
  end if;

  if old.role is distinct from new.role
     or old.roles is distinct from new.roles
     or old.facility_id is distinct from new.facility_id then
    raise exception 'Forbidden: only super_admin may modify roles or facility assignments';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_prevent_non_admin_profile_escalation on public.profiles;
create trigger trg_prevent_non_admin_profile_escalation
  before update on public.profiles
  for each row
  execute function public.prevent_non_admin_profile_escalation();

drop policy if exists "Users can update own non-privileged profile fields" on public.profiles;
create policy "Users can update own non-privileged profile fields"
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid() or public.current_user_is_super_admin())
  with check (id = auth.uid() or public.current_user_is_super_admin());
