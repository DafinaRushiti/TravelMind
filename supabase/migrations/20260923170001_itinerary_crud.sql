-- Each itinerary mutation locks its parent trip and advances one revision.
-- Direct table writes stay closed to authenticated clients.
create function private.lock_owned_trip(p_trip_id uuid, p_expected_revision bigint)
returns public.trips
language plpgsql volatile security definer set search_path = ''
as $$
declare result public.trips;
begin
  select * into result from public.trips
  where id = p_trip_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if result.revision <> p_expected_revision then raise exception 'TRIP_CONFLICT'; end if;
  return result;
end;
$$;

create function private.create_trip_day(p_trip_id uuid, p_expected_revision bigint, p_date date)
returns public.trip_days
language plpgsql volatile security definer set search_path = ''
as $$
declare trip public.trips;
declare result public.trip_days;
begin
  trip := private.lock_owned_trip(p_trip_id, p_expected_revision);
  if p_date < trip.start_date or p_date > trip.end_date then raise exception 'TRIP_DATE_CONFLICT'; end if;
  insert into public.trip_days (trip_id, date, day_number)
  values (p_trip_id, p_date, p_date - trip.start_date + 1) returning * into result;
  update public.trips set revision = revision + 1, updated_at = now() where id = p_trip_id;
  return result;
end;
$$;

create function public.create_trip_day(p_trip_id uuid, p_expected_revision bigint, p_date date)
returns public.trip_days
language sql volatile security invoker set search_path = ''
as $$ select private.create_trip_day(p_trip_id, p_expected_revision, p_date); $$;

create function private.update_trip_day(p_day_id uuid, p_expected_revision bigint, p_date date)
returns public.trip_days
language plpgsql volatile security definer set search_path = ''
as $$
declare trip_id uuid;
declare trip public.trips;
declare result public.trip_days;
begin
  select trip_days.trip_id into trip_id from public.trip_days where id = p_day_id;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  trip := private.lock_owned_trip(trip_id, p_expected_revision);
  if p_date < trip.start_date or p_date > trip.end_date then raise exception 'TRIP_DATE_CONFLICT'; end if;
  update public.trip_days set date = p_date, day_number = p_date - trip.start_date + 1
  where id = p_day_id returning * into result;
  update public.trips set revision = revision + 1, updated_at = now() where id = trip_id;
  return result;
end;
$$;

create function public.update_trip_day(p_day_id uuid, p_expected_revision bigint, p_date date)
returns public.trip_days
language sql volatile security invoker set search_path = ''
as $$ select private.update_trip_day(p_day_id, p_expected_revision, p_date); $$;

create function private.delete_trip_day(p_day_id uuid, p_expected_revision bigint)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare trip_id uuid;
begin
  select trip_days.trip_id into trip_id from public.trip_days where id = p_day_id;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  perform private.lock_owned_trip(trip_id, p_expected_revision);
  delete from public.trip_days where id = p_day_id;
  update public.trips set revision = revision + 1, updated_at = now() where id = trip_id;
  return true;
end;
$$;

create function public.delete_trip_day(p_day_id uuid, p_expected_revision bigint)
returns boolean
language sql volatile security invoker set search_path = ''
as $$ select private.delete_trip_day(p_day_id, p_expected_revision); $$;

create function private.create_trip_item(
  p_day_id uuid, p_expected_revision bigint, p_title text,
  p_start_time time without time zone, p_duration_minutes integer, p_notes text
)
returns public.trip_items
language plpgsql volatile security definer set search_path = ''
as $$
declare trip_id uuid;
declare next_position integer;
declare result public.trip_items;
begin
  select trip_days.trip_id into trip_id from public.trip_days where id = p_day_id;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  perform private.lock_owned_trip(trip_id, p_expected_revision);
  select coalesce(max(position) + 1, 0) into next_position from public.trip_items where trip_day_id = p_day_id;
  insert into public.trip_items (trip_day_id, title, position, start_time, duration_minutes, notes)
  values (p_day_id, p_title, next_position, p_start_time, p_duration_minutes, p_notes) returning * into result;
  update public.trips set revision = revision + 1, updated_at = now() where id = trip_id;
  return result;
end;
$$;

create function public.create_trip_item(
  p_day_id uuid, p_expected_revision bigint, p_title text,
  p_start_time time without time zone, p_duration_minutes integer, p_notes text
)
returns public.trip_items
language sql volatile security invoker set search_path = ''
as $$ select private.create_trip_item(p_day_id, p_expected_revision, p_title, p_start_time, p_duration_minutes, p_notes); $$;

