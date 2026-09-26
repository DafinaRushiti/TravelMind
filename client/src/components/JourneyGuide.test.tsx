import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { JourneyGuide } from './JourneyGuide'
jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { user: { id: 'user' }, access_token: 'test' } as unknown as Session
const state = { day_id: 'day', current_item_id: 'one', progress: {} as Record<string, string>, revision: 0, itinerary_revision: 3 }
const stops = [{ id: 'one', title: 'Duomo' }, { id: 'two', title: 'Museum' }]
function setup(startOnOpen = false) { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><JourneyGuide session={session} tripId="trip" dayId="day" tripRevision={3} stops={stops} startOnOpen={startOnOpen} onActive={jest.fn()} onBusy={jest.fn()} /></QueryClientProvider>) }
const speak = jest.fn()
const cancel = jest.fn()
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
  expect(await screen.findByText('Construction began in 1386.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Milan Cathedral' })).toHaveAttribute('href', 'https://en.wikipedia.org/wiki/Milan_Cathedral')
  fireEvent.click(screen.getByRole('button', { name: 'Listen' }))
  expect(speak).toHaveBeenCalled()
  expect(speak.mock.calls[0][0].voice.name).toContain('Aria')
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
it('does not offer Listen for an unsupported historical explanation', async () => {
  global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, json: async () => url.endsWith('/guide') ? { kind: 'explanation', item_id: 'one', name: 'Duomo', place: { address: 'Piazza del Duomo, Milan, Italy', category: 'tourism', destination: 'Milan', country: 'Italy', provider: 'geoapify' }, explanation: 'No reliable source matched this stop.', notice: [], grounded: false, sources: [] } : { journey: { ...state, progress: { one: 'arrived' } }, itineraryChanged: false } }))
  setup()
  fireEvent.click(await screen.findByRole('button', { name: 'Explain this place' }))
  await waitFor(() => expect(screen.getByText('No reliable source matched this stop.')).toBeInTheDocument())
  expect(screen.getByText('Piazza del Duomo, Milan, Italy')).toBeInTheDocument()
  expect(screen.getByText('Trip destination: Milan, Italy')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Listen' })).not.toBeInTheDocument()
})
