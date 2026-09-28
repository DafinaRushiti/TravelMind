-- Shared, non-personal Pexels response metadata. Only the server's service role
-- may read or write this cache; user tokens cannot poison attribution data.
create table public.pexels_photo_cache (
  cache_key text primary key check (char_length(cache_key) between 1 and 600),
  image jsonb,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

create index pexels_photo_cache_expires_idx on public.pexels_photo_cache (expires_at);
alter table public.pexels_photo_cache enable row level security;
revoke all on table public.pexels_photo_cache from anon, authenticated;
grant select, insert, update, delete on table public.pexels_photo_cache to service_role;
