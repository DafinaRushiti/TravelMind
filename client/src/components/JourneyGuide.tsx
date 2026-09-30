import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import { Button } from './ui/button'
import { placeCategory } from '../lib/presentation'
import { PlacePhoto } from './PlacePhoto'
import { chooseGuideVoice } from '../lib/speech-voice'
import { useUiCopy } from '../lib/ui-copy'
import { useLanguage } from '../lib/language'

type Journey = { day_id: string; current_item_id: string | null; progress: Record<string, 'arrived' | 'visited' | 'skipped'>; revision: number; itinerary_revision: number }
type Stop = { id: string; title: string; start_time?: string | null; duration_minutes?: number | null; place_latitude?: number | null; place_longitude?: number | null; external_place_id?: string | null }
type RouteSummary = { distanceMeters: number; durationSeconds: number }
export type GuideReply = { kind: 'arrival_choices'; choices: { id: string; name: string }[]; message: string } | { kind: 'explanation'; item_id: string; name: string; place?: { address: string | null; category: string | null; destination: string; country: string | null; provider: string | null; description?: string | null; website?: string | null }; explanation: string; notice: string[]; grounded: boolean; sources: { title: string; url: string; license: string }[] }
export type JourneyGuideHandle = { ask: (message: string, itemId?: string) => Promise<void> }

