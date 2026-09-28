import { fitWalkingBetweenVisits, reviewWalkingSchedule } from './schedule-feasibility-service'

it.each([
  [0, '10:00'], [1, '10:01'], [59, '10:01'], [60, '10:01'], [61, '10:02'], [359, '10:06'],
])('allows %i seconds of walking, rounding up to arrival at %s', (durationSeconds, expected) => {
  const input = [{ placeId: 'breakfast', startTime: '09:00', durationMinutes: 60 }, { placeId: 'sight', startTime: '10:00', durationMinutes: 45 }]
  const original = structuredClone(input)
  const result = fitWalkingBetweenVisits(input, { legs: [{ distanceMeters: 100, durationSeconds }] }, '20:00', new Set())
  expect(result?.[1].startTime).toBe(expected)
  expect(input).toEqual(original)
})

it('retains a requested afternoon coffee time when travel arrives earlier', () => {
  expect(fitWalkingBetweenVisits([{ placeId: 'sight', startTime: '13:00', durationMinutes: 45 }, { placeId: 'coffee', startTime: '15:00', durationMinutes: 30 }], { legs: [{ distanceMeters: 500, durationSeconds: 600 }] }, '20:00', new Set(['coffee']))?.[1].startTime).toBe('15:00')
})

it.each([{ legs: [] }, { legs: [{ distanceMeters: 100, durationSeconds: 60 }, { distanceMeters: 100, durationSeconds: 60 }] }])('does not fit a schedule when route legs are missing or excessive: %j', ({ legs }) => {
  expect(fitWalkingBetweenVisits([{ placeId: 'a', startTime: '09:00', durationMinutes: 60 }, { placeId: 'b', startTime: '11:00', durationMinutes: 30 }], { legs }, '20:00', new Set())).toBeNull()
})

it('uses the between-stop leg rather than the hotel departure leg to schedule the next stop', () => {
  const input = [{ placeId: 'a', startTime: '09:00', durationMinutes: 60 }, { placeId: 'b', startTime: '10:00', durationMinutes: 30 }]
  const result = fitWalkingBetweenVisits(input, { legs: [{ distanceMeters: 3000, durationSeconds: 1800 }, { distanceMeters: 500, durationSeconds: 300 }] }, '20:00', new Set(), true)
  expect(result?.[1].startTime).toBe('10:05')
})

it('does not declare a return walk crossing midnight feasible', () => {
  const review = reviewWalkingSchedule([{ name: 'Dinner', startTime: '23:00', durationMinutes: 45 }], { distanceMeters: 1000, durationSeconds: 2400, legs: [{ distanceMeters: 500, durationSeconds: 300 }, { distanceMeters: 500, durationSeconds: 2100 }] }, 'Hotel', true)
  expect(review.status).toBe('conflict')
  expect(review.conflicts.join(' ')).toContain('next day')
})

it('moves flexible visits after real walking legs without moving a fixed booking', () => {
  const stops = [{ placeId: 'a', startTime: '09:00', durationMinutes: 60 }, { placeId: 'b', startTime: '10:00', durationMinutes: 60 }, { placeId: 'c', startTime: '12:00', durationMinutes: 60 }]
  const route = { legs: [{ distanceMeters: 400, durationSeconds: 360 }, { distanceMeters: 500, durationSeconds: 420 }] }
  expect(fitWalkingBetweenVisits(stops, route, '20:00', new Set(['c']))).toEqual([{ ...stops[0] }, { ...stops[1], startTime: '10:06' }, { ...stops[2] }])
  expect(fitWalkingBetweenVisits(stops, route, '20:00', new Set(['b']))).toBeNull()
  expect(fitWalkingBetweenVisits(stops, route, '11:00', new Set())).toBeNull()
})

it('reviews the initial and optional return legs without treating them as between-visit gaps', () => {
  const stops = [{ name: 'Museum', startTime: '09:00', durationMinutes: 60 }, { name: 'Cafe', startTime: '10:30', durationMinutes: 30 }]
  const route = { distanceMeters: 2000, durationSeconds: 1800, legs: [{ distanceMeters: 500, durationSeconds: 600 }, { distanceMeters: 1000, durationSeconds: 900 }, { distanceMeters: 500, durationSeconds: 300 }] }
  const review = reviewWalkingSchedule(stops, route, 'Hotel', true)
  expect(review).toMatchObject({ status: 'feasible', totalWalkingMeters: 2000, totalWalkingMinutes: 30 })
  expect(review.note).toContain('08:50')
  expect(review.note).toContain('11:05')
  expect(reviewWalkingSchedule(stops.slice(0, 1), null, 'Hotel').status).toBe('unverified')
})

it('keeps the return leg in remaining-journey totals without restarting at the hotel', () => {
  const review = reviewWalkingSchedule([{ name: 'Current stop', startTime: '16:00', durationMinutes: 30 }, { name: 'Dinner', startTime: '17:00', durationMinutes: 60 }], { distanceMeters: 1200, durationSeconds: 1200, legs: [{ distanceMeters: 700, durationSeconds: 900 }, { distanceMeters: 500, durationSeconds: 300 }] }, undefined, true, 'Hotel')
  expect(review).toMatchObject({ status: 'feasible', totalWalkingMeters: 1200 })
  expect(review.note).toContain('Return to Hotel around 18:05')
  expect(review.note).not.toContain('Leave Hotel')
})

const stops = [{ name: 'Museum', startTime: '09:00', durationMinutes: 60 }, { name: 'Cafe', startTime: '10:20', durationMinutes: 45 }]
const route = { distanceMeters: 1450, durationSeconds: 1500, legs: [{ distanceMeters: 1450, durationSeconds: 1500 }] }

it('uses Mapbox leg time to identify a schedule conflict', () => {
  expect(reviewWalkingSchedule(stops, route)).toMatchObject({ status: 'conflict', totalWalkingMeters: 1450, conflicts: [expect.stringContaining('25 min walking')] })
  expect(reviewWalkingSchedule([{ ...stops[0], durationMinutes: 50 }, { ...stops[1], startTime: '10:30' }], route)).toMatchObject({ status: 'feasible', conflicts: [] })
})

it('labels missing routing data as unverified', () => {
  expect(reviewWalkingSchedule(stops, null)).toMatchObject({ status: 'unverified', totalWalkingMeters: null })
  expect(reviewWalkingSchedule(stops.slice(0, 1), null)).toMatchObject({ status: 'feasible', totalWalkingMeters: 0 })
})
