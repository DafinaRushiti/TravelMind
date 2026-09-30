import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { TripDetailsPage } from './TripDetailsPage'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
jest.mock('../components/MapboxMap', () => ({ MapboxMap: ({ selectedId, onSelect }: { selectedId: string | null; onSelect: (id: string) => void }) =>
  <div data-testid="trip-map-selection">{selectedId}<button onClick={() => onSelect('item-a')}>Select first marker</button></div> }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session

describe('trip details', () => {
  it('finds and adds a real place directly without a saved favorite or AI', async () => {
    let revision = 1
    let added = false
    const fetchMock = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
      if (url.endsWith('/api/favorites?page=1')) return { ok: true, status: 200, json: async () => ({ favorites: [], hasMore: false }) }
      if (url.includes('/api/places/trip/trip-a?category=sights')) return { ok: true, status: 200, json: async () => ({ places: [{ id: 'geo-museum', name: 'City museum', address: 'Barcelona', attribution: '© OpenStreetMap contributors · Geoapify' }] }) }
      if (url.endsWith('/api/trip-days/day-a/places') && options?.method === 'POST') {
        revision += 1
        added = true
        return { ok: true, status: 201, json: async () => ({ item: { id: 'item-a' } }) }
      }
      return { ok: true, status: 200, json: async () => ({
        trip: { id: 'trip-a', title: 'Barcelona trip', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-01', status: 'draft', revision },
        days: [{ id: 'day-a', date: '2026-10-01', day_number: 1, items: added ? [{ id: 'item-a', title: 'City museum', position: 0, start_time: null, duration_minutes: null, notes: null, place_provider: 'geoapify', place_address: 'Barcelona', place_latitude: 41.4, place_longitude: 2.17 }] : [] }],
      }) }
    })
    global.fetch = fetchMock
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}><MemoryRouter initialEntries={['/trips/trip-a']}><Routes><Route path="/trips/:tripId" element={<TripDetailsPage session={session} />} /></Routes></MemoryRouter></QueryClientProvider>)
    fireEvent.click(await screen.findByText('Add or edit stops'))
    const finder = await screen.findByRole('region', { name: 'Find a place for this day' })
    fireEvent.click(within(finder).getByRole('button', { name: 'Find places' }))
    expect(await within(finder).findByText('City museum')).toBeInTheDocument()
    fireEvent.click(within(finder).getByRole('button', { name: 'Add to day' }))
    await waitFor(() => expect(screen.getAllByText('City museum')).toHaveLength(2))
    expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/trip-days/day-a/places', expect.objectContaining({ method: 'POST', body: JSON.stringify({ place_id: 'geo-museum', expected_revision: 1 }) }))
    expect(fetchMock.mock.calls.some(([url, options]: [string, RequestInit | undefined]) => url.endsWith('/api/favorites') && options?.method === 'POST')).toBe(false)
  })
  it('adds a day and a timed activity through Express, then shows the saved itinerary', async () => {
    let revision = 0
    let day: Record<string, unknown> | null = null
    let item: Record<string, unknown> | null = null
    const fetchMock = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => {
      if (url.endsWith('/api/favorites?page=1')) return { ok: true, status: 200, json: async () => ({ favorites: [], hasMore: false }) }
      if (options?.method) {
        const body = JSON.parse(String(options.body)) as Record<string, unknown>
        if (body.expected_revision !== revision) return { ok: false, status: 409, json: async () => ({ error: { message: 'Stale edit.' } }) }
        revision += 1
        if (url.endsWith('/days')) day = { id: 'day-a', date: body.date, day_number: 1, items: [] }
        else item = { id: 'item-a', title: body.title, start_time: body.start_time, duration_minutes: body.duration_minutes, notes: body.notes, position: 0 }
        return { ok: true, status: 201, json: async () => ({ day, item }) }
      }
      return { ok: true, status: 200, json: async () => ({
        trip: { id: 'trip-a', title: 'Barcelona', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-04', status: 'draft', revision },
        days: day ? [{ ...day, items: item ? [item] : [] }] : [],
      }) }
    })
    global.fetch = fetchMock
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
    render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/trips/trip-a']}><Routes><Route path="/trips/:tripId" element={<TripDetailsPage session={session} />} /></Routes></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByText(/No days planned yet/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Add day date'), { target: { value: '2026-10-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add day' }))
    expect(await screen.findByText('This day has no stops yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Add or edit stops'))
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Sagrada Familia' } })
    fireEvent.change(screen.getByLabelText('Local start time'), { target: { value: '09:30' } })
    fireEvent.change(screen.getByLabelText('Duration (hours)'), { target: { value: '1' } })
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '30' } })
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Book tickets' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add activity' }))
    expect(await screen.findByText('Sagrada Familia')).toBeInTheDocument()
    expect(screen.getByText('09:30 · 90 min')).toBeInTheDocument()
    expect(screen.getByText('Book tickets')).toBeInTheDocument()
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/trip-days/day-a/items', expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer test-token' }) })))
  })

  it('focuses a place backed itinerary stop from its card on the map', async () => {
    Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: jest.fn() })
    global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () =>
      url.includes('/favorites') ? { favorites: [], hasMore: false } : url.endsWith('/route') ? { route: {
        distanceMeters: 1200, durationSeconds: 900, geometry: { type: 'LineString', coordinates: [[2.1527, 41.4145], [2.1744, 41.4036]] },
        legs: [{ distanceMeters: 1200, durationSeconds: 900 }], stopIds: ['item-a', 'item-b'], provider: 'Mapbox',
      } } : {
        trip: { id: 'trip-a', title: 'Barcelona', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-04', status: 'draft', revision: 2 },
        days: [{ id: 'day-a', date: '2026-10-01', day_number: 1, items: [
          { id: 'item-a', title: 'Park Guell', position: 0, start_time: null, duration_minutes: null, notes: null, place_provider: 'geoapify', place_address: 'Barcelona', place_latitude: 41.4145, place_longitude: 2.1527 },
          { id: 'item-b', title: 'Sagrada Familia', position: 1, start_time: null, duration_minutes: null, notes: null, place_provider: 'geoapify', place_address: 'Barcelona', place_latitude: 41.4036, place_longitude: 2.1744 },
        ] }],
      } }))
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={['/trips/trip-a']}><Routes><Route path="/trips/:tripId" element={<TripDetailsPage session={session} />} /></Routes></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByText('Sagrada Familia')).toBeInTheDocument()
    expect((await screen.findAllByText(/1.2 km · 15 min via Mapbox/))[0]).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Maximum walking distance (km)'), { target: { value: '1' } })
    expect(screen.getByText(/exceeds your 1 km walking limit by 0.2 km/)).toBeInTheDocument()
    const stop = screen.getByText('Sagrada Familia').closest('details')!
    fireEvent.click(within(stop).getByText('Sagrada Familia').closest('summary')!)
    fireEvent.click(within(stop).getByText('Place details and editing'))
    fireEvent.click(within(stop).getByRole('button', { name: 'View on map' }))
    expect(await screen.findByTestId('trip-map-selection')).toHaveTextContent('item-b')
    fireEvent.click(screen.getByRole('button', { name: 'Select first marker' }))
    expect(screen.getByTestId('trip-map-selection')).toHaveTextContent('item-a')
  })

  it('requires a choice before removing a user-reported fixed stop', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(true).mockReturnValueOnce(false)
    const fetchMock = jest.fn().mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () =>
      url.includes('/favorites') ? { favorites: [], hasMore: false } : {
        trip: { id: 'trip-a', title: 'Barcelona', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-01', status: 'draft', revision: 2 },
        days: [{ id: 'day-a', date: '2026-10-01', day_number: 1, items: [{ id: 'item-a', title: 'Museum', position: 0, start_time: '09:00:00', duration_minutes: 60, notes: null, is_fixed: true, place_provider: null, place_address: null, place_latitude: null, place_longitude: null }] }],
      } }))
    global.fetch = fetchMock
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={['/trips/trip-a']}><Routes><Route path="/trips/:tripId" element={<TripDetailsPage session={session} />} /></Routes></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByText(/^Museum$/)).toBeInTheDocument()
    fireEvent.click(within(screen.getByText(/^Museum$/).closest('li')!).getByRole('button', { name: /Remove / }))
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls.some(([url, options]: [string, RequestInit | undefined]) => url.endsWith('/trip-items/item-a') && options?.method === 'DELETE')).toBe(false)
    confirm.mockRestore()
  })

  it('keeps the selected day when arriving from the dashboard and opening Guide', async () => {
    global.fetch = jest.fn().mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () =>
      url.includes('/favorites') ? { favorites: [], hasMore: false } : {
        trip: { id: 'trip-a', title: 'Barcelona', destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid', start_date: '2026-10-01', end_date: '2026-10-02', status: 'draft', revision: 2 },
        days: [{ id: 'day-a', date: '2026-10-01', day_number: 1, items: [] }, { id: 'day-b', date: '2026-10-02', day_number: 2, items: [] }],
      } }))
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={['/trips/trip-a?day=day-b']}><Routes><Route path="/trips/:tripId" element={<TripDetailsPage session={session} />} /></Routes></MemoryRouter></QueryClientProvider>)
    expect(await screen.findByRole('button', { name: 'Day 2', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Plan with AI Guide' })).toHaveAttribute('href', '/ai-guide?trip=trip-a&day=day-b')
    expect(screen.getByRole('group', { name: 'Itinerary section' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Trip days' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Overview' }))
    expect(screen.getByRole('button', { name: 'Overview', pressed: true })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Day 2' }))
    expect(screen.getByRole('button', { name: 'Day 2', pressed: true })).toBeInTheDocument()
  })
})

