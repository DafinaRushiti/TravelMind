import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link, MemoryRouter } from 'react-router-dom'
import { AiGuidePage } from './AiGuidePage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('../components/MapboxMap', () => ({ MapboxMap: ({ selectedId }: { selectedId: string | null }) => <div>Verified map markers {selectedId}</div> }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session

function renderPage() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><MemoryRouter><AiGuidePage session={session} /></MemoryRouter></QueryClientProvider>)
}

it('keeps linked trip and day context when navigating while Guide stays mounted', async () => {
  const plans = {
    'trip-a': { id: 'trip-a', title: 'Barcelona break', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-02-28' },
    'trip-b': { id: 'trip-b', title: 'Paris visit', destination_name: 'Paris', destination_country: 'France', start_date: '2028-03-01', end_date: '2028-03-01' },
  }
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({
    ok: true, json: async () => url.endsWith('/api/trips?page=1') ? { trips: Object.values(plans), hasMore: false }
      : url.endsWith('/api/trips/trip-a/itinerary') ? { trip: plans['trip-a'], days: [{ id: 'day-a', date: '2028-02-28', day_number: 1, items: [] }] }
        : { trip: plans['trip-b'], days: [{ id: 'day-b', date: '2028-03-01', day_number: 1, items: [] }] },
  }))
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={['/ai-guide?trip=trip-a&day=day-a']}><Link to="/ai-guide?trip=trip-b&day=day-b">Switch linked trip</Link><AiGuidePage session={session} /></MemoryRouter></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: /^plan$/i }))
  expect((await screen.findAllByRole('heading', { name: /2028-02-28/ })).length).toBeGreaterThan(0)
  expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-a')
  fireEvent.click(screen.getByRole('link', { name: 'Switch linked trip' }))
  expect((await screen.findAllByRole('heading', { name: /2028-03-01/ })).length).toBeGreaterThan(0)
  expect(screen.getByRole('combobox', { name: 'Trip context' })).toHaveValue('trip-b')
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-b'))
})

it('keeps trip, day, and draft across mobile planning views and focuses a saved stop on the map', async () => {
  const trip = { id: 'trip-a', title: 'Barcelona break', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-02-29' }
  global.fetch = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [trip], hasMore: false }) }
    if (url.endsWith('/api/trips/trip-a/itinerary')) return { ok: true, json: async () => ({ trip, days: [
      { id: 'day-a', date: '2028-02-28', day_number: 1, items: [] },
      { id: 'day-b', date: '2028-02-29', day_number: 2, items: [{ id: 'stop-b', title: 'Museum', start_time: '10:00', duration_minutes: 60, place_latitude: 41.4, place_longitude: 2.17 }] },
    ] }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  renderPage()
  await screen.findByRole('option', { name: /Barcelona break/ })
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip context' }), { target: { value: 'trip-a' } })
  await screen.findByRole('option', { name: /Day 2/ })
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip day' }), { target: { value: 'day-b' } })
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-b'))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Keep this draft' } })
  fireEvent.click(screen.getByRole('button', { name: /^plan$/i }))
  expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-b')
  fireEvent.click(screen.getByRole('button', { name: /^map$/i }))
  expect(screen.getByRole('button', { name: /^map$/i })).toHaveAttribute('aria-pressed', 'true')
  expect(await screen.findByText(/Verified map markers/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /^guide$/i }))
  expect(screen.getByRole('textbox', { name: 'Ask AI Guide' })).toHaveValue('Keep this draft')
  expect(screen.getByRole('combobox', { name: 'Trip context' })).toHaveValue('trip-a')
  expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-b')
})

