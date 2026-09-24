import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import { Button } from './ui/button'

type City = { id: string; name: string; country: string | null; latitude: number; longitude: number; provider: 'Mapbox' }
export type VerifiedTripPreview = { destination: City & { timezone: string }; days: { date: string; day_number: number }[]; saved: false }

export function TripDestinationPreview({ session, name, start, end, onVerified }: { session: Session; name: string | null; start: string | null; end: string | null; onVerified?: (preview: VerifiedTripPreview | null) => void }) {
  const [cities, setCities] = useState<City[]>([])
  const [preview, setPreview] = useState<VerifiedTripPreview | null>(null)
  const search = useMutation({
    mutationFn: () => authenticatedRequest<{ destinations: City[] }>(session, `/api/destinations/search?q=${encodeURIComponent(name ?? '')}`),
    onSuccess: result => { setCities(result.destinations); setPreview(null); onVerified?.(null) },
  })
  const verify = useMutation({
    mutationFn: (city: City) => authenticatedRequest<VerifiedTripPreview>(session, '/api/destinations/trip-preview', {
      method: 'POST', body: JSON.stringify({ destination_id: city.id, destination_name: city.name, destination_country: city.country, start_date: start, end_date: end }),
    }),
    onSuccess: result => { setPreview(result); setCities([]); onVerified?.(result) },
  })
  const ready = Boolean(name && name.trim().length >= 3 && start && end && end >= start)
  return <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4" aria-label="Destination and days preview">
    <h4 className="font-bold text-slate-900">Verify destination and dates</h4>
    <p className="mt-1 text-sm text-slate-600">Choose the correct city. We’ll find its local timezone and lay out every day before you save a trip.</p>
    {!preview && <Button type="button" variant="outline" className="mt-3" disabled={!ready || search.isPending || verify.isPending} onClick={() => { setCities([]); verify.reset(); search.mutate() }}>{search.isPending ? 'Finding cities…' : 'Find my destination'}</Button>}
    {search.isError && <p role="alert" className="mt-2 text-sm text-red-700">{search.error.message}</p>}
    {search.isSuccess && !cities.length && !preview && <p className="mt-2 text-sm text-amber-800">No city matched. Check the destination name and try again.</p>}
    {cities.length > 0 && <div className="mt-3 space-y-2"><p className="text-sm font-medium text-slate-800">Which city did you mean?</p>{cities.map(city => <Button key={city.id} type="button" variant="outline" className="h-auto min-h-11 w-full justify-start whitespace-normal text-left" disabled={verify.isPending} onClick={() => verify.mutate(city)}>{city.name}{city.country ? `, ${city.country}` : ''}</Button>)}</div>}
    {verify.isError && <p role="alert" className="mt-2 text-sm text-red-700">{verify.error.message} Choose a city again or retry.</p>}
    {preview && <div className="mt-4 space-y-3"><div className="rounded-lg bg-teal-50 p-3 text-sm text-teal-950"><p className="font-semibold">Verified: {preview.destination.name}{preview.destination.country ? `, ${preview.destination.country}` : ''}</p><p>Local timezone: {preview.destination.timezone}</p><p className="mt-1 text-xs">Geography: Mapbox · timezone: Geoapify · preview only, not saved</p></div><div><p className="text-sm font-semibold text-slate-900">{preview.days.length} {preview.days.length === 1 ? 'day' : 'days'} ready to plan</p><ol className="mt-2 grid max-h-52 gap-2 overflow-y-auto sm:grid-cols-2">{preview.days.map(day => <li key={day.date} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">Day {day.day_number} · {day.date}</li>)}</ol></div><Button type="button" variant="outline" size="sm" onClick={() => { setPreview(null); onVerified?.(null); search.reset() }}>Choose a different city</Button><p className="text-xs text-slate-600">Nothing has been created yet. Place suggestions and a final confirmation are next.</p></div>}
  </section>
}
