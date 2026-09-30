import { TripOverview } from '../components/TripOverview'
import { DurationInput } from '../components/DurationInput'
import { dateRange, displayDate } from '../lib/presentation'
import { MapPlaceCard } from '../components/MapPlaceCard'
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { tripRequest, type Trip } from '../services/trips'
import { authenticatedRequest } from '../services/authenticated-api'
import type { MapPlace, MapRoute } from '../components/MapboxMap'
import { useDayJourney } from '../services/day-journey'
import { PlacePhoto } from '../components/PlacePhoto'
import { WalkingLeg, findWalkingLeg, type WalkingOrigin } from '../components/WalkingLeg'
import { TripPlaceFinder } from '../components/TripPlaceFinder'
import { useUiCopy } from '../lib/ui-copy'
import { useLanguage } from '../lib/language'


const MapboxMap = lazy(() => import('../components/MapboxMap').then(module => ({ default: module.MapboxMap })))
interface TripItem { id: string; title: string; position: number; start_time: string | null; duration_minutes: number | null; notes: string | null; is_fixed: boolean; place_provider: string | null; external_place_id: string | null; place_address: string | null; place_latitude: number | null; place_longitude: number | null }
interface TripDay { id: string; date: string; day_number: number; items: TripItem[] }
interface Itinerary { trip: Trip; days: TripDay[] }
interface SavedPlace { id: string; external_place_id: string; name: string }
interface ItemDraft { title: string; start_time: string; duration_minutes: string; notes: string }
interface WalkingRoute { distanceMeters: number; durationSeconds: number; geometry: MapRoute; legs: { distanceMeters: number; durationSeconds: number }[]; stopIds: string[]; provider: 'Mapbox' }
const emptyItem: ItemDraft = { title: '', start_time: '', duration_minutes: '', notes: '' }

function WalkingLimit({ route }: { route: WalkingRoute | null | undefined }) {
  const text = useUiCopy()
  const { language } = useLanguage()
  const [limit, setLimit] = useState('')
  if (!route) return null
  const kilometers = Number(limit)
  const exceeded = limit !== '' && Number.isFinite(kilometers) && kilometers > 0 && route.distanceMeters > kilometers * 1000
  return <div className="space-y-2 p-3 text-sm"><label className="block font-medium text-slate-700">{text('Maximum walking distance (km)')}<Input className="mt-1 w-32" type="number" min="0.1" max="50" step="0.1" value={limit} onChange={event => setLimit(event.target.value)} placeholder={text('Optional')} /></label>{limit !== '' && (exceeded ? <p role="status" className="rounded-lg bg-amber-50 p-2 text-amber-900">{language === 'en' ? `This day exceeds your ${kilometers} km walking limit by ${((route.distanceMeters / 1000) - kilometers).toFixed(1)} km.` : `${text('This day exceeds your walking limit.')} ${kilometers} km · +${((route.distanceMeters / 1000) - kilometers).toFixed(1)} km.`}</p> : kilometers > 0 && Number.isFinite(kilometers) ? <p role="status" className="text-teal-800">{text('This route is within your walking limit.')}</p> : null)}</div>
}

