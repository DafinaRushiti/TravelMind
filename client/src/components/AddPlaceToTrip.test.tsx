import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { AddPlaceToTrip } from './AddPlaceToTrip'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session

it('adds a discovered place to a chosen trip day without saving it as a favorite', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [{ id: 'trip-a', title: 'Paris', destination_name: 'Paris' }] }) }
    if (url.endsWith('/api/trips/trip-a/itinerary')) return { ok: true, json: async () => ({ trip: { revision: 3 }, days: [{ id: 'day-a', day_number: 1, date: '2026-10-01' }] }) }
    return { ok: true, status: 201, json: async () => ({ item: { id: 'item-a' } }) }
  })
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><MemoryRouter><AddPlaceToTrip session={session} placeId="geo-place-a" placeName="City museum" onClose={() => undefined} /></MemoryRouter></QueryClientProvider>)
  await screen.findByRole('option', { name: 'Paris · Paris' })
  fireEvent.change(screen.getByRole('combobox', { name: 'Choose trip' }), { target: { value: 'trip-a' } })
  await screen.findByRole('option', { name: /Day 1/ })
  fireEvent.change(screen.getByRole('combobox', { name: 'Choose day' }), { target: { value: 'day-a' } })
  fireEvent.click(screen.getByRole('button', { name: 'Add to day' }))
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/trip-days/day-a/places', expect.objectContaining({ method: 'POST', body: JSON.stringify({ place_id: 'geo-place-a', expected_revision: 3 }) })))
  expect(await screen.findByText(/Added to your trip/)).toBeInTheDocument()
  expect(fetchMock.mock.calls.some(([url]: [string]) => url.endsWith('/api/favorites'))).toBe(false)
})

it('offers trips beyond the first page for direct addition', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [{ id: 'trip-a', title: 'First trip', destination_name: 'Paris' }], hasMore: true }) }
    if (url.endsWith('/api/trips?page=2')) return { ok: true, json: async () => ({ trips: [{ id: 'trip-b', title: 'Second trip', destination_name: 'Rome' }], hasMore: false }) }
    if (url.endsWith('/api/trips/trip-b/itinerary')) return { ok: true, json: async () => ({ trip: { revision: 1 }, days: [{ id: 'day-b', day_number: 1, date: '2026-10-01' }] }) }
    return { ok: true, status: 201, json: async () => ({ item: { id: 'item-b' } }) }
  })
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><AddPlaceToTrip session={session} placeId="geo-place-b" placeName="Museum" onClose={() => undefined} /></MemoryRouter></QueryClientProvider>)
  await screen.findByRole('option', { name: 'Second trip · Rome' })
  fireEvent.change(screen.getByRole('combobox', { name: 'Choose trip' }), { target: { value: 'trip-b' } })
  expect(await screen.findByRole('option', { name: /Day 1/ })).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/trips?page=2', expect.anything())
})
