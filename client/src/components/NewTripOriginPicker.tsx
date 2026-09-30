import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { VerifiedTripPreview } from './TripDestinationPreview'
import { Button } from './ui/button'
import { useUiCopy } from '../lib/ui-copy'

export type DraftOrigin = { query: string; name: string; address: string; external_place_id: string; latitude: number; longitude: number; return_to_origin?: boolean; kind: 'stay' | 'start'; provider: 'geoapify' }
export function originRequest(origin?: DraftOrigin | null) { return origin ? { query: origin.query, place_id: origin.external_place_id, kind: origin.kind, return_to_origin: origin.return_to_origin ?? false } : undefined }
type Choice = { id: string; name: string; address: string; latitude: number; longitude: number; attribution: string }
export function NewTripOriginPicker({ session, trip, requestedPlace, busy = false, onChange, onConfirmed }: { session: Session; trip: VerifiedTripPreview; requestedPlace?: string; busy?: boolean; onChange: (origin: DraftOrigin | null) => void; onConfirmed?: () => void }) {
  const text = useUiCopy()
  const [query, setQuery] = useState(requestedPlace ?? '')
  const [returnToOrigin, setReturnToOrigin] = useState(trip.origin?.return_to_origin ?? false)
  const [kind, setKind] = useState<'stay' | 'start'>('stay')
  const [choices, setChoices] = useState<Choice[]>([])
  const [notice, setNotice] = useState('')
  const search = useMutation({ mutationFn: (searchText: string) => authenticatedRequest<{ choices: Choice[] }>(session, '/api/ai/new-trip/origin-search', { method: 'POST', body: JSON.stringify({ destination_id: trip.destination.id, destination_name: trip.destination.name, destination_country: trip.destination.country, start_date: trip.days[0].date, end_date: trip.days[trip.days.length - 1].date, query: searchText }) }), onSuccess: (result, searchText) => { if (searchText === query.trim()) { setChoices(result.choices); setNotice(text(result.choices.length ? 'Check the name and address, then confirm a match.' : 'No matching place found. Try another address or skip this.')) } } })
  function submit(event: FormEvent) { event.preventDefault(); setChoices([]); search.mutate(query.trim()) }
  return <section aria-label={text('New trip starting place')} className="rounded-xl border border-teal-100 bg-white p-3">
    <h3 className="text-sm font-semibold">{text('Hotel or starting point')} <span className="font-normal text-slate-500">({text('optional')})</span></h3>
    <p className="mt-1 text-xs text-slate-600">{text('Each day starts here. Choose separately whether to walk back after the last stop.')}</p>
    {trip.origin && <div className="mt-2 rounded-lg bg-teal-50 p-2 text-sm"><p className="font-semibold">{trip.origin.name}</p><p className="text-xs">{trip.origin.address}</p><p className="mt-1 text-xs">{text('Confirmed for this draft. Saved only after final trip confirmation.')}</p></div>}
    <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2"><label className="min-w-0 flex-[1_1_12rem] text-xs">{text('Hotel name or address')}<input className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-2 text-sm" value={query} maxLength={160} onChange={event => { setQuery(event.target.value); setChoices([]) }} /></label><label className="text-xs">{text('Use as')}<select className="mt-1 block h-10 rounded-lg border border-slate-200 bg-white px-2" value={kind} onChange={event => setKind(event.target.value as 'stay' | 'start')}><option value="stay">{text('Place I’m staying')}</option><option value="start">{text('Starting point')}</option></select></label><Button type="submit" size="sm" variant="outline" disabled={busy || query.trim().length < 3 || search.isPending}>{text('Find starting place')}</Button><Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { onChange(null); setReturnToOrigin(false); setChoices([]); setNotice(text('Continuing without a starting place.')) }}>{text(trip.origin ? 'Remove starting place' : 'Skip for now')}</Button></form>
    <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" disabled={busy} checked={returnToOrigin} onChange={event => { setReturnToOrigin(event.target.checked); if (trip.origin) onChange({ ...trip.origin, return_to_origin: event.target.checked }) }} />{text('Include a walk back to this place after the last stop')}</label>
    {notice && <p role="status" className="mt-2 text-xs text-teal-900">{notice}</p>}
    {search.isPending && <p role="status" className="mt-2 text-xs">{text('Finding nearby matches…')}</p>}
    {search.isError && <p role="alert" className="mt-2 text-xs text-red-700">{search.error.message}</p>}
    <ol className="mt-2 space-y-2">{choices.slice(0, 3).map(choice => <li key={choice.id} className="rounded-lg border border-slate-200 p-2 text-sm"><p className="font-semibold">{choice.name}</p><p className="text-xs">{choice.address}</p><p className="text-xs text-slate-500">{choice.attribution}</p><Button type="button" size="sm" className="mt-2" disabled={busy} onClick={() => { onChange({ query: query.trim(), name: choice.name.slice(0, 160), address: choice.address, external_place_id: choice.id, latitude: choice.latitude, longitude: choice.longitude, kind, return_to_origin: returnToOrigin, provider: 'geoapify' }); setChoices([]); setNotice(text('Starting place confirmed. Review the recalculated day routes before saving.')); onConfirmed?.() }}>{text('Start here')}</Button></li>)}</ol>
  </section>
}
