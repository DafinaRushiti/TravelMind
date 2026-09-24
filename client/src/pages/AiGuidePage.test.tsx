import { fireEvent, render, screen, waitFor } from '@testing-library/react'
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
  expect(await screen.findByRole('heading', { name: /Day 1 · 2028-02-28/ })).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-a')
  fireEvent.click(screen.getByRole('link', { name: 'Switch linked trip' }))
  expect(await screen.findByRole('heading', { name: /Day 1 · 2028-03-01/ })).toBeInTheDocument()
  expect(screen.getByRole('combobox', { name: 'Trip context' })).toHaveValue('trip-b')
  expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-b')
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
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Keep this draft' } })
  fireEvent.click(screen.getByRole('button', { name: /^plan$/i }))
  expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-b')
  fireEvent.click(screen.getByRole('button', { name: 'View Museum on map' }))
  expect(screen.getByRole('button', { name: /^map$/i })).toHaveAttribute('aria-pressed', 'true')
  expect(await screen.findByText('Verified map markers stop-b')).toBeInTheDocument()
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
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/chat', expect.objectContaining({
    body: JSON.stringify({ message: 'And tomorrow?', trip_id: 'trip-a', history: [
      { role: 'user', content: 'What can I do?' }, { role: 'assistant', content: 'Explore the old town in the afternoon.' },
    ] }),
  })))
})

it('keeps the question available after a provider failure', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/trips?page=1') ?
    { ok: true, json: async () => ({ trips: [] }) } :
    { ok: false, status: 502, json: async () => ({ error: { message: 'AI Guide is temporarily unavailable.' } }) })
  renderPage()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Suggest a museum' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('AI Guide is temporarily unavailable.')
  expect(screen.getByRole('textbox', { name: 'Ask AI Guide' })).toHaveValue('Suggest a museum')
})

it('previews and corrects an unsaved new-trip brief', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/trips?page=1') ?
    { ok: true, json: async () => ({ trips: [] }) } :
    { ok: true, json: async () => ({ context: { destination: 'Paris', start_date: '2026-10-02', end_date: '2026-10-06', interests: ['art'], pace: 'relaxed', commitments: [] }, questions: [] }) })
  global.fetch = fetchMock
  renderPage()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Paris October 2 to 6 2026, art' } })
  fireEvent.click(screen.getByRole('button', { name: 'Preview trip brief' }))
  expect(await screen.findByLabelText('Editable trip brief')).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Brief destination' })).toHaveValue('Paris')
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
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Paris October 2 to 6 2028' } })
  fireEvent.click(screen.getByRole('button', { name: 'Preview trip brief' }))
  expect(await screen.findByText(/Next question: Which trip day would you like to plan first/)).toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox', { name: 'Brief destination' }), { target: { value: 'Lyon' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Plan October 4 first' } })
  fireEvent.click(screen.getByRole('button', { name: 'Update trip brief' }))
  await waitFor(() => expect(screen.getByLabelText('Brief selected day')).toHaveValue('2028-10-04'))
  expect(screen.getByRole('textbox', { name: 'Brief destination' })).toHaveValue('Lyon')
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/planning-context', expect.objectContaining({
    body: JSON.stringify({ message: 'Plan October 4 first', context: { ...initial, destination: 'Lyon' } }),
  }))
})

it('requires city choice and shows verified unsaved days in the Plan view', async () => {
  const fetchMock = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [] }) }
    if (url.endsWith('/api/ai/planning-context')) return { ok: true, json: async () => ({ context: { destination: 'Barcelona', start_date: '2028-02-28', end_date: '2028-03-01', interests: [], pace: null, commitments: [] }, questions: [] }) }
    if (url.includes('/api/destinations/search')) return { ok: true, json: async () => ({ destinations: [{ id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' }] }) }
    if (url.endsWith('/api/destinations/trip-preview')) return { ok: true, json: async () => ({ destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox', timezone: 'Europe/Madrid' }, days: [{ day_number: 1, date: '2028-02-28' }, { day_number: 2, date: '2028-02-29' }, { day_number: 3, date: '2028-03-01' }], saved: false }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  renderPage()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Barcelona in February 2028' } })
  fireEvent.click(screen.getByRole('button', { name: 'Preview trip brief' }))
  await screen.findByLabelText('Editable trip brief')
  fireEvent.click(screen.getByRole('button', { name: 'Find my destination' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Barcelona, Spain' }))
  expect(await screen.findByText('Local timezone: Europe/Madrid')).toBeInTheDocument()
  expect(screen.getByText('3 days ready to plan')).toBeInTheDocument()
  expect(screen.getByText('Day 2 · 2028-02-29')).toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalledWith('http://localhost:3000/api/trips', expect.anything())
  fireEvent.change(screen.getByRole('textbox', { name: 'Brief destination' }), { target: { value: 'Paris' } })
  expect(screen.queryByText('Local timezone: Europe/Madrid')).not.toBeInTheDocument()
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
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Barcelona in February 2028' } })
  fireEvent.click(screen.getByRole('button', { name: 'Preview trip brief' }))
  await screen.findByLabelText('Editable trip brief')
  fireEvent.click(screen.getByRole('button', { name: 'Find my destination' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Barcelona, Spain' }))
  await screen.findByText('Local timezone: Europe/Madrid')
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
  fireEvent.click(screen.getByRole('button', { name: 'Suggest a day plan' }))
  expect(await screen.findByText('Preview · not applied')).toBeInTheDocument()
  expect(screen.getByText(/City museum/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /^map$/i }))
  fireEvent.click(screen.getByRole('button', { name: /^guide$/i }))
  fireEvent.click(screen.getByRole('button', { name: /^plan$/i }))
  expect(screen.getByText('Preview · not applied')).toBeInTheDocument()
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
  fireEvent.click(screen.getByRole('button', { name: 'Suggest a day plan' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm and add to trip' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Check save status' }))
  expect(await screen.findByText('The proposed stops were added to your trip.')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/itinerary/proposals/proposal-a', expect.anything())
})
