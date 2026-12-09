begin;

create extension if not exists pgtap;
create extension if not exists dblink;

select plan(10);

-- Test setup UUIDs
do $$
declare
  v_admin_id uuid := '10000000-0000-4000-8000-000000000001';
  v_user_id uuid := '10000000-0000-4000-8000-000000000002';
  v_signup_id uuid := '10000000-0000-4000-8000-000000000003';
  v_fac_a uuid := '20000000-0000-4000-8000-000000000001';
  v_fac_b uuid := '20000000-0000-4000-8000-000000000002';
  v_med uuid := '30000000-0000-4000-8000-000000000001';
  v_batch uuid := '40000000-0000-4000-8000-000000000001';
  v_trf_pending uuid := '50000000-0000-4000-8000-000000000001';
begin
  perform set_config('request.jwt.claim.role', 'service_role', true);

  insert into auth.users (id, email, raw_user_meta_data, aud, role)
  values
    (v_admin_id, 'admin_pgtap@test.local', '{"full_name":"Admin"}', 'authenticated', 'authenticated'),
    (v_user_id, 'user_pgtap@test.local', '{"full_name":"Normal User"}', 'authenticated', 'authenticated')
  on conflict (id) do nothing;

  update public.profiles
  set role = 'super_admin', roles = array['super_admin']
  where id = v_admin_id;

  -- (b) Direct auth.users insert with role='super_admin' in metadata yields pharmacist + null facility
  insert into auth.users (id, email, raw_user_meta_data, aud, role)
  values (
    v_signup_id,
    'signup_pgtap@test.local',
    '{"full_name":"Self Signup","role":"super_admin","roles":["super_admin"]}',
    'authenticated',
    'authenticated'
  );

  insert into public.facilities (id, hfr_code, name, type, district, lat, lng, has_cold_chain)
  values
    (v_fac_a, 'PGTAP-A', 'pgTAP Donor', 'district_hospital', 'Jaipur', 26.9, 75.8, true),
    (v_fac_b, 'PGTAP-B', 'pgTAP Recipient', 'phc', 'Jaipur', 26.95, 75.85, false)
  on conflict (id) do nothing;

  insert into public.medicines (id, name, category, requires_cold_chain, unit_cost_inr, supplier_lead_time_days)
  values (v_med, 'pgTAP Paracetamol', 'Analgesic', false, 2.00, 4)
  on conflict (id) do nothing;

  insert into public.inventory_batches (id, facility_id, medicine_id, batch_number, quantity, expiry_date)
  values (v_batch, v_fac_a, v_med, 'PGTAP-B1', 500, current_date + 180)
  on conflict (id) do nothing;

  insert into public.transfer_orders (id, donor_facility_id, recipient_facility_id, medicine_id, batch_id, quantity, status, created_by)
  values (v_trf_pending, v_fac_a, v_fac_b, v_med, v_batch, 50, 'pending_approval', v_user_id)
  on conflict (id) do nothing;

  insert into public.audit_logs (actor_id, actor_role, action, entity_type, entity_id)
  values (v_admin_id, 'super_admin', 'PGTAP_SEED', 'system', 'pgtap');
end $$;

-- (b) Verify direct signup yields pharmacist + null facility
select is(
  (select role from public.profiles where id = '10000000-0000-4000-8000-000000000003'),
  'pharmacist',
  '(b) Direct auth.users signup forces role = pharmacist'
);
select is(
  (select facility_id from public.profiles where id = '10000000-0000-4000-8000-000000000003'),
  null::uuid,
  '(b) Direct auth.users signup forces facility_id = null'
);

