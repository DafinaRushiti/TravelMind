import { dateRange, displayDate } from '../lib/presentation'
import { MapPlaceCard } from '../components/MapPlaceCard'
import { lazy, Suspense, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { tripRequest, type Trip } from '../services/trips'
import { authenticatedRequest } from '../services/authenticated-api'
import type { MapPlace, MapRoute } from '../components/MapboxMap'
import { TripPlaceFinder } from '../components/TripPlaceFinder'


const MapboxMap = lazy(() => import('../components/MapboxMap').then(module => ({ default: module.MapboxMap })))
interface TripItem { id: string; title: string; position: number; start_time: string | null; duration_minutes: number | null; notes: string | null; is_fixed: boolean; place_provider: string | null; external_place_id: string | null; place_address: string | null; place_latitude: number | null; place_longitude: number | null }
interface TripDay { id: string; date: string; day_number: number; items: TripItem[] }
interface Itinerary { trip: Trip; days: TripDay[] }
interface SavedPlace { id: string; external_place_id: string; name: string }
interface ItemDraft { title: string; start_time: string; duration_minutes: string; notes: string }
interface WalkingRoute { distanceMeters: number; durationSeconds: number; geometry: MapRoute; legs: { distanceMeters: number; durationSeconds: number }[]; stopIds: string[]; provider: 'Mapbox' }
const emptyItem: ItemDraft = { title: '', start_time: '', duration_minutes: '', notes: '' }

function WalkingLimit({ route }: { route: WalkingRoute | null | undefined }) {
  const [limit, setLimit] = useState('')
  if (!route) return null
  const kilometers = Number(limit)
  const exceeded = limit !== '' && Number.isFinite(kilometers) && kilometers > 0 && route.distanceMeters > kilometers * 1000
  return <div className="space-y-2 p-3 text-sm"><label className="block font-medium text-slate-700">Maximum walking distance (km)<Input className="mt-1 w-32" type="number" min="0.1" max="50" step="0.1" value={limit} onChange={event => setLimit(event.target.value)} placeholder="Optional" /></label>{limit !== '' && (exceeded ? <p role="status" className="rounded-lg bg-amber-50 p-2 text-amber-900">This day exceeds your {kilometers} km walking limit by {((route.distanceMeters / 1000) - kilometers).toFixed(1)} km.</p> : kilometers > 0 && Number.isFinite(kilometers) ? <p role="status" className="text-teal-800">This route is within your walking limit.</p> : null)}</div>
}

export function TripDetailsPage({ session, workspaceTripId, workspaceDayId, onWorkspaceDayChange, onWorkspaceMapSelect }: { session: Session; workspaceTripId?: string; workspaceDayId?: string; onWorkspaceDayChange?: (id: string) => void; onWorkspaceMapSelect?: (id: string) => void }) {
  const params = useParams(); const tripId = workspaceTripId ?? params.tripId
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const [date, setDate] = useState('')
  const [editedDate, setEditedDate] = useState('')
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [draft, setDraft] = useState<ItemDraft>(emptyItem)
  const [editingItem, setEditingItem] = useState<TripItem | null>(null)
  const [favoritePage, setFavoritePage] = useState(1)
  const [selectedFavorite, setSelectedFavorite] = useState('')
  const [selectedMapItem, setSelectedMapItem] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const queryKey = ['itinerary', session.user.id, tripId]
  const itinerary = useQuery({
    queryKey,
    queryFn: () => tripRequest<Itinerary>(session, `/api/trips/${tripId}/itinerary`),
    enabled: Boolean(tripId),
  })
  const change = useMutation({
    mutationFn: async ({ path, method, body }: { path: string; method: string; body: Record<string, unknown> }) =>
      tripRequest<unknown>(session, path, { method, body: JSON.stringify({ ...body, expected_revision: itinerary.data?.trip.revision }) }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }),
      ])
    },
  })
  async function mutate(path: string, method: string, body: Record<string, unknown>) {
    setActionError('')
    const itemId = /^\/api\/trip-items\/([^/]+)/.exec(path)?.[1]
    const currentItem = itemId ? itinerary.data?.days.flatMap(value => value.items).find(item => item.id === itemId) : undefined
    const fixedChange = currentItem?.is_fixed && (method === 'DELETE' || path.endsWith('/move') || (method === 'PUT' && (body.title !== currentItem.title || body.start_time !== currentItem.start_time?.slice(0, 5) || body.duration_minutes !== currentItem.duration_minutes)))
    if (fixedChange && !window.confirm(`Change the user-reported fixed plan ${currentItem.title}? This does not change any booking.`)) return false
    try { await change.mutateAsync({ path, method, body }); return true }
    catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Could not save this itinerary change.')
      await queryClient.invalidateQueries({ queryKey })
      return false
    }
  }
  async function addDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (await mutate(`/api/trips/${tripId}/days`, 'POST', { date })) setDate('')
  }
  async function saveItem(event: FormEvent<HTMLFormElement>, dayId: string) {
    event.preventDefault()
    const body = {
      title: draft.title.trim(), start_time: draft.start_time || null,
      duration_minutes: draft.duration_minutes ? Number(draft.duration_minutes) : null,
      notes: draft.notes.trim() || null,
    }
    const path = editingItem ? `/api/trip-items/${editingItem.id}` : `/api/trip-days/${dayId}/items`
    if (await mutate(path, editingItem ? 'PUT' : 'POST', body)) { setDraft(emptyItem); setEditingItem(null) }
  }
  const data = itinerary.data
  const linkedDay = workspaceDayId ?? searchParams.get('day')
  const day = data?.days.find(value => value.id === linkedDay) ?? data?.days.find(value => value.id === selectedDay) ?? data?.days[0]
  const confirmFixedDayChange = (target: TripDay, action: string) => !target.items.some(item => item.is_fixed) || window.confirm(`${action} changes a day with user-reported fixed plans. Continue? This does not change any booking.`)
  const routeStops = day?.items.filter(item => item.place_latitude !== null && item.place_longitude !== null) ?? []
  const origin = useQuery({ queryKey: ['trip-origin', session.user.id, tripId], queryFn: () => authenticatedRequest<{ origin: { name: string; latitude: number; longitude: number; return_to_origin?: boolean } | null }>(session, `/api/trips/${tripId}/origin`), enabled: Boolean(tripId), retry: false })
  const walking = useQuery({
    queryKey: ['walking-route', session.user.id, tripId, day?.id, data?.trip.revision],
    queryFn: ({ signal }) => authenticatedRequest<{ route: WalkingRoute | null }>(session, `/api/trips/${tripId}/days/${day?.id}/route`, { signal }),
    enabled: Boolean(tripId && day && (routeStops.length >= 2 || (origin.data?.origin && routeStops.length >= 1))),
    retry: false,
  })
  const mappedItems = day?.items.filter(item => typeof item.place_latitude === 'number' && typeof item.place_longitude === 'number') ?? []
  const mapPlaces: MapPlace[] = [
    ...(origin.data?.origin ? [{ id: 'trip-origin', name: `Start: ${origin.data.origin.name}`, kind: origin.data?.origin?.return_to_origin ? 'origin-finish' as const : 'origin' as const, latitude: origin.data.origin.latitude, longitude: origin.data.origin.longitude }] : []),
    ...mappedItems.map((item, index) => ({ number: day!.items.findIndex(value => value.id === item.id) + 1, id: item.id, name: item.title, latitude: item.place_latitude!, longitude: item.place_longitude!, kind: origin.data?.origin && !origin.data.origin.return_to_origin && index === mappedItems.length - 1 ? 'finish' as const : undefined })),
  ]
  const mapItem = mapPlaces.find(value => value.id === selectedMapItem) ?? mapPlaces[0]
  const favorites = useQuery({
    queryKey: ['favorites', session.user.id, favoritePage],
    queryFn: () => authenticatedRequest<{ favorites: SavedPlace[]; hasMore: boolean }>(session, `/api/favorites?page=${favoritePage}`),
    enabled: Boolean(day),
  })

  return <div className="mx-auto max-w-7xl space-y-6">
    {!workspaceTripId && <Link to="/trips" className="text-sm font-semibold text-teal-800 hover:underline">← My Trips</Link>}
    {itinerary.isPending ? <p role="status" className="rounded-2xl bg-white p-8">Loading itinerary…</p> : itinerary.isError ?
      <div role="alert" className="rounded-2xl bg-white p-8">Could not load this trip. <Button variant="outline" onClick={() => void itinerary.refetch()}>Try again</Button></div> : data && <>
      {!workspaceTripId && <header className="rounded-2xl border border-teal-100 bg-gradient-to-r from-sky-50 via-teal-50 to-white p-5 sm:p-6">
        <p className="text-xs font-bold uppercase tracking-widest text-teal-700">{data.trip.status} trip</p>
        <h1 className="mt-2 break-words text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{data.trip.title}</h1>
        <p className="mt-2 text-slate-700">{data.trip.destination_name}{data.trip.destination_country ? `, ${data.trip.destination_country}` : ''} · {dateRange(data.trip.start_date, data.trip.end_date)}</p>
        <p className="mt-1 text-sm text-slate-600">Times are local to {data.trip.destination_timezone}.</p>
        <Button asChild className="mt-4 bg-[#075b60] text-white hover:bg-[#074a4f]"><Link to={`/ai-guide?trip=${data.trip.id}${day ? `&day=${day.id}` : ''}`}>Plan with AI Guide</Link></Button>
      </header>}
      {actionError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{actionError}</p>}
      <div className={workspaceTripId ? "space-y-4" : "grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(20rem,1fr)]"}>
        <section className="min-w-0 space-y-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6" aria-label="Trip itinerary">
          {workspaceTripId && routeStops.length >= 2 && <details className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm font-semibold text-teal-800">Walking distance check</summary>{walking.isPending ? <p role="status" className="p-3 text-sm">Calculating route…</p> : walking.isError ? <p role="alert" className="p-3 text-sm">Route unavailable. <button type="button" className="underline" onClick={() => void walking.refetch()}>Try again</button></p> : walking.data?.route ? <WalkingLimit route={walking.data.route} /> : <p className="p-3 text-sm">No walking route is available for this day.</p>}</details>}
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold text-slate-950">Itinerary</h2><details className="w-full rounded-xl bg-slate-50 p-3" open={data.days.length === 0}><summary className="cursor-pointer text-sm font-semibold text-teal-800">Add a day</summary><form onSubmit={addDay} className="mt-3 flex flex-wrap gap-2"><label className="sr-only" htmlFor="new-trip-day">Add day date</label><Input id="new-trip-day" type="date" min={data.trip.start_date} max={data.trip.end_date} value={date} onChange={event => setDate(event.target.value)} required /><Button disabled={change.isPending}>Add day</Button></form></details></div>
          {data.days.length === 0 ? <p className="rounded-xl bg-slate-50 p-5 text-slate-600">No days planned yet. Add a date above to start your itinerary.</p> : <>
            <div className="flex gap-2 overflow-x-auto pb-2" role="group" aria-label="Trip days">{data.days.map(value => <Button key={value.id} type="button" variant={day?.id === value.id ? 'secondary' : 'outline'} aria-pressed={day?.id === value.id} onClick={() => { setSelectedDay(value.id); if (onWorkspaceDayChange) onWorkspaceDayChange(value.id); else setSearchParams({ day: value.id }); setEditingItem(null); setDraft(emptyItem) }} className="shrink-0">Day {value.day_number} · {displayDate(value.date)}</Button>)}</div>
            {day && <div className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-lg font-bold text-slate-900">Day {day.day_number} · {displayDate(day.date)}</h3></div>
              <details className="rounded-xl border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-semibold text-slate-600">Day options</summary><form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); if (confirmFixedDayChange(day, 'Changing the date')) void mutate(`/api/trip-days/${day.id}`, 'PUT', { date: editedDate }) }}><label className="text-sm font-medium text-slate-700">Change day date<Input className="mt-1" type="date" min={data.trip.start_date} max={data.trip.end_date} value={editedDate} onChange={event => setEditedDate(event.target.value)} required /></label><Button type="submit" variant="outline" disabled={change.isPending || !editedDate || editedDate === day.date}>Save date</Button></form><div className="mt-3"><Button type="button" variant="ghost" className="text-red-700" disabled={change.isPending} onClick={() => { if (window.confirm('Remove this day and all its items?') && confirmFixedDayChange(day, 'Removing this day')) void mutate(`/api/trip-days/${day.id}`, 'DELETE', {}) }}>Remove day</Button></div></details>
              {day.items.length === 0 ? <p className="rounded-xl bg-slate-50 p-4 text-slate-600">No stops yet. Add the first activity below.</p> : <ol className="space-y-2">{day.items.map((value, index) => {
                const routeIndex = walking.data?.route?.stopIds?.indexOf(value.id) ?? -1
                const nextId = walking.data?.route?.stopIds?.[routeIndex + 1]
                const leg = routeIndex >= 0 && nextId === day.items[index + 1]?.id ? walking.data?.route?.legs?.[routeIndex] : null
                return <li key={value.id}><details className="rounded-xl border border-slate-200 bg-white"><summary className="flex min-h-16 cursor-pointer list-none items-start gap-3 p-3"><span aria-label={`Stop ${index + 1}`} className="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-teal-50 text-sm font-bold text-teal-900">{index + 1}</span><span className="min-w-0 flex-1"><span className="block font-semibold text-slate-950">{value.title}</span><span className="mt-1 block text-xs text-slate-600">{value.start_time?.slice(0,5) ?? 'Time flexible'}{value.duration_minutes ? ` · ${value.duration_minutes} min` : ''}{value.is_fixed ? ' · Fixed plan' : ''}</span></span><span aria-hidden="true" className="text-slate-500">⌄</span></summary><div className="space-y-3 border-t border-slate-100 p-3">
                  {value.place_address && <p className="text-sm text-slate-600">{value.place_address}</p>}{value.is_fixed && <p className="text-xs text-teal-800">User-reported commitment; booking not verified.</p>}{value.notes && <p className="whitespace-pre-wrap text-sm">{value.notes}</p>}
                  <div className="flex flex-wrap gap-2">{typeof value.place_latitude === 'number' && typeof value.place_longitude === 'number' && <Button type="button" variant="outline" onClick={() => { setSelectedMapItem(value.id); onWorkspaceMapSelect?.(value.id); document.getElementById('trip-map')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }}>View on map</Button>}<Button type="button" variant="outline" onClick={() => { setEditingItem(value); setDraft({title:value.title,start_time:value.start_time?.slice(0,5) ?? '',duration_minutes:value.duration_minutes?.toString() ?? '',notes:value.notes ?? ''}); requestAnimationFrame(() => document.getElementById('activity-editor')?.scrollIntoView({block:'nearest',behavior:'smooth'})) }}>Edit</Button><Button type="button" variant="ghost" className="text-red-700" disabled={change.isPending} onClick={() => {if(window.confirm(`Remove ${value.title}?`)) void mutate(`/api/trip-items/${value.id}`,'DELETE',{})}}>Remove</Button></div>
                  <div className="flex flex-wrap items-center gap-2"><Button type="button" variant="outline" aria-label={`Move ${value.title} up`} disabled={change.isPending || value.position===0} onClick={() => void mutate(`/api/trip-items/${value.id}/move`,'POST',{target_day_id:day.id,target_position:value.position-1})}>↑</Button><Button type="button" variant="outline" aria-label={`Move ${value.title} down`} disabled={change.isPending || value.position===day.items.length-1} onClick={() => void mutate(`/api/trip-items/${value.id}/move`,'POST',{target_day_id:day.id,target_position:value.position+1})}>↓</Button>{data.days.length>1 && <label className="text-sm">Move to day<select aria-label={`Move ${value.title} to day`} className="ml-2 min-h-11 rounded-lg border border-border px-2" value={day.id} disabled={change.isPending} onChange={event => {const target=data.days.find(candidate=>candidate.id===event.target.value);if(target)void mutate(`/api/trip-items/${value.id}/move`,'POST',{target_day_id:target.id,target_position:target.items.length})}}>{data.days.map(candidate=><option key={candidate.id} value={candidate.id}>Day {candidate.day_number}</option>)}</select></label>}</div>
                  {value.place_provider && <p className="text-xs text-slate-500">© OpenStreetMap contributors · Geoapify</p>}
                </div></details>{leg && <p className="ml-7 border-l border-dashed border-teal-200 px-5 py-3 text-xs text-teal-800">Walk {Math.ceil(leg.durationSeconds/60)} min · {(leg.distanceMeters/1000).toFixed(1)} km</p>}</li>
              })}</ol>}
              <details className="rounded-xl border border-slate-200 bg-slate-50 p-3" open={Boolean(editingItem)}><summary className="cursor-pointer font-semibold text-teal-800">Add or edit stops</summary><div className="mt-3 space-y-4">
              <div className="rounded-xl border border-teal-100 bg-teal-50 p-4"><h4 className="font-bold text-slate-900">Add a saved place</h4><p className="mt-1 text-sm text-slate-600">Choose a place you saved in Explore. We refresh its details before adding it.</p>{favorites.isPending ? <p role="status" className="mt-3 text-sm text-slate-600">Loading saved places…</p> : favorites.isError ? <p role="alert" className="mt-3 text-sm text-red-700">Could not load saved places.</p> : <><div className="mt-3 flex flex-wrap gap-2"><label className="sr-only" htmlFor="saved-place-choice">Saved place</label><select id="saved-place-choice" className="min-h-10 min-w-48 flex-1 rounded-md border border-slate-200 bg-white px-3" value={selectedFavorite} onChange={event => setSelectedFavorite(event.target.value)}><option value="">Select a saved place</option>{(favorites.data?.favorites ?? []).map(value => <option key={value.id} value={value.external_place_id}>{value.name}</option>)}</select><Button type="button" disabled={!selectedFavorite || change.isPending} onClick={() => { void mutate(`/api/trip-days/${day.id}/places`, 'POST', { place_id: selectedFavorite }).then(saved => { if (saved) setSelectedFavorite('') }) }}>Add to day</Button></div><div className="mt-2 flex items-center gap-3"><Button type="button" size="sm" variant="ghost" disabled={favoritePage === 1} onClick={() => setFavoritePage(favoritePage - 1)}>Previous places</Button><span className="text-xs text-slate-500">Page {favoritePage}</span><Button type="button" size="sm" variant="ghost" disabled={!favorites.data?.hasMore} onClick={() => setFavoritePage(favoritePage + 1)}>More places</Button></div></>}</div>
              <TripPlaceFinder session={session} tripId={data.trip.id} onAdd={placeId => mutate(`/api/trip-days/${day.id}/places`, 'POST', { place_id: placeId })} />
              <form id="activity-editor" onSubmit={event => void saveItem(event, day.id)} className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2"><h4 className="font-bold text-slate-900 sm:col-span-2">{editingItem ? 'Edit activity' : 'Add activity'}</h4><label className="text-sm font-medium">Title<Input className="mt-1 bg-white" value={draft.title} onChange={event => setDraft({ ...draft, title: event.target.value })} maxLength={160} required /></label><label className="text-sm font-medium">Local start time<Input className="mt-1 bg-white" type="time" value={draft.start_time} onChange={event => setDraft({ ...draft, start_time: event.target.value })} /></label><label className="text-sm font-medium">Duration (minutes)<Input className="mt-1 bg-white" type="number" min="1" step="1" value={draft.duration_minutes} onChange={event => setDraft({ ...draft, duration_minutes: event.target.value })} /></label><label className="text-sm font-medium sm:col-span-2">Notes<textarea className="mt-1 min-h-20 w-full rounded-md border border-slate-200 bg-white p-3" maxLength={4000} value={draft.notes} onChange={event => setDraft({ ...draft, notes: event.target.value })} /></label><div className="flex gap-2 sm:col-span-2"><Button disabled={change.isPending}>{editingItem ? 'Save activity' : 'Add activity'}</Button>{editingItem && <Button type="button" variant="outline" onClick={() => { setEditingItem(null); setDraft(emptyItem) }}>Cancel</Button>}</div></form>
              </div></details>
            </div>}
          </>}
        </section>
        {!workspaceTripId && <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 lg:sticky lg:top-5"><h2 className="font-bold text-slate-950">Trip at a glance</h2><p className="mt-3 text-sm text-slate-600">{data.days.length} planned {data.days.length === 1 ? 'day' : 'days'} · {data.days.reduce((count, value) => count + value.items.length, 0)} activities</p>{mapItem ? <div id="trip-map" className="mt-4 overflow-hidden rounded-xl border border-slate-200"><div className="h-72 sm:h-96"><Suspense fallback={<p role="status" className="p-4">Loading map…</p>}><MapboxMap renderSelectedPlace={place => { const item = mappedItems.find(value => value.id === place.id); return <MapPlaceCard session={session} name={place.name} placeId={item?.external_place_id} address={item?.place_address} /> }} center={[mapItem.longitude, mapItem.latitude]} places={mapPlaces} selectedId={mapItem.id} onSelect={setSelectedMapItem} onCenterChange={() => undefined} route={walking.data?.route?.geometry} /></Suspense></div>{routeStops.length >= 2 && (walking.isPending ? <p role="status" className="p-3 text-sm text-slate-600">Calculating walking route…</p> : walking.isError ? <p role="alert" className="p-3 text-sm text-red-700">Walking route unavailable. <Button variant="outline" size="sm" onClick={() => void walking.refetch()}>Try again</Button></p> : walking.data?.route ? <p className="p-3 text-sm font-medium text-teal-900">Day {day?.day_number} walking route: {(walking.data.route.distanceMeters / 1000).toFixed(1)} km · {Math.round(walking.data.route.durationSeconds / 60)} min via Mapbox</p> : null)}<WalkingLimit route={walking.data?.route} /><p className="p-3 text-xs text-slate-500">© OpenStreetMap contributors · Geoapify · Mapbox</p></div> : <p className="mt-4 rounded-xl bg-teal-50 p-4 text-sm text-teal-900">Add a place with a location to see it on the map. You can search directly or choose from saved places.</p>}</aside>}
      </div>
    </>}
  </div>
}
