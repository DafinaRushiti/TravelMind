-- Removing an unfinished stop closes the list gap before a fixed booking.
-- Protect its identity, time, duration and fixed flag, not its old list index.
-- Completed stops still retain their original position.
create or replace function private.check_journey_adaptation_apply()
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
    if not found or
       (current_journey.progress->>(locked->>'id') in ('visited','skipped') and
        item.position <> (locked->>'position')::integer) or
       item.start_time is distinct from (locked->>'start_time')::time or
       item.duration_minutes is distinct from (locked->>'duration_minutes')::integer or
       item.is_fixed is distinct from (locked->>'is_fixed')::boolean then
      raise exception 'JOURNEY_LOCKED_STOP';
    end if;
  end loop;
  return new;
end;
$$;
