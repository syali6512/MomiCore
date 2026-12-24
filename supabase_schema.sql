-- ==============================================================================
-- MoMi App - Complete Supabase PostgreSQL Schema & Row-Level Security (RLS)
-- Run this entire script in your Supabase Dashboard -> SQL Editor
-- ==============================================================================

-- Extensions
create extension if not exists "pgcrypto";

-- ------------------------------------------------------------------------------
-- 1. PROFILES TABLE (1:1 with auth.users)
-- ------------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  name text not null,
  avatar text not null default '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
  bio text not null default 'Exploring MoMi world ✨',
  is_admin boolean not null default false,
  is_verified boolean not null default false,
  badge_title text,
  banner_url text,
  email text,
  is_confirmed boolean not null default false,
  is_banned boolean not null default false,
  coins integer not null default 0 check (coins >= 0),
  followers_count integer not null default 0,
  following_count integer not null default 0,
  likes_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.profiles add column if not exists badge_title text;
alter table public.profiles add column if not exists banner_url text;
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists is_confirmed boolean not null default false;

-- Security-definer helper to check admin status without RLS recursion
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_admin = true and is_banned = false
  );
$$;

-- Prevent non-admin users from altering is_admin, is_verified, is_banned, or coins via raw UPDATE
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

-- Automatically create profile on Supabase Auth sign-up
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

  display_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'name'), ''),
    final_username
  );

  insert into public.profiles (id, email, username, name, avatar, is_admin, is_verified, is_confirmed, coins)
  values (
    new.id,
    nullif(lower(trim(coalesce(new.email, ''))), ''),
    final_username,
    display_name,
    coalesce(nullif(new.raw_user_meta_data->>'avatar', ''), ''),
    -- New accounts never receive privileged roles from their email or signup order.
    false,
    false,
    (new.email_confirmed_at is not null),
    1000
  )
  on conflict (id) do update set
    email = coalesce(excluded.email, profiles.email),
    is_confirmed = profiles.is_confirmed or excluded.is_confirmed;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;

-- Public discovery must never expose private profile columns.
create or replace view public.public_profiles
with (security_barrier = true)
as
select
  id, username, name, avatar, bio, badge_title, banner_url,
  is_verified, followers_count, following_count, likes_count, created_at
from public.profiles
where is_banned = false;

-- Legacy compatibility name is also restricted to the public projection.
drop view if exists public.members;
create or replace view public.members
with (security_barrier = true)
as
select
  id, username, name, avatar, bio, badge_title, banner_url,
  is_verified, followers_count, following_count, likes_count, created_at
from public.public_profiles;

revoke all on public.profiles from anon, authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select on public.public_profiles, public.members to anon, authenticated;

do $$
declare policy_row record;
begin
  for policy_row in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
      and cmd = 'SELECT'
  loop
    execute format('drop policy %I on public.profiles', policy_row.policyname);
  end loop;
end;
$$;
create policy "Profile owner or admin can read private profile"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());


-- Private profile rows are visible only to their owner and administrators.
drop policy if exists "Users can view own profile or admin can view all" on public.profiles;
drop policy if exists "Public read profiles" on public.profiles;
drop policy if exists "Profile owner or admin can read private profile" on public.profiles;
create policy "Profile owner or admin can read private profile"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id or public.is_admin());

drop policy if exists "Users can update own profile or admin can update any" on public.profiles;
create policy "Users can update own profile or admin can update any"
  on public.profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

drop policy if exists "Admins can delete non-owner profiles" on public.profiles;
create policy "Admins can delete non-owner profiles"
  on public.profiles for delete
  using (public.is_admin() and auth.uid() <> id);

-- Administrator access is assigned manually to the verified platform-owner UUID.

-- Minimal safe chat contacts lookup (Verified Content Creators & Admins only)
create or replace function public.get_chat_contacts()
returns table (id uuid, username text, name text, avatar text, is_verified boolean, badge_title text)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.username, p.name, p.avatar, p.is_verified, p.badge_title
  from public.profiles p
  where auth.uid() is not null
    and p.id <> auth.uid()
    and p.is_banned = false
    and (p.is_verified = true or p.is_admin = true)
    and exists (
      select 1 from public.profiles caller
      where caller.id = auth.uid()
        and caller.is_banned = false
        and (caller.is_verified = true or caller.is_admin = true)
    )
  order by p.created_at desc;
$$;

-- ------------------------------------------------------------------------------
-- 2. NOTES, INTERACTIONS & COMMENTS
-- ------------------------------------------------------------------------------
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  author_name text not null,
  author_username text not null,
  author_avatar text not null default '',
  title text not null,
  content text not null,
  images text[] not null default '{}',
  video_url text,
  likes integer not null default 0,
  saves integer not null default 0,
  comments_count integer not null default 0,
  tags text[] not null default '{}',
  created_at timestamptz not null default now()
);

alter table public.notes enable row level security;

-- Public read for community feed and starter showcase notes
drop policy if exists "Users can view own notes" on public.notes;
drop policy if exists "Public read notes" on public.notes;
create policy "Public read notes"
  on public.notes for select
  using (true);

drop policy if exists "Users can create own notes" on public.notes;
create policy "Users can create own notes"
  on public.notes for insert
  with check (auth.uid() is not null or public.is_admin());

drop policy if exists "Users can update own notes" on public.notes;
create policy "Users can update own notes"
  on public.notes for update
  using (auth.uid()::text = user_id or public.is_admin());

drop policy if exists "Users can delete own notes or admin" on public.notes;
create policy "Users can delete own notes or admin"
  on public.notes for delete
  using (auth.uid()::text = user_id or public.is_admin());

create table if not exists public.note_interactions (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  is_liked boolean not null default false,
  is_saved boolean not null default false,
  created_at timestamptz not null default now(),
  unique (note_id, user_id)
);

alter table public.note_interactions enable row level security;

drop policy if exists "Users manage own note interactions" on public.note_interactions;
create policy "Users manage own note interactions"
  on public.note_interactions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.note_comments (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references public.notes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null,
  author_avatar text not null default '',
  text text not null,
  created_at timestamptz not null default now()
);

alter table public.note_comments enable row level security;

drop policy if exists "Users can view own note comments" on public.note_comments;
create policy "Users can view own note comments"
  on public.note_comments for select
  using (
    auth.uid() = user_id
    or exists (select 1 from public.notes n where n.id = note_id and n.user_id = auth.uid())
    or public.is_admin()
  );

drop policy if exists "Users can insert own note comments" on public.note_comments;
create policy "Users can insert own note comments"
  on public.note_comments for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own note comments" on public.note_comments;
create policy "Users can delete own note comments"
  on public.note_comments for delete
  using (auth.uid() = user_id or public.is_admin());

