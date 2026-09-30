import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { VerifiedTripPreview } from '../components/TripDestinationPreview'
import { buildAutomaticTripPlan } from './automatic-trip-plan'
import { initialDayPlanSettings } from '../components/NewTripDayPreview'

jest.mock('../services/authenticated-api', () => ({ authenticatedRequest: jest.fn() }))

const request = authenticatedRequest as jest.MockedFunction<typeof authenticatedRequest>
const trip = { destination: { id: 'city-1', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, provider: 'Mapbox', timezone: 'Europe/Rome' }, days: [{ date: '2028-10-02', day_number: 1 }] } as VerifiedTripPreview
afterEach(() => request.mockReset())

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
  expect(day.constraints).toMatchObject({ startTime: '10:00', maxWalkingKm: 3, pace: 'balanced' })
  expect(selection.max_walking_km).toBe(3)
  expect(day.allow_walking_review).toBe(true)
  expect(day.time_preferences).toBe(settings.preferences)
})

it('keeps relaxed pace and balances completed days only after checking both new walking routes', async () => {
  request.mockReset()
  const dates = ['2028-10-02', '2028-10-03']
  const places = Array.from({ length: 11 }, (_, index) => ({ id: `p${index + 1}`, name: `Sight ${index + 1}`, category: 'tourism.sights', latitude: 45.46 + index * 0.001, longitude: 9.19 + index * 0.001 }))
  const calls: { day_date: string; place_ids: string[]; constraints: { pace: string; maxWalkingKm: number }; allow_fewer: boolean; allow_walking_review: boolean }[] = []
  request.mockImplementation(async (_session, path, options) => {
    if (path.endsWith('/select-places')) return { days: [{ date: dates[0], place_ids: places.slice(0, 3).map(place => place.id) }, { date: dates[1], place_ids: places.slice(3).map(place => place.id) }], places } as never
    const body = JSON.parse(String(options?.body)) as typeof calls[number]
    calls.push(body)
    const distanceMeters = body.day_date === dates[0] && body.place_ids.length === 5 ? 2300 : body.place_ids.length * 200
    return { preview: { day_date: body.day_date, items: body.place_ids.map((id, index) => ({ place_id: id, latitude: places.find(place => place.id === id)!.latitude, longitude: places.find(place => place.id === id)!.longitude, duration_minutes: 60, start_time: `${String(8 + index).padStart(2, '0')}:00` })), route: { distanceMeters, durationSeconds: body.place_ids.length * 120 }, route_unavailable: false, schedule_review: { status: 'feasible', note: 'Fits.' } } } as never
  })
  const twoDayTrip = { ...trip, days: dates.map((date, index) => ({ date, day_number: index + 1 })) }
  const result = await buildAutomaticTripPlan({} as Session, twoDayTrip, ['sights'], 'relaxed', [], [], undefined, [], {}, 2.5)
  expect(result.plans.map(plan => plan.items.length)).toEqual([5, 6])
  expect(result.plans[0].route?.distanceMeters).toBe(2300)
  expect(result.places.map(place => place.id).sort()).toEqual(places.map(place => place.id).sort())
  expect(result.balance_notice).toMatch(/rechecked their visit times and walking routes/)
  expect(calls).toHaveLength(4)
  expect(JSON.parse(String(request.mock.calls[0][2]?.body))).toMatchObject({ pace: 'relaxed', max_walking_km: 2.5 })
  expect(calls.every(call => call.constraints.pace === 'relaxed' && call.constraints.maxWalkingKm === 2.5)).toBe(true)
  expect(calls.slice(2).every(call => !call.allow_fewer && !call.allow_walking_review)).toBe(true)
})

it('leaves fixed visits on their day and explains why an uneven plan remains', async () => {
  request.mockReset()
  const dates = ['2028-10-02', '2028-10-03']
  const places = Array.from({ length: 11 }, (_, index) => ({ id: `p${index + 1}`, name: `Place ${index + 1}`, category: 'tourism.sights', latitude: 45.46, longitude: 9.19 }))
  request.mockImplementation(async (_session, path, options) => {
    if (path.endsWith('/select-places')) return { days: [{ date: dates[0], place_ids: places.slice(0, 3).map(place => place.id) }, { date: dates[1], place_ids: places.slice(3).map(place => place.id) }], places } as never
    const body = JSON.parse(String(options?.body)) as { day_date: string; place_ids: string[] }
    return { preview: { day_date: body.day_date, items: body.place_ids.map(id => ({ place_id: id, latitude: 45.46, longitude: 9.19, duration_minutes: 60, is_fixed: id.startsWith('p') && Number(id.slice(1)) > 3 })), route: { distanceMeters: 500, durationSeconds: 300 }, route_unavailable: false, schedule_review: { status: 'feasible', note: 'Fits.' } } } as never
  })
  const fixed = places.slice(3).map((place, index) => ({ day_date: dates[1], place_id: place.id, start_time: `${String(8 + index).padStart(2, '0')}:00`, duration_minutes: 30 }))
  const result = await buildAutomaticTripPlan({} as Session, { ...trip, days: dates.map((date, index) => ({ date, day_number: index + 1 })) }, ['sights'], 'relaxed', fixed, [], undefined, [], {}, 2.5)
  expect(result.plans.map(plan => plan.items.length)).toEqual([3, 8])
  expect(result.balance_notice).toMatch(/no flexible non-meal stops/)
  expect(request).toHaveBeenCalledTimes(3)
})

