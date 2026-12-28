-- MomiCore Creator Referral System
-- Safe to review on a feature branch. Do not apply to production until reviewed.
create schema if not exists private;

create table if not exists public.referral_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists referral_codes_code_ci_uidx
  on public.referral_codes (lower(code));

create table if not exists public.referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users(id) on delete cascade,
  referred_user_id uuid not null unique references auth.users(id) on delete cascade,
  referral_code text not null,
  status text not null default 'registered'
    check (status in ('registered', 'verified', 'active')),
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  activated_at timestamptz,
  constraint referrals_no_self_referral check (referrer_id <> referred_user_id)
);

alter table public.referral_codes enable row level security;
alter table public.referrals enable row level security;

drop policy if exists "Users can read their own referral code" on public.referral_codes;
create policy "Users can read their own referral code"
  on public.referral_codes for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own referral code" on public.referral_codes;
create policy "Users can create their own referral code"
  on public.referral_codes for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can read referrals they own" on public.referrals;
create policy "Users can read referrals they own"
  on public.referrals for select to authenticated
  using ((select auth.uid()) = referrer_id or (select auth.uid()) = referred_user_id);

revoke all on public.referral_codes from anon;
revoke all on public.referrals from anon;
grant select, insert on public.referral_codes to authenticated;
grant select on public.referrals to authenticated;

create or replace function private.capture_momicore_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  submitted_code text;
  owner_id uuid;
begin
  submitted_code := nullif(trim(coalesce(new.raw_user_meta_data ->> 'referral_code', '')), '');
  if submitted_code is null then
    return new;
  end if;

  select rc.user_id into owner_id
  from public.referral_codes rc
  where lower(rc.code) = lower(submitted_code)
  limit 1;

  if owner_id is null or owner_id = new.id then
    return new;
  end if;

  insert into public.referrals (
    referrer_id, referred_user_id, referral_code, status, verified_at
  )
  values (
    owner_id,
    new.id,
    submitted_code,
    case when new.email_confirmed_at is not null then 'verified' else 'registered' end,
    new.email_confirmed_at
  )
  on conflict (referred_user_id) do nothing;

  return new;
end;
$$;

create or replace function private.mark_momicore_referral_verified()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    update public.referrals
    set status = case when status = 'active' then 'active' else 'verified' end,
        verified_at = coalesce(verified_at, new.email_confirmed_at)
    where referred_user_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_capture_momicore_referral on auth.users;
create trigger trg_capture_momicore_referral
  after insert on auth.users
  for each row execute function private.capture_momicore_referral();

drop trigger if exists trg_verify_momicore_referral on auth.users;
create trigger trg_verify_momicore_referral
  after update of email_confirmed_at on auth.users
  for each row execute function private.mark_momicore_referral_verified();

revoke all on function private.capture_momicore_referral() from public, anon, authenticated;
revoke all on function private.mark_momicore_referral_verified() from public, anon, authenticated;