it('automatically saves shifted later visits with one click and no extra confirmation', async () => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, value: jest.fn() })
  let saved = false
  const stops = [
    { id: 'item-a', title: 'Cafe', position: 0, start_time: '08:00', duration_minutes: 60, is_fixed: false },
    { id: 'item-b', title: 'Sight', position: 1, start_time: '09:00', duration_minutes: 30, is_fixed: false },
  ]
  const fetchMock = jest.fn().mockImplementation(async (url: string, options?: RequestInit) => ({ ok: true, status: 200, json: async () => {
    if (url.endsWith('/edit-preview')) return { note: 'Mapbox walking included.', schedule: stops.map((stop, index) => ({ ...stop, previous_start_time: stop.start_time, start_time: index ? '10:18' : '09:00', duration_minutes: index ? 30 : 70 })) }
    if (url.endsWith('/schedule') && options?.method === 'PUT') { saved = true; return { item: stops[0] } }
    if (url.includes('/favorites')) return { favorites: [], hasMore: false }
    if (url.endsWith('/origin')) return { origin: null }
    return { trip: { id: 'trip-a', title: 'Test', destination_name: 'Vlore', destination_country: 'Albania', destination_timezone: 'Europe/Tirane', start_date: '2026-10-01', end_date: '2026-10-01', revision: saved ? 2 : 1 }, days: [{ id: 'day-a', date: '2026-10-01', day_number: 1, items: stops.map((stop, index) => saved ? { ...stop, start_time: index ? '10:18' : '09:00', duration_minutes: index ? 30 : 70 } : stop) }] }
  } }))
  global.fetch = fetchMock
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter initialEntries={['/trips/trip-a']}><Routes><Route path="/trips/:tripId" element={<TripDetailsPage session={session} />} /></Routes></MemoryRouter></QueryClientProvider>)
  fireEvent.click((await screen.findAllByRole('button', { name: 'Edit' }))[0])
  fireEvent.change(screen.getByLabelText('Local start time'), { target: { value: '09:00' } })
  fireEvent.change(screen.getByLabelText('Duration (hours)'), { target: { value: '1' } })
  fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '10' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save activity' }))
  await waitFor(() => expect(saved).toBe(true))
  await waitFor(() => expect(screen.getByText(/10:18.*30 min/)).toBeInTheDocument())
  expect(fetchMock.mock.calls.some(([url]) => url.endsWith('/edit-preview'))).toBe(false)
  const save = fetchMock.mock.calls.find(([url]) => url.endsWith('/schedule'))
  expect(JSON.parse(save![1].body)).toMatchObject({ duration_minutes: 70, start_time: '09:00', expected_revision: 1 })
})
