-- Ethiogram v70-sms-gateway — own SMS gateway OTP on Ethio Telecom SIM (spare phone).
-- Project: cpsfuapyvxmapqsonjrm. Run ONCE in Supabase SQL Editor. Re-runnable (safe to re-run).
-- No Twilio, no textbee. No secrets in SQL.
--
-- ARCHITECTURE (owner-owned, no monthly gateway fee):
--   App (web/APK) --POST--> otp-send Edge --INSERT--> sms_queue (code_hash + code for gateway only)
--   Spare-phone Gateway APK --POST--> gateway-claim (service key) --CLAIM--> sms_queue
--   Gateway APK --SmsManager--> Ethio Telecom SIM --> SMS to user phone
--   Gateway APK --POST--> gateway-report (sent/failed)
--   App --POST--> otp-verify Edge (hash compare, 5 min expiry, 5 attempts, single use)
--        --returns magiclink token_hash--> App verifyOtp({token_hash, type:'magiclink'}) -> session
--   Cost: Ethio Telecom airtime ONLY (~1 ETB/code, metered) + spare phone electricity/SIM.
--   sms_usage records cost for the 50% margin later (v66 table, upgraded below).
--
-- SECURITY: RLS is enabled and anon/authenticated have NO direct access to
-- sms_queue / otp_attempts / gateway_heartbeats. The code plaintext lives in
-- sms_queue.code ONLY so the gateway (service_role via Edge) can send it; never
-- returned by otp-send/otp-verify. All app/gateway access goes through the
-- Edge Functions with the service_role key (server-only). Owner views data via
-- Supabase Dashboard (service_role bypass) and via sms_usage in the app admin.
-- Edge Functions must be deployed with "Verify JWT" = OFF (they check keys
-- themselves: otp-send/otp-verify require apikey; gateway-* require the
-- service_role key). Without this SQL the Edge Functions 500 — run SQL FIRST,
-- then deploy the 4 functions.

begin;

-- 1) sms_queue — the OTP job queue.
create table if not exists public.sms_queue (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  code text not null,
  code_hash text not null,
  message text not null,
  purpose text not null check (purpose in ('signup','signin','reset')),
  status text not null default 'queued' check (status in ('queued','sending','sent','failed','expired')),
  attempts integer not null default 0,
  verify_attempts integer not null default 0,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  gateway_id text,
  error text,
  sent_at timestamptz,
  consumed_at timestamptz,
  display_name text,
  username_hint text
);
-- upgrades for partial installs
alter table public.sms_queue add column if not exists code text;
alter table public.sms_queue add column if not exists code_hash text;
alter table public.sms_queue add column if not exists message text;
alter table public.sms_queue add column if not exists purpose text;
alter table public.sms_queue add column if not exists status text;
alter table public.sms_queue add column if not exists attempts integer;
alter table public.sms_queue add column if not exists verify_attempts integer;
alter table public.sms_queue add column if not exists expires_at timestamptz;
alter table public.sms_queue add column if not exists created_at timestamptz;
alter table public.sms_queue add column if not exists gateway_id text;
alter table public.sms_queue add column if not exists error text;
alter table public.sms_queue add column if not exists sent_at timestamptz;
alter table public.sms_queue add column if not exists consumed_at timestamptz;
alter table public.sms_queue add column if not exists display_name text;
alter table public.sms_queue add column if not exists username_hint text;
create index if not exists sms_queue_status_created_idx on public.sms_queue(status, created_at);
create index if not exists sms_queue_phone_created_idx on public.sms_queue(phone, created_at desc);
create index if not exists sms_queue_pending_idx on public.sms_queue(created_at) where status = 'queued';
alter table public.sms_queue enable row level security;
revoke all on table public.sms_queue from public, anon, authenticated;
grant all on table public.sms_queue to service_role;

-- 2) otp_attempts — audit of verify attempts (ok true/false). No code stored.
create table if not exists public.otp_attempts (
  id uuid primary key default gen_random_uuid(),
  queue_id uuid references public.sms_queue(id) on delete set null,
  phone text,
  ok boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists otp_attempts_queue_idx on public.otp_attempts(queue_id);
create index if not exists otp_attempts_phone_idx on public.otp_attempts(phone, created_at desc);
alter table public.otp_attempts enable row level security;
revoke all on table public.otp_attempts from public, anon, authenticated;
grant all on table public.otp_attempts to service_role;

-- 3) gateway_heartbeats — last-seen per spare-phone gateway (polled every 5s via gateway-claim).
create table if not exists public.gateway_heartbeats (
  gateway_id text primary key,
  last_seen timestamptz not null default now(),
  status text not null default 'online'
);
create index if not exists gateway_heartbeats_last_seen_idx on public.gateway_heartbeats(last_seen desc);
alter table public.gateway_heartbeats enable row level security;
revoke all on table public.gateway_heartbeats from public, anon, authenticated;
grant all on table public.gateway_heartbeats to service_role;

-- 4) sms_usage — cost tracking (v66 table; create if owner never ran v66, then upgrade).
create table if not exists public.sms_usage (
  id uuid primary key default gen_random_uuid(),
  phone text,
  purpose text not null check (purpose in ('signup','signin','reset')),
  user_id uuid references public.profiles(id) on delete set null,
  provider text not null default 'ethio-telecom-gateway',
  cost_birr numeric not null default 1.0,
  provider_cost_usd numeric not null default 0.00617,
  queue_id uuid,
  created_at timestamptz not null default now()
);
alter table public.sms_usage add column if not exists provider text;
alter table public.sms_usage add column if not exists cost_birr numeric;
alter table public.sms_usage add column if not exists queue_id uuid;
do $$
begin
  begin
    alter table public.sms_usage add constraint sms_usage_queue_fk foreign key (queue_id) references public.sms_queue(id) on delete set null;
  exception when duplicate_object then null;
  end;
end
$$;
create index if not exists sms_usage_created_idx on public.sms_usage(created_at desc);
create index if not exists sms_usage_user_idx on public.sms_usage(user_id);
create index if not exists sms_usage_queue_idx on public.sms_usage(queue_id);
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

-- 5) helpers: gateway-airtime 50% margin + housekeeping.
create or replace function public.sms_gateway_margin(p_cost_birr numeric default 1.0, p_rate numeric default 162)
returns table (cost_birr numeric, cost_usd numeric, charge_birr numeric, charge_usd numeric, earning_birr numeric)
language sql immutable as $$
  select p_cost_birr as cost_birr,
         (p_cost_birr / p_rate) as cost_usd,
         (p_cost_birr / 0.5) as charge_birr,
         ((p_cost_birr / 0.5) / p_rate) as charge_usd,
         (p_cost_birr / 0.5 - p_cost_birr) as earning_birr;
$$;
-- keep v66 helper for older Twilio rows (default $0.3425); gateway rows use sms_gateway_margin.
create or replace function public.cleanup_expired_sms_queue()
returns integer language plpgsql as $$
declare n integer;
begin
  delete from public.sms_queue where expires_at < now() - interval '30 days' and status in ('failed','expired');
  get diagnostics n = row_count;
  return n;
end;
$$;

commit;