it('sends selected trip context through Express and displays the reply', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/trips?page=1') ?
    { ok: true, json: async () => ({ trips: [{ id: 'trip-a', title: 'Barcelona break', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2026-10-01', end_date: '2026-10-04' }] }) } : url.endsWith('/api/trips/trip-a/itinerary') ?
    { ok: true, json: async () => ({ trip: { revision: 0 }, days: [{ id: 'day-a', date: '2026-10-01', day_number: 1, items: [] }] }) } :
    { ok: true, json: async () => ({ reply: 'Explore the old town in the afternoon.' }) })
  global.fetch = fetchMock
  renderPage()
  await screen.findByRole('option', { name: /Barcelona break/ })
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip context' }), { target: { value: 'trip-a' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'What can I do?' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('Explore the old town in the afternoon.')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/chat', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ message: 'What can I do?', trip_id: 'trip-a', history: [] }),
    headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
  }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'And tomorrow?' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url === 'http://localhost:3000/api/ai/chat')).toHaveLength(2))
  const followUp = JSON.parse(fetchMock.mock.calls.filter(([url]) => url === 'http://localhost:3000/api/ai/chat')[1][1].body)
  expect(followUp).toEqual(expect.objectContaining({ message: 'And tomorrow?', trip_id: 'trip-a', history: [
    { role: 'user', content: 'What can I do?' }, { role: 'assistant', content: 'Explore the old town in the afternoon.' },
  ] }))
})

it('keeps the question available after a provider failure', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/trips?page=1') ?
    { ok: true, json: async () => ({ trips: [] }) } :
    { ok: false, status: 502, json: async () => ({ error: { message: 'AI Guide is temporarily unavailable.' } }) })
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Ask a general question' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Suggest a museum' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('AI Guide is temporarily unavailable.')
  expect(screen.getByRole('textbox', { name: 'Ask AI Guide' })).toHaveValue('Suggest a museum')
})

it('starts planning with Send and keeps detailed editing in Plan', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/trips?page=1') ?
    { ok: true, json: async () => ({ trips: [] }) } :
    { ok: true, json: async () => ({ context: { destination: 'Paris', start_date: '2026-10-02', end_date: '2026-10-06', interests: ['art'], pace: 'relaxed', commitments: [] }, questions: [] }) })
  global.fetch = fetchMock
  renderPage()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Paris October 2 to 6 2026, art' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByLabelText('Editable trip brief')).toBeInTheDocument()
  fireEvent.click(screen.getByText('Edit trip details'))
  fireEvent.click(screen.getByRole('button', { name: /^plan$/i }))
  expect(within(screen.getByRole('region', { name: 'Current day and proposed plan' })).getByRole('textbox', { name: 'Brief destination' })).toHaveValue('Paris')
  expect(screen.getByRole('button', { name: /^plan$/i })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.change(screen.getByRole('textbox', { name: 'Brief destination' }), { target: { value: 'Lyon' } })
  expect(screen.getByRole('textbox', { name: 'Brief destination' })).toHaveValue('Lyon')
  expect(screen.getByText('Preview only · not saved')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/planning-context', expect.objectContaining({ method: 'POST', body: JSON.stringify({ message: 'Paris October 2 to 6 2026, art' }) }))
  fireEvent.click(screen.getByRole('button', { name: 'Discard brief' }))
  expect(screen.queryByLabelText('Editable trip brief')).not.toBeInTheDocument()
})

it('asks a focused follow-up and keeps corrected context through the next extraction', async () => {
  const initial = { destination: 'Paris', start_date: '2028-10-02', end_date: '2028-10-06', selected_day: null, interests: ['art'], pace: 'relaxed', commitments: [] }
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [] }) }
    if (url.endsWith('/api/ai/planning-context')) {
      const count = fetchMock.mock.calls.filter(([calledUrl]: [string]) => calledUrl.endsWith('/api/ai/planning-context')).length
      return { ok: true, json: async () => count === 1
        ? { context: initial, questions: ['Which trip day would you like to plan first?'] }
        : { context: { ...initial, destination: 'Lyon', selected_day: '2028-10-04' }, questions: [] } }
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Choose with me' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Paris October 2 to 6 2028' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText(/Which trip day would you like to plan first/)).toBeInTheDocument()
  fireEvent.click(screen.getByText('Edit trip details'))
  fireEvent.change(screen.getByRole('textbox', { name: 'Brief destination' }), { target: { value: 'Lyon' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Plan October 4 first' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(screen.getByLabelText('Brief selected day')).toHaveValue('2028-10-04'))
  expect(screen.getByRole('textbox', { name: 'Brief destination' })).toHaveValue('Lyon')
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/planning-context', expect.objectContaining({
    body: JSON.stringify({ message: 'Plan October 4 first', context: { ...initial, destination: 'Lyon' } }),
  }))
})

