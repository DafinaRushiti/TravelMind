-- Allow reviewed additions without replacing journey state, stop identities or progress.
create or replace function private.validate_saved_plan(p_trip_id uuid, p_days jsonb)
returns boolean language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare planned jsonb; visit jsonb; operations jsonb; existing public.trip_items; day_id uuid; seen_days uuid[] := '{}'; seen_items uuid[]; item_id uuid; journey_state public.trip_journeys; retained_order jsonb;
begin
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) not between 1 and 20 then return false; end if;
  for planned in select value from jsonb_array_elements(p_days) loop
    day_id := (planned->>'day_id')::uuid;
    if day_id = any(seen_days) or not exists(select 1 from public.trip_days d where d.id = day_id and d.trip_id = p_trip_id and d.date::text = planned->>'day_date') then return false; end if;
    seen_days := array_append(seen_days, day_id);
    select * into journey_state from public.trip_journeys j where j.day_id = day_id;
    if journey_state.day_id is not null then
      -- Both create/apply hold the owned trip lock, shared with journey actions.
      -- Progress is a review snapshot; advancing the journey invalidates it.
      if planned->'journey' is null or planned->'journey' = 'null'::jsonb or
         (planned->'journey'->>'revision')::bigint is distinct from journey_state.revision or
         (planned->'journey'->>'current_item_id')::uuid is distinct from journey_state.current_item_id or
         planned->'journey'->'progress' is distinct from journey_state.progress then return false; end if;
      select coalesce(jsonb_agg(i.id::text order by i.position), '[]'::jsonb) into retained_order
        from public.trip_items i where i.trip_day_id = day_id;
      -- Append additions after the existing journey; do not move completed/current stops.
      if (select coalesce(jsonb_agg(v->>'item_id' order by ordinal), '[]'::jsonb)
          from jsonb_array_elements(planned->'full_schedule') with ordinality as x(v, ordinal)
          where ordinal <= jsonb_array_length(retained_order)) is distinct from retained_order then return false; end if;
    elsif planned->'journey' is not null and planned->'journey' <> 'null'::jsonb then return false;
    end if;
    if jsonb_typeof(planned->'full_schedule') <> 'array' then return false; end if;
    select jsonb_agg(jsonb_build_object('placeId', v->>'place_id', 'name', v->>'name', 'startTime', v->>'start_time', 'durationMinutes', v->'duration_minutes', 'latitude', v->'latitude', 'longitude', v->'longitude', 'category', v->'category', 'address', v->'address')) into operations from jsonb_array_elements(planned->'full_schedule') v;
    if not private.validate_ai_new_trip_operations(operations) then return false; end if;
    seen_items := '{}';
    for visit in select value from jsonb_array_elements(planned->'full_schedule') loop
      item_id := (visit->>'item_id')::uuid;
      if item_id is not null then
        select * into existing from public.trip_items i where i.id = item_id and i.trip_day_id = day_id;
        if not found or item_id = any(seen_items) or coalesce(existing.external_place_id, existing.id::text) <> visit->>'place_id' then return false; end if;
        if existing.start_time is not null and existing.duration_minutes is not null and
           (existing.start_time <> (visit->>'start_time')::time or existing.duration_minutes <> (visit->>'duration_minutes')::integer) then return false; end if;
        if existing.is_fixed and (existing.start_time is null or existing.duration_minutes is null) then return false; end if;
        seen_items := array_append(seen_items, item_id);
      elsif exists(select 1 from public.trip_items i where i.trip_day_id = day_id and i.external_place_id = visit->>'place_id') then return false;
      end if;
    end loop;
    if (select count(*) from public.trip_items i where i.trip_day_id = day_id) <> cardinality(seen_items) then return false; end if;
  end loop;
  return true;
exception when others then return false;
end;
$$;

