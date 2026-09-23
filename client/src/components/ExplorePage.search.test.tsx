import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { ExplorePage } from './ExplorePage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('../lib/mapbox-config', () => ({ mapboxToken: 'pk.test' }))
jest.mock('./MapboxMap', () => ({ MapboxMap: () => <div>Map loaded</div> }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session

describe('Explore place search', () => {
  it('searches the map area through Express and selects a real result', async () => {
    const fetchMock = jest.fn().mockImplementation(async (_url: string, options?: RequestInit) => options?.method === 'POST' ?
      { ok: true, status: 201, json: async () => ({ favorite: { id: 'favorite-a' } }) } :
      { ok: true, json: async () => ({ places: [{
        id: 'poi-1', name: 'Sagrada Familia', latitude: 41.4, longitude: 2.17,
        category: 'tourism.sights', address: 'Barcelona, Spain', attribution: '© OpenStreetMap contributors · Geoapify',
      }] }) })
    global.fetch = fetchMock
    render(<QueryClientProvider client={new QueryClient()}><ExplorePage session={session} /></QueryClientProvider>)
    expect(screen.getByText('Map loaded')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Search this map area' }))
    expect(await screen.findByText('Sagrada Familia')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/places/search?lon=2.1734&lat=41.3851&category=sights', expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } }))
    fireEvent.click(screen.getByRole('button', { name: /Sagrada Familia Barcelona/ }))
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Sagrada Familia' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Save place' }))
    expect(await screen.findByText('Place saved to your collection.')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/favorites', expect.objectContaining({ method: 'POST', body: '{"place_id":"poi-1"}' }))
  })
})
