import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { Link, MemoryRouter } from 'react-router-dom'
import { AiGuidePage } from './AiGuidePage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('../components/MapboxMap', () => ({ MapboxMap: ({ selectedId }: { selectedId: string | null }) => <div>Verified map markers {selectedId}</div> }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session
const originalSpeechSynthesis = Object.getOwnPropertyDescriptor(window, 'speechSynthesis')
const originalSpeechSynthesisUtterance = Object.getOwnPropertyDescriptor(global, 'SpeechSynthesisUtterance')
const originalSpeechRecognition = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition')
afterEach(() => {
  if (originalSpeechRecognition) Object.defineProperty(window, 'SpeechRecognition', originalSpeechRecognition)
  else Reflect.deleteProperty(window, 'SpeechRecognition')
  if (originalSpeechSynthesis) Object.defineProperty(window, 'speechSynthesis', originalSpeechSynthesis)
  else Reflect.deleteProperty(window, 'speechSynthesis')
  if (originalSpeechSynthesisUtterance) Object.defineProperty(global, 'SpeechSynthesisUtterance', originalSpeechSynthesisUtterance)
  else Reflect.deleteProperty(global, 'SpeechSynthesisUtterance')
})

function renderPage() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><MemoryRouter><AiGuidePage session={session} /></MemoryRouter></QueryClientProvider>)
}

it('puts recognized speech in the editable composer without sending it', () => {
  type ResultEvent = { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }
  let recognition: { onresult: ((event: ResultEvent) => void) | null } | null = null
  class Recognition {
    lang = ''
    interimResults = false
    continuous = false
    onresult: ((event: ResultEvent) => void) | null = null
    onerror = null
    onend = null
    start() { recognition = this }
    stop() {}
    abort() {}
  }
  Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: Recognition })
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ trips: [], favorites: [], hasMore: false }) })
  renderPage()
  const composer = screen.getByRole('textbox', { name: 'Ask AI Guide' })
  fireEvent.click(screen.getByRole('button', { name: 'Speak' }))
  act(() => recognition?.onresult?.({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'Tell me about Paris' } }] }))
  expect(composer).toHaveValue('Tell me about Paris')
  expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Stop listening' }))
  expect(composer).toHaveValue('Tell me about Paris')
  expect(screen.queryByText('Tell me about Paris', { selector: 'p' })).not.toBeInTheDocument()
})

