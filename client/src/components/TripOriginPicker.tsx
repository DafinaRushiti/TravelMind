import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import { Button } from './ui/button'
import { useUiCopy } from '../lib/ui-copy'

type Choice = { id: string; name: string; address: string; latitude: number; longitude: number; attribution: string }
type Origin = { trip_id: string; name: string; address: string; external_place_id: string; latitude: number; longitude: number; return_to_origin?: boolean; kind: 'stay' | 'start' }

export function TripOriginPicker({ session, tripId, tripRevision, requestedPlace }: { session: Session; tripId: string; tripRevision: number; requestedPlace?: string }) {
  const text = useUiCopy()
  const queryClient = useQueryClient()
  const [query, setQuery] = useState('')
  const [returnToOrigin, setReturnToOrigin] = useState(false)
  const [kind, setKind] = useState<'stay' | 'start'>('stay')
  const [choices, setChoices] = useState<Choice[]>([])
  const [notice, setNotice] = useState('')
  const origin = useQuery({ queryKey: ['trip-origin', session.user.id, tripId], queryFn: () => authenticatedRequest<{ origin: Origin | null }>(session, `/api/trips/${tripId}/origin`), retry: false })
  const search = useMutation({ mutationFn: (value: string) => authenticatedRequest<{ choices: Choice[] }>(session, `/api/trips/${tripId}/origin/search`, { method: 'POST', body: JSON.stringify({ query: value }) }), onSuccess: result => { setChoices(result.choices); setNotice(text(result.choices.length ? 'Choose the exact match before saving.' : 'No matching hotel or address found near this trip.')) } })
  const save = useMutation({ mutationFn: (choice: Choice) => authenticatedRequest<{ origin: Origin }>(session, `/api/trips/${tripId}/origin`, { method: 'PUT', body: JSON.stringify({ query, place_id: choice.id, kind, return_to_origin: returnToOrigin, expected_revision: tripRevision }) }), onSuccess: async () => { setChoices([]); setNotice(text('Starting place saved. Routes and walking distances are being refreshed.')); await Promise.all([queryClient.invalidateQueries({ queryKey: ['trip-origin', session.user.id, tripId] }), queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }), queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }), queryClient.invalidateQueries({ queryKey: ['walking-route', session.user.id, tripId] })]) } })
  const clear = useMutation({ mutationFn: () => authenticatedRequest<void>(session, `/api/trips/${tripId}/origin`, { method: 'DELETE', body: JSON.stringify({ expected_revision: tripRevision }) }), onSuccess: async () => { setNotice(text('Starting place removed. Routes are being refreshed.')); await Promise.all([queryClient.invalidateQueries({ queryKey: ['trip-origin', session.user.id, tripId] }), queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }), queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }), queryClient.invalidateQueries({ queryKey: ['walking-route', session.user.id, tripId] })]) } })
  useEffect(() => { if (requestedPlace) { setQuery(requestedPlace); setChoices([]); setNotice(text('Search and confirm the place you mentioned before using it in routes.')) } }, [requestedPlace])
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (query.trim().length >= 3) search.mutate(query.trim()) }
  return <section className="rounded-xl border border-teal-100 bg-white p-3" aria-label={text('Starting place')}>
    <h3 className="font-semibold text-slate-950">{text('Where will you start?')}</h3>
    <p className="mt-1 text-xs text-slate-600">{text('Optional. A confirmed hotel or address becomes the start of this trip’s day routes. Choose separately below whether to include a return walk.')}</p>
    {origin.data?.origin && <div className="mt-2 rounded-lg bg-teal-50 p-2 text-sm"><p className="font-semibold">{origin.data.origin.name}</p><p className="text-xs text-slate-600">{origin.data.origin.address}</p><p className="mt-1 text-xs text-teal-900">{text(origin.data.origin.return_to_origin ? 'Route returns here after the last stop.' : 'Route finishes at the last stop.')}</p><Button type="button" size="sm" variant="outline" className="mt-2" disabled={clear.isPending} onClick={() => clear.mutate()}>{text('Remove starting place')}</Button></div>}
    <form onSubmit={submit} className="mt-3 flex flex-wrap gap-2"><label className="min-w-[12rem] flex-1 text-xs font-medium">{text('Hotel or address')}<input value={query} onChange={event => { setQuery(event.target.value); setChoices([]) }} maxLength={160} className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" placeholder={text('Hotel name or street address')} /></label><label className="text-xs font-medium">{text('Use as')}<select value={kind} onChange={event => setKind(event.target.value as 'stay' | 'start')} className="mt-1 h-10 rounded-lg border border-slate-200 bg-white px-2 text-sm"><option value="stay">{text('Place I’m staying')}</option><option value="start">{text('Starting point')}</option></select></label><Button type="submit" variant="outline" disabled={search.isPending || query.trim().length < 3} className="self-end">{text('Find place')}</Button></form>
    <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={returnToOrigin} onChange={event => setReturnToOrigin(event.target.checked)} />{text('Include a walk back after the last stop when saving this place')}</label>
    {notice && <p role="status" className="mt-2 text-xs text-teal-900">{notice}</p>}
    {choices.length > 0 && <ol className="mt-2 space-y-2">{choices.slice(0, 3).map(choice => <li key={choice.id} className="rounded-lg border border-slate-200 p-2 text-sm"><p className="font-semibold">{choice.name}</p><p className="text-xs text-slate-600">{choice.address}</p><p className="text-xs text-slate-500">{choice.attribution}</p><Button type="button" size="sm" className="mt-2" disabled={save.isPending} onClick={() => save.mutate(choice)}>{text('Use this place')}</Button></li>)}</ol>}
    {(search.isError || save.isError || clear.isError || origin.isError) && <p role="alert" className="mt-2 text-xs text-red-700">{search.error?.message ?? save.error?.message ?? clear.error?.message ?? origin.error?.message}</p>}
  </section>
}
