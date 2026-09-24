-- Phase 8 proposals contain only owned saved-place IDs and owned trip-day IDs.
-- Application is one transaction and repeats return the recorded result.
create table public.ai_itinerary_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  trip_id uuid not null references public.trips (id) on delete cascade,
  base_revision bigint not null check (base_revision >= 0),
  operations jsonb not null check (jsonb_typeof(operations) = 'array' and jsonb_array_length(operations) between 1 and 8),
  status text not null default 'pending' check (status in ('pending', 'applied')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  applied_at timestamptz,
  applied_revision bigint,
  constraint ai_proposal_applied_consistent check (
    (status = 'pending' and applied_at is null and applied_revision is null) or
    (status = 'applied' and applied_at is not null and applied_revision is not null)
  )
);
create index ai_itinerary_proposals_owner_idx on public.ai_itinerary_proposals (user_id, created_at desc);
create index ai_itinerary_proposals_trip_idx on public.ai_itinerary_proposals (trip_id);

alter table public.ai_itinerary_proposals enable row level security;
revoke all on table public.ai_itinerary_proposals from anon, authenticated;
grant select on table public.ai_itinerary_proposals to authenticated;
grant all on table public.ai_itinerary_proposals to service_role;
create policy "Users can read their own itinerary proposals"
  on public.ai_itinerary_proposals for select to authenticated
  using ((select auth.uid()) = user_id);

create function private.create_ai_itinerary_proposal(p_trip_id uuid, p_base_revision bigint, p_operations jsonb)
returns public.ai_itinerary_proposals
language plpgsql volatile security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid());
declare current_revision bigint;
declare operation jsonb;
declare day_id uuid;
declare favorite_id uuid;
declare start_time text;
declare duration_minutes integer;
declare result public.ai_itinerary_proposals;
declare seen text[] := array[]::text[];
begin
  if caller is null then raise exception 'UNAUTHORIZED'; end if;
  select revision into current_revision from public.trips
  where id = p_trip_id and user_id = caller for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if current_revision <> p_base_revision then raise exception 'AI_PROPOSAL_STALE'; end if;
  if p_operations is null or jsonb_typeof(p_operations) <> 'array' or jsonb_array_length(p_operations) not between 1 and 8 then
    raise exception 'AI_PROPOSAL_INVALID';
  end if;
  for operation in select value from pg_catalog.jsonb_array_elements(p_operations) loop
    if jsonb_typeof(operation) <> 'object' or
       (select count(*) from pg_catalog.jsonb_object_keys(operation)) <> 4 or
       operation->>'dayId' is null or operation->>'favoriteId' is null or not (operation ? 'startTime') or
       jsonb_typeof(operation->'durationMinutes') <> 'number' then
      raise exception 'AI_PROPOSAL_INVALID';
    end if;
    begin
      day_id := (operation->>'dayId')::uuid;
      favorite_id := (operation->>'favoriteId')::uuid;
      duration_minutes := (operation->>'durationMinutes')::integer;
    exception when others then raise exception 'AI_PROPOSAL_INVALID';
    end;
    start_time := operation->>'startTime';
    if duration_minutes not between 15 and 480 or
       (start_time is not null and start_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') or
       not exists (select 1 from public.trip_days where id = day_id and trip_id = p_trip_id) or
       not exists (select 1 from public.favorites where id = favorite_id and user_id = caller) or
       (day_id::text || ':' || favorite_id::text) = any(seen) then
      raise exception 'AI_PROPOSAL_INVALID';
    end if;
    seen := pg_catalog.array_append(seen, day_id::text || ':' || favorite_id::text);
  end loop;
  insert into public.ai_itinerary_proposals (user_id, trip_id, base_revision, operations)
  values (caller, p_trip_id, p_base_revision, p_operations) returning * into result;
  return result;
end;
$$;

create function public.create_ai_itinerary_proposal(p_trip_id uuid, p_base_revision bigint, p_operations jsonb)
returns public.ai_itinerary_proposals
language sql volatile security invoker set search_path = ''
as $$ select private.create_ai_itinerary_proposal(p_trip_id, p_base_revision, p_operations); $$;

create function private.apply_ai_itinerary_proposal(p_proposal_id uuid)
returns public.ai_itinerary_proposals
language plpgsql volatile security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid());
declare proposal public.ai_itinerary_proposals;
declare current_revision bigint;
declare operation jsonb;
declare day_id uuid;
declare favorite_id uuid;
declare favorite public.favorites;
declare next_position integer;
declare planned_time time;
begin
  if caller is null then raise exception 'UNAUTHORIZED'; end if;
  select * into proposal from public.ai_itinerary_proposals
  where id = p_proposal_id and user_id = caller for update;
  if not found then raise exception 'AI_PROPOSAL_NOT_FOUND'; end if;
  if proposal.status = 'applied' then return proposal; end if;
  if proposal.expires_at <= now() then raise exception 'AI_PROPOSAL_EXPIRED'; end if;
  select revision into current_revision from public.trips
  where id = proposal.trip_id and user_id = caller for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if current_revision <> proposal.base_revision then raise exception 'AI_PROPOSAL_STALE'; end if;
  for operation in select value from pg_catalog.jsonb_array_elements(proposal.operations) loop
    day_id := (operation->>'dayId')::uuid;
    favorite_id := (operation->>'favoriteId')::uuid;
    if not exists (select 1 from public.trip_days where id = day_id and trip_id = proposal.trip_id) then
      raise exception 'AI_PROPOSAL_STALE';
    end if;
    select * into favorite from public.favorites where id = favorite_id and user_id = caller;
    if not found then raise exception 'AI_PROPOSAL_STALE'; end if;
    select coalesce(max(position) + 1, 0) into next_position from public.trip_items where trip_day_id = day_id;
    planned_time := (operation->>'startTime')::time;
    insert into public.trip_items (
      trip_day_id, title, position, start_time, duration_minutes,
      place_provider, external_place_id, place_latitude, place_longitude,
      place_category, place_address, place_source, place_retrieved_at
    ) values (
      day_id, favorite.name, next_position, planned_time, (operation->>'durationMinutes')::integer,
      'geoapify', favorite.external_place_id, favorite.latitude, favorite.longitude,
      favorite.category, favorite.address, 'openstreetmap', favorite.retrieved_at
    );
  end loop;
  update public.trips set revision = revision + 1, updated_at = now()
  where id = proposal.trip_id;
  update public.ai_itinerary_proposals set
    status = 'applied', applied_at = now(), applied_revision = current_revision + 1
  where id = proposal.id returning * into proposal;
  return proposal;
end;
$$;

create function public.apply_ai_itinerary_proposal(p_proposal_id uuid)
returns public.ai_itinerary_proposals
language sql volatile security invoker set search_path = ''
as $$ select private.apply_ai_itinerary_proposal(p_proposal_id); $$;

revoke all on function private.create_ai_itinerary_proposal(uuid,bigint,jsonb) from public, anon, authenticated;
revoke all on function private.apply_ai_itinerary_proposal(uuid) from public, anon, authenticated;
grant execute on function private.create_ai_itinerary_proposal(uuid,bigint,jsonb) to authenticated;
grant execute on function private.apply_ai_itinerary_proposal(uuid) to authenticated;
revoke all on function public.create_ai_itinerary_proposal(uuid,bigint,jsonb) from public, anon, authenticated;
revoke all on function public.apply_ai_itinerary_proposal(uuid) from public, anon, authenticated;
grant execute on function public.create_ai_itinerary_proposal(uuid,bigint,jsonb) to authenticated;
grant execute on function public.apply_ai_itinerary_proposal(uuid) to authenticated;
