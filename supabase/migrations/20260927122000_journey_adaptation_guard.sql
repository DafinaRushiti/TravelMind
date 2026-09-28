-- A journey-specific day proposal records the progress revision and immutable
-- visited, skipped, and fixed stops. The final apply is checked atomically.
alter table public.ai_day_revision_proposals
  add column journey_revision bigint,
  add column locked_items jsonb;
alter table public.ai_day_revision_proposals
  add constraint journey_adaptation_snapshot_check check (
    (journey_revision is null and locked_items is null) or
    (journey_revision >= 0 and jsonb_typeof(locked_items) = 'array')
  );

create function private.create_journey_day_revision_proposal(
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
    (i.is_fixed or current_journey.progress ? i.id::text and
      current_journey.progress->>i.id::text in ('visited','skipped'));
  if exists (
    select 1 from jsonb_array_elements(locked) value
    where not exists (
      select 1 from jsonb_array_elements(p_operations) operation
      where operation->>'itemId'=value->>'id' and
        operation->>'startTime'=left(value->>'start_time',5) and
        (operation->>'durationMinutes')::integer=(value->>'duration_minutes')::integer
    )
  ) then raise exception 'JOURNEY_LOCKED_STOP'; end if;
  proposed := private.create_ai_day_revision_proposal(p_trip_id,p_day_id,p_base_revision,p_operations);
  update public.ai_day_revision_proposals set journey_revision=p_journey_revision,
    locked_items=locked where id=proposed.id returning * into proposed;
  return proposed;
end;
$$;

create function public.create_journey_day_revision_proposal(
  p_trip_id uuid, p_day_id uuid, p_base_revision bigint,
  p_journey_revision bigint, p_operations jsonb
) returns public.ai_day_revision_proposals
language sql volatile security invoker set search_path = ''
as $$ select private.create_journey_day_revision_proposal(p_trip_id,p_day_id,p_base_revision,p_journey_revision,p_operations); $$;

create function private.check_journey_adaptation_apply()
returns trigger language plpgsql volatile security definer set search_path = ''
as $$
declare current_journey public.trip_journeys;
declare locked jsonb;
declare item public.trip_items;
begin
  if old.journey_revision is null or new.status <> 'applied' then return new; end if;
  select * into current_journey from public.trip_journeys
    where trip_id=old.trip_id and day_id=old.day_id and user_id=old.user_id for update;
  if not found or current_journey.revision <> old.journey_revision then
    raise exception 'JOURNEY_CHANGED';
  end if;
  for locked in select value from jsonb_array_elements(old.locked_items) loop
    select * into item from public.trip_items where id=(locked->>'id')::uuid and trip_day_id=old.day_id;
    if not found or item.position <> (locked->>'position')::integer or
       item.start_time is distinct from (locked->>'start_time')::time or
       item.duration_minutes is distinct from (locked->>'duration_minutes')::integer or
       item.is_fixed is distinct from (locked->>'is_fixed')::boolean then
      raise exception 'JOURNEY_LOCKED_STOP';
    end if;
  end loop;
  return new;
end;
$$;
create trigger check_journey_adaptation_apply before update of status
  on public.ai_day_revision_proposals for each row
  when (old.status='pending' and new.status='applied')
  execute function private.check_journey_adaptation_apply();

revoke all on function private.create_journey_day_revision_proposal(uuid,uuid,bigint,bigint,jsonb) from public,anon,authenticated;
revoke all on function private.check_journey_adaptation_apply() from public,anon,authenticated;
revoke all on function public.create_journey_day_revision_proposal(uuid,uuid,bigint,bigint,jsonb) from public,anon,authenticated;
grant execute on function private.create_journey_day_revision_proposal(uuid,uuid,bigint,bigint,jsonb) to authenticated;
grant execute on function public.create_journey_day_revision_proposal(uuid,uuid,bigint,bigint,jsonb) to authenticated;
