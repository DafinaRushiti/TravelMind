import { placeCategory } from '../lib/presentation'
import { MapPlaceCard } from '../components/MapPlaceCard'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { MapboxMap } from '../components/MapboxMap'
import { PlacePhoto } from '../components/PlacePhoto'
import { AddPlaceToTrip } from '../components/AddPlaceToTrip'
import { PlaceCollectionTabs } from '../components/PlaceCollectionTabs'
import { mapboxToken } from '../lib/mapbox-config'
import { authenticatedRequest } from '../services/authenticated-api'
import { searchRequest } from '../services/place-search'
import { useUiCopy } from '../lib/ui-copy'

interface Destination { id: string; name: string; country: string | null; longitude: number; latitude: number }
interface Coordinates { longitude: number; latitude: number }
interface Place { id: string; name: string; latitude: number; longitude: number; category: string; address: string | null; attribution: string }
type Category = 'sights' | 'restaurants' | 'cafes' | 'parks' | 'shopping' | 'museums' | 'beaches'
const categories: Category[] = ['sights', 'restaurants', 'cafes', 'parks', 'shopping', 'museums', 'beaches']
const categoryLabel = (value: Category) => value === 'museums' ? 'Museums & culture' : value === 'beaches' ? 'Beaches' : value

export function ExplorePage({ session }: { session: Session }) {
  const text = useUiCopy()
  const queryClient = useQueryClient()
  const destinationRequest = useRef<AbortController | null>(null)
  const placeRequest = useRef<AbortController | null>(null)
  const [query, setQuery] = useState('')
  const [destination, setDestination] = useState<Destination | null>(null)
  const [mapCenter, setMapCenter] = useState<[number, number]>([2.1734, 41.3851])
  const [searchedCenter, setSearchedCenter] = useState<Coordinates | null>(null)
  const [category, setCategory] = useState<Category>('sights')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mobileView, setMobileView] = useState<'results' | 'map'>('map')
  const [savedMessage, setSavedMessage] = useState('')
  const [addPlaceId, setAddPlaceId] = useState<string | null>(null)
  useEffect(() => () => { destinationRequest.current?.abort(); placeRequest.current?.abort() }, [])
  const destinations = useMutation({ mutationFn: (text: string) => {
    destinationRequest.current?.abort()
    const controller = new AbortController()
    destinationRequest.current = controller
    return searchRequest<{ destinations: Destination[] }>(session, `/api/destinations/search?q=${encodeURIComponent(text)}`, controller.signal)
  } })
  const places = useMutation({ mutationFn: ({ center, kind }: { center: Coordinates; kind: Category }) => {
    placeRequest.current?.abort()
    const controller = new AbortController()
    placeRequest.current = controller
    return searchRequest<{ places: Place[] }>(session, `/api/places/search?lon=${center.longitude}&lat=${center.latitude}&category=${kind}`, controller.signal)
  } })
  const save = useMutation({
    mutationFn: (placeId: string) => authenticatedRequest<{ favorite: { id: string } }>(session, '/api/favorites', { method: 'POST', body: JSON.stringify({ place_id: placeId }) }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['favorites', session.user.id] }); setSavedMessage(text('Place saved to your collection.')) },
  })
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (query.trim().length >= 3 && mapboxToken) destinations.mutate(query.trim())
  }
  function choose(next: Destination) {
    destinationRequest.current?.abort()
    setDestination(next)
    setMapCenter([next.longitude, next.latitude])
    setSearchedCenter(next)
    setSelectedId(null)
    destinations.reset()
    places.mutate({ center: next, kind: category })
  }
  function chooseCategory(next: Category) {
    setCategory(next)
    setSelectedId(null)
    if (searchedCenter) places.mutate({ center: searchedCenter, kind: next })
  }
  function searchArea() {
    const next = { longitude: mapCenter[0], latitude: mapCenter[1] }
    setSearchedCenter(next)
    setSelectedId(null)
    places.mutate({ center: next, kind: category })
  }
  const results = places.data?.places ?? []
  const selected = results.find(place => place.id === selectedId)
  const addPlace = results.find(place => place.id === addPlaceId)
  const center: [number, number] = destination ? [destination.longitude, destination.latitude] : [2.1734, 41.3851]

  return <div className="mx-auto max-w-[1500px] space-y-3">
    <PlaceCollectionTabs active="explore" />
    <div><h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{text('Explore places')}</h1><p className="mt-2 text-slate-600">{text('Find sights, food, and parks for your trip.')}</p></div>
    <form onSubmit={submit} className="flex max-w-2xl gap-2"><label className="sr-only" htmlFor="destination-search">{text('Search destination city')}</label><Input id="destination-search" className="h-11 min-w-0 rounded-xl bg-white" placeholder={text('Search a city, e.g. Barcelona')} value={query} onChange={event => setQuery(event.target.value)} minLength={3} maxLength={100} disabled={!mapboxToken} required /><Button disabled={!mapboxToken || destinations.isPending} className="h-11 bg-[#075b60] text-white hover:bg-[#074a4f]">{text('Search')}</Button></form>
    {!mapboxToken && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{text('Add your public Mapbox token to')} <code>client/.env</code> {text('as')} <code>VITE_MAPBOX_ACCESS_TOKEN</code>, {text('then restart the client to enable Explore.')}</p>}
    {destinations.isError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{destinations.error.message}</p>}
    {destinations.data && <div className="max-w-2xl rounded-xl border border-slate-200 bg-white p-3" aria-label={text("Destination results")}>{destinations.data.destinations.length === 0 ? <p className="p-2 text-slate-600">{text('No matching city found.')}</p> : destinations.data.destinations.map(value => <Button key={value.id} type="button" variant="ghost" className="block w-full text-left" onClick={() => choose(value)}>{value.name}{value.country ? `, ${value.country}` : ''}</Button>)}</div>}

    <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label={text('Place category')}>{categories.map(value => <Button key={value} type="button" variant={category === value ? 'secondary' : 'outline'} aria-pressed={category === value} onClick={() => chooseCategory(value)} className="h-11 shrink-0 rounded-xl capitalize">{text(categoryLabel(value))}</Button>)}</div>
    {savedMessage && <p role="status" className="rounded-xl bg-teal-50 p-3 text-sm text-teal-900">{savedMessage}</p>}
    {save.isError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{save.error.message}</p>}
    {addPlace && <AddPlaceToTrip key={addPlace.id} session={session} placeId={addPlace.id} placeName={addPlace.name} onClose={() => setAddPlaceId(null)} />}
    <div className="flex gap-2 lg:hidden" role="group" aria-label={text('Explore view')}><Button type="button" variant={mobileView === 'map' ? 'secondary' : 'outline'} aria-pressed={mobileView === 'map'} onClick={() => setMobileView('map')}>{text('Map')}</Button><Button type="button" variant={mobileView === 'results' ? 'secondary' : 'outline'} aria-pressed={mobileView === 'results'} onClick={() => setMobileView('results')}>{text('Results')} ({results.length})</Button></div>
    <div className="grid gap-4 lg:grid-cols-[minmax(18rem,0.8fr)_minmax(0,1.2fr)]">
      <section className={`${mobileView === 'results' ? 'block' : 'hidden'} min-w-0 rounded-2xl border border-slate-200 bg-white p-4 lg:block`} aria-label={text('Place results')}><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold text-slate-950">{searchedCenter ? text('Places in this area') : text('Discover places')}</h2><span className="text-sm text-slate-500">{results.length} {text('results')}</span></div>
        {!searchedCenter ? <p className="rounded-xl bg-slate-50 p-5 text-slate-600">{text('Move the map and select “Search this map area,” or search for a city.')}</p> : places.isPending ? <p role="status" className="p-5 text-slate-600">{text('Finding places…')}</p> : places.isError ? <div role="alert" className="p-5 text-red-700">{places.error.message} <Button variant="outline" onClick={() => places.mutate({ center: searchedCenter, kind: category })}>{text('Try again')}</Button></div> : results.length === 0 ? <p className="p-5 text-slate-600">{text('No places found nearby. Try another category.')}</p> : <ul className="space-y-3 lg:max-h-[620px] lg:overflow-y-auto lg:pr-1">{results.map(place => <li key={place.id} className="overflow-hidden rounded-2xl border border-slate-200"><div className="grid grid-cols-1 sm:grid-cols-[minmax(180px,240px)_minmax(0,1fr)]"><PlacePhoto session={session} placeId={place.id} name={place.name} className="h-44" /><button type="button" onClick={() => { setSelectedId(place.id); setMobileView('map') }} aria-pressed={selectedId === place.id} className={`min-w-0 w-full p-3 text-left transition-colors ${selectedId === place.id ? 'bg-teal-50' : 'hover:bg-slate-50'}`}><span className="break-words font-semibold text-slate-950">{place.name}</span><span className="mt-1 block line-clamp-3 text-xs text-slate-600">{place.address ?? text('Address not available')}</span><span className="mt-2 block text-xs text-slate-500">{placeCategory(place.category)}</span></button></div><div className="flex flex-wrap gap-2 border-t border-slate-100 p-3"><Button type="button" size="sm" variant="outline" className="min-h-11" disabled={save.isPending} onClick={() => { setSavedMessage(''); save.mutate(place.id) }}>{text('Save for later')}</Button><Button type="button" size="sm" className="min-h-11 bg-[#075b60] text-white hover:bg-[#074a4f]" onClick={() => setAddPlaceId(place.id)}>{text('Add to trip')}</Button></div></li>)}</ul>}
      </section>
      <section className={`${mobileView === 'map' ? 'block' : 'hidden'} relative min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white lg:block`} aria-label={text('Explore map')}><div className="relative h-[360px] sm:h-[480px] lg:h-[640px]">{mapboxToken && (!searchedCenter || Math.abs(mapCenter[0]-searchedCenter.longitude)>0.002 || Math.abs(mapCenter[1]-searchedCenter.latitude)>0.002) && <Button type="button" className="absolute left-1/2 top-3 z-10 -translate-x-1/2 shadow-md" disabled={places.isPending} onClick={searchArea}>{text('Search this map area')}</Button>}<MapboxMap renderSelectedPlace={place => <MapPlaceCard session={session} name={place.name} placeId={place.id} address={results.find(item => item.id === place.id)?.address} />} center={center} places={results} selectedId={selectedId} onSelect={setSelectedId} onCenterChange={setMapCenter} visible={mobileView === 'map'} /></div>{selected && <div className="border-t border-slate-200 p-4"><h3 className="font-semibold text-slate-950">{selected.name}</h3><p className="text-sm text-slate-600">{selected.address ?? text('Address unavailable')}</p><div className="mt-3 flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={save.isPending} onClick={() => { setSavedMessage(''); save.mutate(selected.id) }}>{save.isPending ? text('Saving…') : text('Save for later')}</Button><Button type="button" className="bg-[#075b60] text-white hover:bg-[#074a4f]" onClick={() => setAddPlaceId(selected.id)}>{text('Add to trip')}</Button></div></div>}</section>
    </div>
    {savedMessage && <p role="status" className="text-sm text-teal-900">{text(savedMessage)}</p>}
    {searchedCenter && <p className="text-xs text-slate-500">{text('Place data:')} © OpenStreetMap contributors · Geoapify. {text('Map tiles:')} © Mapbox.</p>}
  </div>
}
