import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { AiGuidePage } from './AiGuidePage'
import { storedProposal } from '../services/proposal-recovery'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('../components/MapboxMap', () => ({ MapboxMap: () => null }))
const session = { access_token: 'test', user: { id: 'pending-user' } } as unknown as Session
const original = 'i want to add a new place for day 1'
function response(value: unknown, status = 200) { return { ok: status < 400, status, json: async () => value } as Response }
function proposal(id = 'review') { return response({ proposal: { id, trip_id: 'trip', expires_at: '2099-01-01', days: [] } }) }
function setup(deferred = false, failOnce = false, deferredSave = false, uncertainSave = false, expired = false, pendingStatus = false, recoverable = false) {
  let failedApply = false
  const requests: { day_ids: string[]; preferences: string; trip_id: string }[] = []
  let complete: ((value: Response) => void) | undefined
  let save: ((value: Response) => void) | undefined
  const trip = { id: 'trip', title: 'Milan', destination_name: 'Milan', start_date: '2030-05-01', end_date: '2030-05-03' }
  const fetchMock = jest.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = String(input)
    if (url.endsWith('/day-review')) return response({ review: { trip_id: 'trip', expected_revision: 7, date: '2030-05-04', old_end_date: '2030-05-03', end_date: '2030-05-04', extend: true } })
    if (url.endsWith('/reviewed-days')) return response({ day: { id: 'new-day' } })
    if (url.endsWith('/apply')) {
      if (deferredSave) return new Promise<Response>(resolve => { save = resolve })
      if (uncertainSave && !failedApply) { failedApply = true; return response({ error: { message: 'Connection lost.' } }, 502) }
      return response({ proposal: { trip_id: 'trip' } })
    }
    if (url.includes('/day-proposals/') && !options?.method) return response({ proposal: { id: 'review', trip_id: 'trip', status: pendingStatus ? 'pending' : 'applied', expires_at: '2099-01-01' } })
    if (url.includes('/day-proposals')) {
      requests.push(JSON.parse(String(options?.body)))
      if (requests.length === 1) return response({ error: { code: 'SAVED_DAY_CLARIFICATION', message: 'Would you like a cafe or a sight?' } }, 422)
      if (failOnce && requests.length === 2) return response({ error: { code: 'AI_UNAVAILABLE', message: 'Provider unavailable.' } }, 502)
      if (deferred) return new Promise<Response>(resolve => { complete = resolve })
      return expired ? response({ proposal: { id: 'review', trip_id: 'trip', expires_at: '2000-01-01', days: [] } }) : proposal(recoverable ? '00000000-0000-4000-8000-000000000001' : 'review')
    }
    if (url.includes('/api/ai/chat')) return response({ reply: 'Milan is in Italy.' })
    if (url.includes('/api/ai/day-revision/proposals')) return response({ proposal: { id: 'revision', trip_id: 'trip', day_id: 'day-1', status: 'pending', expires_at: '2099-01-01', items: [] } })
    if (url.includes('/itinerary')) return response({ trip, days: [1, 2, 3].map(n => ({ id: `day-${n}`, day_number: n, date: `2030-05-0${n}`, items: [] })) })
    if (url.includes('/api/trips?')) return response({ trips: [trip, { ...trip, id: 'other', title: 'Other trip' }], hasMore: false })
    return response({ journey: null, origin: null, route: null, favorites: [], hasMore: false })
  })
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><MemoryRouter initialEntries={['/ai-guide?trip=trip&day=day-3']}><AiGuidePage session={session} /></MemoryRouter></QueryClientProvider>)
  return { requests, fetchMock, save: async () => { await act(async () => { save?.(response({ proposal: { trip_id: 'trip' } })) }) }, complete: async () => { await act(async () => { complete?.(proposal()) }) } }
}
function send(text: string) {
  fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI Guide' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Send' }))
}
async function clarify() {
  await screen.findByRole('option', { name: /Day 3/ })
  send(original)
  await screen.findByText('Would you like a cafe or a sight?', {}, { timeout: 5000 })
}

