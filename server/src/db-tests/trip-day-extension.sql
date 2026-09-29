-- Disposable local transaction. No persistent account/trip changes.
begin;
do $$
declare owner uuid := gen_random_uuid(); outsider uuid := gen_random_uuid(); trip public.trips; result jsonb; revision bigint; old_day uuid; old_item uuid; old_journey jsonb;
begin
 insert into auth.users(id,email) values(owner,'day-qa-' || owner || '@example.test');
 perform set_config('request.jwt.claim.sub',owner::text,true);
 trip := public.create_trip('Day QA','Milan','Italy','Europe/Rome','2030-10-01','2030-10-02');
 perform public.create_trip_day(trip.id,trip.revision,'2030-10-01');
 select id into old_day from public.trip_days where trip_id=trip.id;
 insert into public.trip_items(trip_day_id,title,position,start_time,duration_minutes,is_fixed) values(old_day,'Preserved booking',0,'09:00',60,true) returning id into old_item;
 insert into public.trip_journeys(day_id,trip_id,user_id,current_item_id,progress,itinerary_revision) values(old_day,trip.id,owner,old_item,jsonb_build_object(old_item::text,'visited'),1);
 select to_jsonb(j) into old_journey from public.trip_journeys j where day_id=old_day;
 select t.revision into revision from public.trips t where t.id=trip.id;
 result := public.add_reviewed_trip_day(trip.id,revision,'2030-10-03',true);
 if result->'trip'->>'end_date' <> '2030-10-03' then raise exception 'extension failed'; end if;
 if (select count(*) from public.trip_days where trip_id=trip.id) <> 2 then raise exception 'old day lost'; end if;
 if (select to_jsonb(j) from public.trip_journeys j where day_id=old_day) <> old_journey then raise exception 'journey changed'; end if;
 if not exists(select 1 from public.trip_items where id=old_item and title='Preserved booking' and start_time='09:00' and duration_minutes=60 and is_fixed) then raise exception 'fixed booking changed'; end if;
 begin
  perform public.add_reviewed_trip_day(trip.id,revision,'2030-10-04',true);
  raise exception 'stale review accepted';
 exception when others then if sqlerrm <> 'TRIP_CONFLICT' then raise; end if; end;
 select t.revision into revision from public.trips t where t.id=trip.id;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 begin
  perform public.add_reviewed_trip_day(trip.id,revision,'2030-10-04',true);
  raise exception 'cross owner accepted';
 exception when others then if sqlerrm <> 'TRIP_NOT_FOUND' then raise; end if; end;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 begin
  perform public.add_reviewed_trip_day(trip.id,revision,'2030-10-04',false);
  raise exception 'unreviewed extension accepted';
 exception when others then if sqlerrm <> 'TRIP_DATE_CONFLICT' then raise; end if; end;
 if (select end_date from public.trips where id=trip.id) <> '2030-10-03' then raise exception 'failed extension changed dates'; end if;
 result := public.add_reviewed_trip_day(trip.id,revision,'2030-10-02',false);
 if result->'trip'->>'end_date' <> '2030-10-03' then raise exception 'inside date altered range'; end if;
 select t.revision into revision from public.trips t where t.id=trip.id;
 -- Synthetic inconsistent old date forces creation to fail after the end-date update.
 insert into public.trip_days(trip_id,date,day_number) values(trip.id,'2030-10-04',4);
 begin
  perform public.add_reviewed_trip_day(trip.id,revision,'2030-10-04',true);
  raise exception 'duplicate day accepted';
 exception when unique_violation then null; end;
 if (select end_date from public.trips where id=trip.id) <> '2030-10-03' then raise exception 'partial extension survived'; end if;
 if (select t.revision from public.trips t where t.id=trip.id) <> revision then raise exception 'failed save changed revision'; end if;
 raise notice 'PASS extension, inside date, preserved booking/progress, stale review, ownership, denied extension and atomic rollback';
end $$;
rollback;
