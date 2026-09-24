import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { NewTripConfirmation } from './NewTripConfirmation'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session
const trip = { destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' as const, timezone: 'Europe/Madrid' }, days: [{ date: '2028-02-28', day_number: 1 }], saved: false as const }
const dayPlan = { destination: trip.destination, day_date: '2028-02-28', items: [{ place_id: 'geo-1', name: 'Museum', address: 'Barcelona', latitude: 41.4, longitude: 2.17, start_time: '09:00', duration_minutes: 60, duration_is_suggestion: true as const }], route: null, route_unavailable: false, saved: false as const }
const proposal = { id: '00000000-0000-4000-8000-000000000001', title: 'Barcelona trip', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-02-28', day_date: '2028-02-28', expires_at: '2028-02-28T12:00:00Z', status: 'pending', trip_id: null, operations: [{ placeId: 'geo-1', name: 'Museum', startTime: '09:00', durationMinutes: 60 }] }

it('shows the exact server proposal and only saves on explicit confirmation', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/ai/new-trip/proposals') ? { ok: true, json: async () => ({ proposal }) } : { ok: true, json: async () => ({ proposal: { id: proposal.id, status: 'applied', trip_id: '00000000-0000-4000-8000-000000000002' } }) })
  global.fetch = fetchMock
  const onSaved = jest.fn()
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><NewTripConfirmation session={session} trip={trip} dayPlan={dayPlan} onSaved={onSaved} /></MemoryRouter></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Prepare final review' }))
  expect(await screen.findByRole('button', { name: 'Confirm and create trip' })).toBeInTheDocument()
  expect(screen.getByText(/09:00 · Museum/)).toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/apply'), expect.anything())
  fireEvent.click(screen.getByRole('button', { name: 'Confirm and create trip' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
  expect(screen.getByRole('link', { name: 'Open your trip' })).toHaveAttribute('href', '/trips/00000000-0000-4000-8000-000000000002')
})
