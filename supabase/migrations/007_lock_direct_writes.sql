-- Migration 007: Close Direct Client Writes & Tighten Column/Table Privileges
-- All operational writes go through Next.js API routes using service_role.

-- 1. Drop all client INSERT/UPDATE/DELETE policies on operational tables (keep SELECT policies)
drop policy if exists "CMO and Pharmacist can insert facilities" on public.facilities;
drop policy if exists "CMO and Pharmacist can insert inventory_batches" on public.inventory_batches;
drop policy if exists "CMO and Pharmacist can insert consumption_logs" on public.consumption_logs;
drop policy if exists "CMO and Pharmacist can insert audit_logs" on public.audit_logs;
drop policy if exists "Deny update on audit_logs" on public.audit_logs;
drop policy if exists "Deny delete on audit_logs" on public.audit_logs;
drop policy if exists "CMO and Pharmacist can insert transfer_orders" on public.transfer_orders;
drop policy if exists "Only CMO can update transfer_orders" on public.transfer_orders;
drop policy if exists "Procurement and Admins can insert purchase_orders" on public.purchase_orders;
drop policy if exists "Procurement and Admins can update purchase_orders" on public.purchase_orders;
drop policy if exists "Authenticated users can insert notifications" on public.notifications;
drop policy if exists "Authenticated users can update notifications" on public.notifications;

-- 2. Revoke direct table write privileges from anon and authenticated
revoke insert, update, delete on
  public.facilities,
  public.medicines,
  public.inventory_batches,
  public.consumption_logs,
  public.transfer_orders,
  public.purchase_orders,
  public.notifications
from anon, authenticated;

-- 3. Lock down audit_logs: revoke all, then grant SELECT only to authenticated (RLS still restricts to super_admin/cmo)
revoke all on public.audit_logs from anon, authenticated;
grant select on public.audit_logs to authenticated;

-- 4. Fix profiles column-level UPDATE privileges (only full_name is user-editable; 005 trigger remains as defense in depth)
revoke update on public.profiles from anon, authenticated;
grant update (full_name) on public.profiles to authenticated;
