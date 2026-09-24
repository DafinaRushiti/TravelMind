import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { authenticatedRequest } from '../services/authenticated-api'
import { listAllTrips, tripRequest, type Trip } from '../services/trips'
import { chooseDashboardTrip, destinationDate, tripPresentation } from '../services/dashboard-selection'
import { mapboxToken } from '../lib/mapbox-config'
import type { MapPlace, MapRoute } from '../components/MapboxMap'

const MapboxMap = lazy(() => import('../components/MapboxMap').then(module => ({ default: module.MapboxMap })))
interface Stop { id: string; title: string; start_time: string | null; duration_minutes: number | null; place_latitude: number | null; place_longitude: number | null; place_address: string | null }
interface Day { id: string; date: string; day_number: number; items: Stop[] }
interface Itinerary { trip: Trip; days: Day[] }
interface Route { distanceMeters: number; durationSeconds: number; geometry: MapRoute }

export function Dashboard({ session }: { session: Session }) {
  const [selectedId, setSelectedId] = useState('')
  const [selectedMapId, setSelectedMapId] = useState<string | null>(null)
  const now = new Date()
  const trips = useQuery({ queryKey: ['trips', session.user.id, 'all'], queryFn: () => listAllTrips(session), retry: false })
  const trip = trips.data?.find(value => value.id === selectedId) ?? chooseDashboardTrip(trips.data ?? [], now)
  const phase = trip ? tripPresentation(trip, now) : null
  const itinerary = useQuery({
    queryKey: ['itinerary', session.user.id, trip?.id],
    queryFn: () => tripRequest<Itinerary>(session, `/api/trips/${trip!.id}/itinerary`),
    enabled: Boolean(trip), retry: false,
  })
  const today = trip ? destinationDate(trip.destination_timezone, now) : ''
  const day = phase === 'today' ? itinerary.data?.days.find(value => value.date === today) : itinerary.data?.days[0]
  const mapPlaces: MapPlace[] = (day?.items ?? []).filter(stop => stop.place_latitude !== null && stop.place_longitude !== null)
    .map(stop => ({ id: stop.id, name: stop.title, latitude: stop.place_latitude!, longitude: stop.place_longitude! }))
  const route = useQuery({
    queryKey: ['walking-route', session.user.id, trip?.id, day?.id, itinerary.data?.trip.revision],
    queryFn: ({ signal }) => authenticatedRequest<{ route: Route | null }>(session, `/api/trips/${trip!.id}/days/${day!.id}/route`, { signal }),
    enabled: Boolean(trip && day && mapPlaces.length >= 2), retry: false,
  })
  const guideLink = trip ? `/ai-guide?trip=${trip.id}${day ? `&day=${day.id}` : ''}` : '/ai-guide'
  const detailLink = trip ? `/trips/${trip.id}${day ? `?day=${day.id}` : ''}` : '/trips'

  return <div className="mx-auto max-w-[1500px] space-y-5" aria-labelledby="dashboard-heading">
    <section className="rounded-3xl border border-sky-100 bg-gradient-to-r from-sky-100 via-cyan-50 to-white p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.18em] text-teal-800">{phase === 'today' ? 'Your trip today' : phase === 'upcoming' ? 'Coming up' : trip ? 'Continue planning' : 'Your travel workspace'}</span>
          <h1 id="dashboard-heading" className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-5xl">{trip ? trip.destination_name : 'Where to next?'}</h1>
          <p className="mt-2 text-slate-700">{trip ? `${trip.title} · ${trip.start_date} – ${trip.end_date} · ${trip.destination_country ?? trip.destination_timezone}` : 'Describe a trip to AI Guide, or create one in My Trips.'}</p>
        </div>
        {trip && <label className="text-sm font-semibold text-slate-800">Switch trip
          <select aria-label="Switch trip" className="mt-2 block min-h-11 min-w-44 rounded-lg border border-slate-300 bg-white px-3" value={trip.id} onChange={event => { setSelectedId(event.target.value); setSelectedMapId(null) }}>
            {trips.data?.map(value => <option key={value.id} value={value.id}>{value.title} · {value.destination_name}</option>)}
          </select>
        </label>}
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link to={guideLink} className="inline-flex min-h-11 items-center rounded-lg bg-[#075b60] px-4 font-semibold text-white hover:bg-[#074a4f]">{trip ? 'Continue planning' : 'Plan with AI Guide'}</Link>
        <Link to={detailLink} className="inline-flex min-h-11 items-center rounded-lg border border-teal-700 bg-white px-4 font-semibold text-teal-900 hover:bg-teal-50">{trip ? 'View trip' : 'My Trips'}</Link>
      </div>
    </section>
    {trips.isPending ? <p role="status" className="rounded-2xl bg-white p-6">Loading your trips…</p> : trips.isError ?
      <div role="alert" className="rounded-2xl border bg-white p-6 text-red-800">Your trips could not load. <button type="button" className="underline" onClick={() => void trips.refetch()}>Try again</button></div> : !trip ?
      <section className="rounded-2xl border bg-white p-6"><h2 className="text-xl font-bold">No upcoming trip yet</h2><p className="mt-2 text-slate-600">Plan one with AI Guide, or use My Trips to create it manually.</p></section> :
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(18rem,0.8fr)]">
        <div className="min-w-0 space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="plan-heading">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="plan-heading" className="text-xl font-bold text-slate-950">{phase === 'today' ? "Today's plan" : phase === 'upcoming' ? 'First day preview' : 'Trip plan'}</h2><p className="mt-1 text-sm text-slate-600">{day?.date ?? 'No day planned'} · {trip.destination_timezone}</p></div><Link to={detailLink} className="text-sm font-semibold text-teal-800 hover:underline">View full trip →</Link></div>
            {itinerary.isPending ? <p role="status" className="mt-5 text-slate-600">Loading itinerary…</p> : itinerary.isError ? <p role="alert" className="mt-5 text-red-800">Could not load this itinerary. <button type="button" className="underline" onClick={() => void itinerary.refetch()}>Try again</button></p> : !day || day.items.length === 0 ? <div className="mt-5 rounded-xl bg-sky-50 p-5"><p className="font-semibold text-slate-900">{phase === 'today' ? 'Nothing planned for today yet.' : 'No stops for this day yet.'}</p><p className="mt-1 text-sm text-slate-600">Ask AI Guide for ideas or add a place yourself.</p><Link to={guideLink} className="mt-3 inline-block font-semibold text-teal-800 hover:underline">Plan this day →</Link></div> :
              <ol className="mt-5 space-y-3">{day.items.map(stop => <li key={stop.id} className="flex gap-4 rounded-xl border border-slate-100 bg-slate-50 p-4"><time className="w-14 shrink-0 font-semibold text-teal-800">{stop.start_time?.slice(0, 5) ?? '—'}</time><div><strong className="text-slate-950">{stop.title}</strong>{stop.place_address && <p className="text-sm text-slate-600">{stop.place_address}</p>}{stop.duration_minutes && <p className="text-xs text-slate-500">Planned visit: {stop.duration_minutes} min</p>}</div></li>)}</ol>}
          </section>
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white" aria-labelledby="map-heading">
            <div className="flex flex-wrap items-center justify-between gap-2 p-5"><h2 id="map-heading" className="text-xl font-bold">Day map</h2>{route.data?.route && <p className="text-sm text-slate-700">Walking route: {(route.data.route.distanceMeters / 1000).toFixed(1)} km · {Math.round(route.data.route.durationSeconds / 60)} min via Mapbox</p>}</div>
            {mapPlaces.length > 0 && mapboxToken ? <div className="h-[320px] sm:h-[400px]"><Suspense fallback={<p role="status" className="p-5">Loading map…</p>}><MapboxMap center={[mapPlaces[0].longitude, mapPlaces[0].latitude]} places={mapPlaces} selectedId={selectedMapId} onSelect={setSelectedMapId} onCenterChange={() => undefined} route={route.data?.route?.geometry ?? null} /></Suspense></div> : <p className="px-5 pb-5 text-slate-600">{!mapboxToken ? 'Add a public Mapbox token to view the map.' : 'Add a place to this day to see it on the map.'}</p>}
            {route.isError && <p role="status" className="px-5 pb-4 text-sm text-amber-800">Walking route is unavailable right now; your saved stops are still shown.</p>}
          </section>
        </div>
        <aside className="space-y-5" aria-label="Planning shortcuts">
          <section className="rounded-2xl border border-slate-200 bg-white p-5"><span className="text-xs font-bold uppercase tracking-wide text-teal-800">AI Guide</span><h2 className="mt-2 text-xl font-bold">Keep shaping this trip</h2><p className="mt-2 text-sm text-slate-600">Ask for nearby ideas, review a proposal, and confirm only the changes you want.</p><Link to={guideLink} className="mt-4 inline-block font-semibold text-teal-800 hover:underline">Open AI Guide →</Link></section>
          <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-bold">Your choices</h2><p className="mt-2 text-sm text-slate-600">Explore places or keep favorites for later. Saving a favorite does not add it to this itinerary.</p><div className="mt-4 flex flex-wrap gap-4 text-sm font-semibold text-teal-800"><Link to="/explore" className="hover:underline">Explore places</Link><Link to="/saved" className="hover:underline">Saved Places</Link></div></section>
        </aside>
      </div>}
  </div>
}
