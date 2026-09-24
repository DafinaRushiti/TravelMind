-- Exact, owner-scoped saved-day revisions. The snapshot replaces one day's ordered
-- schedule; omitted stops are removed only after explicit confirmation.
create table public.ai_day_revision_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  day_id uuid not null references public.trip_days(id) on delete cascade,
  base_revision bigint not null check (base_revision >= 0),
  operations jsonb not null check (jsonb_typeof(operations) = 'array' and jsonb_array_length(operations) between 1 and 4),
  status text not null default 'pending' check (status in ('pending', 'applied')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  applied_at timestamptz,
  applied_revision bigint,
  constraint ai_day_revision_applied_consistent check (
    (status = 'pending' and applied_at is null and applied_revision is null) or
    (status = 'applied' and applied_at is not null and applied_revision is not null)
  )
);
create index ai_day_revision_owner_idx on public.ai_day_revision_proposals(user_id, created_at desc);
alter table public.ai_day_revision_proposals enable row level security;
revoke all on table public.ai_day_revision_proposals from anon, authenticated;
grant select on table public.ai_day_revision_proposals to authenticated;
grant all on table public.ai_day_revision_proposals to service_role;
create policy "Users can read their own day revisions" on public.ai_day_revision_proposals
  for select to authenticated using ((select auth.uid()) = user_id);

create function private.create_ai_day_revision_proposal(
  p_trip_id uuid, p_day_id uuid, p_base_revision bigint, p_operations jsonb
) returns public.ai_day_revision_proposals
language plpgsql volatile security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid());
declare current_revision bigint;
declare operation jsonb;
declare item_id uuid;
declare start_at time;
declare duration integer;
declare previous_end integer := 360;
declare minute_of_day integer;
declare seen uuid[] := array[]::uuid[];
declare result public.ai_day_revision_proposals;
begin
  if caller is null then raise exception 'UNAUTHORIZED'; end if;
  select revision into current_revision from public.trips
    where id = p_trip_id and user_id = caller for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if current_revision <> p_base_revision then raise exception 'AI_PROPOSAL_STALE'; end if;
  if not exists (select 1 from public.trip_days where id = p_day_id and trip_id = p_trip_id) or
     (select count(*) from public.trip_items where trip_day_id = p_day_id) not between 1 and 4 or
     p_operations is null or jsonb_typeof(p_operations) <> 'array' or
     jsonb_array_length(p_operations) not between 1 and 4 then
    raise exception 'AI_PROPOSAL_INVALID';
  end if;
  for operation in select value from pg_catalog.jsonb_array_elements(p_operations) loop
    if jsonb_typeof(operation) <> 'object' or
       (select count(*) from pg_catalog.jsonb_object_keys(operation)) <> 3 or
       jsonb_typeof(operation->'itemId') <> 'string' or
       jsonb_typeof(operation->'startTime') <> 'string' or
       jsonb_typeof(operation->'durationMinutes') <> 'number' or
       operation->>'startTime' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'AI_PROPOSAL_INVALID';
    end if;
    begin
      item_id := (operation->>'itemId')::uuid;
      start_at := (operation->>'startTime')::time;
      duration := (operation->>'durationMinutes')::integer;
    exception when others then raise exception 'AI_PROPOSAL_INVALID';
    end;
    minute_of_day := extract(hour from start_at)::integer * 60 + extract(minute from start_at)::integer;
    if duration not between 15 and 240 or minute_of_day < previous_end or
       minute_of_day + duration > 1380 or item_id = any(seen) or
       not exists (select 1 from public.trip_items where id = item_id and trip_day_id = p_day_id) then
      raise exception 'AI_PROPOSAL_INVALID';
    end if;
    seen := pg_catalog.array_append(seen, item_id);
    previous_end := minute_of_day + duration;
  end loop;
  insert into public.ai_day_revision_proposals(user_id, trip_id, day_id, base_revision, operations)
    values(caller, p_trip_id, p_day_id, p_base_revision, p_operations) returning * into result;
  return result;
