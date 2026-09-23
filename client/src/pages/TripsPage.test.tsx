import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { TripsPage } from './TripsPage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))

const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session

describe('My Trips', () => {
  it('creates, edits, and deletes a trip through the Express API', async () => {
    let trip: Record<string, unknown> | null = null
    const fetchMock = jest.fn().mockImplementation(async (_url: string, options?: RequestInit) => {
      if (!options?.method) return { ok: true, status: 200, json: async () => ({ trips: trip ? [trip] : [], page: 1, hasMore: false }) }
      if (options.method === 'DELETE') { trip = null; return { ok: true, status: 204 } }
      const body = JSON.parse(String(options.body)) as Record<string, unknown>
      trip = { id: 'trip-a', revision: options.method === 'PUT' ? 1 : 0, status: 'draft', ...body }
      return { ok: true, status: options.method === 'POST' ? 201 : 200, json: async () => ({ trip }) }
    })
    global.fetch = fetchMock
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(<QueryClientProvider client={queryClient}><MemoryRouter><TripsPage session={session} /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByText('No trips yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '+ Create trip' }))
    fireEvent.change(screen.getByLabelText('Trip title'), { target: { value: 'Barcelona week' } })
    fireEvent.change(screen.getByLabelText('Destination city'), { target: { value: 'Barcelona' } })
    fireEvent.change(screen.getByLabelText(/Destination timezone/), { target: { value: 'Europe/Madrid' } })
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-10-01' } })
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-10-04' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create trip' }))
    expect(await screen.findByRole('heading', { name: 'Barcelona week' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/trips', expect.objectContaining({
      method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit details' }))
    fireEvent.change(screen.getByLabelText('Trip title'), { target: { value: 'Barcelona adventure' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('heading', { name: 'Barcelona adventure' })).toBeInTheDocument()
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.getByText('No trips yet')).toBeInTheDocument())
    expect(confirm).toHaveBeenCalled()
    confirm.mockRestore()
  })
})
