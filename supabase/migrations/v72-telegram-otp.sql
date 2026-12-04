-- Ethiogram v72 — Telegram OTP (free alternative to SMS).
-- Project: cpsfuapyvxmapqsonjrm. Run ONCE in Supabase SQL Editor. Re-runnable.
-- Stores Telegram chat linking so phone signup can DM OTP via bot.
-- No secrets in SQL. Token lives in Edge Function secrets (TELEGRAM_BOT_TOKEN).

begin;

create table if not exists public.telegram_links (
  id uuid primary key default gen_random_uuid(),
  link_token text not null unique,
  phone text,
  purpose text not null default 'signin' check (purpose in ('signup','signin','reset')),
  chat_id text,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  linked_at timestamptz
);
alter table public.telegram_links add column if not exists link_token text;
alter table public.telegram_links add column if not exists phone text;
alter table public.telegram_links add column if not exists chat_id text;
alter table public.telegram_links add column if not exists expires_at timestamptz;
alter table public.telegram_links add column if not exists linked_at timestamptz;

create index if not exists telegram_links_token_idx on public.telegram_links(link_token);
create index if not exists telegram_links_phone_idx on public.telegram_links(phone);
create index if not exists telegram_links_chat_idx on public.telegram_links(chat_id);

alter table public.telegram_links enable row level security;
-- No direct anon/authenticated access — Edge Functions use service_role (bypasses RLS).
drop policy if exists "no direct telegram_links access" on public.telegram_links;
create policy "no direct telegram_links access" on public.telegram_links for all to anon using (false) with check (false);
drop policy if exists "no direct telegram_links authenticated" on public.telegram_links;
create policy "no direct telegram_links authenticated" on public.telegram_links for all to authenticated using (false) with check (false);

-- sms_queue already supports telegram delivery (status sent / sent_at used).
-- Add provider hint column if missing for admin display (nullable, backward compat).
alter table public.sms_queue add column if not exists provider text;
comment on column public.sms_queue.provider is 'ethio-telecom-gateway | telegram-bot | twilio (legacy)';

-- Helper: create a link token for frontend to show (service_role only, called by Edge or admin).
create or replace function public.telegram_create_link(p_phone text, p_purpose text default 'signin')
returns table (link_token text, expires_at timestamptz)
language plpgsql security definer
as $$
declare
  v_token text;
  v_exp timestamptz;
begin
  v_token := encode(gen_random_bytes(24), 'hex'); -- 48 chars
  v_exp := now() + interval '10 minutes';
  insert into public.telegram_links(link_token, phone, purpose, expires_at)
  values (v_token, p_phone, p_purpose, v_exp);
  return query select v_token, v_exp;
end;
$$;
-- Revoke direct execute for anon; Edge with service_role can call via RPC if needed.
revoke all on function public.telegram_create_link(text, text) from anon, authenticated;

commit;
