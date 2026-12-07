-- "Act as" (view-only) for the Super Admin, and email rules by kind of account.
begin;
set search_path = public, extensions, tests;
select plan(20);

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
insert into ids values
  ('admin',   tests.create_user('Super Admin', null, array['super_admin'])),
  ('admin2',  tests.create_user('Other Admin', null, array['super_admin'])),
  ('officer', tests.create_user('Host Officer', null, array['officer'])),
  ('member',  tests.create_user('Ada Member', 'Agbonchia'));
select tests.set_scopes((select v from ids where k = 'officer'), '[{"community_type":"HOST"}]');
update settings set value = 'false' where key = 'submission_code_required';
create temp table g as
  select (app.create_grievance(jsonb_build_object('community_id', tests.community('Agbonchia'), 'description', 'Road flooded near the market'),
          'app', (select v from ids where k = 'member'), null)).id;
grant select on g to authenticated;
select app.notify((select v from ids where k = 'member'), 'grievance_comment', 'Update on your grievance', 'A message for the member');

-- A session for someone, optionally with a session id (as Supabase puts in every login token).
create or replace function pg_temp.login_session(p_user uuid, p_session uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated', 'session_id', p_session)::text, true);
  execute 'set local role authenticated';
end $$;

-- ---- who may act as whom
select tests.login((select v from ids where k = 'admin'));
select is(public.can_act_as((select v from ids where k = 'member')) ->> 'full_name', 'Ada Member', 'the Super Admin can act as a community member');
select ok((public.can_act_as((select v from ids where k = 'officer')) -> 'roles') ? 'officer', 'the Super Admin can act as an officer');
select throws_ok(format('select public.can_act_as(%L)', (select v from ids where k = 'admin2')), '42501', 'act_as_super_admin',
  'nobody can act as another Super Admin');
select tests.logout();
select tests.login((select v from ids where k = 'officer'));
select throws_ok(format('select public.can_act_as(%L)', (select v from ids where k = 'member')), '42501', 'act_as_not_allowed',
  'only the Super Admin can act as someone');
select tests.logout();

-- The Edge Function records the session it opened.
select public.act_as_record('11111111-1111-4111-8111-111111111111', (select v from ids where k = 'admin'), (select v from ids where k = 'member'));
select public.act_as_record('22222222-2222-4222-8222-222222222222', (select v from ids where k = 'admin'), (select v from ids where k = 'officer'));
select ok(exists (select 1 from audit_logs where action = 'user.act_as_started'), 'starting is written to the audit log');

-- ---- viewing as the member
select pg_temp.login_session((select v from ids where k = 'member'), '11111111-1111-4111-8111-111111111111');
select is(public.my_access() -> 'acting_as' ->> 'admin_name', 'Super Admin', 'the app knows it is being viewed by the Super Admin');
select ok(not (public.my_access() -> 'permissions') ? 'grievance.create.self', 'no action permissions while viewing');
select is(jsonb_array_length(public.my_grievances()), 1, 'the Super Admin sees the member''s grievances');
select throws_ok($$select public.submit_grievance(jsonb_build_object('client_submission_id', gen_random_uuid(),
  'community_id', tests.community('Agbonchia'), 'description', 'Sent while viewing as someone'))$$, '42501', 'view_only',
  'cannot send a grievance as the member');
select throws_ok(format($$select public.reply_to_grievance(%L, 'A reply while viewing')$$, (select id from g)), '42501', 'view_only',
  'cannot reply as the member');
select throws_ok($$select public.update_my_profile('{"full_name":"Changed Name"}')$$, '42501', 'view_only', 'cannot change the member''s profile');
select lives_ok($$select public.mark_notifications_read()$$, 'opening notifications works ...');
select tests.logout();
select ok(exists (select 1 from notifications where user_id = (select v from ids where k = 'member') and read_at is null),
  '... but does not mark them read for the member');

-- ---- viewing as the officer
select pg_temp.login_session((select v from ids where k = 'officer'), '22222222-2222-4222-8222-222222222222');
select is((public.staff_grievance_list('{}') ->> 'total')::int, 1, 'the Super Admin sees the officer''s grievances');
select throws_ok(format($$select public.resolve_grievance(%L, 'Resolved while viewing')$$, (select id from g)), '42501', 'view_only',
  'cannot resolve as the officer');
select lives_ok($$select public.act_as_end()$$, 'leaving "Act as"');
select tests.logout();
select ok(exists (select 1 from audit_logs where action = 'user.act_as_ended'), 'leaving is written to the audit log');

-- ---- the member's own sessions are unaffected
select pg_temp.login_session((select v from ids where k = 'member'), '33333333-3333-4333-8333-333333333333');
select is((public.submit_grievance(jsonb_build_object('client_submission_id', gen_random_uuid(),
  'community_id', tests.community('Agbonchia'), 'description', 'The member''s own grievance'))) ->> 'result', 'created',
  'the member''s own login can still send grievances');

-- ---- email by kind of account
select tests.logout();
update settings set value = '"indorama.com"' where key = 'staff_email_domains';
select pg_temp.login_session((select v from ids where k = 'member'), '33333333-3333-4333-8333-333333333333');
select throws_ok($$select public.update_my_profile('{"email":"ada@indorama.com"}')$$, '22023', 'member_email_company',
  'a community member cannot use a company email address');
select tests.logout();
update profiles set email = 'host.officer@indorama.com' where id = (select v from ids where k = 'officer');
select tests.login((select v from ids where k = 'officer'));
select throws_ok($$select public.update_my_profile('{"email":"host.officer@gmail.com"}')$$, '22023', 'email_domain_not_allowed',
  'staff cannot change to a personal email address');
select tests.logout();

select * from finish();
rollback;
