import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'

jest.mock('./lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('./lib/mapbox-config', () => ({ mapboxToken: '' }))
jest.mock('./components/MapboxMap', () => ({ MapboxMap: () => <div>Map setup pending</div> }))
jest.mock('./lib/supabase', () => ({
  supabase: { auth: {
    getSession: async () => ({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
  } },
}))

describe('protected routes', () => {
  function renderRoute(path: string) { return render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[path]}><App /></MemoryRouter></QueryClientProvider>) }
  it('redirects a signed-out user from the dashboard to login', async () => {
    renderRoute('/')
    expect(await screen.findByRole('heading', { name: 'Sign in to your account' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Barcelona Spain' })).not.toBeInTheDocument()
  })

  it('redirects a signed-out user from profile to login', async () => {
    renderRoute('/profile')
    expect(await screen.findByRole('heading', { name: 'Sign in to your account' })).toBeInTheDocument()
  })

  it('redirects a signed-out user from My Trips to login', async () => {
    renderRoute('/trips')
    expect(await screen.findByRole('heading', { name: 'Sign in to your account' })).toBeInTheDocument()
  })

  it('redirects a signed-out user from trip details to login', async () => {
    renderRoute('/trips/00000000-0000-0000-0000-000000000001')
    expect(await screen.findByRole('heading', { name: 'Sign in to your account' })).toBeInTheDocument()
  })

  it('redirects a signed-out user from Explore to login', async () => {
    renderRoute('/explore')
    expect(await screen.findByRole('heading', { name: 'Sign in to your account' })).toBeInTheDocument()
  })

  it('redirects a signed-out user from Saved Places to login', async () => {
    renderRoute('/saved')
    expect(await screen.findByRole('heading', { name: 'Sign in to your account' })).toBeInTheDocument()
  })
})
