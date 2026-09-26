import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { ExplorePage } from './ExplorePage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('../lib/mapbox-config', () => ({ mapboxToken: '' }))
jest.mock('mapbox-gl', () => ({ __esModule: true, default: {} }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session

describe('Explore setup state', () => {
  it('does not call providers before a public browser map token is configured', () => {
    const fetchMock = jest.fn()
    global.fetch = fetchMock
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><ExplorePage session={session} /></MemoryRouter></QueryClientProvider>)
    expect(screen.getByRole('heading', { name: 'Find your next favorite place' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Search destination city' })).toBeDisabled()
    expect(screen.getByText(/Map setup pending/)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
