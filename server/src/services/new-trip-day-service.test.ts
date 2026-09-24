import { explainDayChange, nearDestination, validateNewTripDay, type PlanningConstraints } from './new-trip-day-service'

const places = [
  { id: 'geo-1', name: 'Museum', address: null, latitude: 41.39, longitude: 2.17 },
  { id: 'geo-2', name: 'Park', address: null, latitude: 41.4, longitude: 2.18 },
]

it('accepts only the exact selected real place IDs in nonoverlapping order', () => {
  expect(validateNewTripDay({ items: [
    { placeId: 'geo-1', startTime: '09:00', durationMinutes: 60 },
    { placeId: 'geo-2', startTime: '10:30', durationMinutes: 45 },
  ] }, places)).toEqual(expect.arrayContaining([expect.objectContaining({ place: places[0] })]))
  expect(() => validateNewTripDay({ items: [{ placeId: 'invented', startTime: '09:00', durationMinutes: 60 }] }, places)).toThrow()
  expect(() => validateNewTripDay({ items: [
    { placeId: 'geo-1', startTime: '09:00', durationMinutes: 60 },
    { placeId: 'geo-2', startTime: '09:30', durationMinutes: 60 },
  ] }, places)).toThrow()
})

it('rejects places far outside the selected destination', () => {
  expect(nearDestination(places[0], { latitude: 41.39, longitude: 2.17 })).toBe(true)
  expect(nearDestination({ ...places[0], latitude: 48.86, longitude: 2.35 }, { latitude: 41.39, longitude: 2.17 })).toBe(false)
})

it('enforces the time window, pace and a verified food stop', () => {
  const constraints: PlanningConstraints = { pace: 'relaxed', startTime: '09:00', endTime: '17:00', foodStop: true, maxWalkingKm: 3, maxLegMeters: 1000 }
  const food = { ...places[1], category: 'catering.restaurant' }
  const valid = { items: [{ placeId: 'geo-1', startTime: '09:30', durationMinutes: 60 }, { placeId: 'geo-2', startTime: '11:00', durationMinutes: 60 }] }
  expect(validateNewTripDay(valid, [places[0], food], constraints)).toHaveLength(2)
  expect(() => validateNewTripDay(valid, places, constraints)).toThrow()
  expect(() => validateNewTripDay({ items: [valid.items[0], { ...valid.items[1], startTime: '10:40' }] }, [places[0], food], constraints)).toThrow()
  expect(() => validateNewTripDay({ items: [valid.items[0], { ...valid.items[1], startTime: '17:00' }] }, [places[0], food], constraints)).toThrow()
})

it('allows a revision to remove a stop and explains schedule changes', () => {
  const before = [{ placeId: 'geo-1', startTime: '09:00', durationMinutes: 60 }, { placeId: 'geo-2', startTime: '11:00', durationMinutes: 60 }]
  const after = validateNewTripDay({ items: [{ placeId: 'geo-2', startTime: '14:00', durationMinutes: 90 }] }, places, undefined, true)
  expect(after).toHaveLength(1)
  expect(explainDayChange(before, after)).toEqual(expect.arrayContaining([expect.stringContaining('14:00')]))
  expect(explainDayChange([{ ...before[0], name: 'Museum' }, before[1]], after)).toContain('Removed Museum.')
  expect(() => validateNewTripDay({ items: [{ placeId: 'invented', startTime: '14:00', durationMinutes: 90 }] }, places, undefined, true)).toThrow()
})

it('preserves the exact time and duration of user-reported fixed stops', () => {
  const fixed = [{ placeId: 'geo-1', startTime: '10:00', durationMinutes: 90 }]
  expect(validateNewTripDay({ items: [{ placeId: 'geo-1', startTime: '10:00', durationMinutes: 90 }] }, places, undefined, true, fixed)).toHaveLength(1)
  expect(() => validateNewTripDay({ items: [{ placeId: 'geo-1', startTime: '10:30', durationMinutes: 90 }] }, places, undefined, true, fixed)).toThrow()
  expect(() => validateNewTripDay({ items: [{ placeId: 'geo-2', startTime: '10:00', durationMinutes: 90 }] }, places, undefined, true, fixed)).toThrow()
})
