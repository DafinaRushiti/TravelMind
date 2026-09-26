import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { ProfilePage } from './ProfilePage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))

const session = {
  access_token: 'test-token',
  user: { email: 'traveler@example.com', user_metadata: { full_name: 'Traveler' } },
} as unknown as Session

describe('profile page', () => {
  afterEach(() => { jest.restoreAllMocks() })

  it('retries a failed load before allowing profile edits', async () => {
    global.fetch = jest.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({ ok: true, json: async () => ({ profile: { full_name: 'Alex' } }) })
    render(<MemoryRouter><ProfilePage session={session} /></MemoryRouter>)
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be loaded')
    expect(screen.queryByLabelText('Full name')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByDisplayValue('Alex')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled()
  })

  it('keeps unsaved changes when saving fails', async () => {
    global.fetch = jest.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ profile: { full_name: 'Alex' } }) }).mockRejectedValueOnce(new Error('Offline'))
    render(<MemoryRouter><ProfilePage session={session} /></MemoryRouter>)
    await screen.findByDisplayValue('Alex')
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Alex Traveler' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be saved')
    expect(screen.getByDisplayValue('Alex Traveler')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeEnabled()
  })

  it('loads and saves the signed-in user profile through the API', async () => {
    const fetchMock = jest.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ profile: { id: 'user-a', full_name: 'Alex' } }) } as Response)
      .mockResolvedValueOnce({ ok: true } as Response)
    global.fetch = fetchMock
    render(<MemoryRouter><ProfilePage session={session} /></MemoryRouter>)
    expect(await screen.findByDisplayValue('Alex')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/profile', expect.objectContaining({ headers: { Authorization: 'Bearer test-token' } }))
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Alex Traveler' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/profile', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ full_name: 'Alex Traveler' }),
      headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' },
    })))
    expect(await screen.findByText('Profile saved.')).toBeInTheDocument()
  })
})
