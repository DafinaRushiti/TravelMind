import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { TripDetailsPage } from './TripDetailsPage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session

describe('trip details', () => {
  it('adds a day and a timed activity through Express, then shows the saved itinerary', async () => {
    let revision = 0
    let day: Record<string, unknown> | null = null
    let item: Record<string, unknown> | null = null
    const fetchMock = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
      if (url.endsWith('/api/favorites?page=1')) return { ok: true, status: 200, json: async () => ({ favorites: [], hasMore: false }) }
      if (options?.method) {
        const body = JSON.parse(String(options.body)) as Record<string, unknown>
        if (body.expected_revision !== revision) return { ok: false, status: 409, json: async () => ({ error: { message: 'Stale edit.' } }) }
        revision += 1
        if (url.endsWith('/days')) day = { id: 'day-a', date: body.date, day_number: 1, items: [] }
        else item = { id: 'item-a', title: body.title, start_time: body.start_time, duration_minutes: body.duration_minutes, notes: body.notes, position: 0 }
        return { ok: true, status: 201, json: async () => ({ day, item }) }
      }
      return { ok: true, status: 200, json: async () => ({
        trip: { id: 'trip-a', title: 'Barcelona', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-04', status: 'draft', revision },
        days: day ? [{ ...day, items: item ? [item] : [] }] : [],
      }) }
    })
    global.fetch = fetchMock
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/trips/trip-a']}><Routes><Route path="/trips/:tripId" element={<TripDetailsPage session={session} />} /></Routes></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByText(/No days planned yet/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Add day date'), { target: { value: '2026-10-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add day' }))
    expect(await screen.findByText(/No stops yet/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Sagrada Familia' } })
    fireEvent.change(screen.getByLabelText('Local start time'), { target: { value: '09:30' } })
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '90' } })
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Book tickets' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add activity' }))
    expect(await screen.findByText('Sagrada Familia')).toBeInTheDocument()
    expect(screen.getByText('09:30 · 90 min')).toBeInTheDocument()
    expect(screen.getByText('Book tickets')).toBeInTheDocument()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/trip-days/day-a/items', expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer test-token' }) })))
  })
})
