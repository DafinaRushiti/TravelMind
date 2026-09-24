-- Every attempted provider call consumes one daily slot, including failures.
-- The reservation is committed before calling OpenRouter; no transaction stays open.
create table public.ai_usage_reservations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  usage_day date not null default (now() at time zone 'utc')::date,
  status text not null default 'reserved' check (status in ('reserved', 'completed', 'failed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '45 seconds'),
  completed_at timestamptz,
  constraint ai_usage_completion_consistent check ((status = 'reserved' and completed_at is null) or (status <> 'reserved' and completed_at is not null))
);

create index ai_usage_reservations_user_day_idx on public.ai_usage_reservations (user_id, usage_day);
create index ai_usage_reservations_active_idx on public.ai_usage_reservations (user_id, expires_at) where status = 'reserved';

alter table public.ai_usage_reservations enable row level security;
revoke all on table public.ai_usage_reservations from anon, authenticated;
grant select on table public.ai_usage_reservations to authenticated;
grant all on table public.ai_usage_reservations to service_role;

create policy "Users can read their own AI usage"
  on public.ai_usage_reservations for select to authenticated
  using ((select auth.uid()) = user_id);

create function private.reserve_ai_request()
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid());
declare current_day date := (now() at time zone 'utc')::date;
declare result uuid;
begin
  if caller is null then raise exception 'UNAUTHORIZED'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(caller::text, 0));
  if (select count(*) from public.ai_usage_reservations where user_id = caller and usage_day = current_day) >= 20 then
    raise exception 'AI_DAILY_LIMIT';
  end if;
  if (select count(*) from public.ai_usage_reservations where user_id = caller and status = 'reserved' and expires_at > now()) >= 1 then
    raise exception 'AI_CONCURRENT_LIMIT';
  end if;
  insert into public.ai_usage_reservations (user_id, usage_day) values (caller, current_day) returning id into result;
  return result;
end;
$$;

create function public.reserve_ai_request()
returns uuid
language sql volatile security invoker set search_path = ''
as $$ select private.reserve_ai_request(); $$;

create function private.finish_ai_request(p_reservation_id uuid, p_success boolean)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'UNAUTHORIZED'; end if;
  update public.ai_usage_reservations set
    status = case when p_success then 'completed' else 'failed' end,
    completed_at = now()
  where id = p_reservation_id and user_id = (select auth.uid()) and status = 'reserved';
  return found;
end;
$$;

create function public.finish_ai_request(p_reservation_id uuid, p_success boolean)
returns boolean
language sql volatile security invoker set search_path = ''
as $$ select private.finish_ai_request(p_reservation_id, p_success); $$;

revoke all on function private.reserve_ai_request() from public, anon, authenticated;
revoke all on function private.finish_ai_request(uuid,boolean) from public, anon, authenticated;
grant execute on function private.reserve_ai_request() to authenticated;
grant execute on function private.finish_ai_request(uuid,boolean) to authenticated;
revoke all on function public.reserve_ai_request() from public, anon, authenticated;
revoke all on function public.finish_ai_request(uuid,boolean) from public, anon, authenticated;
grant execute on function public.reserve_ai_request() to authenticated;
grant execute on function public.finish_ai_request(uuid,boolean) to authenticated;
