import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter } from 'react-router-dom'
import { TripDetailsPage } from './TripDetailsPage'
import type { DayJourney } from '../services/day-journey'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test', user: { id: 'user' } } as unknown as Session
const items = ['Museum', 'Cafe'].map((title, index) => ({ id: `stop-${index}`, title, position: index, start_time: '10:00', duration_minutes: 45, notes: null, place_latitude: null, place_longitude: null, is_fixed: false }))

function setup(failAdvance = false) {
  let journey: DayJourney = { day_id: 'day', current_item_id: 'stop-0', progress: { 'stop-0': 'arrived' }, revision: 1, itinerary_revision: 1 }
  const actions: { action: string; expected_revision: number }[] = []
  global.fetch = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/itinerary')) return { ok: true, json: async () => ({ trip: { id: 'trip', title: 'Milan', destination_name: 'Milan', start_date: '2030-05-10', end_date: '2030-05-10', revision: 1 }, days: [{ id: 'day', date: '2030-05-10', day_number: 1, items }] }) }
    if (url.endsWith('/guide')) {
      const body = JSON.parse(String(options?.body)) as { item_id: string }
      return { ok: true, json: async () => ({ kind: 'explanation', item_id: body.item_id, name: body.item_id === 'stop-0' ? 'Museum' : 'Cafe', explanation: 'A sourced explanation.', notice: [], grounded: true, sources: [{ title: 'Venue source', url: 'https://example.com', license: 'Source' }] }) }
    }
    if (url.endsWith('/journey')) {
      if (options?.method === 'POST') {
        const body = JSON.parse(String(options.body)) as { action: string; expected_revision: number }
        actions.push(body)
        if (body.action === 'next' && failAdvance) { failAdvance = false; return { ok: false, status: 502, json: async () => ({ error: { message: 'Advance failed.' } }) } }
        if (body.action === 'visited') journey = { ...journey, progress: { ...journey.progress, [journey.current_item_id!]: 'visited' }, revision: journey.revision + 1 }
        if (body.action === 'arrive') journey = { ...journey, progress: { ...journey.progress, [journey.current_item_id!]: 'arrived' }, revision: journey.revision + 1 }
        if (body.action === 'next') journey = { ...journey, current_item_id: journey.current_item_id === 'stop-0' ? 'stop-1' : null, revision: journey.revision + 1 }
      }
      return { ok: true, json: async () => ({ journey, itineraryChanged: false }) }
    }
    return { ok: true, json: async () => ({ favorites: [], hasMore: false, route: null }) }
  })
  const onActiveStop = jest.fn()
  const onExplain = jest.fn()
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><MemoryRouter><TripDetailsPage session={session} workspaceTripId="trip" workspaceDayId="day" onWorkspaceActiveStop={onActiveStop} onWorkspaceExplain={onExplain} /></MemoryRouter></QueryClientProvider>)
  return { actions, onActiveStop, onExplain }
}

it('saves visited, closes that stop and opens the next using the returned revision, then finishes', async () => {
  const { actions, onActiveStop } = setup()
  fireEvent.click(await screen.findByRole('button', { name: 'Mark visited' }, { timeout: 5000 }))
  await waitFor(() => expect(screen.getByText('Cafe', { exact: true }).closest('details')).toHaveAttribute('open'))
  expect(screen.getByText('Museum', { exact: true }).closest('details')).not.toHaveAttribute('open')
  expect(actions.map(value => [value.action, value.expected_revision])).toEqual([['visited', 1], ['next', 2]])
  expect(onActiveStop).toHaveBeenLastCalledWith('stop-1')
  fireEvent.click(screen.getByRole('button', { name: /Confirm arrival/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Finish day' }))
  expect(await screen.findByText(/2 of 2 complete.*Day complete/)).toBeInTheDocument()
})

it('browses and explains another stop without changing journey progress', async () => {
  const { actions, onExplain } = setup()
  await screen.findByRole('button', { name: 'Mark visited' }, { timeout: 5000 })
  fireEvent.click(screen.getByText('Cafe', { exact: true }).closest('summary')!)
  const cafe = screen.getByText('Cafe', { exact: true }).closest('details')!
  fireEvent.click(within(cafe).getByRole('button', { name: 'Explain this place' }))
  expect(onExplain).toHaveBeenCalledWith('stop-1')
  expect(within(cafe).queryByText('A sourced explanation.')).not.toBeInTheDocument()
  expect(actions).toEqual([])
  expect(within(cafe).queryByRole('button', { name: 'Mark visited' })).not.toBeInTheDocument()
  expect(screen.getByLabelText('Journey progress')).toHaveTextContent('0 of 2 complete')
})

it('keeps travel actions visible while place editing stays collapsed', async () => {
  setup()
  const museum = (await screen.findByText('Museum', { exact: true })).closest('details')!
  await within(museum).findByRole('button', { name: 'Mark visited' })
  expect(within(museum).getByRole('button', { name: 'Explain this place' })).toBeInTheDocument()
  const details = within(museum).getByText('Place details and editing').closest('details')!
  expect(details).not.toHaveAttribute('open')
  fireEvent.click(within(museum).getByText('Place details and editing'))
  expect(details).toHaveAttribute('open')
  expect(within(details).getByRole('button', { name: 'Edit' })).toBeInTheDocument()
})

it('retains saved completion when advancing fails and retries only next', async () => {
  const { actions } = setup(true)
  fireEvent.click(await screen.findByRole('button', { name: 'Mark visited' }, { timeout: 5000 }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Your completion was saved')
  fireEvent.click(await screen.findByRole('button', { name: 'Next stop' }))
  await waitFor(() => expect(screen.getByText('Cafe', { exact: true }).closest('details')).toHaveAttribute('open'))
  expect(actions.map(value => value.action)).toEqual(['visited', 'next', 'next'])
})