it('reviews a trip extension without writing and cancels it explicitly', async () => {
  const { fetchMock } = setup()
  await screen.findByRole('option', { name: /Day 3/ })
  send('extend the trip by one day')
  expect(screen.getByLabelText('New day date')).toHaveValue('2030-05-04')
  fireEvent.click(screen.getByRole('button', { name: 'Review day' }))
  await screen.findByRole('button', { name: 'Confirm day change' })
  expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/reviewed-days'))).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Cancel day change' }))
  await screen.findByText('I cancelled the day change. Your trip is unchanged.')
})

it('plans the explicitly requested empty day and retains count/category instructions', async () => {
  const { requests } = setup()
  await screen.findByRole('option', { name: /Day 3/ })
  send('plan day 1 with 2 sights and a cafe')
  await waitFor(() => expect(requests).toHaveLength(1))
  expect(requests[0]).toMatchObject({ day_ids: ['day-1'], preferences: 'plan day 1 with 2 sights and a cafe' })
})

it('keeps empty-day planning and trip extension as distinct Guide requests', async () => {
  const { requests } = setup()
  await screen.findByRole('option', { name: /Day 3/ })
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Plan this day' }))
  expect(screen.getByRole('textbox', { name: 'Ask AI Guide' })).toHaveValue('Plan Day 3 with places for this date.')
  expect(screen.getByLabelText('Guide context')).toHaveTextContent('Day 3')
  expect(requests).toHaveLength(0)
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }))
  fireEvent.click(screen.getByRole('button', { name: 'Ask Guide to extend trip' }))
  expect(screen.getByRole('textbox', { name: 'Ask AI Guide' })).toHaveValue('Extend my trip beyond its current end date.')
  expect(requests).toHaveLength(0)
})

