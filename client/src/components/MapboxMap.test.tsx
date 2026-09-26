import { fireEvent, render } from '@testing-library/react'
import mapboxgl from 'mapbox-gl'
import { MapboxMap, type MapPlace } from './MapboxMap'

jest.mock('../lib/mapbox-config', () => ({ mapboxToken: 'pk.test' }))
jest.mock('mapbox-gl', () => ({
  __esModule: true,
  default: {
    Map: jest.fn().mockImplementation(() => ({
      addControl: jest.fn(), on: jest.fn(), getCenter: jest.fn(() => ({ lng: 2.18, lat: 41.4 })),
      getZoom: jest.fn(() => 12), flyTo: jest.fn(), resize: jest.fn(), remove: jest.fn(),
      isStyleLoaded: jest.fn(() => true), getLayer: jest.fn(), getSource: jest.fn(), addSource: jest.fn(), addLayer: jest.fn(),
      removeLayer: jest.fn(), removeSource: jest.fn(), off: jest.fn(), fitBounds: jest.fn(),
    })),
    LngLatBounds: jest.fn().mockImplementation(() => ({ extend: jest.fn().mockReturnThis() })),
    NavigationControl: jest.fn(),
    Marker: jest.fn().mockImplementation(({ element }: { element: HTMLElement }) => ({
      getElement: () => element, setLngLat: jest.fn().mockReturnThis(),
      addTo: jest.fn().mockReturnThis(), remove: jest.fn(),
    })),
    Popup: jest.fn().mockImplementation(() => ({
      setLngLat: jest.fn().mockReturnThis(), setDOMContent: jest.fn().mockReturnThis(),
      addTo: jest.fn().mockReturnThis(), remove: jest.fn(),
    })),
  },
}))

const places: MapPlace[] = [{ id: 'poi-1', name: 'Sagrada Familia', longitude: 2.1744, latitude: 41.4036 }]

it('connects Mapbox markers, map movement, selection, popup, and cleanup', () => {
  const onSelect = jest.fn()
  const onCenterChange = jest.fn()
  const { rerender, unmount } = render(<MapboxMap center={[2.17, 41.39]} places={places} selectedId={null} onSelect={onSelect} onCenterChange={onCenterChange} />)
  expect(mapboxgl.Map).toHaveBeenCalledWith(expect.objectContaining({ style: 'mapbox://styles/mapbox/streets-v12', center: [2.17, 41.39] }))
  const map = jest.mocked(mapboxgl.Map).mock.results[0].value as mapboxgl.Map
  const marker = jest.mocked(mapboxgl.Marker).mock.results[0].value as mapboxgl.Marker
  fireEvent.click(marker.getElement())
  expect(onSelect).toHaveBeenCalledWith('poi-1')
  const moveEnd = jest.mocked(map.on).mock.calls.find(([event]) => event === 'moveend')?.[1] as (() => void) | undefined
  moveEnd?.()
  expect(onCenterChange).toHaveBeenCalledWith([2.18, 41.4])

  rerender(<MapboxMap center={[2.17, 41.39]} places={places} selectedId="poi-1" onSelect={onSelect} onCenterChange={onCenterChange} />)
  expect(mapboxgl.Popup).toHaveBeenCalledTimes(1)
  expect(map.flyTo).toHaveBeenCalledWith({ center: [2.1744, 41.4036], zoom: 14 })
  unmount()
  expect(map.remove).toHaveBeenCalledTimes(1)
})

it('draws a real walking route and keeps its bounds visible', () => {
  const route = { type: 'LineString' as const, coordinates: [[2.17, 41.39], [2.18, 41.4]] as [number, number][] }
  render(<MapboxMap center={[2.17, 41.39]} places={places} selectedId="poi-1" onSelect={jest.fn()} onCenterChange={jest.fn()} route={route} />)
  const map = jest.mocked(mapboxgl.Map).mock.results.at(-1)?.value as mapboxgl.Map
  expect(map.addSource).toHaveBeenCalledWith('travelmind-walking-route', expect.objectContaining({ type: 'geojson' }))
  expect(map.addLayer).toHaveBeenCalledWith(expect.objectContaining({ id: 'travelmind-walking-route', type: 'line' }))
  expect(map.fitBounds).toHaveBeenCalled()
  expect(map.flyTo).not.toHaveBeenCalled()
})

it('does not access route layers after map destruction when leaving a page', () => {
  const route = { type: 'LineString' as const, coordinates: [[2.17, 41.39], [2.18, 41.4]] as [number, number][] }
  const { unmount } = render(<MapboxMap center={[2.17, 41.39]} places={places} selectedId={null} onSelect={jest.fn()} onCenterChange={jest.fn()} route={route} />)
  const map = jest.mocked(mapboxgl.Map).mock.results.at(-1)?.value as mapboxgl.Map
  jest.mocked(map.remove).mockImplementation(() => {
    jest.mocked(map.getLayer).mockImplementation(() => { throw new Error('Map destroyed') })
    return map
  })
  expect(() => unmount()).not.toThrow()
})

it('renders custom place content in the popup and keeps marker clicks from closing it', () => {
  const onSelect = jest.fn()
  const bubble = jest.fn()
  const { container, rerender } = render(<MapboxMap center={[2.17, 41.39]} places={places} selectedId={null} onSelect={onSelect} onCenterChange={jest.fn()} renderSelectedPlace={place => <div>{place.name}<img alt="Place preview" src="/fixture.jpg" /></div>} />)
  const marker = jest.mocked(mapboxgl.Marker).mock.results.at(-1)?.value as mapboxgl.Marker
  container.appendChild(marker.getElement())
  container.addEventListener('click', bubble)
  fireEvent.click(marker.getElement())
  expect(onSelect).toHaveBeenCalledWith('poi-1')
  expect(bubble).not.toHaveBeenCalled()
  rerender(<MapboxMap center={[2.17, 41.39]} places={places} selectedId="poi-1" onSelect={onSelect} onCenterChange={jest.fn()} renderSelectedPlace={place => <div>{place.name}<img alt="Place preview" src="/fixture.jpg" /></div>} />)
  const popup = jest.mocked(mapboxgl.Popup).mock.results.at(-1)?.value as mapboxgl.Popup
  const content = jest.mocked(popup.setDOMContent).mock.calls[0][0] as HTMLElement
  expect(content.textContent).toContain('Sagrada Familia')
  expect(content.querySelector('img')).toHaveAttribute('alt', 'Place preview')
  expect(mapboxgl.Popup).toHaveBeenLastCalledWith(expect.objectContaining({ closeOnClick: false }))
})