-- ------------------------------------------------------------------------------
-- 3. CHANNELS & LONG VIDEOS
-- ------------------------------------------------------------------------------
create table if not exists public.channels (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users(id) on delete set null,
  handle text unique not null,
  name text not null,
  description text not null default '',
  avatar text not null default '/assets/aistudio/Meta_AI_AQN6E602McVfzsXd-_5r8tgiQWi3YZNJ2E6RO8VxHrhZ4gHO2JuOzu78TNXDzsuw6kwjkNOa97cB-xElgfdqkVqY_20261203_021319_601bbb1e.jpg',
  banner_url text not null default '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
  subscribers_count integer not null default 0 check (subscribers_count >= 0),
  created_at timestamptz not null default now()
);

alter table public.channels enable row level security;

drop policy if exists "Public read access for channels" on public.channels;
create policy "Public read access for channels"
  on public.channels for select
  using (true);

drop policy if exists "Users create own channels" on public.channels;
create policy "Users create own channels"
  on public.channels for insert
  with check (auth.uid() = owner_id);

drop policy if exists "Owners or admin update channels" on public.channels;
create policy "Owners or admin update channels"
  on public.channels for update
  using (auth.uid() = owner_id or public.is_admin());

drop policy if exists "Owners or admin delete channels" on public.channels;
create policy "Owners or admin delete channels"
  on public.channels for delete
  using (auth.uid() = owner_id or public.is_admin());

create table if not exists public.channel_subscriptions (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references public.channels(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (channel_id, user_id)
);

alter table public.channel_subscriptions enable row level security;

drop policy if exists "Users manage own channel subscriptions" on public.channel_subscriptions;
create policy "Users manage own channel subscriptions"
  on public.channel_subscriptions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.long_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  channel_id uuid references public.channels(id) on delete set null,
  channel_name text,
  author_name text not null,
  author_username text not null,
  author_avatar text not null default '',
  title text not null,
  description text not null default '',
  video_url text not null,
  thumbnail_url text not null default '',
  duration integer not null default 0,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  likes integer not null default 0,
  saves integer not null default 0,
  comments_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.long_videos add column if not exists channel_id uuid references public.channels(id) on delete set null;
alter table public.long_videos add column if not exists channel_name text;
alter table public.long_videos alter column user_id drop not null;

alter table public.long_videos enable row level security;

drop policy if exists "Users can view own long videos or admin" on public.long_videos;
drop policy if exists "View approved or own long videos" on public.long_videos;
create policy "View approved or own long videos"
  on public.long_videos for select
  using (status = 'approved' or auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can upload own long videos" on public.long_videos;
create policy "Users can upload own long videos"
  on public.long_videos for insert
  with check (auth.uid() = user_id and status = 'pending');

drop policy if exists "Admin can moderate long videos" on public.long_videos;
create policy "Admin can moderate long videos"
  on public.long_videos for update
  using (public.is_admin());

drop policy if exists "Owners or admin delete long videos" on public.long_videos;
create policy "Owners or admin delete long videos"
  on public.long_videos for delete
  using (auth.uid() = user_id or public.is_admin());

-- ------------------------------------------------------------------------------
-- 4. MARKET PRODUCTS & USER CART ITEMS
-- ------------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  price numeric(10,2) not null check (price >= 0),
  old_price numeric(10,2) not null check (old_price >= 0),
  rating numeric(3,2) not null default 5.0,
  image_url text not null default '',
  description text not null default '',
  sales_count integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.products enable row level security;

drop policy if exists "Authenticated users can browse products" on public.products;
drop policy if exists "Public read access for products" on public.products;
create policy "Public read access for products"
  on public.products for select
  using (true);

drop policy if exists "Admins manage products" on public.products;
create policy "Admins manage products"
  on public.products for all
  using (public.is_admin())
  with check (public.is_admin());

create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity integer not null default 1 check (quantity > 0),
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);

alter table public.cart_items enable row level security;

drop policy if exists "Users manage own cart items" on public.cart_items;
create policy "Users manage own cart items"
  on public.cart_items for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- 5. EASYPAISA DEPOSITS & TRANSACTIONS LEDGER
-- ------------------------------------------------------------------------------
create table if not exists public.easypaisa_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  name text not null,
  amount_pkr integer not null check (amount_pkr > 0),
  tid text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);

alter table public.easypaisa_deposits enable row level security;

drop policy if exists "Users view own deposits or admin" on public.easypaisa_deposits;
create policy "Users view own deposits or admin"
  on public.easypaisa_deposits for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users submit own pending deposits" on public.easypaisa_deposits;
create policy "Users submit own pending deposits"
  on public.easypaisa_deposits for insert
  with check (auth.uid() = user_id and status = 'pending');

drop policy if exists "Admin updates deposits" on public.easypaisa_deposits;
create policy "Admin updates deposits"
  on public.easypaisa_deposits for update
  using (public.is_admin());

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  type text not null check (type in ('deposit', 'game_win', 'game_fee', 'market_purchase', 'admin_grant')),
  amount_coins integer not null,
  amount_pkr integer not null,
  description text not null,
  status text not null default 'completed' check (status in ('completed', 'pending')),
  created_at timestamptz not null default now()
);

alter table public.transactions enable row level security;

drop policy if exists "Users view own transactions or admin" on public.transactions;
create policy "Users view own transactions or admin"
  on public.transactions for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own pending deposit log or admin" on public.transactions;
create policy "Users insert own pending deposit log or admin"
  on public.transactions for insert
  with check ((auth.uid() = user_id and status = 'pending') or public.is_admin());

-- ------------------------------------------------------------------------------
-- 6. GAME SCORES, MESSAGES & NOTIFICATIONS
-- ------------------------------------------------------------------------------
create table if not exists public.game_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  username text not null,
  avatar text not null default '',
  game_name text not null check (game_name in ('memory', 'speed', 'quiz', 'ludo')),
  score integer not null default 0,
  coins_earned integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.game_scores enable row level security;

drop policy if exists "Users view own game scores or admin" on public.game_scores;
create policy "Users view own game scores or admin"
  on public.game_scores for select
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users insert own game scores" on public.game_scores;
create policy "Users insert own game scores"
  on public.game_scores for insert
  with check (auth.uid() = user_id);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  text text not null default '',
  sender_name text not null default 'Member',
  sender_avatar text not null default '',
  image_url text,
  short_id text,
  short_url text,
  short_caption text,
  short_thumb_url text,
  seen_at timestamptz,
  created_at timestamptz not null default now()
);

-- Safe additive upgrades if table already existed
alter table public.messages add column if not exists image_url text;
alter table public.messages add column if not exists short_id text;
alter table public.messages add column if not exists short_url text;
alter table public.messages add column if not exists short_caption text;
alter table public.messages add column if not exists short_thumb_url text;
alter table public.messages add column if not exists seen_at timestamptz;

create index if not exists idx_messages_sender_receiver_created
  on public.messages (sender_id, receiver_id, created_at desc);
create index if not exists idx_messages_receiver_seen
  on public.messages (receiver_id, seen_at)
  where seen_at is null;

alter table public.messages enable row level security;

drop policy if exists "Users read only messages they sent or received" on public.messages;
create policy "Users read only messages they sent or received"
  on public.messages for select
  using (
    (auth.uid() = sender_id or auth.uid() = receiver_id)
    and not exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.is_banned = true
    )
  );

