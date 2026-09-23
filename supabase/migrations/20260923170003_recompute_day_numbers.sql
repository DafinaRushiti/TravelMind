-- A trip's start date may move while all existing days remain inside the
-- revised range. Keep the derived day numbers in sync in the same transaction.
create or replace function private.update_trip(
  p_trip_id uuid, p_expected_revision bigint, p_title text,
  p_destination_name text, p_destination_country text, p_destination_timezone text,
  p_start_date date, p_end_date date, p_status text
)
returns public.trips
language plpgsql volatile security definer set search_path = ''
as $$
declare current_revision bigint;
declare offset_value integer;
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

  select greatest(coalesce(max(day_number), 0), coalesce(max(date - p_start_date + 1), 0))
    + count(*) + 1 into offset_value
  from public.trip_days where trip_id = p_trip_id;
  update public.trip_days set day_number = day_number + offset_value where trip_id = p_trip_id;
  update public.trip_days set day_number = date - p_start_date + 1 where trip_id = p_trip_id;

  update public.trips set
    title = p_title, destination_name = p_destination_name,
    destination_country = p_destination_country, destination_timezone = p_destination_timezone,
    start_date = p_start_date, end_date = p_end_date, status = p_status,
    revision = revision + 1, updated_at = now()
  where id = p_trip_id returning * into result;
  return result;
end;
$$;
