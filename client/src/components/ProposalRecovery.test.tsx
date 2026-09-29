import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { ProposalRecovery } from './ProposalRecovery'
import { forgetProposal, rememberProposal, storedProposal } from '../services/proposal-recovery'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session
const id = '00000000-0000-4000-8000-000000000001'
const newTrip = { id, status: 'pending', title: 'Barcelona trip', destination_name: 'Barcelona', start_date: '2028-02-28', end_date: '2028-03-01', day_date: '2028-02-28', expires_at: '2028-03-01T12:00:00Z', trip_id: null, operations: [{ placeId: 'geo-1', name: 'Museum', startTime: '09:00', durationMinutes: 60 }], schedule_reviews: [{ day_date: '2028-02-28', status: 'unverified', note: 'Mapbox walking route is unavailable.', totalWalkingMeters: null, totalWalkingMinutes: null }] }
function mount() { return render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><ProposalRecovery session={session} onSaved={jest.fn()} /></MemoryRouter></QueryClientProvider>) }

beforeEach(() => sessionStorage.clear())

it('shows the reviewed starting place and return choice when recovering confirmation', async () => {
  rememberProposal('user-a', { kind: 'new-trip', id })
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ trip: { title: 'Barcelona trip', destination_name: 'Barcelona' }, proposal: { ...newTrip, origin: { name: 'Test Hotel', address: 'Barcelona', return_to_origin: true } } }) })
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Check new trip status' }))
  await screen.findByRole('button', { name: 'Review plan' }).then(button => fireEvent.click(button))
  expect(await screen.findByText(/Start each day at Test Hotel/)).toHaveTextContent('Includes a return walk.')
})

it('recovers an exact new-trip snapshot after refresh and requires a status check before confirmation', async () => {
  rememberProposal('user-a', { kind: 'new-trip', id })
  const fetchMock = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/apply') ? { proposal: { status: 'applied' } } : { proposal: newTrip } }))
  global.fetch = fetchMock
  mount()
  expect(screen.queryByRole('button', { name: 'Confirm this exact proposal' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Check new trip status' }))
  await screen.findByRole('button', { name: 'Review plan' }).then(button => fireEvent.click(button))
  expect(await screen.findByText(/09:00 · Museum/)).toBeInTheDocument()
  expect(screen.getByText(/Mapbox walking route is unavailable/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Confirm this exact proposal' }))
  await waitFor(() => expect(storedProposal('user-a', 'new-trip')).toBeNull())
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/api/ai/new-trip/proposals/${id}/apply`), expect.objectContaining({ method: 'POST' }))
})

it('shows an already-applied result and does not offer repeat confirmation', async () => {
  rememberProposal('user-a', { kind: 'new-trip', id })
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ trip: { title: 'Barcelona trip', destination_name: 'Barcelona' }, proposal: { ...newTrip, status: 'applied', trip_id: '00000000-0000-4000-8000-000000000002' } }) })
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Check new trip status' }))
  expect(await screen.findByText(/Already saved/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Open trip' })).toHaveAttribute('href', '/ai-guide?trip=00000000-0000-4000-8000-000000000002&view=plan')
  expect(screen.queryByRole('button', { name: 'Confirm this exact proposal' })).not.toBeInTheDocument()
  expect(storedProposal('user-b', 'new-trip')).toBeNull()
})

it('blocks an expired change and forgets a discarded local target', async () => {
  rememberProposal('user-a', { kind: 'itinerary', id })
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ trip: { title: 'Barcelona trip', destination_name: 'Barcelona' }, proposal: { id, status: 'pending', trip_id: '00000000-0000-4000-8000-000000000002', expires_at: '2020-01-01T00:00:00Z', items: [{ day_id: 'day-1', date: '2028-02-28', favorite_id: 'favorite-1', name: 'Museum', address: 'Barcelona', start_time: '10:00', duration_minutes: 60 }] } }) })
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Check trip change status' }))
  await screen.findByRole('button', { name: 'Review plan' }).then(button => fireEvent.click(button))
  expect(await screen.findByText(/This proposal expired/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm this exact proposal' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(storedProposal('user-a', 'itinerary')).toBeNull()
})

it('rechecks an existing-trip change before offering the stored operations for confirmation', async () => {
  rememberProposal('user-a', { kind: 'itinerary', id })
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ trip: { title: 'Barcelona trip', destination_name: 'Barcelona' }, proposal: { id, status: 'pending', trip_id: '00000000-0000-4000-8000-000000000002', expires_at: '2028-03-01T00:00:00Z', items: [{ day_id: 'day-1', date: '2028-02-28', favorite_id: 'favorite-1', name: 'Museum', address: 'Barcelona', start_time: '10:00', duration_minutes: 60 }] } }) })
  global.fetch = fetchMock
  mount()
  expect(screen.queryByRole('button', { name: 'Confirm this exact proposal' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Check trip change status' }))
  await screen.findByRole('button', { name: 'Review plan' }).then(button => fireEvent.click(button))
  expect(await screen.findByText(/2028-02-28 · 10:00 · Museum/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm this exact proposal' })).toBeEnabled()
  expect(fetchMock).not.toHaveBeenCalledWith(expect.stringContaining('/apply'), expect.anything())
})

it('recovers a saved-day revision and shows removals before confirmation', async () => {
  rememberProposal('user-a', { kind: 'day-revision', id })
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ trip: { title: 'Barcelona trip', destination_name: 'Barcelona' }, proposal: { id, status: 'pending', trip_id: '00000000-0000-4000-8000-000000000002', day_id: '00000000-0000-4000-8000-000000000003', expires_at: '2099-01-01T00:00:00Z', items: [{ item_id: 'item-1', name: 'Museum', start_time: '14:00', duration_minutes: 90 }], removed: ['Park'] } }) })
  global.fetch = fetchMock
  mount()
  expect(screen.queryByRole('button', { name: 'Confirm this exact proposal' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Check day revision status' }))
  await screen.findByRole('button', { name: 'Review plan' }).then(button => fireEvent.click(button))
  expect(await screen.findByText('Will remove: Park')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm this exact proposal' })).toBeEnabled()
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/api/ai/day-revision/proposals/${id}`), expect.anything())
})

it('keeps a multi-day recovery compact until review and each day is expanded', async () => {
  rememberProposal('user-a', { kind: 'new-trip', id })
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ trip: { title: 'Barcelona trip', destination_name: 'Barcelona' }, proposal: { ...newTrip, multi_day_operations: [{ dayDate: '2028-02-28', placeId: 'geo-1', name: 'Museum', startTime: '09:00', durationMinutes: 60 }, { dayDate: '2028-03-01', placeId: 'geo-2', name: 'Park', startTime: '12:00', durationMinutes: 30 }] } }) })
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Check new trip status' }))
  await screen.findByText(/3 day\(s\) · 2 stop\(s\)/)
  expect(screen.queryByText(/09:00 · Museum/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Confirm this exact proposal' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Review plan' }))
  const summary = screen.getByText('2028-02-28 · 1 stops')
  expect(summary.parentElement).not.toHaveAttribute('open')
  expect(screen.getByText('2028-02-29 · 0 stops')).toBeInTheDocument()
  fireEvent.click(summary)
  expect(summary.parentElement).toHaveAttribute('open')
  expect(screen.getByText(/09:00 · Museum/)).toBeVisible()
})

