import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { TripPlaceDiscovery } from './TripPlaceDiscovery'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session
const preview = { destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' as const, timezone: 'Europe/Madrid' }, days: [{ date: '2028-02-28', day_number: 1 }], saved: false as const }

it('shows verified candidates and keeps inclusion in an unsaved preview', async () => {
  const places = Array.from({ length: 4 }, (_, index) => ({ id: `poi-${index}`, name: `Place ${index}`, latitude: 41.4, longitude: 2.17, category: 'tourism.sights', address: null, provider: 'Geoapify', attribution: '© OpenStreetMap contributors · Geoapify' }))
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ places }) })
  global.fetch = fetchMock
  const onInclude = jest.fn()
  const onView = jest.fn()
  render(<QueryClientProvider client={new QueryClient()}><TripPlaceDiscovery session={session} preview={preview} included={[]} onInclude={onInclude} onView={onView} onOptions={jest.fn()} /></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Find places' }))
  expect(await screen.findByText('Place 0')).toBeInTheDocument()
  expect(screen.queryByText('Place 3')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show another' }))
  expect(screen.getByText('Place 3')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'View on map' }))
  expect(onView).toHaveBeenCalledWith(places[3])
  fireEvent.click(screen.getByRole('button', { name: 'Include in preview' }))
  expect(onInclude).toHaveBeenCalledWith(places[3])
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/places/discover', expect.objectContaining({ method: 'POST', body: JSON.stringify({ destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-02-28', category: 'sights' }) })))
  expect(fetchMock.mock.calls.filter(([url]: [string]) => url.endsWith('/api/places/discover'))).toHaveLength(1)
})

it.each([['Museums & culture', 'museums'], ['Beaches', 'beaches']])('discovers %s without saving a trip', async (label, category) => {
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ places: [] }) })
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient()}><TripPlaceDiscovery session={session} preview={preview} included={[]} onInclude={jest.fn()} onView={jest.fn()} onOptions={jest.fn()} /></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: label }))
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/places/discover', expect.objectContaining({ body: expect.stringContaining(`"category":"${category}"`) })))
  expect(screen.getByText(/No more .* found near this city center/)).toBeInTheDocument()
})
