import { render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { TripDetailsPage } from './TripDetailsPage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { user: { id: 'user' }, access_token: 'test' } as unknown as Session
const origin = { name: 'Hotel', latitude: 45, longitude: 9, return_to_origin: true }
const items = ['Museum', 'Cafe'].map((title, index) => ({ id: `stop-${index}`, title, position: index, start_time: null, duration_minutes: null, notes: null, is_fixed: false, place_latitude: 45 + index * .001, place_longitude: 9 }))
function show(single = false) {
  const stops = single ? items.slice(0, 1) : items
  const legs = [{ distanceMeters: 100, durationSeconds: 60 }, { distanceMeters: 500, durationSeconds: 300 }, { distanceMeters: 900, durationSeconds: 540 }].slice(0, single ? 2 : 3)
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/itinerary') ? { trip: { id: 'trip', title: 'Milan', start_date: '2030-05-10', end_date: '2030-05-10', revision: 1 }, days: [{ id: 'day', day_number: 1, date: '2030-05-10', items: stops }] } : url.endsWith('/origin') ? { origin } : url.endsWith('/route') ? { origin, route: { distanceMeters: single ? 600 : 1500, durationSeconds: single ? 360 : 900, legs, stopIds: stops.map(stop => stop.id), provider: 'Mapbox' } } : url.endsWith('/journey') ? { journey: null, itineraryChanged: false } : { favorites: [], hasMore: false } }))
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><TripDetailsPage session={session} workspaceTripId="trip" /></MemoryRouter></QueryClientProvider>)
}
it('renders hotel and return walks and the correct between-stop leg in Plan', async () => {
  show()
  expect(await screen.findByText(/Walking: 1.5 km/)).toBeInTheDocument()
  expect(within(screen.getByLabelText('From Hotel')).getByText(/Walk 1 min/)).toBeInTheDocument()
  expect(within(screen.getByLabelText('Walk between stops')).getByText(/Walk 5 min/)).toBeInTheDocument()
  expect(within(screen.getByLabelText('Return to Hotel')).getByText(/Walk 9 min/)).toBeInTheDocument()
})
it('requests and displays a route with one stop and a hotel', async () => {
  show(true)
  expect(await screen.findByText(/Walking: 0.6 km/)).toBeInTheDocument()
  expect(within(screen.getByLabelText('From Hotel')).getByText(/Walk 1 min/)).toBeInTheDocument()
  expect(within(screen.getByLabelText('Return to Hotel')).getByText(/Walk 5 min/)).toBeInTheDocument()
})
