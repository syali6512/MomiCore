-- MomiCore security hardening migration
-- Apply to a staging Supabase project first. This migration intentionally disables
-- client-awarded game coins until rewards are verified by a trusted server process.

begin;

-- 1) Never grant administrator privileges merely because an account is the first signup.
-- No email address or first-signup rule grants administrator privileges.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username text;
  final_username text;
  display_name text;
begin

  base_username := coalesce(
    nullif(trim(new.raw_user_meta_data->>'username'), ''),
    split_part(coalesce(new.email, 'user'), '@', 1)
  );
  base_username := regexp_replace(lower(base_username), '[^a-z0-9_]', '_', 'g');
  final_username := base_username;

  if exists (select 1 from public.profiles where username = final_username) then
    final_username := base_username || '_' || substr(replace(new.id::text, '-', ''), 1, 4);
  end if;

  display_name := coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), final_username);

  insert into public.profiles (id, email, username, name, avatar, is_admin, is_verified, is_confirmed, coins)
  values (
    new.id,
    nullif(lower(trim(coalesce(new.email, ''))), ''),
    final_username,
    display_name,
    coalesce(nullif(new.raw_user_meta_data->>'avatar', ''), ''),
    false,
    false,
    (new.email_confirmed_at is not null),
    1000
  )
  on conflict (id) do update set
    email = coalesce(excluded.email, profiles.email),
    is_confirmed = case when new.email_confirmed_at is not null then true else profiles.is_confirmed end;

  return new;
end;
$$;

-- No signup identity receives administrator privileges automatically. Verify the
-- platform owner's auth.users UUID in Supabase and grant admin explicitly through
-- a controlled dashboard-only operation after this migration.

-- 1a) Protect privileged profile fields on both INSERT and UPDATE.
-- This prevents a direct client INSERT from setting is_admin/is_confirmed/coins.
create or replace function public.protect_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.is_admin := false;
      new.is_verified := false;
      new.is_banned := false;
      new.is_confirmed := false;
      new.coins := 1000;
    else
      new.is_admin := old.is_admin;
      new.is_verified := old.is_verified;
      new.is_banned := old.is_banned;
      new.is_confirmed := old.is_confirmed;
      new.coins := old.coins;
    end if;
  end if;
  return new;
end;
$;

drop trigger if exists trg_protect_profile_columns on public.profiles;
create trigger trg_protect_profile_columns
  before insert or update on public.profiles
  for each row execute function public.protect_profile_sensitive_columns();

-- 2) Notes must be created under the authenticated caller's own identity.
drop policy if exists "Users can create own notes" on public.notes;
create policy "Users can create own notes"
  on public.notes for insert
  to authenticated
  with check (auth.uid() is not null and user_id = auth.uid()::text);

-- 3) Restrict shorts storage objects to a caller-owned top-level folder.
-- Client upload paths are updated in this branch to start with auth.uid().
drop policy if exists "Authenticated upload shorts storage" on storage.objects;
create policy "Authenticated upload shorts storage"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'shorts' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Authenticated update shorts storage" on storage.objects;
create policy "Authenticated update shorts storage"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'shorts' and owner_id = auth.uid()::text)
  with check (bucket_id = 'shorts' and owner_id = auth.uid()::text and (storage.foldername(name))[1] = auth.uid()::text);

-- 4) Disable client-controlled game rewards. A trusted server-side game result
-- verifier must be implemented before this RPC can safely credit wallet coins.
create or replace function public.award_game_reward(
  p_game_name text,
  p_score integer,
  p_coins integer,
  p_description text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'Game rewards are temporarily disabled pending server-side score verification.';
end;
$$;

revoke all on function public.award_game_reward(text, integer, integer, text) from public, anon, authenticated;


-- 5) Disable legacy PIN/passkey login RPCs until they issue real Supabase sessions
-- and perform all credential verification on a trusted server.
revoke all on function public.verify_user_pin(text, text) from public, anon, authenticated;
revoke all on function public.get_passkey_options_for_identifier(text) from public, anon, authenticated;
revoke all on function public.verify_user_passkey(text) from public, anon, authenticated;