it('recovers saved-day additions with existing visits and the exact saved-plan endpoint', async () => {
  rememberProposal('user-a', { kind: 'saved-plan', id })
  const saved = { id, status: 'pending', trip_id: 'trip', expires_at: '2099-01-01', days: [{ day_id: 'day-1', day_date: '2030-05-01', items: [{ place_id: 'cafe', name: 'Cafe', start_time: '11:00', duration_minutes: 45 }], full_schedule: [{ item_id: 'existing', place_id: 'museum', name: 'Museum', start_time: '09:00', duration_minutes: 60 }, { item_id: null, place_id: 'cafe', name: 'Cafe', start_time: '11:00', duration_minutes: 45 }], retained_stop_count: 1, schedule_review: { note: 'Check opening hours.' } }] }
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ trip: { title: 'Barcelona trip', destination_name: 'Barcelona' }, proposal: saved }) })
  global.fetch = fetchMock
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Check added stops status' }))
  await screen.findByRole('button', { name: 'Review plan' }).then(button => fireEvent.click(button))
  expect(screen.getByText(/09:00 · Museum · 60 min · existing stop/)).toBeInTheDocument()
  expect(screen.getByText(/11:00 · Cafe · 45 min · new stop/)).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining(`/api/ai/itinerary/day-proposals/${id}`), expect.anything())
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

it('requires a server status recheck after an uncertain save and never repeats an applied write', async () => {
  rememberProposal('user-a', { kind: 'new-trip', id })
  let applied = false
  const fetchMock = jest.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/apply')) { applied = true; throw new Error('Connection lost') }
    return { ok: true, json: async () => ({ trip: { title: 'Barcelona trip', destination_name: 'Barcelona' }, proposal: { ...newTrip, status: applied ? 'applied' : 'pending', trip_id: applied ? 'trip' : null } }) } as Response
  })
  global.fetch = fetchMock
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Check new trip status' }))
  await screen.findByRole('button', { name: 'Review plan' }).then(button => fireEvent.click(button))
  fireEvent.click(screen.getByRole('button', { name: 'Confirm this exact proposal' }))
  await screen.findByText(/save result is uncertain/)
  expect(screen.getByRole('button', { name: 'Confirm this exact proposal' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Dismiss' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Check save status' }))
  await screen.findByRole('link', { name: 'Open trip' })
  expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/apply'))).toHaveLength(1)
})

it('dismisses only the current user reminder without deleting or applying a trip', () => {
  rememberProposal('user-a', { kind: 'new-trip', id })
  rememberProposal('user-b', { kind: 'new-trip', id })
  const fetchMock = jest.fn(); global.fetch = fetchMock
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(storedProposal('user-a', 'new-trip')).toBeNull()
  expect(storedProposal('user-b', 'new-trip')?.id).toBe(id)
  expect(fetchMock).not.toHaveBeenCalled()
})

it('does not let a late acknowledgement remove a newer reminder of the same kind', () => {
  const newer = '00000000-0000-4000-8000-000000000002'
  rememberProposal('user-a', { kind: 'saved-plan', id: newer })
  forgetProposal('user-a', 'saved-plan', id)
  expect(storedProposal('user-a', 'saved-plan')?.id).toBe(newer)
})

it('does not offer confirmation when a server status lookup fails', async () => {
  rememberProposal('user-a', { kind: 'day-revision', id })
  global.fetch = jest.fn().mockRejectedValue(new Error('Provider or network unavailable'))
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Check day revision status' }))
  await screen.findByRole('alert')
  expect(screen.queryByRole('button', { name: 'Confirm this exact proposal' })).not.toBeInTheDocument()
  expect(storedProposal('user-a', 'day-revision')?.id).toBe(id)
})
