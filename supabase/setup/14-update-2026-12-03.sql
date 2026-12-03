-- UPDATE (3 Dec 2026): staff must use a company email (Settings); officers get an email when a grievance is assigned to them.
-- Run after 13-update-2026-10-03.sql. Safe to run more than once.

-- =============================================================================
-- 1. Company email for staff.
--    Settings -> "staff_email_domains" (e.g. "indorama.com, indoramaeleme.com").
--    When set, staff accounts (every staff role except Viewer, which is used for
--    community leaders) can only be created or invited with an address on one
--    of those domains. Existing accounts are not changed; the app marks the
--    ones outside the domains so the Super Admin can replace them.
--    Empty = any address (as before).
--
-- 2. Email to officers when a grievance is assigned to them.
--    Every "assigned to you" alert (new grievance in their communities,
--    reassignment, new responsibility) also queues an email to the officer's
--    account email. The notify-dispatch Edge Function sends it (Brevo or
--    Resend). Settings -> "email_notifications_enabled" switches it off;
--    "app_url" adds a link to the grievance in the email.
-- =============================================================================

insert into public.settings (key, value, description, is_public) values
  ('staff_email_domains', '""', 'Company email domains staff must use, separated by commas, e.g. indorama.com (empty = any email)', false),
  ('email_notifications_enabled', 'true', 'Email officers when a grievance is assigned to them', false),
  ('app_url', '""', 'The portal''s web address, for links in emails, e.g. https://grievance.example.com', false)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- 1. company email
create or replace function app.staff_domains() returns text[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array(
    select lower(btrim(btrim(d), '@')) from regexp_split_to_table(coalesce(app.setting('staff_email_domains') #>> '{}', ''), '[,;\s]+') d
    where btrim(d) <> ''), '{}')
$$;

-- true when no domains are set, or the address is on one of them
create or replace function app.email_domain_allowed(p_email text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select cardinality(app.staff_domains()) = 0
      or lower(split_part(btrim(coalesce(p_email, '')), '@', 2)) = any (app.staff_domains())
$$;

-- Roles that must use a company address: all staff roles except Viewer (community leaders).
create or replace function app.role_needs_company_email(p_role text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.roles where code = p_role and is_staff and code <> 'viewer')
$$;

create or replace function app.check_staff_email_on_role() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_code text := (select code from public.roles where id = new.role_id);
begin
  if app.role_needs_company_email(v_code)
     and not app.email_domain_allowed((select email from public.profiles where id = new.user_id)) then
    raise exception 'email_domain_not_allowed' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists user_roles_company_email on public.user_roles;
create trigger user_roles_company_email before insert on public.user_roles
  for each row execute function app.check_staff_email_on_role();

create or replace function app.check_staff_email_on_invite() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from unnest(new.roles) r where app.role_needs_company_email(r))
     and not app.email_domain_allowed(new.email) then
    raise exception 'email_domain_not_allowed' using errcode = '22023';
  end if;
  return new;
end $$;
drop trigger if exists staff_invitations_company_email on public.staff_invitations;
create trigger staff_invitations_company_email before insert on public.staff_invitations
  for each row execute function app.check_staff_email_on_invite();

-- For the Users screen: the company domains (Super Admin and user managers only).
create or replace function public.staff_email_domains() returns text[]
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  perform app.require_perm('users.manage');
  return app.staff_domains();
end $$;
revoke execute on function public.staff_email_domains() from public, anon;
grant execute on function public.staff_email_domains() to authenticated;

-- ---------------------------------------------------------------- 2. email to officers
create or replace function app.queue_staff_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email text; v_url text := rtrim(btrim(coalesce(app.setting('app_url') #>> '{}', '')), '/');
  v_on boolean := coalesce((app.setting('email_notifications_enabled'))::boolean, true);
begin
  if new.type <> 'officer_assigned' or new.user_id is null then return new; end if;
  select p.email into v_email from public.profiles p
  where p.id = new.user_id and p.is_active
    and p.email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    and p.email not ilike '%@members.iplgrievance.app'
    and exists (select 1 from public.user_roles ur join public.roles r on r.id = ur.role_id
                where ur.user_id = p.id and r.is_staff);
  if v_email is null then return new; end if;

  insert into public.notification_deliveries (notification_id, channel, recipient, provider, template_name, template_params, status, last_error)
  values (new.id, 'email', lower(v_email), 'email', 'officer_assigned',
          jsonb_build_object(
            'subject', new.title || coalesce(' · ' || (select tracking_id from public.grievances where id = new.grievance_id), ''),
            'title', new.title, 'body', new.body,
            'name', (select full_name from public.profiles where id = new.user_id),
            'link', case when v_url = '' then null
                         when new.grievance_id is not null then v_url || '/grievances/' || new.grievance_id
                         else v_url || '/grievances' end),
          case when v_on then 'queued' else 'skipped' end,
          case when v_on then null else 'email_disabled' end);
  return new;
end $$;
drop trigger if exists notifications_queue_staff_email on public.notifications;
create trigger notifications_queue_staff_email after insert on public.notifications
  for each row execute function app.queue_staff_email();
