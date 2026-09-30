import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import mapboxgl from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'
import { mapboxToken } from '../lib/mapbox-config'
import { useUiCopy } from '../lib/ui-copy'
import { useLanguage } from '../lib/language'

export interface MapPlace { id: string; name: string; longitude: number; latitude: number; number?: number; kind?: 'origin' | 'finish' | 'origin-finish' }
export interface MapRoute { type: 'LineString'; coordinates: [number, number][] }

export function MapboxMap({ center, places, selectedId, onSelect, onCenterChange, route = null, visible = true, renderSelectedPlace, numbered = false }: {
  center: [number, number]; places: MapPlace[]; selectedId: string | null;
  onSelect: (id: string) => void; onCenterChange: (center: [number, number]) => void; route?: MapRoute | null; visible?: boolean;
  renderSelectedPlace?: (place: MapPlace) => ReactNode;
  numbered?: boolean;
}) {
  const text = useUiCopy()
  const { language } = useLanguage()
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<mapboxgl.Map | null>(null)
  const markerRefs = useRef<mapboxgl.Marker[]>([])
  const popupRef = useRef<mapboxgl.Popup | null>(null)
  const [popupContent] = useState(() => document.createElement('div'))
  const selectedPlace = places.find(place => place.id === selectedId)

  useEffect(() => {
    if (!mapboxToken || !containerRef.current) return
    const map = new mapboxgl.Map({
      accessToken: mapboxToken, container: containerRef.current,
      style: 'mapbox://styles/mapbox/streets-v12', center, zoom: 12,
    })
    map.addControl(new mapboxgl.NavigationControl(), 'bottom-right')
    map.on('moveend', () => { const next = map.getCenter(); onCenterChange([next.lng, next.lat]) })
    mapRef.current = map
    return () => { popupRef.current?.remove(); markerRefs.current.forEach(marker => marker.remove()); markerRefs.current = []; map.remove(); mapRef.current = null }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map || !route) return
    const draw = () => {
      if (map.getLayer('travelmind-walking-route')) map.removeLayer('travelmind-walking-route')
      if (map.getSource('travelmind-walking-route')) map.removeSource('travelmind-walking-route')
      map.addSource('travelmind-walking-route', { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: route } })
      map.addLayer({ id: 'travelmind-walking-route', type: 'line', source: 'travelmind-walking-route', paint: { 'line-color': '#087e8b', 'line-width': 5, 'line-opacity': 0.9 } })
      const bounds = route.coordinates.reduce((box, point) => box.extend(point), new mapboxgl.LngLatBounds(route.coordinates[0], route.coordinates[0]))
      map.fitBounds(bounds, { padding: 44, maxZoom: 15 })
    }
    map.on('load', draw)
    if (map.isStyleLoaded()) draw()
    return () => {
      // The map's owning effect destroys it first during unmount/StrictMode replay.
      // Route changes on a live map still remove the previous overlay.
      if (mapRef.current !== map) return
      map.off('load', draw)
      if (map.getLayer('travelmind-walking-route')) map.removeLayer('travelmind-walking-route')
      if (map.getSource('travelmind-walking-route')) map.removeSource('travelmind-walking-route')
    }
  }, [route])

  useEffect(() => { if (!route) mapRef.current?.flyTo({ center, zoom: 12 }) }, [center[0], center[1], route])

  useEffect(() => {
    if (!visible) return
    const frame = requestAnimationFrame(() => mapRef.current?.resize())
    return () => cancelAnimationFrame(frame)
  }, [visible])

  useEffect(() => {
    const container = containerRef.current
    if (!container || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => mapRef.current?.resize())
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    popupRef.current?.remove()
    popupRef.current = null
    markerRefs.current.forEach(marker => marker.remove())
    markerRefs.current = places.map((place, index) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = `size-9 rounded-full border-2 border-white shadow-lg ${place.kind?.startsWith('origin') ? 'bg-sky-700' : place.kind === 'finish' ? 'bg-orange-600' : place.id === selectedId ? 'bg-orange-500' : 'bg-teal-700'}`
      button.textContent = place.kind === 'origin-finish' ? 'S\u2691' : place.kind === 'origin' ? 'S' : place.kind === 'finish' ? '\u2691' : place.number !== undefined ? String(place.number) : numbered ? String(index + 1) : '?'
      button.style.fontWeight = '700'
      button.style.color = 'white'
      // Keep nearby markers clickable when the selected place popup overlaps them.
      button.style.zIndex = '1'
      button.setAttribute('aria-label', `${text(place.kind === 'origin-finish' ? 'Start and finish marker' : place.kind === 'origin' ? 'Start marker' : place.kind === 'finish' ? 'Finish marker' : 'Select')} ${place.name} ${text('on map')}`)
      button.addEventListener('click', event => { event.stopPropagation(); onSelect(place.id) })
      const marker = new mapboxgl.Marker({ element: button }).setLngLat([place.longitude, place.latitude]).addTo(map)
      // Mapbox assigns role="img" to custom marker elements; retain button semantics.
      button.setAttribute('role', 'button')
      return marker
    })
    const selected = places.find(place => place.id === selectedId)
    if (selected) {
      const content = renderSelectedPlace ? popupContent : document.createElement('div')
      content.className = 'font-semibold text-slate-900'
      if (!renderSelectedPlace) content.textContent = selected.name
      popupRef.current = new mapboxgl.Popup({ offset: 24, closeOnClick: false, maxWidth: '240px' }).setLngLat([selected.longitude, selected.latitude]).setDOMContent(content).addTo(map)
      if (!route) map.flyTo({ center: [selected.longitude, selected.latitude], zoom: Math.max(map.getZoom(), 14) })
    }
    return () => { popupRef.current?.remove(); popupRef.current = null; markerRefs.current.forEach(marker => marker.remove()); markerRefs.current = [] }
  }, [places, selectedId, onSelect, route, numbered, language])

  if (!mapboxToken) return <div role="status" className="grid h-full min-h-80 place-items-center bg-sky-50 p-6 text-center text-slate-700">{text('Map setup pending: add a public Mapbox token to client/.env and restart Vite.')}</div>
  return <><div ref={containerRef} className="h-full min-h-80 w-full" aria-label={text('Interactive map of search results')} />{selectedPlace && renderSelectedPlace && createPortal(renderSelectedPlace(selectedPlace), popupContent)}</>
}
