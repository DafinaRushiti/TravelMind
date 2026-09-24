-- User-reported fixed stops remain distinguishable from flexible suggestions.
alter table public.trip_items add column is_fixed boolean not null default false;
alter table public.ai_new_trip_proposals add column fixed_commitments jsonb not null default '[]'::jsonb
  check (jsonb_typeof(fixed_commitments) = 'array' and jsonb_array_length(fixed_commitments) <= 8);

create function private.validate_ai_fixed_commitments(p_operations jsonb, p_fixed jsonb)
returns boolean language plpgsql stable security invoker set search_path = ''
as $$
declare commitment jsonb; seen text[] := array[]::text[];
begin
  if p_fixed is null or jsonb_typeof(p_fixed) <> 'array' or jsonb_array_length(p_fixed) > 8 then return false; end if;
  for commitment in select value from pg_catalog.jsonb_array_elements(p_fixed) loop
    if jsonb_typeof(commitment) <> 'object' or
       (select count(*) from pg_catalog.jsonb_object_keys(commitment)) <> 4 or
       not (commitment ? 'dayDate' and commitment ? 'placeId' and commitment ? 'startTime' and commitment ? 'durationMinutes') or
       jsonb_typeof(commitment->'dayDate') <> 'string' or
       jsonb_typeof(commitment->'placeId') <> 'string' or
       jsonb_typeof(commitment->'startTime') <> 'string' or
       jsonb_typeof(commitment->'durationMinutes') <> 'number' or
       commitment->>'placeId' = any(seen) or
       not exists (
         select 1 from pg_catalog.jsonb_array_elements(p_operations) operation
         where operation->>'dayDate' = commitment->>'dayDate' and
           operation->>'placeId' = commitment->>'placeId' and
           operation->>'startTime' = commitment->>'startTime' and
           operation->>'durationMinutes' = commitment->>'durationMinutes'
       ) then return false; end if;
    seen := pg_catalog.array_append(seen, commitment->>'placeId');
  end loop;
  return true;
end;
$$;

create function private.create_ai_multi_day_trip_proposal_with_commitments(
  p_title text, p_destination_name text, p_destination_country text,
  p_destination_timezone text, p_start_date date, p_end_date date,
  p_operations jsonb, p_fixed_commitments jsonb
) returns public.ai_new_trip_proposals
language plpgsql volatile security definer set search_path = ''
as $$
declare result public.ai_new_trip_proposals;
begin
  if not private.validate_ai_fixed_commitments(p_operations, p_fixed_commitments) then raise exception 'AI_NEW_TRIP_INVALID'; end if;
  result := private.create_ai_multi_day_trip_proposal(p_title, p_destination_name, p_destination_country,
    p_destination_timezone, p_start_date, p_end_date, p_operations);
  update public.ai_new_trip_proposals set fixed_commitments = p_fixed_commitments
    where id = result.id returning * into result;
  return result;
end;
$$;

create function public.create_ai_multi_day_trip_proposal_with_commitments(
  p_title text, p_destination_name text, p_destination_country text,
  p_destination_timezone text, p_start_date date, p_end_date date,
  p_operations jsonb, p_fixed_commitments jsonb
) returns public.ai_new_trip_proposals
language sql volatile security invoker set search_path = ''
as $$ select private.create_ai_multi_day_trip_proposal_with_commitments(p_title, p_destination_name,
  p_destination_country, p_destination_timezone, p_start_date, p_end_date, p_operations, p_fixed_commitments); $$;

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
  update public.trips set revision = 1, updated_at = now() where id = trip.id;
  update public.ai_new_trip_proposals set status = 'applied', applied_at = now(), trip_id = trip.id
    where id = proposal.id returning * into proposal;
  return proposal;
end;
$$;

create function private.set_trip_item_fixed(p_item_id uuid, p_expected_revision bigint, p_is_fixed boolean)
returns public.trip_items language plpgsql volatile security definer set search_path = ''
as $$
declare trip_id uuid; result public.trip_items;
begin
  select days.trip_id into trip_id from public.trip_items items
    join public.trip_days days on days.id = items.trip_day_id where items.id = p_item_id;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  perform private.lock_owned_trip(trip_id, p_expected_revision);
  update public.trip_items set is_fixed = p_is_fixed, updated_at = now()
    where id = p_item_id returning * into result;
  update public.trips set revision = revision + 1, updated_at = now() where id = trip_id;
  return result;
end;
$$;
create function public.set_trip_item_fixed(p_item_id uuid, p_expected_revision bigint, p_is_fixed boolean)
returns public.trip_items language sql volatile security invoker set search_path = ''
as $$ select private.set_trip_item_fixed(p_item_id, p_expected_revision, p_is_fixed); $$;

revoke all on function private.validate_ai_fixed_commitments(jsonb,jsonb) from public, anon, authenticated;
revoke all on function private.create_ai_multi_day_trip_proposal_with_commitments(text,text,text,text,date,date,jsonb,jsonb) from public, anon, authenticated;
revoke all on function public.create_ai_multi_day_trip_proposal_with_commitments(text,text,text,text,date,date,jsonb,jsonb) from public, anon, authenticated;
revoke all on function private.set_trip_item_fixed(uuid,bigint,boolean) from public, anon, authenticated;
revoke all on function public.set_trip_item_fixed(uuid,bigint,boolean) from public, anon, authenticated;
grant execute on function private.validate_ai_fixed_commitments(jsonb,jsonb) to authenticated;
grant execute on function private.create_ai_multi_day_trip_proposal_with_commitments(text,text,text,text,date,date,jsonb,jsonb) to authenticated;
grant execute on function public.create_ai_multi_day_trip_proposal_with_commitments(text,text,text,text,date,date,jsonb,jsonb) to authenticated;
grant execute on function private.set_trip_item_fixed(uuid,bigint,boolean) to authenticated;
grant execute on function public.set_trip_item_fixed(uuid,bigint,boolean) to authenticated;
