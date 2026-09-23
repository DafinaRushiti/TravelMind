import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './App'

jest.mock('./lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('./lib/supabase', () => ({
  supabase: { auth: {
    getSession: async () => ({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: jest.fn() } } }),
  } },
}))

describe('protected routes', () => {
  it('redirects a signed-out user from the dashboard to login', async () => {
    render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Sign in to your account' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Barcelona Spain' })).not.toBeInTheDocument()
  })

  it('redirects a signed-out user from profile to login', async () => {
    render(<MemoryRouter initialEntries={['/profile']}><App /></MemoryRouter>)
    expect(await screen.findByRole('heading', { name: 'Sign in to your account' })).toBeInTheDocument()
  })
})
