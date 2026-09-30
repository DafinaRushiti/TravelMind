import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { TripBriefValue } from './TripBrief'
import type { DiscoveryPlace } from './TripPlaceDiscovery'
import type { VerifiedTripPreview } from './TripDestinationPreview'
import { Button } from './ui/button'
import { useUiCopy } from '../lib/ui-copy'

export type FixedChoice = { index: number; placeId: string; durationMinutes: number | null }

export function resolvedFixedStops(brief: TripBriefValue, places: DiscoveryPlace[], choices: FixedChoice[]) {
  const result = brief.commitments.map((commitment, index) => {
    const choice = choices.find(value => value.index === index)
    const duration = choice?.durationMinutes ?? commitment.duration_minutes
    if (!commitment.date || !commitment.time || !commitment.place_name.trim() || !choice?.placeId || !duration || !Number.isInteger(duration) || duration < 15 || duration > 240 || !places.some(place => place.id === choice.placeId) || !brief.start_date || !brief.end_date || commitment.date < brief.start_date || commitment.date > brief.end_date) return null
    return { day_date: commitment.date, place_id: choice.placeId, start_time: commitment.time, duration_minutes: duration }
  })
  if (result.some(value => value === null)) return null
  const resolved = result.filter((value): value is NonNullable<typeof value> => value !== null)
  if (new Set(resolved.map(value => value.place_id)).size !== resolved.length) return null
  return resolved
}

function FixedPlaceSearch({ session, trip, name, selected, onSelect }: { session: Session; trip: VerifiedTripPreview; name: string; selected: string; onSelect: (place: DiscoveryPlace) => void }) {
  const text = useUiCopy()
  const search = useQuery({ queryKey: ['fixed-place', trip.destination.id, name], enabled: name.trim().length >= 2,
    queryFn: () => authenticatedRequest<{ places: DiscoveryPlace[] }>(session, '/api/places/named', { method: 'POST', body: JSON.stringify({
      destination_id: trip.destination.id, destination_name: trip.destination.name, destination_country: trip.destination.country,
      start_date: trip.days[0].date, end_date: trip.days[trip.days.length - 1].date, name,
    }) }), staleTime: 5 * 60 * 1000, retry: false })
  useEffect(() => {
    const normalized = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    const matches = search.data?.places.filter(place => normalized(place.name) === normalized(name)) ?? []
    const only = matches.length === 1 ? matches[0] : null
    if (only && !selected) onSelect(only)
  }, [search.data, selected, onSelect])
  if (search.isPending) return <p className="mt-2 text-xs text-slate-600">{text('Checking the reported place…')}</p>
  if (search.isError) return <p role="alert" className="mt-2 text-xs text-amber-900">{text('Place lookup is unavailable.')} <Button size="sm" variant="outline" onClick={() => void search.refetch()}>{text('Retry')}</Button></p>
  if (!search.data?.places.length) return <p role="status" className="mt-2 text-xs text-amber-900">{text('No verified match found. Correct the place name in the trip details.')}</p>
  return <div className="mt-2 flex flex-wrap gap-2" aria-label={text('Verified fixed place choices')}>{search.data.places.map(place => <Button key={place.id} type="button" size="sm" variant={selected === place.id ? 'secondary' : 'outline'} onClick={() => onSelect(place)}>{place.name}{place.address ? ` · ${place.address}` : ''}</Button>)}</div>
}

export function FixedCommitmentResolver({ brief, places, choices, onChange, session, trip, onInclude }: { brief: TripBriefValue; places: DiscoveryPlace[]; choices: FixedChoice[]; onChange: (choices: FixedChoice[]) => void; session?: Session; trip?: VerifiedTripPreview; onInclude?: (place: DiscoveryPlace) => void }) {
  const text = useUiCopy()
  function update(index: number, change: Partial<FixedChoice>) {
    const previous = choices.find(value => value.index === index) ?? { index, placeId: '', durationMinutes: null }
    onChange([...choices.filter(value => value.index !== index), { ...previous, ...change }])
  }
  if (!brief.commitments.length) return null
  return <section className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4" aria-label={text('Resolve fixed plans')}>
    <h3 className="font-bold text-amber-950">{text('Resolve your fixed plans')}</h3>
    <p className="mt-1 text-sm text-amber-900">{text('Confirm the reported date, local time, verified place, and visit duration. These are your reported plans, not verified bookings.')}</p>
    <div className="mt-3 space-y-3">{brief.commitments.map((commitment, index) => {
      const choice = choices.find(value => value.index === index)
      return <div key={index} className="rounded-lg bg-white p-3 text-sm"><p className="font-semibold">{commitment.place_name || `${text('Fixed plan')} ${index + 1}`} · {commitment.date ?? text('Date needed')} · {commitment.time ?? text('Local time needed')}</p>{session && trip && onInclude && commitment.place_name.trim() && <FixedPlaceSearch session={session} trip={trip} name={commitment.place_name} selected={choice?.placeId ?? ''} onSelect={place => { onInclude(place); update(index, { placeId: place.id }) }} />}<div className="mt-2 grid gap-2 sm:grid-cols-2"><label>{text('Verified place')}<select aria-label={`${text('Fixed plan')} ${index + 1} ${text('Verified place')}`} className="mt-1 min-h-11 w-full rounded-md border p-2" value={choice?.placeId ?? ''} onChange={event => update(index, { placeId: event.target.value })}><option value="">{text('Choose a verified place')}</option>{places.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label><label>{text('Visit duration, minutes')}<input aria-label={`${text('Fixed plan')} ${index + 1} ${text('Visit duration')}`} type="number" min={15} max={240} step={15} className="mt-1 min-h-11 w-full rounded-md border p-2" value={choice?.durationMinutes ?? commitment.duration_minutes ?? ''} onChange={event => update(index, { durationMinutes: event.target.value ? Number(event.target.value) : null })} /></label></div></div>
    })}</div>
    {!resolvedFixedStops(brief, places, choices) && <p role="status" className="mt-3 text-sm font-medium text-amber-950">{text('Resolve every fixed plan before generating or saving its day.')}</p>}
  </section>
}
