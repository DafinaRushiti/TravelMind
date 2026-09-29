-- Atomic reviewed day creation; keep existing stops and progress unchanged.
create function private.add_reviewed_trip_day(p_trip_id uuid, p_expected_revision bigint, p_date date, p_extend boolean)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare trip public.trips; day public.trip_days;
begin
  trip := private.lock_owned_trip(p_trip_id, p_expected_revision);
  if p_date is null or p_date < trip.start_date or p_date - trip.start_date >= 366 then raise exception 'TRIP_DATE_CONFLICT'; end if;
  if p_date > trip.end_date then
    if not coalesce(p_extend,false) then raise exception 'TRIP_DATE_CONFLICT'; end if;
    update public.trips set end_date = p_date where id = trip.id;
  end if;
  day := private.create_trip_day(trip.id, trip.revision, p_date);
  select * into trip from public.trips where id = trip.id;
  return jsonb_build_object('trip', to_jsonb(trip), 'day', to_jsonb(day));
end; $$;
create function public.add_reviewed_trip_day(p_trip_id uuid, p_expected_revision bigint, p_date date, p_extend boolean)
returns jsonb language sql volatile security invoker set search_path = '' as $$
 select private.add_reviewed_trip_day(p_trip_id,p_expected_revision,p_date,p_extend);
$$;
revoke all on function private.add_reviewed_trip_day(uuid,bigint,date,boolean) from public,anon,authenticated;
revoke all on function public.add_reviewed_trip_day(uuid,bigint,date,boolean) from public,anon,authenticated;
grant execute on function private.add_reviewed_trip_day(uuid,bigint,date,boolean) to authenticated;
grant execute on function public.add_reviewed_trip_day(uuid,bigint,date,boolean) to authenticated;
