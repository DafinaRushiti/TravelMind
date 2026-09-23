import { useState } from 'react'

type Category = 'All' | 'Architecture' | 'Food & Drink' | 'Parks & Beaches'
type Place = { name: string; category: Exclude<Category, 'All'>; description: string; image: string; x: string; y: string; color: string }

const places: Place[] = [
  { name: 'Sagrada Família', category: 'Architecture', description: "Gaudí's landmark basilica and a Barcelona icon.", image: '/images/sagrada-familia-sample.png', x: '53%', y: '33%', color: 'coral' },
  { name: 'Park Güell', category: 'Parks & Beaches', description: 'Colorful mosaics, gardens, and city views.', image: '/images/barcelona-auth.png', x: '31%', y: '23%', color: 'green' },
  { name: 'Barceloneta Beach', category: 'Parks & Beaches', description: 'Sea air and a walk by the Mediterranean.', image: '/images/barceloneta-sample.png', x: '79%', y: '74%', color: 'blue' },
  { name: 'Gothic Quarter', category: 'Architecture', description: 'Narrow streets and centuries of history.', image: '/images/gothic-quarter-sample.png', x: '61%', y: '63%', color: 'violet' },
  { name: 'Lunch stop', category: 'Food & Drink', description: 'A sample lunch break for the day plan.', image: '/images/barcelona-auth.png', x: '69%', y: '44%', color: 'amber' },
]
const categories: Category[] = ['All', 'Architecture', 'Food & Drink', 'Parks & Beaches']
const plan = [
  { time: '09:00', name: 'Sagrada Família', detail: 'Explore the landmark basilica' },
  { time: '12:30', name: 'Lunch break', detail: 'Time to try local food' },
  { time: '15:00', name: 'Gothic Quarter', detail: 'Wander through the old town' },
]

function MapPreview() {
  const [category, setCategory] = useState<Category>('All')
  const [selected, setSelected] = useState<Place | null>(places[3])
  const visible = category === 'All' ? places : places.filter((place) => place.category === category)

  return <section className="map-card" aria-labelledby="map-heading">
    <div className="map-toolbar">
      <div><h2 id="map-heading">Explore Barcelona</h2><p>Illustrative map · real places and routes arrive later</p></div>
      <span className="sample-pill">Map preview</span>
    </div>
    <div className="map-filters" role="group" aria-label="Filter sample places">
      {categories.map((item) => <button key={item} type="button" className={item === category ? 'filter-chip is-active' : 'filter-chip'} aria-pressed={item === category} onClick={() => { setCategory(item); setSelected(null) }}>{item}</button>)}
    </div>
    <div className="demo-map" role="group" aria-label="Illustrative Barcelona map with sample place markers; not for navigation">
      <div className="map-park park-one" /><div className="map-park park-two" /><div className="map-water" />
      <span className="district district-gracia">GRÀCIA</span><span className="district district-eixample">EIXAMPLE</span><span className="district district-born">EL BORN</span><span className="sea-label">Mediterranean Sea</span>
      {visible.map((place) => <button key={place.name} type="button" className={`map-pin pin-${place.color}`} style={{ left: place.x, top: place.y }} aria-label={`Show ${place.name} sample place`} onClick={() => setSelected(place)}><span aria-hidden="true">⌖</span></button>)}
      {selected && visible.includes(selected) && <div className="map-popup"><img src={selected.image} alt="" /><div><strong>{selected.name}</strong><span>{selected.category}</span></div><button type="button" onClick={() => setSelected(null)} aria-label="Close place preview">×</button></div>}
      <span className="map-note">Sample map · not for navigation</span>
    </div>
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

export function Dashboard() {
  return <div className="dashboard" aria-labelledby="dashboard-heading">
    <div className="dashboard-main">
      <section className="destination-hero" aria-labelledby="dashboard-heading"><img src="/images/sagrada-familia-sample.png" alt="Sagrada Família in Barcelona" /><div className="destination-copy"><span className="eyebrow">Your next adventure · Sample destination</span><h1 id="dashboard-heading">Barcelona <span>Spain</span></h1><p>Architecture, Mediterranean light, and neighborhood streets to explore at your own pace.</p><span className="hero-tag">Explore more. Live brighter.</span></div></section>
      <MapPreview /><RecommendedPlaces />
    </div>
    <aside className="dashboard-rail" aria-label="Trip and guide previews"><TripPanel /><GuidePanel /></aside>
  </div>
}
