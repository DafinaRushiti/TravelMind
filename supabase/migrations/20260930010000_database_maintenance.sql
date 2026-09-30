-- Restrict the event-trigger handler; the event trigger still runs as its owner.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;

-- Avoid evaluating the caller identity separately for every journey row.
alter policy journey_owner_read on public.trip_journeys
  using (user_id = (select auth.uid()));

-- Cover foreign keys used by cascades and owner/trip lookups.
create index ai_day_revision_proposals_day_idx on public.ai_day_revision_proposals (day_id);
create index ai_day_revision_proposals_trip_idx on public.ai_day_revision_proposals (trip_id);
create index ai_new_trip_proposals_trip_idx on public.ai_new_trip_proposals (trip_id);
create index ai_saved_plan_proposals_trip_idx on public.ai_saved_plan_proposals (trip_id);
create index ai_saved_plan_proposals_user_idx on public.ai_saved_plan_proposals (user_id);
create index trip_journeys_current_item_idx on public.trip_journeys (current_item_id);
create index trip_journeys_trip_idx on public.trip_journeys (trip_id);
create index trip_journeys_user_idx on public.trip_journeys (user_id);

-- Pending proposals cannot be confirmed after expiry. Keep seven extra days
-- for troubleshooting; applied proposals remain as confirmation records.
create extension if not exists pg_cron with schema pg_catalog;
select cron.schedule(
  'travelmind-expired-pending-proposals',
  '17 3 * * *',
  $job$
    delete from public.ai_itinerary_proposals where status = 'pending' and expires_at < now() - interval '7 days';
    delete from public.ai_day_revision_proposals where status = 'pending' and expires_at < now() - interval '7 days';
    delete from public.ai_new_trip_proposals where status = 'pending' and expires_at < now() - interval '7 days';
    delete from public.ai_saved_plan_proposals where status = 'pending' and expires_at < now() - interval '7 days';
  $job$
);

-- Clear the backlog once; the scheduled job handles future expiry.
delete from public.ai_itinerary_proposals where status = 'pending' and expires_at < now() - interval '7 days';
delete from public.ai_day_revision_proposals where status = 'pending' and expires_at < now() - interval '7 days';
delete from public.ai_new_trip_proposals where status = 'pending' and expires_at < now() - interval '7 days';
delete from public.ai_saved_plan_proposals where status = 'pending' and expires_at < now() - interval '7 days';
