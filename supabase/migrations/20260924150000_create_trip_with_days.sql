-- Manual trip creation sets up every date in one transaction. The same
-- owner-scoped function can later be reused by confirmed AI proposals.
create function private.create_trip_with_days(
  p_title text, p_destination_name text, p_destination_country text,
  p_destination_timezone text, p_start_date date, p_end_date date
)
returns public.trips
language plpgsql volatile security definer set search_path = ''
as $$
declare result public.trips;
begin
  if p_start_date is null or p_end_date is null or p_end_date < p_start_date
     or p_end_date - p_start_date >= 366 then
    raise exception 'INVALID_TRIP';
  end if;

  result := private.create_trip(p_title, p_destination_name, p_destination_country,
    p_destination_timezone, p_start_date, p_end_date);

  insert into public.trip_days (trip_id, date, day_number)
  select result.id, p_start_date + day_offset, day_offset + 1
  from pg_catalog.generate_series(0, p_end_date - p_start_date) as day_offset;
  return result;
end;
$$;

create function public.create_trip_with_days(
  p_title text, p_destination_name text, p_destination_country text,
  p_destination_timezone text, p_start_date date, p_end_date date
)
returns public.trips
language sql volatile security invoker set search_path = ''
as $$
  select private.create_trip_with_days(p_title, p_destination_name, p_destination_country,
    p_destination_timezone, p_start_date, p_end_date);
$$;

revoke all on function private.create_trip_with_days(text,text,text,text,date,date) from public, anon, authenticated;
grant execute on function private.create_trip_with_days(text,text,text,text,date,date) to authenticated;
revoke all on function public.create_trip_with_days(text,text,text,text,date,date) from public, anon, authenticated;
grant execute on function public.create_trip_with_days(text,text,text,text,date,date) to authenticated;
