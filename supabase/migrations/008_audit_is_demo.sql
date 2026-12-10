-- 008_audit_is_demo.sql
-- Adds is_demo flag to audit_logs so demo-session writes are explicitly tagged.

alter table public.audit_logs
  add column if not exists is_demo boolean not null default false;
