-- Move/reorder one item while keeping both affected days densely ordered.
-- A single trip row lock serializes edits, and temporary positions avoid
-- collisions with the immediate unique (trip_day_id, position) constraint.
create function private.move_trip_item(
  p_item_id uuid, p_target_day_id uuid, p_target_position integer, p_expected_revision bigint
)
returns public.trip_items
language plpgsql volatile security definer set search_path = ''
as $$
declare source_day_id uuid;
declare source_trip_id uuid;
declare target_trip_id uuid;
declare target_count integer;
declare offset_value integer;
declare next_position integer;
declare entry record;
declare result public.trip_items;
begin
  select trip_items.trip_day_id, trip_days.trip_id into source_day_id, source_trip_id
  from public.trip_items join public.trip_days on trip_days.id = trip_items.trip_day_id
  where trip_items.id = p_item_id;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  perform private.lock_owned_trip(source_trip_id, p_expected_revision);

  select trip_id into target_trip_id from public.trip_days where id = p_target_day_id;
  if not found or target_trip_id <> source_trip_id then raise exception 'TRIP_NOT_FOUND'; end if;

  select count(*) into target_count from public.trip_items
  where trip_day_id = p_target_day_id and id <> p_item_id;
  if p_target_position is null or p_target_position < 0 or p_target_position > target_count then
    raise exception 'TRIP_POSITION_CONFLICT';
  end if;

  select coalesce(max(position), 0) + count(*) + 2 into offset_value
  from public.trip_items where trip_day_id in (source_day_id, p_target_day_id);
  update public.trip_items set position = position + offset_value
  where trip_day_id in (source_day_id, p_target_day_id);

  if source_day_id <> p_target_day_id then
    update public.trip_items set trip_day_id = p_target_day_id,
      position = (select coalesce(max(position), 0) + 1 from public.trip_items where trip_day_id = p_target_day_id)
    where id = p_item_id;

    next_position := 0;
    for entry in select id from public.trip_items where trip_day_id = source_day_id order by position loop
      update public.trip_items set position = next_position where id = entry.id;
      next_position := next_position + 1;
    end loop;
  end if;

  next_position := 0;
  for entry in select id from public.trip_items
    where trip_day_id = p_target_day_id and id <> p_item_id order by position loop
    if next_position = p_target_position then
      update public.trip_items set position = next_position, updated_at = now() where id = p_item_id;
      next_position := next_position + 1;
    end if;
    update public.trip_items set position = next_position where id = entry.id;
    next_position := next_position + 1;
  end loop;
  if next_position = p_target_position then
    update public.trip_items set position = next_position, updated_at = now() where id = p_item_id;
  end if;

  update public.trips set revision = revision + 1, updated_at = now() where id = source_trip_id;
  select * into result from public.trip_items where id = p_item_id;
  return result;
end;
$$;

create function public.move_trip_item(
  p_item_id uuid, p_target_day_id uuid, p_target_position integer, p_expected_revision bigint
)
returns public.trip_items
language sql volatile security invoker set search_path = ''
as $$ select private.move_trip_item(p_item_id, p_target_day_id, p_target_position, p_expected_revision); $$;

revoke all on function private.move_trip_item(uuid,uuid,integer,bigint) from public, anon, authenticated;
revoke all on function public.move_trip_item(uuid,uuid,integer,bigint) from public, anon, authenticated;
grant execute on function private.move_trip_item(uuid,uuid,integer,bigint) to authenticated;
grant execute on function public.move_trip_item(uuid,uuid,integer,bigint) to authenticated;