drop policy if exists "Users send messages as themselves" on public.messages;
create policy "Users send messages as themselves"
  on public.messages for insert
  with check (
    auth.uid() = sender_id
    and sender_id <> receiver_id
    and not exists (
      select 1 from public.profiles p
      where p.id = auth.uid() and p.is_banned = true
    )
  );

drop policy if exists "Receivers mark messages as seen" on public.messages;
create policy "Receivers mark messages as seen"
  on public.messages for update
  using (auth.uid() = receiver_id)
  with check (auth.uid() = receiver_id);

-- Enable Realtime updates for Momi Messenger (safe if already added)
do $$
begin
  alter publication supabase_realtime add table public.messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end;
$$;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('like', 'follow', 'comment', 'system')),
  title text not null,
  description text not null,
  read boolean not null default false,
  avatar text,
  created_at timestamptz not null default now()
);

alter table public.notifications enable row level security;

drop policy if exists "Users view own notifications" on public.notifications;
create policy "Users view own notifications"
  on public.notifications for select
  using (auth.uid() = user_id);

drop policy if exists "Users update own notifications" on public.notifications;
create policy "Users update own notifications"
  on public.notifications for update
  using (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- 7. ATOMIC RPC FUNCTIONS (Secure Wallet, Ludo, Checkout & Admin Actions)
-- ------------------------------------------------------------------------------

-- Toggle Note Like
create or replace function public.toggle_note_like(p_note_id uuid)
returns table (is_liked boolean, likes integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_current boolean := false;
  v_next boolean;
  v_likes integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select ni.is_liked into v_current
  from public.note_interactions ni
  where ni.note_id = p_note_id and ni.user_id = v_uid;

  v_next := not coalesce(v_current, false);

  insert into public.note_interactions (note_id, user_id, is_liked)
  values (p_note_id, v_uid, v_next)
  on conflict (note_id, user_id)
  do update set is_liked = v_next;

  update public.notes
  set likes = greatest(0, public.notes.likes + case when v_next then 1 else -1 end)
  where id = p_note_id
  returning public.notes.likes into v_likes;

  return query select v_next, coalesce(v_likes, 0);
end;
$$;

-- Toggle Note Save
create or replace function public.toggle_note_save(p_note_id uuid)
returns table (is_saved boolean, saves integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_current boolean := false;
  v_next boolean;
  v_saves integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select ni.is_saved into v_current
  from public.note_interactions ni
  where ni.note_id = p_note_id and ni.user_id = v_uid;

  v_next := not coalesce(v_current, false);

  insert into public.note_interactions (note_id, user_id, is_saved)
  values (p_note_id, v_uid, v_next)
  on conflict (note_id, user_id)
  do update set is_saved = v_next;

  update public.notes
  set saves = greatest(0, public.notes.saves + case when v_next then 1 else -1 end)
  where id = p_note_id
  returning public.notes.saves into v_saves;

  return query select v_next, coalesce(v_saves, 0);
end;
$$;

-- Add Comment & Increment Counter
create or replace function public.add_note_comment(p_note_id uuid, p_text text)
returns public.note_comments
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_comment public.note_comments;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_profile from public.profiles where id = v_uid;

  insert into public.note_comments (note_id, user_id, author_name, author_avatar, text)
  values (p_note_id, v_uid, coalesce(v_profile.name, 'Creator'), coalesce(v_profile.avatar, ''), trim(p_text))
  returning * into v_comment;

  update public.notes
  set comments_count = comments_count + 1
  where id = p_note_id;

  return v_comment;
end;
$$;

-- Ludo Star Paid Room Entry (20 Rs = 2 Coins)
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
-- Award Game Score & Prize Coins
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
-- Market Cart Checkout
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

-- Tip Creator (Super Thanks / YouTube-like Monetizing Perk)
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

-- Admin Approve Easypaisa Deposit
create or replace function public.admin_approve_deposit(p_deposit_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dep public.easypaisa_deposits;
  v_coins integer;
begin
  if not public.is_admin() then
    raise exception 'Admin privileges required';
  end if;

  select * into v_dep from public.easypaisa_deposits where id = p_deposit_id for update;
  if v_dep is null or v_dep.status <> 'pending' then
    return;
  end if;

  v_coins := floor(v_dep.amount_pkr / 10);

  update public.easypaisa_deposits
  set status = 'approved'
  where id = p_deposit_id;

  update public.profiles
  set coins = coins + v_coins
  where id = v_dep.user_id;

  insert into public.transactions (user_id, username, type, amount_coins, amount_pkr, description, status)
  values (
    v_dep.user_id,
    v_dep.username,
    'deposit',
    v_coins,
    v_dep.amount_pkr,
    'Approved Easypaisa Topup (TID: ' || v_dep.tid || ')',
    'completed'
  );

  insert into public.notifications (user_id, type, title, description)
  values (
    v_dep.user_id,
    'system',
    'Easypaisa Deposit Approved',
    'Rs. ' || v_dep.amount_pkr || ' PKR (' || v_coins || ' coins) added to your wallet.'
  );
end;
$$;

-- Admin Reject Easypaisa Deposit
create or replace function public.admin_reject_deposit(p_deposit_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dep public.easypaisa_deposits;
begin
  if not public.is_admin() then
    raise exception 'Admin privileges required';
  end if;

  select * into v_dep from public.easypaisa_deposits where id = p_deposit_id for update;
  if v_dep is null or v_dep.status <> 'pending' then
    return;
  end if;

  update public.easypaisa_deposits
  set status = 'rejected'
  where id = p_deposit_id;

  insert into public.notifications (user_id, type, title, description)
  values (
    v_dep.user_id,
    'system',
    'Easypaisa Deposit Rejected',
    'Your Easypaisa request (TID: ' || v_dep.tid || ') could not be verified. Contact support if needed.'
  );
end;
$$;

-- Admin Grant Unlimited Credits
create or replace function public.admin_grant_credits(p_target_identifier text, p_amount_coins integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.profiles;
begin
  if not public.is_admin() then
    raise exception 'Admin privileges required';
  end if;

  if p_amount_coins <= 0 then
    raise exception 'Credit amount must be positive';
  end if;

  select * into v_target
  from public.profiles
  where id::text = trim(p_target_identifier) or username = trim(p_target_identifier)
  limit 1;

  if v_target is null then
    raise exception 'Target user not found';
  end if;

  update public.profiles
  set coins = coins + p_amount_coins
  where id = v_target.id;

  insert into public.transactions (user_id, username, type, amount_coins, amount_pkr, description, status)
  values (
    v_target.id,
    v_target.username,
    'admin_grant',
    p_amount_coins,
    p_amount_coins * 10,
    'Admin Grant: Added Credits (+' || p_amount_coins || ' Coins)',
    'completed'
  );
end;
$$;

-- Toggle Channel Subscription
create or replace function public.toggle_channel_subscription(p_channel_id uuid)
returns table (is_subscribed boolean, subscribers_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_exists boolean;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select exists (
    select 1 from public.channel_subscriptions cs
    where cs.channel_id = p_channel_id and cs.user_id = v_uid
  ) into v_exists;

  if v_exists then
    delete from public.channel_subscriptions
    where channel_id = p_channel_id and user_id = v_uid;

    update public.channels
    set subscribers_count = greatest(0, public.channels.subscribers_count - 1)
    where id = p_channel_id
    returning public.channels.subscribers_count into v_count;

    return query select false, coalesce(v_count, 0);
  else
    insert into public.channel_subscriptions (channel_id, user_id)
    values (p_channel_id, v_uid);

    update public.channels
    set subscribers_count = public.channels.subscribers_count + 1
    where id = p_channel_id
    returning public.channels.subscribers_count into v_count;

    return query select true, coalesce(v_count, 0);
  end if;
end;
$$;

-- ------------------------------------------------------------------------------
-- 8. STORE CATALOG ITEMS
-- ------------------------------------------------------------------------------
insert into public.products (id, name, category, price, old_price, rating, image_url, description, sales_count)
values
  (
    '11111111-1111-1111-1111-111111111101',
    'MoMi Limited Edition Noir Crossbody Leather Bag',
    'Fashion',
    199.00,
    299.00,
    4.9,
    '/src/assets/images/market_product_bag_1795994626770.jpg',
    'Crafted from premium Italian calfskin with signature crimson hardware and secure magnetic clasp.',
    1420
  ),
  (
    '11111111-1111-1111-1111-111111111102',
    'MoMi Creator Studio Mechanical Keyboard',
    'Tech',
    129.00,
    179.00,
    4.8,
    '/src/assets/images/rednote_grid_fashion_1795994626965.jpg',
    'Custom hot-swappable tactile switches with crimson ambient backlight and CNC aluminum frame.',
    860
  ),
  (
    '11111111-1111-1111-1111-111111111103',
    'MoMi Aesthetic Studio Collector Set',
    'Lifestyle',
    89.00,
    139.00,
    4.9,
    '/src/assets/images/momi_hero_aesthetic_1795994627860.jpg',
    'Curated creator lifestyle bundle featuring studio ambient lighting and minimalist desk essentials.',
    640
  ),
  (
    '11111111-1111-1111-1111-111111111104',
    'MoMi Noir Streetwear Capsule Hoodie',
    'Fashion',
    79.00,
    115.00,
    4.7,
    '/src/assets/images/rednote_grid_fashion_1795994626965.jpg',
    'Heavyweight 450gsm combed cotton fleece with embroidered MoMi Studio crimson crest.',
    530
  ),
  (
    '11111111-1111-1111-1111-111111111105',
    'MoMi Ludo Star Pro Gold Edition Board Kit',
    'Lifestyle',
    49.00,
    79.00,
    5.0,
    '/assets/aistudio/unnamed_e2efdf1d.png',
    'Collector physical Ludo Star tournament board with magnetic weighted tokens and gold-trim dice.',
    980
  )
on conflict (id) do nothing;

-- ------------------------------------------------------------------------------
-- 9. FEATURED CHANNELS & APPROVED LONG VIDEOS (NO DEFAULT SAMPLE SEEDS)
-- ------------------------------------------------------------------------------
-- Intentionally empty: real Studios and videos are created by users (or optionally by the Owner).

-- ------------------------------------------------------------------------------
-- 10. LIVE PASSKEY (WEBAUTHN) & QUICK PIN AUTHENTICATION
-- ------------------------------------------------------------------------------
create table if not exists public.user_pin_credentials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pin_hash text not null,
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.user_pin_credentials enable row level security;
-- Intentionally no public/user SELECT policy on user_pin_credentials so pin_hash stays server-side only.

create table if not exists public.user_passkeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  credential_id text unique not null,
  public_key_spki text not null,
  device_label text not null default 'Biometric Passkey',
  transports text[] not null default '{}',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.user_passkeys enable row level security;

drop policy if exists "Users view own passkeys" on public.user_passkeys;
create policy "Users view own passkeys"
  on public.user_passkeys for select
  using (auth.uid() = user_id);

drop policy if exists "Users delete own passkeys" on public.user_passkeys;
create policy "Users delete own passkeys"
  on public.user_passkeys for delete
  using (auth.uid() = user_id);

-- Return caller security status (PIN existence + registered passkeys, never pin_hash)
create or replace function public.get_my_security_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_pin_updated timestamptz;
  v_passkeys jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('has_pin', false, 'pin_updated_at', null, 'passkeys', '[]'::jsonb);
  end if;

  select updated_at into v_pin_updated
  from public.user_pin_credentials
  where user_id = v_uid;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', k.id,
        'credentialId', k.credential_id,
        'deviceLabel', k.device_label,
        'createdAt', k.created_at,
        'lastUsedAt', k.last_used_at
      )
      order by k.created_at desc
    ),
    '[]'::jsonb
  )
  into v_passkeys
  from public.user_passkeys k
  where k.user_id = v_uid;

  return jsonb_build_object(
    'has_pin', v_pin_updated is not null,
    'pin_updated_at', v_pin_updated,
    'passkeys', v_passkeys
  );
end;
$$;

-- Set or update 4-6 digit Quick PIN using bcrypt
create or replace function public.set_user_pin(p_pin text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_clean_pin text := trim(coalesce(p_pin, ''));
begin
  if v_uid is null then
    raise exception 'Please sign in with your account first to set a PIN.';
  end if;

  if v_clean_pin !~ '^\d{4,6}$' then
    raise exception 'PIN must be 4 to 6 numeric digits.';
  end if;

  insert into public.user_pin_credentials (user_id, pin_hash, failed_attempts, locked_until, updated_at)
  values (v_uid, crypt(v_clean_pin, gen_salt('bf', 10)), 0, null, now())
  on conflict (user_id) do update set
    pin_hash = excluded.pin_hash,
    failed_attempts = 0,
    locked_until = null,
    updated_at = now();
end;
$$;

-- Remove Quick PIN
create or replace function public.remove_user_pin()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  delete from public.user_pin_credentials where user_id = auth.uid();
end;
$$;

-- Live PIN login verification with brute-force lockout protection
create or replace function public.verify_user_pin(p_identifier text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, auth
as $$
declare
  v_ident text := lower(trim(coalesce(p_identifier, '')));
  v_pin text := trim(coalesce(p_pin, ''));
  v_profile public.profiles;
  v_email text;
  v_cred public.user_pin_credentials;
  v_attempts integer;
begin
  if v_ident = '' then
    raise exception 'Enter your email or username.';
  end if;
  if v_pin !~ '^\d{4,6}$' then
    raise exception 'PIN must be 4 to 6 digits.';
  end if;

  select p.*, u.email
  into v_profile
  from public.profiles p
  join auth.users u on u.id = p.id
  where lower(u.email) = v_ident or lower(p.username) = v_ident
  limit 1;

  if v_profile.id is null then
    raise exception 'Invalid account or PIN.';
  end if;

  select u.email into v_email from auth.users u where u.id = v_profile.id;

  if v_profile.is_banned then
    raise exception 'This account has been suspended by an administrator.';
  end if;

  select * into v_cred
  from public.user_pin_credentials
  where user_id = v_profile.id
  for update;

  if v_cred.user_id is null then
    raise exception 'No Quick PIN is configured for this account yet. Sign in with password or passkey first.';
  end if;

  if v_cred.locked_until is not null and v_cred.locked_until > now() then
    raise exception 'PIN temporarily locked after repeated wrong attempts. Try again in a few minutes.';
  end if;

  if crypt(v_pin, v_cred.pin_hash) <> v_cred.pin_hash then
    v_attempts := coalesce(v_cred.failed_attempts, 0) + 1;
    update public.user_pin_credentials
    set
      failed_attempts = v_attempts,
      locked_until = case when v_attempts >= 5 then now() + interval '5 minutes' else null end
    where user_id = v_profile.id;
    raise exception 'Invalid account or PIN.';
  end if;

  update public.user_pin_credentials
  set failed_attempts = 0, locked_until = null
  where user_id = v_profile.id;

  return jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'email', v_email
  );
end;
$$;

-- PIN/passkey login is disabled until it can issue a real Supabase session
-- and perform credential verification entirely on a trusted server.
revoke all on function public.verify_user_pin(text, text) from public, anon, authenticated;
revoke all on function public.get_passkey_options_for_identifier(text) from public, anon, authenticated;
revoke all on function public.verify_user_passkey(text) from public, anon, authenticated;

-- Register a WebAuthn Passkey for the signed-in account
create or replace function public.register_user_passkey(
  p_credential_id text,
  p_public_key_spki text,
  p_device_label text default 'Biometric Passkey',
  p_transports text[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Please sign in with your account first to register a passkey.';
  end if;

  if trim(coalesce(p_credential_id, '')) = '' or trim(coalesce(p_public_key_spki, '')) = '' then
    raise exception 'Invalid passkey credential payload.';
  end if;

  insert into public.user_passkeys (user_id, credential_id, public_key_spki, device_label, transports)
  values (
    v_uid,
    trim(p_credential_id),
    trim(p_public_key_spki),
    coalesce(nullif(trim(p_device_label), ''), 'Biometric Passkey'),
    coalesce(p_transports, '{}')
  )
  on conflict (credential_id) do update set
    public_key_spki = excluded.public_key_spki,
    device_label = excluded.device_label,
    transports = excluded.transports
  returning id into v_id;

  return v_id;
end;
$$;

-- Delete one of caller's Passkeys
create or replace function public.delete_user_passkey(p_passkey_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required.';
  end if;
  delete from public.user_passkeys where id = p_passkey_id and user_id = auth.uid();
end;
$$;

-- Generate server-side WebAuthn challenge + optional credential filter
create or replace function public.get_passkey_options_for_identifier(p_identifier text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, auth
as $$
declare
  v_ident text := lower(trim(coalesce(p_identifier, '')));
  v_challenge text;
  v_cred_ids text[] := '{}';
begin
  v_challenge := replace(replace(replace(encode(gen_random_bytes(32), 'base64'), '+', '-'), '/', '_'), '=', '');

  if v_ident <> '' then
    select coalesce(array_agg(k.credential_id), '{}')
    into v_cred_ids
    from public.user_passkeys k
    join public.profiles p on p.id = k.user_id
    join auth.users u on u.id = k.user_id
    where lower(u.email) = v_ident or lower(p.username) = v_ident;
  end if;

  return jsonb_build_object(
    'challenge', v_challenge,
    'credential_ids', v_cred_ids
  );
end;
$$;

-- Verify live WebAuthn Passkey credential & return public key for assertion check
create or replace function public.verify_user_passkey(p_credential_id text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_key public.user_passkeys;
  v_profile public.profiles;
  v_email text;
begin
  select * into v_key
  from public.user_passkeys
  where credential_id = trim(coalesce(p_credential_id, ''))
  limit 1;

  if v_key.id is null then
    raise exception 'Passkey not recognized. Register a passkey in Settings or sign in with password/PIN.';
  end if;

  select * into v_profile from public.profiles where id = v_key.user_id;
  select u.email into v_email from auth.users u where u.id = v_key.user_id;

  if v_profile.id is null or v_profile.is_banned then
    raise exception 'Account is unavailable or suspended.';
  end if;

  update public.user_passkeys set last_used_at = now() where id = v_key.id;

  return jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'email', v_email,
    'public_key_spki', v_key.public_key_spki
  );
end;
$$;

grant execute on function public.get_my_security_status() to authenticated;
grant execute on function public.set_user_pin(text) to authenticated;
grant execute on function public.remove_user_pin() to authenticated;
grant execute on function public.register_user_passkey(text, text, text, text[]) to authenticated;
grant execute on function public.delete_user_passkey(uuid) to authenticated;
grant execute on function public.verify_user_pin(text, text) to anon, authenticated;
grant execute on function public.get_passkey_options_for_identifier(text) to anon, authenticated;
grant execute on function public.verify_user_passkey(text) to anon, authenticated;

-- ------------------------------------------------------------------------------
-- 11. LIVE EVENT / LAUNCH COUNTDOWN SETTINGS
-- ------------------------------------------------------------------------------
create table if not exists public.app_countdown (
  id text primary key default 'primary',
  title text not null default 'MomiCore Live Countdown',
  subtitle text not null default 'Set the exact ending date & time in Admin Studio or on this banner.',
  ends_at timestamptz not null default (now() + interval '7 days'),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.app_countdown enable row level security;

drop policy if exists "Public read countdown" on public.app_countdown;
create policy "Public read countdown"
  on public.app_countdown for select
  using (true);

drop policy if exists "Admins manage countdown" on public.app_countdown;
create policy "Admins manage countdown"
  on public.app_countdown for all
  using (public.is_admin())
  with check (public.is_admin());

insert into public.app_countdown (id, title, subtitle, ends_at, is_active)
values (
  'primary',
  'MomiCore Live Countdown',
  'Scheduled countdown ending time (editable live by Owner).',
  now() + interval '7 days',
  true
)
on conflict (id) do nothing;

-- ------------------------------------------------------------------------------
-- 12. NO-COPYRIGHT (ROYALTY-FREE) VIDEO & AUDIO LIBRARY
-- ------------------------------------------------------------------------------
create table if not exists public.royalty_free_media (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  media_type text not null check (media_type in ('video', 'audio')),
  title text not null,
  category text not null default 'General',
  creator_name text not null default 'MomiCore Studio',
  license text not null default 'CC0 · No Copyright',
  duration_seconds integer not null default 30,
  media_url text not null,
  thumbnail_url text,
  bpm integer,
  mood text,
  created_at timestamptz not null default now()
);

alter table public.royalty_free_media enable row level security;

drop policy if exists "Public read royalty free media" on public.royalty_free_media;
create policy "Public read royalty free media"
  on public.royalty_free_media for select
  using (true);

drop policy if exists "Authenticated insert royalty free media" on public.royalty_free_media;
drop policy if exists "Admins insert royalty free media" on public.royalty_free_media;
create policy "Admins insert royalty free media"
  on public.royalty_free_media for insert
  with check (public.is_admin());

drop policy if exists "Admins update royalty free media" on public.royalty_free_media;
create policy "Admins update royalty free media"
  on public.royalty_free_media for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Owners or admin delete royalty free media" on public.royalty_free_media;
drop policy if exists "Admins delete royalty free media" on public.royalty_free_media;
create policy "Admins delete royalty free media"
  on public.royalty_free_media for delete
  using (public.is_admin());

-- ------------------------------------------------------------------------------
-- 13. WAITLIST EMAILS (PII PROTECTED — ANON INSERT ONLY, ADMIN READ/MANAGE)
-- ------------------------------------------------------------------------------
create table if not exists public.waitlist_emails (
  id uuid primary key default gen_random_uuid(),
  creator_name text not null default 'MomiCore Creator',
  email text not null unique check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz not null default now()
);

alter table public.waitlist_emails add column if not exists creator_name text not null default 'MomiCore Creator';
alter table public.waitlist_emails enable row level security;

drop policy if exists "Anyone can join waitlist" on public.waitlist_emails;
create policy "Anyone can join waitlist"
  on public.waitlist_emails for insert
  to anon, authenticated
  with check (char_length(trim(email)) >= 5 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');

drop policy if exists "Admins read waitlist emails" on public.waitlist_emails;
create policy "Admins read waitlist emails"
  on public.waitlist_emails for select
  using (public.is_admin());

drop policy if exists "Admins update waitlist emails" on public.waitlist_emails;
create policy "Admins update waitlist emails"
  on public.waitlist_emails for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins delete waitlist emails" on public.waitlist_emails;
create policy "Admins delete waitlist emails"
  on public.waitlist_emails for delete
  using (public.is_admin());

-- ------------------------------------------------------------------------------
-- 14. CREATOR VIDEO SUBMISSIONS (PII PROTECTED — ANON INSERT ONLY, ADMIN REVIEW)
-- ------------------------------------------------------------------------------
create table if not exists public.video_submissions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) > 0),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  video_link text not null check (video_link ~* '^https?://.+'),
  niche text not null default 'General',
  status text not null default 'pending' check (status in ('pending', 'reviewed', 'approved')),
  created_at timestamptz not null default now()
);

alter table public.video_submissions enable row level security;

drop policy if exists "Anyone can submit video link as pending" on public.video_submissions;
create policy "Anyone can submit video link as pending"
  on public.video_submissions for insert
  to anon, authenticated
  with check (
    status = 'pending'
    and char_length(trim(name)) > 0
    and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    and video_link ~* '^https?://.+'
  );

drop policy if exists "Admins read video submissions" on public.video_submissions;
create policy "Admins read video submissions"
  on public.video_submissions for select
  using (public.is_admin());

drop policy if exists "Admins update video submissions" on public.video_submissions;
create policy "Admins update video submissions"
  on public.video_submissions for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins delete video submissions" on public.video_submissions;
create policy "Admins delete video submissions"
  on public.video_submissions for delete
  using (public.is_admin());

-- ------------------------------------------------------------------------------
-- 15. LANDING SHOWCASE USERS (PUBLIC READ, ADMIN/OWNER WRITE)
-- ------------------------------------------------------------------------------
create table if not exists public.landing_showcase_users (
  id text primary key,
  username text not null,
  name text not null,
  avatar text not null default '',
  role text not null default 'Original Creator',
  category text not null,
  bio text not null default '',
  default_cover text not null default '',
  sample_title text not null default '',
  sample_content text not null default '',
  is_verified boolean not null default true,
  is_monetized boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.landing_showcase_users enable row level security;

drop policy if exists "Public read landing showcase users" on public.landing_showcase_users;
create policy "Public read landing showcase users"
  on public.landing_showcase_users for select
  using (true);

drop policy if exists "Admins manage landing showcase users" on public.landing_showcase_users;
create policy "Admins manage landing showcase users"
  on public.landing_showcase_users for all
  using (public.is_admin())
  with check (public.is_admin());

-- ------------------------------------------------------------------------------
-- 16. VERIFY & MONETIZED CREATOR DIRECTORY (PUBLIC READ, ADMIN/OWNER WRITE)
-- ------------------------------------------------------------------------------
create table if not exists public.landing_creator_directory (
  id text primary key,
  creator text not null,
  status text not null default 'Verified Partner',
  monetized text not null default 'Monetized',
  created_at timestamptz not null default now()
);

alter table public.landing_creator_directory enable row level security;

drop policy if exists "Public read creator directory" on public.landing_creator_directory;
create policy "Public read creator directory"
  on public.landing_creator_directory for select
  using (true);

drop policy if exists "Admins manage creator directory" on public.landing_creator_directory;
create policy "Admins manage creator directory"
  on public.landing_creator_directory for all
  using (public.is_admin())
  with check (public.is_admin());

-- ------------------------------------------------------------------------------
-- 17. PUBLIC POSTS / SHORTS FEED (SINGLE SHARED SOURCE OF TRUTH IN SUPABASE)
-- ------------------------------------------------------------------------------
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  profile_id text,
  author_name text not null default 'MomiCore Creator',
  author_username text not null default 'creator',
  author_avatar text not null default '/assets/aistudio/momiroot_custom_logo.jpg',
  author_cover text default '/media/posters/poster_cinema_horizon.jpg',
  author_bio text default 'MomiCore Creator',
  author_is_verified boolean not null default false,
  media_type text not null default 'image' check (media_type in ('image', 'video')),
  media_url text not null,
  thumbnail_url text,
  caption text not null default '',
  category text not null default 'General',
  duration_seconds integer not null default 0,
  likes_count integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_posts_created_at_desc on public.posts (created_at desc);
create index if not exists idx_posts_user_id on public.posts (user_id);

alter table public.posts enable row level security;

-- Public SELECT allowed for ALL users (no user_id filter)
drop policy if exists "Public read posts" on public.posts;
create policy "Public read posts"
  on public.posts for select
  using (true);

drop policy if exists "Authenticated users insert own posts" on public.posts;
create policy "Authenticated users insert own posts"
  on public.posts for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users update own posts or admin" on public.posts;
create policy "Users update own posts or admin"
  on public.posts for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users delete own posts or admin" on public.posts;
create policy "Users delete own posts or admin"
  on public.posts for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- Shared Post Likes
create table if not exists public.post_likes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  visitor_key text not null,
  user_id uuid references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, visitor_key)
);

alter table public.post_likes enable row level security;

drop policy if exists "Public read post likes" on public.post_likes;
create policy "Public read post likes"
  on public.post_likes for select
  using (true);

create or replace function public.toggle_post_like(p_post_id uuid, p_visitor_key text)
returns table (is_liked boolean, likes_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := coalesce(nullif(trim(p_visitor_key), ''), coalesce(auth.uid()::text, 'anon'));
  v_exists boolean;
  v_count integer;
begin
  select exists (
    select 1 from public.post_likes
    where post_id = p_post_id and visitor_key = v_key
  ) into v_exists;

  if v_exists then
    delete from public.post_likes
    where post_id = p_post_id and visitor_key = v_key;
  else
    insert into public.post_likes (post_id, visitor_key, user_id)
    values (p_post_id, v_key, auth.uid())
    on conflict (post_id, visitor_key) do nothing;
  end if;

  select count(*)::integer into v_count
  from public.post_likes
  where post_id = p_post_id;

  update public.posts
  set likes_count = v_count
  where id = p_post_id;

  return query select (not v_exists), v_count;
end;
$$;

grant execute on function public.toggle_post_like(uuid, text) to anon, authenticated;

-- Supabase Storage bucket 'shorts' (public read, authenticated upload)
insert into storage.buckets (id, name, public)
values ('shorts', 'shorts', true)
on conflict (id) do update set public = true;

drop policy if exists "Public read shorts storage" on storage.objects;
create policy "Public read shorts storage"
  on storage.objects for select
  using (bucket_id = 'shorts');

drop policy if exists "Authenticated upload shorts storage" on storage.objects;
create policy "Authenticated upload shorts storage"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'shorts');

drop policy if exists "Authenticated update shorts storage" on storage.objects;
create policy "Authenticated update shorts storage"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'shorts')
  with check (bucket_id = 'shorts');

-- ------------------------------------------------------------------------------
-- 18. ADMIN-CREATED USER AUTO-CONFIRMATION VIA PROFILES TABLE (NO SERVICE KEY)
-- ------------------------------------------------------------------------------
-- Trigger: Whenever profiles.is_confirmed is set to true, confirm auth.users immediately
create or replace function public.sync_profile_confirmation_to_auth()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if new.is_confirmed = true then
    update auth.users
    set
      email_confirmed_at = coalesce(email_confirmed_at, now()),
      raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
        'name', new.name,
        'username', new.username,
        'avatar', new.avatar,
        'email_verified', true
      )
    where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sync_profile_confirmation_to_auth on public.profiles;
create trigger trg_sync_profile_confirmation_to_auth
  after insert or update of is_confirmed on public.profiles
  for each row execute function public.sync_profile_confirmation_to_auth();

-- Keep the profile confirmation flag synchronized with Supabase Auth after OTP/magic-link verification.
create or replace function public.sync_auth_confirmation_to_profile()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $sync_profile$
begin
  if new.email_confirmed_at is not null and old.email_confirmed_at is null then
    update public.profiles
    set is_confirmed = true
    where id = new.id;
  end if;
  return new;
end;
$sync_profile$;

drop trigger if exists trg_sync_auth_confirmation_to_profile on auth.users;
create trigger trg_sync_auth_confirmation_to_profile
  after update of email_confirmed_at on auth.users
  for each row
  when (new.email_confirmed_at is not null and old.email_confirmed_at is null)
  execute function public.sync_auth_confirmation_to_profile();

-- RPC called by logged-in Admin/Owner using ONLY SUPABASE_URL + ANON KEY + Admin JWT
create or replace function public.admin_provision_user_profile(
  p_user_id uuid default null,
  p_email text default null,
  p_username text default null,
  p_name text default null,
  p_avatar text default null,
  p_bio text default null,
  p_banner_url text default null,
  p_is_verified boolean default false,
  p_password text default null,
  p_reset_password_if_exists boolean default false
)
returns table (id uuid, username text, is_confirmed boolean)
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_uid uuid;
  v_base_username text;
  v_final_username text;
begin
  if not public.is_admin() then
    raise exception 'Only the platform owner or admin can provision confirmed users.';
  end if;

  if p_user_id is not null then
    select u.id into v_uid from auth.users u where u.id = p_user_id limit 1;
  end if;

  if v_uid is null and v_email is not null then
    select u.id into v_uid from auth.users u where lower(u.email) = v_email limit 1;
  end if;

  if v_uid is null then
    raise exception 'User account was not found in Supabase Auth.';
  end if;

  -- Confirm auth.users and optionally sync password if account pre-existed
  update auth.users
  set
    email_confirmed_at = coalesce(email_confirmed_at, now()),
    encrypted_password = case
      when p_reset_password_if_exists = true and nullif(coalesce(p_password, ''), '') is not null
        then extensions.crypt(p_password, extensions.gen_salt('bf'))
      else encrypted_password
    end,
    raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
      'name', coalesce(nullif(trim(coalesce(p_name, '')), ''), split_part(coalesce(v_email, 'creator'), '@', 1)),
      'username', coalesce(nullif(trim(coalesce(p_username, '')), ''), split_part(coalesce(v_email, 'creator'), '@', 1)),
      'email_verified', true
    )
  where auth.users.id = v_uid;

  v_base_username := regexp_replace(
    lower(coalesce(nullif(trim(coalesce(p_username, '')), ''), split_part(coalesce(v_email, 'creator'), '@', 1))),
    '[^a-z0-9_]',
    '_',
    'g'
  );
  if v_base_username = '' then
    v_base_username := 'creator';
  end if;
  v_final_username := v_base_username;

  if exists (select 1 from public.profiles pr where pr.username = v_final_username and pr.id <> v_uid) then
    v_final_username := left(v_base_username, 34) || '_' || substr(replace(v_uid::text, '-', ''), 1, 4);
  end if;

  insert into public.profiles (
    id,
    email,
    username,
    name,
    avatar,
    bio,
    banner_url,
    is_verified,
    is_confirmed,
    coins
  )
  values (
    v_uid,
    v_email,
    v_final_username,
    coalesce(nullif(trim(coalesce(p_name, '')), ''), v_final_username),
    coalesce(nullif(trim(coalesce(p_avatar, '')), ''), ''),
    coalesce(nullif(trim(coalesce(p_bio, '')), ''), 'MomiCore Creator ✨'),
    nullif(trim(coalesce(p_banner_url, '')), ''),
    coalesce(p_is_verified, false),
    true,
    1000
  )
  on conflict (id) do update set
    email = coalesce(excluded.email, profiles.email),
    username = excluded.username,
    name = excluded.name,
    avatar = excluded.avatar,
    bio = excluded.bio,
    banner_url = coalesce(excluded.banner_url, profiles.banner_url),
    is_verified = excluded.is_verified,
    is_confirmed = true;

  return query
  select pr.id, pr.username, pr.is_confirmed
  from public.profiles pr
  where pr.id = v_uid;
end;
$$;

grant execute on function public.admin_provision_user_profile(uuid, text, text, text, text, text, text, boolean, text, boolean) to authenticated;

-- ------------------------------------------------------------------------------
-- 19. STUDIOS, 24H VIBES, AUDIENCE FOLLOWS, COMMENTS, VIBE LIKES & PIONEER AUTO-VERIFY
-- ------------------------------------------------------------------------------
create table if not exists public.studios (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references auth.users(id) on delete cascade,
  name text not null,
  username text unique not null,
  category text not null default 'Cinema',
  bio text not null default '',
  avatar text not null default '',
  cover_url text not null default '',
  is_verified boolean not null default false,
  audience_count integer not null default 0 check (audience_count >= 0),
  created_at timestamptz not null default now()
);

alter table public.studios enable row level security;

drop policy if exists "Public read studios" on public.studios;
create policy "Public read studios"
  on public.studios for select
  using (true);

drop policy if exists "Owners insert own studio" on public.studios;
create policy "Owners insert own studio"
  on public.studios for insert
  to authenticated
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Owners or admin update studios" on public.studios;
create policy "Owners or admin update studios"
  on public.studios for update
  to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Admins delete studios" on public.studios;
create policy "Admins delete studios"
  on public.studios for delete
  to authenticated
  using (public.is_admin());

create table if not exists public.vibes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  author_name text not null default 'MomiCore Studio',
  author_username text not null default 'studio',
  media_type text not null default 'image' check (media_type in ('image', 'video')),
  media_url text not null,
  thumbnail_url text,
  caption text not null default '',
  aspect_ratio text not null default '9:16',
  duration_seconds integer not null default 0,
  likes_count integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

create index if not exists idx_vibes_expires_at on public.vibes (expires_at desc);
alter table public.vibes enable row level security;

drop policy if exists "Public read active vibes" on public.vibes;
create policy "Public read active vibes"
  on public.vibes for select
  using (true);

drop policy if exists "Authenticated insert own vibes" on public.vibes;
create policy "Authenticated insert own vibes"
  on public.vibes for insert
  to authenticated
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users delete own vibes or admin" on public.vibes;
create policy "Users delete own vibes or admin"
  on public.vibes for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- Audience Follows (persisted across all devices)
create table if not exists public.studio_follows (
  id uuid primary key default gen_random_uuid(),
  studio_key text not null,
  studio_user_id uuid references auth.users(id) on delete cascade,
  visitor_key text not null,
  follower_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (studio_key, visitor_key)
);

create index if not exists idx_studio_follows_key on public.studio_follows (studio_key);
alter table public.studio_follows enable row level security;

drop policy if exists "Public read studio follows" on public.studio_follows;
create policy "Public read studio follows"
  on public.studio_follows for select
  using (true);

create or replace function public.toggle_studio_follow(
  p_studio_key text,
  p_visitor_key text,
  p_studio_user_id uuid default null
)
returns table (is_following boolean, audience_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_studio_key text := nullif(trim(coalesce(p_studio_key, '')), '');
  v_visitor text := coalesce(nullif(trim(coalesce(p_visitor_key, '')), ''), coalesce(auth.uid()::text, 'anon'));
  v_exists boolean;
  v_count integer;
begin
  if v_studio_key is null then
    raise exception 'Studio key is required.';
  end if;

  select exists (
    select 1 from public.studio_follows
    where studio_key = v_studio_key and visitor_key = v_visitor
  ) into v_exists;

  if v_exists then
    delete from public.studio_follows
    where studio_key = v_studio_key and visitor_key = v_visitor;
  else
    insert into public.studio_follows (studio_key, studio_user_id, visitor_key, follower_user_id)
    values (v_studio_key, p_studio_user_id, v_visitor, auth.uid())
    on conflict (studio_key, visitor_key) do nothing;
  end if;

  select count(*)::integer into v_count
  from public.studio_follows
  where studio_key = v_studio_key;

  if p_studio_user_id is not null then
    update public.studios
    set audience_count = v_count
    where user_id = p_studio_user_id;
  end if;

  return query select (not v_exists), v_count;
end;
$$;

grant execute on function public.toggle_studio_follow(text, text, uuid) to anon, authenticated;

-- Shared Post, Short & Vibe Comments
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  target_key text not null,
  post_id uuid references public.posts(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  visitor_key text not null default 'anon',
  author_name text not null default 'Visitor',
  author_username text not null default 'visitor',
  text text not null check (char_length(trim(text)) > 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_post_comments_target on public.post_comments (target_key, created_at asc);
alter table public.post_comments enable row level security;

drop policy if exists "Public read post comments" on public.post_comments;
create policy "Public read post comments"
  on public.post_comments for select
  using (true);

drop policy if exists "Anyone can post comments" on public.post_comments;
create policy "Anyone can post comments"
  on public.post_comments for insert
  to anon, authenticated
  with check (char_length(trim(text)) > 0);

drop policy if exists "Owners or admin delete post comments" on public.post_comments;
create policy "Owners or admin delete post comments"
  on public.post_comments for delete
  to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- Shared 24h Vibe Likes
create table if not exists public.vibe_likes (
  id uuid primary key default gen_random_uuid(),
  vibe_key text not null,
  visitor_key text not null,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (vibe_key, visitor_key)
);

create index if not exists idx_vibe_likes_key on public.vibe_likes (vibe_key);
alter table public.vibe_likes enable row level security;

drop policy if exists "Public read vibe likes" on public.vibe_likes;
create policy "Public read vibe likes"
  on public.vibe_likes for select
  using (true);

create or replace function public.toggle_vibe_like(p_vibe_key text, p_visitor_key text)
returns table (is_liked boolean, likes_count integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key text := nullif(trim(coalesce(p_vibe_key, '')), '');
  v_visitor text := coalesce(nullif(trim(coalesce(p_visitor_key, '')), ''), coalesce(auth.uid()::text, 'anon'));
  v_exists boolean;
  v_count integer;
begin
  if v_key is null then
    raise exception 'Vibe key is required.';
  end if;

  select exists (
    select 1 from public.vibe_likes
    where vibe_key = v_key and visitor_key = v_visitor
  ) into v_exists;

  if v_exists then
    delete from public.vibe_likes
    where vibe_key = v_key and visitor_key = v_visitor;
  else
    insert into public.vibe_likes (vibe_key, visitor_key, user_id)
    values (v_key, v_visitor, auth.uid())
    on conflict (vibe_key, visitor_key) do nothing;
  end if;

  select count(*)::integer into v_count
  from public.vibe_likes
  where vibe_key = v_key;

  if v_key like 'db-vibe-%' then
    begin
      update public.vibes
      set likes_count = v_count
      where id = replace(v_key, 'db-vibe-', '')::uuid;
    exception when others then
      null;
    end;
  end if;

  return query select (not v_exists), v_count;
end;
$$;

grant execute on function public.toggle_vibe_like(text, text) to anon, authenticated;

-- First 100 Pioneers: Auto-unlock Verified + BADGE at 5 Video Uploads (Shorts 9:16 / Landscape 16:9)
-- Admin Control retains full manual Verify / Unverify override anytime.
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

create or replace function public.trg_auto_verify_pioneer_on_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is not null and new.media_type = 'video' and lower(coalesce(new.category, '')) not like 'vibe%' then
    perform public.claim_pioneer_verification(new.user_id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_posts_auto_verify_pioneer on public.posts;
create trigger trg_posts_auto_verify_pioneer
  after insert on public.posts
  for each row execute function public.trg_auto_verify_pioneer_on_post();

-- Refresh PostgREST API schema cache immediately
notify pgrst, 'reload schema';
