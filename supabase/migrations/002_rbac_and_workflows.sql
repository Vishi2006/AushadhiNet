-- Migration 002: Multi-Role RBAC, Expanded Transfer Lifecycle, Purchase Orders & Notifications
-- Additive and idempotent: preserves all existing tables and data.

-- 1. Expand profiles for 5-role multi-role RBAC
alter table public.profiles
  add column if not exists roles text[] not null default array['pharmacist']::text[];

alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in (
    'cmo',
    'super_admin',
    'hospital_admin',
    'pharmacist',
    'procurement_officer',
    'network_coordinator'
  ));

-- Backfill roles[] from legacy single role column
update public.profiles
set roles = case
  when role = 'cmo' then array['super_admin', 'network_coordinator']::text[]
  when role = 'super_admin' then array['super_admin']::text[]
  when role = 'hospital_admin' then array['hospital_admin']::text[]
  when role = 'procurement_officer' then array['procurement_officer']::text[]
  when role = 'network_coordinator' then array['network_coordinator']::text[]
  else array['pharmacist']::text[]
end
where roles = array['pharmacist']::text[] and role is distinct from 'pharmacist';

-- 2. Expand transfer_orders status lifecycle
alter table public.transfer_orders
  drop constraint if exists transfer_orders_status_check;

alter table public.transfer_orders
  add constraint transfer_orders_status_check
  check (status in (
    'proposed',
    'pending_approval',
    'approved',
    'rejected',
    'in_transit',
    'completed',
    'cancelled'
  ));

alter table public.transfer_orders
  add column if not exists notes text null,
  add column if not exists updated_at timestamptz not null default now();

-- 3. Purchase Orders table for Procurement Center
create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  medicine_id uuid not null references public.medicines(id) on delete cascade,
  facility_id uuid null references public.facilities(id) on delete set null,
  supplier_name text not null default 'State Medical Supplies Corp.',
  quantity int not null check (quantity > 0),
  estimated_cost_inr numeric(12, 2) not null default 0,
  lead_time_days int not null default 5,
  status text not null default 'draft' check (
    status in (
      'draft',
      'pending_approval',
      'approved',
      'ordered',
      'in_transit',
      'received',
      'cancelled'
    )
  ),
  notes text null,
  created_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  expected_delivery_date date null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_purchase_orders_created_at on public.purchase_orders(created_at desc);

-- 4. Notifications table for Risk & Workflow Alerts
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_role text null,
  facility_id uuid null references public.facilities(id) on delete cascade,
  severity text not null default 'info' check (severity in ('critical', 'warning', 'info')),
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_created_at on public.notifications(created_at desc);

-- Enable RLS on new tables
alter table public.purchase_orders enable row level security;
alter table public.notifications enable row level security;

-- Helper to check if current user holds any of the allowed roles
create or replace function public.current_user_has_any_role(allowed_roles text[])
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
      and (
        role = any(allowed_roles)
        or roles && allowed_roles
      )
  );
$$;

-- Policies for purchase_orders
drop policy if exists "Authenticated users can read purchase_orders" on public.purchase_orders;
create policy "Authenticated users can read purchase_orders"
  on public.purchase_orders for select
  to authenticated
  using (true);

drop policy if exists "Procurement and Admins can insert purchase_orders" on public.purchase_orders;
create policy "Procurement and Admins can insert purchase_orders"
  on public.purchase_orders for insert
  to authenticated
  with check (public.current_user_has_any_role(array['super_admin', 'cmo', 'procurement_officer', 'hospital_admin']));

drop policy if exists "Procurement and Admins can update purchase_orders" on public.purchase_orders;
create policy "Procurement and Admins can update purchase_orders"
  on public.purchase_orders for update
  to authenticated
  using (public.current_user_has_any_role(array['super_admin', 'cmo', 'procurement_officer', 'hospital_admin']));

-- Policies for notifications
drop policy if exists "Authenticated users can read notifications" on public.notifications;
create policy "Authenticated users can read notifications"
  on public.notifications for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can insert notifications" on public.notifications;
create policy "Authenticated users can insert notifications"
  on public.notifications for insert
  to authenticated
  with check (auth.uid() is not null);

drop policy if exists "Authenticated users can update notifications" on public.notifications;
create policy "Authenticated users can update notifications"
  on public.notifications for update
  to authenticated
  using (auth.uid() is not null);

-- Update legacy RLS policies to support all 5 canonical roles + cmo
drop policy if exists "CMO and Pharmacist can insert facilities" on public.facilities;
create policy "CMO and Pharmacist can insert facilities"
  on public.facilities for insert
  to authenticated
  with check (public.current_user_has_any_role(array['super_admin', 'cmo', 'pharmacist', 'hospital_admin']));

drop policy if exists "CMO and Pharmacist can insert inventory_batches" on public.inventory_batches;
create policy "CMO and Pharmacist can insert inventory_batches"
  on public.inventory_batches for insert
  to authenticated
  with check (public.current_user_has_any_role(array['super_admin', 'cmo', 'pharmacist', 'hospital_admin']));

drop policy if exists "CMO and Pharmacist can insert consumption_logs" on public.consumption_logs;
create policy "CMO and Pharmacist can insert consumption_logs"
  on public.consumption_logs for insert
  to authenticated
  with check (public.current_user_has_any_role(array['super_admin', 'cmo', 'pharmacist', 'hospital_admin']));

drop policy if exists "CMO and Pharmacist can insert audit_logs" on public.audit_logs;
create policy "CMO and Pharmacist can insert audit_logs"
  on public.audit_logs for insert
  to authenticated
  with check (auth.uid() is not null);
