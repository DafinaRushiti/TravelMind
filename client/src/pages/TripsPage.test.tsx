import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { TripsPage } from './TripsPage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))

const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session

describe('My Trips', () => {
  it('finds a trip beyond the first server page using search and status together', async () => {
    const base = { destination_country: 'Italy', destination_timezone: 'Europe/Rome', start_date: '2026-10-01', end_date: '2026-10-04', revision: 0 }
    global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('page=1')
      ? { trips: [{ ...base, id: 'first', title: 'Rome weekend', destination_name: 'Rome', status: 'draft' }], hasMore: true }
      : { trips: [{ ...base, id: 'second', title: 'Milan museums', destination_name: 'Milan', status: 'completed' }], hasMore: false } }))
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><TripsPage session={session} /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByRole('heading', { name: 'Milan museums' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search your trips' }), { target: { value: 'Milan' } })
    fireEvent.click(screen.getByRole('button', { name: /completed 1/i }))
    expect(screen.queryByRole('heading', { name: 'Rome weekend' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Review trip' })).toHaveAttribute('href', '/ai-guide?trip=second&view=plan')
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search your trips' }), { target: { value: 'Paris' } })
    expect(screen.getByText('No matching trips')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('heading', { name: 'Rome weekend' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Continue planning/ })).toHaveAttribute('href', '/ai-guide?trip=first&view=guide')
  })
  it('creates, edits, and deletes a trip through the Express API', async () => {
    let trip: Record<string, unknown> | null = null
    const fetchMock = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
      if (url.includes('/api/destinations/search')) return { ok: true, status: 200, json: async () => ({ destinations: [{ id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' }] }) }
      if (url.endsWith('/api/destinations/trip-preview')) return { ok: true, status: 200, json: async () => ({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', timezone: 'Europe/Madrid', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' }, days: [{ date: '2026-10-01', day_number: 1 }, { date: '2026-10-02', day_number: 2 }, { date: '2026-10-03', day_number: 3 }, { date: '2026-10-04', day_number: 4 }], saved: false }) }
      if (!options?.method) return { ok: true, status: 200, json: async () => ({ trips: trip ? [trip] : [], page: 1, hasMore: false }) }
      if (options.method === 'DELETE') { trip = null; return { ok: true, status: 204 } }
      const body = JSON.parse(String(options.body)) as Record<string, unknown>
      trip = { id: 'trip-a', revision: options.method === 'PUT' ? 1 : 0, status: 'draft', destination_timezone: 'Europe/Madrid', ...body }
      return { ok: true, status: options.method === 'POST' ? 201 : 200, json: async () => ({ trip }) }
    })
    global.fetch = fetchMock
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(<QueryClientProvider client={queryClient}><MemoryRouter><TripsPage session={session} /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByText('No trips yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create manually' }))
    fireEvent.change(screen.getByLabelText('Trip title'), { target: { value: 'Barcelona week' } })
    fireEvent.change(screen.getByLabelText('Destination city'), { target: { value: 'Barcelona' } })
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-10-01' } })
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-10-04' } })
    expect(screen.getByRole('button', { name: 'Create trip with days' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Find my destination' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Barcelona, Spain' }))
    expect(await screen.findByText('4 days ready to plan')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create trip with days' }))
    expect(await screen.findByRole('heading', { name: 'Barcelona week' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/trips/verified', expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      body: JSON.stringify({ title: 'Barcelona week', destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2026-10-01', end_date: '2026-10-04' }),
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit details' }))
    fireEvent.change(screen.getByLabelText('Trip title'), { target: { value: 'Barcelona adventure' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('heading', { name: 'Barcelona adventure' })).toBeInTheDocument()
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Delete trip' }))
    await waitFor(() => expect(screen.getByText('No trips yet')).toBeInTheDocument())
    expect(confirm).toHaveBeenCalled()
    confirm.mockRestore()
  })
})
