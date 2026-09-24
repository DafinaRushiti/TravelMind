-- Add an exact multi-day snapshot while preserving existing one-day proposals.
alter table public.ai_new_trip_proposals add column multi_day_operations jsonb;
alter table public.ai_new_trip_proposals add constraint ai_new_trip_multi_day_shape
  check (multi_day_operations is null or (jsonb_typeof(multi_day_operations) = 'array' and jsonb_array_length(multi_day_operations) between 1 and 20));

create function private.validate_ai_multi_day_operations(p_operations jsonb, p_start date, p_end date)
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
    if item_count > 4 or not private.validate_ai_new_trip_operations(day_operations) then return false; end if;
  end loop;
  return true;
end;
$$;

create function private.create_ai_multi_day_trip_proposal(
  p_title text, p_destination_name text, p_destination_country text,
  p_destination_timezone text, p_start_date date, p_end_date date, p_operations jsonb
)
returns public.ai_new_trip_proposals language plpgsql volatile security definer set search_path = ''
as $$
declare result public.ai_new_trip_proposals; first_day text; first_operations jsonb;
begin
  if (select auth.uid()) is null then raise exception 'UNAUTHORIZED'; end if;
  if p_title is null or char_length(p_title) not between 1 and 160 or
     p_destination_name is null or char_length(p_destination_name) not between 1 and 160 or
     p_start_date is null or p_end_date is null or p_end_date < p_start_date or p_end_date - p_start_date >= 366 or
     not public.is_valid_destination_timezone(p_destination_timezone) or
     not private.validate_ai_multi_day_operations(p_operations, p_start_date, p_end_date) then raise exception 'AI_NEW_TRIP_INVALID'; end if;
  select min(value->>'dayDate') into first_day from pg_catalog.jsonb_array_elements(p_operations);
  select pg_catalog.jsonb_agg(value - 'dayDate' order by value->>'startTime') into first_operations
    from pg_catalog.jsonb_array_elements(p_operations) where value->>'dayDate' = first_day;
  insert into public.ai_new_trip_proposals (
    user_id, title, destination_name, destination_country, destination_timezone,
    start_date, end_date, day_date, operations, multi_day_operations
  ) values (
    (select auth.uid()), p_title, p_destination_name, p_destination_country, p_destination_timezone,
    p_start_date, p_end_date, first_day::date, first_operations, p_operations
  ) returning * into result;
  return result;
end;
$$;

create function public.create_ai_multi_day_trip_proposal(
  p_title text, p_destination_name text, p_destination_country text,
  p_destination_timezone text, p_start_date date, p_end_date date, p_operations jsonb
)
returns public.ai_new_trip_proposals language sql volatile security invoker set search_path = ''
as $$ select private.create_ai_multi_day_trip_proposal(p_title, p_destination_name, p_destination_country,
  p_destination_timezone, p_start_date, p_end_date, p_operations); $$;

create or replace function private.apply_ai_new_trip_proposal(p_proposal_id uuid)
returns public.ai_new_trip_proposals language plpgsql volatile security definer set search_path = ''
as $$
declare proposal public.ai_new_trip_proposals; trip public.trips; day_id uuid; operation jsonb;
declare next_position integer; target_date date;
begin
  if (select auth.uid()) is null then raise exception 'UNAUTHORIZED'; end if;
  select * into proposal from public.ai_new_trip_proposals
    where id = p_proposal_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'AI_NEW_TRIP_NOT_FOUND'; end if;
  if proposal.status = 'applied' then return proposal; end if;
  if proposal.expires_at <= now() then raise exception 'AI_NEW_TRIP_EXPIRED'; end if;
  if proposal.multi_day_operations is null then
    if not private.validate_ai_new_trip_operations(proposal.operations) then raise exception 'AI_NEW_TRIP_INVALID'; end if;
  elsif not private.validate_ai_multi_day_operations(proposal.multi_day_operations, proposal.start_date, proposal.end_date) then
    raise exception 'AI_NEW_TRIP_INVALID';
  end if;
  trip := private.create_trip_with_days(proposal.title, proposal.destination_name,
    proposal.destination_country, proposal.destination_timezone, proposal.start_date, proposal.end_date);
  for operation in select value from pg_catalog.jsonb_array_elements(
    coalesce(proposal.multi_day_operations, proposal.operations))
    order by coalesce(value->>'dayDate', proposal.day_date::text), value->>'startTime' loop
    target_date := coalesce((operation->>'dayDate')::date, proposal.day_date);
    select id into day_id from public.trip_days where trip_id = trip.id and date = target_date;
    if not found then raise exception 'AI_NEW_TRIP_INVALID'; end if;
    select count(*) into next_position from public.trip_items where trip_day_id = day_id;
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
  end loop;
  update public.trips set revision = 1, updated_at = now() where id = trip.id;
  update public.ai_new_trip_proposals set status = 'applied', applied_at = now(), trip_id = trip.id
    where id = proposal.id returning * into proposal;
  return proposal;
end;
$$;

revoke all on function private.validate_ai_multi_day_operations(jsonb,date,date) from public, anon, authenticated;
grant execute on function private.validate_ai_multi_day_operations(jsonb,date,date) to authenticated;
revoke all on function private.create_ai_multi_day_trip_proposal(text,text,text,text,date,date,jsonb) from public, anon, authenticated;
grant execute on function private.create_ai_multi_day_trip_proposal(text,text,text,text,date,date,jsonb) to authenticated;
revoke all on function public.create_ai_multi_day_trip_proposal(text,text,text,text,date,date,jsonb) from public, anon, authenticated;
grant execute on function public.create_ai_multi_day_trip_proposal(text,text,text,text,date,date,jsonb) to authenticated;