export function TripDetailsPage({ session, workspaceTripId, workspaceDayId, onWorkspaceDayChange, onWorkspaceGuide, onWorkspaceMapSelect, onWorkspaceDirections, onWorkspaceActiveStop, onWorkspaceExplain, workspaceSelectedStopId, onWorkspaceStopSelect }: { session: Session; workspaceTripId?: string; workspaceDayId?: string; onWorkspaceDayChange?: (id: string) => void; onWorkspaceGuide?: (intent: 'plan' | 'extend') => void; onWorkspaceMapSelect?: (id: string) => void; onWorkspaceDirections?: (id: string) => void; onWorkspaceActiveStop?: (id: string | null) => void; onWorkspaceExplain?: (id: string) => void; workspaceSelectedStopId?: string | null; onWorkspaceStopSelect?: (id: string) => void }) {
  const text = useUiCopy()
  const params = useParams(); const tripId = workspaceTripId ?? params.tripId
  const [searchParams, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const [overview, setOverview] = useState(false)
  const draftDay = useRef<string | null>(null)
  const dayDrafts = useRef(new Map<string, { draft: ItemDraft; editing: TripItem | null }>())
  const [date, setDate] = useState('')
  const [editedDate, setEditedDate] = useState('')
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [draft, setDraft] = useState<ItemDraft>(emptyItem)
  const [editingItem, setEditingItem] = useState<TripItem | null>(null)
  const [favoritePage, setFavoritePage] = useState(1)
  const [selectedFavorite, setSelectedFavorite] = useState('')
  const [selectedMapItem, setSelectedMapItem] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [scheduleNote, setScheduleNote] = useState('')
  const [expandedStop, setExpandedStop] = useState<string | null>(null)
  const queryKey = ['itinerary', session.user.id, tripId]
  const itinerary = useQuery({
    queryKey,
    queryFn: () => tripRequest<Itinerary>(session, `/api/trips/${tripId}/itinerary`),
    enabled: Boolean(tripId),
  })
  const change = useMutation({
    mutationFn: async ({ path, method, body }: { path: string; method: string; body: Record<string, unknown> }) =>
      tripRequest<unknown>(session, path, { method, body: JSON.stringify({ ...body, expected_revision: itinerary.data?.trip.revision }) }),
    onSuccess: async result => {
      if (result && typeof result === 'object' && 'schedule_note' in result && typeof result.schedule_note === 'string') setScheduleNote(result.schedule_note)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: ['trips', session.user.id] }),
      ])
    },
  })
  async function mutate(path: string, method: string, body: Record<string, unknown>) {
    setActionError(''); setScheduleNote('')
    const itemId = /^\/api\/trip-items\/([^/]+)/.exec(path)?.[1]
    const currentItem = itemId ? itinerary.data?.days.flatMap(value => value.items).find(item => item.id === itemId) : undefined
    const fixedChange = currentItem?.is_fixed && (method === 'DELETE' || path.endsWith('/move') || (method === 'PUT' && (body.title !== currentItem.title || body.start_time !== currentItem.start_time?.slice(0, 5) || body.duration_minutes !== currentItem.duration_minutes)))
    if (fixedChange && !path.endsWith('/schedule') && !window.confirm(`Change the user-reported fixed plan ${currentItem.title}? This does not change any booking.`)) return false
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
    const timingChanged = editingItem && (body.start_time !== (editingItem.start_time?.slice(0, 5) ?? null) || body.duration_minutes !== editingItem.duration_minutes)
    if (editingItem && timingChanged) {
      if (await mutate(`/api/trip-items/${editingItem.id}/schedule`, 'PUT', body)) { setDraft(emptyItem); setEditingItem(null) }
      return
    }
    const path = editingItem ? `/api/trip-items/${editingItem.id}` : `/api/trip-days/${dayId}/items`
    if (await mutate(path, editingItem ? 'PUT' : 'POST', body)) { setDraft(emptyItem); setEditingItem(null) }
  }
  const data = itinerary.data
  const linkedDay = workspaceDayId ?? searchParams.get('day')
  const day = data?.days.find(value => value.id === linkedDay) ?? data?.days.find(value => value.id === selectedDay) ?? data?.days[0]
  useEffect(() => {
    if (!day || draftDay.current === day.id) return
    if (draftDay.current) dayDrafts.current.set(draftDay.current, { draft, editing: editingItem })
    const saved = dayDrafts.current.get(day.id)
    draftDay.current = day.id
    setDraft(saved?.draft ?? emptyItem); setEditingItem(saved?.editing ?? null)
  }, [day?.id])
  useEffect(() => {
    if (workspaceSelectedStopId && day?.items.some(item => item.id === workspaceSelectedStopId)) { setExpandedStop(workspaceSelectedStopId); setSelectedMapItem(workspaceSelectedStopId) }
  }, [workspaceSelectedStopId, day?.id])
  const confirmFixedDayChange = (target: TripDay, action: string) => !target.items.some(item => item.is_fixed) || window.confirm(`${action} changes a day with user-reported fixed plans. Continue? This does not change any booking.`)
  const routeStops = day?.items.filter(item => typeof item.place_latitude === 'number' && typeof item.place_longitude === 'number') ?? []
  const origin = useQuery({ queryKey: ['trip-origin', session.user.id, tripId], queryFn: () => authenticatedRequest<{ origin: WalkingOrigin | null }>(session, `/api/trips/${tripId}/origin`), enabled: Boolean(tripId), retry: false })
  const journeyState = useDayJourney(session, workspaceTripId, day?.id, data?.trip.revision ?? 0)
  const { journey, changed: journeyChanged, action: journeyAction } = journeyState
  useEffect(() => {
    setExpandedStop(journey?.current_item_id ?? null)
    onWorkspaceActiveStop?.(journey?.current_item_id ?? null)
  }, [day?.id, journey?.current_item_id])
  const completedStops = day?.items.filter(item => ['visited', 'skipped'].includes(journey?.progress[item.id] ?? '')).length ?? 0
  const activeStop = day?.items.find(item => item.id === journey?.current_item_id)
  const activeCompleted = activeStop && ['visited', 'skipped'].includes(journey?.progress[activeStop.id] ?? '')
  const walking = useQuery({
    queryKey: ['walking-route', session.user.id, tripId, day?.id, data?.trip.revision],
    queryFn: ({ signal }) => authenticatedRequest<{ route: WalkingRoute | null; origin?: WalkingOrigin | null }>(session, `/api/trips/${tripId}/days/${day?.id}/route`, { signal }),
    enabled: Boolean(tripId && day && (routeStops.length >= 2 || (origin.data?.origin && routeStops.length >= 1))),
    retry: false,
  })
  const routeOrigin = walking.data && 'origin' in walking.data ? walking.data.origin : origin.data?.origin
  const routeLoading = walking.isFetching || (origin.isPending && routeStops.length > 0)
  const hasLocation = (item: TripItem | undefined) => Boolean(item && typeof item.place_latitude === 'number' && typeof item.place_longitude === 'number')
  const retryRoute = () => { void walking.refetch() }
  const mappedItems = day?.items.filter(item => typeof item.place_latitude === 'number' && typeof item.place_longitude === 'number') ?? []
  const mapPlaces: MapPlace[] = [
    ...(origin.data?.origin ? [{ id: 'trip-origin', name: `${text('Start:')} ${origin.data.origin.name}`, kind: origin.data?.origin?.return_to_origin ? 'origin-finish' as const : 'origin' as const, latitude: origin.data.origin.latitude, longitude: origin.data.origin.longitude }] : []),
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
    {itinerary.isPending ? <p role="status" className="rounded-2xl bg-white p-8">{text('Loading itinerary…')}</p> : itinerary.isError ?
      <div role="alert" className="rounded-2xl bg-white p-8">{text('Could not load this trip.')} <Button variant="outline" onClick={() => void itinerary.refetch()}>{text('Try again')}</Button></div> : data && <>
      {!workspaceTripId && <header className="rounded-2xl border border-teal-100 bg-gradient-to-r from-sky-50 via-teal-50 to-white p-5 sm:p-6">
        <p className="text-xs font-bold uppercase tracking-widest text-teal-700">{data.trip.status} trip</p>
        <h1 className="mt-2 break-words text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{data.trip.title}</h1>
        <p className="mt-2 text-slate-700">{data.trip.destination_name}{data.trip.destination_country ? `, ${data.trip.destination_country}` : ''} · {dateRange(data.trip.start_date, data.trip.end_date)}</p>
        <p className="mt-1 text-sm text-slate-600">{text('Times are local to')} {data.trip.destination_timezone}.</p>
        <Button asChild className="mt-4 bg-[#075b60] text-white hover:bg-[#074a4f]"><Link to={`/ai-guide?trip=${data.trip.id}${day ? `&day=${day.id}` : ''}`}>{text('Plan with AI Guide')}</Link></Button>
      </header>}
      {scheduleNote && <p role="status" className="rounded-xl bg-teal-50 p-3 text-sm text-teal-900">{scheduleNote}</p>}
      {actionError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{actionError}</p>}
      <div className={workspaceTripId ? "space-y-4" : "grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(20rem,1fr)]"}>
        <section className={`trip-plan min-w-0 space-y-4 bg-white ${workspaceTripId ? "" : "rounded-2xl border border-slate-200 p-4 sm:p-6"}`} aria-label={text('Trip itinerary')}>
            <div className="flex gap-2 overflow-x-auto pb-2" role="group" aria-label={text('Itinerary section')}><Button type="button" variant={overview ? 'secondary' : 'outline'} aria-pressed={overview} onClick={() => setOverview(true)} className="shrink-0">{text('Overview')}</Button>{data.days.map(value => <Button key={value.id} type="button" variant={!overview && day?.id === value.id ? 'secondary' : 'outline'} aria-pressed={!overview && day?.id === value.id} onClick={() => { setOverview(false); setSelectedDay(value.id); if (onWorkspaceDayChange) onWorkspaceDayChange(value.id); else setSearchParams({ day: value.id }) }} className="shrink-0">{text('Day')} {value.day_number}</Button>)}</div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
            {!overview && day ? <h3 className="py-3 text-lg font-bold tracking-tight text-slate-900">{text('Day')} {day.day_number}<span className="mt-1 block text-sm font-normal text-slate-600">{displayDate(day.date)}</span></h3> : <span />}
            <details className="day-options min-w-0 rounded-xl bg-slate-50 p-3" open={data.days.length === 0}><summary className="cursor-pointer text-sm font-semibold text-slate-600">{text('Day options')}</summary><p className="mt-3 text-sm font-medium">{text('Add a day')}</p><form onSubmit={addDay} className="mt-3 flex flex-wrap gap-2"><label className="sr-only" htmlFor="new-trip-day">{text("Add day date")}</label><Input id="new-trip-day" type="date" min={data.trip.start_date} max={data.trip.end_date} value={date} onChange={event => setDate(event.target.value)} required /><Button disabled={change.isPending}>{text('Add day')}</Button></form>{day && <><form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={event => { event.preventDefault(); if (confirmFixedDayChange(day, 'Changing the date')) void mutate(`/api/trip-days/${day.id}`, 'PUT', { date: editedDate }) }}><label className="text-sm font-medium text-slate-700">{text('Change day date')}<Input className="mt-1" type="date" min={data.trip.start_date} max={data.trip.end_date} value={editedDate} onChange={event => setEditedDate(event.target.value)} required /></label><Button type="submit" variant="outline" disabled={change.isPending || !editedDate || editedDate === day.date}>{text('Save date')}</Button></form><div className="mt-3"><Button type="button" variant="ghost" className="text-red-700" disabled={change.isPending} onClick={() => { if (window.confirm(text('Remove this day and all its items?')) && confirmFixedDayChange(day, 'Removing this day')) void mutate(`/api/trip-days/${day.id}`, 'DELETE', {}) }}>{text('Remove day')}</Button></div></>}{workspaceTripId && (routeStops.length >= 2 || (routeOrigin && routeStops.length >= 1)) && <details className="rounded-xl border border-border p-3"><summary className="cursor-pointer text-sm font-semibold text-teal-800">{text('Walking distance check')}</summary>{walking.isPending ? <p role="status" className="p-3 text-sm">{text('Calculating route…')}</p> : walking.isError ? <p role="alert" className="p-3 text-sm">{text('Route unavailable.')} <button type="button" className="underline" onClick={() => void walking.refetch()}>{text('Try again')}</button></p> : walking.data?.route ? <WalkingLimit route={walking.data.route} /> : <p className="p-3 text-sm">{text('No walking route is available for this day.')}</p>}</details>}</details>
          </div>
          {overview && <TripOverview session={session} tripId={data.trip.id} revision={data.trip.revision} days={data.days} selectedDayId={day?.id} onSelectDay={id => { setOverview(false); setSelectedDay(id); onWorkspaceDayChange?.(id) }} />}
          <div className={overview ? 'hidden' : 'contents'}>


          {data.days.length === 0 ? <p className="rounded-xl bg-slate-50 p-5 text-slate-600">{text('No days planned yet. Add a date above to start your itinerary.')}</p> : <>

            {day && <div className="space-y-4">
              {workspaceTripId && <div className={`space-y-2 rounded-xl p-3 text-sm ${journey?.current_item_id ? 'border-teal-200 bg-teal-50' : 'border-slate-200 bg-slate-50'}`} aria-label={text('Journey progress')}>
                {journeyState.state.isPending ? <p role="status">{text('Loading journey...')}</p> : journeyState.state.isError ? <p role="alert">{text('Journey progress could not load.')} <button type="button" className="underline" onClick={() => void journeyState.state.refetch()}>{text('Try again')}</button></p> : journeyChanged ? <><p role="status">{text('Your itinerary changed. Review the stops, then resume.')}</p><Button type="button" size="sm" disabled={journeyAction.isPending} onClick={() => journeyAction.mutate('resume')}>{text('Resume updated journey')}</Button></> : journey ? <p role="status">{completedStops} {text("of")} {day.items.length} {text("complete")}{!journey.current_item_id ? ` · ${text('Day complete')}` : ''}</p> : day.items.length ? <div className="space-y-2"><p className="font-semibold text-teal-950">{text('Ready to visit these stops?')}</p><p className="text-slate-600">{text('Start Journey saves progress for this day. Confirm arrival at each stop.')}</p><Button type="button" className="min-h-11 w-full sm:w-auto" disabled={journeyAction.isPending || !day.items.length} onClick={() => journeyAction.mutate('start')}>{text('Start Journey')}</Button></div> : <p className="text-slate-600">{text('Add a stop before starting this day.')}</p>}
                {journey && !journeyChanged && !journey.current_item_id && data.days.find(candidate => candidate.day_number === day.day_number + 1) && <Button type="button" variant="outline" onClick={() => onWorkspaceDayChange?.(data.days.find(candidate => candidate.day_number === day.day_number + 1)!.id)}>{text('View next day')}</Button>}
                {journeyAction.isError && <p role="alert" className="text-red-700">{journeyAction.error.message} {text(activeCompleted ? 'Your completion was saved. Use Next stop to continue.' : 'Your current step is retained. Try again.')}</p>}
              </div>}

              {day.items.length > 0 && <div className="space-y-1 text-sm leading-relaxed text-slate-600" aria-label={text("Day walking summary")}>
                {walking.data?.route ? <p>{routeStops.length < day.items.length ? text('Mapped walking') : text('Walking')}: {(walking.data.route.distanceMeters / 1000).toFixed(1)} km · {Math.ceil(walking.data.route.durationSeconds / 60)} min via Mapbox</p> : routeLoading ? <p role="status">{text('Calculating day walking route...')}</p> : walking.isError ? <p role="alert">{text('Walking route unavailable.')} <button type="button" className="underline" onClick={retryRoute}>{text('Retry route')}</button></p> : <p>{routeStops.length + (routeOrigin ? 1 : 0) < 2 ? text('A walking route needs two mapped places, including an optional starting place.') : text('No walking route is available for this day.')}</p>}
                {routeStops.length < day.items.length && <p>{text('Stops without a location are excluded from route totals; their connecting walks are unknown.')}</p>}
              </div>}
              {routeOrigin && day.items.length > 0 && <WalkingLeg label={`From ${routeOrigin.name}`} leg={findWalkingLeg(walking.data?.route, walking.data?.origin, 'origin', day.items[0].id)} missingLocation={!hasLocation(day.items[0])} loading={routeLoading} failed={walking.isError} onRetry={retryRoute} />}
              {day.items.length === 0 ? <div className="rounded-xl border border-teal-100 bg-teal-50 p-4"><p className="font-semibold text-teal-950">{text('This day has no stops yet.')}</p><p className="mt-1 text-sm text-slate-700">{text('Plan this day within the trip dates. To add a later date, ask Guide to extend the trip.')}</p><div className="mt-3 flex flex-col gap-2 sm:flex-row"><Button type="button" className="min-h-11" onClick={() => onWorkspaceGuide?.('plan')}>{text('Plan this day')}</Button><Button type="button" variant="outline" className="min-h-11" onClick={() => onWorkspaceGuide?.('extend')}>{text('Ask Guide to extend trip')}</Button></div></div> : <ol className="space-y-2">{day.items.map((value, index) => {
                const nextStop = day.items[index + 1]
                const leg = nextStop ? findWalkingLeg(walking.data?.route, walking.data?.origin, value.id, nextStop.id) : undefined
                return <li key={value.id}><details open={expandedStop === value.id} data-stop-id={value.id} className={`rounded-xl border bg-white ${journey?.current_item_id === value.id ? 'border-teal-500 bg-teal-50 shadow-sm ring-1 ring-teal-200' : 'border-slate-200'}`}><summary onClick={event => { event.preventDefault(); setExpandedStop(previous => previous === value.id ? null : value.id); onWorkspaceStopSelect?.(value.id) }} className="flex min-h-16 cursor-pointer list-none items-center gap-2 p-2.5"><span aria-label={`Stop ${index + 1}`} className="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-teal-50 text-sm font-bold text-teal-900">{index + 1}</span>{value.external_place_id && <span className="w-12 shrink-0"><PlacePhoto session={session} placeId={value.external_place_id} name={value.title} variant="thumbnail" className="size-12 rounded-lg" /></span>}<span className="min-w-0 flex-1"><span className="block font-semibold text-slate-950">{value.title}</span>{journey?.progress[value.id] && <span className="text-xs font-semibold text-teal-800">{journey.progress[value.id] === 'visited' ? `${text('Visited')} ✓` : journey.progress[value.id] === 'skipped' ? text('Skipped') : text('Arrived')}</span>}{journey?.current_item_id === value.id && <span className="ml-1 text-xs font-semibold text-teal-800">{text('Current stop')}</span>}<span className="mt-1 block text-sm text-slate-600">{value.start_time?.slice(0,5) ?? text('Time flexible')}{value.duration_minutes ? ` · ${value.duration_minutes} min` : ''}{value.is_fixed ? ` · ${text('Fixed plan')}` : ''}</span></span></summary><div className="space-y-2 border-t border-slate-100 p-2.5">
                  {expandedStop === value.id && workspaceTripId && <>
                    {journey?.current_item_id === value.id && !journeyChanged && <div className="flex flex-wrap gap-2" aria-label={`Journey actions for ${value.title}`}>
                      {!journey.progress[value.id] && <Button type="button" className="min-h-11 w-full sm:w-auto" disabled={journeyAction.isPending} onClick={() => journeyAction.mutate('arrive')}>{text("I'm here · Confirm arrival")}</Button>}
                      {journey.progress[value.id] === 'arrived' && <Button type="button" size="sm" disabled={journeyAction.isPending} onClick={() => journeyAction.mutate('visited')}>{text(index === day.items.length - 1 ? 'Finish day' : 'Mark visited')}</Button>}
                      {['visited', 'skipped'].includes(journey.progress[value.id]) && <Button type="button" size="sm" disabled={journeyAction.isPending} onClick={() => journeyAction.mutate('next')}>{text(index === day.items.length - 1 ? 'Finish day' : 'Next stop')}</Button>}
                      {typeof value.place_latitude === 'number' && typeof value.place_longitude === 'number' && onWorkspaceDirections && <Button type="button" size="sm" variant="outline" disabled={journeyAction.isPending} onClick={() => onWorkspaceDirections(value.id)}>{text('Walking directions')}</Button>}
                      {!['visited', 'skipped'].includes(journey.progress[value.id]) && <Button type="button" size="sm" variant="ghost" disabled={journeyAction.isPending} onClick={() => journeyAction.mutate('skip')}>{text('Skip stop')}</Button>}
                    </div>}
                    <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" onClick={() => onWorkspaceExplain?.(value.id)}>{text('Explain this place')}</Button></div>
                  </>}
                  <details className="rounded-lg bg-slate-50 p-3"><summary className="min-h-9 cursor-pointer py-1 text-sm font-semibold text-teal-800">{text('Place details and editing')}</summary><div className="mt-2 space-y-2 border-t border-slate-100 pt-2">
                  {value.external_place_id && workspaceTripId && <PlacePhoto session={session} placeId={value.external_place_id} name={value.title} variant="credits" />}
                  {value.place_address && <p className="text-sm text-slate-600">{value.place_address}</p>}{value.is_fixed && <p className="text-xs text-teal-800">{text('User-reported commitment; booking not verified.')}</p>}{value.notes && <p className="whitespace-pre-wrap text-sm">{value.notes}</p>}
                  <div className="flex flex-wrap gap-2">{typeof value.place_latitude === 'number' && typeof value.place_longitude === 'number' && <Button type="button" variant="outline" onClick={() => { setSelectedMapItem(value.id); onWorkspaceMapSelect?.(value.id); document.getElementById('trip-map')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }}>{text('View on map')}</Button>}<Button type="button" variant="outline" onClick={() => { setEditingItem(value); setDraft({title:value.title,start_time:value.start_time?.slice(0,5) ?? '',duration_minutes:value.duration_minutes?.toString() ?? '',notes:value.notes ?? ''}); requestAnimationFrame(() => document.getElementById('activity-editor')?.scrollIntoView({block:'nearest',behavior:'smooth'})) }}>{text('Edit')}</Button><Button type="button" size="icon" variant="ghost" aria-label={`Remove ${value.title}`} title={`Remove ${value.title}`} className="shrink-0 text-red-700" disabled={change.isPending} onClick={() => {if(window.confirm(`Remove ${value.title}?`)) void mutate(`/api/trip-items/${value.id}`,'DELETE',{})}}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6" /></svg></Button></div>
                  <details><summary className="cursor-pointer py-1 text-xs font-semibold text-teal-800">{text('Reorder or move')}</summary><div className="mt-2 flex flex-wrap items-center gap-2"><Button type="button" variant="outline" aria-label={`Move ${value.title} up`} disabled={change.isPending || value.position===0} onClick={() => void mutate(`/api/trip-items/${value.id}/move`,'POST',{target_day_id:day.id,target_position:value.position-1})}>↑</Button><Button type="button" variant="outline" aria-label={`Move ${value.title} down`} disabled={change.isPending || value.position===day.items.length-1} onClick={() => void mutate(`/api/trip-items/${value.id}/move`,'POST',{target_day_id:day.id,target_position:value.position+1})}>↓</Button>{data.days.length>1 && <label className="text-sm">{text('Move to day')}<select aria-label={`Move ${value.title} to day`} className="ml-2 min-h-11 rounded-lg border border-border px-2" value={day.id} disabled={change.isPending} onChange={event => {const target=data.days.find(candidate=>candidate.id===event.target.value);if(target)void mutate(`/api/trip-items/${value.id}/move`,'POST',{target_day_id:target.id,target_position:target.items.length})}}>{data.days.map(candidate=><option key={candidate.id} value={candidate.id}>{text('Day')} {candidate.day_number}</option>)}</select></label>}</div></details>
                  {value.place_provider && <p className="text-xs text-slate-500">© OpenStreetMap contributors · Geoapify</p>}
                  </div></details>
                </div></details>{nextStop && <WalkingLeg leg={leg} missingLocation={!hasLocation(value) || !hasLocation(nextStop)} loading={routeLoading} failed={walking.isError} onRetry={retryRoute} />}</li>
              })}</ol>}
              {routeOrigin?.return_to_origin && day.items.length > 0 && <WalkingLeg label={`Return to ${routeOrigin.name}`} leg={findWalkingLeg(walking.data?.route, walking.data?.origin, day.items.at(-1)!.id, 'origin')} missingLocation={!hasLocation(day.items.at(-1))} loading={routeLoading} failed={walking.isError} onRetry={retryRoute} />}
              <details className="rounded-xl border border-slate-200 bg-slate-50 p-3" open={Boolean(editingItem)}><summary className="cursor-pointer font-semibold text-teal-800">{text('Add or edit stops')}</summary><div className="mt-3 space-y-4">
              <div className="rounded-xl border border-teal-100 bg-teal-50 p-4"><h4 className="font-bold text-slate-900">{text('Add a saved place')}</h4><p className="mt-1 text-sm text-slate-600">{text('Choose a place you saved in Explore. We refresh its details before adding it.')}</p>{favorites.isPending ? <p role="status" className="mt-3 text-sm text-slate-600">{text('Loading saved places…')}</p> : favorites.isError ? <p role="alert" className="mt-3 text-sm text-red-700">{text('Could not load saved places.')}</p> : <><div className="mt-3 flex flex-wrap gap-2"><label className="sr-only" htmlFor="saved-place-choice">{text('Saved place')}</label><select id="saved-place-choice" className="min-h-10 min-w-48 flex-1 rounded-md border border-slate-200 bg-white px-3" value={selectedFavorite} onChange={event => setSelectedFavorite(event.target.value)}><option value="">{text('Select a saved place')}</option>{(favorites.data?.favorites ?? []).map(value => <option key={value.id} value={value.external_place_id}>{value.name}</option>)}</select><Button type="button" disabled={!selectedFavorite || change.isPending} onClick={() => { void mutate(`/api/trip-days/${day.id}/places`, 'POST', { place_id: selectedFavorite }).then(saved => { if (saved) setSelectedFavorite('') }) }}>{text('Add to day')}</Button></div><div className="mt-2 flex items-center gap-3"><Button type="button" size="sm" variant="ghost" disabled={favoritePage === 1} onClick={() => setFavoritePage(favoritePage - 1)}>{text('Previous places')}</Button><span className="text-xs text-slate-500">{text("Page")} {favoritePage}</span><Button type="button" size="sm" variant="ghost" disabled={!favorites.data?.hasMore} onClick={() => setFavoritePage(favoritePage + 1)}>{text('More places')}</Button></div></>}</div>
              <TripPlaceFinder session={session} tripId={data.trip.id} onAdd={placeId => mutate(`/api/trip-days/${day.id}/places`, 'POST', { place_id: placeId })} />
              <form id="activity-editor" onSubmit={event => void saveItem(event, day.id)} className="grid gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-2"><h4 className="font-bold text-slate-900 sm:col-span-2">{text(editingItem ? 'Edit activity' : 'Add activity')}</h4><label className="text-sm font-medium">{text('Title')}<Input className="mt-1 bg-white" value={draft.title} onChange={event => { setDraft({ ...draft, title: event.target.value }) }} maxLength={160} required /></label><label className="text-sm font-medium">{text('Local start time')}<Input className="mt-1 bg-white" type="time" value={draft.start_time} onChange={event => { setDraft({ ...draft, start_time: event.target.value }) }} /></label><DurationInput value={draft.duration_minutes} onChange={value => { setDraft({ ...draft, duration_minutes: value }) }} /><label className="text-sm font-medium sm:col-span-2">{text('Notes')}<textarea aria-label={text('Notes')} className="mt-1 min-h-20 w-full rounded-md border border-slate-200 bg-white p-3" maxLength={4000} value={draft.notes} onChange={event => { setDraft({ ...draft, notes: event.target.value }) }} /></label>{editingItem && <p className="text-xs text-slate-600 sm:col-span-2">{text('Saving a time or duration change automatically shifts later flexible visits with walking time included. Fixed and completed visits stay protected.')}</p>}<div className="flex gap-2 sm:col-span-2"><Button disabled={change.isPending}>{text(editingItem ? 'Save activity' : 'Add activity')}</Button>{editingItem && <Button type="button" variant="outline" onClick={() => { setEditingItem(null); setDraft(emptyItem) }}>{text('Cancel')}</Button>}</div></form>
              </div></details>
            </div>}
          </>}
          </div>
        </section>
        {!workspaceTripId && <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 lg:sticky lg:top-5"><h2 className="font-bold text-slate-950">{text('Trip at a glance')}</h2><p className="mt-3 text-sm text-slate-600">{data.days.length} {text(data.days.length === 1 ? 'planned day' : 'planned days')} · {data.days.reduce((count, value) => count + value.items.length, 0)} {text('activities')}</p>{mapItem ? <div id="trip-map" className="mt-4 overflow-hidden rounded-xl border border-slate-200"><div className="h-72 sm:h-96"><Suspense fallback={<p role="status" className="p-4">{text('Loading map…')}</p>}><MapboxMap renderSelectedPlace={place => { const item = mappedItems.find(value => value.id === place.id); return <MapPlaceCard session={session} name={place.name} placeId={item?.external_place_id} address={item?.place_address} /> }} center={[mapItem.longitude, mapItem.latitude]} places={mapPlaces} selectedId={mapItem.id} onSelect={setSelectedMapItem} onCenterChange={() => undefined} route={walking.data?.route?.geometry} /></Suspense></div>{routeStops.length >= 2 && (walking.isPending ? <p role="status" className="p-3 text-sm text-slate-600">{text('Calculating walking route…')}</p> : walking.isError ? <p role="alert" className="p-3 text-sm text-red-700">{text("Walking route unavailable.")} <Button variant="outline" size="sm" onClick={() => void walking.refetch()}>{text('Try again')}</Button></p> : walking.data?.route ? <p className="p-3 text-sm font-medium text-teal-900">{text("Day")} {day?.day_number} walking route: {(walking.data.route.distanceMeters / 1000).toFixed(1)} km · {Math.round(walking.data.route.durationSeconds / 60)} min via Mapbox</p> : null)}<WalkingLimit route={walking.data?.route} /><p className="p-3 text-xs text-slate-500">© OpenStreetMap contributors · Geoapify · Mapbox</p></div> : <p className="mt-4 rounded-xl bg-teal-50 p-4 text-sm text-teal-900">{text('Add a place with a location to see it on the map. You can search directly or choose from saved places.')}</p>}</aside>}
      </div>
    </>}
  </div>
}
