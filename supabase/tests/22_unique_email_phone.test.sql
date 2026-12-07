-- One email address and one phone number per person.
begin;
set search_path = public, extensions, tests;
select plan(6);

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;
insert into ids values
  ('admin', tests.create_user('Super Admin', null, array['super_admin'])),
  ('ada',   tests.create_user('Ada Member', 'Agbonchia')),
  ('obi',   tests.create_user('Obi Member', 'Agbonchia'));

select tests.login((select v from ids where k = 'ada'));
select lives_ok($$select public.update_my_profile('{"email":"ada.member@gmail.com"}')$$, 'a member adds their personal email');
select tests.logout();

select tests.login((select v from ids where k = 'obi'));
select throws_ok($$select public.update_my_profile('{"email":"Ada.Member@Gmail.com"}')$$, '23505', 'email_in_use',
  'another member cannot use the same email (any letter case)');
select lives_ok($$select public.update_my_profile('{"email":"obi@gmail.com"}')$$, 'a different email is fine');
select tests.logout();

select tests.login((select v from ids where k = 'admin'));
select throws_ok($$select public.admin_invite_staff(jsonb_build_object('email','ada.member@gmail.com','full_name','Ada Staff','roles',array['viewer']))$$,
  '23505', 'email_in_use', 'staff cannot be invited with an email someone already has');
select tests.logout();

update profiles set phone = '+2348031110000' where id = (select v from ids where k = 'ada');
select throws_ok($$update profiles set phone = '+2348031110000' where id = (select v from ids where k = 'obi')$$, '23505', 'phone_in_use',
  'two people cannot have the same phone number');
select lives_ok($$update profiles set email = 'ada.member@gmail.com', full_name = 'Ada M' where id = (select v from ids where k = 'ada')$$,
  'a person keeps their own email when other details change');

select * from finish();
rollback;