it('keeps mixed help and planning turns in the order the traveler sent them', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/trips?page=1')
    ? { ok: true, json: async () => ({ trips: [], hasMore: false }) }
    : url.endsWith('/api/ai/planning-context')
      ? { ok: true, json: async () => ({ context: { destination: 'Paris', start_date: null, end_date: null, selected_day: null, interests: [], pace: null, commitments: [] }, questions: ['When does your trip start, and how many days will you be there?'] }) }
      : { ok: true, json: async () => ({ favorites: [] }) })
  renderPage()
  const composer = screen.getByRole('textbox', { name: 'Ask AI Guide' })
  fireEvent.change(composer, { target: { value: 'how to use this' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText(/Plan for me drafts all days/)
  fireEvent.change(composer, { target: { value: 'Paris for three days' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await within(screen.getByLabelText('Trip brief conversation')).findByText('Paris for three days')
  const transcript = screen.getByRole('region', { name: 'AI Guide conversation' }).textContent ?? ''
  expect(transcript.indexOf('how to use this')).toBeLessThan(transcript.indexOf('Paris for three days'))
  expect(transcript.indexOf('Plan for me drafts all days')).toBeLessThan(transcript.indexOf('Paris for three days'))
  expect(transcript.indexOf('Paris for three days')).toBeLessThan(transcript.indexOf('When does your trip start'))
})

it('does not add a nights warning when the traveler gives an exact date range', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/trips?page=1')
    ? { ok: true, json: async () => ({ trips: [], hasMore: false }) }
    : url.endsWith('/api/ai/planning-context')
      ? { ok: true, json: async () => ({ context: { destination: 'Paris', start_date: '2027-10-02', end_date: '2027-10-04', selected_day: null, duration_days: 3, interests: ['sights'], pace: 'balanced', commitments: [] }, questions: [] }) }
      : { ok: true, json: async () => ({ destinations: [], favorites: [] }) })
  renderPage()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Paris from 2 October to 4 October' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText(/I couldn't match that destination/)
  expect(screen.queryByText(/If you meant nights or a different departure date/)).not.toBeInTheDocument()
  expect(screen.queryByText(/sightseeing days from 2027-10-02/)).not.toBeInTheDocument()
})

it('asks for the city before dates when the traveler names a country', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [] }) }
    if (url.endsWith('/api/ai/planning-context')) return { ok: true, json: async () => ({ context: { destination: 'France', start_date: null, end_date: null, interests: [], pace: null, commitments: [] }, questions: ['When does your trip start, and how many days will you be there?'] }) }
    if (url.includes('/api/destinations/search')) return { ok: true, json: async () => ({ destinations: [{ id: 'france-ie', name: 'France', country: 'Ireland', latitude: 52.2, longitude: -8.1, provider: 'Mapbox' }] }) }
    return { ok: true, json: async () => ({ favorites: [] }) }
  })
  renderPage()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'I am going to France' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('France is a country. Which city will you visit there?')).toBeInTheDocument()
  expect(screen.queryByText('When does your trip start, and how many days will you be there?')).not.toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Ask AI Guide' })).toHaveAttribute('placeholder', 'Which city in France?')
  expect(screen.queryByRole('button', { name: 'France, Ireland' })).not.toBeInTheDocument()
})

