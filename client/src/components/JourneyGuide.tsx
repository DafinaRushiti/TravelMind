import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import { Button } from './ui/button'
import { PlacePhoto } from './PlacePhoto'
import { chooseGuideVoice } from '../lib/speech-voice'

type Journey = { day_id: string; current_item_id: string | null; progress: Record<string, 'arrived' | 'visited' | 'skipped'>; revision: number; itinerary_revision: number }
type Stop = { id: string; title: string; external_place_id?: string | null }
type GuideReply = { kind: 'arrival_choices'; choices: { id: string; name: string }[]; message: string } | { kind: 'explanation'; item_id: string; name: string; place?: { address: string | null; category: string | null; destination: string; country: string | null; provider: string | null; description?: string | null; website?: string | null }; explanation: string; notice: string[]; grounded: boolean; sources: { title: string; url: string; license: string }[] }
export type JourneyGuideHandle = { ask: (message: string) => Promise<void> }

export const JourneyGuide = forwardRef<JourneyGuideHandle, { session: Session; tripId: string; dayId: string; tripRevision: number; stops: Stop[]; startOnOpen?: boolean; onActive: (active: boolean) => void; onBusy: (busy: boolean) => void; onShowMap?: (itemId: string) => void }>(function JourneyGuide({ session, tripId, dayId, tripRevision, stops, startOnOpen = false, onActive, onBusy, onShowMap }, ref) {
  const queryClient = useQueryClient()
  const key = ['journey', session.user.id, tripId, dayId]
  const path = `/api/trips/${tripId}/days/${dayId}/journey`
  const state = useQuery({ queryKey: key, queryFn: ({ signal }) => authenticatedRequest<{ journey: Journey | null; itineraryChanged: boolean }>(session, path, { signal }), retry: false })
  const journey = state.data?.journey
  const changed = Boolean(state.data?.itineraryChanged || (journey && journey.itinerary_revision !== tripRevision))
  const current = stops.find(stop => stop.id === journey?.current_item_id)
  const status = current ? journey?.progress[current.id] : undefined
  const [reply, setReply] = useState<GuideReply | null>(null)
  const [question, setQuestion] = useState('')
  const [speechStatus, setSpeechStatus] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [speechSupported, setSpeechSupported] = useState(false)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const startAttempted = useRef(false)
  const action = useMutation({ mutationFn: (input: string | { action: string; itemId: string }) => authenticatedRequest<{ journey: Journey }>(session, path, { method: 'POST', body: JSON.stringify({ action: typeof input === 'string' ? input : input.action, item_id: typeof input === 'string' ? current?.id ?? null : input.itemId, expected_revision: journey?.revision ?? 0, expected_trip_revision: tripRevision }) }), onSuccess: result => { queryClient.setQueryData(key, { journey: result.journey, itineraryChanged: false }); setReply(null); setQuestion('') }, onError: () => { void queryClient.invalidateQueries({ queryKey: key }); void queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }) } })
  const guide = useMutation({ mutationFn: (message: string) => authenticatedRequest<GuideReply>(session, path + '/guide', { method: 'POST', body: JSON.stringify({ message }) }), onSuccess: result => setReply(result) })
  const busy = action.isPending || guide.isPending
  useEffect(() => {
    if (!startOnOpen || startAttempted.current || !state.isSuccess || journey || !stops.length) return
    startAttempted.current = true
    action.mutate('start')
  }, [startOnOpen, state.isSuccess, journey, stops.length, action])
  useEffect(() => { onActive(Boolean(journey)); return () => onActive(false) }, [Boolean(journey), onActive])
  useEffect(() => { onBusy(busy); return () => onBusy(false) }, [busy, onBusy])
  useEffect(() => { setSpeechSupported('speechSynthesis' in window); return () => { if ('speechSynthesis' in window) window.speechSynthesis.cancel() } }, [])
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const synthesis = window.speechSynthesis
    const refreshVoices = () => setVoices(typeof synthesis.getVoices === 'function' ? synthesis.getVoices().filter(voice => /^en(?:-|_)/i.test(voice.lang)) : [])
    refreshVoices()
    synthesis.addEventListener?.('voiceschanged', refreshVoices)
    return () => synthesis.removeEventListener?.('voiceschanged', refreshVoices)
  }, [])
  useEffect(() => { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); setSpeaking(false); setSpeechStatus(''); setReply(null) }, [current?.id, tripRevision])
  useEffect(() => { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); setSpeaking(false) }, [reply])
  useImperativeHandle(ref, () => ({ ask: async message => { if (changed || busy) return; setQuestion(message); await guide.mutateAsync(message) } }))
  function listen() {
    if (reply?.kind !== 'explanation' || !reply.grounded || !speechSupported) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance([reply.explanation, ...reply.notice].join('. '))
    const voice = chooseGuideVoice(voices)
    if (voice) utterance.voice = voice
    utterance.lang = voice?.lang ?? 'en-US'
    utterance.rate = 0.94
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => { setSpeaking(false); setSpeechStatus('Audio could not play. You can still read the guide.') }
    setSpeaking(true); setSpeechStatus(''); window.speechSynthesis.speak(utterance)
  }
  const finished = Boolean(journey && !current)
  const currentIndex = stops.findIndex(stop => stop.id === current?.id)
  const next = currentIndex >= 0 ? stops[currentIndex + 1] : undefined
  return <section className="space-y-3 rounded-2xl border border-teal-200 bg-teal-50/70 p-4" aria-label="Active journey">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-950">{journey ? 'Your journey' : 'Ready to explore?'}</h3><span className="text-xs text-teal-900">{journey ? `${stops.filter(stop => ['visited', 'skipped'].includes(journey.progress[stop.id])).length}/${stops.length} stops complete` : 'Manual arrival confirmation'}</span></div>
    {journey && <ol className="flex snap-x gap-2 overflow-x-auto pb-1" aria-label="Journey stops">{stops.map((stop, index) => <li key={stop.id} className={`min-w-32 max-w-44 snap-start rounded-lg border px-3 py-2 text-xs ${stop.id === current?.id ? 'border-teal-600 bg-white text-teal-950' : journey.progress[stop.id] ? 'border-teal-100 bg-teal-100 text-teal-900' : 'border-slate-200 bg-white/60 text-slate-600'}`}><span className="font-bold">{index + 1}. {journey.progress[stop.id] ?? (stop.id === current?.id ? 'Current' : 'Upcoming')}</span><span className="mt-1 block truncate" title={stop.title}>{stop.title}</span></li>)}</ol>}
    {state.isPending ? <p role="status">Loading journey…</p> : state.isError ? <p role="alert">Journey progress could not load. <button type="button" className="underline" onClick={() => void state.refetch()}>Try again</button></p> : !journey ? <><p className="text-sm text-slate-600">Start this day's itinerary, confirm each arrival, and learn about the places you visit.</p><Button type="button" disabled={busy || !stops.length} onClick={() => action.mutate('start')}>Start Journey</Button></> : changed ? <><p role="status" className="text-sm text-amber-900">Your itinerary changed. Review Plan, then resume. Arrival needs confirmation again.</p><Button type="button" disabled={busy} onClick={() => action.mutate('resume')}>Resume updated journey</Button></> : finished ? <p role="status" className="font-semibold text-teal-900">This day's journey is complete. Choose another day to continue.</p> : current && <>
      <p className="text-xs font-semibold uppercase tracking-widest text-teal-800">Current stop · {status ?? 'on the way'}</p><h4 className="text-lg font-bold text-slate-950">{current.title}</h4>
      {current.external_place_id && <PlacePhoto session={session} placeId={current.external_place_id} name={current.title} className="h-36 rounded-xl" />}
      <div className="flex flex-wrap gap-2">
        {onShowMap && <Button type="button" variant="outline" onClick={() => onShowMap(current.id)}>View route</Button>}
        {!status && <Button type="button" disabled={busy} onClick={() => action.mutate('arrive')}>I'm here · Confirm arrival</Button>}
        {status === 'arrived' && <><Button type="button" disabled={busy} onClick={() => { setQuestion('Tell me about this place and what I should notice.'); guide.mutate('Tell me about this place and what I should notice.') }}>Explain this place</Button><Button type="button" variant="outline" disabled={busy} onClick={() => action.mutate('visited')}>Mark visited</Button></>}
        {status !== 'visited' && status !== 'skipped' && <Button type="button" variant="outline" disabled={busy} onClick={() => action.mutate('skip')}>Skip stop</Button>}
        {(status === 'visited' || status === 'skipped') && <Button type="button" disabled={busy} onClick={() => action.mutate('next')}>Next stop</Button>}
      </div>{next && <p className="rounded-lg border border-teal-100 bg-white/80 px-3 py-2 text-xs text-slate-700"><span className="font-semibold text-teal-900">Next stop:</span> {next.title}</p>}<p className="text-xs text-slate-600">{status === 'arrived' ? 'Ask your guide about this stop below.' : 'Arrival is confirmed by you; no GPS tracking is used.'}</p>
    </>}
    {!state.isPending && !journey && stops.length === 0 && <p role="status" className="text-sm text-teal-900">Add a stop in Plan before starting this day's journey.</p>}
    {state.isError && <p role="status" className="text-sm text-red-700">{state.error.message}</p>}
    {question && !changed && <p className="ml-8 rounded-xl bg-sky-100 p-3 text-sm">{question}</p>}
    {guide.isPending && <p role="status" className="text-sm">Finding sources and preparing your guide…</p>}
    {reply?.kind === 'arrival_choices' && <div className="space-y-2 rounded-xl bg-white p-3"><p className="text-sm">{reply.message}</p>{reply.choices.map(choice => <Button key={choice.id} type="button" disabled={busy} onClick={() => action.mutate({ action: 'arrive', itemId: choice.id })}>Confirm arrival: {choice.name}</Button>)}</div>}
    {reply?.kind === 'explanation' && reply.item_id === current?.id && !changed && <article className="space-y-3 rounded-xl bg-white p-4"><h4 className="font-bold">About {reply.name}</h4>{reply.place && <div className="rounded-lg bg-teal-50 p-3 text-sm text-slate-700"><p className="font-semibold text-teal-950">Place details</p><p>{reply.place.address || [reply.place.destination, reply.place.country].filter(Boolean).join(', ')}</p>{reply.place.address && <p className="mt-1 text-xs">Trip destination: {[reply.place.destination, reply.place.country].filter(Boolean).join(', ')}</p>}{reply.place.category && <p className="mt-1 text-xs">Category: {reply.place.category}</p>}{reply.place.description && <p className="mt-2">{reply.place.description}</p>}{reply.place.website && <a className="mt-2 inline-block underline" href={reply.place.website} target="_blank" rel="noopener noreferrer">Place website</a>}<p className="mt-1 text-xs">{reply.place.provider === 'geoapify' ? 'Place data: © OpenStreetMap contributors · Geoapify' : 'Place details saved in your itinerary'}</p></div>}<p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{reply.explanation}</p>{reply.notice.length > 0 && <div><h5 className="text-sm font-semibold">What to notice</h5><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{reply.notice.map((text, index) => <li key={index}>{text}</li>)}</ul></div>}{reply.sources.length > 0 && <div className="space-y-1 border-t pt-2 text-xs text-slate-600"><p className="font-semibold">Sources</p>{reply.sources.map(source => <p key={source.url}><a className="underline" href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a> · {source.license}</p>)}</div>}{reply.grounded && (speechSupported ? <div className="flex flex-wrap items-end gap-2"><Button type="button" onClick={listen} disabled={speaking}>Listen</Button>{speaking && <Button type="button" variant="outline" onClick={() => { window.speechSynthesis.cancel(); setSpeaking(false) }}>Stop audio</Button>}</div> : <p className="text-xs text-slate-600">Read the guide here; audio is unavailable in this browser.</p>)}{speechStatus && <p role="status" className="text-xs text-slate-600">{speechStatus}</p>}</article>}
    {(action.isError || guide.isError) && <p role="alert" className="text-sm text-red-700">{action.error?.message ?? guide.error?.message}</p>}
  </section>
})
