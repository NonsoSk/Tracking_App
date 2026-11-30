-- Checks who can see and change what. Run with supabase/tests/run.sh.
\set ON_ERROR_STOP on
\set QUIET on

\set owner   '''11111111-1111-1111-1111-111111111111'''
\set manager '''22222222-2222-2222-2222-222222222222'''
\set outsider '''33333333-3333-3333-3333-333333333333'''

insert into auth.users values (:owner), (:manager), (:outsider);

-- ── The owner sets up the business ──
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :owner)::text, false) as claims \gset

select public.create_business('Ada Keke', 'Ada', 'OPay · 0812 *** 4567', 'Keke 1', 'LSR 123 XY',
  '2026-10-03', 60000, 4200000, 'Musa', '0803 000 0000') as biz \gset
select id as vehicle from vehicles \gset
select id as musa from members where role = 'manager' \gset

do $$ begin
  assert (select count(*) from vehicles) = 1, 'owner sees the keke';
  assert (select purchase_cost from vehicle_costs) = 4200000, 'owner sees the cost';
  assert (select manager_id from vehicles) = (select id from members where role = 'manager'), 'manager assigned';
end $$;

insert into expenses (business_id, vehicle_id, category, amount, spent_on, status, recorded_by)
  values (:'biz', :'vehicle', 'papers', 38000, '2026-09-28', 'approved', public.my_member_id(:'biz'));

select public.create_invite(:'musa') as code \gset
select set_config('test.biz', :'biz', false), set_config('test.vehicle', :'vehicle', false),
       set_config('test.code', :'code', false) \gset

-- The owner opening the manager's link on their own phone must not lose access.
do $$ begin
  perform public.accept_invite(current_setting('test.code'));
  raise exception 'owner should not be able to accept a manager invite';
exception when raise_exception then
  if sqlerrm not like 'You are signed in as the owner%' then raise; end if;
end $$;

-- ── An anonymous visitor can't create a business ──
select set_config('request.jwt.claims', json_build_object('sub', :outsider, 'is_anonymous', true)::text, false) as claims \gset
do $$ begin
  perform public.create_business('x', 'x', '', 'x', null, '2026-10-03', 1, 1, null, null);
  raise exception 'anonymous user created a business';
exception when raise_exception then
  if sqlerrm not like 'Sign in with your email%' then raise; end if;
end $$;

-- ── The manager joins with the link ──
reset role;
set role anon;
do $$ begin
  assert (select member_name from public.invite_preview(current_setting('test.code'))) = 'Musa', 'preview names the manager';
end $$;

set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :manager, 'is_anonymous', true)::text, false) as claims \gset
do $$ begin
  assert public.accept_invite(current_setting('test.code')) = current_setting('test.biz')::uuid, 'joined the business';
end $$;

do $$ begin
  assert (select count(*) from vehicles) = 1, 'manager sees the assigned keke';
  assert (select count(*) from vehicle_costs) = 0, 'manager cannot see what the keke cost';
  assert (select count(*) from expenses) = 0, 'manager cannot see the owner''s expenses';
  assert (select count(*) from businesses) = 1, 'manager sees the business name';
end $$;

-- The link works once.
do $$ begin
  perform public.accept_invite(current_setting('test.code'));
  raise exception 'invite was reusable';
exception when raise_exception then
  if sqlerrm not like 'This link has expired%' then raise; end if;
end $$;

-- The manager says they sent this week's money.
insert into payments (business_id, vehicle_id, week_due, amount, paid_on, recorded_by)
  values (:'biz', :'vehicle', '2026-10-03', 60000, '2026-10-03', public.my_member_id(:'biz'));

-- ...but can't mark it confirmed themselves.
do $$ begin
  insert into payments (business_id, vehicle_id, week_due, amount, paid_on, recorded_by, status)
    values (current_setting('test.biz')::uuid, current_setting('test.vehicle')::uuid, '2026-10-10', 60000, '2026-10-10',
            public.my_member_id(current_setting('test.biz')::uuid), 'confirmed');
  raise exception 'manager confirmed their own payment';
exception when insufficient_privilege then null;
end $$;

do $$ begin
  update payments set status = 'confirmed';
  raise exception 'manager confirmed by update';
exception when insufficient_privilege then null;
end $$;

-- A repair paid from the week's money waits for the owner.
insert into expenses (business_id, vehicle_id, category, amount, spent_on, recorded_by, deducted_from_week)
  values (:'biz', :'vehicle', 'tyres', 15000, '2026-10-01', public.my_member_id(:'biz'), '2026-10-03');

do $$ begin
  insert into expenses (business_id, vehicle_id, category, amount, spent_on, recorded_by, status)
    values (current_setting('test.biz')::uuid, current_setting('test.vehicle')::uuid, 'repair', 1, '2026-10-01',
            public.my_member_id(current_setting('test.biz')::uuid), 'approved');
  raise exception 'manager approved their own expense';
exception when insufficient_privilege then null;
end $$;

do $$ begin
  update vehicles set name = 'Mine now';
  assert (select name from vehicles) = 'Keke 1', 'manager cannot rename the keke';
  insert into waivers (business_id, vehicle_id, week_due) values (current_setting('test.biz')::uuid, current_setting('test.vehicle')::uuid, '2026-10-10');
  raise exception 'manager excused a week';
exception when insufficient_privilege then null;
end $$;

-- ── Someone from outside sees nothing ──
select set_config('request.jwt.claims', json_build_object('sub', :outsider)::text, false) as claims \gset
do $$ begin
  assert (select count(*) from businesses) = 0, 'outsider sees no business';
  assert (select count(*) from payments) = 0, 'outsider sees no payments';
  assert (select count(*) from members) = 0, 'outsider sees no people';
end $$;
do $$ begin
  insert into payments (business_id, vehicle_id, week_due, amount, paid_on)
    values (current_setting('test.biz')::uuid, current_setting('test.vehicle')::uuid, '2026-10-03', 60000, '2026-10-03');
  raise exception 'outsider added a payment';
exception when insufficient_privilege then null;
end $$;

-- ── The owner confirms ──
select set_config('request.jwt.claims', json_build_object('sub', :owner)::text, false) as claims \gset
update payments set status = 'confirmed';
update expenses set status = 'approved' where status = 'pending';
do $$ begin
  assert (select count(*) from payments where status = 'confirmed' and confirmed_at is not null) = 1, 'confirmation is stamped';
  assert (select count(*) from expenses where status = 'approved') = 2, 'owner approves expenses';
end $$;
update payments set status = 'pending';
do $$ begin
  assert (select confirmed_at from payments) is null, 'stamp cleared when unconfirmed';
end $$;

-- The same bank reference can't be recorded twice.
insert into payments (business_id, vehicle_id, week_due, amount, paid_on, status, source, reference)
  values (:'biz', :'vehicle', '2026-10-10', 60000, '2026-10-10', 'confirmed', 'auto', 'TRF-001');
do $$ begin
  insert into payments (business_id, vehicle_id, week_due, amount, paid_on, status, source, reference)
    values (current_setting('test.biz')::uuid, current_setting('test.vehicle')::uuid, '2026-10-10', 60000, '2026-10-10', 'confirmed', 'auto', 'TRF-001');
  raise exception 'duplicate reference accepted';
exception when unique_violation then null;
end $$;

reset role;
\echo 'All access rule checks passed.'
