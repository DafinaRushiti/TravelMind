import { createRef } from 'react'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { JourneyGuide, type JourneyGuideHandle } from './JourneyGuide'
jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { user: { id: 'user' }, access_token: 'test' } as unknown as Session
const state = { day_id: 'day', current_item_id: 'one', progress: {} as Record<string, string>, revision: 0, itinerary_revision: 3 }
const stops = [{ id: 'one', title: 'Duomo' }, { id: 'two', title: 'Museum' }]
function setup(startOnOpen = false) { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><JourneyGuide session={session} tripId="trip" dayId="day" tripRevision={3} stops={stops} startOnOpen={startOnOpen} onActive={jest.fn()} onBusy={jest.fn()} /></QueryClientProvider>) }
const speak = jest.fn()
const cancel = jest.fn()
const pause = jest.fn()
const resume = jest.fn()
const voice = (name: string) => ({ name, lang: 'en-US', voiceURI: name, default: false }) as SpeechSynthesisVoice
const voices = [voice('Microsoft David'), voice('Microsoft Aria Online (Natural)')]
beforeEach(() => { jest.clearAllMocks(); Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak, cancel, getVoices: () => voices, addEventListener: jest.fn(), removeEventListener: jest.fn() } }); Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: jest.fn().mockImplementation(text => ({ text })) }); Object.defineProperty(global, 'SpeechSynthesisUtterance', { configurable: true, value: window.SpeechSynthesisUtterance }) })
it('starts once after following a Start Journey link and still requires arrival confirmation', async () => {
  const calls: string[] = []
  global.fetch = jest.fn().mockImplementation(async (_url: string, options?: RequestInit) => {
    if (options?.method === 'POST') calls.push(JSON.parse(String(options.body)).action as string)
    return { ok: true, json: async () => ({ journey: options?.method === 'POST' ? { ...state, revision: 1 } : null, itineraryChanged: false }) }
  })
  setup(true)
  expect(await screen.findByRole('heading', { name: 'Duomo' })).toBeInTheDocument()
  expect(calls).toEqual(['start'])
  expect(screen.getByRole('button', { name: /Confirm arrival/ })).toBeInTheDocument()
})
it('starts, confirms arrival, explains with sources, listens, and continues to the next stop', async () => {
  let journey: typeof state | null = null
  global.fetch = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/guide')) return { ok: true, json: async () => ({ kind: 'explanation', item_id: 'one', name: 'Duomo', explanation: 'Construction began in 1386.', notice: ['Notice its Gothic architecture.'], grounded: true, sources: [{ title: 'Milan Cathedral', url: 'https://en.wikipedia.org/wiki/Milan_Cathedral', license: 'CC BY-SA' }] }) }
    if (options?.method === 'POST') { const { action } = JSON.parse(options.body as string) as { action: string }; journey = { ...state, revision: (journey?.revision ?? 0) + 1, current_item_id: action === 'next' ? 'two' : 'one', progress: action === 'arrive' ? { one: 'arrived' } : action === 'visited' || action === 'next' ? { one: 'visited' } : {} } }
    return { ok: true, json: async () => ({ journey, itineraryChanged: false }) }
  })
  setup()
  fireEvent.click(await screen.findByRole('button', { name: 'Start Journey' }))
  expect(await screen.findByRole('heading', { name: 'Duomo' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Explain this place' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /Confirm arrival/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Explain this place' }))
  expect(screen.getByRole('button', { name: 'Mark visited' }).closest('details')).toBeNull()
  expect(await screen.findByText('Construction began in 1386.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Milan Cathedral' })).toHaveAttribute('href', 'https://en.wikipedia.org/wiki/Milan_Cathedral')
  fireEvent.click(screen.getByRole('button', { name: 'Listen' }))
  expect(speak).toHaveBeenCalled()
  expect(speak.mock.calls[0][0].voice.name).toContain('Aria')
  window.speechSynthesis.pause = pause
  window.speechSynthesis.resume = resume
  fireEvent.click(screen.getByRole('button', { name: 'Pause audio' }))
  expect(pause).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Resume audio' }))
  expect(resume).toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Tell me more' }))
  await waitFor(() => expect(screen.getAllByText('Construction began in 1386.')).toHaveLength(2))
  expect(screen.queryByRole('combobox', { name: 'Guide voice' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Mark visited' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Next stop' }))
  expect(await screen.findByRole('heading', { name: 'Museum' })).toBeInTheDocument()
  expect(cancel).toHaveBeenCalled()
})
it('restores saved progress and asks for review after an itinerary change', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ journey: { ...state, progress: { one: 'arrived' }, itinerary_revision: 2 }, itineraryChanged: true }) })
  setup()
  expect(await screen.findByRole('button', { name: 'Resume updated journey' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Explain this place' })).not.toBeInTheDocument()
})
it('reads a source-limited explanation aloud without offering unsupported historical follow-ups', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/guide') ? { kind: 'explanation', item_id: 'one', name: 'Duomo', place: { address: 'Piazza del Duomo, Milan, Italy', category: 'tourism', destination: 'Milan', country: 'Italy', provider: 'geoapify' }, explanation: 'No reliable source matched this stop.', notice: [], grounded: false, sources: [] } : { journey: { ...state, progress: { one: 'arrived' } }, itineraryChanged: false } }))
  setup()
  fireEvent.click(await screen.findByRole('button', { name: 'Explain this place' }))
  await waitFor(() => expect(screen.getByText('No reliable source matched this stop.')).toBeInTheDocument())
  expect(screen.getByText('Piazza del Duomo, Milan, Italy')).toBeInTheDocument()
  expect(screen.getByText('Place details')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Listen' }))
  expect(speak.mock.calls[0][0].text).toContain('No reliable source matched this stop.')
  expect(screen.queryByRole('button', { name: 'Why was it built?' })).not.toBeInTheDocument()
})

it('shows a ready-day overview and directions only for a mapped stop', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ journey: null, itineraryChanged: false }) })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><JourneyGuide session={session} tripId="trip" dayId="day" tripRevision={3} stops={[{ id: 'one', title: 'Duomo', start_time: '10:00:00', place_latitude: 45.4642, place_longitude: 9.1916 }]} routeSummary={{ distanceMeters: 1200, durationSeconds: 900 }} onActive={jest.fn()} onBusy={jest.fn()} /></QueryClientProvider>)
  expect(await screen.findByText(/Ready for the day/)).toBeInTheDocument()
  expect(screen.getByText(/1.2 km/)).toBeInTheDocument()
  expect(screen.getByText(/Opening hours and bookings/)).toBeInTheDocument()
})

