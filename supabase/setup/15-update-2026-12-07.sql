-- UPDATE (7 Dec 2026): Super Admin "Act as" (view-only) and email rules by kind of account (members: personal email; staff: company email).
-- Run after 14-update-2026-12-03.sql. Safe to run more than once.

-- =============================================================================
-- 1. "Act as" for the Super Admin (view-only).
--    The Super Admin picks a person (a community member, officer, supervisor,
--    CR staff, viewer or data entry officer) and sees the app exactly as that
--    person does: their screens, their grievances, their communities.
--    * The act-as Edge Function checks the caller (can_act_as), opens a
--      separate login session for that person and records it here
--      (app.act_as_sessions). The Super Admin's own session is kept on their
--      device and restored when they exit.
--    * Such a session is VIEW-ONLY, enforced in the database: only reading
--      permissions count, and every table that holds grievances, people or
--      settings refuses changes (error "view_only"). Opening notifications
--      does not mark them read for the person.
--    * Start and end are written to the audit log. Super Admins cannot be acted as.
--
-- 2. Email rules by kind of account.
--    Staff (every staff role except Viewer) keep their company address
--    (Settings -> Company email domains). Community members use a personal
--    address (e.g. Gmail): a member cannot put a company address on their
--    profile, and staff cannot change theirs to a personal one.
-- =============================================================================

-- ---------------------------------------------------------------- 1. act as
create table if not exists app.act_as_sessions (
  session_id uuid primary key,              -- the auth session (JWT claim session_id) opened for the Super Admin
  admin_id   uuid not null,
  target_id  uuid not null,
  started_at timestamptz not null default now(),
  ended_at   timestamptz
);
alter table app.act_as_sessions enable row level security;
revoke all on app.act_as_sessions from public, anon, authenticated;

