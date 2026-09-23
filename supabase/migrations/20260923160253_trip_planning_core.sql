-- Provider-neutral planning structure. Phase 4 introduces authorized mutation
-- functions; direct Data API writes stay closed to preserve trip revisions.
create function public.is_valid_destination_timezone(value text)
returns boolean
language sql
stable
set search_path = pg_catalog
as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = value);
$$;

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  destination_name text not null check (char_length(destination_name) between 1 and 160),
  destination_country text check (destination_country is null or char_length(destination_country) between 1 and 120),
  destination_timezone text not null check (
    char_length(destination_timezone) between 1 and 80
    and public.is_valid_destination_timezone(destination_timezone)
  ),
  start_date date not null,
  end_date date not null,
  status text not null default 'draft' check (status in ('draft', 'upcoming', 'active', 'completed')),
  revision bigint not null default 0 check (revision >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trips_date_order check (end_date >= start_date)
);

create index trips_user_id_idx on public.trips (user_id);

create table public.trip_days (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  date date not null,
  day_number integer not null check (day_number > 0),
  created_at timestamptz not null default now(),
  unique (trip_id, date),
  unique (trip_id, day_number)
);

create index trip_days_trip_id_idx on public.trip_days (trip_id);

create table public.trip_items (
  id uuid primary key default gen_random_uuid(),
  trip_day_id uuid not null references public.trip_days (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  position integer not null check (position >= 0),
  start_time time without time zone,
  duration_minutes integer check (duration_minutes is null or duration_minutes > 0),
  notes text check (notes is null or char_length(notes) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trip_day_id, position)
);

create index trip_items_trip_day_id_idx on public.trip_items (trip_day_id);

alter table public.trips enable row level security;
alter table public.trip_days enable row level security;
alter table public.trip_items enable row level security;

revoke all on table public.trips, public.trip_days, public.trip_items from anon, authenticated;
grant select on table public.trips, public.trip_days, public.trip_items to authenticated;
grant all on table public.trips, public.trip_days, public.trip_items to service_role;

create policy "Users can read their own trips"
  on public.trips for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can read days of their own trips"
  on public.trip_days for select to authenticated
  using (exists (
    select 1 from public.trips
    where trips.id = trip_days.trip_id and trips.user_id = (select auth.uid())
  ));

create policy "Users can read items of their own trips"
  on public.trip_items for select to authenticated
  using (exists (
    select 1 from public.trip_days
    join public.trips on trips.id = trip_days.trip_id
    where trip_days.id = trip_items.trip_day_id and trips.user_id = (select auth.uid())
  ));