it('opens in-app directions for the current mapped stop', async () => {
  const onShowMap = jest.fn()
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ journey: { ...state, progress: {} }, itineraryChanged: false }) })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><JourneyGuide session={session} tripId="trip" dayId="day" tripRevision={3} stops={[{ id: 'one', title: 'Duomo', place_latitude: 45.4642, place_longitude: 9.1916 }]} onActive={jest.fn()} onBusy={jest.fn()} onShowMap={onShowMap} /></QueryClientProvider>)
  fireEvent.click(await screen.findByRole('button', { name: 'Walking directions' }))
  expect(onShowMap).toHaveBeenCalledWith('one')
  expect(screen.queryByRole('link', { name: /Walking directions/ })).not.toBeInTheDocument()
})

it('summarizes a completed day and opens the next day', async () => {
  const onNextDay = jest.fn()
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ journey: { ...state, current_item_id: null, progress: { one: 'visited', two: 'skipped' } }, itineraryChanged: false }) })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><JourneyGuide session={session} tripId="trip" dayId="day" tripRevision={3} stops={stops} nextDay={{ id: 'tomorrow', date: '2026-09-28' }} onNextDay={onNextDay} onActive={jest.fn()} onBusy={jest.fn()} /></QueryClientProvider>)
  expect(await screen.findByText('Day complete')).toBeInTheDocument()
  expect(screen.getByText(/Visited 1/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /View next day/ }))
  expect(onNextDay).toHaveBeenCalledWith('tomorrow')
})