-- (d) pending_approval order cannot be completed even by service_role
select throws_ok(
  $$select public.complete_transfer_order('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'super_admin')$$,
  'Transfer order must be approved or in_transit to complete (current: pending_approval)',
  '(d) pending_approval order cannot be completed'
);

-- (c) anon and authenticated cannot call complete_transfer_order
select is(
  has_function_privilege('anon', 'public.complete_transfer_order(uuid, uuid, text)', 'EXECUTE'),
  false,
  '(c) anon cannot execute complete_transfer_order'
);
select is(
  has_function_privilege('authenticated', 'public.complete_transfer_order(uuid, uuid, text)', 'EXECUTE'),
  false,
  '(c) authenticated cannot execute complete_transfer_order'
);

-- (a) & (f) Switch to authenticated normal user and verify privilege & read restrictions
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

select throws_ok(
  $$insert into public.profiles (id, email, full_name, role, roles) values ('10000000-0000-4000-8000-000000000002', 'x@test.local', 'X', 'super_admin', array['super_admin'])$$,
  null,
  '(a) authenticated user cannot insert profile with super_admin'
);

select throws_ok(
  $$update public.profiles set role = 'super_admin' where id = '10000000-0000-4000-8000-000000000002'$$,
  null,
  '(a) authenticated user cannot update own role to super_admin'
);

select is(
  (select count(*)::int from public.profiles where id <> '10000000-0000-4000-8000-000000000002'),
  0,
  '(f) normal user cannot read other users profiles'
);

select is(
  (select count(*)::int from public.audit_logs),
  0,
  '(f) normal user cannot read audit_logs'
);

reset role;

-- (e) Two concurrent completions of the same approved order result in exactly one inventory decrement
do $$
declare
  v_trf_approved uuid := '50000000-0000-4000-8000-000000000002';
  v_fac_a uuid := '20000000-0000-4000-8000-000000000003';
  v_fac_b uuid := '20000000-0000-4000-8000-000000000004';
  v_med uuid := '30000000-0000-4000-8000-000000000002';
  v_batch uuid := '40000000-0000-4000-8000-000000000002';
  v_admin uuid := '10000000-0000-4000-8000-000000000001';
  v_connstr text := coalesce(nullif(current_setting('app.dblink_connstr', true), ''), 'host=127.0.0.1 port=5432 dbname=' || current_database());
  v_err_count int := 0;
begin
  -- Seed committed rows in autonomous dblink so two parallel sessions can see them
  perform dblink_exec(v_connstr, format(
    'insert into public.facilities (id, hfr_code, name, type, district, lat, lng, has_cold_chain) values (%L, %L, %L, %L, %L, 26.9, 75.8, true), (%L, %L, %L, %L, %L, 26.95, 75.85, false) on conflict do nothing',
    v_fac_a, 'CONC-A', 'Conc Donor', 'district_hospital', 'Jaipur',
    v_fac_b, 'CONC-B', 'Conc Recip', 'phc', 'Jaipur'
  ));
  perform dblink_exec(v_connstr, format(
    'insert into public.medicines (id, name, category, requires_cold_chain, unit_cost_inr, supplier_lead_time_days) values (%L, %L, %L, false, 2.00, 4) on conflict do nothing',
    v_med, 'Conc Med', 'Analgesic'
  ));
  perform dblink_exec(v_connstr, format(
    'insert into public.inventory_batches (id, facility_id, medicine_id, batch_number, quantity, expiry_date) values (%L, %L, %L, %L, 300, current_date + 180) on conflict do nothing',
    v_batch, v_fac_a, v_med, 'CONC-B1'
  ));
  perform dblink_exec(v_connstr, format(
    'insert into public.transfer_orders (id, donor_facility_id, recipient_facility_id, medicine_id, batch_id, quantity, status, created_by) values (%L, %L, %L, %L, %L, 75, %L, %L) on conflict do nothing',
    v_trf_approved, v_fac_a, v_fac_b, v_med, v_batch, 'approved', null
  ));

  perform dblink_connect('sess1', v_connstr);
  perform dblink_connect('sess2', v_connstr);

  perform dblink_exec('sess1', 'select set_config(''request.jwt.claim.role'', ''service_role'', false)');
  perform dblink_exec('sess2', 'select set_config(''request.jwt.claim.role'', ''service_role'', false)');

  perform dblink_send_query('sess1', format('select public.complete_transfer_order(%L, %L, ''super_admin'')', v_trf_approved, v_admin));
  perform dblink_send_query('sess2', format('select public.complete_transfer_order(%L, %L, ''super_admin'')', v_trf_approved, v_admin));

  begin
    perform * from dblink_get_result('sess1') as t(res text);
  exception when others then
    v_err_count := v_err_count + 1;
  end;

  begin
    perform * from dblink_get_result('sess2') as t(res text);
  exception when others then
    v_err_count := v_err_count + 1;
  end;

  perform dblink_disconnect('sess1');
  perform dblink_disconnect('sess2');

  if v_err_count <> 1 then
    raise exception 'Expected exactly 1 concurrent completion failure, got %', v_err_count;
  end if;
end $$;

select is(
  (select quantity from public.inventory_batches where id = '40000000-0000-4000-8000-000000000002'),
  225,
  '(e) concurrent completion decrements donor inventory exactly once (300 - 75 = 225)'
);

-- Clean up autonomous dblink rows so tests remain idempotent
do $$
declare
  v_connstr text := coalesce(nullif(current_setting('app.dblink_connstr', true), ''), 'host=127.0.0.1 port=5432 dbname=' || current_database());
begin
  perform dblink_exec(v_connstr, 'delete from public.transfer_orders where id = ''50000000-0000-4000-8000-000000000002''');
  perform dblink_exec(v_connstr, 'delete from public.inventory_batches where facility_id in (''20000000-0000-4000-8000-000000000003'', ''20000000-0000-4000-8000-000000000004'')');
  perform dblink_exec(v_connstr, 'delete from public.medicines where id = ''30000000-0000-4000-8000-000000000002''');
  perform dblink_exec(v_connstr, 'delete from public.facilities where id in (''20000000-0000-4000-8000-000000000003'', ''20000000-0000-4000-8000-000000000004'')');
end $$;

select * from finish();
rollback;
