import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { NewTripDayPreview } from './NewTripDayPreview'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))
const session = { access_token: 'test-token', user: { id: 'user-a' } } as unknown as Session
const trip = { destination: { id: 'city-1', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, provider: 'Mapbox' as const, timezone: 'Europe/Madrid' }, days: [{ date: '2028-02-28', day_number: 1 }], saved: false as const }
const places = [{ id: 'geo-1', name: 'Museum', latitude: 41.4, longitude: 2.17, category: 'tourism.sights', address: 'Barcelona', provider: 'Geoapify' as const, attribution: '© OpenStreetMap contributors · Geoapify' }]

it('requests a schedule for selected verified IDs and labels it unsaved', async () => {
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ preview: { destination: trip.destination, day_date: '2028-02-28', items: [{ place_id: 'geo-1', name: 'Museum', address: 'Barcelona', latitude: 41.4, longitude: 2.17, start_time: '09:00', duration_minutes: 60, duration_is_suggestion: true }], route: null, route_unavailable: false, saved: false } }) })
  global.fetch = fetchMock
  const onChange = jest.fn()
  render(<QueryClientProvider client={new QueryClient()}><NewTripDayPreview session={session} trip={trip} places={places} selectedDate={null} onSelectDate={jest.fn()} value={null} onChange={onChange} /></QueryClientProvider>)
  fireEvent.click(screen.getByRole('button', { name: 'Suggest day plan' }))
  expect(await screen.findByRole('button', { name: 'Suggest day plan' })).toBeEnabled()
  expect(fetchMock).toHaveBeenCalledWith('http://localhost:3000/api/ai/new-trip/day-preview', expect.objectContaining({ method: 'POST', body: JSON.stringify({ destination_id: 'city-1', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-02-28', day_date: '2028-02-28', place_ids: ['geo-1'], preferences: '' }) }))
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ saved: false, items: [expect.objectContaining({ place_id: 'geo-1' })] }))
})

it('uses the selected brief day and reports day changes to the shared context', () => {
  const onSelectDate = jest.fn()
  const multiDayTrip = { ...trip, days: [...trip.days, { date: '2028-02-29', day_number: 2 }] }
  render(<QueryClientProvider client={new QueryClient()}><NewTripDayPreview session={session} trip={multiDayTrip} places={places} selectedDate="2028-02-29" onSelectDate={onSelectDate} value={null} onChange={jest.fn()} /></QueryClientProvider>)
  expect(screen.getByRole('combobox', { name: 'Preview day' })).toHaveValue('2028-02-29')
  fireEvent.change(screen.getByRole('combobox', { name: 'Preview day' }), { target: { value: '2028-02-28' } })
  expect(onSelectDate).toHaveBeenCalledWith('2028-02-28')
})
