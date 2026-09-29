import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { TripDayReview } from './TripDayReview'
jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
it('reviews exact dates without a write and saves only the confirmed revision', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/day-review') ? { review: { trip_id: 'trip', expected_revision: 7, date: '2026-10-04', old_end_date: '2026-10-03', end_date: '2026-10-04', extend: true } } : { day: { id: 'new-day' } } }))
  global.fetch = fetchMock
  const onSaved = jest.fn()
  render(<QueryClientProvider client={new QueryClient()}><TripDayReview session={{ access_token: 'test' } as Session} tripId="trip" initialDate="2026-10-04" onSaved={onSaved} onCancel={jest.fn()} /></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Review day' }))
  await screen.findByText(/Extend the trip end from 2026-10-03 to 2026-10-04/)
  expect(fetchMock).toHaveBeenCalledTimes(1)
  fireEvent.change(screen.getByLabelText('New day date'), { target: { value: '2026-10-05' } })
  expect(screen.queryByRole('button', { name: 'Confirm day change' })).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('New day date'), { target: { value: '2026-10-04' } })
  fireEvent.click(screen.getByRole('button', { name: 'Review day' }))
  await screen.findByRole('button', { name: 'Confirm day change' })
  fireEvent.click(screen.getByRole('button', { name: 'Confirm day change' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith('new-day'))
  expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toEqual({ date: '2026-10-04', expected_revision: 7, extend: true })
})
