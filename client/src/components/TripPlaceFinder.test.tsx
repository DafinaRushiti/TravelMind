import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { tripRequest } from '../services/trips'
import { TripPlaceFinder } from './TripPlaceFinder'

jest.mock('../services/trips', () => ({ tripRequest: jest.fn() }))
const session = { user: { id: 'user-a' } } as unknown as Session

it.each([['Museums & culture', 'museums'], ['Beaches', 'beaches']])('searches owned-trip %s without adding it', async (label, category) => {
  const search = tripRequest as jest.MockedFunction<typeof tripRequest>
  search.mockResolvedValue({ places: [] })
  const onAdd = jest.fn()
  render(<QueryClientProvider client={new QueryClient()}><TripPlaceFinder session={session} tripId="trip-a" onAdd={onAdd} /></QueryClientProvider>)
  fireEvent.change(screen.getByRole('combobox', { name: 'Place type' }), { target: { value: category } })
  expect(screen.getByRole('option', { name: label })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Find places' }))
  await waitFor(() => expect(search).toHaveBeenCalledWith(session, `/api/places/trip/trip-a?category=${category}`))
  expect(onAdd).not.toHaveBeenCalled()
  search.mockReset()
})