-- 6) A caller may only claim pioneer verification for their own account.
-- Admins may perform the operation for another account through the same audited RPC.
create or replace function public.claim_pioneer_verification(p_user_id uuid default auth.uid())
returns table (video_uploads integer, is_verified boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer := 0;
  v_verified boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_user_id is not null and p_user_id <> v_uid and not public.is_admin() then
    raise exception 'You can only claim verification for your own account';
  end if;

  v_uid := coalesce(p_user_id, v_uid);

  select count(*)::integer into v_count
  from public.posts
  where user_id = v_uid
    and media_type = 'video'
    and lower(coalesce(category, '')) not like 'vibe%';

  if v_count >= 5 then
    update public.profiles
    set is_verified = true,
        badge_title = coalesce(nullif(badge_title, ''), 'Pioneer')
    where id = v_uid;

    update public.studios
    set is_verified = true
    where user_id = v_uid;

    v_verified := true;
  else
    select coalesce(pr.is_verified, false) into v_verified
    from public.profiles pr
    where pr.id = v_uid;
  end if;

  return query select v_count, v_verified;
end;
$;

grant execute on function public.claim_pioneer_verification(uuid) to authenticated;

-- 7) Keep profile-field protection compatible with trusted database transactions.
create or replace function public.protect_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then
      new.is_admin := false;
      new.is_verified := false;
      new.is_banned := false;
      new.is_confirmed := false;
      new.coins := 1000;
    else
      -- These two fields remain immutable to ordinary profile owners.
      -- Trusted SECURITY DEFINER wallet/verification functions explicitly set
      -- the transaction-local guard below before making validated changes.
      new.is_admin := old.is_admin;
      new.is_banned := old.is_banned;
      if current_setting('momicore.allow_sensitive_profile_update', true) is distinct from 'on' then
        new.is_verified := old.is_verified;
        new.is_confirmed := old.is_confirmed;
        new.coins := old.coins;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_columns on public.profiles;
create trigger trg_protect_profile_columns
  before insert or update on public.profiles
  for each row execute function public.protect_profile_sensitive_columns();

