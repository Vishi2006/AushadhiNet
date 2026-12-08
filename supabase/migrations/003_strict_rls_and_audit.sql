-- Migration 003: Strict Facility-Scoped RLS & Immutable Audit Logs
-- Replaces broad USING (true) SELECT policies on sensitive operational tables.

create or replace function public.current_user_facility_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select facility_id from public.profiles where id = auth.uid() limit 1;
$$;

-- 1. inventory_batches: Network-wide roles see all; facility-scoped roles see only their facility
drop policy if exists "Authenticated users can read inventory_batches" on public.inventory_batches;
create policy "Scoped read access on inventory_batches"
  on public.inventory_batches for select
  to authenticated
  using (
    public.current_user_has_any_role(array['super_admin', 'cmo', 'network_coordinator', 'procurement_officer'])
    or facility_id = public.current_user_facility_id()
  );

-- 2. consumption_logs: Network-wide roles see all; facility-scoped roles see only their facility
drop policy if exists "Authenticated users can read consumption_logs" on public.consumption_logs;
create policy "Scoped read access on consumption_logs"
  on public.consumption_logs for select
  to authenticated
  using (
    public.current_user_has_any_role(array['super_admin', 'cmo', 'network_coordinator', 'procurement_officer'])
    or facility_id = public.current_user_facility_id()
  );

-- 3. transfer_orders: Network-wide roles see all; facility-scoped roles see only orders involving their facility
drop policy if exists "Authenticated users can read transfer_orders" on public.transfer_orders;
create policy "Scoped read access on transfer_orders"
  on public.transfer_orders for select
  to authenticated
  using (
    public.current_user_has_any_role(array['super_admin', 'cmo', 'network_coordinator', 'procurement_officer'])
    or donor_facility_id = public.current_user_facility_id()
    or recipient_facility_id = public.current_user_facility_id()
  );

-- 4. purchase_orders: Network-wide roles see all; facility-scoped roles see only their facility or network-wide POs
drop policy if exists "Authenticated users can read purchase_orders" on public.purchase_orders;
create policy "Scoped read access on purchase_orders"
  on public.purchase_orders for select
  to authenticated
  using (
    public.current_user_has_any_role(array['super_admin', 'cmo', 'network_coordinator', 'procurement_officer'])
    or facility_id = public.current_user_facility_id()
    or facility_id is null
  );

-- 5. notifications: Network-wide roles see all; facility-scoped roles see only their facility or broadcast alerts
drop policy if exists "Authenticated users can read notifications" on public.notifications;
create policy "Scoped read access on notifications"
  on public.notifications for select
  to authenticated
  using (
    public.current_user_has_any_role(array['super_admin', 'cmo', 'network_coordinator', 'procurement_officer'])
    or facility_id = public.current_user_facility_id()
    or facility_id is null
  );

-- 6. audit_logs: Explicitly prevent UPDATE or DELETE (immutable append-only)
drop policy if exists "Deny update on audit_logs" on public.audit_logs;
create policy "Deny update on audit_logs"
  on public.audit_logs for update
  to authenticated
  using (false);

drop policy if exists "Deny delete on audit_logs" on public.audit_logs;
create policy "Deny delete on audit_logs"
  on public.audit_logs for delete
  to authenticated
  using (false);
