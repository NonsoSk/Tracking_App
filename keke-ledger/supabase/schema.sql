-- Keke Ledger database.
-- Paste this whole file into the Supabase SQL editor and run it once.
-- It is safe to run again: it only creates what is missing.
--
-- Who can see what:
--   Owners see and change everything in their business.
--   Managers see the kekes assigned to them, their own payments and the
--   expenses they reported. They can only add payments and expenses that wait
--   for the owner to confirm. They never see what the keke cost or the
--   owner's own expenses, so profit stays private.
--   Every payment the manager records must carry a receipt photo.
--   Every change to the books is written to a history nobody can edit or delete.
--   A receipt photo can only back one payment.
--   Owners who turn on two-step sign-in can't be reached with a password alone.

create extension if not exists pgcrypto;

-- ── Tables ──────────────────────────────────────────────────────────────────

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  payout_label text not null default '' check (length(payout_label) <= 80),
  created_at timestamptz not null default now()
);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  name text not null check (length(name) between 1 and 60),
  phone text check (length(phone) <= 20),
  role text not null check (role in ('owner', 'manager')),
  created_at timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, user_id)
);

create table if not exists public.vehicles (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  plate text check (length(plate) <= 20),
  first_due_date date not null,
  -- Weekly amount history, oldest first: [{"from": "2026-01-03", "amount": 60000}]
  rates jsonb not null default '[]' check (jsonb_typeof(rates) = 'array'),
  grace_days int not null default 1 check (grace_days between 0 and 6),
  manager_id uuid,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, business_id),
  foreign key (manager_id, business_id) references public.members (id, business_id) on delete set null (manager_id)
);

-- Kept apart from vehicles so managers can't read it.
create table if not exists public.vehicle_costs (
  vehicle_id uuid primary key references public.vehicles (id) on delete cascade,
  business_id uuid not null references public.businesses (id) on delete cascade,
  purchase_cost bigint not null default 0 check (purchase_cost >= 0)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  vehicle_id uuid not null,
  week_due date not null,
  amount bigint not null check (amount > 0),
  paid_on date not null,
  method text not null default 'opay' check (method in ('opay', 'transfer', 'cash', 'other')),
  note text check (length(note) <= 280),
  receipt text,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  recorded_by uuid,
  source text not null default 'app' check (source in ('app', 'owner', 'auto')),
  -- Bank or wallet reference, so one transfer can't be recorded twice.
  reference text,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (vehicle_id, business_id) references public.vehicles (id, business_id) on delete cascade,
  foreign key (recorded_by, business_id) references public.members (id, business_id) on delete set null (recorded_by),
  unique (business_id, reference)
);
create index if not exists payments_vehicle_week on public.payments (vehicle_id, week_due);
-- When the manager shared the receipt on WhatsApp from the app.
alter table public.payments add column if not exists shared_at timestamptz;
-- Fingerprint of the receipt photo: the same photo can't back two payments.
alter table public.payments add column if not exists receipt_hash text;
create unique index if not exists payments_receipt_hash on public.payments (business_id, receipt_hash) where receipt_hash is not null;

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  vehicle_id uuid not null,
  category text not null check (category in ('repair', 'tyres', 'service', 'papers', 'levy', 'insurance', 'other')),
  amount bigint not null check (amount > 0),
  spent_on date not null,
  note text check (length(note) <= 280),
  receipt text,
  status text not null default 'pending' check (status in ('approved', 'pending', 'rejected')),
  recorded_by uuid,
  -- Set when the manager paid this out of a week's remittance.
  deducted_from_week date,
  created_at timestamptz not null default now(),
  foreign key (vehicle_id, business_id) references public.vehicles (id, business_id) on delete cascade,
  foreign key (recorded_by, business_id) references public.members (id, business_id) on delete set null (recorded_by)
);
create index if not exists expenses_vehicle_date on public.expenses (vehicle_id, spent_on);
alter table public.expenses add column if not exists receipt_hash text;
create unique index if not exists expenses_receipt_hash on public.expenses (business_id, receipt_hash) where receipt_hash is not null;
-- Other names a manager's transfers may arrive under, for matching bank alerts.
alter table public.members add column if not exists payer_names text[] not null default '{}';

create table if not exists public.waivers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  vehicle_id uuid not null,
  week_due date not null,
  reason text check (length(reason) <= 140),
  created_at timestamptz not null default now(),
  foreign key (vehicle_id, business_id) references public.vehicles (id, business_id) on delete cascade,
  unique (vehicle_id, week_due)
);

create table if not exists public.invites (
  code text primary key default encode(gen_random_bytes(12), 'hex'),
  business_id uuid not null,
  member_id uuid not null,
  expires_at timestamptz not null default now() + interval '14 days',
  used_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (member_id, business_id) references public.members (id, business_id) on delete cascade
);