it('pins the selected city above the chat and replaces the country clarification after selection', async () => {
  let planningCalls = 0
  const francePlace = { id: 'france-ie', name: 'France', country: 'Ireland', latitude: 52.2, longitude: -8.1, provider: 'Mapbox' }
  const paris = { id: 'paris-fr', name: 'Paris', country: 'France', latitude: 48.86, longitude: 2.35, provider: 'Mapbox' }
  global.fetch = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [] }) }
    if (url.endsWith('/api/ai/planning-context')) {
      planningCalls += 1
      return { ok: true, json: async () => ({ context: planningCalls === 1
        ? { destination: 'France', start_date: null, end_date: null, interests: [], pace: null, commitments: [] }
        : { destination: 'France', start_date: '2026-10-01', end_date: '2026-10-02', duration_days: 2, interests: ['sights'], pace: 'balanced', commitments: [] },
        questions: planningCalls === 1 ? ['When does your trip start, and how many days will you be there?'] : [] }) }
    }
    if (url.includes('/api/destinations/search')) return { ok: true, json: async () => url.includes('Paris%2C%20France') ? { destinations: [paris] } : { destinations: [francePlace] } }
    if (url.endsWith('/api/destinations/trip-preview')) return { ok: true, json: async () => ({ destination: { ...paris, timezone: 'Europe/Paris' }, days: [{ date: '2026-10-01', day_number: 1 }, { date: '2026-10-02', day_number: 2 }], saved: false }) }
    return { ok: true, json: async () => ({ favorites: [] }) }
  })
  renderPage()
  const composer = screen.getByRole('textbox', { name: 'Ask AI Guide' })
  fireEvent.change(composer, { target: { value: 'I am going to France' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('France is a country. Which city will you visit there?')).toBeInTheDocument()
  fireEvent.change(composer, { target: { value: '1 October to 2 October' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(planningCalls).toBe(2))

  fireEvent.change(screen.getByRole('textbox', { name: 'Search another city or destination' }), { target: { value: 'Paris, France' } })
  fireEvent.click(screen.getByRole('button', { name: 'Search' }))
  expect(await screen.findByText(/Destination checked:/)).toHaveTextContent('Paris, France')
  expect(screen.getByText('Planning style: Plan for me').closest('details')).not.toHaveAttribute('open')
  expect(screen.queryByText('France is a country. Which city will you visit there?')).not.toBeInTheDocument()
  const conversation = screen.getByRole('region', { name: 'AI Guide conversation' })
  const destinationPanel = within(conversation).getByLabelText('Destination and days preview')
  const messages = within(conversation).getByLabelText('Chat messages')
  expect(destinationPanel.compareDocumentPosition(messages) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  const originSummary = screen.getByText('Add a hotel or starting point (optional)')
  expect(originSummary.compareDocumentPosition(messages) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(within(messages).queryByText('Add a hotel or starting point (optional)')).not.toBeInTheDocument()
  fireEvent.click(originSummary)
  expect(screen.getByLabelText('New trip starting place')).toBeInTheDocument()
  const destinationSummary = within(destinationPanel).getByText(/Destination checked:/)
  expect(destinationSummary.closest('details')).not.toHaveAttribute('open')
  fireEvent.click(destinationSummary)
  fireEvent.click(within(destinationPanel).getByRole('button', { name: 'Change place' }))
  expect(within(destinationPanel).getByRole('textbox', { name: 'Search another city or destination' })).toBeInTheDocument()
})

async function skipWalkingPreference() {
  await screen.findByRole('button', { name: 'Balanced (4 km)' })
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'skip' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
}

it('answers interests with surprise me before offering walking buttons without rewriting the earlier question', async () => {
  const city = { id: 'ibiza', name: 'Ibiza', country: 'Spain', latitude: 38.9, longitude: 1.4, provider: 'Mapbox', timezone: 'Europe/Madrid' }
  global.fetch = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/api/ai/planning-context')) return { ok: true, json: async () => ({ context: { destination: 'Ibiza', start_date: '2026-12-12', end_date: '2026-12-14', selected_day: null, interests: [], pace: null, commitments: [] }, questions: [] }) }
    if (url.includes('/api/destinations/search')) return { ok: true, json: async () => ({ destinations: [city] }) }
    if (url.endsWith('/api/destinations/trip-preview')) return { ok: true, json: async () => ({ destination: city, days: [{ date: '2026-12-12', day_number: 1 }], saved: false }) }
    return { ok: true, json: async () => ({ trips: [], favorites: [], hasMore: false }) }
  })
  renderPage()
  const composer = screen.getByRole('textbox', { name: 'Ask AI Guide' })
  fireEvent.change(composer, { target: { value: 'Ibiza from 12 to 14 December 2026' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText('What would you like to see or eat? You can also say surprise me.')
  expect(screen.queryByRole('button', { name: 'Balanced (4 km)' })).not.toBeInTheDocument()
  fireEvent.change(composer, { target: { value: 'surprise me' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByRole('button', { name: 'Balanced (4 km)' })
  const question = screen.getByText('What would you like to see or eat? You can also say surprise me.')
  const answer = screen.getByText('surprise me', { exact: true })
  expect(question.compareDocumentPosition(answer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getAllByText('What would you like to see or eat? You can also say surprise me.')).toHaveLength(1)
  expect(screen.getAllByText('surprise me', { exact: true })).toHaveLength(1)
  expect(screen.getAllByText('How much would you like to walk?', { exact: true })).toHaveLength(1)
})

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
  expect((await screen.findAllByRole('heading', { name: /28 Feb 2028/ })).length).toBeGreaterThan(0)
  expect(screen.getByRole('button', { name: 'Day 1', pressed: true })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('link', { name: 'Switch linked trip' }))
  expect((await screen.findAllByRole('heading', { name: /1 Mar 2028/ })).length).toBeGreaterThan(0)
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
  expect(screen.getByRole('button', { name: 'Day 2', pressed: true })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /^map$/i }))
  expect(screen.getByRole('button', { name: /^map$/i })).toHaveAttribute('aria-pressed', 'true')
  expect(await screen.findByText(/Verified map markers/)).toBeInTheDocument()
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip day' }), { target: { value: 'day-a' } })
  expect(screen.getByRole('button', { name: /^map$/i })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip day' }), { target: { value: 'day-b' } })
  expect(screen.getByRole('button', { name: /^map$/i })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: /^guide$/i }))
  expect(screen.getByRole('textbox', { name: 'Ask AI Guide' })).toHaveValue('Keep this draft')
  expect(screen.getByRole('combobox', { name: 'Trip context' })).toHaveValue('trip-a')
  expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-b')
})

it('sends selected trip context through Express and displays the reply', async () => {
  const requestSubmit = jest.spyOn(HTMLFormElement.prototype, 'requestSubmit').mockImplementation(() => { throw new Error('requestSubmit unavailable') })
  const fetchMock = jest.fn().mockImplementation(async (url: string) => url.endsWith('/api/trips?page=1') ?
    { ok: true, json: async () => ({ trips: [{ id: 'trip-a', title: 'Barcelona break', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2026-10-01', end_date: '2026-10-04' }] }) } : url.endsWith('/api/trips/trip-a/itinerary') ?
    { ok: true, json: async () => ({ trip: { revision: 0 }, days: [{ id: 'day-a', date: '2026-10-01', day_number: 1, items: [] }] }) } :
    { ok: true, json: async () => ({ reply: 'Explore the old town in the afternoon.' }) })
  global.fetch = fetchMock
  renderPage()
  await screen.findByRole('option', { name: /Barcelona break/ })
  fireEvent.change(screen.getByRole('combobox', { name: 'Trip context' }), { target: { value: 'trip-a' } })
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'What can I do?' } })
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { key: 'Enter' })
  expect(await screen.findByText('Explore the old town in the afternoon.')).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/chat', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ message: 'What can I do?', language: 'en', trip_id: 'trip-a', history: [] }),
    headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
  }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'And tomorrow?' } })
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { key: 'Enter', shiftKey: true })
  expect(fetchMock.mock.calls.filter(([url]) => url === 'http://localhost:3000/api/ai/chat')).toHaveLength(1)


  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => url === 'http://localhost:3000/api/ai/chat')).toHaveLength(2))
  const followUp = JSON.parse(fetchMock.mock.calls.filter(([url]) => url === 'http://localhost:3000/api/ai/chat')[1][1].body)
  expect(followUp).toEqual(expect.objectContaining({ message: 'And tomorrow?', trip_id: 'trip-a', history: [
    { role: 'user', content: 'What can I do?' }, { role: 'assistant', content: 'Explore the old town in the afternoon.' },
  ] }))
  requestSubmit.mockRestore()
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
        ? { context: initial, questions: ['What would you like to see?'] }
        : { context: { ...initial, destination: 'Lyon', selected_day: '2028-10-04' }, questions: [] } }
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  renderPage()
  fireEvent.click(screen.getByRole('button', { name: 'Choose with me' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Paris October 2 to 6 2028' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('What would you like to see?', { exact: true })).toBeInTheDocument()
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
  await skipWalkingPreference()
  expect(await screen.findByText(/I drafted 1 day using 1 verified place/)).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Confirm and create trip' })).toBeInTheDocument()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/new-trip/select-places', expect.objectContaining({ method: 'POST' }))
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/new-trip/day-preview', expect.objectContaining({ method: 'POST' }))
  expect(fetchMock.mock.calls.some(([url]: [string]) => url.endsWith('/api/ai/new-trip/proposals/anything/apply'))).toBe(false)
})

