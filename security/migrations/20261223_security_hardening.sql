-- MomiCore security hardening migration
-- Apply to a staging Supabase project first. This migration intentionally disables
-- client-awarded game coins until rewards are verified by a trusted server process.

begin;

-- 1) Never grant administrator privileges merely because an account is the first signup.
-- The explicit owner email remains the only automatic bootstrap identity.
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
  is_platform_owner boolean;
begin
  is_platform_owner := lower(coalesce(new.email, '')) = 'syali6512@gmail.com';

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
    is_platform_owner,
    is_platform_owner,
    (new.email_confirmed_at is not null or is_platform_owner),
    case when is_platform_owner then 999999999 else 1000 end
  )
  on conflict (id) do update set
    email = coalesce(excluded.email, profiles.email),
    is_admin = case when is_platform_owner then true else profiles.is_admin end,
    is_verified = case when is_platform_owner then true else profiles.is_verified end,
    is_confirmed = case when new.email_confirmed_at is not null or is_platform_owner then true else profiles.is_confirmed end,
    coins = case when is_platform_owner and profiles.coins < 999999999 then 999999999 else profiles.coins end;

  return new;
end;
$$;

-- Remove username-substring based privilege escalation. Only the exact owner email
-- may be automatically promoted; review any existing admins manually.
update public.profiles p
set is_admin = false, is_verified = false
where p.username ilike '%syali6512%'
  and not exists (
    select 1 from auth.users u
    where u.id = p.id and lower(u.email) = 'syali6512@gmail.com'
  );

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

commit;
