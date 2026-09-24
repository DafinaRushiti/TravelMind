import { lazy, Suspense, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { TripBrief, type TripBriefValue } from '../components/TripBrief'
import { TripDestinationPreview, type VerifiedTripPreview } from '../components/TripDestinationPreview'
import { TripPlaceDiscovery, type DiscoveryPlace } from '../components/TripPlaceDiscovery'
import { NewTripDayPreview, type DayPlanPreview } from '../components/NewTripDayPreview'
import { NewTripConfirmation } from '../components/NewTripConfirmation'
import { authenticatedRequest } from '../services/authenticated-api'
import { tripRequest, type Trip } from '../services/trips'
import type { MapPlace, MapRoute } from '../components/MapboxMap'

const MapboxMap = lazy(() => import('../components/MapboxMap').then(module => ({ default: module.MapboxMap })))

type Message = { role: 'user' | 'assistant'; content: string }
type Stop = { id: string; title: string; start_time: string | null; duration_minutes: number | null; place_latitude: number | null; place_longitude: number | null }
type Day = { id: string; date: string; day_number: number; items: Stop[] }
type Proposal = { id: string; expires_at: string; items: { favorite_id: string; name: string; address: string | null; latitude: number | null; longitude: number | null; start_time: string; duration_minutes: number }[] }
type Route = { geometry: MapRoute; distanceMeters: number; durationSeconds: number }
const suggestions = ['What should I see today?', 'Suggest a relaxed afternoon', 'What local food should I try?']

function Reply({ content }: { content: string }) {
  return <>{content.split(/(\*\*[^*]+\*\*)/g).map((part, index) => part.startsWith('**') && part.endsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : part)}</>
}

export function AiGuidePage({ session }: { session: Session }) {
  const queryClient = useQueryClient()
  const [searchParams] = useSearchParams()
  const [tripId, setTripId] = useState(() => searchParams.get('trip') ?? '')
  const [dayId, setDayId] = useState(() => searchParams.get('day') ?? '')
  const [preferences, setPreferences] = useState('')
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [draft, setDraft] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [view, setView] = useState<'guide' | 'plan' | 'map'>('guide')
  const [selectedMapId, setSelectedMapId] = useState<string | null>(null)
  const [savedNotice, setSavedNotice] = useState('')
  const [tripBrief, setTripBrief] = useState<TripBriefValue | null>(null)
  const [verifiedPreview, setVerifiedPreview] = useState<VerifiedTripPreview | null>(null)
  const [discoveryOptions, setDiscoveryOptions] = useState<DiscoveryPlace[]>([])
  const [includedPlaces, setIncludedPlaces] = useState<DiscoveryPlace[]>([])
  const [newDayPreview, setNewDayPreview] = useState<DayPlanPreview | null>(null)
  function clearDiscovery() { setVerifiedPreview(null); setDiscoveryOptions([]); setIncludedPlaces([]); setNewDayPreview(null); setSelectedMapId(null) }
  const trips = useQuery({
    queryKey: ['trips', session.user.id, 1],
    queryFn: () => tripRequest<{ trips: Trip[] }>(session, '/api/trips?page=1'),
  })
  const selectedTrip = trips.data?.trips.find(trip => trip.id === tripId)
  const itinerary = useQuery({
    queryKey: ['itinerary', session.user.id, tripId],
    queryFn: () => tripRequest<{ days: Day[]; trip: Trip }>(session, `/api/trips/${tripId}/itinerary`),
    enabled: Boolean(tripId),
  })
  const currentDay = itinerary.data?.days.find(day => day.id === dayId)
  const mappedStops = currentDay?.items.filter(stop => stop.place_latitude !== null && stop.place_longitude !== null) ?? []
  const mapPlaces: MapPlace[] = [
    ...mappedStops.map(stop => ({ id: stop.id, name: stop.title, latitude: stop.place_latitude!, longitude: stop.place_longitude! })),
    ...(proposal?.items ?? []).filter(stop => stop.latitude !== null && stop.longitude !== null).map(stop => ({ id: stop.favorite_id, name: stop.name, latitude: stop.latitude!, longitude: stop.longitude! })),
    ...(!tripId ? [...includedPlaces, ...discoveryOptions.filter(place => !includedPlaces.some(item => item.id === place.id))].map(place => ({ id: place.id, name: place.name, latitude: place.latitude, longitude: place.longitude })) : []),
  ]
  const walking = useQuery({
    queryKey: ['walking-route', session.user.id, tripId, dayId, itinerary.data?.trip?.revision],
    queryFn: ({ signal }) => authenticatedRequest<{ route: Route | null }>(session, `/api/trips/${tripId}/days/${dayId}/route`, { signal }),
    enabled: Boolean(tripId && dayId && mappedStops.length >= 2), retry: false,
  })
  const generate = useMutation({
    mutationFn: () => authenticatedRequest<{ proposal: Proposal }>(session, '/api/ai/itinerary/proposals', {
      method: 'POST', body: JSON.stringify({ trip_id: tripId, day_id: dayId, preferences }),
    }),
    onSuccess: result => { setProposal(result.proposal); setSavedNotice(''); setView('plan') },
  })
  const apply = useMutation({
    mutationFn: (id: string) => authenticatedRequest(session, `/api/ai/itinerary/proposals/${id}/apply`, { method: 'POST' }),
    onSuccess: async () => {
      setProposal(null)
      setSavedNotice('The proposed stops were added to your trip.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['itinerary', session.user.id, tripId] }),
        queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }),
      ])
    },
  })
  const chat = useMutation({
    mutationFn: (message: string) => authenticatedRequest<{ reply: string }>(session, '/api/ai/chat', {
      method: 'POST', body: JSON.stringify({
        message, ...(tripId ? { trip_id: tripId } : {}),
        history: messages.slice(-4).map(item => ({ role: item.role, content: item.content.slice(0, 800) })),
      }),
    }),
    onSuccess: (result, message) => {
      setMessages(previous => [...previous, { role: 'user', content: message }, { role: 'assistant', content: result.reply }])
      setDraft('')
    },
  })
  const extractBrief = useMutation({
    mutationFn: (message: string) => authenticatedRequest<{ context: TripBriefValue; questions: string[] }>(session, '/api/ai/planning-context', {
      method: 'POST', body: JSON.stringify({ message }),
    }),
    onSuccess: result => { clearDiscovery(); setTripBrief(result.context); setView('plan') },
  })
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = draft.trim()
    if (!message || chat.isPending) return
    chat.mutate(message)
  }

  return <div className="mx-auto max-w-[1500px] space-y-5">
    <header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Your travel guide</h1><p className="mt-2 text-slate-600">Ideas grounded in your trip.</p></div><span className="rounded-full border border-teal-200 bg-white px-3 py-1 text-xs font-medium text-teal-800">Review every change</span></header>
    <div className="grid grid-cols-3 gap-2 lg:hidden" role="group" aria-label="Planning views">{(['guide', 'plan', 'map'] as const).map(value => <Button key={value} type="button" variant={view === value ? 'secondary' : 'outline'} aria-pressed={view === value} onClick={() => setView(value)} className="capitalize">{value}</Button>)}</div>
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.3fr)_minmax(19rem,0.85fr)]">
      <section className={`${view === 'guide' ? 'block' : 'hidden lg:block'} min-w-0 space-y-4`} aria-label="AI Guide conversation">
        <label className="block rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-800">Trip context
          <select aria-label="Trip context" className="mt-2 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3 font-normal" value={tripId} disabled={chat.isPending || generate.isPending || apply.isPending || extractBrief.isPending} onChange={event => { setTripId(event.target.value); setDayId(''); setProposal(null); setTripBrief(null); clearDiscovery(); setSavedNotice(''); setMessages([]); chat.reset(); generate.reset(); apply.reset(); extractBrief.reset() }}>
            <option value="">General travel questions</option>
            {trips.data?.trips.map(trip => <option key={trip.id} value={trip.id}>{trip.title} · {trip.destination_name}</option>)}
          </select>
          {trips.isPending && <span role="status" className="mt-2 block font-normal text-slate-600">Loading your trips…</span>}
          {trips.isError && <span role="alert" className="mt-2 block font-normal text-red-700">Trips could not load. General questions still work.</span>}
        </label>
        <div className="min-h-[360px] space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" aria-live="polite">
          {messages.length === 0 && <div className="rounded-xl bg-sky-50 p-5 text-slate-700"><h2 className="font-bold text-slate-950">What would you like to explore?</h2><p className="mt-2 text-sm">Choose a trip for destination context, or ask a general travel question. This conversation stays in this tab.</p></div>}
          {messages.map((item, index) => <div key={index} className={`max-w-[90%] whitespace-pre-wrap rounded-2xl p-4 text-sm leading-relaxed sm:max-w-[80%] ${item.role === 'user' ? 'ml-auto bg-sky-100 text-slate-900' : 'bg-slate-50 text-slate-800'}`}><span className="mb-1 block text-xs font-bold uppercase tracking-wide text-teal-800">{item.role === 'user' ? 'You' : 'AI Guide'}</span><Reply content={item.content} /></div>)}
          {chat.isPending && <p role="status" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">AI Guide is thinking…</p>}
          {chat.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">{chat.error.message} Your question is still in the box so you can try again.</p>}
        </div>
        <div className="flex flex-wrap gap-2" aria-label="Suggested questions">{suggestions.map(suggestion => <Button key={suggestion} type="button" variant="outline" disabled={chat.isPending} onClick={() => setDraft(suggestion)}>{suggestion}</Button>)}</div>
        <form onSubmit={send} className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row"><label className="sr-only" htmlFor="ai-guide-message">Ask AI Guide</label><textarea id="ai-guide-message" className="min-h-20 min-w-0 flex-1 resize-y rounded-md border border-slate-200 p-3 text-sm sm:min-h-12" placeholder="Ask about your trip…" value={draft} onChange={event => setDraft(event.target.value)} maxLength={2000} disabled={chat.isPending} required /><Button className="bg-[#075b60] text-white hover:bg-[#074a4f]" disabled={chat.isPending || !draft.trim()}>Send</Button></form>
        {!tripId && <div className="rounded-xl border border-teal-200 bg-teal-50 p-4"><h2 className="font-bold text-slate-950">Starting a new trip?</h2><p className="mt-1 text-sm text-slate-700">Describe where and when you are going, what interests you, and any fixed plans in the message box above.</p><Button type="button" variant="outline" className="mt-3" disabled={!draft.trim() || chat.isPending || extractBrief.isPending} onClick={() => extractBrief.mutate(draft.trim())}>{extractBrief.isPending ? 'Preparing brief…' : 'Preview trip brief'}</Button>{extractBrief.isError && <p role="alert" className="mt-2 text-sm text-red-700">{extractBrief.error.message} Your description is still available to retry.</p>}</div>}
      </section>
      <div className="min-w-0 space-y-4">
        <section className={`${view === 'plan' ? 'block' : 'hidden lg:block'} rounded-2xl border border-slate-200 bg-white p-5 shadow-sm`} aria-label="Current day and proposed plan">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-slate-950">{currentDay ? `Day ${currentDay.day_number} · ${currentDay.date}` : 'Your trip plan'}</h2>{selectedTrip && <Link to={`/trips/${selectedTrip.id}`} className="text-sm font-semibold text-teal-800 underline">Open trip</Link>}</div>
          {selectedTrip ? <p className="mt-1 text-sm text-slate-600">{selectedTrip.destination_name} · {selectedTrip.start_date}–{selectedTrip.end_date}</p> : <p className="mt-2 text-sm text-slate-600">Select a trip in Guide to plan a day. General questions still work.</p>}
          {!tripId && tripBrief && <>
            <TripBrief value={tripBrief} onChange={value => { clearDiscovery(); setTripBrief(value) }} onDiscard={() => { clearDiscovery(); setTripBrief(null) }} />
            <TripDestinationPreview key={`${tripBrief.destination}|${tripBrief.start_date}|${tripBrief.end_date}`} session={session} name={tripBrief.destination} start={tripBrief.start_date} end={tripBrief.end_date} onVerified={value => { clearDiscovery(); setVerifiedPreview(value) }} />
            {verifiedPreview && <TripPlaceDiscovery key={verifiedPreview.destination.id} session={session} preview={verifiedPreview} included={includedPlaces} onInclude={place => { setNewDayPreview(null); setIncludedPlaces(previous => previous.some(item => item.id === place.id) ? previous : [...previous, place]) }} onView={place => { setSelectedMapId(place.id); setView('map') }} onOptions={setDiscoveryOptions} />}
            {includedPlaces.length > 0 && <div className="mt-4 rounded-xl border border-slate-200 p-4"><h3 className="font-semibold text-slate-900">Places in your preview</h3><ul className="mt-2 space-y-2">{includedPlaces.map(place => <li key={place.id} className="flex items-center justify-between gap-2 text-sm"><span>{place.name}</span><Button type="button" size="sm" variant="ghost" onClick={() => { setNewDayPreview(null); setIncludedPlaces(previous => previous.filter(item => item.id !== place.id)) }}>Remove</Button></li>)}</ul><p className="mt-3 text-xs text-slate-600">These choices are only in this tab. Nothing is saved until the full plan and confirmation flow is ready.</p></div>}
            {verifiedPreview && includedPlaces.length > 0 && <NewTripDayPreview session={session} trip={verifiedPreview} places={includedPlaces} value={newDayPreview} onChange={setNewDayPreview} />}
            {verifiedPreview && newDayPreview && <NewTripConfirmation key={`${verifiedPreview.destination.id}:${newDayPreview.day_date}:${newDayPreview.items.map(item => `${item.place_id}-${item.start_time}-${item.duration_minutes}`).join(':')}`} session={session} trip={verifiedPreview} dayPlan={newDayPreview} onSaved={() => void queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] })} />}
          </>}
          {tripId && <>
            <label className="mt-4 block text-sm font-medium text-slate-800">Trip day<select aria-label="Trip day" className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={dayId} onChange={event => { setDayId(event.target.value); setProposal(null); setSavedNotice(''); generate.reset(); apply.reset() }} disabled={generate.isPending || apply.isPending}><option value="">Choose a day</option>{itinerary.data?.days.map(day => <option key={day.id} value={day.id}>Day {day.day_number} · {day.date}</option>)}</select></label>
            {itinerary.isPending && <p role="status" className="mt-2 text-sm text-slate-600">Loading trip days…</p>}{itinerary.isError && <p role="alert" className="mt-2 text-sm text-red-700">Trip days could not load. <Button variant="outline" size="sm" onClick={() => void itinerary.refetch()}>Try again</Button></p>}
            {currentDay?.items.length ? <ol className="mt-4 space-y-2">{currentDay.items.map((stop, index) => <li key={stop.id} className="flex gap-3 rounded-xl bg-slate-50 p-3"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-teal-700 text-xs font-bold text-white">{index + 1}</span><div className="min-w-0"><p className="font-semibold text-slate-900">{stop.title}</p><p className="text-sm text-slate-600">{stop.start_time?.slice(0, 5) ?? 'Time not set'}{stop.duration_minutes ? ` · ${stop.duration_minutes} min` : ''}</p></div></li>)}</ol> : currentDay ? <p className="mt-3 rounded-xl bg-sky-50 p-4 text-sm text-slate-700">No stops on this day yet.</p> : itinerary.data?.days.length === 0 ? <p className="mt-3 text-sm text-slate-600">Add a day in My Trips to start planning.</p> : null}
            <div className="mt-5 border-t border-slate-100 pt-4"><h3 className="font-bold text-slate-900">Suggest stops for this day</h3><p className="mt-1 text-xs text-slate-600">This first version chooses from your saved places. Direct place discovery is next.</p><label className="mt-3 block text-sm font-medium text-slate-800">Preferences (optional)<textarea aria-label="Planning preferences" className="mt-1 min-h-20 w-full rounded-md border border-slate-200 p-3" maxLength={500} value={preferences} onChange={event => { setPreferences(event.target.value); setProposal(null) }} placeholder="A relaxed morning with art and lunch" disabled={generate.isPending || apply.isPending} /></label><Button type="button" className="mt-3 bg-[#075b60] text-white hover:bg-[#074a4f]" disabled={!dayId || generate.isPending || apply.isPending} onClick={() => { setProposal(null); generate.mutate() }}>{generate.isPending ? 'Preparing options…' : 'Suggest a day plan'}</Button>{generate.isError && <p role="alert" className="mt-2 text-sm text-red-700">{generate.error.message}</p>}</div>
          </>}
          {savedNotice && <p role="status" className="mt-4 rounded-lg bg-teal-50 p-3 text-sm text-teal-900">{savedNotice}</p>}
          {proposal && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4"><div className="flex flex-wrap items-center gap-2"><h3 className="font-bold text-slate-950">Proposed change</h3><span className="rounded-full bg-white px-2 py-1 text-xs font-medium text-amber-900">Preview · not applied</span></div><p className="mt-1 text-xs text-slate-600">Available until {new Date(proposal.expires_at).toLocaleTimeString()}. Check opening hours before visiting.</p><ol className="mt-3 space-y-2">{proposal.items.map(stop => <li key={stop.favorite_id} className="rounded-lg bg-white p-3 text-sm"><p className="font-semibold text-slate-900">{stop.start_time} · {stop.name}</p><p className="text-slate-600">{stop.duration_minutes} min{stop.address ? ` · ${stop.address}` : ''}</p></li>)}</ol><div className="mt-4 grid gap-2"><Button type="button" disabled={apply.isPending} onClick={() => apply.mutate(proposal.id)} className="bg-[#075b60] text-white hover:bg-[#074a4f]">{apply.isPending ? 'Adding to trip…' : 'Confirm and add to trip'}</Button><Button type="button" variant="outline" disabled={apply.isPending} onClick={() => { setProposal(null); apply.reset() }}>Cancel preview</Button></div>{apply.isError && <p role="alert" className="mt-2 text-sm text-red-700">{apply.error.message} Review your trip and generate a new plan if needed.</p>}</div>}
        </section>
        <section className={`${view === 'map' ? 'block' : 'hidden lg:block'} overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm`} aria-label="Day map"><div className="p-4"><h2 className="font-bold text-slate-950">{verifiedPreview && !tripId ? 'Destination map' : 'Day map'}</h2><p className="text-sm text-slate-600">{verifiedPreview && !tripId ? newDayPreview?.route ? `${(newDayPreview.route.distanceMeters / 1000).toFixed(1)} km · ${Math.round(newDayPreview.route.durationSeconds / 60)} min walking via Mapbox · unsaved preview` : `Browse real places near ${verifiedPreview.destination.name}.` : walking.data?.route ? `${(walking.data.route.distanceMeters / 1000).toFixed(1)} km · ${Math.round(walking.data.route.durationSeconds / 60)} min walking via Mapbox for saved stops` : 'A walking route appears when the day has two mapped stops.'}</p>{proposal && <p className="mt-1 text-xs text-amber-800">Proposed markers are shown for review. The route will be recalculated after confirmation.</p>}</div>{mapPlaces.length ? <div className="h-72"><Suspense fallback={<p role="status" className="p-4">Loading map…</p>}><MapboxMap center={verifiedPreview && !tripId ? [verifiedPreview.destination.longitude, verifiedPreview.destination.latitude] : [mapPlaces[0].longitude, mapPlaces[0].latitude]} places={mapPlaces} selectedId={selectedMapId} onSelect={setSelectedMapId} onCenterChange={() => undefined} route={verifiedPreview && !tripId ? newDayPreview?.route?.geometry : walking.data?.route?.geometry} visible={view === 'map'} /></Suspense></div> : <div className="grid h-48 place-items-center bg-sky-50 p-5 text-center text-sm text-slate-600">{verifiedPreview && !tripId ? 'Find places in Plan to see them on the map.' : 'Choose a trip day with real places to see them on the map.'}</div>}{walking.isError && <p role="alert" className="p-3 text-sm text-red-700">Walking route unavailable. <Button variant="outline" size="sm" onClick={() => void walking.refetch()}>Try again</Button></p>}<p className="p-3 text-xs text-slate-500">Place data: © OpenStreetMap contributors · Geoapify. Map: © Mapbox.</p></section>
      </div>
    </div>
  </div>
}
