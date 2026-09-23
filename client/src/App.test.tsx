import { render, screen } from '@testing-library/react'
import App from './App'

describe('App shell', () => {
  it('renders the primary navigation and active dashboard link', () => {
    render(<App />)

    expect(screen.getByRole('navigation', { name: /primary navigation/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Dashboard' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Explore' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'My Trips' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Saved Places/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'AI Guide' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Settings' })).toBeInTheDocument()
  })

  it('renders the header controls and dashboard content region', () => {
    render(<App />)

    expect(screen.getByRole('searchbox', { name: /search destinations/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open profile menu' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Your travel workspace' })).toBeInTheDocument()
  })
})