it('keeps the composer usable after no places are found and lets the traveler correct the destination', async () => {
  let planningCalls = 0
  const paris = { id: 'paris-city', name: 'Paris', country: 'France', latitude: 48.86, longitude: 2.35, timezone: 'Europe/Paris', provider: 'Mapbox' }
  const dublin = { id: 'dublin-city', name: 'Dublin', country: 'Ireland', latitude: 53.35, longitude: -6.26, timezone: 'Europe/Dublin', provider: 'Mapbox' }
  const fetchMock = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [] }) }
    if (url.endsWith('/api/ai/planning-context')) {
      planningCalls += 1
      return { ok: true, json: async () => ({ context: { destination: planningCalls === 1 ? 'Paris' : 'Dublin', start_date: '2028-10-02', end_date: '2028-10-02', selected_day: null, interests: ['cafes'], pace: 'relaxed', max_walking_km: 4, commitments: [] }, questions: [] }) }
    }
    if (url.includes('/api/destinations/search')) {
      const destination = url.endsWith('Dublin') ? dublin : paris
      return { ok: true, json: async () => ({ destinations: [destination] }) }
    }
    if (url.endsWith('/api/destinations/trip-preview')) {
      const body = JSON.parse(String(options?.body)) as { destination_name: string }
      const destination = body.destination_name === 'Dublin' ? dublin : paris
      return { ok: true, json: async () => ({ destination, days: [{ date: '2028-10-02', day_number: 1 }], saved: false }) }
    }
    if (url.endsWith('/api/ai/new-trip/select-places')) return { ok: true, json: async () => ({ places: [], days: [], availability_notice: 'No verified places were found nearby.' }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  renderPage()
  const composer = screen.getByRole('textbox', { name: 'Ask AI Guide' })
  fireEvent.change(composer, { target: { value: 'Paris October 2, 2028, cafes' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('No verified places were found nearby.')).toBeInTheDocument()

  fireEvent.change(composer, { target: { value: 'Dublin' } })
  expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/api/destinations/search?q=Dublin'), expect.anything()))
  expect(planningCalls).toBe(2)
  await waitFor(() => expect(screen.getAllByText('No verified places were found nearby.').length).toBeGreaterThanOrEqual(2))

  const confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true)
  fireEvent.click(screen.getByRole('button', { name: 'Start over' }))
  expect(confirmSpy).toHaveBeenCalledWith('Clear this unsaved trip draft and conversation?')
  expect(await screen.findByText('What would you like to explore?')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Start over' })).not.toBeInTheDocument()
  confirmSpy.mockRestore()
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
  await skipWalkingPreference()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Which museums should I visit?' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('Real museum')).toBeInTheDocument()
  const chatCall = fetchMock.mock.calls.find(call => call[0] === 'http://localhost:3000/api/ai/chat')
  expect(chatCall).toBeDefined()
  expect(JSON.parse(String(chatCall?.[1]?.body))).toMatchObject({ message: 'Which museums should I visit?', destination_selection: {
      destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01',
    }, history: [] })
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
  await skipWalkingPreference()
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
    if (url.endsWith('/api/ai/itinerary/proposals')) return { ok: true, json: async () => ({ proposal: { id: 'proposal-a', expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(), items: [{ favorite_id: 'place-a', name: 'City museum', address: null, latitude: null, longitude: null, start_time: '09:00', duration_minutes: 60 }] } }) }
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
  expect(screen.queryByRole('combobox', { name: 'Trip day' })).not.toBeInTheDocument()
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
  expect(await screen.findByText(/Added Trattoria Milano to this day/)).toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'that should be enough' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(screen.queryByRole('region', { name: 'Nearby place choices' })).not.toBeInTheDocument()
  expect(screen.getByText(/I closed those choices for Day 2/)).toBeInTheDocument()
  expect(fetchMock.mock.calls.some(([url]) => url === 'http://localhost:3000/api/ai/chat')).toBe(false)
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'add another restaurant' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByRole('button', { name: 'Done choosing' })).toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'i like it that way' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(screen.queryByRole('region', { name: 'Nearby place choices' })).not.toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'add another restaurant' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByRole('button', { name: 'Done choosing' })).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Done choosing' }))
  expect(screen.queryByRole('region', { name: 'Nearby place choices' })).not.toBeInTheDocument()
})

