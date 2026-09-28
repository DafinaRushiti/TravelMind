-- Exact, owner-scoped review of additions to existing days. Applying all days is atomic.
create table public.ai_saved_plan_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  base_revision bigint not null,
  days jsonb not null,
  status text not null default 'pending' check (status in ('pending','applied')),
  expires_at timestamptz not null default (now() + interval '20 minutes'),
  created_at timestamptz not null default now(),
  applied_revision bigint
);
alter table public.ai_saved_plan_proposals enable row level security;
grant select on public.ai_saved_plan_proposals to authenticated;
revoke insert, update, delete on public.ai_saved_plan_proposals from anon, authenticated;
create policy saved_plan_owner_read on public.ai_saved_plan_proposals for select to authenticated using (user_id = (select auth.uid()));

create function private.validate_saved_plan(p_trip_id uuid, p_days jsonb)
returns boolean language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_variable
declare planned jsonb; visit jsonb; operations jsonb; existing public.trip_items; day_id uuid; seen_days uuid[] := '{}'; seen_items uuid[]; item_id uuid;
begin
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) not between 1 and 20 then return false; end if;
  for planned in select value from jsonb_array_elements(p_days) loop
    day_id := (planned->>'day_id')::uuid;
    if day_id = any(seen_days) or not exists(select 1 from public.trip_days d where d.id = day_id and d.trip_id = p_trip_id and d.date::text = planned->>'day_date') then return false; end if;
    seen_days := array_append(seen_days, day_id);
    if exists(select 1 from public.trip_journeys j where j.day_id = day_id) then return false; end if;
    if jsonb_typeof(planned->'full_schedule') <> 'array' then return false; end if;
    select jsonb_agg(jsonb_build_object('placeId', v->>'place_id', 'name', v->>'name', 'startTime', v->>'start_time', 'durationMinutes', v->'duration_minutes', 'latitude', v->'latitude', 'longitude', v->'longitude', 'category', v->'category', 'address', v->'address')) into operations from jsonb_array_elements(planned->'full_schedule') v;
    if not private.validate_ai_new_trip_operations(operations) then return false; end if;
    seen_items := '{}';
    for visit in select value from jsonb_array_elements(planned->'full_schedule') loop
      item_id := (visit->>'item_id')::uuid;
      if item_id is not null then
        select * into existing from public.trip_items i where i.id = item_id and i.trip_day_id = day_id;
        if not found or item_id = any(seen_items) or coalesce(existing.external_place_id, existing.id::text) <> visit->>'place_id' then return false; end if;
        if existing.start_time is not null and existing.duration_minutes is not null and
           (existing.start_time <> (visit->>'start_time')::time or existing.duration_minutes <> (visit->>'duration_minutes')::integer) then return false; end if;
        if existing.is_fixed and (existing.start_time is null or existing.duration_minutes is null) then return false; end if;
        seen_items := array_append(seen_items, item_id);
      elsif exists(select 1 from public.trip_items i where i.trip_day_id = day_id and i.external_place_id = visit->>'place_id') then return false;
      end if;
    end loop;
    if (select count(*) from public.trip_items i where i.trip_day_id = day_id) <> cardinality(seen_items) then return false; end if;
  end loop;
  return true;
exception when others then return false;
end;
$$;

create function private.create_saved_plan_proposal(p_trip_id uuid, p_base_revision bigint, p_days jsonb)
returns public.ai_saved_plan_proposals language plpgsql volatile security definer set search_path = '' as $$
declare result public.ai_saved_plan_proposals;
begin
  perform private.lock_owned_trip(p_trip_id, p_base_revision);
  if not private.validate_saved_plan(p_trip_id, p_days) then raise exception 'SAVED_PLAN_INVALID'; end if;
  insert into public.ai_saved_plan_proposals(user_id, trip_id, base_revision, days) values(auth.uid(), p_trip_id, p_base_revision, p_days) returning * into result;
  return result;
end;
$$;
create function public.create_saved_plan_proposal(p_trip_id uuid, p_base_revision bigint, p_days jsonb)
returns public.ai_saved_plan_proposals language sql volatile security invoker set search_path = '' as $$ select private.create_saved_plan_proposal(p_trip_id,p_base_revision,p_days); $$;

create function private.apply_saved_plan_proposal(p_proposal_id uuid)
returns public.ai_saved_plan_proposals language plpgsql volatile security definer set search_path = '' as $$
declare proposal public.ai_saved_plan_proposals; planned jsonb; visit jsonb; day_id uuid; item_id uuid; next_position integer; position_offset integer;
begin
  select * into proposal from public.ai_saved_plan_proposals where id = p_proposal_id and user_id = auth.uid() for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if proposal.status = 'applied' then return proposal; end if;
  if proposal.expires_at <= now() then raise exception 'SAVED_PLAN_EXPIRED'; end if;
  perform private.lock_owned_trip(proposal.trip_id, proposal.base_revision);
  if not private.validate_saved_plan(proposal.trip_id, proposal.days) then raise exception 'SAVED_PLAN_INVALID'; end if;
  for planned in select value from jsonb_array_elements(proposal.days) loop
    day_id := (planned->>'day_id')::uuid;
    select coalesce(max(position),0) + jsonb_array_length(planned->'full_schedule') + 1 into position_offset from public.trip_items where trip_day_id = day_id;
    update public.trip_items set position = position + position_offset where trip_day_id = day_id;
    next_position := 0;
    for visit in select value from jsonb_array_elements(planned->'full_schedule') loop
      item_id := (visit->>'item_id')::uuid;
      if item_id is not null then
        update public.trip_items set position = next_position, start_time = (visit->>'start_time')::time, duration_minutes = (visit->>'duration_minutes')::integer, updated_at = now() where id = item_id;
      else
        insert into public.trip_items(trip_day_id,title,position,start_time,duration_minutes,place_provider,external_place_id,place_latitude,place_longitude,place_category,place_address,place_source,place_retrieved_at)
        values(day_id, visit->>'name', next_position, (visit->>'start_time')::time, (visit->>'duration_minutes')::integer, 'geoapify', visit->>'place_id', (visit->>'latitude')::numeric, (visit->>'longitude')::numeric, visit->>'category', visit->>'address', 'openstreetmap', now());
      end if;
      next_position := next_position + 1;
    end loop;
  end loop;
  update public.trips set revision = revision + 1, updated_at = now() where id = proposal.trip_id;
  update public.ai_saved_plan_proposals set status = 'applied', applied_revision = base_revision + 1 where id = proposal.id returning * into proposal;
  return proposal;
end;
$$;
create function public.apply_saved_plan_proposal(p_proposal_id uuid)
returns public.ai_saved_plan_proposals language sql volatile security invoker set search_path = '' as $$ select private.apply_saved_plan_proposal(p_proposal_id); $$;
revoke all on function private.validate_saved_plan(uuid,jsonb) from public, anon, authenticated;
revoke all on function private.create_saved_plan_proposal(uuid,bigint,jsonb), public.create_saved_plan_proposal(uuid,bigint,jsonb), private.apply_saved_plan_proposal(uuid), public.apply_saved_plan_proposal(uuid) from public, anon;
grant execute on function private.create_saved_plan_proposal(uuid,bigint,jsonb), public.create_saved_plan_proposal(uuid,bigint,jsonb), private.apply_saved_plan_proposal(uuid), public.apply_saved_plan_proposal(uuid) to authenticated;
