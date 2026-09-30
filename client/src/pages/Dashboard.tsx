import { TripPrimaryAction } from '../components/TripPrimaryAction'
import { dateRange, displayDate, tripWorkspace } from '../lib/presentation'
import { MapPlaceCard } from '../components/MapPlaceCard'
import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { authenticatedRequest } from '../services/authenticated-api'
import { listAllTrips, tripRequest, type Trip } from '../services/trips'
import { chooseDashboardTrip, destinationDate, tripPresentation } from '../services/dashboard-selection'
import { mapboxToken } from '../lib/mapbox-config'
import type { MapPlace, MapRoute } from '../components/MapboxMap'
import { PlacePhoto } from '../components/PlacePhoto'
import { useUiCopy } from '../lib/ui-copy'

const MapboxMap = lazy(() => import('../components/MapboxMap').then(module => ({ default: module.MapboxMap })))
interface Stop { external_place_id?: string | null; id: string; title: string; start_time: string | null; duration_minutes: number | null; place_latitude: number | null; place_longitude: number | null; place_address: string | null }
interface Day { id: string; date: string; day_number: number; items: Stop[] }
interface Itinerary { trip: Trip; days: Day[] }
interface Route { distanceMeters: number; durationSeconds: number; geometry: MapRoute }
interface FavoritePreview { id: string; external_place_id: string; name: string; address: string | null }