export const JourneyGuide = forwardRef<JourneyGuideHandle, { session: Session; tripId: string; dayId: string; tripRevision: number; stops: Stop[]; routeSummary?: RouteSummary | null; nextDay?: { id: string; date: string } | null; onNextDay?: (id: string) => void; startOnOpen?: boolean; onActive: (active: boolean) => void; onBusy: (busy: boolean) => void; onShowMap?: (itemId: string) => void; onCurrentStopChange?: (itemId: string | null) => void; controlsContainer?: HTMLElement | null; onContextChange?: (itemId: string | null) => void; hideControls?: boolean; onExplain?: () => void; onConversationChange?: () => void }>(function JourneyGuide({ session, tripId, dayId, tripRevision, stops, routeSummary, nextDay, onNextDay, startOnOpen = false, onActive, onBusy, onShowMap, onCurrentStopChange, controlsContainer, hideControls = false, onContextChange, onExplain, onConversationChange }, ref) {
  const text = useUiCopy()
  const { language } = useLanguage()
  const queryClient = useQueryClient()
  const key = ['journey', session.user.id, tripId, dayId]
  const path = `/api/trips/${tripId}/days/${dayId}/journey`
  const state = useQuery({ queryKey: key, queryFn: ({ signal }) => authenticatedRequest<{ journey: Journey | null; itineraryChanged: boolean }>(session, path, { signal }), staleTime: 10000, retry: false })
  const journey = state.data?.journey
  const changed = Boolean(state.data?.itineraryChanged || (journey && journey.itinerary_revision !== tripRevision))
  const current = stops.find(stop => stop.id === journey?.current_item_id)
  const status = current ? journey?.progress[current.id] : undefined
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null)
  const guideStop = stops.find(stop => stop.id === selectedStopId) ?? current
  const [reply, setReply] = useState<GuideReply | null>(null)
  const [question, setQuestion] = useState('')
  const [history, setHistory] = useState<{question: string; reply: Extract<GuideReply, {kind: 'explanation'}>}[]>([])
  const [paused, setPaused] = useState(false)
  const [speechStatus, setSpeechStatus] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [speechSupported, setSpeechSupported] = useState(false)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const startAttempted = useRef(false)
  const latestReply = useRef<HTMLElement>(null)
  const action = useMutation({ mutationFn: (input: string | { action: string; itemId: string }) => authenticatedRequest<{ journey: Journey }>(session, path, { method: 'POST', body: JSON.stringify({ action: typeof input === 'string' ? input : input.action, item_id: typeof input === 'string' ? current?.id ?? null : input.itemId, expected_revision: journey?.revision ?? 0, expected_trip_revision: tripRevision }) }), onSuccess: async result => { await queryClient.cancelQueries({ queryKey: key }); queryClient.setQueryData(key, { journey: result.journey, itineraryChanged: false }); setReply(null); setQuestion('') }, onError: () => { void queryClient.invalidateQueries({ queryKey: key }); void queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }) } })
  const guide = useMutation({ mutationFn: (input: string | { message: string; itemId: string }) => authenticatedRequest<GuideReply>(session, path + '/guide', { method: 'POST', body: JSON.stringify({ message: typeof input === 'string' ? input : input.message, language, ...((typeof input === 'string' ? selectedStopId : input.itemId) ? { item_id: typeof input === 'string' ? selectedStopId : input.itemId } : {}) }) }), onSuccess: (result, input) => { setReply(result); if (result.kind === 'explanation') { setHistory(previous => [...previous, { question: typeof input === 'string' ? input : input.message, reply: result }]); setQuestion('') } } })
  const busy = action.isPending || guide.isPending
  useEffect(() => {
    if (!startOnOpen || startAttempted.current || !state.isSuccess || state.isFetching || journey || !stops.length) return
    startAttempted.current = true
    action.mutate('start')
  }, [startOnOpen, state.isSuccess, journey, stops.length, action])
  useEffect(() => { onActive(Boolean(journey)); return () => onActive(false) }, [Boolean(journey), onActive])
  useEffect(() => { onBusy(busy); return () => onBusy(false) }, [busy, onBusy])
  useEffect(() => { onCurrentStopChange?.(current?.id ?? null) }, [current?.id, onCurrentStopChange])
  useEffect(() => { setSpeechSupported('speechSynthesis' in window); return () => { if ('speechSynthesis' in window) window.speechSynthesis.cancel() } }, [])
  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const synthesis = window.speechSynthesis
    const refreshVoices = () => setVoices(typeof synthesis.getVoices === 'function' ? synthesis.getVoices().filter(voice => new RegExp(`^${language}(?:-|_)`, 'i').test(voice.lang)) : [])
    refreshVoices()
    synthesis.addEventListener?.('voiceschanged', refreshVoices)
    return () => synthesis.removeEventListener?.('voiceschanged', refreshVoices)
  }, [language])
  useEffect(() => { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); setSpeaking(false); setPaused(false); setSpeechStatus(''); setReply(null) }, [current?.id, tripRevision])
  useEffect(() => { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); setSpeaking(false) }, [reply])
  useEffect(() => { if (onConversationChange) onConversationChange(); else latestReply.current?.scrollIntoView?.({ block: 'end' }) }, [history.length, question, guide.isPending, guide.isError, onConversationChange])
  useImperativeHandle(ref, () => ({ ask: async (message, itemId) => { if ((changed && !itemId && !selectedStopId) || busy) return; if (itemId) { setSelectedStopId(itemId); onContextChange?.(itemId) }; setQuestion(message); await guide.mutateAsync(itemId ? { message, itemId } : message) } }))
  useEffect(() => { setSelectedStopId(null); onContextChange?.(null) }, [current?.id])
  function listen() {
    if (reply?.kind !== 'explanation' || !speechSupported) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance([reply.explanation, ...reply.notice].join('. '))
    const voice = chooseGuideVoice(voices, language)
    if (voice) utterance.voice = voice
    utterance.lang = voice?.lang ?? ({ en: 'en-US', sq: 'sq-AL', de: 'de-DE' } as const)[language]
    utterance.rate = 0.94
    utterance.onend = () => setSpeaking(false)
    utterance.onerror = () => { setSpeaking(false); setSpeechStatus(text('Audio could not play. You can still read the guide.')) }
    setPaused(false); setSpeaking(true); setSpeechStatus(''); window.speechSynthesis.speak(utterance)
  }
  const finished = Boolean(journey && !current)
  const currentIndex = stops.findIndex(stop => stop.id === current?.id)
  const next = currentIndex >= 0 ? stops[currentIndex + 1] : undefined
  const controls = <section className={controlsContainer ? "space-y-1.5 rounded-xl border border-teal-200 bg-teal-50/60 p-2" : "space-y-3 rounded-2xl border border-teal-200 bg-teal-50/60 p-3 sm:p-4"} aria-label={text('Active journey')}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-950">{text(journey ? 'Your journey' : 'Ready to explore?')}</h3>{journey && <span className="text-xs text-teal-900">{stops.filter(stop => ['visited', 'skipped'].includes(journey.progress[stop.id])).length}/{stops.length} {text('complete')}</span>}</div>
      {journey && <ol className="relative flex gap-2 overflow-x-auto pb-1" aria-label={text('Journey stops')}>{stops.map((stop,index) => <li key={stop.id} title={stop.title} className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${stop.id === current?.id ? 'border-teal-600 bg-white font-bold text-teal-950' : 'border-teal-100 text-slate-600'}`}><span>{index+1}</span><span className="max-w-24 truncate">{stop.title}</span><span className="sr-only">{journey.progress[stop.id] ? text(journey.progress[stop.id]) : text('Upcoming')}</span>{journey.progress[stop.id]==='visited' ? '✓' : journey.progress[stop.id]==='skipped' ? '–' : ''}</li>)}</ol>}
      {state.isPending ? <p role="status" className="text-sm">{text('Loading journey?')}</p> : state.isError ? <p role="alert" className="text-sm">{text('Journey progress could not load.')} <button type="button" className="underline" onClick={() => void state.refetch()}>{text('Try again')}</button></p> : !journey ? <div className="space-y-3"><p className="text-sm text-slate-700">{text('Ready for the day? Review your stops before you set off.')}</p><ol className="space-y-1.5 text-sm">{stops.map((stop, index) => <li key={stop.id} className="flex gap-2"><span className="font-semibold text-teal-800">{index + 1}.</span><span>{stop.title}{stop.start_time && <span className="text-slate-500"> ? {stop.start_time.slice(0, 5)}</span>}</span></li>)}</ol>{routeSummary && <p className="text-xs text-slate-700">{text("About")} {(routeSummary.distanceMeters / 1000).toFixed(1)} km ? {Math.round(routeSummary.durationSeconds / 60)} min walking between mapped stops via Mapbox.</p>}<p className="text-xs text-slate-600">{text('Opening hours and bookings have not been verified. Check them before leaving.')}</p><Button size={controlsContainer ? "sm" : "default"} type="button" disabled={busy || !stops.length} onClick={() => action.mutate('start')}>{text('Start Journey')}</Button></div> : changed ? <><p role="status" className="text-sm text-amber-900">{text('Your itinerary changed. Review Plan, then resume. Confirm arrival again when you are ready.')}</p><Button size={controlsContainer ? "sm" : "default"} type="button" disabled={busy} onClick={() => action.mutate('resume')}>{text('Resume updated journey')}</Button></> : finished ? <div className="space-y-3" role="status"><p className="font-semibold text-teal-900">{text('Day complete')}</p><p className="text-sm text-slate-700">{text('Visited')} {stops.filter(stop => journey.progress[stop.id] === 'visited').length} · {text('Skipped')} {stops.filter(stop => journey.progress[stop.id] === 'skipped').length}</p>{nextDay && onNextDay && <Button size={controlsContainer ? "sm" : "default"} type="button" variant="outline" onClick={() => onNextDay(nextDay.id)}>{text('View next day')} · {nextDay.date}</Button>}</div> : current && <>
        <div className={controlsContainer ? "flex flex-wrap items-baseline gap-x-2" : undefined}><p className="text-xs font-semibold text-teal-800">{text(status === 'arrived' ? 'You have arrived' : 'Current stop')}</p><h4 className={controlsContainer ? "text-sm font-bold text-slate-950" : "mt-1 text-lg font-bold text-slate-950"}>{current.title}</h4></div>
        {!controlsContainer && current.external_place_id && history.at(-1)?.reply.item_id !== current.id && <PlacePhoto session={session} placeId={current.external_place_id} name={current.title} className="h-36 rounded-xl sm:h-44" />}
        <div className="flex flex-wrap gap-2">
          {!status && <Button size={controlsContainer ? "sm" : "default"} type="button" disabled={busy} onClick={() => action.mutate('arrive')}>{text("I'm here · Confirm arrival")}</Button>}
          {status === 'arrived' && <Button size={controlsContainer ? "sm" : "default"} type="button" disabled={busy} onClick={() => { setSelectedStopId(null); onContextChange?.(null); onExplain?.(); setQuestion('Give me a 30-second introduction to this place and up to two things to notice.'); guide.mutate({ message: 'Give me a 30-second introduction to this place and up to two things to notice.', itemId: current.id }) }}>{text('Explain this place')}</Button>}
          {status === 'arrived' && <Button size={controlsContainer ? "sm" : "default"} type="button" variant="outline" disabled={busy} onClick={() => action.mutate('visited')}>{text('Mark visited')}</Button>}
          {(status === 'visited' || status === 'skipped') && <Button size={controlsContainer ? "sm" : "default"} type="button" disabled={busy} onClick={() => action.mutate('next')}>{text(next ? 'Next stop' : 'Finish day')}</Button>}
          {onShowMap && current.place_latitude != null && current.place_longitude != null && <Button size={controlsContainer ? "sm" : "default"} type="button" variant="outline" onClick={() => onShowMap(current.id)}>{text('Walking directions')}</Button>}
          {status !== 'visited' && status !== 'skipped' && <details className={controlsContainer ? undefined : "w-full"}><summary className="cursor-pointer py-2 text-xs font-semibold text-teal-800">{text('Stop options')}</summary><Button size={controlsContainer ? "sm" : "default"} type="button" variant="outline" disabled={busy} onClick={() => action.mutate('skip')}>{text('Skip stop')}</Button></details>}
        </div>
        {next && !controlsContainer && <p className="text-xs text-slate-600">{text('Next:')} <span className="font-semibold">{next.title}</span></p>}
      </>}
      {!state.isPending && !journey && stops.length===0 && <p role="status" className="text-sm text-teal-900">{text('Add a stop in Plan before starting this day’s journey.')}</p>}
      {state.isError && <p className="text-xs text-red-700">{state.error.message}</p>}
      {action.isError && <p role="alert" className="text-sm text-red-700">{action.error.message}</p>}
    </section>
  return <>
    {!hideControls && (journey && controlsContainer ? createPortal(controls, controlsContainer) : controls)}
    <div className="space-y-4" aria-label={text('Place guide conversation')}>
      {selectedStopId && guideStop && <p className="rounded-lg bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-900" role="status">{text('Asking about')} {guideStop.title}</p>}
      {history.map((entry,index) => <div key={index} className="space-y-3"><p className="ml-8 rounded-2xl bg-sky-100 p-3 text-sm">{entry.question}</p><article ref={index === history.length - 1 ? latestReply : undefined} className="space-y-3 rounded-2xl border border-slate-100 bg-white p-4">{index === history.length - 1 && guideStop?.id === entry.reply.item_id && guideStop.external_place_id && <PlacePhoto session={session} placeId={guideStop.external_place_id!} name={guideStop.title} className="h-36 rounded-xl sm:h-44" />}<h4 className="font-bold text-slate-950">{text('About')} {entry.reply.name}</h4><p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{entry.reply.explanation}</p>
        {entry.reply.notice.length>0 && <div><h5 className="text-sm font-semibold">{text('What to notice')}</h5><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{entry.reply.notice.map((notice,i)=><li key={i}>{notice}</li>)}</ul></div>}
        {entry.reply.place && <details className="text-xs text-slate-600"><summary className="cursor-pointer py-2 font-semibold">{text('Place details')}</summary><p>{entry.reply.place.address || [entry.reply.place.destination,entry.reply.place.country].filter(Boolean).join(', ')}</p><p>{placeCategory(entry.reply.place.category)}</p>{entry.reply.place.description && <p className="mt-2">{entry.reply.place.description}</p>}{entry.reply.place.website && <a href={entry.reply.place.website} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block underline">{text('Place website')}</a>}<p className="mt-2">{entry.reply.place.provider==='geoapify' ? '© OpenStreetMap contributors · Geoapify' : text('Details saved in your itinerary')}</p></details>}
        {entry.reply.sources.length>0 && <div className="border-t border-slate-100 pt-2 text-xs text-slate-600"><p className="font-semibold">{text('Sources')}</p>{entry.reply.sources.map(source=><p key={source.url} className="mt-1"><a href={source.url} target="_blank" rel="noopener noreferrer" className="underline">{source.title}</a> · {source.license}</p>)}</div>}
      </article></div>)}
      {question && !changed && <p className="ml-8 rounded-2xl bg-sky-100 p-3 text-sm">{question}</p>}
      {guide.isPending && <p role="status" className="text-sm text-slate-600">{text('Finding sources and preparing your guide…')}</p>}
      {reply?.kind==='arrival_choices' && <div className="space-y-2 rounded-xl bg-white p-3"><p className="text-sm">{reply.message}</p>{reply.choices.map(choice=><Button key={choice.id} type="button" disabled={busy} onClick={()=>action.mutate({action:'arrive',itemId:choice.id})}>{text('Confirm arrival:')} {choice.name}</Button>)}</div>}
      {reply?.kind==='explanation' && reply.item_id===guideStop?.id && (!changed || Boolean(selectedStopId)) && <div className="flex flex-wrap gap-2">{speechSupported && <><Button size={controlsContainer ? "sm" : "default"} type="button" onClick={listen} disabled={speaking}>{text('Listen')}</Button>{speaking && <><Button size={controlsContainer ? "sm" : "default"} type="button" variant="outline" onClick={()=>{if(paused)window.speechSynthesis.resume();else window.speechSynthesis.pause();setPaused(!paused)}}>{text(paused ? 'Resume audio' : 'Pause audio')}</Button><Button size={controlsContainer ? "sm" : "default"} type="button" variant="ghost" onClick={()=>{window.speechSynthesis.cancel();setSpeaking(false);setPaused(false)}}>{text('Stop audio')}</Button></>}</>}{!speechSupported && <p className="text-xs text-slate-600">{text('Audio is unavailable in this browser. You can read the guide above.')}</p>}{reply.grounded && <Button size={controlsContainer ? "sm" : "default"} type="button" variant="outline" disabled={busy} onClick={()=>{setQuestion('Give me a deeper explanation of this place using the sources.');guide.mutate('Give me a deeper explanation of this place using the sources.')}}>{text('Deeper story')}</Button>}{reply.grounded && <Button size={controlsContainer ? "sm" : "default"} type="button" variant="outline" disabled={busy} onClick={()=>{setQuestion('Why was this place built or established? If the sources do not say, tell me that.');guide.mutate('Why was this place built or established? If the sources do not say, tell me that.')}}>{text('Why was it built?')}</Button>}{reply.grounded && <Button size={controlsContainer ? "sm" : "default"} type="button" variant="outline" disabled={busy} onClick={()=>{setQuestion('Why does this place matter? Use only the sources.');guide.mutate('Why does this place matter? Use only the sources.')}}>{text('Why does it matter?')}</Button>}<Button size={controlsContainer ? "sm" : "default"} type="button" variant="outline" disabled={busy} onClick={()=>{setQuestion('Tell me more about this place.');guide.mutate('Tell me more about this place.')}}>{text('Tell me more')}</Button></div>}
      {speechStatus && <p role="status" className="text-xs text-slate-600">{speechStatus}</p>}
      {guide.isError && <p role="alert" className="text-sm text-red-700">{guide.error.message}</p>}
    </div>
  </>
})
