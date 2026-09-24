import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { MapRoute } from './MapboxMap'
import type { DiscoveryPlace } from './TripPlaceDiscovery'
import type { VerifiedTripPreview } from './TripDestinationPreview'
import { Button } from './ui/button'

export type DayPlanPreview = { destination: VerifiedTripPreview['destination']; day_date: string; items: { place_id: string; name: string; address: string | null; latitude: number; longitude: number; start_time: string; duration_minutes: number; duration_is_suggestion: true; is_fixed?: boolean }[]; route: { geometry: MapRoute; distanceMeters: number; durationSeconds: number } | null; route_unavailable: boolean; max_walking_km?: number | null; max_leg_meters?: number | null; schedule_review?: { status: 'feasible' | 'unverified'; note: string }; saved: false }
type Constraints = { pace: 'relaxed' | 'balanced' | 'active'; maxWalkingKm: number | null; maxLegMeters: number | null; foodStop: boolean; startTime: string; endTime: string }

export function NewTripDayPreview({ session, trip, places, selectedDate, onSelectDate, fixedStops = [], blocked = false, value, onChange }: { session: Session; trip: VerifiedTripPreview; places: DiscoveryPlace[]; selectedDate: string | null; onSelectDate: (date: string) => void; fixedStops?: { day_date: string; place_id: string; start_time: string; duration_minutes: number }[]; blocked?: boolean; value: DayPlanPreview | null; onChange: (value: DayPlanPreview | null) => void }) {
  const date = selectedDate && trip.days.some(day => day.date === selectedDate) ? selectedDate : trip.days[0].date
  const [preferences, setPreferences] = useState('')
  const [constraints, setConstraints] = useState<Constraints>({ pace: 'balanced', maxWalkingKm: null, maxLegMeters: null, foodStop: false, startTime: '08:00', endTime: '20:00' })
  const [revision, setRevision] = useState('')
  const [changes, setChanges] = useState<string[]>([])
  const currentInput = JSON.stringify({ destination: trip.destination.id, date, preferences, constraints, fixedStops, placeIds: places.map(place => place.id) })
  const inputRef = useRef(currentInput)
  inputRef.current = currentInput
  const generate = useMutation({
    mutationFn: (_variables: { input: string }) => authenticatedRequest<{ preview: DayPlanPreview }>(session, '/api/ai/new-trip/day-preview', {
      method: 'POST', body: JSON.stringify({ destination_id: trip.destination.id, destination_name: trip.destination.name, destination_country: trip.destination.country, start_date: trip.days[0].date, end_date: trip.days[trip.days.length - 1].date, day_date: date, place_ids: places.map(place => place.id), preferences, constraints, fixed_stops: fixedStops.map(stop => ({ place_id: stop.place_id, start_time: stop.start_time, duration_minutes: stop.duration_minutes })) }),
    }),
    onSuccess: (result, variables) => { if (variables.input === inputRef.current) { onChange(result.preview); setChanges([]) } },
  })
  const revise = useMutation({
    mutationFn: ({ current, request }: { current: DayPlanPreview; input: string; request: string }) => authenticatedRequest<{ preview: DayPlanPreview; changes: string[] }>(session, '/api/ai/new-trip/revise-day-preview', {
      method: 'POST', body: JSON.stringify({ destination_id: trip.destination.id, destination_name: trip.destination.name, destination_country: trip.destination.country, start_date: trip.days[0].date, end_date: trip.days[trip.days.length - 1].date, day_date: current.day_date, place_ids: current.items.map(item => item.place_id), preferences, constraints, request, fixed_stops: current.items.filter(item => item.is_fixed).map(item => ({ place_id: item.place_id, start_time: item.start_time, duration_minutes: item.duration_minutes })), items: current.items.map(item => ({ place_id: item.place_id, start_time: item.start_time, duration_minutes: item.duration_minutes })) }),
    }),
    onSuccess: (result, variables) => { if (variables.input === inputRef.current) { onChange(result.preview); setChanges(result.changes); setRevision('') } },
  })
  function updateConstraints(next: Constraints) { setConstraints(next); onChange(null); setChanges([]) }
  const limit = constraints.pace === 'relaxed' ? 2 : constraints.pace === 'balanced' ? 3 : 4
  const hasFood = places.some(place => /catering|restaurant|cafe|food|dining/i.test(place.category))
  return <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4" aria-label="Unsaved day plan preview">
    <h3 className="font-bold text-slate-950">Preview a day plan</h3>
    <p className="mt-1 text-sm text-slate-600">Select up to four places, then let AI suggest a visit order and times. You can review the actual walking route before any trip is saved.</p>
    <label className="mt-3 block text-sm font-medium text-slate-800">Day<select aria-label="Preview day" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={date} onChange={event => { onSelectDate(event.target.value); onChange(null) }}>{trip.days.map(day => <option key={day.date} value={day.date}>Day {day.day_number} · {day.date}</option>)}</select></label>
    <label className="mt-3 block text-sm font-medium text-slate-800">Preferences (optional)<textarea aria-label="New trip planning preferences" className="mt-1 min-h-20 w-full rounded-md border border-slate-200 p-3" maxLength={500} value={preferences} onChange={event => { setPreferences(event.target.value); onChange(null) }} placeholder="A relaxed morning with a lunch break" /></label>
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-medium">Pace<select aria-label="Day pace" className="mt-1 min-h-11 w-full rounded-md border p-2" value={constraints.pace} onChange={event => updateConstraints({ ...constraints, pace: event.target.value as Constraints['pace'] })}><option value="relaxed">Relaxed · up to 2 stops</option><option value="balanced">Balanced · up to 3 stops</option><option value="active">Active · up to 4 stops</option></select></label>
      <label className="flex items-center gap-2 self-end rounded-md border p-3 text-sm"><input type="checkbox" checked={constraints.foodStop} onChange={event => updateConstraints({ ...constraints, foodStop: event.target.checked })} />Include a selected food place</label>
      <label className="text-sm font-medium">Start time<input aria-label="Day start time" type="time" className="mt-1 min-h-11 w-full rounded-md border p-2" value={constraints.startTime} onChange={event => updateConstraints({ ...constraints, startTime: event.target.value })} /></label>
      <label className="text-sm font-medium">End time<input aria-label="Day end time" type="time" className="mt-1 min-h-11 w-full rounded-md border p-2" value={constraints.endTime} onChange={event => updateConstraints({ ...constraints, endTime: event.target.value })} /></label>
      <label className="text-sm font-medium">Maximum walking km (optional)<input aria-label="Maximum walking km" type="number" min="0.1" max="30" step="0.1" className="mt-1 min-h-11 w-full rounded-md border p-2" value={constraints.maxWalkingKm ?? ''} onChange={event => updateConstraints({ ...constraints, maxWalkingKm: event.target.value ? Number(event.target.value) : null })} /></label>
      <label className="text-sm font-medium">Maximum between stops, meters (optional)<input aria-label="Maximum between stops" type="number" min="1" max="10000" className="mt-1 min-h-11 w-full rounded-md border p-2" value={constraints.maxLegMeters ?? ''} onChange={event => updateConstraints({ ...constraints, maxLegMeters: event.target.value ? Number(event.target.value) : null })} /></label>
    </div>
    {constraints.foodStop && !hasFood && <p role="alert" className="mt-2 text-sm text-amber-900">Select a restaurant or cafe before requesting a food stop.</p>}
    {blocked && <p role="status" className="mt-2 text-sm text-amber-900">Resolve every fixed plan's date, time, verified place, and duration before generating a day.</p>}
    {places.length > limit && <p className="mt-2 text-sm text-amber-800">This pace allows up to {limit} stops. Remove a place or choose a faster pace.</p>}
    <Button type="button" className="mt-3" disabled={blocked || !places.length || places.length > limit || (constraints.foodStop && !hasFood) || generate.isPending} onClick={() => { onChange(null); generate.mutate({ input: currentInput }) }}>{generate.isPending ? 'Planning day…' : 'Suggest day plan'}</Button>
    {generate.isError && <p role="alert" className="mt-2 text-sm text-red-700">{generate.error.message} Your selected places remain in the preview.</p>}
    {value && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4"><p className="text-sm font-bold text-amber-950">Unsaved preview · {value.day_date}</p><ol className="mt-3 space-y-2">{value.items.map(item => <li key={item.place_id} className="rounded-lg bg-white p-3 text-sm"><strong>{item.start_time} · {item.name}</strong><p className="text-slate-600">Suggested visit: {item.duration_minutes} min{item.address ? ` · ${item.address}` : ''}</p></li>)}</ol>{value.route && <p className="mt-3 text-sm font-medium text-slate-800">Walking route via Mapbox: {(value.route.distanceMeters / 1000).toFixed(1)} km · {Math.round(value.route.durationSeconds / 60)} min</p>}{value.route_unavailable && <p className="mt-3 text-sm text-amber-900">Walking route unavailable. Check travel time before using this plan.</p>}{value.schedule_review && <p className="mt-2 text-sm text-slate-700">{value.schedule_review.note}</p>}{changes.length > 0 && <div className="mt-3 rounded-lg bg-white p-3 text-sm"><strong>What changed</strong><ul className="mt-1 list-disc pl-5">{changes.map(change => <li key={change}>{change}</li>)}</ul></div>}<label className="mt-3 block text-sm font-medium">Change this plan in your own words<textarea aria-label="Describe a day plan change" className="mt-1 min-h-20 w-full rounded-md border p-3" maxLength={1000} value={revision} onChange={event => setRevision(event.target.value)} placeholder="Move the museum to the afternoon and make lunch longer" /></label><Button type="button" variant="outline" className="mt-2" disabled={revision.trim().length < 3 || revise.isPending} onClick={() => revise.mutate({ current: value, input: currentInput, request: revision.trim() })}>{revise.isPending ? 'Revising…' : 'Preview changes'}</Button>{revise.isError && <p role="alert" className="mt-2 text-sm text-red-700">{revise.error.message} Your current preview is unchanged.</p>}<p className="mt-2 text-xs text-slate-600">Times are suggestions, not verified opening hours or reservations. Nothing has been saved.</p></div>}
  </section>
}
