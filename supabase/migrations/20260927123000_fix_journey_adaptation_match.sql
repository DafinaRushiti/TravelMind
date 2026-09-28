-- Compare JSONB operation values explicitly. An implicit table alias comparison
-- rejected valid proposals even when every locked stop was unchanged.
create or replace function private.create_journey_day_revision_proposal(
  p_trip_id uuid, p_day_id uuid, p_base_revision bigint,
  p_journey_revision bigint, p_operations jsonb
) returns public.ai_day_revision_proposals
language plpgsql volatile security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid());
declare current_journey public.trip_journeys;
declare locked jsonb;
declare proposed public.ai_day_revision_proposals;
begin
  if caller is null then raise exception 'UNAUTHORIZED'; end if;
  select * into current_journey from public.trip_journeys
    where trip_id=p_trip_id and day_id=p_day_id and user_id=caller for update;
  if not found or current_journey.revision <> p_journey_revision or
     current_journey.itinerary_revision <> p_base_revision then
    raise exception 'JOURNEY_CHANGED';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',i.id,'position',i.position,'start_time',i.start_time,
    'duration_minutes',i.duration_minutes,'is_fixed',i.is_fixed
  ) order by i.position),'[]'::jsonb) into locked
  from public.trip_items i where i.trip_day_id=p_day_id and
    (i.is_fixed or ((current_journey.progress ? i.id::text) and
      current_journey.progress->>i.id::text in ('visited','skipped')));
  if exists (
    select 1 from jsonb_array_elements(locked) as l(value)
    where not exists (
      select 1 from jsonb_array_elements(p_operations) as o(value)
      where o.value->>'itemId'=l.value->>'id' and
        o.value->>'startTime'=left(l.value->>'start_time',5) and
        (o.value->>'durationMinutes')::integer=(l.value->>'duration_minutes')::integer
    )
  ) then raise exception 'JOURNEY_LOCKED_STOP'; end if;
  proposed := private.create_ai_day_revision_proposal(p_trip_id,p_day_id,p_base_revision,p_operations);
  update public.ai_day_revision_proposals set journey_revision=p_journey_revision,
    locked_items=locked where id=proposed.id returning * into proposed;
  return proposed;
end;
$$;
