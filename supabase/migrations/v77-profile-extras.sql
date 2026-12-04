-- v77 profile/call/messaging extras (run in Supabase SQL Editor before release)
-- profile extras synced as one JSONB per user (allows app to work even before run via local fallback)
create table if not exists public.profile_extras (
  user_id uuid primary key references auth.users(id) on delete cascade,
  extras jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.profile_extras enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='profile_extras' and policyname='profile_extras_owner_all') then
    create policy "profile_extras_owner_all" on public.profile_extras
      for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='profile_extras' and policyname='profile_extras_read_public') then
    create policy "profile_extras_read_public" on public.profile_extras
      for select to authenticated using (true);
  end if;
end $$;

create table if not exists public.profile_albums (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  post_ids text[] default '{}',
  created_at timestamptz not null default now()
);
alter table public.profile_albums enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='profile_albums' and policyname='profile_albums_owner') then
    create policy "profile_albums_owner" on public.profile_albums for all to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='profile_albums' and policyname='profile_albums_read') then
    create policy "profile_albums_read" on public.profile_albums for select to authenticated using (true);
  end if;
end $$;

create table if not exists public.profile_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  place text not null,
  created_at timestamptz not null default now()
);
alter table public.profile_checkins enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='profile_checkins' and policyname='profile_checkins_owner') then
    create policy "profile_checkins_owner" on public.profile_checkins for all to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='profile_checkins' and policyname='profile_checkins_read') then
    create policy "profile_checkins_read" on public.profile_checkins for select to authenticated using (true);
  end if;
end $$;

-- call extras (favorites are local-first; table optional for multi-device later)
create table if not exists public.call_favorites (
  user_id uuid not null references auth.users(id) on delete cascade,
  peer_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, peer_id)
);
alter table public.call_favorites enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='call_favorites' and policyname='call_favorites_owner') then
    create policy "call_favorites_owner" on public.call_favorites for all to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
  end if;
end $$;

-- messaging extras are local-first (wallpaper/font/lock/translate); no table needed. MySQL-safe: no secrets here.