export function Dashboard({ session }: { session: Session }) {
  const text = useUiCopy()
  const [selectedId, setSelectedId] = useState('')
  const [selectedMapId, setSelectedMapId] = useState<string | null>(null)
  const now = new Date()
  const trips = useQuery({ queryKey: ['trips', session.user.id, 'all'], queryFn: () => listAllTrips(session), retry: false })
  const favorites = useQuery({ queryKey: ['favorites', session.user.id, 1, ''], queryFn: () => authenticatedRequest<{ favorites: FavoritePreview[] }>(session, '/api/favorites?page=1'), retry: false })
  const favoritePreview = favorites.data?.favorites ?? []
  const trip = trips.data?.find(value => value.id === selectedId) ?? chooseDashboardTrip(trips.data ?? [], now)
  const phase = trip ? tripPresentation(trip, now) : null
  const itinerary = useQuery({
    queryKey: ['itinerary', session.user.id, trip?.id],
    queryFn: () => tripRequest<Itinerary>(session, `/api/trips/${trip!.id}/itinerary`),
    enabled: Boolean(trip), retry: false,
  })
  const today = trip ? destinationDate(trip.destination_timezone, now) : ''
  const day = phase === 'today' ? itinerary.data?.days.find(value => value.date === today) : itinerary.data?.days[0]
  const origin = useQuery({ queryKey: ['trip-origin', session.user.id, trip?.id], queryFn: () => authenticatedRequest<{ origin: { name: string; latitude: number; longitude: number; return_to_origin?: boolean } | null }>(session, `/api/trips/${trip!.id}/origin`), enabled: Boolean(trip), retry: false })
  const mappedStops = (day?.items ?? []).filter(stop => stop.place_latitude !== null && stop.place_longitude !== null)
  const mapPlaces: MapPlace[] = [
    ...(origin.data?.origin ? [{ id: 'trip-origin', name: `${text('Start:')} ${origin.data.origin.name}`, kind: origin.data?.origin?.return_to_origin ? 'origin-finish' as const : 'origin' as const, latitude: origin.data.origin.latitude, longitude: origin.data.origin.longitude }] : []),
    ...mappedStops.map((stop, index) => ({ id: stop.id, name: stop.title, number: day!.items.findIndex(item => item.id === stop.id) + 1, latitude: stop.place_latitude!, longitude: stop.place_longitude!, kind: origin.data?.origin && !origin.data.origin.return_to_origin && index === mappedStops.length - 1 ? 'finish' as const : undefined })),
  ]
  const route = useQuery({
    queryKey: ['walking-route', session.user.id, trip?.id, day?.id, itinerary.data?.trip.revision],
    queryFn: ({ signal }) => authenticatedRequest<{ route: Route | null }>(session, `/api/trips/${trip!.id}/days/${day!.id}/route`, { signal }),
    enabled: Boolean(trip && day && mapPlaces.length >= 2), retry: false,
  })
  const guideLink = trip ? `/ai-guide?trip=${trip.id}${day ? `&day=${day.id}` : ''}` : '/ai-guide'
  const detailLink = trip ? tripWorkspace(trip.id, day?.id) : '/trips'

  return <div className="mx-auto max-w-7xl space-y-7 pb-4" aria-labelledby="dashboard-heading">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-800">{text('Your travel companion')}</p><h1 id="dashboard-heading" className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{text('Welcome back')}</h1><p className="mt-2 text-sm text-slate-600 sm:text-base">{text('New places, deeper stories. Where will you go next?')}</p></div>
      <Link to="/trips" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 hover:underline">{text('All your trips')} <span aria-hidden="true" className="ml-2">&rarr;</span></Link>
    </header>

    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <section className="relative min-w-0 overflow-hidden rounded-3xl border border-teal-100 bg-gradient-to-br from-sky-100 via-teal-50 to-white p-5 sm:p-7" aria-label={text('Featured trip')}>
        <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 size-64 rounded-full border-[30px] border-white/40" />
        {trips.isPending ? <p role="status" className="relative py-14 text-slate-600">{text('Loading your trips...')}</p> : trips.isError ? <div role="alert" className="relative py-10"><h2 className="text-xl font-bold">{text('Your trips could not load')}</h2><button type="button" className="mt-3 min-h-11 font-semibold text-teal-800 underline" onClick={() => void trips.refetch()}>{text('Try again')}</button></div> : <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-3"><span className="rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-teal-900">{text(phase === 'today' ? 'Your trip today' : phase === 'upcoming' ? 'Coming up' : trip ? 'Continue your plans' : 'A new adventure')}</span>{trip && <span className="text-sm text-slate-600">{trip.destination_country ?? trip.destination_timezone}</span>}</div>
          <h2 className="mt-6 break-words text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{trip?.destination_name ?? text('Where to next?')}</h2>
          <p className="mt-2 text-sm text-slate-600">{trip ? `${trip.title} · ${dateRange(trip.start_date, trip.end_date)}` : text('Describe the trip you have in mind. Your guide will help with the details.')}</p>
          <div className="mt-6 flex flex-wrap gap-3">{trip ? <TripPrimaryAction session={session} trip={trip} dayId={day?.id} /> : <Link to="/ai-guide" className="inline-flex min-h-11 items-center rounded-xl bg-primary px-5 text-sm font-semibold text-white">{text('Plan with AI Guide')} →</Link>}{trip && <Link to={detailLink} className="inline-flex min-h-11 items-center px-3 text-sm font-semibold text-teal-800">{text('View itinerary')} →</Link>}</div>
          {trip && <label className="mt-6 block max-w-full border-t border-teal-200/60 pt-4 text-xs font-semibold text-slate-600">{text('Switch trip')}<select aria-label={text('Switch trip')} className="mt-2 block h-11 w-full min-w-0 rounded-lg border border-teal-200 bg-white/80 px-3 text-sm font-normal text-slate-800" value={trip.id} onChange={event => { setSelectedId(event.target.value); setSelectedMapId(null) }}>{trips.data?.map(value => <option key={value.id} value={value.id}>{value.title} · {value.destination_name}</option>)}</select></label>}
        </div>}
      </section>
      <section className="flex min-w-0 flex-col justify-between rounded-3xl border border-slate-200 bg-white p-5 sm:p-7" aria-labelledby="new-trip-heading">
        <div><span aria-hidden="true" className="hidden size-12 place-items-center rounded-2xl bg-teal-50 text-2xl text-teal-800 sm:grid">+</span><h2 id="new-trip-heading" className="text-xl sm:mt-5 font-bold text-slate-950">{text('A new adventure?')}</h2><p className="mt-3 hidden text-sm leading-6 text-slate-600 sm:block">{text('Tell your AI guide where you want to go. Choose places together or let it build a plan for you.')}</p></div>
        <div className="mt-6"><Link to="/ai-guide" className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-teal-700 px-4 text-sm font-semibold text-teal-900 hover:bg-teal-50">{text('Plan a new trip')} <span aria-hidden="true" className="ml-3">&rarr;</span></Link><p className="mt-3 text-center text-xs text-slate-500">{text('Review your itinerary before saving.')}</p></div>
      </section>
    </div>

    {!trips.isPending && !trips.isError && !trip && <section className="rounded-2xl border border-slate-200 bg-white p-5"><h2 className="font-bold text-slate-950">{text('No upcoming trip yet')}</h2><p className="mt-2 text-sm text-slate-600">{text('Plan one with AI Guide, or use My Trips to create it manually.')}</p></section>}
    {trip && <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6" aria-labelledby="plan-heading">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="plan-heading" className="text-xl font-bold text-slate-950">{text(phase === 'today' ? "Today's plan" : phase === 'upcoming' ? 'First day preview' : 'Trip plan')}</h2><p className="mt-1 text-xs text-slate-500">{day ? displayDate(day.date) : text('No day planned')} · {text('Local times')}</p></div><Link to={detailLink} className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 hover:underline">{text('View full trip')}</Link></div>
        {itinerary.isPending ? <p role="status" className="mt-5 text-slate-600">{text('Loading itinerary...')}</p> : itinerary.isError ? <p role="alert" className="mt-5 text-red-800">{text('Could not load this itinerary.')} <button type="button" className="underline" onClick={() => void itinerary.refetch()}>{text('Try again')}</button></p> : !day || day.items.length === 0 ? <div className="mt-5 rounded-xl bg-slate-50 p-5"><p className="font-semibold text-slate-900">{text(phase === 'today' ? 'Nothing planned for today yet.' : 'No stops for this day yet.')}</p><p className="mt-2 text-sm text-slate-600">{text('Ask your guide for ideas or add a place yourself.')}</p><Link to={guideLink} className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 hover:underline">{text('Plan this day')} &rarr;</Link></div> : <ol className="mt-4 max-h-[360px] space-y-1 overflow-y-auto pr-1">{day.items.map((stop, index) => <li key={stop.id} className="flex gap-3 rounded-xl px-2 py-3 hover:bg-slate-50"><div className="flex shrink-0 flex-col items-center gap-2"><span className="grid size-7 place-items-center rounded-full bg-teal-50 text-xs font-bold text-teal-800">{index + 1}</span>{index < day.items.length - 1 && <span aria-hidden="true" className="w-px flex-1 bg-slate-200" />}</div><div className="min-w-0 flex-1 pb-2"><div className="flex flex-wrap items-baseline justify-between gap-2"><strong className="break-words text-sm text-slate-950">{stop.title}</strong><time className="text-xs font-semibold text-teal-800">{stop.start_time?.slice(0, 5) ?? text('Time flexible')}</time></div>{stop.place_address && <p className="mt-1 break-words text-xs text-slate-500">{stop.place_address}</p>}{stop.duration_minutes && <p className="mt-1 text-xs text-slate-500">{text('Planned visit:')} {stop.duration_minutes} {text('min')}</p>}</div></li>)}</ol>}
      </section>
      <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white" aria-labelledby="map-heading">
        <div className="p-5"><h2 id="map-heading" className="text-xl font-bold text-slate-950">{text('Day map')}</h2>{route.data?.route && <p className="mt-1 text-xs text-slate-600">{text('Walking route:')} {(route.data.route.distanceMeters / 1000).toFixed(1)} km · {Math.round(route.data.route.durationSeconds / 60)} min via Mapbox</p>}</div>
        {mapPlaces.length > 0 && mapboxToken ? <div className="h-[300px] sm:h-[360px]"><Suspense fallback={<p role="status" className="p-5">{text('Loading map...')}</p>}><MapboxMap center={[mapPlaces[0].longitude, mapPlaces[0].latitude]} places={mapPlaces} numbered selectedId={selectedMapId} onSelect={setSelectedMapId} renderSelectedPlace={place => { const stop = day?.items.find(item => item.id === place.id); return <MapPlaceCard session={session} name={place.name} placeId={stop?.external_place_id} address={stop?.place_address} /> }} onCenterChange={() => undefined} route={route.data?.route?.geometry ?? null} /></Suspense></div> : <p className="px-5 pb-5 text-sm text-slate-600">{!mapboxToken ? text('The map is unavailable right now.') : text('Add a place to this day to see it on the map.')}</p>}
        {route.isError && <p role="status" className="px-5 pb-4 text-sm text-amber-800">{text('Walking route is unavailable right now; your saved stops are still shown.')}</p>}
      </section>
    </div>}

    <section aria-labelledby="saved-preview-heading">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 id="saved-preview-heading" className="text-xl font-bold text-slate-950">{text('Places worth keeping')}</h2><p className="mt-1 text-sm text-slate-600">{text('Your saved ideas for a future adventure.')}</p></div><Link to="/saved" className="inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 hover:underline">{text('View all saved places')} <span aria-hidden="true" className="ml-2">&rarr;</span></Link></div>
      {favorites.isPending ? <p role="status" className="mt-4 text-sm text-slate-600">{text('Loading saved places...')}</p> : favorites.isError ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">{text('Saved places are unavailable right now.')} <button type="button" className="font-semibold text-teal-800 underline" onClick={() => void favorites.refetch()}>{text('Try again')}</button></p> : favoritePreview.length ? <div className="mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-2 sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">{favoritePreview.slice(0, 3).map(place => <article key={place.id} className="w-[85%] shrink-0 snap-start overflow-hidden rounded-2xl sm:w-auto sm:min-w-0 border border-slate-200 bg-white"><PlacePhoto session={session} placeId={place.external_place_id} name={place.name} className="h-40" /><div className="p-4"><h3 className="break-words font-semibold text-slate-950">{place.name}</h3><p className="mt-1 line-clamp-2 text-sm text-slate-600">{place.address ?? text('Address unavailable')}</p></div></article>)}</div> : <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed border-slate-300 bg-white p-6"><p className="text-sm text-slate-600">{text('Found somewhere you would love to visit? Keep it here.')}</p><Link to="/explore" className="inline-flex min-h-11 items-center rounded-xl bg-teal-50 px-4 text-sm font-semibold text-teal-900 hover:bg-teal-100">{text('Explore places')}</Link></div>}
    </section>
  </div>
}
