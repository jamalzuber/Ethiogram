-- v71: builder independent APK columns (safe to re-run)
alter table public.builder_ship add column if not exists apk_url text default '';
alter table public.builder_ship add column if not exists apk_size text default '';
alter table public.builder_ship add column if not exists ship_status text default '';
alter table public.builder_ship add column if not exists deploy_url text default '';
alter table public.builder_ship add column if not exists gen_log text default '';
alter table public.builder_ship add column if not exists test_log text default '';
alter table public.builder_ship add column if not exists deploy_log text default '';
