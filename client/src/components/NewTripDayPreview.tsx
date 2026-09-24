import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { MapRoute } from './MapboxMap'
import type { DiscoveryPlace } from './TripPlaceDiscovery'
import type { VerifiedTripPreview } from './TripDestinationPreview'
import { Button } from './ui/button'

export type DayPlanPreview = { destination: VerifiedTripPreview['destination']; day_date: string; items: { place_id: string; name: string; address: string | null; latitude: number; longitude: number; start_time: string; duration_minutes: number; duration_is_suggestion: true }[]; route: { geometry: MapRoute; distanceMeters: number; durationSeconds: number } | null; route_unavailable: boolean; saved: false }

export function NewTripDayPreview({ session, trip, places, selectedDate, onSelectDate, value, onChange }: { session: Session; trip: VerifiedTripPreview; places: DiscoveryPlace[]; selectedDate: string | null; onSelectDate: (date: string) => void; value: DayPlanPreview | null; onChange: (value: DayPlanPreview | null) => void }) {
  const date = selectedDate && trip.days.some(day => day.date === selectedDate) ? selectedDate : trip.days[0].date
  const [preferences, setPreferences] = useState('')
  const currentInput = JSON.stringify({ destination: trip.destination.id, date, preferences, placeIds: places.map(place => place.id) })
  const inputRef = useRef(currentInput)
  inputRef.current = currentInput
  const generate = useMutation({
    mutationFn: (_variables: { input: string }) => authenticatedRequest<{ preview: DayPlanPreview }>(session, '/api/ai/new-trip/day-preview', {
      method: 'POST', body: JSON.stringify({ destination_id: trip.destination.id, destination_name: trip.destination.name, destination_country: trip.destination.country, start_date: trip.days[0].date, end_date: trip.days[trip.days.length - 1].date, day_date: date, place_ids: places.map(place => place.id), preferences }),
    }),
    onSuccess: (result, variables) => { if (variables.input === inputRef.current) onChange(result.preview) },
  })
  return <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4" aria-label="Unsaved day plan preview">
    <h3 className="font-bold text-slate-950">Preview a day plan</h3>
    <p className="mt-1 text-sm text-slate-600">Select up to four places, then let AI suggest a visit order and times. You can review the actual walking route before any trip is saved.</p>
    <label className="mt-3 block text-sm font-medium text-slate-800">Day<select aria-label="Preview day" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={date} onChange={event => { onSelectDate(event.target.value); onChange(null) }}>{trip.days.map(day => <option key={day.date} value={day.date}>Day {day.day_number} · {day.date}</option>)}</select></label>
    <label className="mt-3 block text-sm font-medium text-slate-800">Preferences (optional)<textarea aria-label="New trip planning preferences" className="mt-1 min-h-20 w-full rounded-md border border-slate-200 p-3" maxLength={500} value={preferences} onChange={event => { setPreferences(event.target.value); onChange(null) }} placeholder="A relaxed morning with a lunch break" /></label>
    {places.length > 4 && <p className="mt-2 text-sm text-amber-800">For this first day preview, remove some places so no more than four remain.</p>}
    <Button type="button" className="mt-3" disabled={!places.length || places.length > 4 || generate.isPending} onClick={() => { onChange(null); generate.mutate({ input: currentInput }) }}>{generate.isPending ? 'Planning day…' : 'Suggest day plan'}</Button>
    {generate.isError && <p role="alert" className="mt-2 text-sm text-red-700">{generate.error.message} Your selected places remain in the preview.</p>}
    {value && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-sm font-bold text-amber-950">Unsaved preview · {value.day_date}</p><ol className="mt-3 space-y-2">{value.items.map(item => <li key={item.place_id} className="rounded-lg bg-white p-3 text-sm"><strong>{item.start_time} · {item.name}</strong><p className="text-slate-600">Suggested visit: {item.duration_minutes} min{item.address ? ` · ${item.address}` : ''}</p></li>)}</ol>{value.route && <p className="mt-3 text-sm font-medium text-slate-800">Walking route via Mapbox: {(value.route.distanceMeters / 1000).toFixed(1)} km · {Math.round(value.route.durationSeconds / 60)} min</p>}{value.route_unavailable && <p className="mt-3 text-sm text-amber-900">Walking route unavailable. Check travel time before using this plan.</p>}<p className="mt-2 text-xs text-slate-600">Times are suggestions, not verified opening hours or reservations. Travel-time feasibility is not yet checked. Nothing has been saved.</p></div>}
  </section>
}
