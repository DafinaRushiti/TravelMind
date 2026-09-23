import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { authenticatedRequest } from '../services/authenticated-api'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'

interface Favorite {
  id: string; external_place_id: string; name: string; latitude: number; longitude: number;
  category: string | null; address: string | null; created_at: string;
}

export function SavedPlacesPage({ session }: { session: Session }) {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [filter, setFilter] = useState('')
  const [actionError, setActionError] = useState('')
  const list = useQuery({
    queryKey: ['favorites', session.user.id, page],
    queryFn: () => authenticatedRequest<{ favorites: Favorite[]; page: number; hasMore: boolean }>(session, `/api/favorites?page=${page}`),
  })
  const remove = useMutation({
    mutationFn: (id: string) => authenticatedRequest<void>(session, `/api/favorites/${id}`, { method: 'DELETE' }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['favorites', session.user.id] }) },
  })
  async function removeFavorite(value: Favorite) {
    if (!window.confirm(`Remove ${value.name} from saved places?`)) return
    setActionError('')
    try { await remove.mutateAsync(value.id) }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Could not remove this place.') }
  }
  const visible = (list.data?.favorites ?? []).filter(value => `${value.name} ${value.address ?? ''} ${value.category ?? ''}`.toLowerCase().includes(filter.trim().toLowerCase()))

  return <div className="mx-auto max-w-7xl space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Places worth keeping</h1><p className="mt-2 text-slate-600">Your favorites, ready for your next trip.</p></div><Button asChild className="bg-[#075b60] text-white hover:bg-[#074a4f]"><Link to="/explore">Explore places</Link></Button></div>
    <label className="block max-w-md text-sm font-semibold text-slate-700">Search saved places<Input className="mt-2 h-11 bg-white" type="search" value={filter} onChange={event => setFilter(event.target.value)} placeholder="Name, address, or category" /></label>
    {actionError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{actionError}</p>}
    {list.isPending ? <p role="status" className="rounded-2xl bg-white p-8 text-slate-600">Loading saved places…</p> : list.isError ? <div role="alert" className="rounded-2xl bg-white p-8 text-slate-700">Could not load saved places. <Button variant="outline" onClick={() => void list.refetch()}>Try again</Button></div> : visible.length === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center"><h2 className="text-xl font-bold text-slate-950">{filter ? 'No matching places on this page' : 'No saved places yet'}</h2><p className="mt-2 text-slate-600">{filter ? 'Try another search or page.' : 'Find a place in Explore and save it here.'}</p></div> :
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{visible.map(value => <article key={value.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"><div className="flex h-36 items-end bg-gradient-to-br from-sky-100 via-teal-100 to-blue-50 p-4"><span aria-hidden="true" className="grid size-11 place-items-center rounded-full bg-white text-2xl text-teal-700 shadow">⌖</span></div><div className="space-y-2 p-5"><h2 className="text-xl font-bold text-slate-950">{value.name}</h2><p className="text-sm text-slate-600">{value.category ?? 'Place'}</p><p className="text-sm text-slate-700">{value.address ?? 'Address not available'}</p><p className="text-xs text-slate-500">© OpenStreetMap contributors · Geoapify</p><Button type="button" variant="outline" className="mt-2 text-red-700" disabled={remove.isPending} onClick={() => void removeFavorite(value)}>Remove saved place</Button></div></article>)}</div>}
    <div className="flex items-center justify-between gap-3"><Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span className="text-sm text-slate-600">Page {page}</span><Button variant="outline" disabled={!list.data?.hasMore} onClick={() => setPage(page + 1)}>Next</Button></div>
  </div>
}
