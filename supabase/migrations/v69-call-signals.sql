-- v69-call-signals: persist offer/answer/candidates so late subscribers still connect.
-- Additive table; SDP/candidates visible only to the two call participants while ringing/accepted.
-- Client polls every 2s (v69-db-poll); Realtime broadcast remains primary, DB is fallback.
-- Clean up on call end; ON DELETE CASCADE removes with direct_calls.
begin;
create table if not exists public.call_signals (
 id uuid primary key default gen_random_uuid(),
 call_id uuid not null references public.direct_calls(id) on delete cascade,
 from_user uuid not null references public.profiles(id) on delete cascade,
 to_user uuid not null references public.profiles(id) on delete cascade,
 sig_type text not null check(sig_type in ('invite','accept','decline','busy','hangup','offer','answer','candidate','reneg-offer','reneg-answer')),
 payload jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default clock_timestamp(),
 check(from_user <> to_user)
);
create index if not exists call_signals_call_created_idx on public.call_signals(call_id, created_at desc);
create index if not exists call_signals_to_created_idx on public.call_signals(to_user, created_at desc);
alter table public.call_signals enable row level security;
revoke all on table public.call_signals from public, anon;
grant select, insert, delete on table public.call_signals to authenticated;
drop policy if exists call_signals_participant_select on public.call_signals;
drop policy if exists call_signals_participant_insert on public.call_signals;
drop policy if exists call_signals_participant_delete on public.call_signals;
create policy call_signals_participant_select on public.call_signals for select to authenticated using( exists(select 1 from public.direct_calls c where c.id = call_signals.call_id and c.status in ('ringing','accepted') and (c.caller_id = auth.uid() or c.recipient_id = auth.uid()) and ((c.caller_id = from_user and c.recipient_id = to_user) or (c.caller_id = to_user and c.recipient_id = from_user)) ) );
create policy call_signals_participant_insert on public.call_signals for insert to authenticated with check( from_user = auth.uid() and exists(select 1 from public.direct_calls c where c.id = call_signals.call_id and c.status in ('ringing','accepted') and (c.caller_id = auth.uid() or c.recipient_id = auth.uid()) and ((c.caller_id = from_user and c.recipient_id = to_user) or (c.caller_id = to_user and c.recipient_id = from_user)) ) );
create policy call_signals_participant_delete on public.call_signals for delete to authenticated using( exists(select 1 from public.direct_calls c where c.id = call_signals.call_id and (c.caller_id = auth.uid() or c.recipient_id = auth.uid())) );
commit;
