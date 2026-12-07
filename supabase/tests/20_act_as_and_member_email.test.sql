-- Email rules by kind of account (the person-based "Act as" was replaced by demo roles: see 21).
begin;
set search_path = public, extensions, tests;
select plan(2);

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

-- ---- email by kind of account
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
