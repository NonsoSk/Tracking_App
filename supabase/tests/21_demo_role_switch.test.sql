-- "Act as" for demonstrations: the Super Admin switches roles inside a sandbox of demonstration grievances.
begin;
set search_path = public, extensions, tests;
select plan(24);

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
insert into ids values
  ('admin',   tests.create_user('Super Admin', 'Agbonchia', array['super_admin'])),
  ('officer', tests.create_user('Host Officer', null, array['officer'])),
  ('member',  tests.create_user('Ada Member', 'Agbonchia'));
update profiles set email = 'host.officer@indorama.com' where id = (select v from ids where k = 'officer');
select tests.set_scopes((select v from ids where k = 'officer'), '[{"community_type":"HOST"}]');
update settings set value = 'false' where key = 'submission_code_required';
update settings set value = '1' where key = 'monthly_submission_limit';
-- A real grievance from a real member.
select null from app.create_grievance(jsonb_build_object('community_id', tests.community('Agbonchia'), 'description', 'Real concern about the market road',
                            'complainant_name', 'Real Person'), 'app', (select v from ids where k = 'member'), null);
select count(*)::int as real_before from grievances \gset
grant select on ids to authenticated;

-- ---- only the Super Admin can demonstrate
select tests.login((select v from ids where k = 'officer'));
select throws_ok($$select public.demo_start('community_member')$$, '42501', 'act_as_not_allowed', 'only the Super Admin can act as a role');
select tests.logout();

-- ---- acting as a community member
select tests.login((select v from ids where k = 'admin'));
select lives_ok($$select public.demo_start('community_member')$$, 'the Super Admin starts acting as a community member');
select is(public.my_access() -> 'roles', '["community_member"]'::jsonb, 'the app now sees a community member');
select ok(not (public.my_access() -> 'permissions') ? 'users.manage', 'none of the Super Admin powers while acting');
select ok((public.my_access() ->> 'can_demo')::boolean, '... but the app still offers the role switch');
select is(jsonb_array_length(public.my_grievances()), 0, 'real grievances are never shown in a demonstration');
create temp table d1 as select public.submit_grievance(jsonb_build_object('client_submission_id', gen_random_uuid(),
  'community_id', tests.community('Agbonchia'), 'description', 'Demonstration: the borehole is not working')) as r;
select matches((select r ->> 'tracking_id' from d1), '^DEMO-\d{4}-\d{4}$', 'a grievance sent while acting is a demonstration grievance');
select ok((public.submit_grievance(jsonb_build_object('client_submission_id', gen_random_uuid(),
  'community_id', tests.community('Agbonchia'), 'description', 'Demonstration: a second concern')) ->> 'result') = 'created',
  'the monthly limit does not apply to demonstrations');

-- ---- switching to officer: the same demonstration grievance, ready to work on
select lives_ok($$select public.demo_start('officer')$$, 'switch to Officer in Charge');
select is((public.staff_grievance_list('{}') ->> 'total')::int, 2, 'the officer view shows only the demonstration grievances');
select lives_ok(format($$select public.resolve_grievance(%L, 'We repaired the borehole during the demonstration.')$$,
                       (select (r ->> 'id')::uuid from d1)), 'the Super Admin resolves it as an officer');
select throws_ok(format($$select public.resolve_grievance(%L, 'Should not work')$$, (select id from grievances where not is_demo limit 1)),
  'P0002', null, 'real grievances cannot be touched during a demonstration');
select throws_ok($$select public.update_setting('monthly_submission_limit', '5')$$, '42501', null, 'no admin powers while acting');

-- ---- samples; switching to viewer hides complainants' names
select is(public.demo_add_samples(), 8, 'eight sample grievances are added');
select lives_ok($$select public.demo_start('viewer')$$, 'switch to Viewer');
select is((select count(*)::int from grievance_overview where complainant_name like 'Sample:%'), 0,
  'as a Viewer, complainants'' names are hidden');

-- ---- leaving and clearing
select lives_ok($$select public.demo_start('supervisor')$$, 'switch to Supervisor');
select is((public.dashboard_stats('{}') -> 'kpis' ->> 'total')::int, 10, 'the dashboard counts only demonstration grievances');
select lives_ok($$select public.demo_stop()$$, 'leave the demonstration');
select is((public.my_access() -> 'roles') ? 'super_admin', true, 'back to Super Admin');
select is((public.staff_grievance_list('{}') ->> 'total')::int, :real_before, 'outside the demonstration only real grievances are listed');
select tests.logout();

select is((select count(*)::int from notification_deliveries d join notifications n on n.id = d.notification_id
           join grievances g on g.id = n.grievance_id where d.channel = 'email' and g.is_demo), 0, 'no emails about demonstration grievances');
select is((select count(*)::int from audit_logs where action like 'demo.%'), 5, 'every switch and the exit are in the audit log');

select tests.login((select v from ids where k = 'admin'));
select is(public.demo_clear(), 10, '"Clear demo data" deletes all demonstration grievances');
select tests.logout();

select * from finish();
rollback;
