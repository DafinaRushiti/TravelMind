import { fireEvent, render, screen, within } from '@testing-library/react'
import App from './App'

describe('App shell', () => {
  it('renders the primary navigation and active dashboard link', () => {
    render(<App />)

    expect(screen.getByRole('navigation', { name: /primary navigation/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByLabelText('Explore coming later')).toBeInTheDocument()
    expect(screen.getByLabelText('My Trips coming later')).toBeInTheDocument()
    expect(screen.getByLabelText('Saved Places coming later')).toBeInTheDocument()
    expect(screen.getByLabelText('AI Guide coming later')).toBeInTheDocument()
    expect(screen.getByLabelText('Settings coming later')).toBeInTheDocument()
  })

  it('renders labeled dashboard previews without presenting future services as active', () => {
    render(<App />)

    expect(screen.getByRole('searchbox', { name: /search destinations/i })).toBeDisabled()
    expect(screen.getByRole('heading', { name: 'Barcelona Spain' })).toBeInTheDocument()
    expect(screen.getByText(/real places and routes arrive later/i)).toBeInTheDocument()
    expect(screen.getByText(/Live AI suggestions arrive in a later phase/i)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Recommended places/i })).toBeInTheDocument()
  })

  it('filters sample map markers and opens a place preview', () => {
    render(<App />)
    const filters = screen.getByRole('group', { name: /filter sample places/i })

    fireEvent.click(within(filters).getByRole('button', { name: 'Food & Drink' }))
    expect(within(filters).getByRole('button', { name: 'Food & Drink' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Show Lunch stop sample place' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show Park Güell sample place' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Show Lunch stop sample place' }))
    expect(screen.getByRole('button', { name: 'Close place preview' })).toBeInTheDocument()
  })

  it('opens and closes the mobile navigation menu', () => {
    render(<App />)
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