-- Sanity limits and the receipt rule. NOT VALID: rows saved before these rules
-- existed are left alone; every new or changed row must follow them.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'payments_app_needs_receipt') then
    alter table public.payments add constraint payments_app_needs_receipt
      check (source <> 'app' or coalesce(receipt like 'storage:%', false)) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'payments_amount_limit') then
    alter table public.payments add constraint payments_amount_limit check (amount <= 100000000) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'expenses_amount_limit') then
    alter table public.expenses add constraint expenses_amount_limit check (amount <= 100000000) not valid;
  end if;
end $$;

-- ── Helpers used by the access rules ────────────────────────────────────────
-- security definer so they can read members without tripping members' own rules.

create or replace function public.my_member_id(b uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from members where business_id = b and user_id = auth.uid() limit 1
$$;

create or replace function public.is_member(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where business_id = b and user_id = auth.uid())
$$;

create or replace function public.is_owner(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where business_id = b and user_id = auth.uid() and role = 'owner')
$$;

create or replace function public.manages_vehicle(v uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from vehicles join members on members.id = vehicles.manager_id
    where vehicles.id = v and members.user_id = auth.uid()
  )
$$;

-- Two-step sign-in: someone who turned it on must have entered their code
-- in this session (assurance level aal2) before they can read or change anything.
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = public, auth as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;
grant execute on function public.mfa_ok() to authenticated;

-- ── Access rules ────────────────────────────────────────────────────────────

alter table public.businesses enable row level security;
alter table public.members enable row level security;
alter table public.vehicles enable row level security;
alter table public.vehicle_costs enable row level security;
alter table public.payments enable row level security;
alter table public.expenses enable row level security;
alter table public.waivers enable row level security;
alter table public.invites enable row level security;

drop policy if exists "members read" on public.businesses;
create policy "members read" on public.businesses for select using (public.is_member(id));
drop policy if exists "owner edits" on public.businesses;
create policy "owner edits" on public.businesses for update using (public.is_owner(id)) with check (public.is_owner(id));

drop policy if exists "members read" on public.members;
create policy "members read" on public.members for select using (public.is_member(business_id));
drop policy if exists "owner manages" on public.members;
create policy "owner manages" on public.members for all
  using (public.is_owner(business_id)) with check (public.is_owner(business_id));

drop policy if exists "members read" on public.vehicles;
create policy "members read" on public.vehicles for select
  using (public.is_owner(business_id) or public.manages_vehicle(id));
drop policy if exists "owner manages" on public.vehicles;
create policy "owner manages" on public.vehicles for all
  using (public.is_owner(business_id)) with check (public.is_owner(business_id));

drop policy if exists "owner only" on public.vehicle_costs;
create policy "owner only" on public.vehicle_costs for all
  using (public.is_owner(business_id)) with check (public.is_owner(business_id));

drop policy if exists "read" on public.payments;
create policy "read" on public.payments for select
  using (public.is_owner(business_id) or public.manages_vehicle(vehicle_id));
drop policy if exists "owner manages" on public.payments;
create policy "owner manages" on public.payments for all
  using (public.is_owner(business_id)) with check (public.is_owner(business_id));
drop policy if exists "manager adds" on public.payments;
create policy "manager adds" on public.payments for insert
  with check (
    public.manages_vehicle(vehicle_id)
    and recorded_by = public.my_member_id(business_id)
    and status = 'pending' and source = 'app' and confirmed_at is null
    and receipt like 'storage:' || business_id || '/%'
  );
drop policy if exists "manager edits own pending" on public.payments;
create policy "manager edits own pending" on public.payments for update
  using (status = 'pending' and recorded_by = public.my_member_id(business_id))
  with check (
    status = 'pending' and source = 'app' and reference is null
    and recorded_by = public.my_member_id(business_id) and public.manages_vehicle(vehicle_id)
    and receipt like 'storage:' || business_id || '/%'
  );
drop policy if exists "manager removes own pending" on public.payments;
create policy "manager removes own pending" on public.payments for delete
  using (status = 'pending' and recorded_by = public.my_member_id(business_id));

drop policy if exists "read" on public.expenses;
create policy "read" on public.expenses for select
  using (public.is_owner(business_id) or recorded_by = public.my_member_id(business_id));
drop policy if exists "owner manages" on public.expenses;
create policy "owner manages" on public.expenses for all
  using (public.is_owner(business_id)) with check (public.is_owner(business_id));
drop policy if exists "manager adds" on public.expenses;
create policy "manager adds" on public.expenses for insert
  with check (
    public.manages_vehicle(vehicle_id)
    and recorded_by = public.my_member_id(business_id)
    and status = 'pending'
    and receipt like 'storage:' || business_id || '/%'
  );
drop policy if exists "manager edits own pending" on public.expenses;
create policy "manager edits own pending" on public.expenses for update
  using (status = 'pending' and recorded_by = public.my_member_id(business_id))
  with check (status = 'pending' and recorded_by = public.my_member_id(business_id) and public.manages_vehicle(vehicle_id));
drop policy if exists "manager removes own pending" on public.expenses;
create policy "manager removes own pending" on public.expenses for delete
  using (status = 'pending' and recorded_by = public.my_member_id(business_id));

drop policy if exists "read" on public.waivers;
create policy "read" on public.waivers for select
  using (public.is_owner(business_id) or public.manages_vehicle(vehicle_id));
drop policy if exists "owner manages" on public.waivers;
create policy "owner manages" on public.waivers for all
  using (public.is_owner(business_id)) with check (public.is_owner(business_id));

drop policy if exists "owner manages" on public.invites;
create policy "owner manages" on public.invites for all
  using (public.is_owner(business_id)) with check (public.is_owner(business_id));

-- On top of every rule above: no access without the two-step code, for those who use it.
do $$
declare t text;
begin
  foreach t in array array['businesses', 'members', 'vehicles', 'vehicle_costs', 'payments', 'expenses', 'waivers', 'invites'] loop
    execute format('drop policy if exists "two-step sign-in" on public.%I', t);
    execute format('create policy "two-step sign-in" on public.%I as restrictive for all to authenticated
                    using (public.mfa_ok()) with check (public.mfa_ok())', t);
  end loop;
end $$;

-- ── Automatic fields ────────────────────────────────────────────────────────

create or replace function public.stamp_confirmation() returns trigger
language plpgsql as $$
begin
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status is distinct from 'confirmed') then
    new.confirmed_at := coalesce(new.confirmed_at, now());
  elsif new.status <> 'confirmed' then
    new.confirmed_at := null;
  end if;
  return new;
end $$;

drop trigger if exists stamp_confirmation on public.payments;
create trigger stamp_confirmation before insert or update on public.payments
  for each row execute function public.stamp_confirmation();

-- ── Actions the app calls ───────────────────────────────────────────────────

-- First sign-in for an owner: create the business, the owner, the first keke
-- and its manager in one go. Returns the business id.
drop function if exists public.create_business(text, text, text, text, text, date, bigint, bigint, text, text);
create or replace function public.create_business(
  p_name text,
  p_owner_name text,
  p_owner_phone text,
  p_payout_label text,
  p_vehicle_name text,
  p_plate text,
  p_first_due date,
  p_weekly_amount bigint,
  p_purchase_cost bigint,
  p_manager_name text,
  p_manager_phone text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  b uuid;
  m uuid;
  v uuid;
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Sign in with your email first';
  end if;
  insert into businesses (name, payout_label) values (p_name, coalesce(p_payout_label, '')) returning id into b;
  insert into members (business_id, user_id, name, phone, role)
    values (b, auth.uid(), p_owner_name, nullif(trim(p_owner_phone), ''), 'owner');
  if coalesce(trim(p_manager_name), '') <> '' then
    insert into members (business_id, name, phone, role)
      values (b, trim(p_manager_name), nullif(trim(p_manager_phone), ''), 'manager') returning id into m;
  end if;
  insert into vehicles (business_id, name, plate, first_due_date, rates, manager_id)
    values (b, p_vehicle_name, nullif(trim(p_plate), ''), p_first_due,
            jsonb_build_array(jsonb_build_object('from', p_first_due, 'amount', p_weekly_amount)), m)
    returning id into v;
  insert into vehicle_costs (vehicle_id, business_id, purchase_cost) values (v, b, greatest(p_purchase_cost, 0));
  return b;
end $$;

-- The owner makes a one-time link for a manager. Any older unused link for
-- that person stops working.
create or replace function public.create_invite(p_member_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  b uuid;
  c text;
begin
  select business_id into b from members where id = p_member_id;
  if b is null or not public.is_owner(b) or not public.mfa_ok() then
    raise exception 'Only the owner can invite';
  end if;
  delete from invites where member_id = p_member_id and used_at is null;
  insert into invites (business_id, member_id) values (b, p_member_id) returning code into c;
  return c;
end $$;

-- Shown on the join screen before the manager taps "Join".
create or replace function public.invite_preview(p_code text)
returns table (business_name text, member_name text)
language sql stable security definer set search_path = public as $$
  select b.name, m.name
  from invites i join businesses b on b.id = i.business_id join members m on m.id = i.member_id
  where i.code = p_code and i.used_at is null and i.expires_at > now()
$$;

-- The manager's phone claims the invite. Opening a new link on a new phone
-- moves the manager to that phone.
create or replace function public.accept_invite(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  inv invites%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  select * into inv from invites where code = p_code and used_at is null and expires_at > now() for update;
  if not found then
    raise exception 'This link has expired or was already used. Ask for a new one.';
  end if;
  if exists (select 1 from members where business_id = inv.business_id and user_id = auth.uid() and role = 'owner') then
    raise exception 'You are signed in as the owner. Open this link on the manager''s phone.';
  end if;
  update members set user_id = null where business_id = inv.business_id and user_id = auth.uid() and id <> inv.member_id;
  update members set user_id = auth.uid() where id = inv.member_id;
  update invites set used_at = now() where code = inv.code;
  return inv.business_id;
end $$;

-- ── History of changes ──────────────────────────────────────────────────────
-- Written only by the trigger below. There is no way for anyone, owner
-- included, to edit or delete an entry through the app or the API.

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  business_id uuid not null,
  table_name text not null,
  row_id text not null,
  action text not null check (action in ('insert', 'update', 'delete')),
  actor_user uuid,
  actor_member uuid,
  old_row jsonb,
  new_row jsonb,
  at timestamptz not null default now()
);
create index if not exists audit_log_business_at on public.audit_log (business_id, at desc);
alter table public.audit_log enable row level security;
drop policy if exists "owner reads" on public.audit_log;
create policy "owner reads" on public.audit_log for select using (public.is_owner(business_id) and public.mfa_ok());

create or replace function public.log_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  b uuid := coalesce((r ->> 'business_id')::uuid, (r ->> 'id')::uuid);
begin
  if tg_op = 'UPDATE' and to_jsonb(old) = to_jsonb(new) then
    return null;
  end if;
  -- Nothing to keep when the whole business is being deleted.
  if not exists (select 1 from businesses where id = b) then
    return null;
  end if;
  insert into audit_log (business_id, table_name, row_id, action, actor_user, actor_member, old_row, new_row)
  values (b, tg_table_name, coalesce(r ->> 'id', r ->> 'vehicle_id'), lower(tg_op), auth.uid(), public.my_member_id(b),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['businesses', 'members', 'vehicles', 'vehicle_costs', 'payments', 'expenses', 'waivers'] loop
    execute format('drop trigger if exists log_change on public.%I', t);
    execute format('create trigger log_change after insert or update or delete on public.%I
                    for each row execute function public.log_change()', t);
  end loop;
end $$;

-- ── Closing an account ──────────────────────────────────────────────────────
-- Deletes the caller's sign-in. For an owner, also deletes their business and
-- all its records. The app removes receipt photos first.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = public as $$
declare
  b uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in first';
  end if;
  if not public.mfa_ok() then
    raise exception 'Enter your two-step sign-in code first';
  end if;
  for b in select business_id from members where user_id = auth.uid() and role = 'owner' loop
    delete from businesses where id = b;
    delete from audit_log where business_id = b;
  end loop;
  update members set user_id = null where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
revoke all on function public.log_change() from public, anon, authenticated;

revoke all on function public.create_business(text, text, text, text, text, text, date, bigint, bigint, text, text) from public, anon;
revoke all on function public.create_invite(uuid) from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
grant execute on function public.create_business(text, text, text, text, text, text, date, bigint, bigint, text, text) to authenticated;
grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.invite_preview(text) to anon, authenticated;

grant select, insert, update, delete on
  public.businesses, public.members, public.vehicles, public.vehicle_costs,
  public.payments, public.expenses, public.waivers, public.invites
  to authenticated;
grant select on public.audit_log to authenticated;
revoke insert, update, delete, truncate on public.audit_log from authenticated, anon;

-- ── Live updates and receipt photos (Supabase only) ─────────────────────────

do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['payments', 'expenses', 'waivers', 'vehicles', 'members'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;

-- Receipts are stored as <business id>/<file name> in a private bucket.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
      values ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
      on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;
    execute 'drop policy if exists "keke receipts read" on storage.objects';
    execute $p$create policy "keke receipts read" on storage.objects for select to authenticated
      using (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid) and public.mfa_ok())$p$;
    execute 'drop policy if exists "keke receipts add" on storage.objects';
    execute $p$create policy "keke receipts add" on storage.objects for insert to authenticated
      with check (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid) and public.mfa_ok())$p$;
    -- Only the owner can remove photos (used when closing the account).
    execute 'drop policy if exists "keke receipts owner removes" on storage.objects';
    execute $p$create policy "keke receipts owner removes" on storage.objects for delete to authenticated
      using (bucket_id = 'receipts' and public.is_owner(((storage.foldername(name))[1])::uuid) and public.mfa_ok())$p$;
  end if;
end $$;