it('automatically resolves an exact city and synchronizes the unsaved Plan summary', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [] }) }
    if (url.endsWith('/api/ai/planning-context')) return { ok: true, json: async () => ({ context: { destination: 'Barcelona', start_date: '2028-02-28', end_date: '2028-03-01', interests: [], pace: null, commitments: [] }, questions: [] }) }
    if (url.includes('/api/destinations/search')) return { ok: true, json: async () => ({ destinations: [{ id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' }] }) }
    if (url.endsWith('/api/destinations/trip-preview')) return { ok: true, json: async () => ({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: [{ day_number: 1, date: '2028-02-28' }, { day_number: 2, date: '2028-02-29' }, { day_number: 3, date: '2028-03-01' }], saved: false }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Choose with me' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Barcelona in February 2028' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByLabelText('Editable trip brief')
  fireEvent.click(screen.getByText('Edit trip details'))
  expect(await screen.findByText(/Destination checked:/)).toBeInTheDocument()
  expect(screen.getByText(/3 days, 2028-02-28 to 2028-03-01/)).toBeInTheDocument()
  expect(within(screen.getByLabelText('Unsaved trip summary')).getByText('Barcelona')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /^plan$/i }))
  fireEvent.click(screen.getByRole('button', { name: 'Continue in Guide' }))
  expect(screen.getByText(/Destination checked:/)).toBeInTheDocument()
  expect(screen.getByText(/3 days, 2028-02-28 to 2028-03-01/)).toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalledWith('http://localhost:3000/api/trips', expect.anything())
  fireEvent.change(screen.getByRole('textbox', { name: 'Brief destination' }), { target: { value: 'Paris' } })
  expect(screen.queryByText(/Destination checked:/)).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Update trip details' })).toHaveAttribute('aria-pressed', 'true')
})

it('plans a verified trip automatically after required details without saving it', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [] }) }
    if (url.endsWith('/api/ai/planning-context')) return { ok: true, json: async () => ({ context: { destination: 'Milan', start_date: '2028-10-02', end_date: '2028-10-02', selected_day: null, interests: ['malls'], pace: 'relaxed', commitments: [] }, questions: ['Which trip day would you like to plan first?'] }) }
    if (url.includes('/api/destinations/search')) return { ok: true, json: async () => ({ destinations: [{ id: 'milan-city', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, provider: 'Mapbox' }] }) }
    if (url.endsWith('/api/destinations/trip-preview')) return { ok: true, json: async () => ({ destination: { id: 'milan-city', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, timezone: 'Europe/Rome', provider: 'Mapbox' }, days: [{ day_number: 1, date: '2028-10-02' }], saved: false }) }
    if (url.endsWith('/api/ai/new-trip/select-places')) return { ok: true, json: async () => ({ places: [{ id: 'geo-1', name: 'Verified mall', latitude: 45.46, longitude: 9.19, category: 'commercial.shopping_mall', address: 'Milan', provider: 'Geoapify', attribution: 'Geoapify' }], days: [{ date: '2028-10-02', place_ids: ['geo-1'] }] }) }
    if (url.endsWith('/api/ai/new-trip/day-preview')) return { ok: true, json: async () => ({ preview: { destination: { id: 'milan-city', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, timezone: 'Europe/Rome', provider: 'Mapbox' }, day_date: '2028-10-02', items: [{ place_id: 'geo-1', name: 'Verified mall', address: 'Milan', latitude: 45.46, longitude: 9.19, start_time: '10:00', duration_minutes: 60, duration_is_suggestion: true }], route: null, route_unavailable: true, saved: false } }) }
    if (url.endsWith('/api/ai/new-trip/multi-day-proposals')) return { ok: true, json: async () => ({ proposal: { id: '00000000-0000-4000-8000-000000000001', title: 'Milan trip', destination_name: 'Milan', destination_country: 'Italy', start_date: '2028-10-02', end_date: '2028-10-02', day_date: '2028-10-02', expires_at: '2028-10-02T12:00:00Z', status: 'pending', trip_id: null, operations: [{ placeId: 'geo-1', name: 'Verified mall', startTime: '10:00', durationMinutes: 60 }] } }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  renderPage()
  expect(screen.getByRole('button', { name: 'Plan for me' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Milan October 2, 2028, I want malls' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByLabelText('Editable trip brief')
  fireEvent.click(screen.getByText('Edit trip details'))
  expect(screen.queryByText(/Which trip day/)).not.toBeInTheDocument()
  expect(await screen.findByText(/I drafted 1 day using 1 verified place/)).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Confirm and create trip' })).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/new-trip/select-places', expect.objectContaining({ method: 'POST' }))
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/new-trip/day-preview', expect.objectContaining({ method: 'POST' }))
  expect(fetchMock.mock.calls.some(([url]: [string]) => url.endsWith('/api/ai/new-trip/proposals/anything/apply'))).toBe(false)
})

it('asks for preferences before automatic planning when the brief has none', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/trips?page=1')
    ? { ok: true, json: async () => ({ trips: [] }) }
    : { ok: true, json: async () => ({ context: { destination: 'Milan', start_date: '2028-10-02', end_date: '2028-10-03', selected_day: null, interests: [], pace: null, commitments: [] }, questions: ['Which trip day would you like to plan first?'] }) })
  renderPage()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Milan October 2 to 3, 2028' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText(/What would you like to see or eat/)).toBeInTheDocument()
  expect(screen.queryByText(/Which trip day/)).not.toBeInTheDocument()
  expect((global.fetch as jest.Mock).mock.calls.some(([url]: [string]) => url.endsWith('/api/places/discover'))).toBe(false)
})

it('routes a later date correction through the planning composer and invalidates the verified city', async () => {
  let planningCalls = 0
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [], hasMore: false }) }
    if (url.endsWith('/api/ai/planning-context')) {
      planningCalls += 1
      return { ok: true, json: async () => ({ context: { destination: 'Barcelona', start_date: planningCalls === 1 ? '2028-02-28' : '2028-03-02', end_date: planningCalls === 1 ? '2028-03-01' : '2028-03-04', interests: [], pace: null, commitments: [] }, questions: [] }) }
    }
    if (url.includes('/api/destinations/search')) return { ok: true, json: async () => ({ destinations: [{ id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' }] }) }
    if (url.endsWith('/api/destinations/trip-preview')) return { ok: true, json: async () => ({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: [{ day_number: 1, date: '2028-02-28' }], saved: false }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Choose with me' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Barcelona February 28 to March 1, 2028' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByLabelText('Editable trip brief')
  fireEvent.click(screen.getByText('Edit trip details'))
  expect(await screen.findByText(/Destination checked:/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Find places or ask' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Update trip details' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Actually March 2 to 4, 2028' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(screen.getByLabelText('Brief arrival date')).toHaveValue('2028-03-02'))
  expect(screen.queryByText(/Destination checked:/)).not.toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalledWith('http://localhost:3000/api/ai/chat', expect.anything())
})

it('shows backend-verified AI place cards for an unsaved trip without requiring favorites', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [], hasMore: false }) }
    if (url.endsWith('/api/ai/planning-context')) return { ok: true, json: async () => ({ context: { destination: 'Barcelona', start_date: '2028-02-28', end_date: '2028-03-01', interests: ['art'], pace: null, commitments: [] }, questions: [] }) }
    if (url.includes('/api/destinations/search')) return { ok: true, json: async () => ({ destinations: [{ id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' }] }) }
    if (url.endsWith('/api/destinations/trip-preview')) return { ok: true, json: async () => ({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: [{ day_number: 1, date: '2028-02-28' }, { day_number: 2, date: '2028-02-29' }, { day_number: 3, date: '2028-03-01' }], saved: false }) }
    if (url.endsWith('/api/ai/chat')) return { ok: true, json: async () => ({ reply: 'Here are verified places to consider.', destination_id: 'city-1', places: Array.from({ length: 5 }, (_, index) => ({ id: `geo-${index + 1}`, name: index === 0 ? 'Real museum' : `Other place ${index}`, latitude: 41.4, longitude: 2.17, category: 'tourism', address: 'Barcelona', provider: 'Geoapify', attribution: '© OpenStreetMap contributors · Geoapify' })) }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Choose with me' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Barcelona in February 2028' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByLabelText('Editable trip brief')
  fireEvent.click(screen.getByText('Edit trip details'))
  await screen.findByText(/Destination checked:/)
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Which museums should I visit?' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('Real museum')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/chat', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ message: 'Which museums should I visit?', destination_selection: {
      destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01',
    }, history: [] }),
  }))
  fireEvent.click(screen.getByRole('button', { name: 'Show another' }))
  expect(screen.getByText('Other place 4')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Show another' }))
  fireEvent.click(screen.getAllByRole('button', { name: 'Include in preview' })[0])
  expect(screen.getByText('1 place included in this unsaved preview.')).toBeInTheDocument()
})

it('revises an unsaved day from Guide using its verified places and selected constraints', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [], hasMore: false }) }
    if (url.endsWith('/api/ai/planning-context')) return { ok: true, json: async () => ({ context: { destination: 'Barcelona', start_date: '2028-02-28', end_date: '2028-02-28', interests: ['art'], pace: 'relaxed', commitments: [] }, questions: [] }) }
    if (url.includes('/api/destinations/search')) return { ok: true, json: async () => ({ destinations: [{ id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' }] }) }
    if (url.endsWith('/api/destinations/trip-preview')) return { ok: true, json: async () => ({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, timezone: 'Europe/Madrid', provider: 'Mapbox' }, days: [{ day_number: 1, date: '2028-02-28' }], saved: false }) }
    if (url.endsWith('/api/ai/chat')) return { ok: true, json: async () => ({ reply: 'A verified museum nearby.', destination_id: 'city-1', places: [{ id: 'geo-1', name: 'Museum', latitude: 41.4, longitude: 2.17, category: 'tourism.museum', address: 'Barcelona', provider: 'Geoapify', attribution: 'Geoapify' }] }) }
    if (url.endsWith('/api/ai/new-trip/revise-day-preview')) return { ok: true, json: async () => ({ preview: { destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, timezone: 'Europe/Madrid', provider: 'Mapbox' }, day_date: '2028-02-28', items: [{ place_id: 'geo-1', name: 'Museum', address: 'Barcelona', latitude: 41.4, longitude: 2.17, start_time: '11:00', duration_minutes: 60, duration_is_suggestion: true }], route: null, route_unavailable: true, saved: false }, changes: ['Museum moved from 08:00 to 11:00.'] }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Choose with me' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'A relaxed art day in Barcelona on February 28, 2028' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByLabelText('Editable trip brief')
  fireEvent.click(screen.getByText('Edit trip details'))
  await screen.findByText(/Destination checked:/)
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Show me a museum' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Include in preview' }))
  fireEvent.click(screen.getByRole('button', { name: 'Build manual plan' }))
  expect(await screen.findByText('Unsaved preview · 2028-02-28')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Revise day plan' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Move the museum to 11' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('Museum moved from 08:00 to 11:00.')).toBeInTheDocument()
  expect(screen.getByText('11:00 · Museum')).toBeInTheDocument()
  const revisionCall = fetchMock.mock.calls.find(([url]: [string]) => url.endsWith('/api/ai/new-trip/revise-day-preview'))
  expect(JSON.parse(revisionCall?.[1].body)).toMatchObject({ day_date: '2028-02-28', place_ids: ['geo-1'], request: 'Move the museum to 11', preferences: 'art', constraints: { pace: 'relaxed' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'On day 9 move lunch later' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText(/That day has no draft itinerary yet/)).toBeInTheDocument()
  expect(fetchMock.mock.calls.filter(([url]: [string]) => url.endsWith('/api/ai/new-trip/revise-day-preview'))).toHaveLength(1)
  expect(fetchMock).not.toHaveBeenCalledWith('http://localhost:3000/api/ai/new-trip/proposals', expect.anything())
})

it('shows an unsaved proposal and applies it only after explicit confirmation', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [{ id: 'trip-a', title: 'Barcelona break', destination_name: 'Barcelona', destination_country: null, start_date: '2026-10-01', end_date: '2026-10-04' }] }) }
    if (url.endsWith('/api/trips/trip-a/itinerary')) return { ok: true, json: async () => ({ trip: { revision: 0 }, days: [{ id: 'day-a', date: '2026-10-01', day_number: 1, items: [] }] }) }
    if (url.endsWith('/api/ai/itinerary/proposals')) return { ok: true, json: async () => ({ proposal: { id: 'proposal-a', expires_at: '2026-10-01T12:00:00Z', items: [{ favorite_id: 'place-a', name: 'City museum', address: null, latitude: null, longitude: null, start_time: '09:00', duration_minutes: 60 }] } }) }
    return { ok: true, json: async () => ({ proposal: { status: 'applied' } }) }
  })
  global.fetch = fetchMock
  renderPage()
  await screen.findByRole('option', { name: /Barcelona break/ })
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip context' }), { target: { value: 'trip-a' } })
  await screen.findByRole('option', { name: /Day 1/ })
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip day' }), { target: { value: 'day-a' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Suggest a day plan' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  fireEvent.click(screen.getByRole('button', { name: /^plan$/i }))
  expect(await screen.findByText(/Preview.*not applied/)).toBeInTheDocument()
  expect(screen.getByText(/City museum/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /^map$/i }))
  fireEvent.click(screen.getByRole('button', { name: /^guide$/i }))
  fireEvent.click(screen.getByRole('button', { name: /^plan$/i }))
  expect(screen.getByText(/Preview.*not applied/)).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-a')
  expect(fetchMock).not.toHaveBeenCalledWith('http://localhost:3000/api/ai/itinerary/proposals/proposal-a/apply', expect.anything())
  fireEvent.click(screen.getByRole('button', { name: 'Confirm and add to trip' }))
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/itinerary/proposals/proposal-a/apply', expect.objectContaining({ method: 'POST' })))
  expect(await screen.findByText('The proposed stops were added to your trip.')).toBeInTheDocument()
})

