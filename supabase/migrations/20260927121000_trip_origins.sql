-- Optional, reviewed Geoapify location used as the first route waypoint.
create table public.trip_origins (
  trip_id uuid primary key references public.trips(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  address text not null check (char_length(address) between 1 and 300),
  external_place_id text not null check (char_length(external_place_id) between 1 and 512),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  kind text not null check (kind in ('stay', 'start')),
  provider text not null default 'geoapify' check (provider = 'geoapify'),
  updated_at timestamptz not null default now()
);

alter table public.trip_origins enable row level security;
revoke all on public.trip_origins from anon, authenticated;
grant select on public.trip_origins to authenticated;
grant all on public.trip_origins to service_role;
create policy "Owners read their trip origin" on public.trip_origins
  for select to authenticated using (exists (
    select 1 from public.trips where id = trip_origins.trip_id and user_id = (select auth.uid())
  ));

create function private.set_trip_origin(
  p_trip_id uuid, p_expected_revision bigint, p_name text, p_address text,
  p_external_place_id text, p_latitude double precision, p_longitude double precision, p_kind text
) returns public.trip_origins
language plpgsql volatile security definer set search_path = ''
as $$
declare current_revision bigint;
declare result public.trip_origins;
begin
  select revision into current_revision from public.trips
    where id = p_trip_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if current_revision <> p_expected_revision then raise exception 'TRIP_CONFLICT'; end if;
  if p_name is null or char_length(p_name) not between 1 and 160 or
     p_address is null or char_length(p_address) not between 1 and 300 or
     p_external_place_id is null or char_length(p_external_place_id) not between 1 and 512 or
     p_latitude is null or p_latitude not between -90 and 90 or
     p_longitude is null or p_longitude not between -180 and 180 or
     p_kind not in ('stay', 'start') then raise exception 'INVALID_ORIGIN'; end if;
  insert into public.trip_origins(trip_id,name,address,external_place_id,latitude,longitude,kind)
    values(p_trip_id,p_name,p_address,p_external_place_id,p_latitude,p_longitude,p_kind)
    on conflict(trip_id) do update set name=excluded.name,address=excluded.address,
      external_place_id=excluded.external_place_id,latitude=excluded.latitude,
      longitude=excluded.longitude,kind=excluded.kind,updated_at=now()
    returning * into result;
  update public.trips set revision=revision+1, updated_at=now() where id=p_trip_id;
  return result;
end;
$$;

create function public.set_trip_origin(
  p_trip_id uuid, p_expected_revision bigint, p_name text, p_address text,
  p_external_place_id text, p_latitude double precision, p_longitude double precision, p_kind text
) returns public.trip_origins
language sql volatile security invoker set search_path = ''
as $$ select private.set_trip_origin(p_trip_id,p_expected_revision,p_name,p_address,p_external_place_id,p_latitude,p_longitude,p_kind); $$;

create function private.clear_trip_origin(p_trip_id uuid, p_expected_revision bigint)
returns boolean language plpgsql volatile security definer set search_path = ''
as $$
declare current_revision bigint;
begin
  select revision into current_revision from public.trips
    where id=p_trip_id and user_id=(select auth.uid()) for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if current_revision <> p_expected_revision then raise exception 'TRIP_CONFLICT'; end if;
  delete from public.trip_origins where trip_id=p_trip_id;
  update public.trips set revision=revision+1, updated_at=now() where id=p_trip_id;
  return true;
end;
$$;

create function public.clear_trip_origin(p_trip_id uuid, p_expected_revision bigint)
returns boolean language sql volatile security invoker set search_path = ''
as $$ select private.clear_trip_origin(p_trip_id,p_expected_revision); $$;

revoke all on function private.set_trip_origin(uuid,bigint,text,text,text,double precision,double precision,text) from public,anon,authenticated;
revoke all on function private.clear_trip_origin(uuid,bigint) from public,anon,authenticated;
revoke all on function public.set_trip_origin(uuid,bigint,text,text,text,double precision,double precision,text) from public,anon,authenticated;
revoke all on function public.clear_trip_origin(uuid,bigint) from public,anon,authenticated;
grant execute on function private.set_trip_origin(uuid,bigint,text,text,text,double precision,double precision,text) to authenticated;
grant execute on function private.clear_trip_origin(uuid,bigint) to authenticated;
grant execute on function public.set_trip_origin(uuid,bigint,text,text,text,double precision,double precision,text) to authenticated;
grant execute on function public.clear_trip_origin(uuid,bigint) to authenticated;
