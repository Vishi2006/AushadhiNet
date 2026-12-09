-- AushadhiNet: Idempotent Supabase Schema, RLS Policies, and Atomic Transfer RPC
-- Zero patient PII stored anywhere; facility codes are illustrative demonstration identifiers.

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  role text not null check (role in ('cmo', 'pharmacist')),
  facility_id uuid null
);

-- 2. Facilities (ABDM Health Facility Registry aligned)
create table if not exists public.facilities (
  id uuid primary key default gen_random_uuid(),
  hfr_code text unique not null,
  name text not null,
  type text not null check (type in ('district_hospital', 'chc', 'phc', 'warehouse', 'jan_aushadhi', 'local_pharmacy')),
  district text not null,
  lat double precision not null,
  lng double precision not null,
  has_cold_chain boolean not null default false
);

-- 3. Essential Medicines
create table if not exists public.medicines (
  id uuid primary key default gen_random_uuid(),
  name text unique not null,
  category text not null,
  requires_cold_chain boolean not null default false,
  unit_cost_inr numeric(10, 2) not null check (unit_cost_inr >= 0),
  supplier_lead_time_days int not null check (supplier_lead_time_days > 0)
);

-- 4. Inventory Batches (FEFO tracking)
create table if not exists public.inventory_batches (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities(id) on delete cascade,
  medicine_id uuid not null references public.medicines(id) on delete cascade,
  batch_number text not null,
  quantity int not null check (quantity >= 0),
  expiry_date date not null,
  updated_at timestamptz not null default now(),
  unique (facility_id, medicine_id, batch_number)
);

-- 5. Consumption Logs (30-day rolling history)
create table if not exists public.consumption_logs (
  id uuid primary key default gen_random_uuid(),
  facility_id uuid not null references public.facilities(id) on delete cascade,
  medicine_id uuid not null references public.medicines(id) on delete cascade,
  date date not null,
  units_consumed int not null check (units_consumed >= 0),
  unique (facility_id, medicine_id, date)
);

-- 6. Transfer Orders
create table if not exists public.transfer_orders (
  id uuid primary key default gen_random_uuid(),
  donor_facility_id uuid not null references public.facilities(id) on delete cascade,
  recipient_facility_id uuid not null references public.facilities(id) on delete cascade,
  medicine_id uuid not null references public.medicines(id) on delete cascade,
  batch_id uuid not null references public.inventory_batches(id) on delete cascade,
  quantity int not null check (quantity > 0),
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'rejected')),
  rupees_saved numeric(12, 2) not null default 0,
  ai_brief jsonb null,
  created_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- 7. Immutable Audit Logs
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id),
  actor_role text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Indexes for query performance
create index if not exists idx_inventory_batches_facility on public.inventory_batches(facility_id);
create index if not exists idx_inventory_batches_expiry on public.inventory_batches(expiry_date);
create index if not exists idx_consumption_logs_fac_med_date on public.consumption_logs(facility_id, medicine_id, date desc);
create index if not exists idx_transfer_orders_created_at on public.transfer_orders(created_at desc);
create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);

-- Enable Row Level Security on all tables
alter table public.profiles enable row level security;
alter table public.facilities enable row level security;
alter table public.medicines enable row level security;
alter table public.inventory_batches enable row level security;
alter table public.consumption_logs enable row level security;
alter table public.transfer_orders enable row level security;
alter table public.audit_logs enable row level security;

-- Helper function to read current user's role safely
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid() limit 1;
$$;

-- RLS Policies: Scoped READ access (profiles & audit_logs restricted; see migrations 003-006)
drop policy if exists "Authenticated users can read profiles" on public.profiles;
drop policy if exists "Scoped read access on profiles" on public.profiles;
create policy "Scoped read access on profiles"
  on public.profiles for select
  to authenticated
  using (id = auth.uid());

-- Profiles are created by server (service_role) or auth.users trigger; never self-inserted with elevated roles.
drop policy if exists "Users can insert own profile" on public.profiles;

drop policy if exists "Authenticated users can read facilities" on public.facilities;
create policy "Authenticated users can read facilities"
  on public.facilities for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can read medicines" on public.medicines;
create policy "Authenticated users can read medicines"
  on public.medicines for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can read inventory_batches" on public.inventory_batches;
create policy "Authenticated users can read inventory_batches"
  on public.inventory_batches for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can read consumption_logs" on public.consumption_logs;
create policy "Authenticated users can read consumption_logs"
  on public.consumption_logs for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can read transfer_orders" on public.transfer_orders;
create policy "Authenticated users can read transfer_orders"
  on public.transfer_orders for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can read audit_logs" on public.audit_logs;
drop policy if exists "Scoped read access on audit_logs" on public.audit_logs;
create policy "Scoped read access on audit_logs"
  on public.audit_logs for select
  to authenticated
  using (public.current_user_role() in ('super_admin', 'cmo'));

