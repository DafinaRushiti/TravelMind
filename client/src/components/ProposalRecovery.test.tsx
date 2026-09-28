import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { ProposalRecovery } from './ProposalRecovery'
import { rememberProposal, storedProposal } from '../services/proposal-recovery'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session
const id = '00000000-0000-4000-8000-000000000001'
const newTrip = { id, status: 'pending', title: 'Barcelona trip', destination_name: 'Barcelona', start_date: '2028-02-28', end_date: '2028-03-01', day_date: '2028-02-28', expires_at: '2028-03-01T12:00:00Z', trip_id: null, operations: [{ placeId: 'geo-1', name: 'Museum', startTime: '09:00', durationMinutes: 60 }], schedule_reviews: [{ day_date: '2028-02-28', status: 'unverified', note: 'Mapbox walking route is unavailable.', totalWalkingMeters: null, totalWalkingMinutes: null }] }
function mount() { return render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><ProposalRecovery session={session} onSaved={jest.fn()} /></MemoryRouter></QueryClientProvider>) }

beforeEach(() => sessionStorage.clear())

it('shows the reviewed starting place and return choice when recovering confirmation', async () => {
  rememberProposal('user-a', { kind: 'new-trip', id })
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ proposal: { ...newTrip, origin: { name: 'Test Hotel', address: 'Barcelona', return_to_origin: true } } }) })
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Check new trip status' }))
  expect(await screen.findByText(/Start each day at Test Hotel/)).toHaveTextContent('Includes a return walk.')
})

it('recovers an exact new-trip snapshot after refresh and requires a status check before confirmation', async () => {
  rememberProposal('user-a', { kind: 'new-trip', id })
  const fetchMock = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/apply') ? { proposal: { status: 'applied' } } : { proposal: newTrip } }))
  global.fetch = fetchMock
  mount()
  expect(screen.queryByRole('button', { name: 'Confirm this exact proposal' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Check new trip status' }))
  expect(await screen.findByText(/09:00 · Museum/)).toBeInTheDocument()
  expect(screen.getByText(/Mapbox walking route is unavailable/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Confirm this exact proposal' }))
  await waitFor(() => expect(storedProposal('user-a', 'new-trip')).toBeNull())
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/api/ai/new-trip/proposals/${id}/apply`), expect.objectContaining({ method: 'POST' }))
})

it('shows an already-applied result and does not offer repeat confirmation', async () => {
  rememberProposal('user-a', { kind: 'new-trip', id })
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ proposal: { ...newTrip, status: 'applied', trip_id: '00000000-0000-4000-8000-000000000002' } }) })
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Check new trip status' }))
  expect(await screen.findByText(/Already saved/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open your trip' })).toHaveAttribute('href', '/trips/00000000-0000-4000-8000-000000000002')
  expect(screen.queryByRole('button', { name: 'Confirm this exact proposal' })).not.toBeInTheDocument()
  expect(storedProposal('user-b', 'new-trip')).toBeNull()
})

it('blocks an expired change and forgets a discarded local target', async () => {
  rememberProposal('user-a', { kind: 'itinerary', id })
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ proposal: { id, status: 'pending', trip_id: '00000000-0000-4000-8000-000000000002', expires_at: '2020-01-01T00:00:00Z', items: [{ day_id: 'day-1', date: '2028-02-28', favorite_id: 'favorite-1', name: 'Museum', address: 'Barcelona', start_time: '10:00', duration_minutes: 60 }] } }) })
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Check trip change status' }))
  expect(await screen.findByText(/This proposal expired/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm this exact proposal' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Forget local recovery target' }))
  expect(storedProposal('user-a', 'itinerary')).toBeNull()
})

it('rechecks an existing-trip change before offering the stored operations for confirmation', async () => {
  rememberProposal('user-a', { kind: 'itinerary', id })
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ proposal: { id, status: 'pending', trip_id: '00000000-0000-4000-8000-000000000002', expires_at: '2028-03-01T00:00:00Z', items: [{ day_id: 'day-1', date: '2028-02-28', favorite_id: 'favorite-1', name: 'Museum', address: 'Barcelona', start_time: '10:00', duration_minutes: 60 }] } }) })
  global.fetch = fetchMock
  mount()
  expect(screen.queryByRole('button', { name: 'Confirm this exact proposal' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Check trip change status' }))
  expect(await screen.findByText(/2028-02-28 · 10:00 · Museum/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm this exact proposal' })).toBeEnabled()
  expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/apply'), expect.anything())
})

it('recovers a saved-day revision and shows removals before confirmation', async () => {
  rememberProposal('user-a', { kind: 'day-revision', id })
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ proposal: { id, status: 'pending', trip_id: '00000000-0000-4000-8000-000000000002', day_id: '00000000-0000-4000-8000-000000000003', expires_at: '2099-01-01T00:00:00Z', items: [{ item_id: 'item-1', name: 'Museum', start_time: '14:00', duration_minutes: 90 }], removed: ['Park'] } }) })
  global.fetch = fetchMock
  mount()
  expect(screen.queryByRole('button', { name: 'Confirm this exact proposal' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Check trip change status' }))
  expect(await screen.findByText('Will remove: Park')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm this exact proposal' })).toBeEnabled()
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/api/ai/day-revision/proposals/${id}`), expect.anything())
})
