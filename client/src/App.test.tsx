import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App'

jest.mock('./lib/api', () => ({ apiUrl: 'http://localhost:3000' }))

jest.mock('./lib/supabase', () => ({
  supabase: { auth: {
    getSession: async () => ({ data: { session: { user: { id: 'test-user' } } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
  } },
}))

function renderApp() { return render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><App /></MemoryRouter></QueryClientProvider>) }

describe('App shell', () => {
  it('renders the primary navigation and active dashboard link', async () => {
    renderApp()
    await screen.findByRole('navigation', { name: /primary navigation/i })

    expect(screen.getByRole('navigation', { name: /primary navigation/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Explore' })).toHaveAttribute('href', '/explore')
    expect(screen.getByRole('link', { name: 'My Trips' })).toHaveAttribute('href', '/trips')
    expect(screen.getByRole('link', { name: 'Saved Places' })).toHaveAttribute('href', '/saved')
    expect(screen.getByLabelText('AI Guide coming later')).toBeInTheDocument()
    expect(screen.getByLabelText('Settings coming later')).toBeInTheDocument()
  })

  it('renders labeled dashboard previews without presenting future services as active', async () => {
    renderApp()
    await screen.findByRole('heading', { name: 'Barcelona Spain' })

    expect(screen.getByRole('searchbox', { name: /search destinations/i })).toBeDisabled()
    expect(screen.getByRole('heading', { name: 'Barcelona Spain' })).toBeInTheDocument()
    expect(screen.getByText(/real places and routes arrive later/i)).toBeInTheDocument()
    expect(screen.getByText(/Live AI suggestions arrive in a later phase/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Recommended places/i })).toBeInTheDocument()
  })

  it('filters sample map markers and opens a place preview', async () => {
    renderApp()
    await screen.findByRole('group', { name: /filter sample places/i })
    const filters = screen.getByRole('group', { name: /filter sample places/i })

    fireEvent.click(within(filters).getByRole('button', { name: 'Food & Drink' }))
    expect(within(filters).getByRole('button', { name: 'Food & Drink' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Show Lunch stop sample place' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show Park Güell sample place' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show Lunch stop sample place' }))
    expect(screen.getByRole('button', { name: 'Close place preview' })).toBeInTheDocument()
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
