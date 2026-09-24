import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { AssistantReply } from '../components/AssistantReply'
import { TripBrief, type TripBriefValue } from '../components/TripBrief'
import { TripDestinationPreview, type VerifiedTripPreview } from '../components/TripDestinationPreview'
import { TripPlaceDiscovery, type DiscoveryPlace } from '../components/TripPlaceDiscovery'
import { NewTripDayPreview, type DayPlanPreview } from '../components/NewTripDayPreview'
import { NewTripConfirmation } from '../components/NewTripConfirmation'
import { TripItineraryEditor, validateEditableTripPlans } from '../components/TripItineraryEditor'
import { ProposalRecovery } from '../components/ProposalRecovery'
import { SavedDayRevision } from '../components/SavedDayRevision'
import { FixedCommitmentResolver, resolvedFixedStops, type FixedChoice } from '../components/FixedCommitmentResolver'
import { forgetProposal, rememberProposal } from '../services/proposal-recovery'
import { authenticatedRequest } from '../services/authenticated-api'
import { listAllTrips, tripRequest, type Trip } from '../services/trips'
import type { MapPlace, MapRoute } from '../components/MapboxMap'

const MapboxMap = lazy(() => import('../components/MapboxMap').then(module => ({ default: module.MapboxMap })))

type Message = { role: 'user' | 'assistant'; content: string }
type Stop = { id: string; title: string; start_time: string | null; duration_minutes: number | null; place_latitude: number | null; place_longitude: number | null; is_fixed?: boolean }
type Day = { id: string; date: string; day_number: number; items: Stop[] }
type Proposal = { id: string; trip_id?: string; expires_at: string; items: { day_id?: string; favorite_id: string; name: string; address: string | null; latitude: number | null; longitude: number | null; start_time: string; duration_minutes: number }[] }
type Route = { geometry: MapRoute; distanceMeters: number; durationSeconds: number }
type SavedPlace = { external_place_id: string; name: string; latitude: number; longitude: number; category: string | null; address: string | null }
function nearPreview(place: SavedPlace, destination: VerifiedTripPreview['destination']) {
  const rad = Math.PI / 180
  const a = Math.sin((place.latitude - destination.latitude) * rad / 2) ** 2 + Math.cos(place.latitude * rad) * Math.cos(destination.latitude * rad) * Math.sin((place.longitude - destination.longitude) * rad / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) <= 25
}
const suggestions = ['What should I see today?', 'Suggest a relaxed afternoon', 'What local food should I try?']