it('checks an uncertain existing-trip confirmation before offering a new change', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [{ id: 'trip-a', title: 'Barcelona break', destination_name: 'Barcelona', destination_country: 'Spain' }], hasMore: false }) }
    if (url.endsWith('/api/trips/trip-a/itinerary')) return { ok: true, json: async () => ({ trip: { revision: 0 }, days: [{ id: 'day-a', date: '2028-02-28', day_number: 1, items: [] }] }) }
    if (url.endsWith('/api/ai/itinerary/proposals')) return { ok: true, json: async () => ({ proposal: { id: 'proposal-a', expires_at: '2028-02-28T12:00:00Z', items: [{ favorite_id: 'place-a', name: 'Museum', address: null, latitude: null, longitude: null, start_time: '09:00', duration_minutes: 60 }] } }) }
    if (url.endsWith('/apply')) return { ok: false, json: async () => ({ error: { message: 'Connection lost after saving.' } }) }
    if (url.endsWith('/proposals/proposal-a')) return { ok: true, json: async () => ({ proposal: { status: 'applied', expires_at: '2028-02-28T12:00:00Z' } }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  renderPage()
  await screen.findByRole('option', { name: /Barcelona break/ })
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip context' }), { target: { value: 'trip-a' } })
  await screen.findByRole('option', { name: /Day 1/ })
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip day' }), { target: { value: 'day-a' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Suggest a day plan' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm and add to trip' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Check save status' }))
  expect(await screen.findByText('The proposed stops were added to your trip.')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/itinerary/proposals/proposal-a', expect.anything())
})

