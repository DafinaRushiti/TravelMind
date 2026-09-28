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

it('prepares automatic-mode review without applying the trip', async () => {
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ proposal }) })
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><NewTripConfirmation session={session} trip={trip} dayPlan={dayPlan} autoPrepare onSaved={jest.fn()} /></MemoryRouter></QueryClientProvider>)
  expect(await screen.findByRole('button', { name: 'Confirm and create trip' })).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/apply'), expect.anything())
})

it('requires an explicit walking-limit choice before preparing an over-limit draft', async () => {
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ proposal }) })
  global.fetch = fetchMock
  const onEdit = jest.fn()
  const plan = { ...dayPlan, max_walking_km: 2, route: { distanceMeters: 2560, durationSeconds: 1800, geometry: { type: 'LineString' as const, coordinates: [[2.17, 41.4], [2.18, 41.4]] as [number, number][] } } }
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><NewTripConfirmation session={session} trip={trip} dayPlans={[plan]} autoPrepare onEdit={onEdit} onSaved={jest.fn()} /></MemoryRouter></QueryClientProvider>)
  expect(fetchMock).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Prepare final review' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Edit stops in Plan' }))
  expect(onEdit).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Allow 2.6 km on 2028-02-28' }))
  await screen.findByRole('button', { name: 'Confirm and create trip' })
  const payload = JSON.parse(fetchMock.mock.calls[0][1].body)
  expect(payload.days[0].max_walking_km).toBe(2.6)
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it('offers a new acceptance when final route verification measures a longer distance', async () => {
  global.fetch = jest.fn()
    .mockResolvedValueOnce({ ok: false, json: async () => ({ error: { code: 'WALKING_LIMIT_UNVERIFIED', message: 'Updated route is 4 km.', details: { day_date: '2028-02-28', distance_meters: 4000 } } }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ proposal }) })
  const plan = { ...dayPlan, max_walking_km: 2, route: { distanceMeters: 2600, durationSeconds: 1800, geometry: { type: 'LineString' as const, coordinates: [[2.17, 41.4], [2.18, 41.4]] as [number, number][] } } }
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><NewTripConfirmation session={session} trip={trip} dayPlans={[plan]} autoPrepare onSaved={jest.fn()} /></MemoryRouter></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Allow 2.6 km on 2028-02-28' }))
  const accept = await screen.findByRole('button', { name: 'Allow 4.0 km on 2028-02-28' })
  expect(screen.getByRole('button', { name: 'Prepare final review' })).toBeDisabled()
  fireEvent.click(accept)
  fireEvent.click(screen.getByRole('button', { name: 'Prepare final review' }))
  await screen.findByRole('button', { name: 'Confirm and create trip' })
})

it('blocks confirmation of an expired snapshot and offers a status check', async () => {
  const expired = { ...proposal, expires_at: '2020-01-01T00:00:00Z' }
  const fetchMock = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/ai/new-trip/proposals')
    ? { ok: true, json: async () => ({ proposal: expired }) }
    : { ok: true, json: async () => ({ proposal: expired }) })
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><NewTripConfirmation session={session} trip={trip} dayPlan={dayPlan} onSaved={jest.fn()} /></MemoryRouter></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Prepare final review' }))
  expect(await screen.findByText(/This review expired/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm and create trip' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Check save status' }))
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/api/ai/new-trip/proposals/${proposal.id}`), expect.anything()))
  expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/apply'), expect.anything())
})

it('prepares an exact multi-day snapshot from edited day plans before saving', async () => {
  const second = { ...dayPlan, day_date: '2028-02-29', items: [{ ...dayPlan.items[0], place_id: 'geo-2', name: 'Park', start_time: '11:00' }] }
  const multiTrip = { ...trip, days: [...trip.days, { date: '2028-02-29', day_number: 2 }] }
  const multiProposal = { ...proposal, end_date: '2028-02-29', multi_day_operations: [
    { ...proposal.operations[0], dayDate: '2028-02-28' }, { placeId: 'geo-2', name: 'Park', startTime: '11:00', durationMinutes: 60, dayDate: '2028-02-29' },
  ] }
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ proposal: multiProposal }) })
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><NewTripConfirmation session={session} trip={multiTrip} dayPlans={[dayPlan, second]} onSaved={jest.fn()} /></MemoryRouter></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Prepare final review' }))
  expect(await screen.findByText(/2028-02-29 · 11:00 · Park/)).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/new-trip/multi-day-proposals', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ title: 'Barcelona trip', destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-02-29', days: [
      { date: '2028-02-28', max_walking_km: null, max_leg_meters: null, items: [{ place_id: 'geo-1', start_time: '09:00', duration_minutes: 60 }] },
      { date: '2028-02-29', max_walking_km: null, max_leg_meters: null, items: [{ place_id: 'geo-2', start_time: '11:00', duration_minutes: 60 }] },
    ], fixed_commitments: [] }),
  }))
  expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/apply'), expect.anything())
})
