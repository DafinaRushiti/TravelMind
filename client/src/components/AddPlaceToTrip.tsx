import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { Button } from './ui/button'
import { tripRequest, type Trip } from '../services/trips'

type Day = { id: string; date: string; day_number: number }

export function AddPlaceToTrip({ session, placeId, placeName, onClose }: { session: Session; placeId: string; placeName: string; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [tripId, setTripId] = useState('')
  const [dayId, setDayId] = useState('')
  const trips = useQuery({
    queryKey: ['trips', session.user.id, 1],
    queryFn: () => tripRequest<{ trips: Trip[] }>(session, '/api/trips?page=1'),
  })
  const itinerary = useQuery({
    queryKey: ['itinerary', session.user.id, tripId],
    queryFn: () => tripRequest<{ trip: Trip; days: Day[] }>(session, `/api/trips/${tripId}/itinerary`),
    enabled: Boolean(tripId),
  })
  const add = useMutation({
    mutationFn: () => tripRequest(session, `/api/trip-days/${dayId}/places`, {
      method: 'POST', body: JSON.stringify({ place_id: placeId, expected_revision: itinerary.data?.trip.revision }),
    }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }),
        queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }),
      ])
    },
  })
  return <section className="rounded-xl border border-teal-200 bg-teal-50 p-4" aria-label={`Add ${placeName} to a trip`}>
    <div className="flex items-start justify-between gap-3"><div><h3 className="font-bold text-slate-950">Add {placeName} to a trip</h3><p className="mt-1 text-sm text-slate-600">Choose the day. You do not need to save this place first.</p></div><Button type="button" variant="ghost" onClick={onClose}>Close</Button></div>
    {trips.isPending ? <p role="status" className="mt-3 text-sm text-slate-600">Loading your trips…</p> : trips.isError ? <p role="alert" className="mt-3 text-sm text-red-700">Trips could not load. <Button type="button" size="sm" variant="outline" onClick={() => void trips.refetch()}>Try again</Button></p> : trips.data?.trips.length === 0 ? <p className="mt-3 text-sm text-slate-700">No trips yet. <Link to="/trips" className="font-semibold text-teal-800 underline">Create a trip</Link>, then return to add this place.</p> : <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm font-medium text-slate-800">Trip<select aria-label="Choose trip" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={tripId} onChange={event => { setTripId(event.target.value); setDayId(''); add.reset() }} disabled={add.isPending}><option value="">Choose a trip</option>{trips.data?.trips.map(trip => <option key={trip.id} value={trip.id}>{trip.title} · {trip.destination_name}</option>)}</select></label><label className="text-sm font-medium text-slate-800">Day<select aria-label="Choose day" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={dayId} onChange={event => { setDayId(event.target.value); add.reset() }} disabled={!tripId || add.isPending}><option value="">Choose a day</option>{itinerary.data?.days.map(day => <option key={day.id} value={day.id}>Day {day.day_number} · {day.date}</option>)}</select></label></div>}
    {itinerary.isError && <p role="alert" className="mt-2 text-sm text-red-700">Trip days could not load. <Button type="button" size="sm" variant="outline" onClick={() => void itinerary.refetch()}>Try again</Button></p>}
    {tripId && itinerary.data?.days.length === 0 && <p className="mt-2 text-sm text-slate-700">This trip has no days yet. <Link to={`/trips/${tripId}`} className="font-semibold text-teal-800 underline">Open the trip</Link> to add one.</p>}
    {add.isError && <p role="alert" className="mt-2 text-sm text-red-700">{add.error.message} Review the trip and try again.</p>}
    {add.isSuccess && <p role="status" className="mt-2 text-sm font-medium text-teal-900">Added to your trip. <Link to={`/trips/${tripId}`} className="underline">View itinerary</Link></p>}
    {!add.isSuccess && <Button type="button" className="mt-3 bg-[#075b60] text-white hover:bg-[#074a4f]" disabled={!dayId || add.isPending} onClick={() => add.mutate()}>{add.isPending ? 'Adding…' : 'Add to day'}</Button>}
  </section>
}
