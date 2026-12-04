-- Ethiogram v77 messaging + settings extras (staging, safe, no destructive changes)
-- direct_messages extras (if table exists)
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='direct_messages') then
    alter table public.direct_messages add column if not exists reply_to uuid;
    alter table public.direct_messages add column if not exists reactions jsonb not null default '{}'::jsonb;
    alter table public.direct_messages add column if not exists pinned boolean not null default false;
    alter table public.direct_messages add column if not exists edited_at timestamptz;
    alter table public.direct_messages add column if not exists deleted_at timestamptz;
    alter table public.direct_messages add column if not exists msg_type text not null default 'text';
    alter table public.direct_messages add column if not exists poll jsonb;
    alter table public.direct_messages add column if not exists forwarded_from uuid;
    create index if not exists direct_messages_peer_created_idx on public.direct_messages (sender_id, recipient_id, created_at desc);
    create index if not exists direct_messages_recipient_idx on public.direct_messages (recipient_id, created_at desc);
  end if;
end $$;
-- groups extras (if table exists)
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='groups') then
    alter table public.groups add column if not exists avatar_path text;
    alter table public.groups add column if not exists invite_token text;
  end if;
end $$;
-- presence / activity (if profiles exists)
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='profiles') then
    alter table public.profiles add column if not exists last_seen_at timestamptz;
    alter table public.profiles add column if not exists active_status text not null default 'everyone';
  end if;
end $$;
-- chat prefs (server backup for mute/archive/pin/disappear)
create table if not exists public.chat_prefs (
  user_id uuid not null references public.profiles(id) on delete cascade,
  peer_id uuid not null references public.profiles(id) on delete cascade,
  muted boolean not null default false,
  archived boolean not null default false,
  pinned boolean not null default false,
  disappear_sec int not null default 0,
  theme text,
  updated_at timestamptz not null default now(),
  primary key (user_id, peer_id)
);
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema='public' and table_name='chat_prefs') then
    alter table public.chat_prefs enable row level security;
  end if;
end $$;
drop policy if exists "chat_prefs_own" on public.chat_prefs;
create policy "chat_prefs_own" on public.chat_prefs for all to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
-- auto-filter flags (admin-managed)
create table if not exists public.moderation_flags (
  id text primary key,
  enabled boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.moderation_flags (id, enabled) values ('autofilter_profanity', true), ('autofilter_spam', true), ('autofilter_links', true) on conflict (id) do nothing;
