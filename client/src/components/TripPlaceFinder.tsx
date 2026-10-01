import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { tripRequest } from '../services/trips'
import { Button } from './ui/button'
import { useUiCopy } from '../lib/ui-copy'

const categories = ['sights', 'restaurants', 'cafes', 'parks', 'shopping', 'museums', 'beaches'] as const
const categoryLabel = (value: Category) => value === 'museums' ? 'Museums & culture' : value === 'beaches' ? 'Beaches' : value
type Category = typeof categories[number]
type Place = { id: string; name: string; address: string | null; attribution: string }

export function TripPlaceFinder({ session, tripId, onAdd }: {
  session: Session; tripId: string; onAdd: (placeId: string) => Promise<boolean>;
}) {
  const text = useUiCopy()
  const [category, setCategory] = useState<Category>('sights')
  const [searched, setSearched] = useState<Category | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [added, setAdded] = useState<string[]>([])
  const places = useQuery({
    queryKey: ['trip-places', session.user.id, tripId, searched],
    queryFn: () => tripRequest<{ places: Place[] }>(session, `/api/places/trip/${tripId}?category=${searched}`),
    enabled: searched !== null,
    retry: false,
  })
  async function add(placeId: string) {
    setAdding(placeId)
    try { if (await onAdd(placeId)) setAdded(current => [...current, placeId]) }
    finally { setAdding(null) }
  }
  return <section className="rounded-xl border border-teal-100 bg-teal-50 p-4" aria-label={text('Find a place for this day')}>
    <h4 className="font-bold text-slate-900">{text('Find a place for this day')}</h4>
    <p className="mt-1 text-sm text-slate-600">{text('Add a verified place directly. Saving it for later in Explore is optional.')}</p>
    <div className="mt-3 flex flex-wrap items-end gap-2"><label className="min-w-40 flex-1 text-sm font-medium text-slate-800">{text('Place type')}
      <select aria-label={text('Place type')} className="mt-1 min-h-11 w-full rounded-md border border-slate-200 bg-white px-3" value={category} onChange={event => setCategory(event.target.value as Category)}>
        {categories.map(value => <option key={value} value={value}>{text(categoryLabel(value))}</option>)}
      </select></label><Button type="button" disabled={adding !== null} onClick={() => { if (searched === category) void places.refetch(); else setSearched(category) }}>{text('Find places')}</Button></div>
    {places.isPending && searched && <p role="status" className="mt-3 text-sm text-slate-600">{text('Finding places…')}</p>}
    {places.isError && <p role="alert" className="mt-3 text-sm text-red-700">{text('Could not find places. Try again.')}</p>}
    {places.data && <div className="mt-3 space-y-2">{places.data.places.length === 0 ? <p className="text-sm text-slate-600">{text('No places found. Try another type.')}</p> : places.data.places.map(place => <article key={place.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-3 text-sm">
      <div className="min-w-0"><p className="font-semibold text-slate-900">{place.name}</p><p className="text-slate-600">{place.address ?? text('Address unavailable')}</p><p className="text-xs text-slate-500">{place.attribution}</p></div>
      <Button type="button" size="sm" disabled={adding !== null || added.includes(place.id)} onClick={() => void add(place.id)}>{text(added.includes(place.id) ? 'Added' : adding === place.id ? 'Adding…' : 'Add to day')}</Button>
    </article>)}</div>}
  </section>
}
