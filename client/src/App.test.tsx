import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'

jest.mock('./lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('./lib/mapbox-config', () => ({ mapboxToken: '' }))
jest.mock('./components/MapboxMap', () => ({ MapboxMap: () => <div>Map setup pending</div> }))

jest.mock('./lib/supabase', () => ({
  supabase: { auth: {
    getSession: async () => ({ data: { session: { user: { id: 'test-user' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
  } },
}))

function renderApp() {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ trips: [], hasMore: false }) })
  return render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><App /></MemoryRouter></QueryClientProvider>)
}

describe('App shell', () => {
  it('renders the primary navigation and active dashboard link', async () => {
    renderApp()
    await screen.findByRole('navigation', { name: /primary navigation/i })

    expect(screen.getByRole('navigation', { name: /primary navigation/i })).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: /primary navigation/i })).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
    expect(within(screen.getByRole('navigation', { name: /primary navigation/i })).getByRole('link', { name: 'Explore' })).toHaveAttribute('href', '/explore')
    expect(within(screen.getByRole('navigation', { name: /primary navigation/i })).getByRole('link', { name: 'My Trips' })).toHaveAttribute('href', '/trips')
    expect(within(screen.getByRole('navigation', { name: /primary navigation/i })).getByRole('link', { name: 'Plan with AI' })).toHaveAttribute('href', '/ai-guide')
    expect(within(screen.getByRole('navigation', { name: /primary navigation/i })).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings')
  })

  it('renders a real-trip empty state without sample Barcelona data', async () => {
    renderApp()
    await screen.findByText('No upcoming trip yet')

    expect(screen.queryByRole('searchbox', { name: /search destinations/i })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Where to next?' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Plan with AI Guide/ })).toHaveAttribute('href', '/ai-guide')
    expect(screen.queryByText(/sample trip/i)).not.toBeInTheDocument()
  })

  it('does not show a map or invented place filters before a trip exists', async () => {
    renderApp()
    await screen.findByText('No upcoming trip yet')
    expect(screen.queryByRole('group', { name: /filter nearby places/i })).not.toBeInTheDocument()
    expect(screen.queryByText('Map setup pending')).not.toBeInTheDocument()
  })

  it('opens and closes the mobile navigation menu', async () => {
    renderApp()
    await screen.findByRole('button', { name: 'Open menu' })
    const menuButton = screen.getByRole('button', { name: 'Open menu' })
    fireEvent.click(menuButton)
    expect(menuButton).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Close menu overlay' })).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(menuButton).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(menuButton)
    fireEvent.click(screen.getByRole('button', { name: 'Close menu' }))
    expect(screen.queryByRole('button', { name: 'Close menu overlay' })).not.toBeInTheDocument()
  })
})
