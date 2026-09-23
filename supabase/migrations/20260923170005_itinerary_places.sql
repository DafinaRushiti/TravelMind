-- Keep a narrow Geoapify snapshot on a trip stop so unsaving a favorite does
-- not erase the itinerary's coordinates or provider attribution.
alter table public.trip_items
  add column place_provider text check (place_provider = 'geoapify'),
  add column external_place_id text check (external_place_id is null or char_length(external_place_id) between 1 and 512),
  add column place_latitude numeric(9, 6) check (place_latitude between -90 and 90),
  add column place_longitude numeric(9, 6) check (place_longitude between -180 and 180),
  add column place_category text check (place_category is null or char_length(place_category) between 1 and 120),
  add column place_address text check (place_address is null or char_length(place_address) between 1 and 300),
  add column place_source text check (place_source = 'openstreetmap'),
  add column place_retrieved_at timestamptz,
  add constraint trip_item_place_complete check (
    (place_provider is null and external_place_id is null and place_latitude is null and
      place_longitude is null and place_category is null and place_address is null and
      place_source is null and place_retrieved_at is null)
    or
    (place_provider = 'geoapify' and external_place_id is not null and place_latitude is not null and
      place_longitude is not null and place_source = 'openstreetmap' and place_retrieved_at is not null)
  );

create function private.add_place_trip_item(
  p_day_id uuid, p_expected_revision bigint, p_external_place_id text,
  p_name text, p_latitude numeric, p_longitude numeric, p_category text, p_address text
)
returns public.trip_items
language plpgsql volatile security definer set search_path = ''
as $$
declare result public.trip_items;
begin
  result := private.create_trip_item(p_day_id, p_expected_revision, p_name, null, null, null);
  update public.trip_items set
    place_provider = 'geoapify', external_place_id = p_external_place_id,
    place_latitude = p_latitude, place_longitude = p_longitude,
    place_category = p_category, place_address = p_address,
    place_source = 'openstreetmap', place_retrieved_at = now()
  where id = result.id returning * into result;
  return result;
end;
$$;

create function public.add_place_trip_item(
  p_day_id uuid, p_expected_revision bigint, p_external_place_id text,
  p_name text, p_latitude numeric, p_longitude numeric, p_category text, p_address text
)
returns public.trip_items
language sql volatile security invoker set search_path = ''
as $$ select private.add_place_trip_item(p_day_id, p_expected_revision, p_external_place_id,
  p_name, p_latitude, p_longitude, p_category, p_address); $$;

revoke all on function private.add_place_trip_item(uuid,bigint,text,text,numeric,numeric,text,text) from public, anon, authenticated;
revoke all on function public.add_place_trip_item(uuid,bigint,text,text,numeric,numeric,text,text) from public, anon, authenticated;
grant execute on function private.add_place_trip_item(uuid,bigint,text,text,numeric,numeric,text,text) to authenticated;
grant execute on function public.add_place_trip_item(uuid,bigint,text,text,numeric,numeric,text,text) to authenticated;
