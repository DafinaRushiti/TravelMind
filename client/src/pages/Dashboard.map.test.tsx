import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { Dashboard } from './Dashboard'
import { destinationDate } from '../services/dashboard-selection'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('../lib/mapbox-config', () => ({ mapboxToken: 'pk.test' }))
jest.mock('../components/MapboxMap', () => ({ MapboxMap: ({ places, onSelect, route }: { places: { id: string }[]; onSelect: (id: string) => void; route?: unknown }) =>
  places.length ? <div><button onClick={() => onSelect(places[0].id)}>Select saved stop</button>{Boolean(route) && <span>Verified route</span>}</div> : <div>No markers</div> }))

const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session
const today = destinationDate('Europe/Madrid', new Date())
const trip = { id: 'trip-1', title: 'My Barcelona trip', destination_name: 'Barcelona', destination_country: 'Spain',
  destination_timezone: 'Europe/Madrid', start_date: today, end_date: today, status: 'draft', revision: 0 }
const stop = { id: 'stop-1', title: 'Real saved stop', start_time: '10:00', duration_minutes: 60,
  place_latitude: 41.4, place_longitude: 2.17, place_address: 'Barcelona, Spain' }

function renderDashboard() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><Dashboard session={session} /></MemoryRouter></QueryClientProvider>)
}

it('shows the owned trip and its actual day stops, not Barcelona samples', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => ({
    ok: true, json: async () => url.includes('/itinerary') ? { trip, days: [{ id: 'day-1', date: today, day_number: 1, items: [stop] }] }
      : { trips: [trip], hasMore: false },
  }))
  global.fetch = fetchMock
  renderDashboard()
  expect(await screen.findByText('Real saved stop')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: "Today's plan" })).toBeInTheDocument()
  fireEvent.click(await screen.findByRole('button', { name: 'Select saved stop' }))
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/trips?page=1',
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer test-token' }) }))
  expect(screen.queryByText(/Sample collection|Sample plan/)).not.toBeInTheDocument()
})

it('offers planning without inventing a trip when the account is empty', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ trips: [], hasMore: false }) })
  renderDashboard()
  expect(await screen.findByText('No upcoming trip yet')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Plan with AI Guide' })).toHaveAttribute('href', '/ai-guide')
  await waitFor(() => expect(global.fetch).toHaveBeenCalledWith('http://localhost:3000/api/favorites?page=1', expect.any(Object)))
})

it('switches between owned trips without mixing their stops', async () => {
  const secondTrip = { ...trip, id: 'trip-2', title: 'Paris visit', destination_name: 'Paris', destination_country: 'France', destination_timezone: 'Europe/Paris' }
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({
    ok: true, json: async () => url.includes('/trips/trip-2/itinerary')
      ? { trip: secondTrip, days: [{ id: 'day-2', date: today, day_number: 1, items: [{ ...stop, id: 'stop-2', title: 'Paris museum' }] }] }
      : url.includes('/trips/trip-1/itinerary')
        ? { trip, days: [{ id: 'day-1', date: today, day_number: 1, items: [stop] }] }
        : { trips: [trip, secondTrip], hasMore: false },
  }))
  renderDashboard()
  expect(await screen.findByText('Real saved stop')).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Switch trip'), { target: { value: 'trip-2' } })
  expect(await screen.findByText('Paris museum')).toBeInTheDocument()
  expect(screen.queryByText('Real saved stop')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Continue planning' })).toHaveAttribute('href', '/ai-guide?trip=trip-2&day=day-2')
  expect(screen.getByRole('link', { name: 'Start Journey' })).toHaveAttribute('href', '/ai-guide?trip=trip-2&day=day-2&journey=start')
  expect(screen.getByRole('link', { name: 'View trip' })).toHaveAttribute('href', '/trips/trip-2?day=day-2')
})

it('shows a verified walking route only from the selected saved day', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({
    ok: true, json: async () => url.includes('/route') ? { route: { distanceMeters: 1800, durationSeconds: 1200, geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.41]] } } }
      : url.includes('/itinerary') ? { trip, days: [{ id: 'day-1', date: today, day_number: 1, items: [stop, { ...stop, id: 'stop-2', title: 'Second stop', place_longitude: 2.18 }] }] }
        : { trips: [trip], hasMore: false },
  }))
  renderDashboard()
  expect(await screen.findByText(/Walking route: 1.8 km/)).toBeInTheDocument()
  expect(await screen.findByText('Verified route')).toBeInTheDocument()
})
