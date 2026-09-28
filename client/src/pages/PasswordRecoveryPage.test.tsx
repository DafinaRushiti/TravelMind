import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { PasswordRecoveryPage } from './PasswordRecoveryPage'

const resetPasswordForEmail = jest.fn()
const updateUser = jest.fn()
jest.mock('../lib/supabase', () => ({ supabase: { auth: { resetPasswordForEmail: (...args: unknown[]) => resetPasswordForEmail(...args), updateUser: (...args: unknown[]) => updateUser(...args) } } }))
beforeEach(() => { jest.resetAllMocks(); resetPasswordForEmail.mockResolvedValue({ error: null }); updateUser.mockResolvedValue({ error: null }) })
it('requests a recovery link with the app callback and does not reveal account existence', async () => {
  render(<MemoryRouter><PasswordRecoveryPage /></MemoryRouter>)
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveler@example.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
  expect(await screen.findByRole('status')).toHaveTextContent('If an account uses this email')
  expect(resetPasswordForEmail).toHaveBeenCalledWith('traveler@example.com', { redirectTo: `${window.location.origin}/reset-password` })
})
it('requires a session to change a password', () => {
  render(<MemoryRouter><PasswordRecoveryPage reset session={null} /></MemoryRouter>)
  expect(screen.getByRole('alert')).toHaveTextContent('expired')
  expect(screen.queryByRole('button', { name: 'Update password' })).not.toBeInTheDocument()
})
it('lets an authenticated user reveal and update their password', async () => {
  render(<MemoryRouter><PasswordRecoveryPage reset session={{ user: { id: 'u' } } as Session} /></MemoryRouter>)
  const input = screen.getByLabelText('New password')
  fireEvent.change(input, { target: { value: 'a-long-new-password' } })
  fireEvent.click(screen.getByRole('button', { name: /Show/ }))
  expect(input).toHaveAttribute('type', 'text')
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Your password has been updated')
  expect(updateUser).toHaveBeenCalledWith({ password: 'a-long-new-password' })
})
