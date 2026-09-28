import { render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { SavedDayRevision } from './SavedDayRevision'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session

it('previews an active-journey change with the journey lock and no fixed-stop override', async () => {
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ proposal: { id: 'proposal-a', trip_id: 'trip-a', day_id: 'day-a', status: 'pending', expires_at: '2099-01-01T00:00:00Z', items: [{ item_id: 'stop-a', name: 'Duomo', start_time: '09:00', duration_minutes: 60 }], removed: ['Museum'] } }) })
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SavedDayRevision session={session} tripId="trip-a" dayId="day-a" chatRequest="I'm tired, skip the museum" journeyOnly onApplied={() => undefined} /></QueryClientProvider>)
  expect(await screen.findByText('Adapt the rest of your journey')).toBeInTheDocument()
  await waitFor(() => expect(fetchMock).toHaveBeenCalled())
  const body = JSON.parse(fetchMock.mock.calls[0][1].body as string) as { journey_only: boolean; allow_fixed_changes: boolean; request: string }
  expect(body).toMatchObject({ journey_only: true, allow_fixed_changes: false, request: "I'm tired, skip the museum" })
  expect(await screen.findByText(/Will remove: Museum/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm exact changes' })).toBeInTheDocument()
})