create or replace function app.jwt_session_id() returns uuid
language sql stable set search_path = public, pg_temp as $$
  select case when (auth.jwt() ->> 'session_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then (auth.jwt() ->> 'session_id')::uuid end
$$;

-- True in a session opened by "Act as": everything is view-only, for good.
create or replace function app.is_viewing_as() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app.jwt_session_id() is not null
     and exists (select 1 from app.act_as_sessions where session_id = app.jwt_session_id())
$$;

create or replace function app.view_only_perms() returns text[]
language sql immutable as $$
  select array['grievance.read.all','grievance.read.scope','grievance.read.entered','grievance.read.own',
               'grievance.read.contact','codes.view','dashboard.view','export.run','audit.view']
$$;

create or replace function app.has_perm(p_perm text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select (not app.is_viewing_as() or p_perm = any (app.view_only_perms()))
     and (app.is_super_admin() or exists (
       select 1 from public.user_roles ur
       join public.role_permissions rp on rp.role_id = ur.role_id
       join public.profiles p on p.id = ur.user_id
       where ur.user_id = auth.uid() and rp.permission_code = p_perm and p.is_active))
$$;

create or replace function app.require_perm(p_perm text) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if not (p_perm = any (app.view_only_perms())) and app.is_viewing_as() then
    raise exception 'view_only' using errcode = '42501';
  end if;
  if not app.has_perm(p_perm) then raise exception 'not_allowed' using errcode = '42501', detail = p_perm; end if;
end $$;

-- Backstop on every table people's actions change: no change at all in a view-only session.
create or replace function app.block_when_viewing() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if app.is_viewing_as() then
    -- Reading notifications as someone must not mark them read for that person.
    if tg_table_name = 'notifications' and tg_op = 'UPDATE' then return null; end if;
    raise exception 'view_only' using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['grievances','grievance_comments','grievance_actions','grievance_resolutions',
    'grievance_acknowledgements','grievance_assignments','grievance_status_history','grievance_flags','attachments',
    'profiles','user_roles','officer_scopes','submission_codes','settings','staff_invitations','notifications',
    'communities','community_affiliations','community_aliases','grievance_categories','grievance_subcategories',
    'holidays','phone_verifications'] loop
    execute format('drop trigger if exists %1$s_view_only on public.%1$s', t);
    execute format('create trigger %1$s_view_only before insert or update or delete on public.%1$s
                    for each row execute function app.block_when_viewing()', t);
  end loop;
end $$;

-- Can the caller act as this person? Returns what the Edge Function needs.
create or replace function public.can_act_as(p_target uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare p public.profiles; v_email text;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if not app.is_super_admin() or app.is_viewing_as() then raise exception 'act_as_not_allowed' using errcode = '42501'; end if;
  select * into p from public.profiles where id = p_target;
  if p.id is null or p.id = auth.uid() then raise exception 'not_found' using errcode = 'P0002'; end if;
  if app.has_role(p.id, 'super_admin') then raise exception 'act_as_super_admin' using errcode = '42501'; end if;
  if not p.is_active then raise exception 'account_disabled' using errcode = '42501'; end if;
  select email into v_email from auth.users where id = p.id;
  if v_email is null then raise exception 'act_as_no_login' using errcode = '22023'; end if;
  return jsonb_build_object('email', v_email, 'full_name', p.full_name,
    'roles', (select jsonb_agg(r.code order by r.code) from public.user_roles ur join public.roles r on r.id = ur.role_id where ur.user_id = p.id));
end $$;
revoke execute on function public.can_act_as(uuid) from public, anon;
grant execute on function public.can_act_as(uuid) to authenticated;

-- Called by the Edge Function (service role) once the session exists.
create or replace function public.act_as_record(p_session uuid, p_admin uuid, p_target uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into app.act_as_sessions (session_id, admin_id, target_id) values (p_session, p_admin, p_target);
  insert into public.audit_logs (actor_id, actor_role, action, entity, entity_id, new_value)
  values (p_admin, 'super_admin', 'user.act_as_started', 'profiles', p_target::text,
          jsonb_build_object('target', app.profile_name(p_target), 'session_id', p_session));
end $$;
revoke execute on function public.act_as_record(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.act_as_record(uuid, uuid, uuid) to service_role;

-- The Super Admin leaves "Act as".
create or replace function public.act_as_end() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare s app.act_as_sessions;
begin
  update app.act_as_sessions set ended_at = coalesce(ended_at, now())
  where session_id = app.jwt_session_id() returning * into s;
  if s.session_id is not null then
    insert into public.audit_logs (actor_id, actor_role, action, entity, entity_id, new_value)
    values (s.admin_id, 'super_admin', 'user.act_as_ended', 'profiles', s.target_id::text,
            jsonb_build_object('target', app.profile_name(s.target_id), 'minutes', round(extract(epoch from now() - s.started_at) / 60)));
  end if;
end $$;
revoke execute on function public.act_as_end() from public, anon;
grant execute on function public.act_as_end() to authenticated;

-- What the app needs to know about the signed-in person, plus "acting as" details.
create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'is_active', app.is_active_user(),
    'roles', coalesce((select jsonb_agg(r.code order by r.code) from public.user_roles ur
                       join public.roles r on r.id = ur.role_id where ur.user_id = auth.uid()), '[]'),
    'permissions', (select coalesce(jsonb_agg(x order by x), '[]') from (
                      select code as x from public.permissions
                      where app.is_super_admin() or code in (select rp.permission_code from public.user_roles ur
                                                            join public.role_permissions rp on rp.role_id = ur.role_id
                                                            where ur.user_id = auth.uid())) perms
                    where not app.is_viewing_as() or x = any (app.view_only_perms())),
    'acting_as', (select jsonb_build_object('admin_name', app.profile_name(s.admin_id), 'started_at', s.started_at)
                  from app.act_as_sessions s where s.session_id = app.jwt_session_id()))
$$;

-- ---------------------------------------------------------------- 2. email by kind of account
create or replace function app.check_profile_email_kind() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_staff boolean;
begin
  if new.email is not distinct from old.email or nullif(btrim(coalesce(new.email, '')), '') is null
     or auth.uid() is distinct from new.id then
    return new;                                   -- only a person changing their own address is checked
  end if;
  v_staff := exists (select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id
                     where ur.user_id = new.id and app.role_needs_company_email(r.code));
  if v_staff and not app.email_domain_allowed(new.email) then
    raise exception 'email_domain_not_allowed' using errcode = '22023';
  end if;
  if not v_staff and cardinality(app.staff_domains()) > 0
     and lower(split_part(btrim(new.email), '@', 2)) = any (app.staff_domains()) then
    raise exception 'member_email_company' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists profiles_email_kind on public.profiles;
create trigger profiles_email_kind before update of email on public.profiles
  for each row execute function app.check_profile_email_kind();
