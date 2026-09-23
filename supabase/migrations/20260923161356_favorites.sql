-- Stored Geoapify POIs only. The Phase 5 backend service will validate a
-- provider response and write via an authorized database function.
create table public.favorites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null default 'geoapify' check (provider = 'geoapify'),
  external_place_id text not null check (char_length(external_place_id) between 1 and 512),
  name text not null check (char_length(name) between 1 and 200),
  latitude numeric(9, 6) not null check (latitude between -90 and 90),
  longitude numeric(9, 6) not null check (longitude between -180 and 180),
  category text check (category is null or char_length(category) between 1 and 120),
  address text check (address is null or char_length(address) between 1 and 300),
  source_name text not null default 'openstreetmap' check (source_name = 'openstreetmap'),
  retrieved_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (user_id, provider, external_place_id)
);

create index favorites_user_id_idx on public.favorites (user_id);

alter table public.favorites enable row level security;
revoke all on table public.favorites from anon, authenticated;
grant select on table public.favorites to authenticated;
grant all on table public.favorites to service_role;

create policy "Users can read their own favorites"
  on public.favorites for select to authenticated
  using ((select auth.uid()) = user_id);
