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

select public.create_business('Ada Keke', 'Ada', '0812 000 0000', 'OPay · 0812 *** 4567', 'Keke 1', 'LSR 123 XY',
  '2026-10-03', 60000, 4200000, 'Musa', '0803 000 0000') as biz \gset
select id as vehicle from vehicles \gset
select id as musa from members where role = 'manager' \gset

do $$ begin
  assert (select count(*) from vehicles) = 1, 'owner sees the keke';
  assert (select purchase_cost from vehicle_costs) = 4200000, 'owner sees the cost';
  assert (select manager_id from vehicles) = (select id from members where role = 'manager'), 'manager assigned';
  assert (select phone from members where role = 'owner') = '0812 000 0000', 'owner phone kept for WhatsApp';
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
  perform public.create_business('x', 'x', null, '', 'x', null, '2026-10-03', 1, 1, null, null);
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

-- A payment from the manager must come with a receipt photo.
do $$ begin
  insert into payments (business_id, vehicle_id, week_due, amount, paid_on, recorded_by)
    values (current_setting('test.biz')::uuid, current_setting('test.vehicle')::uuid, '2026-10-03', 60000, '2026-10-03',
            public.my_member_id(current_setting('test.biz')::uuid));
  raise exception 'manager payment without a receipt was accepted';
exception when insufficient_privilege or check_violation then null;
end $$;

-- ...and the photo must be stored under this business, not somewhere else.
do $$ begin
  insert into payments (business_id, vehicle_id, week_due, amount, paid_on, recorded_by, receipt)
    values (current_setting('test.biz')::uuid, current_setting('test.vehicle')::uuid, '2026-10-03', 60000, '2026-10-03',
            public.my_member_id(current_setting('test.biz')::uuid), 'storage:someone-else/r.jpg');
  raise exception 'receipt from another folder was accepted';
exception when insufficient_privilege or check_violation then null;
end $$;

-- The manager says they sent this week's money, with the receipt.
insert into payments (business_id, vehicle_id, week_due, amount, paid_on, recorded_by, receipt)
  values (:'biz', :'vehicle', '2026-10-03', 60000, '2026-10-03', public.my_member_id(:'biz'), 'storage:' || :'biz' || '/r1.jpg');

-- The same receipt photo can't back a second payment.
update payments set receipt_hash = 'abc123';
do $$ begin
  insert into payments (business_id, vehicle_id, week_due, amount, paid_on, recorded_by, receipt, receipt_hash)
    values (current_setting('test.biz')::uuid, current_setting('test.vehicle')::uuid, '2026-10-10', 60000, '2026-10-10',
            public.my_member_id(current_setting('test.biz')::uuid), 'storage:' || current_setting('test.biz') || '/r2.jpg', 'abc123');
  raise exception 'a receipt was used twice';
exception when unique_violation then null;
end $$;

-- Then shares it on WhatsApp.
update payments set shared_at = now();
do $$ begin
  assert (select count(*) from payments where shared_at is not null) = 1, 'manager marks it shared';
end $$;

-- The manager can't dodge the receipt rule by relabelling the payment as the owner's.
do $$ begin
  update payments set source = 'owner', receipt = null;
  raise exception 'manager relabelled a payment';
exception when insufficient_privilege or check_violation then null;
end $$;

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

-- A repair paid from the week's money waits for the owner, and needs a photo too.
do $$ begin
  insert into expenses (business_id, vehicle_id, category, amount, spent_on, recorded_by)
    values (current_setting('test.biz')::uuid, current_setting('test.vehicle')::uuid, 'tyres', 15000, '2026-10-01',
            public.my_member_id(current_setting('test.biz')::uuid));
  raise exception 'manager expense without a photo was accepted';
exception when insufficient_privilege then null;
end $$;
insert into expenses (business_id, vehicle_id, category, amount, spent_on, recorded_by, deducted_from_week, receipt)
  values (:'biz', :'vehicle', 'tyres', 15000, '2026-10-01', public.my_member_id(:'biz'), '2026-10-03', 'storage:' || :'biz' || '/e1.jpg');

do $$ begin
  assert (select count(*) from audit_log) = 0, 'manager cannot read the history';
end $$;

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

-- ── The history of changes ──
do $$ begin
  assert (select count(*) from audit_log where table_name = 'payments' and action = 'insert') = 2, 'payments logged';
  assert (select count(*) from audit_log where table_name = 'payments' and action = 'update'
          and old_row ->> 'status' = 'pending' and new_row ->> 'status' = 'confirmed') = 1, 'confirmation logged';
  assert (select count(*) from audit_log where table_name = 'members' and action = 'update' and new_row ->> 'user_id' is not null
          and old_row ->> 'user_id' is null) = 1, 'manager joining logged';
  assert (select actor_member from audit_log where table_name = 'payments' and action = 'insert' order by id limit 1)
         = (select id from members where role = 'manager'), 'records who did it';
end $$;
do $$ begin
  delete from audit_log;
  raise exception 'history was deleted';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  update audit_log set action = 'insert';
  raise exception 'history was edited';
exception when insufficient_privilege then null;
end $$;

-- ── Two-step sign-in ──
reset role;
insert into auth.mfa_factors (user_id, status) values (:owner, 'verified');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :owner, 'aal', 'aal1')::text, false) as claims \gset
do $$ begin
  assert (select count(*) from businesses) = 0, 'password alone shows nothing once two-step is on';
  assert (select count(*) from payments) = 0, 'no payments without the code';
  assert (select count(*) from audit_log) = 0, 'no history without the code';
end $$;
do $$ begin
  update businesses set name = 'Hijacked';
  perform public.create_invite((select id from members limit 1));
  raise exception 'invite made without the code';
exception when raise_exception then
  if sqlerrm not like 'Only the owner can invite%' then raise; end if;
end $$;
do $$ begin
  perform public.delete_account();
  raise exception 'account deleted without the code';
exception when raise_exception then
  if sqlerrm not like 'Enter your two-step%' then raise; end if;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', :owner, 'aal', 'aal2')::text, false) as claims \gset
do $$ begin
  assert (select count(*) from businesses) = 1, 'with the code the owner sees everything';
  assert (select name from businesses) = 'Ada Keke', 'nothing changed without the code';
end $$;

-- ── Signing out the manager's phone ──
update members set user_id = null where role = 'manager';
select set_config('request.jwt.claims', json_build_object('sub', :manager, 'is_anonymous', true)::text, false) as claims \gset
do $$ begin
  assert (select count(*) from payments) = 0, 'signed-out phone sees nothing';
end $$;

-- ── Closing the owner's account deletes the business ──
select set_config('request.jwt.claims', json_build_object('sub', :owner, 'aal', 'aal2')::text, false) as claims \gset
do $$ begin perform public.delete_account(); end $$;
reset role;
do $$ begin
  assert (select count(*) from businesses) = 0, 'business deleted';
  assert (select count(*) from payments) = 0, 'payments deleted';
  assert (select count(*) from audit_log) = 0, 'history deleted with the business';
  assert not exists (select 1 from auth.users where id = '11111111-1111-1111-1111-111111111111'), 'sign-in deleted';
end $$;

\echo 'All access rule checks passed.'
