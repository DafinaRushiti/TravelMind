-- Exact, expiring new-trip proposals. Creation records a snapshot only;
-- application creates the trip, all days, and accepted stops in one transaction.
create table public.ai_new_trip_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  destination_name text not null check (char_length(destination_name) between 1 and 160),
  destination_country text check (destination_country is null or char_length(destination_country) between 1 and 120),
  destination_timezone text not null check (public.is_valid_destination_timezone(destination_timezone)),
  start_date date not null,
  end_date date not null,
  day_date date not null,
  operations jsonb not null check (jsonb_typeof(operations) = 'array' and jsonb_array_length(operations) between 1 and 4),
  status text not null default 'pending' check (status in ('pending', 'applied')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  applied_at timestamptz,
  trip_id uuid references public.trips (id) on delete set null,
  constraint ai_new_trip_date_order check (end_date >= start_date and end_date - start_date < 366 and day_date between start_date and end_date),
  constraint ai_new_trip_applied_consistent check (
    (status = 'pending' and applied_at is null and trip_id is null) or
    (status = 'applied' and applied_at is not null and trip_id is not null)
  )
);
create index ai_new_trip_proposals_owner_idx on public.ai_new_trip_proposals (user_id, created_at desc);

alter table public.ai_new_trip_proposals enable row level security;
revoke all on table public.ai_new_trip_proposals from anon, authenticated;
grant select on table public.ai_new_trip_proposals to authenticated;
grant all on table public.ai_new_trip_proposals to service_role;
create policy "Users can read their own new-trip proposals"
  on public.ai_new_trip_proposals for select to authenticated
  using ((select auth.uid()) = user_id);

create function private.validate_ai_new_trip_operations(p_operations jsonb)
returns boolean
language plpgsql stable security invoker set search_path = ''
as $$
declare operation jsonb;
declare seen text[] := array[]::text[];
declare place_id text;
declare planned_time text;
declare duration integer;
declare latitude numeric;
declare longitude numeric;
declare previous_end integer := 360;
declare start_minutes integer;
begin
  if p_operations is null or jsonb_typeof(p_operations) <> 'array' or jsonb_array_length(p_operations) not between 1 and 4 then return false; end if;
  for operation in select value from pg_catalog.jsonb_array_elements(p_operations) loop
    if jsonb_typeof(operation) <> 'object' or
       (select count(*) from pg_catalog.jsonb_object_keys(operation)) <> 8 or
       operation->>'placeId' is null or operation->>'name' is null or
       operation->>'startTime' is null or operation->>'durationMinutes' is null or
       operation->>'latitude' is null or operation->>'longitude' is null or
       not (operation ? 'category') or not (operation ? 'address') then return false; end if;
    place_id := operation->>'placeId';
    planned_time := operation->>'startTime';
    if char_length(place_id) not between 1 and 512 or place_id = any(seen) or
       char_length(operation->>'name') not between 1 and 160 or
       (operation->>'category' is not null and char_length(operation->>'category') > 120) or
       (operation->>'address' is not null and char_length(operation->>'address') > 300) or
       planned_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then return false; end if;
    begin
      duration := (operation->>'durationMinutes')::integer;
      latitude := (operation->>'latitude')::numeric;
      longitude := (operation->>'longitude')::numeric;
    exception when others then return false;
    end;
    start_minutes := substring(planned_time, 1, 2)::integer * 60 + substring(planned_time, 4, 2)::integer;
    if duration not between 15 and 240 or start_minutes < previous_end or start_minutes + duration > 1380 or
       latitude not between -90 and 90 or longitude not between -180 and 180 then return false; end if;
    previous_end := start_minutes + duration;
    seen := pg_catalog.array_append(seen, place_id);
  end loop;
  return true;
end;
$$;

create function private.create_ai_new_trip_proposal(
  p_title text, p_destination_name text, p_destination_country text,
  p_destination_timezone text, p_start_date date, p_end_date date,
  p_day_date date, p_operations jsonb
)
returns public.ai_new_trip_proposals
language plpgsql volatile security definer set search_path = ''
as $$
declare result public.ai_new_trip_proposals;
begin
  if (select auth.uid()) is null then raise exception 'UNAUTHORIZED'; end if;
  if p_title is null or char_length(p_title) not between 1 and 160 or
     p_destination_name is null or char_length(p_destination_name) not between 1 and 160 or
     p_start_date is null or p_end_date is null or p_end_date < p_start_date or p_end_date - p_start_date >= 366 or
     p_day_date not between p_start_date and p_end_date or
     not public.is_valid_destination_timezone(p_destination_timezone) or
     not private.validate_ai_new_trip_operations(p_operations) then raise exception 'AI_NEW_TRIP_INVALID'; end if;
  insert into public.ai_new_trip_proposals (
    user_id, title, destination_name, destination_country, destination_timezone,
    start_date, end_date, day_date, operations
  ) values (
    (select auth.uid()), p_title, p_destination_name, p_destination_country, p_destination_timezone,
    p_start_date, p_end_date, p_day_date, p_operations
  ) returning * into result;
  return result;
