import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link } from 'react-router-dom'
import { authenticatedRequest } from '../services/authenticated-api'
import { mapboxToken } from '../lib/mapbox-config'
import type { MapPlace } from '../components/MapboxMap'
import { PlacePhoto } from '../components/PlacePhoto'

const MapboxMap = lazy(() => import('../components/MapboxMap').then(module => ({ default: module.MapboxMap })))

type Category = 'All' | 'Architecture' | 'Food & Drink' | 'Parks & Beaches'
type Place = { name: string; category: Exclude<Category, 'All'>; description: string; image: string; x: string; y: string; color: string }

const places: Place[] = [
  { name: 'Sagrada Família', category: 'Architecture', description: "Gaudí's landmark basilica and a Barcelona icon.", image: '/images/sagrada-familia-sample.png', x: '53%', y: '33%', color: 'coral' },
  { name: 'Park Güell', category: 'Parks & Beaches', description: 'Colorful mosaics, gardens, and city views.', image: '/images/barcelona-auth.png', x: '31%', y: '23%', color: 'green' },
  { name: 'Barceloneta Beach', category: 'Parks & Beaches', description: 'Sea air and a walk by the Mediterranean.', image: '/images/barceloneta-sample.png', x: '79%', y: '74%', color: 'blue' },
  { name: 'Gothic Quarter', category: 'Architecture', description: 'Narrow streets and centuries of history.', image: '/images/gothic-quarter-sample.png', x: '61%', y: '63%', color: 'violet' },
  { name: 'Lunch stop', category: 'Food & Drink', description: 'A sample lunch break for the day plan.', image: '/images/barcelona-auth.png', x: '69%', y: '44%', color: 'amber' },
]
const plan = [
  { time: '09:00', name: 'Sagrada Família', detail: 'Explore the landmark basilica' },
  { time: '12:30', name: 'Lunch break', detail: 'Time to try local food' },
  { time: '15:00', name: 'Gothic Quarter', detail: 'Wander through the old town' },
]

type MapCategory = 'sights' | 'restaurants' | 'cafes' | 'parks'
type RealPlace = MapPlace & { address: string | null }
const mapCategories: MapCategory[] = ['sights', 'restaurants', 'cafes', 'parks']
const barcelona: [number, number] = [2.1734, 41.3851]

function DashboardMap({ session }: { session: Session }) {
  const [category, setCategory] = useState<MapCategory>('sights')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const search = useQuery({
    queryKey: ['dashboard-places', session.user.id, category],
    queryFn: ({ signal }) => authenticatedRequest<{ places: RealPlace[] }>(session, `/api/places/search?lon=${barcelona[0]}&lat=${barcelona[1]}&category=${category}`, { signal }),
    enabled: Boolean(mapboxToken),
    retry: false,
  })
  const realPlaces = search.data?.places ?? []
  const selected = realPlaces.find(place => place.id === selectedId)

  return <section className="map-card" aria-labelledby="map-heading">
    <div className="map-toolbar">
      <div><h2 id="map-heading">Explore Barcelona</h2><p>Real nearby places · routes arrive in a later phase</p></div>
      <Link to="/explore" className="text-sm font-semibold text-teal-800 hover:underline">Explore more</Link>
    </div>
    <div className="map-filters" role="group" aria-label="Filter nearby places">
      {mapCategories.map(item => <button key={item} type="button" className={item === category ? 'filter-chip is-active' : 'filter-chip'} aria-pressed={item === category} onClick={() => { setCategory(item); setSelectedId(null) }}>{item}</button>)}
    </div>
    <div className="h-[370px] sm:h-[440px] lg:h-[410px]">
      <Suspense fallback={<p role="status" className="p-5 text-slate-600">Loading map…</p>}><MapboxMap center={barcelona} places={realPlaces} selectedId={selectedId} onSelect={setSelectedId} onCenterChange={() => undefined} /></Suspense>
    </div>
    {!mapboxToken ? <p role="status" className="p-3 text-sm text-amber-800">Add a public Mapbox token to client/.env to load the map.</p> : search.isPending ? <p role="status" className="p-3 text-sm text-slate-600">Finding places near Barcelona…</p> : search.isError ? <p role="alert" className="p-3 text-sm text-red-700">Could not load nearby places. <button className="underline" onClick={() => void search.refetch()}>Try again</button></p> : realPlaces.length === 0 ? <p className="p-3 text-sm text-slate-600">No {category} found nearby.</p> : selected ? <div className="flex flex-wrap items-center gap-3 p-3"><PlacePhoto session={session} placeId={selected.id} name={selected.name} className="h-20 w-28 rounded-lg" /><p className="min-w-0 text-sm text-slate-700"><strong>{selected.name}</strong>{selected.address ? ` · ${selected.address}` : ''}</p></div> : <p className="p-3 text-sm text-slate-600">Select a marker to inspect a place.</p>}
    <p className="px-3 pb-3 text-xs text-slate-500">Place data: © OpenStreetMap contributors · Geoapify. Map tiles: © Mapbox.</p>
  </section>
}

