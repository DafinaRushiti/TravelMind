import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { VerifiedTripPreview } from '../components/TripDestinationPreview'
import { buildAutomaticTripPlan } from './automatic-trip-plan'
import { initialDayPlanSettings } from '../components/NewTripDayPreview'

jest.mock('../services/authenticated-api', () => ({ authenticatedRequest: jest.fn() }))

const request = authenticatedRequest as jest.MockedFunction<typeof authenticatedRequest>
const trip = { destination: { id: 'city-1', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, provider: 'Mapbox', timezone: 'Europe/Rome' }, days: [{ date: '2028-10-02', day_number: 1 }] } as VerifiedTripPreview

it('replans one day with other-day places excluded and fixed stops intact', async () => {
  const fixed = { day_date: '2028-10-02', place_id: 'fixed-1', start_time: '10:00', duration_minutes: 90 }
  request.mockResolvedValueOnce({ days: [{ date: '2028-10-02', place_ids: ['fixed-1'] }], places: [{ id: 'fixed-1', name: 'Museum' }] })
    .mockResolvedValueOnce({ preview: { day_date: '2028-10-02', items: [{ place_id: 'fixed-1', is_fixed: true }] } })
  await buildAutomaticTripPlan({} as Session, trip, ['shopping'], 'relaxed', [fixed], ['other-day-1'])
  const selection = JSON.parse(String(request.mock.calls[0][2]?.body)) as { excluded_place_ids: string[]; fixed_stops: unknown[] }
  const day = JSON.parse(String(request.mock.calls[1][2]?.body)) as { fixed_stops: { day_date?: string; place_id: string }[] }
  expect(selection.excluded_place_ids).toEqual(['other-day-1'])
  expect(selection.fixed_stops).toContainEqual(fixed)
  expect(day.fixed_stops).toEqual([{ place_id: 'fixed-1', start_time: '10:00', duration_minutes: 90 }])
  expect(day.fixed_stops[0].day_date).toBeUndefined()
})

it('preserves the time window and walking limits when expanding to five stops', async () => {
  request.mockClear()
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5']
  request.mockResolvedValueOnce({ days: [{ date: '2028-10-02', place_ids: ids }], places: ids.map(id => ({ id, name: id })) })
    .mockResolvedValueOnce({ preview: { day_date: '2028-10-02', items: [] } })
  const settings = initialDayPlanSettings(['art'], 'balanced')
  settings.constraints.startTime = '10:00'
  settings.constraints.maxWalkingKm = 3
  await buildAutomaticTripPlan({} as Session, trip, ['art'], 'balanced', [], [], 5, [{ day_date: '2028-10-02', place_id: 'p1' }], { '2028-10-02': settings })
  const selection = JSON.parse(String(request.mock.calls[0][2]?.body))
  const day = JSON.parse(String(request.mock.calls[1][2]?.body))
  expect(selection).toMatchObject({ target_stops_per_day: 5, required_stops: [{ day_date: '2028-10-02', place_id: 'p1' }] })
  expect(day.constraints).toMatchObject({ startTime: '10:00', maxWalkingKm: 3, pace: 'full' })
  expect(selection.max_walking_km).toBe(3)
  expect(day.allow_walking_review).toBe(true)
  expect(day.time_preferences).toBe(settings.preferences)
})
