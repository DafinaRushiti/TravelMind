import { render, screen } from '@testing-library/react'
import App from './App'

describe('App', () => {
  it('renders the TravelMind heading', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: /intelligent travel planning/i })).toBeInTheDocument()
  })
})
