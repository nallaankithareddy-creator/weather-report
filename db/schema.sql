-- Weather Dashboard schema for Supabase (PostgreSQL)
-- Run this once in your Supabase project (SQL editor or via the AppJet review link).
-- Every table is protected by row level security scoped to auth.uid().

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  unit_system text not null default 'metric' check (unit_system in ('metric', 'imperial')),
  default_city text,
  default_lat double precision,
  default_lon double precision,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.favorite_cities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  city_name text not null,
  country_code text not null default '',
  state text not null default '',
  lat double precision not null check (lat between -90 and 90),
  lon double precision not null check (lon between -180 and 180),
  created_at timestamptz not null default now(),
  constraint favorite_cities_unique_city unique (user_id, city_name, country_code)
);

create table if not exists public.search_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  city_name text not null,
  country_code text not null default '',
  state text not null default '',
  lat double precision,
  lon double precision,
  searched_at timestamptz not null default now()
);

create index if not exists favorite_cities_user_idx on public.favorite_cities (user_id, created_at);
create index if not exists search_history_user_idx on public.search_history (user_id, searched_at desc);

-- ---------------------------------------------------------------------------
-- Keep updated_at fresh
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists preferences_set_updated_at on public.preferences;
create trigger preferences_set_updated_at
  before update on public.preferences
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Provision profile + default preferences for every new auth user
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'display_name')
  on conflict (id) do nothing;

  insert into public.preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.preferences enable row level security;
alter table public.favorite_cities enable row level security;
alter table public.search_history enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (auth.uid() = id);

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists preferences_select_own on public.preferences;
create policy preferences_select_own on public.preferences
  for select using (auth.uid() = user_id);

drop policy if exists preferences_insert_own on public.preferences;
create policy preferences_insert_own on public.preferences
  for insert with check (auth.uid() = user_id);

drop policy if exists preferences_update_own on public.preferences;
create policy preferences_update_own on public.preferences
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists favorite_cities_select_own on public.favorite_cities;
create policy favorite_cities_select_own on public.favorite_cities
  for select using (auth.uid() = user_id);

drop policy if exists favorite_cities_insert_own on public.favorite_cities;
create policy favorite_cities_insert_own on public.favorite_cities
  for insert with check (auth.uid() = user_id);

drop policy if exists favorite_cities_update_own on public.favorite_cities;
create policy favorite_cities_update_own on public.favorite_cities
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists favorite_cities_delete_own on public.favorite_cities;
create policy favorite_cities_delete_own on public.favorite_cities
  for delete using (auth.uid() = user_id);

drop policy if exists search_history_select_own on public.search_history;
create policy search_history_select_own on public.search_history
  for select using (auth.uid() = user_id);

drop policy if exists search_history_insert_own on public.search_history;
create policy search_history_insert_own on public.search_history
  for insert with check (auth.uid() = user_id);

drop policy if exists search_history_delete_own on public.search_history;
create policy search_history_delete_own on public.search_history
  for delete using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Privileges (Supabase grants these by default; repeated here for clarity)
-- ---------------------------------------------------------------------------

grant usage on schema public to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update on public.preferences to authenticated;
grant select, insert, update, delete on public.favorite_cities to authenticated;
grant select, insert, delete on public.search_history to authenticated;