-- RLS Policies: Role-based WRITE access
drop policy if exists "CMO and Pharmacist can insert facilities" on public.facilities;
create policy "CMO and Pharmacist can insert facilities"
  on public.facilities for insert
  to authenticated
  with check (public.current_user_role() in ('cmo', 'pharmacist'));

drop policy if exists "CMO and Pharmacist can insert inventory_batches" on public.inventory_batches;
create policy "CMO and Pharmacist can insert inventory_batches"
  on public.inventory_batches for insert
  to authenticated
  with check (public.current_user_role() in ('cmo', 'pharmacist'));

drop policy if exists "CMO and Pharmacist can insert consumption_logs" on public.consumption_logs;
create policy "CMO and Pharmacist can insert consumption_logs"
  on public.consumption_logs for insert
  to authenticated
  with check (public.current_user_role() in ('cmo', 'pharmacist'));

drop policy if exists "CMO and Pharmacist can insert audit_logs" on public.audit_logs;
create policy "CMO and Pharmacist can insert audit_logs"
  on public.audit_logs for insert
  to authenticated
  with check (public.current_user_role() in ('cmo', 'pharmacist'));

drop policy if exists "CMO and Pharmacist can insert transfer_orders" on public.transfer_orders;
create policy "CMO and Pharmacist can insert transfer_orders"
  on public.transfer_orders for insert
  to authenticated
  with check (public.current_user_role() in ('cmo', 'pharmacist'));

drop policy if exists "Only CMO can update transfer_orders" on public.transfer_orders;
create policy "Only CMO can update transfer_orders"
  on public.transfer_orders for update
  to authenticated
  using (public.current_user_role() = 'cmo')
  with check (public.current_user_role() = 'cmo' and status in ('approved', 'rejected'));

-- Atomic Transfer Execution RPC (CMO only)
create or replace function public.execute_transfer_order(
  p_donor_facility_id uuid,
  p_recipient_facility_id uuid,
  p_medicine_id uuid,
  p_batch_id uuid,
  p_quantity int,
  p_rupees_saved numeric,
  p_ai_brief jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_batch record;
  v_transfer_id uuid;
  v_recipient_batch_number text;
begin
  v_role := public.current_user_role();
  if v_role is distinct from 'cmo' then
    raise exception 'Unauthorized: Only CMO role can approve and execute transfers';
  end if;

  if p_quantity <= 0 then
    raise exception 'Invalid transfer quantity';
  end if;

  select * into v_batch
  from public.inventory_batches
  where id = p_batch_id
    and facility_id = p_donor_facility_id
    and medicine_id = p_medicine_id
  for update;

  if not found then
    raise exception 'Source batch not found for donor facility';
  end if;

  if v_batch.quantity < p_quantity then
    raise exception 'Insufficient batch quantity (available: %, requested: %)', v_batch.quantity, p_quantity;
  end if;

  -- Decrement donor batch
  update public.inventory_batches
  set quantity = quantity - p_quantity,
      updated_at = now()
  where id = p_batch_id;

  -- Credit recipient batch (upsert by batch number with -TRF suffix)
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
    p_recipient_facility_id,
    p_medicine_id,
    v_recipient_batch_number,
    p_quantity,
    v_batch.expiry_date,
    now()
  )
  on conflict (facility_id, medicine_id, batch_number)
  do update set
    quantity = public.inventory_batches.quantity + excluded.quantity,
    updated_at = now();

  -- Record approved transfer order
  insert into public.transfer_orders (
    donor_facility_id,
    recipient_facility_id,
    medicine_id,
    batch_id,
    quantity,
    status,
    rupees_saved,
    ai_brief,
    created_by,
    approved_by
  )
  values (
    p_donor_facility_id,
    p_recipient_facility_id,
    p_medicine_id,
    p_batch_id,
    p_quantity,
    'approved',
    p_rupees_saved,
    p_ai_brief,
    auth.uid(),
    auth.uid()
  )
  returning id into v_transfer_id;

  -- Record immutable audit log
  insert into public.audit_logs (
    actor_id,
    actor_role,
    action,
    entity_type,
    entity_id,
    metadata
  )
  values (
    auth.uid(),
    v_role,
    'APPROVE_AND_EXECUTE_TRANSFER',
    'transfer_order',
    v_transfer_id::text,
    jsonb_build_object(
      'donor_facility_id', p_donor_facility_id,
      'recipient_facility_id', p_recipient_facility_id,
      'medicine_id', p_medicine_id,
      'batch_id', p_batch_id,
      'quantity', p_quantity,
      'rupees_saved', p_rupees_saved
    )
  );

  return v_transfer_id;
end;
$$;

revoke execute on function public.execute_transfer_order(uuid, uuid, uuid, uuid, int, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.execute_transfer_order(uuid, uuid, uuid, uuid, int, numeric, jsonb) to service_role;
