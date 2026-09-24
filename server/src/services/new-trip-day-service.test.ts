import { nearDestination, validateNewTripDay } from './new-trip-day-service'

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
