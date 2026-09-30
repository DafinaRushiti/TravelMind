import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { TripDestinationPreview } from './TripDestinationPreview'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token' } as Session
const city = { id: 'milan-it', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, provider: 'Mapbox' }
function mount(onVerified?: jest.Mock) {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}><TripDestinationPreview automatic session={session} name="Milan" start="2028-10-02" end="2028-10-03" onVerified={onVerified} /></QueryClientProvider>)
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

it('asks for a city when the destination text is a country, even if one same-named place is returned', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.includes('/search')
    ? { destinations: [{ ...city, id: 'france-ireland', name: 'France', country: 'Ireland' }] }
    : { destination: { ...city, id: 'france-ireland', name: 'France', country: 'Ireland', timezone: 'Europe/Dublin' }, days: [{ date: '2028-10-02', day_number: 1 }], saved: false } }))
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}><TripDestinationPreview automatic session={session} name="France" start="2028-10-02" end="2028-10-02" /></QueryClientProvider>)
  expect(await screen.findByText('France is a country. Which city will you visit there?')).toBeInTheDocument()
  expect(screen.getByText('Type the city you are visiting in the message box below.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'France, Ireland' })).not.toBeInTheDocument()
  expect(global.fetch).toHaveBeenCalledTimes(1)
})

it('deduplicates repeated provider matches for the same city', async () => {
  const duplicate = { ...city, id: 'milan-locality' }
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.includes('/search') ? { destinations: [city, duplicate] } : { destination: { ...city, timezone: 'Europe/Rome' }, days: [{ date: '2028-10-02', day_number: 1 }], saved: false } }))
  mount()
  expect(await screen.findByText(/Destination checked:/)).toBeInTheDocument()
  expect(global.fetch).toHaveBeenCalledTimes(2)
})

it('lets the traveler search for and verify a different destination', async () => {
  const paris = { ...city, id: 'paris-fr', name: 'Paris', country: 'France' }
  const fetchMock = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
    if (url.includes('/search')) return { ok: true, json: async () => url.includes('Paris%2C%20France') ? { destinations: [paris] } : { destinations: [city, { ...city, id: 'milan-us', country: 'United States' }] } }
    const body = JSON.parse(String(options?.body)) as { destination_name: string }
    return { ok: true, json: async () => ({ destination: { ...paris, name: body.destination_name, timezone: 'Europe/Paris' }, days: [{ date: '2028-10-02', day_number: 1 }], saved: false }) }
  })
  global.fetch = fetchMock
  mount()
  await screen.findByText('Which destination did you mean?')
  fireEvent.change(screen.getByRole('textbox', { name: 'Search another city or destination' }), { target: { value: 'Paris, France' } })
  fireEvent.click(screen.getByRole('button', { name: 'Search' }))
  expect(await screen.findByText(/Destination checked:/)).toHaveTextContent('Paris, France')
  expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/destinations/trip-preview'), expect.objectContaining({ method: 'POST', body: expect.stringContaining('Paris') }))
})

it('does not restore a discarded destination when its verification finishes later', async () => {
  let finishVerification: ((value: Response) => void) | undefined
  global.fetch = jest.fn().mockImplementation((url: string) => url.includes('/search')
    ? Promise.resolve({ ok: true, json: async () => ({ destinations: [city] }) })
    : new Promise<Response>(resolve => { finishVerification = resolve }))
  const onVerified = jest.fn()
  mount(onVerified)
  await waitFor(() => expect(finishVerification).toBeDefined())
  fireEvent.click(screen.getByRole('button', { name: 'Change place' }))
  expect(onVerified).toHaveBeenLastCalledWith(null)
  await act(async () => {
    finishVerification?.({ ok: true, json: async () => ({ destination: { ...city, timezone: 'Europe/Rome' }, days: [{ date: '2028-10-02', day_number: 1 }], saved: false }) } as Response)
  })
  expect(screen.queryByText(/Destination checked:/)).not.toBeInTheDocument()
  expect(onVerified).not.toHaveBeenCalledWith(expect.objectContaining({ destination: expect.objectContaining({ id: city.id }) }))
})
