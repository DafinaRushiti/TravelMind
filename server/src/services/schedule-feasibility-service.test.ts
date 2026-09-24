import { reviewWalkingSchedule } from './schedule-feasibility-service'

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