it('expands all drafted days to five verified places through the Guide conversation', async () => {
  const dates = ['2028-10-02', '2028-10-03', '2028-10-04']
  const destination = { id: 'berlin-city', name: 'Berlin', country: 'Germany', latitude: 52.52, longitude: 13.405, timezone: 'Europe/Berlin', provider: 'Mapbox' }
  const places = Array.from({ length: 15 }, (_, index) => ({ id: `geo-${index + 1}`, name: `Place ${index + 1}`, latitude: 52.52, longitude: 13.405, category: 'tourism.sights', address: 'Berlin', provider: 'Geoapify', attribution: 'Geoapify' }))
  const selections: { target_stops_per_day?: number; required_stops?: { day_date: string; place_id: string }[] }[] = []
  global.fetch = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
    const body = options?.body ? JSON.parse(String(options.body)) as Record<string, unknown> : {}
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [] }) }
    if (url.endsWith('/api/ai/planning-context')) return { ok: true, json: async () => ({ context: { destination: 'Berlin, Germany', start_date: dates[0], end_date: dates[2], selected_day: null, interests: ['art'], pace: 'balanced', commitments: [] }, questions: [] }) }
    if (url.includes('/api/destinations/search')) return { ok: true, json: async () => ({ destinations: [destination] }) }
    if (url.endsWith('/api/destinations/trip-preview')) return { ok: true, json: async () => ({ destination, days: dates.map((date, index) => ({ date, day_number: index + 1 })), saved: false }) }
    if (url.endsWith('/api/ai/new-trip/select-places')) {
      selections.push(body)
      const target = body.target_stops_per_day === 5 ? 5 : 2
      return { ok: true, json: async () => ({ places, days: dates.map((date, index) => ({ date, place_ids: places.slice(index * 5, index * 5 + target).map(place => place.id) })) }) }
    }
    if (url.endsWith('/api/ai/new-trip/day-preview')) {
      const ids = body.place_ids as string[]
      return { ok: true, json: async () => ({ preview: { destination, day_date: body.day_date, items: ids.map((id, index) => ({ place_id: id, name: places.find(place => place.id === id)?.name, address: 'Berlin', latitude: 52.52, longitude: 13.405, start_time: `${String(8 + index * 2).padStart(2, '0')}:00`, duration_minutes: 60, duration_is_suggestion: true })), route: null, route_unavailable: true, saved: false } }) }
    }
    if (url.endsWith('/api/ai/new-trip/multi-day-proposals')) return { ok: true, json: async () => ({ proposal: { id: '00000000-0000-4000-8000-000000000001', title: 'Berlin trip', destination_name: 'Berlin', destination_country: 'Germany', start_date: dates[0], end_date: dates[2], day_date: dates[0], expires_at: '2028-10-02T12:00:00Z', status: 'pending', trip_id: null, operations: [] } }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  renderPage()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Berlin from October 2 to 4, 2028, art' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await skipWalkingPreference()
  await screen.findByText(/I drafted 3 days using 15 verified places|I drafted 3 days using 6 verified places/)
  expect(selections[0].target_stops_per_day).toBeUndefined()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Can we add like 5 places for each day instead?' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText(/I drafted 3 days with 5 verified places each/)
  expect(selections[1].target_stops_per_day).toBe(5)
  expect(selections[1].required_stops).toHaveLength(6)
})
it('asks how to split a whole-trip total before drafting and uses the clarified daily count', async () => {
  const dates = ['2028-10-02', '2028-10-03', '2028-10-04']
  const destination = { id: 'berlin-city', name: 'Berlin', country: 'Germany', latitude: 52.52, longitude: 13.405, timezone: 'Europe/Berlin', provider: 'Mapbox' }
  const places = Array.from({ length: 6 }, (_, index) => ({ id: `geo-${index + 1}`, name: `Place ${index + 1}`, latitude: 52.52, longitude: 13.405, category: 'tourism.sights', address: 'Berlin', provider: 'Geoapify', attribution: 'Geoapify' }))
  const selections: Record<string, unknown>[] = []
  let briefCalls = 0
  global.fetch = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
    const body = options?.body ? JSON.parse(String(options.body)) as Record<string, unknown> : {}
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [] }) }
    if (url.endsWith('/api/ai/planning-context')) return { ok: true, json: async () => ({ context: { destination: 'Berlin, Germany', start_date: dates[0], end_date: dates[2], selected_day: null, total_stops: 6, stops_per_day: ++briefCalls === 1 ? null : 2, max_walking_km: 4, interests: ['art'], pace: 'balanced', commitments: [] }, questions: [] }) }
    if (url.includes('/api/destinations/search')) return { ok: true, json: async () => ({ destinations: [destination] }) }
    if (url.endsWith('/api/destinations/trip-preview')) return { ok: true, json: async () => ({ destination, days: dates.map((date, index) => ({ date, day_number: index + 1 })), saved: false }) }
    if (url.endsWith('/api/ai/new-trip/select-places')) { selections.push(body); return { ok: true, json: async () => ({ places, days: dates.map((date, index) => ({ date, place_ids: places.slice(index * 2, index * 2 + 2).map(place => place.id) })) }) } }
    if (url.endsWith('/api/ai/new-trip/day-preview')) return { ok: true, json: async () => ({ preview: { destination, day_date: body.day_date, items: (body.place_ids as string[]).map((id, index) => ({ place_id: id, name: id, address: 'Berlin', latitude: 52.52, longitude: 13.405, start_time: `${10 + index * 2}:00`, duration_minutes: 60, duration_is_suggestion: true })), route: null, route_unavailable: true, saved: false } }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  renderPage()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Berlin October 2 to 4, 2028. Six stops total, not six stops each day. Art and balanced walking.' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText(/6 stops for the whole trip.*split/)
  expect(selections).toHaveLength(0)
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'Two per day please' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  await screen.findByText(/I drafted 3 days using 6 verified places/)
  expect(selections).toHaveLength(1)
  expect(selections[0].target_stops_per_day).toBe(2)
})

