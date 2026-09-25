import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { NewTripDayPreview, initialDayPlanSettings, manualDayPlan } from './NewTripDayPreview'
import type { VerifiedTripPreview } from './TripDestinationPreview'
import type { DiscoveryPlace } from './TripPlaceDiscovery'

jest.mock('../lib/api', () => ({ apiUrl: 'http://localhost:3000' }))

const trip = { destination: { id: 'barcelona', name: 'Barcelona', country: 'Spain', latitude: 41.39, longitude: 2.17, timezone: 'Europe/Madrid', provider: 'Mapbox' }, days: [{ date: '2026-10-15', day_number: 1 }], saved: false } as const satisfies VerifiedTripPreview
const places: DiscoveryPlace[] = [
  { id: 'museum', name: 'Museum', address: null, latitude: 41.39, longitude: 2.17, category: 'tourism.sights', provider: 'Geoapify', attribution: 'Geoapify' },
  { id: 'cafe', name: 'Cafe', address: null, latitude: 41.4, longitude: 2.18, category: 'catering.cafe', provider: 'Geoapify', attribution: 'Geoapify' },
]
const constraints = { pace: 'balanced' as const, maxWalkingKm: null, maxLegMeters: null, foodStop: false, startTime: '08:00', endTime: '20:00' }

it('builds an editable unsaved manual plan and preserves fixed times', () => {
  const plan = manualDayPlan(trip, '2026-10-15', places, constraints, [{ place_id: 'museum', start_time: '09:00', duration_minutes: 90 }])
  if (!plan) throw new Error('Expected a valid manual plan')
  expect(plan.source).toBe('manual')
  expect(plan.saved).toBe(false)
  expect(plan.items).toMatchObject([
    { place_id: 'museum', start_time: '09:00', duration_minutes: 90, is_fixed: true },
    { place_id: 'cafe', start_time: '11:30', duration_minutes: 60, is_fixed: false },
  ])
  expect(plan.route).toBeNull()
})

it('starts a day preview with the interests and pace supplied in the trip conversation', () => {
  render(<QueryClientProvider client={new QueryClient()}><NewTripDayPreview session={{ access_token: 'token' } as Session} trip={trip} places={places} selectedDate={null} onSelectDate={jest.fn()} value={null} onChange={jest.fn()} settings={initialDayPlanSettings(['art', 'food'], 'relaxed')} onSettingsChange={jest.fn()} /></QueryClientProvider>)
  expect(screen.getByRole('textbox', { name: 'New trip planning preferences' })).toHaveValue('art, food')
  expect(screen.getByRole('combobox', { name: 'Day pace' })).toHaveValue('relaxed')
})
