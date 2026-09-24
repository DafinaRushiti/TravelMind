-- An applied proposal belongs to its created trip. Deleting the trip should
-- remove the proposal rather than violate the applied-state check.
alter table public.ai_new_trip_proposals
  drop constraint ai_new_trip_proposals_trip_id_fkey,
  add constraint ai_new_trip_proposals_trip_id_fkey
    foreign key (trip_id) references public.trips (id) on delete cascade;
