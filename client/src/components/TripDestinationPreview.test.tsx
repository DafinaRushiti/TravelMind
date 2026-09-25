import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { TripDestinationPreview } from './TripDestinationPreview'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token' } as Session
const city = { id: 'milan-it', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, provider: 'Mapbox' }
function mount() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}><TripDestinationPreview automatic session={session} name="Milan" start="2028-10-02" end="2028-10-03" /></QueryClientProvider>)
}

it('automatically searches and verifies a unique exact destination', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.includes('/search') ? { destinations: [city] } : { destination: { ...city, timezone: 'Europe/Rome' }, days: [{ date: '2028-10-02', day_number: 1 }, { date: '2028-10-03', day_number: 2 }], saved: false } }))
  mount()
  expect(await screen.findByText(/Destination checked:/)).toHaveTextContent('Milan, Italy')
  expect(global.fetch).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('button', { name: 'Find my destination' })).not.toBeInTheDocument()
})

it('asks for a choice when two verified destinations share the name', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.includes('/search') ? { destinations: [city, { ...city, id: 'milan-us', country: 'United States' }] } : { destination: { ...city, timezone: 'Europe/Rome' }, days: [{ date: '2028-10-02', day_number: 1 }], saved: false } }))
  mount()
  await screen.findByText('Which destination did you mean?')
  expect(global.fetch).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button', { name: 'Milan, Italy' }))
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(2))
})
