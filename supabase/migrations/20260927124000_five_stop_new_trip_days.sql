-- Allow five verified stops on each day of an exact multi-day trip preview.
-- Existing proposal ownership, expiry, fixed commitments, and total-trip limits remain enforced.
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
  add constraint ai_new_trip_five_stop_operations
  check (jsonb_typeof(operations) = 'array' and jsonb_array_length(operations) between 1 and 5);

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
  if p_operations is null or jsonb_typeof(p_operations) <> 'array' or jsonb_array_length(p_operations) not between 1 and 5 then return false; end if;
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
  if p_operations is null or jsonb_typeof(p_operations) <> 'array' or jsonb_array_length(p_operations) not between 1 and 20 then return false; end if;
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
    if item_count > 5 or not private.validate_ai_new_trip_operations(day_operations) then return false; end if;
  end loop;
  return true;
end;
$$;