end;
$$;

create function public.create_ai_day_revision_proposal(
  p_trip_id uuid, p_day_id uuid, p_base_revision bigint, p_operations jsonb
) returns public.ai_day_revision_proposals
language sql volatile security invoker set search_path = ''
as $$ select private.create_ai_day_revision_proposal(p_trip_id, p_day_id, p_base_revision, p_operations); $$;

create function private.apply_ai_day_revision_proposal(p_proposal_id uuid)
returns public.ai_day_revision_proposals
language plpgsql volatile security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid());
declare proposal public.ai_day_revision_proposals;
declare current_revision bigint;
declare operation jsonb;
declare shift_by integer;
declare next_position integer := 0;
begin
  if caller is null then raise exception 'UNAUTHORIZED'; end if;
  select * into proposal from public.ai_day_revision_proposals
    where id = p_proposal_id and user_id = caller for update;
  if not found then raise exception 'AI_PROPOSAL_NOT_FOUND'; end if;
  if proposal.status = 'applied' then return proposal; end if;
  if proposal.expires_at <= now() then raise exception 'AI_PROPOSAL_EXPIRED'; end if;
  select revision into current_revision from public.trips
    where id = proposal.trip_id and user_id = caller for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if current_revision <> proposal.base_revision then raise exception 'AI_PROPOSAL_STALE'; end if;
  if not exists (select 1 from public.trip_days where id = proposal.day_id and trip_id = proposal.trip_id) then
    raise exception 'AI_PROPOSAL_STALE';
  end if;
  delete from public.trip_items where trip_day_id = proposal.day_id and id not in (
    select (value->>'itemId')::uuid from pg_catalog.jsonb_array_elements(proposal.operations)
  );
  select coalesce(max(position), 0) + 5 into shift_by from public.trip_items where trip_day_id = proposal.day_id;
  update public.trip_items set position = position + shift_by where trip_day_id = proposal.day_id;
  for operation in select value from pg_catalog.jsonb_array_elements(proposal.operations) loop
    update public.trip_items set position = next_position,
      start_time = (operation->>'startTime')::time,
      duration_minutes = (operation->>'durationMinutes')::integer,
      updated_at = now()
    where id = (operation->>'itemId')::uuid and trip_day_id = proposal.day_id;
    if not found then raise exception 'AI_PROPOSAL_STALE'; end if;
    next_position := next_position + 1;
  end loop;
  update public.trips set revision = revision + 1, updated_at = now() where id = proposal.trip_id;
  update public.ai_day_revision_proposals set status = 'applied', applied_at = now(),
    applied_revision = current_revision + 1 where id = proposal.id returning * into proposal;
  return proposal;
end;
$$;

create function public.apply_ai_day_revision_proposal(p_proposal_id uuid)
returns public.ai_day_revision_proposals
language sql volatile security invoker set search_path = ''
as $$ select private.apply_ai_day_revision_proposal(p_proposal_id); $$;

revoke all on function private.create_ai_day_revision_proposal(uuid,uuid,bigint,jsonb) from public, anon, authenticated;
revoke all on function private.apply_ai_day_revision_proposal(uuid) from public, anon, authenticated;
grant execute on function private.create_ai_day_revision_proposal(uuid,uuid,bigint,jsonb) to authenticated;
grant execute on function private.apply_ai_day_revision_proposal(uuid) to authenticated;
revoke all on function public.create_ai_day_revision_proposal(uuid,uuid,bigint,jsonb) from public, anon, authenticated;
revoke all on function public.apply_ai_day_revision_proposal(uuid) from public, anon, authenticated;
grant execute on function public.create_ai_day_revision_proposal(uuid,uuid,bigint,jsonb) to authenticated;
grant execute on function public.apply_ai_day_revision_proposal(uuid) to authenticated;
