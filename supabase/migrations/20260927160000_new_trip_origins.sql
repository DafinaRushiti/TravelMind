alter table public.trip_origins add column return_to_origin boolean not null default false;
create function private.set_trip_origin_with_return(p_trip_id uuid,p_expected_revision bigint,p_name text,p_address text,p_external_place_id text,p_latitude double precision,p_longitude double precision,p_kind text,p_return_to_origin boolean)
returns public.trip_origins language plpgsql volatile security definer set search_path = '' as $$
declare result public.trip_origins;
begin
  result := private.set_trip_origin(p_trip_id,p_expected_revision,p_name,p_address,p_external_place_id,p_latitude,p_longitude,p_kind);
  update public.trip_origins set return_to_origin=p_return_to_origin where trip_id=result.trip_id returning * into result;
  return result;
end; $$;
create function public.set_trip_origin_with_return(p_trip_id uuid,p_expected_revision bigint,p_name text,p_address text,p_external_place_id text,p_latitude double precision,p_longitude double precision,p_kind text,p_return_to_origin boolean)
returns public.trip_origins language sql volatile security invoker set search_path = '' as $$
select private.set_trip_origin_with_return(p_trip_id,p_expected_revision,p_name,p_address,p_external_place_id,p_latitude,p_longitude,p_kind,p_return_to_origin); $$;
revoke all on function private.set_trip_origin_with_return(uuid,bigint,text,text,text,double precision,double precision,text,boolean) from public,anon,authenticated;
revoke all on function public.set_trip_origin_with_return(uuid,bigint,text,text,text,double precision,double precision,text,boolean) from public,anon,authenticated;
grant execute on function private.set_trip_origin_with_return(uuid,bigint,text,text,text,double precision,double precision,text,boolean) to authenticated;
grant execute on function public.set_trip_origin_with_return(uuid,bigint,text,text,text,double precision,double precision,text,boolean) to authenticated;
-- Immutable reviewed origin saved atomically with a confirmed new itinerary.
create function private.validate_new_trip_origin(value jsonb) returns boolean
language plpgsql immutable security invoker set search_path = '' as $$
begin
  if value is null or jsonb_typeof(value) <> 'object' then return false; end if;
  return coalesce(value ?& array['query','name','address','external_place_id','latitude','longitude','kind','provider','return_to_origin']
    and (select count(*) from pg_catalog.jsonb_object_keys(value)) = 9
    and char_length(value->>'query') between 3 and 160
    and char_length(value->>'name') between 1 and 160
    and char_length(value->>'address') between 1 and 300
    and char_length(value->>'external_place_id') between 1 and 512
    and jsonb_typeof(value->'latitude') = 'number' and jsonb_typeof(value->'longitude') = 'number'
    and (value->>'latitude')::double precision between -90 and 90
    and (value->>'longitude')::double precision between -180 and 180
    and jsonb_typeof(value->'return_to_origin') = 'boolean'
    and not exists (select 1 from pg_catalog.jsonb_each(value) entry where entry.key in ('query','name','address','external_place_id','kind','provider') and jsonb_typeof(entry.value) <> 'string')
    and value->>'kind' in ('stay','start') and value->>'provider' = 'geoapify', false);
exception when others then return false;
end; $$;
alter table public.ai_new_trip_proposals add column origin jsonb;
alter table public.ai_new_trip_proposals add constraint valid_proposal_origin check (origin is null or private.validate_new_trip_origin(origin));
create function private.create_ai_multi_day_trip_proposal_with_origin(
  p_title text, p_destination_name text, p_destination_country text, p_destination_timezone text,
  p_start_date date, p_end_date date, p_operations jsonb, p_fixed_commitments jsonb, p_origin jsonb
) returns public.ai_new_trip_proposals language plpgsql volatile security definer set search_path = '' as $$
declare result public.ai_new_trip_proposals;
begin
  if not private.validate_new_trip_origin(p_origin) then raise exception 'AI_NEW_TRIP_INVALID'; end if;
  result := private.create_ai_multi_day_trip_proposal_with_commitments(p_title,p_destination_name,p_destination_country,p_destination_timezone,p_start_date,p_end_date,p_operations,p_fixed_commitments);
  update public.ai_new_trip_proposals set origin=p_origin where id=result.id returning * into result;
  return result;