end;
$$;

create function public.create_ai_new_trip_proposal(
  p_title text, p_destination_name text, p_destination_country text,
  p_destination_timezone text, p_start_date date, p_end_date date,
  p_day_date date, p_operations jsonb
)
returns public.ai_new_trip_proposals
language sql volatile security invoker set search_path = ''
as $$ select private.create_ai_new_trip_proposal(p_title, p_destination_name, p_destination_country,
  p_destination_timezone, p_start_date, p_end_date, p_day_date, p_operations); $$;

create function private.apply_ai_new_trip_proposal(p_proposal_id uuid)
returns public.ai_new_trip_proposals
language plpgsql volatile security definer set search_path = ''
as $$
declare proposal public.ai_new_trip_proposals;
declare trip public.trips;
declare day_id uuid;
declare operation jsonb;
declare next_position integer := 0;
begin
  if (select auth.uid()) is null then raise exception 'UNAUTHORIZED'; end if;
  select * into proposal from public.ai_new_trip_proposals
  where id = p_proposal_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'AI_NEW_TRIP_NOT_FOUND'; end if;
  if proposal.status = 'applied' then return proposal; end if;
  if proposal.expires_at <= now() then raise exception 'AI_NEW_TRIP_EXPIRED'; end if;
  if not private.validate_ai_new_trip_operations(proposal.operations) then raise exception 'AI_NEW_TRIP_INVALID'; end if;
  trip := private.create_trip_with_days(proposal.title, proposal.destination_name,
    proposal.destination_country, proposal.destination_timezone, proposal.start_date, proposal.end_date);
  select id into day_id from public.trip_days where trip_id = trip.id and date = proposal.day_date;
  if not found then raise exception 'AI_NEW_TRIP_INVALID'; end if;
  for operation in select value from pg_catalog.jsonb_array_elements(proposal.operations) loop
    insert into public.trip_items (
      trip_day_id, title, position, start_time, duration_minutes,
      place_provider, external_place_id, place_latitude, place_longitude,
      place_category, place_address, place_source, place_retrieved_at
    ) values (
      day_id, operation->>'name', next_position, (operation->>'startTime')::time,
      (operation->>'durationMinutes')::integer, 'geoapify', operation->>'placeId',
      (operation->>'latitude')::numeric, (operation->>'longitude')::numeric,
      operation->>'category', operation->>'address', 'openstreetmap', now()
    );
    next_position := next_position + 1;
  end loop;
  update public.trips set revision = 1, updated_at = now() where id = trip.id;
  update public.ai_new_trip_proposals set status = 'applied', applied_at = now(), trip_id = trip.id
  where id = proposal.id returning * into proposal;
  return proposal;
end;
$$;

create function public.apply_ai_new_trip_proposal(p_proposal_id uuid)
returns public.ai_new_trip_proposals
language sql volatile security invoker set search_path = ''
as $$ select private.apply_ai_new_trip_proposal(p_proposal_id); $$;

revoke all on function private.validate_ai_new_trip_operations(jsonb) from public, anon, authenticated;
grant execute on function private.validate_ai_new_trip_operations(jsonb) to authenticated;
revoke all on function private.create_ai_new_trip_proposal(text,text,text,text,date,date,date,jsonb) from public, anon, authenticated;
revoke all on function private.apply_ai_new_trip_proposal(uuid) from public, anon, authenticated;
grant execute on function private.create_ai_new_trip_proposal(text,text,text,text,date,date,date,jsonb) to authenticated;
grant execute on function private.apply_ai_new_trip_proposal(uuid) to authenticated;
revoke all on function public.create_ai_new_trip_proposal(text,text,text,text,date,date,date,jsonb) from public, anon, authenticated;
revoke all on function public.apply_ai_new_trip_proposal(uuid) from public, anon, authenticated;
grant execute on function public.create_ai_new_trip_proposal(text,text,text,text,date,date,date,jsonb) to authenticated;
grant execute on function public.apply_ai_new_trip_proposal(uuid) to authenticated;
