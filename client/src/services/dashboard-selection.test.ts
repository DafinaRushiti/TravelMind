import { chooseDashboardTrip, destinationDate, tripPresentation } from './dashboard-selection'
import type { Trip } from './trips'

const trip = (id: string, fields: Partial<Trip> = {}): Trip => ({
  id, title: id, destination_name: 'Barcelona', destination_country: 'Spain', destination_timezone: 'Europe/Madrid',
  start_date: '2026-09-24', end_date: '2026-09-26', status: 'draft', revision: 0, ...fields,
})

it('uses the destination local date at a timezone boundary', () => {
  const instant = new Date('2026-09-23T22:30:00Z')
  expect(destinationDate('Europe/Madrid', instant)).toBe('2026-09-24')
  expect(destinationDate('America/Los_Angeles', instant)).toBe('2026-09-23')
  expect(tripPresentation(trip('madrid'), instant)).toBe('today')
})

it('prefers current, then earliest future, then draft; completed trips are excluded', () => {
  const instant = new Date('2026-09-24T12:00:00Z')
  const trips = [
    trip('completed', { status: 'completed' }),
    trip('future', { start_date: '2026-10-01', end_date: '2026-10-03' }),
    trip('current', { status: 'draft' }),
  ]
  expect(chooseDashboardTrip(trips, instant)?.id).toBe('current')
  expect(chooseDashboardTrip(trips.filter(value => value.id !== 'current'), instant)?.id).toBe('future')
  expect(chooseDashboardTrip([trip('old', { start_date: '2026-09-01', end_date: '2026-09-02' })], instant)?.id).toBe('old')
  expect(chooseDashboardTrip([trips[0]], instant)).toBeNull()
})

it('uses a stable choice for overlapping trips regardless of manual status', () => {
  const instant = new Date('2026-09-24T12:00:00Z')
  expect(chooseDashboardTrip([
    trip('b', { status: 'active' }), trip('a', { status: 'upcoming' }),
  ], instant)?.id).toBe('a')
})