it('keeps ten-stop journey controls outside the transcript and scrolls for questions and replies', async () => {
  const dock = document.createElement('div')
  document.body.appendChild(dock)
  const onConversationChange = jest.fn()
  let resolveReply!: (value: unknown) => void
  global.fetch = jest.fn().mockImplementation(async (url: string) => {
    if (url.endsWith('/guide')) return new Promise(resolve => { resolveReply = resolve })
    return { ok: true, json: async () => ({ journey: { ...state, progress: { one: 'arrived' } }, itineraryChanged: false }) }
  })
  const view = render(<QueryClientProvider client={new QueryClient()}><JourneyGuide session={session} tripId="trip" dayId="day" tripRevision={3} stops={[...stops, ...Array.from({ length: 8 }, (_, i) => ({ id: String(i), title: 'Stop ' + i }))]} controlsContainer={dock} onConversationChange={onConversationChange} onActive={jest.fn()} onBusy={jest.fn()} /></QueryClientProvider>)
  try {
    const explain = await screen.findByRole('button', { name: 'Explain this place' })
    expect(dock.contains(explain)).toBe(true)
    expect(view.container.contains(explain)).toBe(false)
    expect(dock.querySelectorAll('ol li')).toHaveLength(10)
    onConversationChange.mockClear()
    fireEvent.click(explain)
    await waitFor(() => expect(onConversationChange).toHaveBeenCalled())
    expect(view.container.textContent).toContain('Give me a 30-second introduction')
    onConversationChange.mockClear()
    resolveReply({ ok: true, json: async () => ({ kind: 'explanation', item_id: 'one', name: 'Duomo', explanation: 'Long sourced explanation.', notice: [], grounded: false, sources: [] }) })
    expect(await screen.findByText('Long sourced explanation.')).toBeInTheDocument()
    await waitFor(() => expect(onConversationChange).toHaveBeenCalled())
    expect(dock.contains(screen.getByRole('button', { name: 'Mark visited' }))).toBe(true)
    expect(view.container.textContent).toContain('Long sourced explanation.')
  } finally { view.unmount(); dock.remove() }
})

it('explains missing browser audio support even for a source-limited reply', async () => {
  Reflect.deleteProperty(window, 'speechSynthesis')
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/guide') ? { kind: 'explanation', item_id: 'one', name: 'Duomo', explanation: 'Only saved details are available.', notice: [], grounded: false, sources: [] } : { journey: { ...state, progress: { one: 'arrived' } }, itineraryChanged: false } }))
  setup()
  fireEvent.click(await screen.findByRole('button', { name: 'Explain this place' }))
  expect(await screen.findByText('Audio is unavailable in this browser. You can read the guide above.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Listen' })).not.toBeInTheDocument()
})


it('keeps a selected future stop as the context for explanation and follow-up questions without arrival', async () => {
  const requests: { message: string; item_id?: string }[] = []
  global.fetch = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/guide')) {
      requests.push(JSON.parse(String(options?.body)) as { message: string; item_id?: string })
      return { ok: true, json: async () => ({ kind: 'explanation', item_id: 'two', name: 'Museum', explanation: 'A sourced museum explanation.', notice: [], grounded: true, sources: [] }) }
    }
    return { ok: true, json: async () => ({ journey: state, itineraryChanged: false }) }
  })
  const ref = createRef<JourneyGuideHandle>()
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><JourneyGuide ref={ref} session={session} tripId="trip" dayId="day" tripRevision={3} stops={stops} onActive={jest.fn()} onBusy={jest.fn()} /></QueryClientProvider>)
  await screen.findByRole('heading', { name: 'Duomo' })
  await act(async () => { await ref.current!.ask('Explain this place', 'two') })
  expect(await screen.findByText('Asking about Museum')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Tell me more' }))
  await waitFor(() => expect(requests).toHaveLength(2))
  expect(requests.map(request => request.item_id)).toEqual(['two', 'two'])
  expect(screen.getByRole('heading', { name: 'Duomo' })).toBeInTheDocument()
  expect(requests.some(request => 'action' in request)).toBe(false)
})
