-- UPDATE (7 Dec 2026, later): "Act as" becomes a role switch for demonstrations, in a sandbox of DEMO grievances.
-- Replaces the person-based Act as (the act-as Edge Function can be deleted). Run after 15-update-2026-12-07.sql.
-- Safe to run more than once.

-- =============================================================================
-- "Act as" for demonstrations: the Super Admin switches roles.
--
-- Replaces the earlier person-based "Act as" (and its act-as Edge Function,
-- which is no longer needed). The Super Admin picks a ROLE (community member,
-- officer, supervisor, CR staff, viewer, data entry) and uses the app with
-- their own account exactly as that role, and can switch roles at any time,
-- e.g. to show a whole grievance from submission to resolution in a training.
--
-- Demonstration sandbox, so nothing real is touched or shown on screen:
--   * while acting, the Super Admin has only that role's permissions;
--   * only DEMONSTRATION grievances are visible (real ones, and real
--     complainants' names, never appear in front of an audience); anything
--     created while acting is a demonstration grievance (is_demo), numbered
--     DEMO-2026-0001, assigned to the Super Admin, never emailed, never counted
--     in real reports, codes or monthly limits, and invisible outside the demo;
--   * "Add sample grievances" fills the demo with examples; "Clear demo data"
--     deletes it. Starting, switching and leaving are in the audit log.
-- =============================================================================

-- ---------------------------------------------------------------- remove person-based "Act as"
-- (redefined below without it; dropped first where nothing depends on them)
do $$
declare t text;
begin
  foreach t in array array['grievances','grievance_comments','grievance_actions','grievance_resolutions',
    'grievance_acknowledgements','grievance_assignments','grievance_status_history','grievance_flags','attachments',
    'profiles','user_roles','officer_scopes','submission_codes','settings','staff_invitations','notifications',
    'communities','community_affiliations','community_aliases','grievance_categories','grievance_subcategories',
    'holidays','phone_verifications'] loop
    execute format('drop trigger if exists %1$s_view_only on public.%1$s', t);
  end loop;
end $$;
drop function if exists public.can_act_as(uuid);
drop function if exists public.act_as_record(uuid, uuid, uuid);
drop function if exists public.act_as_end();

-- ---------------------------------------------------------------- the demo role
create table if not exists app.demo_roles (
  user_id    uuid primary key,
  role       text not null,
  started_at timestamptz not null default now()
);
alter table app.demo_roles enable row level security;
revoke all on app.demo_roles from public, anon, authenticated;

alter table public.grievances add column if not exists is_demo boolean not null default false;
create index if not exists grievances_demo_idx on public.grievances (created_by) where is_demo;

-- The caller's real Super Admin status (ignores any demo role).
create or replace function app.real_super_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = auth.uid() and r.code = 'super_admin' and p.is_active)
$$;

-- The role the Super Admin is demonstrating, or null.
create or replace function app.demo_role() returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select d.role from app.demo_roles d where d.user_id = auth.uid() and app.real_super_admin()
$$;

create or replace function app.in_demo() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app.demo_role() is not null
$$;
grant execute on function app.in_demo() to authenticated;

-- While demonstrating, the Super Admin is NOT a Super Admin: only the chosen role counts.
create or replace function app.is_super_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app.real_super_admin() and not app.in_demo()
$$;

