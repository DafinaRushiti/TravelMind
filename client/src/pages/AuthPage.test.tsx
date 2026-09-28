import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthPage } from './AuthPage'

const signInWithPassword = jest.fn()
const signUp = jest.fn()
const resend = jest.fn()
jest.mock('../lib/supabase', () => ({ supabase: { auth: { resend: (...args: unknown[]) => resend(...args), signInWithPassword: (...args: unknown[]) => signInWithPassword(...args), signUp: (...args: unknown[]) => signUp(...args) } } }))

describe('authentication forms', () => {
  beforeEach(() => { signInWithPassword.mockReset(); signUp.mockReset() })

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
