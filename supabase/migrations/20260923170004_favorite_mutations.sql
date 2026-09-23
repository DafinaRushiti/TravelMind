-- Favorites remain readable through RLS but cannot be written directly.
-- Express verifies Geoapify details; these functions enforce the caller's
-- ownership and constrained storage fields in the database transaction.
create function private.save_favorite(
  p_external_place_id text, p_name text, p_latitude numeric, p_longitude numeric,
  p_category text, p_address text
)
returns public.favorites
language plpgsql volatile security definer set search_path = ''
as $$
declare owner_id uuid;
declare result public.favorites;
begin
  owner_id := (select auth.uid());
  if owner_id is null then raise exception 'UNAUTHORIZED'; end if;
  insert into public.favorites (
    user_id, external_place_id, name, latitude, longitude, category, address, retrieved_at
  ) values (
    owner_id, p_external_place_id, p_name, p_latitude, p_longitude,
    p_category, p_address, now()
  )
  on conflict (user_id, provider, external_place_id) do update set
    name = excluded.name, latitude = excluded.latitude, longitude = excluded.longitude,
    category = excluded.category, address = excluded.address, retrieved_at = now()
  returning * into result;
  return result;
end;
$$;

create function public.save_favorite(
  p_external_place_id text, p_name text, p_latitude numeric, p_longitude numeric,
  p_category text, p_address text
)
returns public.favorites
language sql volatile security invoker set search_path = ''
as $$ select private.save_favorite(p_external_place_id, p_name, p_latitude, p_longitude, p_category, p_address); $$;

create function private.delete_favorite(p_id uuid)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  delete from public.favorites where id = p_id and user_id = (select auth.uid());
  if not found then raise exception 'FAVORITE_NOT_FOUND'; end if;
  return true;
end;
$$;

create function public.delete_favorite(p_id uuid)
returns boolean
language sql volatile security invoker set search_path = ''
as $$ select private.delete_favorite(p_id); $$;

revoke all on function private.save_favorite(text,text,numeric,numeric,text,text) from public, anon, authenticated;
revoke all on function private.delete_favorite(uuid) from public, anon, authenticated;
revoke all on function public.save_favorite(text,text,numeric,numeric,text,text) from public, anon, authenticated;
revoke all on function public.delete_favorite(uuid) from public, anon, authenticated;
grant execute on function private.save_favorite(text,text,numeric,numeric,text,text) to authenticated;
grant execute on function private.delete_favorite(uuid) to authenticated;
grant execute on function public.save_favorite(text,text,numeric,numeric,text,text) to authenticated;
grant execute on function public.delete_favorite(uuid) to authenticated;
