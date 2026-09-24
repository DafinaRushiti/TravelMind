import { act, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import App from './App'

jest.mock('./lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('./lib/mapbox-config', () => ({ mapboxToken: '' }))
jest.mock('./components/MapboxMap', () => ({ MapboxMap: () => <div>Map setup pending</div> }))
let authChanged: ((_event: string, session: Session | null) => void) | undefined
jest.mock('./lib/supabase', () => ({ supabase: { auth: {
  getSession: async () => ({ data: { session: { user: { id: 'user-a' } } } }),
  onAuthStateChange: (callback: (_event: string, session: Session | null) => void) => { authChanged = callback; return { data: { subscription: { unsubscribe: jest.fn() } } } },
} } }))

describe('account cache isolation', () => {
  it('clears the former user’s cached trip data on sign-out', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ trips: [], hasMore: false }) })
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    client.setQueryData(['trips', 'user-a', 1], { trips: [{ title: 'Private trip' }] })
    render(<QueryClientProvider client={client}><MemoryRouter><App /></MemoryRouter></QueryClientProvider>)
    await screen.findByRole('heading', { name: 'Where to next?' })
    act(() => { authChanged?.('SIGNED_OUT', null) })
    await waitFor(() => expect(client.getQueryData(['trips', 'user-a', 1])).toBeUndefined())
  })
})
