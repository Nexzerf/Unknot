-- Unknot: optional account sync.
-- Run once in Supabase Dashboard > SQL Editor. Safe to run again.
--
-- Only aggregated numbers are stored. There is deliberately no column that could hold an image,
-- a video or a raw pose landmark.

create extension if not exists pgcrypto;

-- Tables ------------------------------------------------------------------------------------

create table if not exists public.profiles (
  user_id    uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.therapy_sessions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_id        uuid not null,
  started_at       timestamptz not null,
  ended_at         timestamptz not null,
  duration_seconds integer not null check (duration_seconds between 0 and 86400),
  alignment_score  smallint check (alignment_score between 0 and 100),
  symmetry_score   smallint check (symmetry_score between 0 and 100),
  exercises        jsonb not null default '[]'::jsonb
                   check (jsonb_typeof(exercises) = 'array' and pg_column_size(exercises) < 16384),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, client_id)
);

create table if not exists public.posture_metrics (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_id        uuid not null,
  taken_at         timestamptz not null,
  duration_seconds integer not null check (duration_seconds between 0 and 86400),
  score            smallint not null check (score between 0 and 100),
  head_drop        real not null,
  cva_delta        real not null,
  shoulder_tilt    real not null check (shoulder_tilt between -90 and 90),
  good_ratio       real not null check (good_ratio between 0 and 1),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, client_id)
);

create table if not exists public.pain_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  client_id  uuid not null,
  day        date not null,
  logged_at  timestamptz not null,
  zones      text[] not null default '{}'
             check (zones <@ array['neck', 'trap-left', 'trap-right',
                                   'scapula-left', 'scapula-right', 'chest']),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create index if not exists therapy_sessions_user_time on public.therapy_sessions (user_id, started_at desc);
create index if not exists posture_metrics_user_time on public.posture_metrics (user_id, taken_at desc);
create index if not exists pain_logs_user_day on public.pain_logs (user_id, day desc);

-- Triggers ----------------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;

-- Trigger functions are not an API: nobody should be able to call them directly.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.set_updated_at() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

do $$
declare
  target text;
begin
  foreach target in array array['profiles', 'therapy_sessions', 'posture_metrics', 'pain_logs'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', target);
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', target);
  end loop;
end;
$$;

-- Row Level Security ------------------------------------------------------------------------
-- Every row is visible to, and writable by, its owner only. `(select auth.uid())` lets Postgres
-- evaluate the user id once per query instead of once per row.

do $$
declare
  target text;
begin
  foreach target in array array['profiles', 'therapy_sessions', 'posture_metrics', 'pain_logs'] loop
    execute format('alter table public.%I enable row level security', target);

    execute format('drop policy if exists "owner can read" on public.%I', target);
    execute format('drop policy if exists "owner can insert" on public.%I', target);
    execute format('drop policy if exists "owner can update" on public.%I', target);
    execute format('drop policy if exists "owner can delete" on public.%I', target);

    execute format(
      'create policy "owner can read" on public.%I for select to authenticated
         using ((select auth.uid()) = user_id)', target);
    execute format(
      'create policy "owner can insert" on public.%I for insert to authenticated
         with check ((select auth.uid()) = user_id)', target);
    execute format(
      'create policy "owner can update" on public.%I for update to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)', target);
    execute format(
      'create policy "owner can delete" on public.%I for delete to authenticated
         using ((select auth.uid()) = user_id)', target);

    execute format('revoke all on public.%I from anon', target);
    execute format('grant select, insert, update, delete on public.%I to authenticated', target);
  end loop;
end;
$$;

-- Accounts that existed before this script ran.
insert into public.profiles (user_id) select id from auth.users on conflict (user_id) do nothing;
