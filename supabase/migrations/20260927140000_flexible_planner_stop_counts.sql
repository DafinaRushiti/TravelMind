-- Remove product stop-count caps; retain identity, ownership, time and operation validation.
do $$
declare constraint_name text;
begin
  select c.conname into constraint_name
    from pg_catalog.pg_constraint c
    where c.conrelid = 'public.ai_new_trip_proposals'::regclass
      and pg_catalog.pg_get_constraintdef(c.oid) like '%jsonb_array_length(operations)%'
      and pg_catalog.pg_get_constraintdef(c.oid) not like '%multi_day_operations%';
  if constraint_name is null then raise exception 'New trip operations constraint missing'; end if;
  execute format('alter table public.ai_new_trip_proposals drop constraint %I', constraint_name);
end;
$$;
alter table public.ai_new_trip_proposals
  add constraint ai_new_trip_nonempty_operations
  check (jsonb_typeof(operations) = 'array' and jsonb_array_length(operations) >= 1);

create or replace function private.validate_ai_new_trip_operations(p_operations jsonb)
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
  if p_operations is null or jsonb_typeof(p_operations) <> 'array' or jsonb_array_length(p_operations) < 1 then return false; end if;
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

create or replace function private.validate_ai_multi_day_operations(p_operations jsonb, p_start date, p_end date)
returns boolean language plpgsql stable security invoker set search_path = ''
as $$
declare operation jsonb; day_text text; day_value date; seen text[] := array[]::text[];
declare day_operations jsonb; item_count integer;
begin
  if p_operations is null or jsonb_typeof(p_operations) <> 'array' or jsonb_array_length(p_operations) < 1 then return false; end if;
  for operation in select value from pg_catalog.jsonb_array_elements(p_operations) loop
    if jsonb_typeof(operation) <> 'object' or (select count(*) from pg_catalog.jsonb_object_keys(operation)) <> 9 then return false; end if;
    day_text := operation->>'dayDate';
    if day_text is null or day_text !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
    begin day_value := day_text::date; exception when others then return false; end;
    if day_value not between p_start and p_end or day_value::text <> day_text or operation->>'placeId' = any(seen) then return false; end if;
    seen := pg_catalog.array_append(seen, operation->>'placeId');
  end loop;
  for day_text in select distinct value->>'dayDate' from pg_catalog.jsonb_array_elements(p_operations) loop
    select pg_catalog.jsonb_agg(value - 'dayDate' order by value->>'startTime'), count(*)
      into day_operations, item_count
      from pg_catalog.jsonb_array_elements(p_operations) where value->>'dayDate' = day_text;
    if not private.validate_ai_new_trip_operations(day_operations) then return false; end if;
  end loop;
  return true;
end;
$$;

do $$
declare constraint_name text;
begin
  for constraint_name in select c.conname from pg_catalog.pg_constraint c
    where c.conrelid = 'public.ai_new_trip_proposals'::regclass and c.contype = 'c'
      and pg_catalog.pg_get_constraintdef(c.oid) like '%jsonb_array_length(multi_day_operations)%'
  loop execute format('alter table public.ai_new_trip_proposals drop constraint %I', constraint_name); end loop;
end;
$$;
alter table public.ai_new_trip_proposals add constraint ai_new_trip_multi_day_nonempty
  check (multi_day_operations is null or (jsonb_typeof(multi_day_operations) = 'array' and jsonb_array_length(multi_day_operations) >= 1));

-- Allow exact saved-day revision previews for five mapped stops.
-- Existing owner, revision, operation, and expiry checks remain in the function.
do $$
declare constraint_name text;
begin
  select c.conname into constraint_name
  from pg_catalog.pg_constraint c
  where c.conrelid = 'public.ai_day_revision_proposals'::pg_catalog.regclass
    and c.contype = 'c'
    and pg_catalog.pg_get_constraintdef(c.oid) like '%jsonb_array_length(operations)%';
  if constraint_name is null then raise exception 'DAY_REVISION_CONSTRAINT_MISSING'; end if;
  execute pg_catalog.format('alter table public.ai_day_revision_proposals drop constraint %I', constraint_name);
end;
$$;
alter table public.ai_day_revision_proposals add constraint ai_day_revision_operations_count
  check (jsonb_typeof(operations) = 'array' and jsonb_array_length(operations) >= 1);
create or replace function private.create_ai_day_revision_proposal(
  p_trip_id uuid, p_day_id uuid, p_base_revision bigint, p_operations jsonb
) returns public.ai_day_revision_proposals
language plpgsql volatile security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid());
declare current_revision bigint;
declare operation jsonb;
declare item_id uuid;
declare start_at time;
declare duration integer;
declare previous_end integer := 360;
declare minute_of_day integer;
declare seen uuid[] := array[]::uuid[];
declare result public.ai_day_revision_proposals;
begin
  if caller is null then raise exception 'UNAUTHORIZED'; end if;
  select revision into current_revision from public.trips
    where id = p_trip_id and user_id = caller for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if current_revision <> p_base_revision then raise exception 'AI_PROPOSAL_STALE'; end if;
  if not exists (select 1 from public.trip_days where id = p_day_id and trip_id = p_trip_id) or
     (select count(*) from public.trip_items where trip_day_id = p_day_id) < 1 or
     p_operations is null or jsonb_typeof(p_operations) <> 'array' or
     jsonb_array_length(p_operations) < 1 then
    raise exception 'AI_PROPOSAL_INVALID';
  end if;
  for operation in select value from pg_catalog.jsonb_array_elements(p_operations) loop
    if jsonb_typeof(operation) <> 'object' or
       (select count(*) from pg_catalog.jsonb_object_keys(operation)) <> 3 or
       jsonb_typeof(operation->'itemId') <> 'string' or
       jsonb_typeof(operation->'startTime') <> 'string' or
       jsonb_typeof(operation->'durationMinutes') <> 'number' or
       operation->>'startTime' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'AI_PROPOSAL_INVALID';
    end if;
    begin
      item_id := (operation->>'itemId')::uuid;
      start_at := (operation->>'startTime')::time;
      duration := (operation->>'durationMinutes')::integer;
    exception when others then raise exception 'AI_PROPOSAL_INVALID';
    end;
    minute_of_day := extract(hour from start_at)::integer * 60 + extract(minute from start_at)::integer;
    if duration not between 15 and 240 or minute_of_day < previous_end or
       minute_of_day + duration > 1380 or item_id = any(seen) or
       not exists (select 1 from public.trip_items where id = item_id and trip_day_id = p_day_id) then
      raise exception 'AI_PROPOSAL_INVALID';
    end if;
    seen := pg_catalog.array_append(seen, item_id);
    previous_end := minute_of_day + duration;
  end loop;
  insert into public.ai_day_revision_proposals(user_id, trip_id, day_id, base_revision, operations)
    values(caller, p_trip_id, p_day_id, p_base_revision, p_operations) returning * into result;
  return result;
end;
$$;
