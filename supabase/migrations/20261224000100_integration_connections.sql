-- Encrypted OAuth credentials are only accessed by the server using the service-role key.
create table if not exists public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('instagram','facebook','tiktok','youtube')),
  account_id text not null,
  account_username text not null default '',
  encrypted_access_token text not null,
  scopes text not null default '',
  expires_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, provider)
);

alter table public.integration_connections enable row level security;
revoke all on table public.integration_connections from anon, authenticated;
grant all on table public.integration_connections to service_role;

comment on table public.integration_connections is
  'Server-only OAuth connections. Access tokens are AES-256-GCM encrypted; no client role has table access.';
