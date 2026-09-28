import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { WalkingDirections } from './WalkingDirections'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('./MapboxMap', () => ({ MapboxMap: () => <div>Walking route map</div> }))
const session = { user: { id: 'user' }, access_token: 'test-token' } as unknown as Session
const target = { id: 'stop', name: 'Duomo', latitude: 45.4642, longitude: 9.1916 }

it('asks for location only on demand and displays Mapbox walking steps inside the page', async () => {
  const locate = jest.fn((success: PositionCallback) => success({ coords: { latitude: 45.46, longitude: 9.19 } } as GeolocationPosition))
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: locate } })
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ directions: { distanceMeters: 180, durationSeconds: 150, geometry: { type: 'LineString', coordinates: [[9.19, 45.46], [9.1916, 45.4642]] }, steps: [{ instruction: 'Walk north on Via Torino', distanceMeters: 180, durationSeconds: 150 }] } }) })
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}><WalkingDirections session={session} tripId="trip" dayId="day" target={target} onBack={jest.fn()} /></QueryClientProvider>)
  expect(locate).not.toHaveBeenCalled()
  expect(fetchMock).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))
  expect(locate).toHaveBeenCalledTimes(1)
  expect(await screen.findByText('Walk north on Via Torino')).toBeInTheDocument()
  expect(screen.getByText('Walking route map')).toBeInTheDocument()
  expect(screen.getByText(/0.2 km/)).toBeInTheDocument()
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/trips/trip/days/day/directions', expect.objectContaining({ method: 'POST', body: JSON.stringify({ target_item_id: 'stop', position: { latitude: 45.46, longitude: 9.19 } }) })))
})

it('keeps a usable fallback when location permission is denied', () => {
  const locate = jest.fn((_success: PositionCallback, failure: PositionErrorCallback) => failure({ code: 1 } as GeolocationPositionError))
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: locate } })
  global.fetch = jest.fn()
  render(<QueryClientProvider client={new QueryClient()}><WalkingDirections session={session} tripId="trip" dayId="day" target={target} onBack={jest.fn()} /></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Use my location' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Location permission was denied')
  expect(screen.getByRole('link', { name: 'Open in maps app' })).toHaveAttribute('href', expect.stringContaining('destination=45.4642'))
  expect(global.fetch).not.toHaveBeenCalled()
})