create function private.update_trip_item(
  p_item_id uuid, p_expected_revision bigint, p_title text,
  p_start_time time without time zone, p_duration_minutes integer, p_notes text
)
returns public.trip_items
language plpgsql volatile security definer set search_path = ''
as $$
declare trip_id uuid;
declare result public.trip_items;
begin
  select trip_days.trip_id into trip_id from public.trip_items
  join public.trip_days on trip_days.id = trip_items.trip_day_id
  where trip_items.id = p_item_id;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  perform private.lock_owned_trip(trip_id, p_expected_revision);
  update public.trip_items set title = p_title, start_time = p_start_time,
    duration_minutes = p_duration_minutes, notes = p_notes, updated_at = now()
  where id = p_item_id returning * into result;
  update public.trips set revision = revision + 1, updated_at = now() where id = trip_id;
  return result;
end;
$$;

create function public.update_trip_item(
  p_item_id uuid, p_expected_revision bigint, p_title text,
  p_start_time time without time zone, p_duration_minutes integer, p_notes text
)
returns public.trip_items
language sql volatile security invoker set search_path = ''
as $$ select private.update_trip_item(p_item_id, p_expected_revision, p_title, p_start_time, p_duration_minutes, p_notes); $$;

create function private.delete_trip_item(p_item_id uuid, p_expected_revision bigint)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare trip_id uuid;
begin
  select trip_days.trip_id into trip_id from public.trip_items
  join public.trip_days on trip_days.id = trip_items.trip_day_id
  where trip_items.id = p_item_id;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  perform private.lock_owned_trip(trip_id, p_expected_revision);
  delete from public.trip_items where id = p_item_id;
  update public.trips set revision = revision + 1, updated_at = now() where id = trip_id;
  return true;
end;
$$;

create function public.delete_trip_item(p_item_id uuid, p_expected_revision bigint)
returns boolean
language sql volatile security invoker set search_path = ''
as $$ select private.delete_trip_item(p_item_id, p_expected_revision); $$;

revoke all on function private.lock_owned_trip(uuid,bigint) from public, anon, authenticated;
revoke all on function private.create_trip_day(uuid,bigint,date) from public, anon, authenticated;
revoke all on function private.update_trip_day(uuid,bigint,date) from public, anon, authenticated;
revoke all on function private.delete_trip_day(uuid,bigint) from public, anon, authenticated;
revoke all on function private.create_trip_item(uuid,bigint,text,time without time zone,integer,text) from public, anon, authenticated;
revoke all on function private.update_trip_item(uuid,bigint,text,time without time zone,integer,text) from public, anon, authenticated;
revoke all on function private.delete_trip_item(uuid,bigint) from public, anon, authenticated;

revoke all on function public.create_trip_day(uuid,bigint,date) from public, anon, authenticated;
revoke all on function public.update_trip_day(uuid,bigint,date) from public, anon, authenticated;
revoke all on function public.delete_trip_day(uuid,bigint) from public, anon, authenticated;
revoke all on function public.create_trip_item(uuid,bigint,text,time without time zone,integer,text) from public, anon, authenticated;
revoke all on function public.update_trip_item(uuid,bigint,text,time without time zone,integer,text) from public, anon, authenticated;
revoke all on function public.delete_trip_item(uuid,bigint) from public, anon, authenticated;

grant execute on function private.create_trip_day(uuid,bigint,date) to authenticated;
grant execute on function private.update_trip_day(uuid,bigint,date) to authenticated;
grant execute on function private.delete_trip_day(uuid,bigint) to authenticated;
grant execute on function private.create_trip_item(uuid,bigint,text,time without time zone,integer,text) to authenticated;
grant execute on function private.update_trip_item(uuid,bigint,text,time without time zone,integer,text) to authenticated;
grant execute on function private.delete_trip_item(uuid,bigint) to authenticated;

grant execute on function public.create_trip_day(uuid,bigint,date) to authenticated;
grant execute on function public.update_trip_day(uuid,bigint,date) to authenticated;
grant execute on function public.delete_trip_day(uuid,bigint) to authenticated;
grant execute on function public.create_trip_item(uuid,bigint,text,time without time zone,integer,text) to authenticated;
grant execute on function public.update_trip_item(uuid,bigint,text,time without time zone,integer,text) to authenticated;
grant execute on function public.delete_trip_item(uuid,bigint) to authenticated;
