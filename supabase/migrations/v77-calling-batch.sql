-- Ethiogram v77 calling batch migration (owner: run once in Supabase SQL Editor, project cpsfuapyvxmapqsonjrm)
-- Safe to re-run. Adds group call signaling columns if direct_calls lacks them.
alter table public.direct_calls add column if not exists group_id text;
alter table public.direct_calls add column if not exists call_kind text default '1:1';
alter table public.call_recordings add column if not exists dummy text; -- placeholder, recordings stay on-device
create table if not exists public.call_recordings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text, media_url text, kind text, duration_seconds integer, peer_id uuid,
  created_at timestamptz not null default now()
);
alter table public.call_recordings enable row level security;
drop policy if exists "v77_callrec_all" on public.call_recordings;
create policy "v77_callrec_all" on public.call_recordings for all to authenticated using (true) with check (true);
