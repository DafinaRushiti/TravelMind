-- Keep the existing reservation, concurrency, and ownership behavior; raise only the daily cap.
create or replace function private.reserve_ai_request()
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid());
declare current_day date := (now() at time zone 'utc')::date;
declare result uuid;
begin
  if caller is null then raise exception 'UNAUTHORIZED'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller::text, 0));
  if (select count(*) from public.ai_usage_reservations where user_id = caller and usage_day = current_day) >= 50 then
    raise exception 'AI_DAILY_LIMIT';
  end if;
  if (select count(*) from public.ai_usage_reservations where user_id = caller and status = 'reserved' and expires_at > now()) >= 1 then
    raise exception 'AI_CONCURRENT_LIMIT';
  end if;
  insert into public.ai_usage_reservations (user_id, usage_day) values (caller, current_day) returning id into result;
  return result;
end;
$$;