-- Caller-controlled paid-room prices are not accepted until pricing is server-controlled.
create or replace function public.enter_ludo_paid_room(p_room_name text, p_entry_fee_pkr integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'Paid-room entry is temporarily disabled pending server-controlled room pricing.';
end;
$$;

revoke all on function public.enter_ludo_paid_room(text, integer) from public, anon, authenticated;

-- Trusted transactional wallet functions set a transaction-local guard; direct
-- client profile updates cannot set this guard through the exposed API.
create or replace function public.checkout_cart()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_total_coins integer;
  v_summary text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  perform set_config('momicore.allow_sensitive_profile_update', 'on', true);

  select
    coalesce(floor(sum(p.price * ci.quantity) * 10), 0)::integer,
    coalesce(string_agg(ci.quantity || 'x ' || p.name, ', '), '')
  into v_total_coins, v_summary
  from public.cart_items ci
  join public.products p on p.id = ci.product_id
  where ci.user_id = v_uid;

  if v_total_coins <= 0 then
    raise exception 'Cart is empty';
  end if;

  select * into v_profile from public.profiles where id = v_uid for update;
  if v_profile.coins < v_total_coins then
    raise exception 'Not enough coins in wallet';
  end if;

  update public.profiles
  set coins = coins - v_total_coins
  where id = v_uid
  returning coins into v_profile.coins;

  insert into public.transactions (user_id, username, type, amount_coins, amount_pkr, description, status)
  values (
    v_uid,
    v_profile.username,
    'market_purchase',
    -v_total_coins,
    -(v_total_coins * 10),
    'Market Order: ' || v_summary,
    'completed'
  );

  delete from public.cart_items where user_id = v_uid;

  return v_profile.coins;
end;
$$;

create or replace function public.tip_creator(p_recipient_id uuid, p_amount_coins integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_sender public.profiles;
  v_recipient public.profiles;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  perform set_config('momicore.allow_sensitive_profile_update', 'on', true);
  if p_amount_coins <= 0 then
    raise exception 'Tip amount must be positive';
  end if;
  if v_uid = p_recipient_id then
    raise exception 'Cannot tip yourself';
  end if;

  select * into v_sender from public.profiles where id = v_uid for update;
  if v_sender.coins < p_amount_coins then
    raise exception 'Insufficient PKR balance for tip';
  end if;

  select * into v_recipient from public.profiles where id = p_recipient_id for update;
  if v_recipient is null then
    raise exception 'Recipient creator not found';
  end if;

  update public.profiles set coins = coins - p_amount_coins where id = v_uid;
  update public.profiles set coins = coins + p_amount_coins where id = p_recipient_id;

  insert into public.transactions (user_id, username, type, amount_coins, amount_pkr, description, status)
  values
    (v_uid, v_sender.username, 'market_purchase', -p_amount_coins, -(p_amount_coins * 10), 'Super Thanks Tip to @' || v_recipient.username, 'completed'),
    (p_recipient_id, v_recipient.username, 'game_win', p_amount_coins, p_amount_coins * 10, 'Super Thanks Tip received from @' || v_sender.username, 'completed');

  insert into public.notifications (user_id, type, title, description, avatar)
  values (
    p_recipient_id,
    'like',
    'New Super Thanks Tip!',
    '@' || v_sender.username || ' sent you a tip of ' || p_amount_coins || ' coins (Rs. ' || (p_amount_coins * 10) || ' PKR)!',
    v_sender.avatar
  );

  return v_sender.coins - p_amount_coins;
end;
$$;

create or replace function public.claim_pioneer_verification(p_user_id uuid default auth.uid())
returns table (video_uploads integer, is_verified boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_count integer := 0;
  v_verified boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_user_id is not null and p_user_id <> v_uid and not public.is_admin() then
    raise exception 'You can only claim verification for your own account';
  end if;

  v_uid := coalesce(p_user_id, v_uid);
  perform set_config('momicore.allow_sensitive_profile_update', 'on', true);

  select count(*)::integer into v_count
  from public.posts
  where user_id = v_uid
    and media_type = 'video'
    and lower(coalesce(category, '')) not like 'vibe%';

  if v_count >= 5 then
    update public.profiles
    set is_verified = true,
        badge_title = coalesce(nullif(badge_title, ''), 'Pioneer')
    where id = v_uid;

    update public.studios
    set is_verified = true
    where user_id = v_uid;

    v_verified := true;
  else
    select coalesce(pr.is_verified, false) into v_verified
    from public.profiles pr
    where pr.id = v_uid;
  end if;

  return query select v_count, v_verified;
end;
$$;

grant execute on function public.claim_pioneer_verification(uuid) to authenticated;
grant execute on function public.claim_pioneer_verification(uuid) to authenticated;

-- Sync OTP/magic-link confirmation into the profile without trusting client updates.
create or replace function public.sync_auth_confirmation_to_profile()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $
begin
  if new.email_confirmed_at is not null and old.email_confirmed_at is null then
    update public.profiles
    set is_confirmed = true
    where id = new.id;
  end if;
  return new;
end;
$;

drop trigger if exists trg_sync_auth_confirmation_to_profile on auth.users;
create trigger trg_sync_auth_confirmation_to_profile
  after update of email_confirmed_at on auth.users
  for each row
  when (new.email_confirmed_at is not null and old.email_confirmed_at is null)
  execute function public.sync_auth_confirmation_to_profile();

commit;
