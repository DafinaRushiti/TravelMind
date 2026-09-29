import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthPage } from './AuthPage'

const signInWithPassword = jest.fn()
const signUp = jest.fn()
const resend = jest.fn()
const signInWithOAuth = jest.fn()
jest.mock('../lib/supabase', () => ({ supabase: { auth: { signInWithOAuth: (...args: unknown[]) => signInWithOAuth(...args), resend: (...args: unknown[]) => resend(...args), signInWithPassword: (...args: unknown[]) => signInWithPassword(...args), signUp: (...args: unknown[]) => signUp(...args) } } }))

describe('authentication forms', () => {
  beforeEach(() => { signInWithPassword.mockReset(); signUp.mockReset(); signInWithOAuth.mockReset(); resend.mockReset() })

  it.each(['login', 'register'] as const)('starts Google OAuth from %s without requiring email fields', async mode => {
    signInWithOAuth.mockResolvedValue({ error: null })
    render(<MemoryRouter><AuthPage mode={mode} /></MemoryRouter>)
    const google = screen.getByRole('button', { name: 'Continue with Google' })
    expect(google).toHaveAttribute('type', 'button')
    fireEvent.click(google)
    await waitFor(() => expect(signInWithOAuth).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: `${window.location.origin}/login` } }))
    expect(google).toBeDisabled()
    fireEvent.click(google)
    expect(signInWithOAuth).toHaveBeenCalledTimes(1)
    expect(signInWithPassword).not.toHaveBeenCalled()
    expect(signUp).not.toHaveBeenCalled()
  })

  it.each(['returned', 'thrown'])('allows retry after a %s OAuth error without clearing email', async failure => {
    if (failure === 'returned') signInWithOAuth.mockResolvedValue({ error: new Error('Provider disabled') })
    else signInWithOAuth.mockRejectedValue(new Error('Failed to fetch'))
    render(<MemoryRouter><AuthPage mode="login" /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveler@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not start Google sign-in')
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
    expect(screen.getByLabelText('Email address')).toHaveValue('traveler@example.com')
  })

  it('shows a cancelled callback without exposing provider details', () => {
    const previous = window.location.pathname + window.location.search + window.location.hash
    window.history.replaceState(null, '', '/login#error=access_denied&error_description=private-detail')
    try {
      render(<MemoryRouter><AuthPage mode="login" /></MemoryRouter>)
      expect(screen.getByRole('alert')).toHaveTextContent('Google sign-in was not completed')
      expect(screen.getByRole('alert')).not.toHaveTextContent('private-detail')
      expect(window.location.hash).toBe('')
      expect(signInWithOAuth).not.toHaveBeenCalled()
    } finally { window.history.replaceState(null, '', previous) }
  })

  it('submits credentials and shows authentication errors', async () => {
    signInWithPassword.mockResolvedValue({ error: new Error('Invalid login credentials') })
    render(<MemoryRouter><AuthPage mode="login" /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveler@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(signInWithPassword).toHaveBeenCalledWith({ email: 'traveler@example.com', password: 'password123' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login credentials')
    expect(signInWithPassword).toHaveBeenCalledTimes(1)
  })

  it('retries a temporary sign-in connection failure once and keeps the form ready', async () => {
    signInWithPassword.mockResolvedValue({ error: new Error('Failed to fetch') })
    render(<MemoryRouter><AuthPage mode="login" /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveler@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the sign-in service')
    expect(signInWithPassword).toHaveBeenCalledTimes(2)
    expect(screen.getByLabelText('Email address')).toHaveValue('traveler@example.com')
    expect(screen.getByLabelText('Password')).toHaveValue('password123')
  })

  it('explains email confirmation when sign-up has no session', async () => {
    signUp.mockResolvedValue({ data: { session: null }, error: null })
    render(<MemoryRouter><AuthPage mode="register" /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Alex Traveler' } })
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'alex@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secure-password-123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Check your email')
    expect(signUp).toHaveBeenCalledWith({ email: 'alex@example.com', password: 'secure-password-123', options: { data: { full_name: 'Alex Traveler' }, emailRedirectTo: `${window.location.origin}/login` } })
    resend.mockResolvedValue({ error: null })
    fireEvent.click(screen.getByRole('button', { name: 'Resend confirmation' }))
    expect(await screen.findByRole('button', { name: 'Confirmation email sent' })).toBeDisabled()
    expect(resend).toHaveBeenCalledWith({ type: 'signup', email: 'alex@example.com', options: { emailRedirectTo: `${window.location.origin}/login` } })
  })
})