it('keeps the original days when a balanced transfer would exceed the walking limit', async () => {
  request.mockReset()
  const dates = ['2028-10-02', '2028-10-03']
  const places = Array.from({ length: 11 }, (_, index) => ({ id: `p${index + 1}`, name: `Sight ${index + 1}`, category: 'tourism.sights', latitude: 45.46, longitude: 9.19 }))
  request.mockImplementation(async (_session, path, options) => {
    if (path.endsWith('/select-places')) return { days: [{ date: dates[0], place_ids: places.slice(0, 3).map(place => place.id) }, { date: dates[1], place_ids: places.slice(3).map(place => place.id) }], places } as never
    const body = JSON.parse(String(options?.body)) as { day_date: string; place_ids: string[] }
    const distanceMeters = body.day_date === dates[0] && body.place_ids.length > 3 ? 2500 : body.place_ids.length * 200
    return { preview: { day_date: body.day_date, items: body.place_ids.map(id => ({ place_id: id, latitude: 45.46, longitude: 9.19, duration_minutes: 60 })), route: { distanceMeters, durationSeconds: 600 }, route_unavailable: false, schedule_review: { status: 'feasible', note: 'Fits.' } } } as never
  })
  const result = await buildAutomaticTripPlan({} as Session, { ...trip, days: dates.map((date, index) => ({ date, day_number: index + 1 })) }, ['sights'], 'relaxed', [], [], undefined, [], {}, 2)
  expect(result.plans.map(plan => plan.items.length)).toEqual([3, 8])
  expect(result.balance_notice).toMatch(/could not be verified within your visit-time and walking limits/)
  expect(request).toHaveBeenCalledTimes(6)
})

it('tries another nearby pair when the first transfer exceeds the walking limit', async () => {
  request.mockReset()
  const dates = ['2028-10-02', '2028-10-03']
  const places = Array.from({ length: 11 }, (_, index) => ({ id: `p${index + 1}`, name: `Sight ${index + 1}`, category: 'tourism.sights', latitude: 45.46, longitude: 9.19 }))
  request.mockImplementation(async (_session, path, options) => {
    if (path.endsWith('/select-places')) return { days: [{ date: dates[0], place_ids: places.slice(0, 3).map(place => place.id) }, { date: dates[1], place_ids: places.slice(3).map(place => place.id) }], places } as never
    const body = JSON.parse(String(options?.body)) as { day_date: string; place_ids: string[] }
    const distanceMeters = body.day_date === dates[0] && body.place_ids.length > 3 && body.place_ids.includes('p4') ? 2700 : body.day_date === dates[0] && body.place_ids.length === 5 ? 2300 : body.place_ids.length * 200
    return { preview: { day_date: body.day_date, items: body.place_ids.map(id => ({ place_id: id, latitude: 45.46, longitude: 9.19, duration_minutes: 60 })), route: { distanceMeters, durationSeconds: body.place_ids.length * 120 }, route_unavailable: false, schedule_review: { status: 'feasible', note: 'Fits.' } } } as never
  })
  const result = await buildAutomaticTripPlan({} as Session, { ...trip, days: dates.map((date, index) => ({ date, day_number: index + 1 })) }, ['sights'], 'relaxed', [], [], undefined, [], {}, 2.5)
  expect(result.plans.map(plan => plan.items.length)).toEqual([5, 6])
  expect(result.plans[0].items.map(item => item.place_id)).toEqual(['p1', 'p2', 'p3', 'p5', 'p6'])
  expect(result.balance_notice).toMatch(/rechecked/)
})

it('returns a helpful empty discovery result without attempting a day schedule', async () => {
  request.mockClear()
  request.mockResolvedValueOnce({ days: [], places: [], availability_notice: 'No verified places nearby. Try another area.' })
  const result = await buildAutomaticTripPlan({} as Session, trip, ['surprise me'], 'balanced')
  expect(result.plans).toEqual([])
  expect(result.availability_notice).toContain('another area')
  expect(request).toHaveBeenCalledTimes(1)
})
it('schedules a single verified sparse place and carries the partial-availability explanation', async () => {
  request.mockClear()
  request.mockResolvedValueOnce({ days: [{ date: trip.days[0].date, place_ids: ['one'] }], places: [{ id: 'one', name: 'Verified beach' }], availability_notice: 'Only one verified place; remaining dates have no stops.' })
    .mockResolvedValueOnce({ preview: { day_date: trip.days[0].date, items: [{ place_id: 'one' }] } })
  const result = await buildAutomaticTripPlan({} as Session, trip, ['surprise me'], 'balanced')
  expect(result.places.map(place => place.id)).toEqual(['one'])
  expect(result.plans).toHaveLength(1)
  expect(result.availability_notice).toContain('Only one')
})
