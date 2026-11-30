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
  );
drop policy if exists "manager edits own pending" on public.payments;
create policy "manager edits own pending" on public.payments for update
  using (status = 'pending' and recorded_by = public.my_member_id(business_id))
  with check (status = 'pending' and recorded_by = public.my_member_id(business_id) and public.manages_vehicle(vehicle_id));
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
create or replace function public.create_business(
  p_name text,
  p_owner_name text,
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
  insert into members (business_id, user_id, name, role) values (b, auth.uid(), p_owner_name, 'owner');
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
  if b is null or not public.is_owner(b) then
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

revoke all on function public.create_business(text, text, text, text, text, date, bigint, bigint, text, text) from public, anon;
revoke all on function public.create_invite(uuid) from public, anon;
revoke all on function public.accept_invite(text) from public, anon;
grant execute on function public.create_business(text, text, text, text, text, date, bigint, bigint, text, text) to authenticated;
grant execute on function public.create_invite(uuid) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.invite_preview(text) to anon, authenticated;

grant select, insert, update, delete on
  public.businesses, public.members, public.vehicles, public.vehicle_costs,
  public.payments, public.expenses, public.waivers, public.invites
  to authenticated;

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
    insert into storage.buckets (id, name, public) values ('receipts', 'receipts', false)
      on conflict (id) do nothing;
    execute 'drop policy if exists "keke receipts read" on storage.objects';
    execute $p$create policy "keke receipts read" on storage.objects for select to authenticated
      using (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid))$p$;
    execute 'drop policy if exists "keke receipts add" on storage.objects';
    execute $p$create policy "keke receipts add" on storage.objects for insert to authenticated
      with check (bucket_id = 'receipts' and public.is_member(((storage.foldername(name))[1])::uuid))$p$;
  end if;
end $$;