function RecommendedPlaces() {
  return <section className="recommendations card-surface" aria-labelledby="recommended-heading">
    <div className="section-heading"><div><h2 id="recommended-heading">Recommended places</h2><p>Sample places to spark your Barcelona plans</p></div><span className="sample-pill">Sample collection</span></div>
    <div className="place-grid">{places.slice(0, 3).map((place) => <article className="place-card" key={place.name}><img src={place.image} alt={place.name} loading="lazy" /><div className="place-copy"><span>{place.category}</span><h3>{place.name}</h3><p>{place.description}</p></div></article>)}</div>
  </section>
}

function TripPanel() {
  return <section className="trip-panel card-surface" aria-labelledby="trip-heading">
    <div className="trip-heading"><span className="panel-icon" aria-hidden="true">▣</span><div><span className="eyebrow">My sample trip</span><h2 id="trip-heading">Apr 12 – Apr 16, 2027</h2></div></div>
    <div className="section-heading plan-heading"><div><h3>Today's plan</h3><p>Monday, Apr 12 · Barcelona local time</p></div><span className="sample-pill">Sample plan</span></div>
    <ol className="plan-list">{plan.map((stop) => <li key={stop.time}><span className="plan-dot" aria-hidden="true" /><time>{stop.time}</time><div><strong>{stop.name}</strong><span>{stop.detail}</span></div></li>)}</ol>
    <p className="panel-footnote">Trip editing becomes available in a later phase.</p>
  </section>
}

function GuidePanel() {
  return <section className="guide-panel card-surface" aria-labelledby="guide-heading">
    <div className="section-heading"><div><span className="eyebrow">A little inspiration</span><h2 id="guide-heading">AI Guide ✦</h2></div><span className="sample-pill">Preview</span></div>
    <p className="guide-question">“What could I do near the old town?”</p>
    <div className="guide-answer"><p>Here are a few sample ideas for a relaxed afternoon:</p><ol><li>See Barcelona Cathedral</li><li>Pause at Plaça Reial</li><li>Explore the streets of El Born</li></ol></div>
    <p className="panel-footnote">Live AI suggestions arrive in a later phase.</p>
  </section>
}

export function Dashboard({ session }: { session: Session }) {
  return <div className="dashboard" aria-labelledby="dashboard-heading">
    <div className="dashboard-main">
      <section className="destination-hero" aria-labelledby="dashboard-heading"><img src="/images/sagrada-familia-sample.png" alt="Sagrada Família in Barcelona" /><div className="destination-copy"><span className="eyebrow">Your next adventure · Sample destination</span><h1 id="dashboard-heading">Barcelona <span>Spain</span></h1><p>Architecture, Mediterranean light, and neighborhood streets to explore at your own pace.</p><span className="hero-tag">Explore more. Live brighter.</span></div></section>
      <DashboardMap session={session} /><RecommendedPlaces />
    </div>
    <aside className="dashboard-rail" aria-label="Trip and guide previews"><TripPanel /><GuidePanel /></aside>
  </div>
}
