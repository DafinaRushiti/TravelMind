import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import type { Trip } from '../services/trips'
import { TripPrimaryAction } from './TripPrimaryAction'
jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { user: { id: 'user' }, access_token: 'test' } as unknown as Session
const trip: Trip = { id: 'trip', title: 'Amsterdam', destination_name: 'Amsterdam', destination_country: 'Netherlands', destination_timezone: 'Europe/Amsterdam', start_date: '2030-10-01', end_date: '2030-10-02', status: 'active', revision: 1 }
function show(status: Trip['status'] = 'active') {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><TripPrimaryAction session={session} trip={{ ...trip, status }} /></MemoryRouter></QueryClientProvider>)
}
function mockJourney(journey: { current_item_id: string | null } | null, items = [{ id: 'stop' }]) {
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/itinerary') ? { days: [{ id: 'day', date: '2030-10-01', items }] } : { journey } }))
}
it('starts an active trip even when its dates are not today', async () => {
  mockJourney(null); show()
  expect(await screen.findByRole('link', { name: /Start journey/ })).toHaveAttribute('href', '/ai-guide?trip=trip&view=guide&day=day&journey=start')
})
it('continues the saved current stop of an active journey', async () => {
  mockJourney({ current_item_id: 'stop' }); show()
  expect(await screen.findByRole('link', { name: /Continue journey/ })).toHaveAttribute('href', '/ai-guide?trip=trip&view=guide&day=day&journey=start')
})
it('reviews a finished day without restarting it', async () => {
  mockJourney({ current_item_id: null }); show()
  expect(await screen.findByRole('link', { name: /Review day/ })).toHaveAttribute('href', '/ai-guide?trip=trip&view=plan&day=day')
})
it('offers editing for an active trip with no stops', async () => {
  mockJourney(null, []); show()
  expect(await screen.findByRole('link', { name: /Edit plan/ })).toHaveAttribute('href', '/ai-guide?trip=trip&view=plan&day=day')
})
it('preserves the planning action for drafts', () => {
  mockJourney(null); show('draft')
  expect(screen.getByRole('link', { name: /Continue planning/ })).toHaveAttribute('href', '/ai-guide?trip=trip&view=guide')
})
