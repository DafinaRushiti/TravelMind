import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { Button } from './ui/button'
import { listAllTrips, tripRequest, type Trip } from '../services/trips'
import { useUiCopy } from '../lib/ui-copy'

type Day = { id: string; date: string; day_number: number }

export function AddPlaceToTrip({ session, placeId, placeName, onClose }: { session: Session; placeId: string; placeName: string; onClose: () => void }) {
  const text = useUiCopy()
  const queryClient = useQueryClient()
  const [tripId, setTripId] = useState('')
  const [dayId, setDayId] = useState('')
  const trips = useQuery({
    queryKey: ['trips', session.user.id, 'all'],
    queryFn: () => listAllTrips(session),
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
  return <section className="rounded-xl border border-teal-200 bg-teal-50 p-4" aria-label={`${text('Add')} ${placeName} ${text('to a trip')}`}>
    <div className="flex items-start justify-between gap-3"><div><h3 className="font-bold text-slate-950">{text('Add')} {placeName} {text('to a trip')}</h3><p className="mt-1 text-sm text-slate-600">{text('Choose the day. You do not need to save this place first.')}</p></div><Button type="button" variant="ghost" onClick={onClose}>{text('Close')}</Button></div>
    {trips.isPending ? <p role="status" className="mt-3 text-sm text-slate-600">{text('Loading your trips…')}</p> : trips.isError ? <p role="alert" className="mt-3 text-sm text-red-700">{text('Trips could not load.')} <Button type="button" size="sm" variant="outline" onClick={() => void trips.refetch()}>{text('Try again')}</Button></p> : trips.data?.length === 0 ? <p className="mt-3 text-sm text-slate-700">{text('No trips yet.')} <Link to="/trips" className="font-semibold text-teal-800 underline">{text('Create a trip')}</Link>{text(', then return to add this place.')}</p> : <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-sm font-medium text-slate-800">{text('Trip')}<select aria-label={text('Choose trip')} className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={tripId} onChange={event => { setTripId(event.target.value); setDayId(''); add.reset() }} disabled={add.isPending}><option value="">{text('Choose a trip')}</option>{trips.data?.map(trip => <option key={trip.id} value={trip.id}>{trip.title} · {trip.destination_name}</option>)}</select></label><label className="text-sm font-medium text-slate-800">{text('Day')}<select aria-label={text('Choose day')} className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={dayId} onChange={event => { setDayId(event.target.value); add.reset() }} disabled={!tripId || add.isPending}><option value="">{text('Choose a day')}</option>{itinerary.data?.days.map(day => <option key={day.id} value={day.id}>{text('Day')} {day.day_number} · {day.date}</option>)}</select></label></div>}
    {itinerary.isError && <p role="alert" className="mt-2 text-sm text-red-700">{text('Trip days could not load.')} <Button type="button" size="sm" variant="outline" onClick={() => void itinerary.refetch()}>{text('Try again')}</Button></p>}
    {tripId && itinerary.data?.days.length === 0 && <p className="mt-2 text-sm text-slate-700">{text('This trip has no days yet.')} <Link to={`/trips/${tripId}`} className="font-semibold text-teal-800 underline">{text('Open the trip')}</Link>{text(' to add one.')}</p>}
    {add.isError && <p role="alert" className="mt-2 text-sm text-red-700">{add.error.message} {text('Review the trip and try again.')}</p>}
    {add.isSuccess && <p role="status" className="mt-2 text-sm font-medium text-teal-900">{text('Added to your trip.')} <Link to={`/trips/${tripId}`} className="underline">{text('View itinerary')}</Link></p>}
    {!add.isSuccess && <Button type="button" className="mt-3 bg-[#075b60] text-white hover:bg-[#074a4f]" disabled={!dayId || add.isPending} onClick={() => add.mutate()}>{text(add.isPending ? 'Adding…' : 'Add to day')}</Button>}
  </section>
}
