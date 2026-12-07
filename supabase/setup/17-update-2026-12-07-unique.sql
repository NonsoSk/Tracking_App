-- UPDATE (7 Dec 2026, last): one email address and one phone number per person.
-- Run after 16-update-2026-12-07-demo.sql. Safe to run more than once.

-- =============================================================================
-- One email address and one phone number per person.
--
-- Sign-in addresses (auth) and phone numbers were already unique. This also
-- makes the email on a profile unique (ignoring letter case): a member cannot
-- add an address another member or a staff member already uses, and a staff
-- account or invitation cannot use an address someone already has.
-- Clear errors: "email_in_use", "phone_in_use". Existing duplicates (if any)
-- are left as they are; only new or changed addresses are checked.
-- =============================================================================

create index if not exists profiles_email_lower_idx on public.profiles (lower(email)) where email is not null;

create or replace function app.check_unique_contact() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if nullif(btrim(coalesce(new.email, '')), '') is not null
     and new.email not ilike '%@members.iplgrievance.app'                      -- member login addresses are per phone already
     and (tg_op = 'INSERT' or lower(new.email) is distinct from lower(old.email))
     and exists (select 1 from public.profiles p where lower(p.email) = lower(btrim(new.email)) and p.id <> new.id) then
    raise exception 'email_in_use' using errcode = '23505';
  end if;
  if new.phone is not null and (tg_op = 'INSERT' or new.phone is distinct from old.phone)
     and exists (select 1 from public.profiles p where p.phone = new.phone and p.id <> new.id) then
    raise exception 'phone_in_use' using errcode = '23505';
  end if;
  return new;
end $$;
drop trigger if exists profiles_unique_contact on public.profiles;
create trigger profiles_unique_contact before insert or update of email, phone on public.profiles
  for each row execute function app.check_unique_contact();

-- Inviting staff: refuse an address someone already has, before any email is sent.
create or replace function app.check_invite_email_free() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.profiles p where lower(p.email) = lower(btrim(new.email))) then
    raise exception 'email_in_use' using errcode = '23505';
  end if;
  return new;
end $$;
drop trigger if exists staff_invitations_email_free on public.staff_invitations;
create trigger staff_invitations_email_free before insert on public.staff_invitations
  for each row execute function app.check_invite_email_free();
