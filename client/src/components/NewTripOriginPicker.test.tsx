import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { NewTripOriginPicker, type DraftOrigin } from './NewTripOriginPicker'
import { authenticatedRequest } from '../services/authenticated-api'
jest.mock('../services/authenticated-api', () => ({ authenticatedRequest: jest.fn() }))
const onChange = jest.fn()
const session = { user: { id: 'user' } } as Session
const trip = { destination: { id: 'city', name: 'Milan', country: 'Italy', timezone: 'Europe/Rome', latitude: 45.46, longitude: 9.19, provider: 'Mapbox' as const }, days: [{ date: '2030-05-10', day_number: 1 }], saved: false as const }
function Harness() {
  const [origin, setOrigin] = useState<DraftOrigin | null>(null)
  return <NewTripOriginPicker session={session} trip={{ ...trip, origin }} onChange={value => { onChange(value); setOrigin(value) }} />
}
beforeEach(() => { jest.resetAllMocks(); jest.mocked(authenticatedRequest).mockResolvedValue({ choices: [{ id: 'hotel', name: 'Verified Hotel', address: 'Via Test 1, Milan', latitude: 45.46, longitude: 9.19, attribution: 'Geoapify' }] }) })
it('requires a reviewed match, separately opts into a return walk, and lets the traveler remove it', async () => {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Harness /></QueryClientProvider>)
  fireEvent.change(screen.getByRole('textbox', { name: 'Hotel name or address' }), { target: { value: 'Test Hotel' } })
  fireEvent.click(screen.getByRole('button', { name: 'Find starting place' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Start here' }))
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ external_place_id: 'hotel', return_to_origin: false }))
  fireEvent.click(screen.getByRole('checkbox'))
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ return_to_origin: true }))
  fireEvent.click(screen.getByRole('button', { name: 'Remove starting place' }))
  expect(onChange).toHaveBeenLastCalledWith(null)
  const body = JSON.parse(String(jest.mocked(authenticatedRequest).mock.calls[0][2]?.body))
  expect(body).toMatchObject({ query: 'Test Hotel', destination_name: 'Milan' })
  expect(body.latitude).toBeUndefined()
})