it('keeps a failed planning description available for retry without falling back to general chat', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/trips?page=1')
    ? { ok: true, json: async () => ({ trips: [] }) }
    : { ok: false, status: 502, json: async () => ({ error: { message: 'Planning temporarily unavailable.' } }) })
  global.fetch = fetchMock
  renderPage()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Paris next October' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Planning temporarily unavailable.')
  expect(screen.getByRole('textbox', { name: 'Ask AI Guide' })).toHaveValue('Paris next October')
  expect(fetchMock).not.toHaveBeenCalledWith('http://localhost:3000/api/ai/chat', expect.anything())
 })

it('offers verified restaurant choices for a saved-day add request and saves only the chosen place', async () => {
  const trip = { id: 'trip-a', title: 'Milan trip', destination_name: 'Milan', destination_country: 'Italy', revision: 1 }
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [trip], hasMore: false }) }
    if (url.endsWith('/api/trips/trip-a/itinerary')) return { ok: true, json: async () => ({ trip, days: [{ id: 'day-a', date: '2026-09-26', day_number: 2, items: [{ id: 'stop-a', title: 'Museum', start_time: '10:00', duration_minutes: 60, place_latitude: 45.46, place_longitude: 9.19 }] }] }) }
    if (url.endsWith('/api/places/trip/trip-a?category=restaurants')) return { ok: true, json: async () => ({ places: [
      { id: 'restaurant-a', name: 'Trattoria Milano', address: 'Milan, Italy', attribution: 'Geoapify' },
      { id: 'restaurant-b', name: 'Restaurant B', address: 'Milan, Italy', attribution: 'Geoapify' },
      { id: 'restaurant-c', name: 'Restaurant C', address: 'Milan, Italy', attribution: 'Geoapify' },
      { id: 'restaurant-d', name: 'Restaurant D', address: 'Milan, Italy', attribution: 'Geoapify' },
      { id: 'restaurant-e', name: 'Restaurant E', address: 'Milan, Italy', attribution: 'Geoapify' },
    ] }) }
    if (url.endsWith('/api/trip-days/day-a/places')) return { ok: true, json: async () => ({ item: { id: 'new-stop' } }) }
    if (url.includes('/journey')) return { ok: true, json: async () => ({ journey: null, itineraryChanged: false }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  renderPage()
  await screen.findByRole('option', { name: /Milan trip/ })
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip context' }), { target: { value: 'trip-a' } })
  await screen.findByRole('option', { name: /Day 2/ })
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip day' }), { target: { value: 'day-a' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Add 1 more food stop im craving some pasta' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('Trattoria Milano')).toBeInTheDocument()
  expect(screen.queryByText('Restaurant E')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'More choices' }))
  expect(screen.getByText('Restaurant E')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Previous choices' }))
  expect(fetchMock).not.toHaveBeenCalledWith('http://localhost:3000/api/trip-days/day-a/places', expect.anything())
  fireEvent.click(screen.getAllByRole('button', { name: 'Add to this day' })[0])
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/trip-days/day-a/places', expect.objectContaining({ method: 'POST', body: JSON.stringify({ place_id: 'restaurant-a', expected_revision: 1 }) })))
})

