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
  check (jsonb_typeof(operations) = 'array' and jsonb_array_length(operations) between 1 and 5);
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
     (select count(*) from public.trip_items where trip_day_id = p_day_id) not between 1 and 5 or
     p_operations is null or jsonb_typeof(p_operations) <> 'array' or
     jsonb_array_length(p_operations) not between 1 and 5 then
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
