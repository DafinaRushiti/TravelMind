import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { SavedPlacesPage } from './SavedPlacesPage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session

describe('Saved Places', () => {
  it('loads own favorites through Express and removes one', async () => {
    let saved = true
    const fetchMock = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
      if (url.endsWith('/api/trips?page=1')) return { ok: true, status: 200, json: async () => ({ trips: [] }) }
      if (options?.method === 'DELETE') { saved = false; return { ok: true, status: 204 } }
      return { ok: true, status: 200, json: async () => ({ favorites: saved ? [{ id: 'favorite-a', name: 'Sagrada Familia', external_place_id: 'poi-1', latitude: 41.4, longitude: 2.17, category: 'tourism.sights', address: 'Barcelona, Spain', created_at: '2026-09-23T00:00:00Z' }] : [], page: 1, hasMore: false }) }
    })
    global.fetch = fetchMock
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><SavedPlacesPage session={session} /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByRole('heading', { name: 'Sagrada Familia' })).toBeInTheDocument()
    expect(screen.getByText('© OpenStreetMap contributors · Geoapify')).toBeInTheDocument()
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Remove saved place' }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'No saved places yet' })).toBeInTheDocument())
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/favorites/favorite-a', expect.objectContaining({ method: 'DELETE', headers: expect.objectContaining({ Authorization: 'Bearer test-token' }) }))
    confirm.mockRestore()
  })

  it('shows only destination-scoped favorites when a trip city is selected', async () => {
    const tripId = '00000000-0000-4000-8000-000000000001'
    const fetchMock = jest.fn().mockImplementation(async (url: string) => {
      if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [{ id: tripId, title: 'Barcelona trip', destination_name: 'Barcelona', destination_country: 'Spain' }] }) }
      const scoped = url.includes('trip_id=')
      return { ok: true, json: async () => ({ favorites: scoped ? [{ id: 'barcelona', name: 'Sagrada Familia', external_place_id: 'poi-1', latitude: 41.4, longitude: 2.17, category: null, address: 'Barcelona, Spain', created_at: '' }] : [{ id: 'paris', name: 'Louvre', external_place_id: 'poi-2', latitude: 48.86, longitude: 2.34, category: null, address: 'Paris, France', created_at: '' }], page: 1, hasMore: false }) }
    })
    global.fetch = fetchMock
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><SavedPlacesPage session={session} /></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByRole('heading', { name: 'Louvre' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('combobox', { name: 'City for trip' }), { target: { value: tripId } })
    expect(await screen.findByRole('heading', { name: 'Sagrada Familia' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Louvre' })).not.toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(`http://localhost:3000/api/favorites?page=1&trip_id=${tripId}`, expect.anything())
  })
})