export function AiGuidePage({ session }: { session: Session }) {
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [tripId, setTripId] = useState(() => searchParams.get('trip') ?? '')
  const [dayId, setDayId] = useState(() => searchParams.get('day') ?? '')
  const [preferences, setPreferences] = useState('')
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [clockNow, setClockNow] = useState(Date.now())
  const [draft, setDraft] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [view, setView] = useState<'guide' | 'plan' | 'map'>('guide')
  const [selectedMapId, setSelectedMapId] = useState<string | null>(null)
  const [savedNotice, setSavedNotice] = useState('')
  const [tripBrief, setTripBrief] = useState<TripBriefValue | null>(null)
  const [briefQuestions, setBriefQuestions] = useState<string[]>([])
  const [briefTurns, setBriefTurns] = useState<{ question: string; answer: string }[]>([])
  const [verifiedPreview, setVerifiedPreview] = useState<VerifiedTripPreview | null>(null)
  const [discoveryOptions, setDiscoveryOptions] = useState<DiscoveryPlace[]>([])
  const [aiPlaces, setAiPlaces] = useState<DiscoveryPlace[]>([])
  const [aiPlaceOffset, setAiPlaceOffset] = useState(0)
  const [includedPlaces, setIncludedPlaces] = useState<DiscoveryPlace[]>([])
  const [newDayPreview, setNewDayPreview] = useState<DayPlanPreview | null>(null)
  const [dayPlans, setDayPlans] = useState<DayPlanPreview[]>([])
  const [fixedChoices, setFixedChoices] = useState<FixedChoice[]>([])
  function changeDayPlans(plans: DayPlanPreview[]) { forgetProposal(session.user.id, 'new-trip'); setDayPlans(plans) }
  function clearDiscovery() { forgetProposal(session.user.id, 'new-trip'); setVerifiedPreview(null); setDiscoveryOptions([]); setAiPlaces([]); setAiPlaceOffset(0); setIncludedPlaces([]); setNewDayPreview(null); setDayPlans([]); setFixedChoices([]); setSelectedMapId(null) }
  const trips = useQuery({
    queryKey: ['trips', session.user.id, 'all'],
    queryFn: () => listAllTrips(session),
  })
  const selectedTrip = trips.data?.find(trip => trip.id === tripId)
  const savedPlaces = useQuery({ queryKey: ['favorites', session.user.id, 'planning'], queryFn: () => authenticatedRequest<{ favorites: SavedPlace[] }>(session, '/api/favorites?page=1'), enabled: Boolean(!tripId && verifiedPreview) })
  const itinerary = useQuery({
    queryKey: ['itinerary', session.user.id, tripId],
    queryFn: () => tripRequest<{ days: Day[]; trip: Trip }>(session, `/api/trips/${tripId}/itinerary`),
    enabled: Boolean(tripId),
  })
  const currentDay = itinerary.data?.days.find(day => day.id === dayId)
  const selectedDayPlan = dayPlans.find(plan => plan.day_date === (tripBrief?.selected_day ?? verifiedPreview?.days[0]?.date))
  const fixedStops = tripBrief ? resolvedFixedStops(tripBrief, includedPlaces, fixedChoices) : []
  const fixedPlansReady = fixedStops !== null && fixedStops.every(fixed => dayPlans.some(plan => plan.day_date === fixed.day_date && plan.items.some(item => item.place_id === fixed.place_id && item.start_time === fixed.start_time && item.duration_minutes === fixed.duration_minutes && item.is_fixed)))
  const currentPreviewRoute = selectedDayPlan?.route ?? newDayPreview?.route
  const mappedStops = currentDay?.items.filter(stop => stop.place_latitude !== null && stop.place_longitude !== null) ?? []
  const mapPlaces: MapPlace[] = [
    ...mappedStops.map(stop => ({ id: stop.id, name: stop.title, latitude: stop.place_latitude!, longitude: stop.place_longitude! })),
    ...(proposal?.items ?? []).filter(stop => stop.latitude !== null && stop.longitude !== null).map(stop => ({ id: stop.favorite_id, name: stop.name, latitude: stop.latitude!, longitude: stop.longitude! })),
    ...(!tripId ? [...(selectedDayPlan?.items ?? []), ...includedPlaces.filter(place => !dayPlans.some(plan => plan.items.some(item => item.place_id === place.id))), ...discoveryOptions.filter(place => !includedPlaces.some(item => item.id === place.id))].map(place => ({ id: 'place_id' in place ? place.place_id : place.id, name: place.name, latitude: place.latitude, longitude: place.longitude })) : []),
  ]
  const availableAiPlaces = aiPlaces.filter(place => !includedPlaces.some(item => item.id === place.id))
  const walking = useQuery({
    queryKey: ['walking-route', session.user.id, tripId, dayId, itinerary.data?.trip?.revision],
    queryFn: ({ signal }) => authenticatedRequest<{ route: Route | null }>(session, `/api/trips/${tripId}/days/${dayId}/route`, { signal }),
    enabled: Boolean(tripId && dayId && mappedStops.length >= 2), retry: false,
  })
  const generate = useMutation({
    mutationFn: () => authenticatedRequest<{ proposal: Proposal }>(session, '/api/ai/itinerary/proposals', {
      method: 'POST', body: JSON.stringify({ trip_id: tripId, day_id: dayId, preferences }),
    }),
    onSuccess: result => { setProposal(result.proposal); rememberProposal(session.user.id, { id: result.proposal.id, kind: 'itinerary', tripId, dayId }); setSavedNotice(''); setView('plan') },
  })
  const apply = useMutation({
    mutationFn: (id: string) => authenticatedRequest(session, `/api/ai/itinerary/proposals/${id}/apply`, { method: 'POST' }),
    onSuccess: async () => {
      setProposal(null)
      forgetProposal(session.user.id, 'itinerary')
      setSavedNotice('The proposed stops were added to your trip.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }),
        queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }),
      ])
    },
  })
  const checkProposal = useMutation({
    mutationFn: (id: string) => authenticatedRequest<{ proposal: { status: 'pending' | 'applied'; expires_at: string } }>(session, `/api/ai/itinerary/proposals/${id}`),
    onSuccess: async result => {
      if (result.proposal.status !== 'applied') return
      setProposal(null)
      forgetProposal(session.user.id, 'itinerary')
      setSavedNotice('The proposed stops were added to your trip.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }),
        queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }),
      ])
    },
  })
  const markFixed = useMutation({
    mutationFn: (stop: Stop) => authenticatedRequest(session, `/api/trip-items/${stop.id}/fixed`, { method: 'PUT', body: JSON.stringify({ is_fixed: !stop.is_fixed, expected_revision: itinerary.data!.trip.revision }) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }) },
  })
  useEffect(() => {
    if (!proposal) return
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [proposal])
  const proposalExpired = Boolean(proposal && Date.parse(proposal.expires_at) <= clockNow)
  const chat = useMutation({
    mutationFn: (message: string) => authenticatedRequest<{ reply: string; places?: DiscoveryPlace[]; destination_id?: string; proposal?: Proposal }>(session, '/api/ai/chat', {
      method: 'POST', body: JSON.stringify({
        message, ...(tripId ? { trip_id: tripId, ...(dayId ? { day_id: dayId } : {}) } : {}),
        ...(!tripId && verifiedPreview ? { destination_selection: {
          destination_id: verifiedPreview.destination.id, destination_name: verifiedPreview.destination.name,
          destination_country: verifiedPreview.destination.country, start_date: verifiedPreview.days[0].date,
          end_date: verifiedPreview.days[verifiedPreview.days.length - 1].date,
        } } : {}),
        history: messages.slice(-4).map(item => ({ role: item.role, content: item.content.slice(0, 800) })),
      }),
    }),
    onSuccess: (result, message) => {
      setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: result.reply }])
      if (result.destination_id && result.destination_id === verifiedPreview?.destination.id && result.places?.length) {
        setAiPlaces(result.places)
        setAiPlaceOffset(0)
        setDiscoveryOptions(result.places)
      }
      if (result.proposal?.trip_id === tripId && result.proposal.items[0]?.day_id === dayId) {
        setProposal(result.proposal)
        rememberProposal(session.user.id, { id: result.proposal.id, kind: 'itinerary', tripId, dayId })
        setSavedNotice('')
        setView('plan')
      }
      setDraft('')
    },
  })
  function updateBrief(value: TripBriefValue) {
    if (!tripBrief || value.destination !== tripBrief.destination || value.start_date !== tripBrief.start_date || value.end_date !== tripBrief.end_date) clearDiscovery()
    else setNewDayPreview(null)
    if (tripBrief && JSON.stringify(value.commitments) !== JSON.stringify(tripBrief.commitments)) { setFixedChoices([]); changeDayPlans([]) }
    if (value.selected_day !== tripBrief?.selected_day) setSelectedMapId(null)
    setTripBrief(value)
    setBriefQuestions([])
  }
  function focusNewTripPlace(id: string) {
    const plannedDay = dayPlans.find(plan => plan.items.some(item => item.place_id === id))?.day_date
    if (plannedDay && tripBrief && plannedDay !== tripBrief.selected_day) updateBrief({ ...tripBrief, selected_day: plannedDay })
    setSelectedMapId(id)
    setView('map')
  }
  const extractBrief = useMutation({
    mutationFn: (message: string) => authenticatedRequest<{ context: TripBriefValue; questions: string[] }>(session, '/api/ai/planning-context', {
      method: 'POST', body: JSON.stringify({ message, ...(tripBrief ? { context: tripBrief } : {}) }),
    }),
    onSuccess: (result, message) => {
      const next = { ...result.context, selected_day: result.context.selected_day ?? null }
      if (!tripBrief || next.destination !== tripBrief.destination || next.start_date !== tripBrief.start_date || next.end_date !== tripBrief.end_date) clearDiscovery()
      else setNewDayPreview(null)
      if (tripBrief && JSON.stringify(next.commitments) !== JSON.stringify(tripBrief.commitments)) { setFixedChoices([]); changeDayPlans([]) }
      setTripBrief(next)
      setBriefTurns(previous => [...previous, { question: tripBrief ? briefQuestions[0] ?? 'Brief update' : 'Trip description', answer: message }].slice(-6))
      setBriefQuestions(result.questions)
      setDraft('')
      setView('plan')
    },
  })
  const linkedTrip = searchParams.get('trip') ?? ''
  const linkedDay = searchParams.get('day') ?? ''
  useEffect(() => {
    if (linkedTrip !== tripId) {
      setTripId(linkedTrip)
      setDayId(linkedDay)
      setProposal(null)
      setTripBrief(null)
      setBriefQuestions([])
      setBriefTurns([])
      setSavedNotice('')
      setMessages([])
      setDraft('')
      clearDiscovery()
      chat.reset(); generate.reset(); apply.reset(); extractBrief.reset()
    } else if (linkedDay !== dayId) {
      setDayId(linkedDay)
      setProposal(null)
      setSelectedMapId(null)
      setSavedNotice('')
      generate.reset(); apply.reset()
    }
  // URL navigation is the authoritative trip/day selection; other state changes should not reset it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedTrip, linkedDay])
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = draft.trim()
    if (!message || chat.isPending) return
    chat.mutate(message)
  }

  return <div className="mx-auto max-w-[1500px] space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Your travel guide</h1><p className="mt-2 text-slate-600">Ideas grounded in your trip.</p></div><span className="rounded-full border border-teal-200 bg-white px-3 py-1 text-xs font-medium text-teal-800">Review every change</span></header>
    <ProposalRecovery session={session} onSaved={() => void Promise.all([queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }), queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id] })])} />
    <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 sm:p-4" aria-label="Planning context">
      <label className="block min-w-0 text-sm font-semibold text-slate-800">Trip context
        <select aria-label="Trip context" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3 font-normal" value={tripId} disabled={chat.isPending || generate.isPending || apply.isPending || extractBrief.isPending} onChange={event => setSearchParams(event.target.value ? { trip: event.target.value } : {})}>
          <option value="">New trip or general questions</option>
          {trips.data?.map(trip => <option key={trip.id} value={trip.id}>{trip.title} · {trip.destination_name}</option>)}
        </select>
      </label>
      {tripId ? <label className="block min-w-0 text-sm font-semibold text-slate-800">Trip day
        <select aria-label="Trip day" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3 font-normal" value={dayId} onChange={event => setSearchParams(event.target.value ? { trip: tripId, day: event.target.value } : { trip: tripId })} disabled={generate.isPending || apply.isPending}>
          <option value="">Choose a day</option>
          {itinerary.data?.days.map(day => <option key={day.id} value={day.id}>Day {day.day_number} · {day.date}</option>)}
        </select>
      </label> : <div className="self-center text-sm text-slate-600">{verifiedPreview ? `${verifiedPreview.destination.name} · ${tripBrief?.selected_day ?? 'Choose a day in Plan'} · unsaved preview` : 'Describe a new trip in Guide, then review it in Plan.'}</div>}
      {trips.isPending && <p role="status" className="text-sm text-slate-600">Loading your trips…</p>}
      {trips.isError && <p role="alert" className="text-sm text-red-700">Trips could not load. General questions still work.</p>}
    </div>
    <div className="grid grid-cols-3 gap-2 lg:hidden" role="group" aria-label="Planning views">{(['guide', 'plan', 'map'] as const).map(value => <Button key={value} type="button" variant={view === value ? 'secondary' : 'outline'} aria-pressed={view === value} onClick={() => setView(value)} className="capitalize">{value}</Button>)}</div>
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(19rem,0.85fr)]">
      <section className={`${view === 'guide' ? 'block' : 'hidden lg:block'} min-w-0 space-y-4`} aria-label="AI Guide conversation">
        <div className="min-h-[360px] space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" aria-live="polite">
          {messages.length === 0 && <div className="rounded-xl bg-sky-50 p-5 text-slate-700"><h2 className="font-bold text-slate-950">What would you like to explore?</h2><p className="mt-2 text-sm">Choose a trip for destination context, or ask a general travel question. This conversation stays in this tab.</p></div>}
          {messages.map((item, index) => <div key={index} className={`max-w-[90%] whitespace-pre-wrap rounded-2xl p-4 text-sm leading-relaxed sm:max-w-[80%] ${item.role === 'user' ? 'ml-auto bg-sky-100 text-slate-900' : 'bg-slate-50 text-slate-800'}`}><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-teal-800">{item.role === 'user' ? 'You' : 'AI Guide'}</span>{item.role === 'assistant' ? <AssistantReply content={item.content} /> : item.content}</div>)}
          {aiPlaces.length > 0 && verifiedPreview && !tripId && <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50 p-3"><h2 className="font-semibold text-slate-950">Verified places near {verifiedPreview.destination.name}</h2>{availableAiPlaces.slice(aiPlaceOffset, aiPlaceOffset + 4).map(place => <article key={place.id} className="rounded-lg bg-white p-3 text-sm"><p className="font-semibold">{place.name}</p><p className="text-slate-600">{place.address ?? 'Address unavailable'}</p><p className="text-xs text-slate-500">{place.attribution}</p><div className="mt-2 flex flex-wrap gap-2"><Button type="button" size="sm" variant={includedPlaces.some(item => item.id === place.id) ? 'secondary' : 'default'} disabled={includedPlaces.some(item => item.id === place.id)} onClick={() => { setNewDayPreview(null); setAiPlaceOffset(0); setIncludedPlaces(previous => [...previous, place]); setView('plan') }}>{includedPlaces.some(item => item.id === place.id) ? 'Included' : 'Include in preview'}</Button><Button type="button" size="sm" variant="outline" onClick={() => focusNewTripPlace(place.id)}>View on map</Button></div></article>)}{availableAiPlaces.length > 4 && <Button type="button" size="sm" variant="outline" onClick={() => setAiPlaceOffset(current => current + 4 >= availableAiPlaces.length ? 0 : current + 4)}>Show another</Button>}</div>}
          {chat.isPending && <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">AI Guide is thinking…</p>}
          {chat.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{chat.error.message} Your question is still in the box so you can try again.</p>}
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Suggested questions">{suggestions.map(suggestion => <Button key={suggestion} type="button" variant="outline" disabled={chat.isPending} onClick={() => setDraft(suggestion)}>{suggestion}</Button>)}</div>
        <form onSubmit={send} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row"><label className="sr-only" htmlFor="ai-guide-message">Ask AI Guide</label><textarea id="ai-guide-message" className="min-h-20 min-w-0 flex-1 resize-y rounded-md border border-slate-200 p-3 text-sm sm:min-h-12" placeholder="Ask about your trip…" value={draft} onChange={event => setDraft(event.target.value)} maxLength={2000} disabled={chat.isPending} required /><Button className="bg-[#075b60] text-white hover:bg-[#074a4f]" disabled={chat.isPending || !draft.trim()}>Send</Button></form>
        {!tripId && <div className="rounded-xl border border-teal-200 bg-teal-50 p-4"><h2 className="font-bold text-slate-950">{tripBrief ? 'Refine your trip brief' : 'Starting a new trip?'}</h2><p className="mt-1 text-sm text-slate-700">{tripBrief ? 'Answer the next question in the message box, then update the brief. You can also correct its fields in Plan.' : 'Describe where and when you are going, what interests you, and any fixed plans in the message box above.'}</p>{briefTurns.length > 0 && <ol className="mt-3 space-y-2 text-sm" aria-label="Trip brief conversation">{briefTurns.map((turn, index) => <li key={index} className="rounded-lg bg-white p-2"><span className="block font-semibold text-slate-800">{turn.question}</span><span className="block text-slate-700">{turn.answer}</span></li>)}</ol>}{briefQuestions.length > 0 && <p className="mt-2 text-sm font-medium text-teal-950" role="status">Next question: {briefQuestions[0]}</p>}<Button type="button" variant="outline" className="mt-3" disabled={!draft.trim() || chat.isPending || extractBrief.isPending} onClick={() => extractBrief.mutate(draft.trim())}>{extractBrief.isPending ? 'Preparing brief…' : tripBrief ? 'Update trip brief' : 'Preview trip brief'}</Button>{extractBrief.isError && <p role="alert" className="mt-2 text-sm text-red-700">{extractBrief.error.message} Your description is still available to retry.</p>}</div>}
      </section>
      <div className="min-w-0 space-y-4">
        <section className={`${view === 'plan' ? 'block' : 'hidden lg:block'} rounded-2xl border border-slate-200 bg-white p-5 shadow-sm`} aria-label="Current day and proposed plan">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-slate-950">{currentDay ? `Day ${currentDay.day_number} · ${currentDay.date}` : 'Your trip plan'}</h2>{selectedTrip && <Link to={`/trips/${selectedTrip.id}${currentDay ? `?day=${currentDay.id}` : ''}`} className="text-sm font-semibold text-teal-800 underline">Open trip</Link>}</div>
          {selectedTrip ? <p className="mt-1 text-sm text-slate-600">{selectedTrip.destination_name} · {selectedTrip.start_date}–{selectedTrip.end_date}</p> : <p className="mt-2 text-sm text-slate-600">Choose a saved trip above or describe a new one in Guide. General questions still work.</p>}
          {!tripId && tripBrief && <>
            <TripBrief value={tripBrief} onChange={updateBrief} onDiscard={() => { clearDiscovery(); setTripBrief(null); setBriefQuestions([]); setBriefTurns([]) }} />
            <TripDestinationPreview key={`${tripBrief.destination}|${tripBrief.start_date}|${tripBrief.end_date}`} session={session} name={tripBrief.destination} start={tripBrief.start_date} end={tripBrief.end_date} onVerified={value => { clearDiscovery(); setVerifiedPreview(value) }} />
            {verifiedPreview && <TripPlaceDiscovery key={verifiedPreview.destination.id} session={session} preview={verifiedPreview} included={includedPlaces} onInclude={place => { setNewDayPreview(null); setIncludedPlaces(previous => previous.some(item => item.id === place.id) ? previous : [...previous, place]) }} onView={place => focusNewTripPlace(place.id)} onOptions={setDiscoveryOptions} />}
            {verifiedPreview && <FixedCommitmentResolver brief={tripBrief} places={includedPlaces} choices={fixedChoices} onChange={choices => { setFixedChoices(choices); setNewDayPreview(null); changeDayPlans([]) }} />}
            {verifiedPreview && savedPlaces.data?.favorites.some(place => nearPreview(place, verifiedPreview.destination) && !includedPlaces.some(item => item.id === place.external_place_id)) && <div className="mt-4 rounded-xl border border-slate-200 p-4"><h3 className="font-semibold text-slate-900">Optional saved places nearby</h3><div className="mt-2 flex flex-wrap gap-2">{savedPlaces.data.favorites.filter(place => nearPreview(place, verifiedPreview.destination) && !includedPlaces.some(item => item.id === place.external_place_id)).slice(0, 8).map(place => <Button key={place.external_place_id} type="button" variant="outline" size="sm" onClick={() => { setNewDayPreview(null); setIncludedPlaces(previous => [...previous, { id: place.external_place_id, name: place.name, latitude: place.latitude, longitude: place.longitude, category: place.category ?? '', address: place.address, provider: 'Geoapify', attribution: '© OpenStreetMap contributors · Geoapify' }]) }}>Include {place.name}</Button>)}</div></div>}
            {includedPlaces.length > 0 && <div className="mt-4 rounded-xl border border-slate-200 p-4"><h3 className="font-semibold text-slate-900">Places in your preview</h3><ul className="mt-2 space-y-2">{includedPlaces.map(place => <li key={place.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg p-2 text-sm ${selectedMapId === place.id ? 'bg-sky-50 ring-1 ring-sky-300' : ''}`}><span>{place.name}</span><span className="flex flex-wrap gap-1"><Button type="button" size="sm" variant="outline" onClick={() => focusNewTripPlace(place.id)}>View on map</Button><Button type="button" size="sm" variant="ghost" onClick={() => { setNewDayPreview(null); setIncludedPlaces(previous => previous.filter(item => item.id !== place.id)); changeDayPlans(dayPlans.map(plan => ({ ...plan, items: plan.items.filter(item => item.place_id !== place.id) })).filter(plan => plan.items.length)) }}>Remove</Button></span></li>)}</ul><p className="mt-3 text-xs text-slate-600">These choices are only in this tab. Nothing is saved until the full plan and confirmation flow is ready.</p></div>}
            {verifiedPreview && includedPlaces.some(place => !dayPlans.some(plan => plan.items.some(item => item.place_id === place.id))) && <NewTripDayPreview session={session} trip={verifiedPreview} places={includedPlaces.filter(place => !dayPlans.some(plan => plan.items.some(item => item.place_id === place.id)))} selectedDate={tripBrief.selected_day} onSelectDate={date => updateBrief({ ...tripBrief, selected_day: date })} fixedStops={(fixedStops ?? []).filter(item => item.day_date === (tripBrief.selected_day ?? verifiedPreview.days[0].date))} blocked={fixedStops === null} value={newDayPreview} onChange={setNewDayPreview} />}
            {newDayPreview && <Button type="button" className="mt-3" onClick={() => { changeDayPlans([...dayPlans.filter(plan => plan.day_date !== newDayPreview.day_date), newDayPreview].sort((a, b) => a.day_date.localeCompare(b.day_date))); setNewDayPreview(null) }}>Add this day to trip preview</Button>}
            {verifiedPreview && dayPlans.length > 0 && <TripItineraryEditor trip={verifiedPreview} plans={dayPlans} onChange={changeDayPlans} />}
            {verifiedPreview && dayPlans.length > 0 && !fixedPlansReady && <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Resolve and schedule every fixed plan at its reported place and time before final review.</p>}
            {verifiedPreview && dayPlans.length > 0 && fixedPlansReady && !validateEditableTripPlans(dayPlans, verifiedPreview) && <NewTripConfirmation key={`${verifiedPreview.destination.id}:${JSON.stringify(dayPlans.map(plan => ({ date: plan.day_date, items: plan.items.map(item => [item.place_id, item.start_time, item.duration_minutes, item.is_fixed]) })))}`} session={session} trip={verifiedPreview} dayPlans={dayPlans} onSaved={() => void queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] })} />}
          </>}
          {tripId && <>
            {itinerary.isPending && <p role="status" className="mt-2 text-sm text-slate-600">Loading trip days…</p>}{itinerary.isError && <p role="alert" className="mt-2 text-sm text-red-700">Trip days could not load. <Button variant="outline" size="sm" onClick={() => void itinerary.refetch()}>Try again</Button></p>}
            {currentDay?.items.length ? <ol className="mt-4 space-y-2">{currentDay.items.map((stop, index) => <li key={stop.id} className={`flex gap-3 rounded-xl p-3 ${selectedMapId === stop.id ? 'bg-sky-50 ring-1 ring-sky-300' : 'bg-slate-50'}`}><span className="grid size-7 shrink-0 place-items-center rounded-full bg-teal-700 text-xs font-bold text-white">{index + 1}</span><div className="min-w-0 flex-1"><p className="font-semibold text-slate-900">{stop.title}{stop.is_fixed ? ' · user-reported fixed plan' : ''}</p><p className="text-sm text-slate-600">{stop.start_time?.slice(0, 5) ?? 'Time not set'}{stop.duration_minutes ? ` · ${stop.duration_minutes} min` : ''}</p><div className="mt-2 flex flex-wrap gap-2">{stop.place_latitude !== null && stop.place_longitude !== null && <Button type="button" size="sm" variant="outline" onClick={() => { setSelectedMapId(stop.id); setView('map') }}>View {stop.title} on map</Button>}<Button type="button" size="sm" variant="outline" disabled={markFixed.isPending || !stop.start_time || !stop.duration_minutes} onClick={() => { if (stop.is_fixed && !window.confirm(`Remove the fixed-plan label from ${stop.title}? This does not change a booking.`)) return; markFixed.mutate(stop) }}>{stop.is_fixed ? 'Make flexible' : 'Mark as fixed plan'}</Button></div></div></li>)}</ol> : currentDay ? <p className="mt-3 rounded-xl bg-sky-50 p-4 text-sm text-slate-700">No stops on this day yet.</p> : itinerary.data?.days.length === 0 ? <p className="mt-3 text-sm text-slate-600">Add a day in My Trips to start planning.</p> : null}
            {markFixed.isError && <p role="alert" className="mt-2 text-sm text-red-700">{markFixed.error.message} The fixed-plan label was not changed.</p>}
            {currentDay?.items.length ? <SavedDayRevision key={`${tripId}:${dayId}`} session={session} tripId={tripId} dayId={dayId} fixedStops={currentDay.items.filter(item => item.is_fixed).map(item => item.title)} onApplied={() => { setSavedNotice('The reviewed day changes were saved.'); void Promise.all([queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }), queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] })]) }} /> : null}
            <div className="mt-5 border-t border-slate-100 pt-4"><h3 className="font-bold text-slate-900">Suggest stops for this day</h3><p className="mt-1 text-xs text-slate-600">This first version chooses from your saved places. Direct place discovery is next.</p><label className="mt-3 block text-sm font-medium text-slate-800">Preferences (optional)<textarea aria-label="Planning preferences" className="mt-1 min-h-20 w-full rounded-md border border-slate-200 p-3" maxLength={500} value={preferences} onChange={event => { setPreferences(event.target.value); setProposal(null) }} placeholder="A relaxed morning with art and lunch" disabled={generate.isPending || apply.isPending} /></label><Button type="button" className="mt-3 bg-[#075b60] text-white hover:bg-[#074a4f]" disabled={!dayId || generate.isPending || apply.isPending} onClick={() => { setProposal(null); generate.mutate() }}>{generate.isPending ? 'Preparing options…' : 'Suggest a day plan'}</Button>{generate.isError && <p role="alert" className="mt-2 text-sm text-red-700">{generate.error.message}</p>}</div>
          </>}
          {savedNotice && <p role="status" className="mt-4 rounded-lg bg-teal-50 p-3 text-sm text-teal-900">{savedNotice}</p>}
          {proposal && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-slate-950">Proposed change</h3><span className="rounded-full bg-white px-2 py-1 text-xs font-medium text-amber-900">Preview · not applied</span></div><p className="mt-1 text-xs text-slate-600">Available until {new Date(proposal.expires_at).toLocaleTimeString()}. Check opening hours before visiting.</p>{proposalExpired && <p role="status" className="mt-2 text-sm text-amber-900">This preview expired. Generate a fresh proposal before confirming.</p>}<ol className="mt-3 space-y-2">{proposal.items.map(stop => <li key={stop.favorite_id} className="rounded-lg bg-white p-3 text-sm"><p className="font-semibold text-slate-900">{stop.start_time} · {stop.name}</p><p className="text-slate-600">{stop.duration_minutes} min{stop.address ? ` · ${stop.address}` : ''}</p></li>)}</ol><div className="mt-4 grid gap-2"><Button type="button" disabled={apply.isPending || proposalExpired} onClick={() => apply.mutate(proposal.id)} className="bg-[#075b60] text-white hover:bg-[#074a4f]">{apply.isPending ? 'Adding to trip…' : 'Confirm and add to trip'}</Button><Button type="button" variant="outline" disabled={apply.isPending} onClick={() => { forgetProposal(session.user.id, 'itinerary'); setProposal(null); apply.reset(); checkProposal.reset() }}>Discard preview</Button></div>{apply.isError && <div role="alert" className="mt-2 text-sm text-red-700"><p>{apply.error.message} The result may have been saved; check it before generating a new plan.</p><Button type="button" size="sm" variant="outline" className="mt-2" disabled={checkProposal.isPending} onClick={() => checkProposal.mutate(proposal.id)}>Check save status</Button></div>}{checkProposal.isError && <p role="alert" className="mt-2 text-sm text-red-700">Could not check this proposal. Try again before creating another.</p>}</div>}
        </section>
        <section className={`${view === 'map' ? 'block' : 'hidden lg:block'} overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm`} aria-label="Day map"><div className="p-4"><h2 className="font-bold text-slate-950">{verifiedPreview && !tripId ? 'Destination map' : 'Day map'}</h2><p className="text-sm text-slate-600">{verifiedPreview && !tripId ? currentPreviewRoute ? `${(currentPreviewRoute.distanceMeters / 1000).toFixed(1)} km · ${Math.round(currentPreviewRoute.durationSeconds / 60)} min walking via Mapbox · unsaved preview` : `Browse real places near ${verifiedPreview.destination.name}.` : walking.data?.route ? `${(walking.data.route.distanceMeters / 1000).toFixed(1)} km · ${Math.round(walking.data.route.durationSeconds / 60)} min walking via Mapbox for saved stops` : 'A walking route appears when the day has two mapped stops.'}</p>{proposal && <p className="mt-1 text-xs text-amber-800">Proposed markers are shown for review. The route will be recalculated after confirmation.</p>}</div>{mapPlaces.length ? <div className="h-72 lg:h-[26rem]"><Suspense fallback={<p role="status" className="p-4">Loading map…</p>}><MapboxMap center={verifiedPreview && !tripId ? [verifiedPreview.destination.longitude, verifiedPreview.destination.latitude] : [mapPlaces[0].longitude, mapPlaces[0].latitude]} places={mapPlaces} selectedId={selectedMapId} onSelect={setSelectedMapId} onCenterChange={() => undefined} route={verifiedPreview && !tripId ? currentPreviewRoute?.geometry : walking.data?.route?.geometry} /></Suspense></div> : <div className="grid h-48 place-items-center bg-sky-50 p-5 text-center text-sm text-slate-600">{verifiedPreview && !tripId ? 'Find places in Plan to see them on the map.' : 'Choose a trip day with real places to see them on the map.'}</div>}{walking.isError && <p role="alert" className="p-3 text-sm text-red-700">Walking route unavailable. <Button variant="outline" size="sm" onClick={() => void walking.refetch()}>Try again</Button></p>}<p className="p-3 text-xs text-slate-500">Place data: © OpenStreetMap contributors · Geoapify. Map: © Mapbox.</p></section>
      </div>
    </div>
  </div>
}
