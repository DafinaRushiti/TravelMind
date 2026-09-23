-- Trip mutations are atomic and owner-scoped. The privileged implementations
-- live outside the exposed Data API schema; public invoker wrappers are RPCs.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create function private.create_trip(
  p_title text, p_destination_name text, p_destination_country text,
  p_destination_timezone text, p_start_date date, p_end_date date
)
returns public.trips
language plpgsql volatile security definer set search_path = ''
as $$
declare result public.trips;
begin
  if (select auth.uid()) is null then
    raise exception 'UNAUTHORIZED';
  end if;
  insert into public.trips (user_id, title, destination_name, destination_country, destination_timezone, start_date, end_date)
  values ((select auth.uid()), p_title, p_destination_name, p_destination_country, p_destination_timezone, p_start_date, p_end_date)
  returning * into result;
  return result;
end;
$$;

create function public.create_trip(
  p_title text, p_destination_name text, p_destination_country text,
  p_destination_timezone text, p_start_date date, p_end_date date
)
returns public.trips
language sql volatile security invoker set search_path = ''
as $$
  select private.create_trip(p_title, p_destination_name, p_destination_country, p_destination_timezone, p_start_date, p_end_date);
$$;

create function private.update_trip(
  p_trip_id uuid, p_expected_revision bigint, p_title text,
  p_destination_name text, p_destination_country text, p_destination_timezone text,
  p_start_date date, p_end_date date, p_status text
)
returns public.trips
language plpgsql volatile security definer set search_path = ''
as $$
declare current_revision bigint;
declare result public.trips;
begin
  select revision into current_revision from public.trips
  where id = p_trip_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if current_revision <> p_expected_revision then raise exception 'TRIP_CONFLICT'; end if;
  if exists (
    select 1 from public.trip_days
    where trip_id = p_trip_id and (date < p_start_date or date > p_end_date)
  ) then raise exception 'TRIP_DATE_CONFLICT'; end if;
  update public.trips set
    title = p_title, destination_name = p_destination_name,
    destination_country = p_destination_country, destination_timezone = p_destination_timezone,
    start_date = p_start_date, end_date = p_end_date, status = p_status,
    revision = revision + 1, updated_at = now()
  where id = p_trip_id returning * into result;
  return result;
end;
$$;

create function public.update_trip(
  p_trip_id uuid, p_expected_revision bigint, p_title text,
  p_destination_name text, p_destination_country text, p_destination_timezone text,
  p_start_date date, p_end_date date, p_status text
)
returns public.trips
language sql volatile security invoker set search_path = ''
as $$
  select private.update_trip(p_trip_id, p_expected_revision, p_title, p_destination_name,
    p_destination_country, p_destination_timezone, p_start_date, p_end_date, p_status);
$$;

create function private.delete_trip(p_trip_id uuid, p_expected_revision bigint)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare current_revision bigint;
begin
  select revision into current_revision from public.trips
  where id = p_trip_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if current_revision <> p_expected_revision then raise exception 'TRIP_CONFLICT'; end if;
  delete from public.trips where id = p_trip_id;
  return true;
end;
$$;

create function public.delete_trip(p_trip_id uuid, p_expected_revision bigint)
returns boolean
language sql volatile security invoker set search_path = ''
as $$
  select private.delete_trip(p_trip_id, p_expected_revision);
$$;

revoke all on function private.create_trip(text,text,text,text,date,date) from public, anon, authenticated;
revoke all on function private.update_trip(uuid,bigint,text,text,text,text,date,date,text) from public, anon, authenticated;
revoke all on function private.delete_trip(uuid,bigint) from public, anon, authenticated;
grant execute on function private.create_trip(text,text,text,text,date,date) to authenticated;
grant execute on function private.update_trip(uuid,bigint,text,text,text,text,date,date,text) to authenticated;
grant execute on function private.delete_trip(uuid,bigint) to authenticated;

revoke all on function public.create_trip(text,text,text,text,date,date) from public, anon, authenticated;
revoke all on function public.update_trip(uuid,bigint,text,text,text,text,date,date,text) from public, anon, authenticated;
revoke all on function public.delete_trip(uuid,bigint) from public, anon, authenticated;
grant execute on function public.create_trip(text,text,text,text,date,date) to authenticated;
grant execute on function public.update_trip(uuid,bigint,text,text,text,text,date,date,text) to authenticated;
grant execute on function public.delete_trip(uuid,bigint) to authenticated;