it('switches to an existing day without planning or creating anything', async () => {
  const { requests, fetchMock } = setup()
  await screen.findByRole('option', { name: /Day 3/ })
  send('switch to day 1')
  await waitFor(() => expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-1'))
  expect(requests).toHaveLength(0)
  expect(fetchMock.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false)
})

it('retains Day 1, corrects it to Day 2 and completes with a short category answer', async () => {
  const { requests } = setup()
  await clarify()
  send('Actually Day 2')
  await screen.findByText('I updated the target day. What kind of place would you like?')
  expect(requests).toHaveLength(1)
  send('sight')
  await screen.findByRole('heading', { name: 'Review proposed additions' })
  expect(requests[1]).toMatchObject({ trip_id: 'trip', day_ids: ['day-2'], preferences: 'i want to add a new place for the requested day. Clarification: sight' })
})

it('answers an unrelated question and then resumes the pending sight request', async () => {
  const { requests, fetchMock } = setup()
  await clarify()
  send('Where is Milan?')
  await screen.findByText('Milan is in Italy.')
  expect(requests).toHaveLength(1)
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/ai/chat'))).toBe(true)
  send('sight')
  await screen.findByRole('heading', { name: 'Review proposed additions' })
  expect(requests[1]).toMatchObject({ day_ids: ['day-1'], preferences: original + '. Clarification: sight' })
})

it('does not duplicate a repeated request and cancels without saving', async () => {
  const { requests } = setup()
  await clarify()
  send(original)
  await screen.findByText('I still have that request. What kind of place would you like?')
  expect(requests).toHaveLength(1)
  expect(screen.getAllByText(original, { exact: true })).toHaveLength(1)
  send('Cancel')
  await screen.findByText('I cancelled that request. Your saved trip is unchanged.')
  expect(screen.getByText('Would you like a cafe or a sight?')).toBeInTheDocument()
  expect(screen.queryByRole('group', { name: 'Place type choices' })).not.toBeInTheDocument()
  expect(requests).toHaveLength(1)
})

it.each(['cancel', 'trip switch'])('ignores a late proposal after %s', async action => {
  const { requests, complete } = setup(true)
  await clarify()
  send('sight')
  await waitFor(() => expect(requests).toHaveLength(2))
  if (action === 'cancel') send('Cancel')
  else {
    fireEvent.change(screen.getByRole('combobox', { name: 'Trip context' }), { target: { value: 'other' } })
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Trip context' })).toHaveValue('other'))
  }
  await complete()
  expect(screen.queryByRole('heading', { name: 'Review proposed additions' })).not.toBeInTheDocument()
})


it('retries a failed category continuation with the same day and details', async () => {
  const { requests } = setup(false, true)
  await clarify()
  send('a cafe at 08:00 please')
  await screen.findByText('Provider unavailable.')
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await screen.findByRole('heading', { name: 'Review proposed additions' })
  expect(requests[2]).toEqual(requests[1])
  expect(requests[2]).toMatchObject({ day_ids: ['day-1'], preferences: original + '. Clarification: a cafe at 08:00 please' })
})

it('routes a revision to explicit Day 1 while Day 3 remains selected', async () => {
  const { fetchMock } = setup()
  await screen.findByRole('option', { name: /Day 3/ })
  send('Move coffee on day 1 to 11:00')
  await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/ai/day-revision/proposals'))).toBe(true))
  const call = fetchMock.mock.calls.find(([url]) => String(url).includes('/api/ai/day-revision/proposals'))!
  expect(JSON.parse(String(call[1]?.body))).toMatchObject({ day_id: 'day-1', request: 'Move coffee on day 1 to 11:00', journey_only: false })
  expect(screen.getByRole('combobox', { name: 'Trip day' })).toHaveValue('day-3')
  expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/apply'))).toBe(false)
})

it.each(['Move coffee to 16:00 and replace the museum', 'can we replace the starbucks with another local coffeshop instead', 'Add a sight to day 9'])('explains unsupported or invalid actions without provider calls: %s', async text => {
  const { fetchMock, requests } = setup()
  await screen.findByRole('option', { name: /Day 3/ })
  send(text)
  await screen.findByText(/combination as one change|That date or day is not in this trip/)
  expect(requests).toHaveLength(0)
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/ai/'))).toBe(false)
})

it('CHAT-11 retains the reported one-more-spot request through the short cafe answer without saving', async () => {
  const { requests, fetchMock } = setup()
  await screen.findByRole('option', { name: /Day 3/ })
  send('add 1 more spot in day 1 in amsterdam')
  await screen.findByText('Would you like a cafe or a sight?')
  send('cafe')
  await screen.findByRole('button', { name: 'Confirm and save these stops' })
  expect(requests).toHaveLength(2)
  expect(requests[1]).toMatchObject({ trip_id: 'trip', day_ids: ['day-1'] })
  expect(requests[1].preferences).toContain('add 1 more spot in day 1 in amsterdam')
  expect(requests[1].preferences).toContain('cafe')
  expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/apply'))).toBe(false)
})

it('does not explain a stop from the wrong selected day', async () => {
  const { fetchMock } = setup()
  await screen.findByRole('option', { name: /Day 3/ })
  send('Explain the museum on day 1')
  await screen.findByText(/Select that day in Plan and choose Explain this place/)
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/api/ai/') || String(url).endsWith('/guide'))).toBe(false)
})


it('shows one clarification in chat and category buttons submit the retained request', async () => {
  const { requests } = setup()
  await clarify()
  expect(screen.getAllByText('Would you like a cafe or a sight?')).toHaveLength(1)
  const choices = screen.getByRole('group', { name: 'Place type choices' })
  expect(choices.closest('[aria-label="Chat messages"]')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Sight' }))
  await screen.findByRole('heading', { name: 'Review proposed additions' })
  expect(requests[1]).toMatchObject({ day_ids: ['day-1'], preferences: original + '. Clarification: sight' })
  expect(screen.getAllByText('sight', { exact: true })).toHaveLength(1)
  expect(screen.queryByRole('group', { name: 'Place type choices' })).not.toBeInTheDocument()
  expect(screen.getByText(/Ready to review: I found verified places/)).toBeInTheDocument()
  expect(screen.queryByText('The reviewed places and visit times are saved. You can see them in Plan.')).not.toBeInTheDocument()
})

it('the cancel choice clears the pending action without adding places', async () => {
  const { requests } = setup()
  await clarify()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel request' }))
  await screen.findByText('I cancelled that request. Your saved trip is unchanged.')
  expect(requests).toHaveLength(1)
  expect(screen.queryByRole('group', { name: 'Place type choices' })).not.toBeInTheDocument()
})


it('distinguishes ready to review, saving and acknowledged saved states', async () => {
  const { save, fetchMock } = setup(false, false, true)
  await clarify()
  send('sight')
  await screen.findByRole('heading', { name: 'Review proposed additions' })
  fireEvent.click(screen.getByRole('button', { name: 'Confirm and save these stops' }))
  await screen.findByRole('button', { name: 'Saving…' })
  fireEvent.click(screen.getByRole('button', { name: 'Saving…' }))
  expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/apply'))).toHaveLength(1)
  expect(screen.getByRole('button', { name: 'Discard proposal' })).toBeDisabled()
  expect(screen.queryByText('The reviewed places and visit times are saved. You can see them in Plan.')).not.toBeInTheDocument()
  await save()
  await screen.findByText('The reviewed places and visit times are saved. You can see them in Plan.')
  expect(screen.queryByRole('heading', { name: 'Review proposed additions' })).not.toBeInTheDocument()
})


it('does not revive a cancelled task from conversational approval', async () => {
  const { requests } = setup()
  await clarify()
  send('Cancel')
  send('yes please add them')
  await screen.findByText(/There is no verified proposal ready to save yet/)
  expect(requests).toHaveLength(1)
})

it('blocks expired review through both the button and chat approval', async () => {
  const { fetchMock } = setup(false, false, false, false, true)
  await clarify(); send('sight')
  await screen.findByText('This proposal expired. Discard it and prepare a new review.')
  expect(screen.getByRole('button', { name: 'Confirm and save these stops' })).toBeDisabled()
  send('yes please add them')
  expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/apply'))).toBe(false)
})

it('checks an uncertain save and reports already applied without another apply', async () => {
  const { fetchMock } = setup(false, false, false, true)
  await clarify(); send('sight')
  await screen.findByRole('heading', { name: 'Review proposed additions' })
  fireEvent.click(screen.getByRole('button', { name: 'Confirm and save these stops' }))
  await screen.findByRole('button', { name: 'Check save status' })
  expect(screen.getByRole('button', { name: 'Confirm and save these stops' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Discard proposal' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Check save status' }))
  await screen.findByText('The reviewed places and visit times are saved. You can see them in Plan.')
  expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/apply'))).toHaveLength(1)
})


it('retries the same exact pending proposal only after checking uncertain save status', async () => {
  const { fetchMock, requests } = setup(false, false, false, true, false, true)
  await clarify(); send('sight')
  await screen.findByRole('heading', { name: 'Review proposed additions' })
  fireEvent.click(screen.getByRole('button', { name: 'Confirm and save these stops' }))
  await screen.findByRole('button', { name: 'Check save status' })
  fireEvent.click(screen.getByRole('button', { name: 'Check save status' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm and save these stops' })).toBeEnabled())
  fireEvent.click(screen.getByRole('button', { name: 'Confirm and save these stops' }))
  await screen.findByText('The reviewed places and visit times are saved. You can see them in Plan.')
  const applies = fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/apply'))
  expect(applies).toHaveLength(2)
  expect(applies[0][0]).toEqual(applies[1][0])
  expect(requests).toHaveLength(2)
})

it('retains prepared saved additions for refresh without a duplicate reminder, and clears explicit discard', async () => {
  sessionStorage.clear()
  setup(false, false, false, false, false, false, true)
  await clarify()
  send('sight')
  await screen.findByRole('heading', { name: 'Review proposed additions' })
  expect(storedProposal(session.user.id, 'saved-plan')).toMatchObject({ id: '00000000-0000-4000-8000-000000000001', tripId: 'trip' })
  expect(screen.queryByRole('region', { name: 'Recover confirmation' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Discard proposal' }))
  expect(storedProposal(session.user.id, 'saved-plan')).toBeNull()
})
