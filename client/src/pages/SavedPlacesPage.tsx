import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { authenticatedRequest } from '../services/authenticated-api'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { PlacePhoto } from '../components/PlacePhoto'
import { AddPlaceToTrip } from '../components/AddPlaceToTrip'
import { PlaceCollectionTabs } from '../components/PlaceCollectionTabs'
import { listAllFavorites, type Favorite } from '../services/favorites'
import { placeCategory } from '../lib/presentation'
import { listAllTrips } from '../services/trips'
import { useUiCopy } from '../lib/ui-copy'

export function SavedPlacesPage({ session }: { session: Session }) {
  const text = useUiCopy()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [tripId, setTripId] = useState('')
  const [filter, setFilter] = useState('')
  const [actionError, setActionError] = useState('')
  const [addFavoriteId, setAddFavoriteId] = useState<string | null>(null)
  const trips = useQuery({
    queryKey: ['trips', session.user.id, 'all'],
    queryFn: () => listAllTrips(session),
  })
  const list = useQuery({
    queryKey: ['favorites', session.user.id, 'collection', tripId],
    queryFn: ({ signal }) => listAllFavorites(session, tripId, signal),
  })
  const remove = useMutation({
    mutationFn: (id: string) => authenticatedRequest<void>(session, `/api/favorites/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['favorites', session.user.id] }) },
  })
  async function removeFavorite(value: Favorite) {
    if (!window.confirm(`${text('Remove')} ${value.name} ${text('from saved places?')}`)) return
    setActionError('')
    try { await remove.mutateAsync(value.id) }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Could not remove this place.') }
  }
  const matching = (list.data ?? []).filter(value => `${value.name} ${value.address ?? ''} ${value.category ?? ''}`.toLowerCase().includes(filter.trim().toLowerCase()))
  const pageCount = Math.max(1, Math.ceil(matching.length / 12))
  const currentPage = Math.min(page, pageCount)
  const visible = matching.slice((currentPage - 1) * 12, currentPage * 12)
  const addFavorite = list.data?.find(value => value.id === addFavoriteId)
  const selectedTrip = trips.data?.find(value => value.id === tripId)

  return <div className="mx-auto max-w-7xl space-y-5">
    <PlaceCollectionTabs active="saved" />
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-xs font-bold uppercase tracking-[0.18em] text-teal-800">{text('Your place collection')}</p><h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">{text('Saved Places')}</h1><p className="mt-2 text-slate-600">{text('Your favorites, ready for your next trip.')}</p></div><Button asChild className="bg-[#075b60] text-white hover:bg-[#074a4f]"><Link to="/explore">{text('Explore places')}</Link></Button></div>
    <div className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2"><label className="block text-sm font-semibold text-slate-700">{text('Search saved places')}<Input className="mt-2 h-11 bg-white" type="search" value={filter} onChange={event => { setFilter(event.target.value); setPage(1) }} placeholder={text('Name, address, or category')} /></label><label className="block text-sm font-semibold text-slate-700">{text('Near a trip city')}<select aria-label={text('Near a trip city')} className="mt-2 h-11 w-full rounded-md border border-slate-200 bg-white px-3 font-normal" value={tripId} onChange={event => { setTripId(event.target.value); setPage(1); setAddFavoriteId(null) }}><option value="">{text('All saved places')}</option>{trips.data?.map(value => <option key={value.id} value={value.id}>{value.destination_name}{value.destination_country ? `, ${value.destination_country}` : ''}</option>)}</select></label></div>
    {trips.isError && <p role="alert" className="text-sm text-red-700">{text('Trip filters could not load. Your full collection is still available.')}</p>}
    {selectedTrip && <p className="text-sm text-slate-600">{text('Showing saved places near')} {selectedTrip.destination_name}{text('. Places saved for other cities stay in All saved places.')}</p>}
    {addFavorite && <AddPlaceToTrip key={addFavorite.id} session={session} placeId={addFavorite.external_place_id} placeName={addFavorite.name} onClose={() => setAddFavoriteId(null)} />}
    {actionError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{text(actionError)}</p>}
    {list.isPending ? <p role="status" className="rounded-2xl bg-white p-8 text-slate-600">{text('Loading saved places...')}</p> : list.isError ? <div role="alert" className="rounded-2xl bg-white p-8 text-slate-700">{text('Could not load saved places for this city.')} <Button variant="outline" onClick={() => void list.refetch()}>{text('Try again')}</Button></div> : visible.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center"><h2 className="text-xl font-bold text-slate-950">{text(filter ? 'No matching saved places' : tripId ? 'No places saved near this city' : 'No saved places yet')}</h2><p className="mt-2 text-slate-600">{text(filter ? 'Try another name, address, or category.' : tripId ? 'Explore this destination or switch to All saved places.' : 'Find a place in Explore and save it here.')}</p></div> :
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{visible.map(value => <article key={value.id} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><PlacePhoto session={session} placeId={value.external_place_id} name={value.name} className="h-44" /><div className="flex flex-1 flex-col gap-2 p-5"><h2 className="break-words text-lg font-bold text-slate-950">{value.name}</h2><p className="text-sm text-slate-600">{placeCategory(value.category)}</p><p className="line-clamp-3 text-sm text-slate-700">{value.address ?? text('Address not available')}</p><p className="text-xs text-slate-500">© OpenStreetMap contributors · Geoapify</p><div className="mt-auto flex flex-wrap gap-2 border-t border-slate-100 pt-4"><Button type="button" className="min-h-11 bg-[#075b60] text-white hover:bg-[#074a4f]" onClick={() => setAddFavoriteId(value.id)}>{text('Add to trip')}</Button><Button type="button" variant="ghost" className="min-h-11 text-slate-500" disabled={remove.isPending} onClick={() => void removeFavorite(value)}>{text('Unsave')}</Button></div></div></article>)}</div>}
    <div className="flex items-center justify-between gap-3"><Button variant="outline" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>{text('Previous')}</Button><span className="text-sm text-slate-600">{text('Page')} {currentPage} {text('of')} {pageCount}</span><Button variant="outline" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>{text('Next')}</Button></div>
  </div>
}
