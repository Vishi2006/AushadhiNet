-- Migration 006: Harden Auth Triggers, Profile/Audit RLS, and RPC Execution
-- Idempotent migration enforcing DB-layer privilege-escalation prevention and RPC locking.

-- 1. Drop self-insert policy on public.profiles (profiles are created by server or trigger only)
drop policy if exists "Users can insert own profile" on public.profiles;

-- 2. Auto-create lowest-privilege profile on auth.users insert (ignores any role in metadata)
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_full_name text;
begin
  v_full_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.email), ''),
    'Healthcare Officer'
  );

  insert into public.profiles (id, email, full_name, role, roles, facility_id)
  values (
    new.id,
    coalesce(new.email, ''),
    v_full_name,
    'pharmacist',
    array['pharmacist'],
    null
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_auth_user();

-- 3. Force lowest-privilege defaults on direct profile inserts & revoke privileged column updates
create or replace function public.enforce_default_profile_on_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.role() = 'service_role' or public.current_user_is_super_admin() then
    return new;
  end if;

  new.role := 'pharmacist';
  new.roles := array['pharmacist'];
  new.facility_id := null;
  return new;
end;
$$;

drop trigger if exists trg_enforce_default_profile_on_insert on public.profiles;
create trigger trg_enforce_default_profile_on_insert
  before insert on public.profiles
  for each row
  execute function public.enforce_default_profile_on_insert();

revoke update (role, roles, facility_id) on public.profiles from authenticated, anon;

-- 4. Restrict profiles and audit_logs SELECT policies
drop policy if exists "Authenticated users can read profiles" on public.profiles;
drop policy if exists "Scoped read access on profiles" on public.profiles;
create policy "Scoped read access on profiles"
  on public.profiles for select
  to authenticated
  using (
    id = auth.uid()
    or public.current_user_is_super_admin()
  );

drop policy if exists "Authenticated users can read audit_logs" on public.audit_logs;
drop policy if exists "Scoped read access on audit_logs" on public.audit_logs;
create policy "Scoped read access on audit_logs"
  on public.audit_logs for select
  to authenticated
  using (
    public.current_user_has_any_role(array['super_admin', 'cmo'])
  );

-- 5. Lock down SECURITY DEFINER mutating RPCs and harden complete_transfer_order
create or replace function public.complete_transfer_order(
  p_transfer_id uuid,
  p_actor_id uuid,
  p_actor_role text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_batch record;
  v_recipient_batch_number text;
  v_actor_id uuid;
  v_actor_role text;
begin
  if auth.role() <> 'service_role' and auth.uid() is null then
    raise exception 'Unauthorized';
  end if;

  v_actor_id := case
    when auth.role() = 'service_role' then coalesce(p_actor_id, auth.uid())
    else auth.uid()
  end;

  v_actor_role := case
    when auth.role() = 'service_role' then coalesce(nullif(trim(p_actor_role), ''), 'service_role')
    else coalesce(public.current_user_role(), 'pharmacist')
  end;

  select * into v_order
  from public.transfer_orders
  where id = p_transfer_id
  for update;

  if not found then
    raise exception 'Transfer order not found';
  end if;

  if v_order.status not in ('approved', 'in_transit') then
    raise exception 'Transfer order must be approved or in_transit to complete (current: %)', v_order.status;
  end if;

  select * into v_batch
  from public.inventory_batches
  where id = v_order.batch_id
    and facility_id = v_order.donor_facility_id
    and medicine_id = v_order.medicine_id
  for update;

  if not found then
    raise exception 'Source batch not found for donor facility';
  end if;

  if v_batch.quantity < v_order.quantity then
    raise exception 'Insufficient batch quantity (available: %, requested: %)', v_batch.quantity, v_order.quantity;
  end if;

  -- 1. Decrement donor batch
  update public.inventory_batches
  set quantity = quantity - v_order.quantity,
      updated_at = now()
  where id = v_batch.id;

  -- 2. Credit recipient batch
  v_recipient_batch_number := v_batch.batch_number || '-TRF';

  insert into public.inventory_batches (
    facility_id,
    medicine_id,
    batch_number,
    quantity,
    expiry_date,
    updated_at
  )
  values (
    v_order.recipient_facility_id,
    v_order.medicine_id,
    v_recipient_batch_number,
    v_order.quantity,
    v_batch.expiry_date,
    now()
  )
  on conflict (facility_id, medicine_id, batch_number)
  do update set
    quantity = public.inventory_batches.quantity + excluded.quantity,
    updated_at = now();

  -- 3. Mark transfer order completed
  update public.transfer_orders
  set status = 'completed',
      updated_at = now()
  where id = p_transfer_id;

  -- 4. Record immutable audit log
  insert into public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    v_actor_id,
    v_actor_role,
    'TRANSFER_COMPLETED',
    'transfer_order',
    p_transfer_id::text,
    jsonb_build_object(
      'previous_status', v_order.status,
      'new_status', 'completed',
      'quantity', v_order.quantity,
      'donor_facility_id', v_order.donor_facility_id,
      'recipient_facility_id', v_order.recipient_facility_id
    )
  );

  return p_transfer_id;
end;
$$;

revoke execute on function public.complete_transfer_order(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.complete_transfer_order(uuid, uuid, text) to service_role;

revoke execute on function public.execute_transfer_order(uuid, uuid, uuid, uuid, int, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.execute_transfer_order(uuid, uuid, uuid, uuid, int, numeric, jsonb) to service_role;