end; $$;
create function public.create_ai_multi_day_trip_proposal_with_origin(
  p_title text, p_destination_name text, p_destination_country text, p_destination_timezone text,
  p_start_date date, p_end_date date, p_operations jsonb, p_fixed_commitments jsonb, p_origin jsonb
) returns public.ai_new_trip_proposals language sql volatile security invoker set search_path = '' as $$
select private.create_ai_multi_day_trip_proposal_with_origin(p_title,p_destination_name,p_destination_country,p_destination_timezone,p_start_date,p_end_date,p_operations,p_fixed_commitments,p_origin); $$;
revoke all on function private.validate_new_trip_origin(jsonb) from public,anon,authenticated;
grant execute on function private.validate_new_trip_origin(jsonb) to authenticated, service_role;
revoke all on function private.create_ai_multi_day_trip_proposal_with_origin(text,text,text,text,date,date,jsonb,jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.create_ai_multi_day_trip_proposal_with_origin(text,text,text,text,date,date,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function private.create_ai_multi_day_trip_proposal_with_origin(text,text,text,text,date,date,jsonb,jsonb,jsonb) to authenticated;
grant execute on function public.create_ai_multi_day_trip_proposal_with_origin(text,text,text,text,date,date,jsonb,jsonb,jsonb) to authenticated;
create or replace function private.apply_ai_new_trip_proposal(p_proposal_id uuid)
returns public.ai_new_trip_proposals language plpgsql volatile security definer set search_path = ''
as $$
declare proposal public.ai_new_trip_proposals; trip public.trips; day_id uuid; operation jsonb;
declare next_position integer; target_date date; fixed boolean;
begin
  if (select auth.uid()) is null then raise exception 'UNAUTHORIZED'; end if;
  select * into proposal from public.ai_new_trip_proposals
    where id = p_proposal_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'AI_NEW_TRIP_NOT_FOUND'; end if;
  if proposal.status = 'applied' then return proposal; end if;
  if proposal.expires_at <= now() then raise exception 'AI_NEW_TRIP_EXPIRED'; end if;
  if proposal.multi_day_operations is null then
    if not private.validate_ai_new_trip_operations(proposal.operations) or
       jsonb_array_length(proposal.fixed_commitments) <> 0 then raise exception 'AI_NEW_TRIP_INVALID'; end if;
  elsif not private.validate_ai_multi_day_operations(proposal.multi_day_operations, proposal.start_date, proposal.end_date) or
        not private.validate_ai_fixed_commitments(proposal.multi_day_operations, proposal.fixed_commitments) then
    raise exception 'AI_NEW_TRIP_INVALID';
  end if;
  if proposal.origin is not null and not private.validate_new_trip_origin(proposal.origin) then raise exception 'AI_NEW_TRIP_INVALID'; end if;
  trip := private.create_trip_with_days(proposal.title, proposal.destination_name,
    proposal.destination_country, proposal.destination_timezone, proposal.start_date, proposal.end_date);
  for operation in select value from pg_catalog.jsonb_array_elements(
    coalesce(proposal.multi_day_operations, proposal.operations))
    order by coalesce(value->>'dayDate', proposal.day_date::text), value->>'startTime' loop
    target_date := coalesce((operation->>'dayDate')::date, proposal.day_date);
    select id into day_id from public.trip_days where trip_id = trip.id and date = target_date;
    if not found then raise exception 'AI_NEW_TRIP_INVALID'; end if;
    select count(*) into next_position from public.trip_items where trip_day_id = day_id;
    select exists (
      select 1 from pg_catalog.jsonb_array_elements(proposal.fixed_commitments) commitment
      where commitment->>'dayDate' = target_date::text and commitment->>'placeId' = operation->>'placeId'
    ) into fixed;
    insert into public.trip_items (
      trip_day_id, title, position, start_time, duration_minutes,
      place_provider, external_place_id, place_latitude, place_longitude,
      place_category, place_address, place_source, place_retrieved_at, is_fixed
    ) values (
      day_id, operation->>'name', next_position, (operation->>'startTime')::time,
      (operation->>'durationMinutes')::integer, 'geoapify', operation->>'placeId',
      (operation->>'latitude')::numeric, (operation->>'longitude')::numeric,
      operation->>'category', operation->>'address', 'openstreetmap', now(), fixed
    );
  end loop;
  if proposal.origin is not null then
    insert into public.trip_origins (trip_id,name,address,external_place_id,latitude,longitude,kind,provider,return_to_origin)
    values (trip.id, proposal.origin->>'name', proposal.origin->>'address', proposal.origin->>'external_place_id',
      (proposal.origin->>'latitude')::double precision, (proposal.origin->>'longitude')::double precision,
      proposal.origin->>'kind', 'geoapify', (proposal.origin->>'return_to_origin')::boolean);
  end if;
  update public.trips set revision = 1, updated_at = now() where id = trip.id;
  update public.ai_new_trip_proposals set status = 'applied', applied_at = now(), trip_id = trip.id
    where id = proposal.id returning * into proposal;
  return proposal;
end;
$$;

