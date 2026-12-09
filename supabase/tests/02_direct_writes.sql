begin;

create extension if not exists pgtap;

select plan(12);

-- Seed a self-registered pharmacist in auth.users (trigger creates pharmacist profile)
do $$
declare
  v_pharm_id uuid := '60000000-0000-4000-8000-000000000001';
  v_fac_a uuid := '60000000-0000-4000-8000-000000000010';
  v_fac_b uuid := '60000000-0000-4000-8000-000000000011';
  v_med uuid := '60000000-0000-4000-8000-000000000020';
  v_batch uuid := '60000000-0000-4000-8000-000000000030';
  v_notif uuid := '60000000-0000-4000-8000-000000000040';
begin
  perform set_config('request.jwt.claim.role', 'service_role', true);

  insert into auth.users (id, email, raw_user_meta_data, aud, role)
  values (v_pharm_id, 'direct_write_test@test.local', '{"full_name":"Direct Write Tester"}', 'authenticated', 'authenticated')
  on conflict (id) do nothing;

  insert into public.facilities (id, hfr_code, name, type, district, lat, lng, has_cold_chain)
  values
    (v_fac_a, 'DW-A', 'DW Facility A', 'phc', 'Jaipur', 26.9, 75.8, false),
    (v_fac_b, 'DW-B', 'DW Facility B', 'phc', 'Jaipur', 26.95, 75.85, false)
  on conflict (id) do nothing;

  insert into public.medicines (id, name, category, requires_cold_chain, unit_cost_inr, supplier_lead_time_days)
  values (v_med, 'DW Paracetamol', 'Analgesic', false, 2.00, 4)
  on conflict (id) do nothing;

  insert into public.inventory_batches (id, facility_id, medicine_id, batch_number, quantity, expiry_date)
  values (v_batch, v_fac_a, v_med, 'DW-B1', 100, current_date + 180)
  on conflict (id) do nothing;

  insert into public.notifications (id, recipient_role, facility_id, severity, title, message)
  values (v_notif, 'pharmacist', v_fac_a, 'warning', 'DW Alert', 'Test alert')
  on conflict (id) do nothing;
end $$;

-- Switch to authenticated self-registered pharmacist
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', '{"sub":"60000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select throws_ok(
  $$insert into public.facilities (hfr_code, name, type, district, lat, lng) values ('DW-X', 'Hack Fac', 'phc', 'Jaipur', 26.9, 75.8)$$,
  null,
  'authenticated pharmacist cannot insert directly into facilities'
);

select throws_ok(
  $$insert into public.inventory_batches (facility_id, medicine_id, batch_number, quantity, expiry_date) values ('60000000-0000-4000-8000-000000000010', '60000000-0000-4000-8000-000000000020', 'HACK-B', 50, current_date + 30)$$,
  null,
  'authenticated pharmacist cannot insert directly into inventory_batches'
);

select throws_ok(
  $$insert into public.consumption_logs (facility_id, medicine_id, date, units_consumed) values ('60000000-0000-4000-8000-000000000010', '60000000-0000-4000-8000-000000000020', current_date, 5)$$,
  null,
  'authenticated pharmacist cannot insert directly into consumption_logs'
);

select throws_ok(
  $$insert into public.transfer_orders (donor_facility_id, recipient_facility_id, medicine_id, batch_id, quantity, status) values ('60000000-0000-4000-8000-000000000010', '60000000-0000-4000-8000-000000000011', '60000000-0000-4000-8000-000000000020', '60000000-0000-4000-8000-000000000030', 10, 'approved')$$,
  null,
  'authenticated pharmacist cannot insert approved transfer_orders directly'
);

select throws_ok(
  $$insert into public.audit_logs (actor_role, action, entity_type, entity_id) values ('super_admin', 'FORGED', 'system', '1')$$,
  null,
  'authenticated pharmacist cannot insert directly into audit_logs'
);

select throws_ok(
  $$insert into public.notifications (recipient_role, severity, title, message) values ('all', 'critical', 'Fake', 'Fake')$$,
  null,
  'authenticated pharmacist cannot insert directly into notifications'
);

select throws_ok(
  $$update public.notifications set is_read = true where id = '60000000-0000-4000-8000-000000000040'$$,
  null,
  'authenticated pharmacist cannot update notifications directly'
);

reset role;

select is(
  has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE'),
  false,
  'authenticated does not have UPDATE privilege on profiles.role'
);

select is(
  has_table_privilege('authenticated', 'public.audit_logs', 'INSERT'),
  false,
  'authenticated does not have INSERT privilege on audit_logs'
);

-- service_role retains write privileges after 007
select is(
  has_table_privilege('service_role', 'public.consumption_logs', 'INSERT'),
  true,
  'service_role can still INSERT into consumption_logs after 007'
);

select is(
  has_table_privilege('service_role', 'public.inventory_batches', 'UPDATE'),
  true,
  'service_role can still UPDATE inventory_batches after 007'
);

select is(
  has_table_privilege('service_role', 'public.audit_logs', 'INSERT'),
  true,
  'service_role can still INSERT into audit_logs after 007'
);

select * from finish();
rollback;
