-- Per-day journey progress. Writes are available only through an owner-checked RPC.
create table public.trip_journeys (
  day_id uuid primary key references public.trip_days(id) on delete cascade,
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  current_item_id uuid references public.trip_items(id) on delete set null,
  progress jsonb not null default '{}'::jsonb check (jsonb_typeof(progress) = 'object'),
  revision integer not null default 0 check (revision >= 0),
  itinerary_revision integer not null,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.trip_journeys enable row level security;
grant select on public.trip_journeys to authenticated;
revoke insert, update, delete on public.trip_journeys from anon, authenticated;
create policy journey_owner_read on public.trip_journeys for select to authenticated using (user_id = auth.uid());

create function public.advance_trip_journey(p_trip_id uuid, p_day_id uuid, p_action text, p_item_id uuid, p_expected_revision integer, p_expected_trip_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_trip public.trips; v_state public.trip_journeys; v_progress jsonb; v_current uuid; v_status text;
begin
  select * into v_trip from public.trips where id = p_trip_id and user_id = auth.uid() for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if v_trip.revision <> p_expected_trip_revision then raise exception 'TRIP_CONFLICT'; end if;
  if not exists(select 1 from public.trip_days where id = p_day_id and trip_id = p_trip_id) then raise exception 'TRIP_NOT_FOUND'; end if;
  if p_action not in ('start', 'resume', 'arrive', 'visited', 'skip', 'next') then raise exception 'JOURNEY_INVALID'; end if;
  select * into v_state from public.trip_journeys where day_id = p_day_id for update;
  if not found then
    if p_action <> 'start' or p_expected_revision <> 0 then raise exception 'JOURNEY_CONFLICT'; end if;
    select id into v_current from public.trip_items where trip_day_id = p_day_id order by position limit 1;
    if v_current is null then raise exception 'JOURNEY_EMPTY'; end if;
    insert into public.trip_journeys(day_id, trip_id, user_id, current_item_id, itinerary_revision)
      values(p_day_id, p_trip_id, auth.uid(), v_current, v_trip.revision) returning * into v_state;
    return to_jsonb(v_state);
  end if;
  if v_state.revision <> p_expected_revision then raise exception 'JOURNEY_CONFLICT'; end if;
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_progress
    from jsonb_each(v_state.progress) e join public.trip_items i on i.id::text = e.key and i.trip_day_id = p_day_id;
  v_current := v_state.current_item_id;
  if not exists(select 1 from public.trip_items where id = v_current and trip_day_id = p_day_id) then
    select id into v_current from public.trip_items where trip_day_id = p_day_id and coalesce(v_progress->>id::text, 'pending') not in ('visited', 'skipped') order by position limit 1;
  end if;
  if p_action in ('arrive', 'visited', 'skip', 'next') then
    if v_state.itinerary_revision <> v_trip.revision then raise exception 'JOURNEY_CHANGED'; end if;
    if v_current is null or p_item_id is distinct from v_current then raise exception 'JOURNEY_CONFLICT'; end if;
    v_status := coalesce(v_progress->>v_current::text, 'pending');
    if p_action = 'arrive' then
      if v_status in ('visited', 'skipped') then raise exception 'JOURNEY_INVALID'; end if;
      v_progress := jsonb_set(v_progress, array[v_current::text], '"arrived"'::jsonb);
    elsif p_action = 'visited' then
      if v_status <> 'arrived' then raise exception 'JOURNEY_INVALID'; end if;
      v_progress := jsonb_set(v_progress, array[v_current::text], '"visited"'::jsonb);
    elsif p_action = 'skip' then
      if v_status = 'visited' then raise exception 'JOURNEY_INVALID'; end if;
      v_progress := jsonb_set(v_progress, array[v_current::text], '"skipped"'::jsonb);
    elsif v_status not in ('visited', 'skipped') then raise exception 'JOURNEY_INVALID';
    end if;
    if p_action = 'next' then
      select id into v_current from public.trip_items where trip_day_id = p_day_id and coalesce(v_progress->>id::text, 'pending') not in ('visited', 'skipped') order by position limit 1;
    end if;
  end if;
  if v_state.itinerary_revision <> v_trip.revision then
    -- Reconfirm arrival after itinerary edits, including title/coordinate changes.
    select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into v_progress from jsonb_each(v_progress) where value <> '"arrived"'::jsonb;
  end if;
  update public.trip_journeys set current_item_id = v_current, progress = v_progress, itinerary_revision = v_trip.revision,
    revision = revision + 1, updated_at = now() where day_id = p_day_id returning * into v_state;
  return to_jsonb(v_state);
end $$;
revoke all on function public.advance_trip_journey(uuid, uuid, text, uuid, integer, integer) from public, anon;
grant execute on function public.advance_trip_journey(uuid, uuid, text, uuid, integer, integer) to authenticated;
