-- Save one reviewed manual edit and its later start times in one transaction.
create function private.update_trip_item_schedule(
  p_item_id uuid, p_expected_revision bigint, p_title text,
  p_start_time time without time zone, p_duration_minutes integer, p_notes text,
  p_schedule jsonb, p_journey_revision integer
) returns public.trip_items
language plpgsql volatile security definer set search_path = ''
as $$
declare target public.trip_items;
declare parent_id uuid;
declare journey public.trip_journeys;
declare entry jsonb;
declare stop public.trip_items;
declare result public.trip_items;
begin
  select * into target from public.trip_items where id = p_item_id;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  select trip_id into parent_id from public.trip_days where id = target.trip_day_id;
  perform private.lock_owned_trip(parent_id, p_expected_revision);
  select * into journey from public.trip_journeys where trip_id = parent_id and day_id = target.trip_day_id and user_id = auth.uid() for update;
  if journey.revision is distinct from p_journey_revision then raise exception 'SCHEDULE_JOURNEY_CHANGED'; end if;
  if jsonb_typeof(p_schedule) <> 'array' or jsonb_array_length(p_schedule) <> (select count(*) from public.trip_items where trip_day_id = target.trip_day_id)
     or (select count(distinct value->>'id') from jsonb_array_elements(p_schedule)) <> jsonb_array_length(p_schedule) then raise exception 'SCHEDULE_INVALID'; end if;
  for entry in select value from jsonb_array_elements(p_schedule) loop
    select * into stop from public.trip_items where id = (entry->>'id')::uuid and trip_day_id = target.trip_day_id;
    if not found then raise exception 'SCHEDULE_INVALID'; end if;
    if (stop.is_fixed or coalesce(journey.progress->>stop.id::text, '') in ('visited', 'skipped')) and
       (stop.start_time is distinct from (entry->>'start_time')::time or (stop.id = p_item_id and stop.duration_minutes is distinct from p_duration_minutes)) then raise exception 'SCHEDULE_PROTECTED'; end if;
    if stop.id = p_item_id and (entry->>'start_time')::time is distinct from p_start_time then raise exception 'SCHEDULE_INVALID'; end if;
  end loop;
  update public.trip_items set title = p_title, start_time = p_start_time, duration_minutes = p_duration_minutes, notes = p_notes where id = p_item_id;
  for entry in select value from jsonb_array_elements(p_schedule) loop
    update public.trip_items set start_time = (entry->>'start_time')::time where id = (entry->>'id')::uuid and start_time is distinct from (entry->>'start_time')::time;
  end loop;
  update public.trips set revision = revision + 1 where id = parent_id;
  select * into result from public.trip_items where id = p_item_id;
  return result;
end;
$$;
create function public.update_trip_item_schedule(
  p_item_id uuid, p_expected_revision bigint, p_title text,
  p_start_time time without time zone, p_duration_minutes integer, p_notes text,
  p_schedule jsonb, p_journey_revision integer
) returns public.trip_items language sql volatile security invoker set search_path = ''
as $$ select private.update_trip_item_schedule(p_item_id, p_expected_revision, p_title, p_start_time, p_duration_minutes, p_notes, p_schedule, p_journey_revision); $$;
revoke all on function private.update_trip_item_schedule(uuid,bigint,text,time,integer,text,jsonb,integer) from public, anon, authenticated;
revoke all on function public.update_trip_item_schedule(uuid,bigint,text,time,integer,text,jsonb,integer) from public, anon, authenticated;
grant execute on function private.update_trip_item_schedule(uuid,bigint,text,time,integer,text,jsonb,integer) to authenticated;
grant execute on function public.update_trip_item_schedule(uuid,bigint,text,time,integer,text,jsonb,integer) to authenticated;
