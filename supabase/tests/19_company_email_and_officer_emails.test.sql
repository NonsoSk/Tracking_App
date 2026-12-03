-- Company email for staff, and email alerts to officers.
begin;
set search_path = public, extensions, tests;
select plan(10);

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
insert into ids values
  ('admin',   tests.create_user('Super Admin', null, array['super_admin'])),
  ('officer', tests.create_user('Host Officer', null, array['officer'])),
  ('member',  tests.create_user('Ada Member', 'Agbonchia'));
update profiles set email = 'host.officer@indorama.com' where id = (select v from ids where k = 'officer');
select tests.set_scopes((select v from ids where k = 'officer'), '[{"community_type":"HOST"}]');

-- ---- company email
update settings set value = '"indorama.com, indoramaeleme.com"' where key = 'staff_email_domains';
select tests.login((select v from ids where k = 'admin'));
select throws_ok($$select public.admin_invite_staff(jsonb_build_object('email','someone@gmail.com','full_name','Gmail Person','roles',array['officer']))$$,
  '22023', 'email_domain_not_allowed', 'an officer cannot be invited with a personal email');
select lives_ok($$select public.admin_invite_staff(jsonb_build_object('email','ngozi@IndoramaEleme.com','full_name','Ngozi Staff','roles',array['officer']))$$,
  'a company email (any letter case) is accepted');
select lives_ok($$select public.admin_invite_staff(jsonb_build_object('email','chief@yahoo.com','full_name','Chief Leader','roles',array['viewer']))$$,
  'a community leader (Viewer) may use any email');
select throws_ok($$select public.admin_create_staff(jsonb_build_object('email','random@outlook.com','full_name','Random Person',
                    'password','Temporary#2026','roles',array['cr_staff']))$$,
  '22023', 'email_domain_not_allowed', 'a staff account cannot be created with a personal email');
select is(public.staff_email_domains(), array['indorama.com','indoramaeleme.com'], 'the Users screen can read the company domains');
select tests.logout();
select throws_ok($$select app.check_staff_email_on_role()$$, null, null, 'the rule runs only as a trigger');  -- sanity: not callable directly
update settings set value = '""' where key = 'staff_email_domains';
select ok(app.email_domain_allowed('anyone@gmail.com'), 'with no domains set, any email is allowed (as before)');

-- ---- email to the officer when a grievance is assigned
select app.create_grievance(jsonb_build_object('community_id', tests.community('Agbonchia'), 'description', 'Road flooded near the market'),
                            'app', (select v from ids where k = 'member'), null);
select is((select recipient from notification_deliveries d join notifications n on n.id = d.notification_id
           where d.channel = 'email' and n.user_id = (select v from ids where k = 'officer')),
          'host.officer@indorama.com', 'the officer in charge gets an email when a grievance is assigned');
select is((select count(*)::int from notification_deliveries d join notifications n on n.id = d.notification_id
           where d.channel = 'email' and n.user_id = (select v from ids where k = 'member')), 0, 'members get no email from this');
update settings set value = 'false' where key = 'email_notifications_enabled';
select app.create_grievance(jsonb_build_object('community_id', tests.community('Agbonchia'), 'description', 'Second concern about water'),
                            'app', (select v from ids where k = 'member'), null);
select is((select status from notification_deliveries where channel = 'email' order by id desc limit 1), 'skipped',
  'with emails switched off in Settings, nothing is sent');

select * from finish();
rollback;
