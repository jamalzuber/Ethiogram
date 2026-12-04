-- Ethiogram v77 migration (owner: run once in Supabase SQL Editor, project cpsfuapyvxmapqsonjrm)
-- Adds server tables/columns for features that currently persist on-device until this is run.
-- Safe to re-run (IF NOT EXISTS).

alter table public.profiles add column if not exists cover_path text;
alter table public.profiles add column if not exists work text;
alter table public.profiles add column if not exists education text;
alter table public.profiles add column if not exists location text;

create table if not exists public.story_highlights (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'Highlight',
  cover_story_id text,
  story_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.saved_posts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null,
  primary key (user_id, post_id)
);
create table if not exists public.marketplace_items (
  id text primary key,
  seller_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  price_etb numeric not null default 0,
  location text,
  description text,
  photo text,
  sold boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.events (
  id text primary key,
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  "when" timestamptz,
  location text,
  rsvps jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create table if not exists public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  post_id uuid,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);

-- RLS: open to authenticated (match existing app policy style). Tighten as needed.
alter table public.story_highlights enable row level security;
alter table public.saved_posts enable row level security;
alter table public.marketplace_items enable row level security;
alter table public.events enable row level security;
alter table public.live_sessions enable row level security;

drop policy if exists "v77_highlights_all" on public.story_highlights;
create policy "v77_highlights_all" on public.story_highlights for all to authenticated using (true) with check (true);
drop policy if exists "v77_saved_all" on public.saved_posts;
create policy "v77_saved_all" on public.saved_posts for all to authenticated using (true) with check (true);
drop policy if exists "v77_market_all" on public.marketplace_items;
create policy "v77_market_all" on public.marketplace_items for all to authenticated using (true) with check (true);
drop policy if exists "v77_events_all" on public.events;
create policy "v77_events_all" on public.events for all to authenticated using (true) with check (true);
drop policy if exists "v77_live_all" on public.live_sessions;
create policy "v77_live_all" on public.live_sessions for all to authenticated using (true) with check (true);
