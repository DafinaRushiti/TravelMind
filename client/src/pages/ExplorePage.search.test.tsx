import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { ExplorePage } from './ExplorePage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('../lib/mapbox-config', () => ({ mapboxToken: 'pk.test' }))
jest.mock('../components/MapboxMap', () => ({ MapboxMap: () => <div>Map loaded</div> }))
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
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><ExplorePage session={session} /></MemoryRouter></QueryClientProvider>)
    expect(screen.getByText('Map loaded')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Map' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Search this map area' }))
    expect(await screen.findByText('Sagrada Familia')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/places/search?lon=2.1734&lat=41.3851&category=sights', expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } }))
    fireEvent.click(screen.getByRole('button', { name: 'Results (1)' }))
    expect(screen.getByRole('button', { name: 'Results (1)' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: /Sagrada Familia Barcelona/ }))
    expect(screen.getByRole('button', { name: 'Map' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Sagrada Familia' })).toBeInTheDocument())
    fireEvent.click(within(screen.getByRole('region', { name: 'Explore map' })).getByRole('button', { name: 'Save for later' }))
    await waitFor(() => expect(screen.getAllByRole('status').some(status => status.textContent === 'Place saved to your collection.')).toBe(true))
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/favorites', expect.objectContaining({ method: 'POST', body: '{"place_id":"poi-1"}' }))
  })

  it('cancels the previous place request when the search category changes', async () => {
    const signals: AbortSignal[] = []
    global.fetch = jest.fn().mockImplementation((_url: string, options?: RequestInit) => {
      const signal = options?.signal
      if (signal) signals.push(signal)
      if (signals.length === 1) return new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))
      return Promise.resolve({ ok: true, json: async () => ({ places: [] }) })
    })
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><ExplorePage session={session} /></MemoryRouter></QueryClientProvider>)
    fireEvent.click(screen.getByRole('button', { name: 'Search this map area' }))
    await waitFor(() => expect(signals).toHaveLength(1))
    fireEvent.click(screen.getByRole('button', { name: 'restaurants' }))
    await waitFor(() => expect(signals).toHaveLength(2))
    expect(signals[0].aborted).toBe(true)
    expect(signals[1].aborted).toBe(false)
  })

  it.each([['Museums & culture', 'museums'], ['Beaches', 'beaches']])('searches %s using the bounded category', async (label, category) => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ places: [] }) })
    global.fetch = fetchMock
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><ExplorePage session={session} /></MemoryRouter></QueryClientProvider>)
    fireEvent.click(screen.getByRole('button', { name: label }))
    fireEvent.click(screen.getByRole('button', { name: 'Search this map area' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(`http://localhost:3000/api/places/search?lon=2.1734&lat=41.3851&category=${category}`, expect.anything()))
  })
})