it('places journey activity after collapsible planning history and answers the next step from trip state', async () => {
  const trip = { id: 'trip-a', title: 'Pristina trip', destination_name: 'Pristina', destination_country: 'Kosovo', revision: 1 }
  let journey: object | null = null
  const fetchMock = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/api/trips?page=1')) return { ok: true, json: async () => ({ trips: [trip], hasMore: false }) }
    if (url.endsWith('/api/trips/trip-a/itinerary')) return { ok: true, json: async () => ({ trip, days: [{ id: 'day-a', date: '2026-09-27', day_number: 1, items: [{ id: 'stop-a', title: 'Museum', start_time: '10:00', duration_minutes: 60, place_latitude: 42.66, place_longitude: 21.16 }] }] }) }
    if (url.endsWith('/api/trips/trip-a/origin')) return { ok: true, json: async () => ({ origin: null }) }
    if (url.endsWith('/api/trips/trip-a/days/day-a/journey')) {
      if (options?.method === 'POST') journey = { day_id: 'day-a', current_item_id: 'stop-a', progress: {}, revision: 1, itinerary_revision: 1 }
      return { ok: true, json: async () => ({ journey, itineraryChanged: false }) }
    }
    if (url.endsWith('/api/ai/chat')) return { ok: true, json: async () => ({ reply: 'You have one saved stop.' }) }
    throw new Error(`Unexpected request: ${url}`)
  })
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><MemoryRouter initialEntries={['/ai-guide?trip=trip-a&day=day-a']}><AiGuidePage session={session} /></MemoryRouter></QueryClientProvider>)
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'How many stops?' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  expect(await screen.findByText('You have one saved stop.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Start Journey' }))
  expect(await screen.findByLabelText('Journey actions for Museum')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Guide' }))
  const history = await screen.findByText(/Planning history/)
  expect(history.closest('details')).not.toHaveAttribute('open')
  expect(screen.queryByRole('region', { name: 'Active journey' })).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Journey controls')).not.toBeInTheDocument()
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'what is my next step' } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
  const answer = screen.getByText(/Continue at the current stop in Plan/)
  expect(screen.getByLabelText('Chat messages')).toContainElement(answer)
  expect(fetchMock.mock.calls.filter(([url]) => url === 'http://localhost:3000/api/ai/chat')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
  expect(screen.getByLabelText('Journey progress')).toHaveTextContent('0 of 1 complete')
  expect(screen.getByLabelText('Journey actions for Museum')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Guide' }))
  expect(screen.queryByRole('region', { name: 'Active journey' })).not.toBeInTheDocument()
  expect(fetchMock.mock.calls.filter(([url, options]) => url.endsWith('/journey') && options?.method === 'POST')).toHaveLength(1)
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

it.each([false, true])('answers general city questions without requiring a journey or venue arrival (active=%s)', async active => {
 const stop = { id: 'stop-a', title: 'Giacomo Arengario', position: 0, start_time: '08:00', duration_minutes: 60, is_fixed: false, place_latitude: null, place_longitude: null, external_place_id: null }
 const trip = { id: 'trip-a', title: 'Milan trip', destination_name: 'Milan', destination_country: 'Italy', revision: 1 }
 const fetchMock = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => {
  if (url.includes('/api/trips?page')) return { trips: [trip], hasMore: false }
  if (url.endsWith('/itinerary')) return { trip, days: [{ id: 'day-a', date: '2026-11-01', day_number: 1, items: [stop] }] }
  if (url.endsWith('/journey')) return { journey: active ? { day_id: 'day-a', current_item_id: stop.id, progress: {}, revision: 1, itinerary_revision: 1 } : null, itineraryChanged: false }
  if (url.endsWith('/origin')) return { origin: null }
  if (url.endsWith('/api/ai/chat')) return { reply: 'Milan is known for fashion, design, art and architecture.' }
  return { favorites: [] }
 } }))
 if (active) {
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: jest.fn(), cancel: jest.fn(), getVoices: () => [], addEventListener: jest.fn(), removeEventListener: jest.fn() } })
  Object.defineProperty(global, 'SpeechSynthesisUtterance', { configurable: true, value: jest.fn().mockImplementation(text => ({ text })) })
 }
 global.fetch = fetchMock
 render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={['/ai-guide?trip=trip-a&day=day-a']}><AiGuidePage session={session} /></MemoryRouter></QueryClientProvider>)
 expect((await screen.findAllByText(/Milan.*Day 1/)).length).toBeGreaterThan(0)
 await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/journey'))).toBe(true))
 if (active) await screen.findByText(/On your journey/)
 fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: 'why is milan famous' } })
 fireEvent.click(screen.getByRole('button', { name: 'Send' }))
 expect(await screen.findByText('Milan is known for fashion, design, art and architecture.')).toBeInTheDocument()
 if (active) expect(screen.getByRole('button', { name: 'Read aloud' })).toBeInTheDocument()
 else expect(screen.queryByRole('button', { name: 'Read aloud' })).not.toBeInTheDocument()
 expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/journey/guide'))).toBe(false)
 expect(screen.queryByText(/About Giacomo/)).not.toBeInTheDocument()
 expect(screen.queryByRole('group', { name: 'Day view' })).not.toBeInTheDocument()
})