create or replace function app.has_perm(p_perm text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case when app.in_demo() then exists (
           select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id
           where r.code = app.demo_role() and rp.permission_code = p_perm)
         else app.is_super_admin() or exists (
           select 1 from public.user_roles ur
           join public.role_permissions rp on rp.role_id = ur.role_id
           join public.profiles p on p.id = ur.user_id
           where ur.user_id = auth.uid() and rp.permission_code = p_perm and p.is_active) end
$$;

create or replace function app.require_perm(p_perm text) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '42501'; end if;
  if not app.has_perm(p_perm) then raise exception 'not_allowed' using errcode = '42501', detail = p_perm; end if;
end $$;

drop function if exists app.is_viewing_as();
drop function if exists app.view_only_perms();
drop function if exists app.block_when_viewing();
drop table if exists app.act_as_sessions;

-- Demonstration grievances belong to the demo; real ones to real work.
create or replace function app.demo_visible(g public.grievances) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select g.is_demo = app.in_demo() and (not g.is_demo or g.created_by = auth.uid())
$$;

-- Row security for everything that reads grievances with the caller's rights
-- (lists, details, exports, the officer home): demo and real never mix.
drop policy if exists grievances_demo_sandbox on public.grievances;
create policy grievances_demo_sandbox on public.grievances as restrictive for select to authenticated
  using (is_demo = (select app.in_demo()) and (not is_demo or created_by = (select auth.uid())));

-- Work and dashboards (these run with owner rights, so they check it themselves).
create or replace function app.can_work(g public.grievances) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app.demo_visible(g) and (app.has_perm('grievance.read.all')
      or (app.has_perm('grievance.read.scope')
          and (g.assigned_officer_id = auth.uid()
               or app.in_officer_scope(auth.uid(), g.community_id, g.community_type_id, g.cluster_id))))
$$;

create or replace function app.dashboard_scope_ok(g public.grievances) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select app.demo_visible(g) and (app.has_perm('grievance.read.all') or app.can_work(g))
$$;

-- In a demonstration, every community is "mine" and new grievances come to the Super Admin.
create or replace function app.in_officer_scope(p_officer uuid, p_community uuid, p_type smallint, p_cluster smallint)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select (p_officer = auth.uid() and app.in_demo()) or exists (
    select 1 from public.officer_scopes s
    where s.officer_id = p_officer
      and (s.community_id = p_community
           or s.cluster_id = p_cluster
           or s.community_type_id = p_type
           or exists (select 1 from public.community_affiliations a
                      where a.community_id = p_community and a.active
                        and (a.community_type_id = s.community_type_id or a.cluster_id = s.cluster_id))))
$$;

create or replace function app.pick_officer(p_comm uuid, p_type smallint, p_cluster smallint) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select case when app.in_demo() then auth.uid() else (
    select s.officer_id
    from public.officer_scopes s
    join public.profiles p on p.id = s.officer_id and p.is_active
    where s.auto_assign
      and (s.community_id = p_comm or s.cluster_id = p_cluster or s.community_type_id = p_type)
      and app.has_role(s.officer_id, 'officer')
    order by case when s.community_id is not null then 1 when s.cluster_id is not null then 2 else 3 end,
             (select count(*) from public.grievances g join public.grievance_statuses st on st.id = g.status_id
               where g.assigned_officer_id = s.officer_id and st.is_open and g.archived_at is null and not g.is_demo),
             s.officer_id
    limit 1) end
$$;

-- Anything created during a demonstration is a demonstration grievance.
create or replace function app.grievance_mark_demo() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if app.in_demo() then new.is_demo := true; end if;
  return new;
end $$;
drop trigger if exists grievances_before_demo on public.grievances;            -- runs before grievances_before_write*
create trigger grievances_before_demo before insert on public.grievances
  for each row execute function app.grievance_mark_demo();

-- Real limits and code counts ignore demonstrations.
create or replace function app.code_used_by(p_code uuid, p_user uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select count(*)::int from public.grievances
  where submission_code_id = p_code and complainant_user_id = p_user and not is_demo
$$;

create or replace function app.monthly_left(p_user uuid) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select case when app.monthly_limit() is null or app.in_demo() then null else greatest(0, app.monthly_limit() - (
    select count(*)::int from public.grievances
    where complainant_user_id = p_user and origin = 'app' and not is_demo
      and submitted_at >= (date_trunc('month', now() at time zone app.tz()) at time zone app.tz()))) end
$$;

-- What the app needs to know about the signed-in person (roles follow the demo role).
create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'is_active', app.is_active_user(),
    'roles', case when app.in_demo() then jsonb_build_array(app.demo_role())
                  else coalesce((select jsonb_agg(r.code order by r.code) from public.user_roles ur
                                 join public.roles r on r.id = ur.role_id where ur.user_id = auth.uid()), '[]') end,
    'permissions', case when app.in_demo()
                        then coalesce((select jsonb_agg(rp.permission_code order by rp.permission_code) from public.role_permissions rp
                                       join public.roles r on r.id = rp.role_id where r.code = app.demo_role()), '[]')
                        when app.is_super_admin() then (select jsonb_agg(code order by code) from public.permissions)
                        else coalesce((select jsonb_agg(distinct rp.permission_code) from public.user_roles ur
                                       join public.role_permissions rp on rp.role_id = ur.role_id
                                       where ur.user_id = auth.uid()), '[]') end,
    'can_demo', app.real_super_admin(),
    'demo', (select jsonb_build_object('role', d.role, 'started_at', d.started_at,
                                       'grievances', (select count(*) from public.grievances g where g.is_demo and g.created_by = auth.uid()))
             from app.demo_roles d where d.user_id = auth.uid() and app.real_super_admin()))
$$;

-- ---------------------------------------------------------------- start, switch, stop
create or replace function public.demo_start(p_role text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.real_super_admin() then raise exception 'act_as_not_allowed' using errcode = '42501'; end if;
  if p_role not in ('community_member','officer','supervisor','cr_staff','viewer','data_entry') then
    raise exception 'role_invalid' using errcode = '22023';
  end if;
  insert into app.demo_roles (user_id, role) values (auth.uid(), p_role)
  on conflict (user_id) do update set role = excluded.role;
  perform app.log('demo.role_switched', 'profiles', auth.uid()::text, null, jsonb_build_object('role', p_role));
end $$;

create or replace function public.demo_stop() returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from app.demo_roles where user_id = auth.uid();
  if found then perform app.log('demo.ended', 'profiles', auth.uid()::text); end if;
end $$;

-- Delete this Super Admin's demonstration grievances.
create or replace function public.demo_clear() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if not app.real_super_admin() then raise exception 'act_as_not_allowed' using errcode = '42501'; end if;
  delete from public.grievances where is_demo and created_by = auth.uid();
  get diagnostics n = row_count;
  perform app.log('demo.cleared', 'grievances', null, null, jsonb_build_object('deleted', n));
  return n;
end $$;

-- Fill the demonstration with realistic examples (names are clearly marked as samples).
create or replace function public.demo_add_samples() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s record; g public.grievances; n int := 0; v_comm uuid; v_cat smallint;
begin
  if not app.in_demo() then raise exception 'demo_not_started' using errcode = '22023'; end if;
  for s in select * from (values
    (1, 'HOST',     'The drainage near the market is blocked and the road floods every time it rains.', 'Sample: Ada Okon', 'female', 'IN_PROGRESS'),
    (2, 'HOST',     'Young people in our community need more chances in the refresher training programme.', 'Sample: Tobi Wike', 'male', 'SUBMITTED'),
    (3, 'PIPELINE', 'There is a strong smell near the pipeline right of way close to the farms.', 'Sample: Grace Nwala', 'female', 'RESOLVED'),
    (4, 'PIPELINE', 'The access road to our farmland was damaged during maintenance work.', 'Sample: John Elechi', 'male', 'UNDER_REVIEW'),
    (5, 'INDIRECT', 'The scholarship list for this year has not been shared with the community.', 'Sample: Mercy Ogbu', 'female', 'SUBMITTED'),
    (6, 'INDIRECT', 'The borehole that was installed last year has stopped working.', 'Sample: Peter Ejii', 'male', 'CLOSED'),
    (7, 'JETTY',    'Trucks going to the jetty block the only road to the school every morning.', 'Sample: Esther Akpan', 'female', 'IN_PROGRESS'),
    (8, 'HOST',     'We thank the company for the new health centre and ask for more nurses.', 'Sample: Samuel Osaro', 'male', 'RESOLVED')
  ) x(i, ctype, txt, who, gender, status) loop
    select c.id into v_comm from public.communities c
      join public.community_affiliations a on a.community_id = c.id and a.is_primary and a.active
      join public.community_types t on t.id = a.community_type_id
    where c.active and t.code = s.ctype order by c.name offset (s.i % 3) limit 1;
    if v_comm is null then
      select id into v_comm from public.communities where active order by name limit 1;
    end if;
    select id into v_cat from public.grievance_categories where active order by sort_order, id offset (s.i % 5) limit 1;
    g := app.create_grievance(jsonb_build_object('community_id', v_comm, 'description', s.txt, 'category_id', v_cat,
           'complainant_name', s.who, 'complainant_gender', s.gender,
           'date_received', (current_date - (s.i * 3))::text), 'paper', null, null);
    if s.status <> 'SUBMITTED' then
      update public.grievances set status_id = app.status_id(s.status),
             resolved_at = case when s.status in ('RESOLVED','CLOSED') then now() - interval '1 day' end,
             closed_at = case when s.status = 'CLOSED' then now() end,
             ack_state = case when s.status = 'RESOLVED' then 'pending' when s.status = 'CLOSED' then 'acknowledged' else ack_state end
      where id = g.id;
      insert into public.grievance_status_history (grievance_id, from_status_id, to_status_id, changed_by, note)
      values (g.id, app.status_id('SUBMITTED'), app.status_id(s.status), auth.uid(), 'Sample');
      if s.status in ('RESOLVED','CLOSED') then
        insert into public.grievance_resolutions (grievance_id, details, resolved_by, resolved_at)
        values (g.id, 'We visited the site with the community leaders and fixed the problem. Thank you for raising it.', auth.uid(), now() - interval '1 day');
      end if;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function public.demo_start(text), public.demo_stop(), public.demo_clear(), public.demo_add_samples() from public, anon;
grant execute on function public.demo_start(text), public.demo_stop(), public.demo_clear(), public.demo_add_samples() to authenticated;

-- ---------------------------------------------------------------- existing functions, demo-aware
create or replace function public.submit_grievance(p jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_client uuid;
  v_existing public.grievances;
  c public.submission_codes;
  v_created timestamptz := least(coalesce((p ->> 'client_created_at')::timestamptz, now()), now());
  v_grace interval := make_interval(hours => coalesce((app.setting('code_offline_grace_hours'))::int, 72));
  v_comm uuid := (p ->> 'community_id')::uuid;
  g public.grievances;
begin
  perform app.require_perm('grievance.create.self');
  begin
    v_client := (p ->> 'client_submission_id')::uuid;
  exception when invalid_text_representation then v_client := null;
  end;
  if v_client is null then raise exception 'client_submission_id_required' using errcode = '22023'; end if;

  -- Retry of something the server already has: return the original, never a copy.
  select * into v_existing from public.grievances where client_submission_id = v_client;
  if found then
    if v_existing.complainant_user_id is distinct from auth.uid() then
      raise exception 'client_submission_id_conflict' using errcode = '23505';
    end if;
    return jsonb_build_object('id', v_existing.id, 'tracking_id', v_existing.tracking_id,
                              'submitted_at', v_existing.submitted_at, 'result', 'already_submitted');
  end if;

  -- Monthly limit set by the Super Admin (Settings): counts this calendar month only, nothing carries over.
  if not app.in_demo() and app.monthly_left(auth.uid()) = 0 then
    raise exception 'monthly_limit' using errcode = '22023';
  end if;

  -- Codes switched off by the Super Admin, and none typed: accept without a code.
  if not app.code_required() and nullif(btrim(coalesce(p ->> 'submission_code', '')), '') is null then
    if not exists (select 1 from public.communities where active and id = v_comm) then
      raise exception 'community_invalid' using errcode = '22023';
    end if;
    g := app.create_grievance(p, 'app', auth.uid(), null);
    perform app.notify(auth.uid(), 'grievance_submitted', 'Grievance received',
                       format('Your grievance %s has been received. Keep this tracking ID for reference.', g.tracking_id),
                       g.id, jsonb_build_object('tracking_id', g.tracking_id));
    return jsonb_build_object('id', g.id, 'tracking_id', g.tracking_id, 'submitted_at', g.submitted_at, 'result', 'created');
  end if;

  select * into c from public.submission_codes where code = upper(btrim(p ->> 'submission_code')) for update;
  if not found or c.status = 'draft' then raise exception 'code_invalid' using errcode = '22023'; end if;
  -- The code row lock serialises concurrent retries of the same draft: look again.
  select * into v_existing from public.grievances where client_submission_id = v_client;
  if found and v_existing.complainant_user_id = auth.uid() then
    return jsonb_build_object('id', v_existing.id, 'tracking_id', v_existing.tracking_id,
                              'submitted_at', v_existing.submitted_at, 'result', 'already_submitted');
  end if;
  if c.status = 'deactivated' then raise exception 'code_deactivated' using errcode = '22023'; end if;
  if not app.code_covers(c, v_comm) then raise exception 'code_wrong_community' using errcode = '22023'; end if;
  if c.max_submissions is not null and c.submission_count >= c.max_submissions then
    raise exception 'code_full' using errcode = '22023';
  end if;
  if c.max_per_person is not null and app.code_used_by(c.id, auth.uid()) >= c.max_per_person then
    raise exception 'code_person_limit' using errcode = '22023';
  end if;
  -- Valid now, or drafted while valid and received within the offline grace period.
  if not ((now() >= c.valid_from and now() < c.valid_until)
          or (v_created >= c.valid_from and v_created < c.valid_until and now() < c.valid_until + v_grace)) then
    raise exception '%', case when now() < c.valid_from then 'code_not_yet_valid' else 'code_expired' end
      using errcode = '22023';
  end if;

  g := app.create_grievance(p, 'app', auth.uid(), c.id);
  -- Demonstration grievances never use up a real code.
  if not g.is_demo then
    update public.submission_codes set submission_count = submission_count + 1 where id = c.id;
  end if;

  perform app.notify(auth.uid(), 'grievance_submitted', 'Grievance received',
                     format('Your grievance %s has been received. Keep this tracking ID for reference.', g.tracking_id),
                     g.id, jsonb_build_object('tracking_id', g.tracking_id));

  return jsonb_build_object('id', g.id, 'tracking_id', g.tracking_id, 'submitted_at', g.submitted_at, 'result', 'created');
end $$;

create or replace function public.find_my_grievance(p_tracking_id text) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select id from public.grievances
  where complainant_user_id = auth.uid() and archived_at is null and is_demo = app.in_demo()
    and (tracking_id = upper(btrim(p_tracking_id))
         or former_tracking_id = upper(btrim(p_tracking_id))
         or legacy_tracking_id_norm = upper(regexp_replace(p_tracking_id, '\s', '', 'g')))
  limit 1
$$;

create or replace function public.my_grievances(p_since timestamptz default null) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x order by x.updated_at desc), '[]'::jsonb) from (
    select g.id, g.tracking_id, g.title, g.date_received, g.submitted_at, g.updated_at,
           c.name as community_name, s.code as status_code, s.public_label as status_label,
           s.public_message as status_message, s.tone as status_tone, g.ack_state,
           (s.code = 'RESOLVED' and g.ack_state = 'pending') as needs_acknowledgement,
           cat.public_label as category_label
    from public.grievances g
    join public.grievance_statuses s on s.id = g.status_id
    left join public.communities c on c.id = g.community_id
    left join public.grievance_categories cat on cat.id = g.category_id
    where g.complainant_user_id = auth.uid() and g.archived_at is null and g.is_demo = app.in_demo()
      and (p_since is null or g.updated_at > p_since)
  ) x
$$;

create or replace function public.my_grievance_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare g public.grievances; v jsonb;
begin
  select * into g from public.grievances where id = p_id and complainant_user_id = auth.uid() and archived_at is null
    and is_demo = app.in_demo();
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  select jsonb_build_object(
    'id', g.id, 'tracking_id', g.tracking_id, 'title', g.title, 'description', g.description,
    'desired_resolution', g.desired_resolution, 'suggestions', g.suggestions,
    'date_received', g.date_received, 'submitted_at', g.submitted_at, 'updated_at', g.updated_at,
    'community_name', app.community_name(g.community_id),
    'category_label', (select public_label from public.grievance_categories where id = g.category_id),
    'status_code', s.code, 'status_label', s.public_label, 'status_message', s.public_message, 'status_tone', s.tone,
    'ack_state', g.ack_state, 'resolved_at', g.resolved_at,
    -- Timeline: public labels only; consecutive internal stages collapse into one step.
    'timeline', coalesce((
        select jsonb_agg(jsonb_build_object('label', t.label, 'message', t.message, 'at', t.at, 'code', t.code) order by t.at)
        from (select h.changed_at as at, st.public_label as label, st.public_message as message, st.code,
                     lag(st.public_label) over (order by h.changed_at, h.id) as prev
              from public.grievance_status_history h
              join public.grievance_statuses st on st.id = h.to_status_id
              where h.grievance_id = g.id and h.visible_to_complainant) t
        where t.prev is distinct from t.label), '[]'::jsonb),
    'updates', coalesce((
        select jsonb_agg(jsonb_build_object('body', cm.body, 'at', cm.created_at,
                                            'from', case when cm.kind = 'reply' then 'me' else 'staff' end) order by cm.created_at, cm.id)
        from public.grievance_comments cm where cm.grievance_id = g.id and cm.visibility = 'complainant'), '[]'::jsonb),
    'can_reply', s.code <> 'CLOSED',
    'resolution', (select jsonb_build_object('details', coalesce(r.public_summary, r.details), 'resolved_at', r.resolved_at)
                   from public.grievance_resolutions r where r.grievance_id = g.id and r.is_current),
    'acknowledgement', (select jsonb_build_object('response', a.response, 'reason', a.reason, 'at', a.created_at)
                        from public.grievance_acknowledgements a where a.grievance_id = g.id
                        order by a.created_at desc limit 1))
  into v
  from public.grievance_statuses s where s.id = g.status_id;
  return v;
end $$;

create or replace function app.scan_overdue() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o record; n int := 0;
  v_realert interval := make_interval(hours => coalesce((app.setting('overdue_realert_hours'))::int, 24));
begin
  create temp table if not exists _due (id uuid, tracking_id text, officer uuid, started timestamptz,
                                        community uuid, category smallint) on commit drop;
  truncate _due;
  insert into _due
  select g.id, g.tracking_id, g.assigned_officer_id, g.sla_started_at, g.community_id, g.category_id
  from public.grievances g
  join public.grievance_statuses st on st.id = g.status_id
  where st.is_open and not st.stops_sla and g.archived_at is null and not g.legacy_needs_review and not g.is_demo
    and g.sla_due_at < now()
    and (g.last_overdue_alert_at is null or g.last_overdue_alert_at < now() - v_realert)
  for update of g skip locked;

  update public.grievances g set overdue_since = coalesce(g.overdue_since, g.sla_due_at), last_overdue_alert_at = now()
  from _due d where d.id = g.id;

  for o in select officer, count(*) as cnt from _due where officer is not null group by officer loop
    if o.cnt <= 3 then
      perform app.notify(o.officer, 'grievance_overdue', 'Attention required',
        format('Grievance %s has been unresolved for %s working days. Community: %s. Category: %s.',
               d.tracking_id, app.days_outstanding(d.started), app.community_name(d.community),
               coalesce((select name from public.grievance_categories where id = d.category), 'Not set')),
        d.id, jsonb_build_object('tracking_id', d.tracking_id, 'days', app.days_outstanding(d.started)))
      from _due d where d.officer = o.officer;
    else
      perform app.notify(o.officer, 'grievance_overdue', 'Attention required',
        format('%s grievances assigned to you are past the %s-day limit. Open "Overdue" to see them.',
               o.cnt, coalesce((app.setting('sla_threshold_days'))::int, 3)),
        null, jsonb_build_object('count', o.cnt,
                                 'tracking_ids', (select jsonb_agg(tracking_id order by started) from
                                                    (select tracking_id, started from _due where officer = o.officer
                                                     order by started limit 20) x)));
    end if;
  end loop;
  select count(*) into n from _due;
  return n;
end $$;

create or replace function app.queue_staff_email() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_email text; v_url text := rtrim(btrim(coalesce(app.setting('app_url') #>> '{}', '')), '/');
  v_on boolean := coalesce((app.setting('email_notifications_enabled'))::boolean, true);
begin
  if new.type <> 'officer_assigned' or new.user_id is null then return new; end if;
  -- No emails about demonstration grievances.
  if exists (select 1 from public.grievances where id = new.grievance_id and is_demo) then return new; end if;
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

create or replace function app.grievance_assign_tracking_id() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.is_demo and (new.tracking_id is null or new.tracking_id like '~%') then
    -- Demonstration grievances: DEMO-2026-0001, never a real number.
    insert into public.tracking_counters as c (year, series, last_value) values (extract(year from now())::int, 'DEMO', 1)
    on conflict (year, series) do update set last_value = c.last_value + 1
    returning format('DEMO-%s-%s', year, lpad(last_value::text, 4, '0')) into new.tracking_id;
    return new;
  end if;
  if new.tracking_id is null or new.tracking_id like '~%' then
    new.tracking_id := app.issue_tracking_id(new.community_type_id,
      coalesce(nullif(split_part(coalesce(new.tracking_id, ''), '~', 2), '')::int,
               extract(year from coalesce(new.date_received, (now() at time zone app.tz())::date))::int));
  end if;
  return new;
end $$;