it('keeps an unsaved manual stop draft while switching Guide, Plan, and Map', async () => {
  const trip = { id: 'trip-a', title: 'Barcelona break', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', status: 'upcoming', revision: 0, start_date: '2028-02-28', end_date: '2028-02-28' }
  global.fetch = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [trip], hasMore: false }) }
    if (url.endsWith('/api/trips/trip-a/itinerary')) return { ok: true, json: async () => ({ trip, days: [{ id: 'day-a', date: '2028-02-28', day_number: 1, items: [] }] }) }
    if (url.includes('/api/favorites')) return { ok: true, json: async () => ({ favorites: [], hasMore: false }) }
    if (url.endsWith('/journey')) return { ok: true, json: async () => ({ journey: null, itineraryChanged: false }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={['/ai-guide?trip=trip-a&day=day-a']}><AiGuidePage session={session} /></MemoryRouter></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: /^plan$/i }))
  fireEvent.click(await screen.findByText('Add or edit stops'))
  fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), { target: { value: 'Keep this museum draft' } })
  fireEvent.click(screen.getByRole('button', { name: /^map$/i }))
  fireEvent.click(screen.getByRole('button', { name: /^guide$/i }))
  fireEvent.click(screen.getByRole('button', { name: /^plan$/i }))
  expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Keep this museum draft')
  expect(screen.getByRole('region', { name: 'Trip itinerary' })).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Open trip' })).not.toBeInTheDocument()
})
