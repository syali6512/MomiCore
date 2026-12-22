-- MomiCore WhatsApp OTP storage
-- Run once in Supabase SQL Editor for project gwwhdxpjxtjquluemldq.

create table if not exists public.whatsapp_otp_codes (
  phone_e164 text primary key,
  otp_hash text not null,
  expires_at timestamptz not null,
  last_sent_at timestamptz not null,
  attempts integer not null default 0 check (attempts >= 0 and attempts <= 5),
  created_at timestamptz not null default now()
);

alter table public.whatsapp_otp_codes enable row level security;
revoke all on table public.whatsapp_otp_codes from anon, authenticated;
grant all on table public.whatsapp_otp_codes to service_role;

create index if not exists whatsapp_otp_codes_expires_at_idx
  on public.whatsapp_otp_codes (expires_at);
