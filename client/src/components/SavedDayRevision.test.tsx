import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import { SavedDayRevision } from './SavedDayRevision'

jest.mock('../services/authenticated-api', () => ({ authenticatedRequest: jest.fn() }))
const api = authenticatedRequest as jest.Mock
const session = { user: { id: 'user-a' }, access_token: 'test-token' } as unknown as Session
const tripId = '00000000-0000-4000-8000-000000000001'
const dayId = '00000000-0000-4000-8000-000000000002'
const proposalId = '00000000-0000-4000-8000-000000000003'
afterEach(() => { api.mockReset(); sessionStorage.clear() })

it('shows a pending exact revision and saves only after confirmation', async () => {
  api.mockImplementation((_session: Session, path: string) => {
    if (path.endsWith('/apply')) return Promise.resolve({ proposal: { status: 'applied' } })
    return Promise.resolve({ proposal: { id: proposalId, trip_id: tripId, day_id: dayId, status: 'pending', expires_at: '2099-01-01T00:00:00Z', items: [{ item_id: 'item-1', name: 'Museum', start_time: '14:00', duration_minutes: 90 }], changes: ['Museum: 09:00 for 60 min → 14:00 for 90 min.'], route: null } })
  })
  const applied = jest.fn()
  render(<QueryClientProvider client={new QueryClient()}><SavedDayRevision session={session} tripId={tripId} dayId={dayId} onApplied={applied} /></QueryClientProvider>)
  fireEvent.change(screen.getByRole('textbox', { name: 'Saved day change request' }), { target: { value: 'Move the museum later' } })
  fireEvent.click(screen.getByRole('button', { name: 'Preview saved-day changes' }))
  expect(await screen.findByText(/Museum: 09:00/)).toBeInTheDocument()
  expect(applied).not.toHaveBeenCalled()
  expect(api).toHaveBeenCalledWith(session, '/api/ai/day-revision/proposals', expect.objectContaining({ method: 'POST' }))
  fireEvent.click(screen.getByRole('button', { name: 'Confirm exact changes' }))
  await waitFor(() => expect(applied).toHaveBeenCalledTimes(1))
  expect(api).toHaveBeenCalledWith(session, `/api/ai/day-revision/proposals/${proposalId}/apply`, { method: 'POST' })
})

it('prepares a change requested in chat without requiring the separate form', async () => {
  api.mockResolvedValue({ proposal: { id: proposalId, trip_id: tripId, day_id: dayId, status: 'pending', expires_at: '2099-01-01T00:00:00Z', items: [{ item_id: 'item-1', name: 'Museum', start_time: '14:00', duration_minutes: 60 }], route: null } })
  render(<QueryClientProvider client={new QueryClient()}><SavedDayRevision session={session} tripId={tripId} dayId={dayId} chatRequest="Move the museum later" onApplied={jest.fn()} /></QueryClientProvider>)
  expect(await screen.findByText('14:00 · Museum · 60 min')).toBeInTheDocument()
  expect(screen.queryByRole('textbox', { name: 'Saved day change request' })).not.toBeInTheDocument()
  expect(JSON.parse(api.mock.calls[0][2].body)).toMatchObject({ request: 'Move the museum later', constraints: { pace: 'full' } })
})
