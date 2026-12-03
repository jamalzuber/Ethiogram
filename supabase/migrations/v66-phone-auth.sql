-- Ethiogram v66 — phone OTP cost tracking (Supabase, project cpsfuapyvxmapqsonjrm).
-- Run once in Supabase SQL Editor. Re-running creates the table if missing.
-- Phone linking: phone numbers live server-side in auth.users.phone and are
-- linked to the profile by the existing primary key public.profiles.id =
-- auth.users.id. No profiles.phone column is added on purpose: the existing
-- policy "profiles are publicly readable" would expose every phone number
-- to anyone (RLS is row-level, not column-level), so the phone must stay in
-- auth.users server-side. Owner-only visibility is enforced by Auth itself.
-- This table records cost per OTP so a 50% margin can be priced later.
-- Free until the owner enables a provider: the app logs after verification
-- when a user_id exists, so future live SMS can be reconciled against
-- Twilio usage. No charging is enabled in v66.

create table if not exists public.sms_usage (
  id uuid primary key default gen_random_uuid(),
  phone text,
  purpose text not null check (purpose in ('signup','signin','reset')),
  user_id uuid references public.profiles(id) on delete set null,
  provider_cost_usd numeric not null default 0.3425,
  created_at timestamptz not null default now()
);
create index if not exists sms_usage_created_idx on public.sms_usage(created_at desc);
create index if not exists sms_usage_user_idx on public.sms_usage(user_id);

alter table public.sms_usage enable row level security;

drop policy if exists "owners see own sms usage" on public.sms_usage;
create policy "owners see own sms usage" on public.sms_usage for select to authenticated
  using (user_id = auth.uid() or public.is_moderator());
drop policy if exists "owners log own sms usage" on public.sms_usage;
create policy "owners log own sms usage" on public.sms_usage for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "owners update own sms usage" on public.sms_usage;
create policy "owners update own sms usage" on public.sms_usage for update to authenticated
  using (user_id = auth.uid() or public.is_moderator()) with check (user_id = auth.uid() or public.is_moderator());
drop policy if exists "owners delete own sms usage" on public.sms_usage;
create policy "owners delete own sms usage" on public.sms_usage for delete to authenticated
  using (user_id = auth.uid() or public.is_moderator());

-- 50% margin helper: cost vs charge. Provider cost is $0.3425 per 1-segment
-- SMS to Ethiopia (+251) at Nov 2026 Twilio pricing.
create or replace function public.sms_margin(p_cost_usd numeric default 0.3425)
returns table (cost_usd numeric, charge_for_50pct_margin numeric, earning_usd numeric)
language sql immutable as $$
  select p_cost_usd as cost_usd,
         (p_cost_usd / 0.5) as charge_for_50pct_margin,
         (p_cost_usd / 0.5 - p_cost_usd) as earning_usd;
$$;
