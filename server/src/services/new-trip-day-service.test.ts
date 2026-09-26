import { explainDayChange, fallbackNewTripDay, generateNewTripDay, nearDestination, validateNewTripDay, type PlanningConstraints } from './new-trip-day-service'
import * as provider from './ai-provider-request'

const places = [
  { id: 'geo-1', name: 'Museum', address: null, latitude: 41.39, longitude: 2.17 },
  { id: 'geo-2', name: 'Park', address: null, latitude: 41.4, longitude: 2.18 },
]

it('repairs invalid scheduling output once and maps short references to verified places', async () => {
  const previousKey = process.env.OPENROUTER_API_KEY
  const previousModel = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  const request = jest.spyOn(provider, 'fetchAiProvider')
    .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: '{"items":[]}' } }] }) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ items: [{ placeId: 'p1', startTime: '09:00', durationMinutes: 60 }, { placeId: 'p2', startTime: '11:00', durationMinutes: 60 }] }) } }] }) } as Response)
  try {
    const result = await generateNewTripDay('2028-10-02', 'Barcelona', 'Art', places)
    expect(result.map(item => item.placeId)).toEqual(['geo-1', 'geo-2'])
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    request.mockRestore()
    if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = previousKey
    if (previousModel === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = previousModel
  }
})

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

it('accepts five verified stops for a full saved day and requires unscheduled additions', () => {
  const five = Array.from({ length: 5 }, (_, index) => ({ ...places[0], id: `geo-${index + 1}`, name: `Stop ${index + 1}` }))
  const items = five.map((place, index) => ({ placeId: place.id, startTime: `${String(8 + index * 2).padStart(2, '0')}:00`, durationMinutes: 60 }))
  const constraints: PlanningConstraints = { pace: 'full', startTime: '08:00', endTime: '20:00', foodStop: false, maxWalkingKm: null, maxLegMeters: null }
  expect(validateNewTripDay({ items }, five, constraints, true, [], ['geo-5'])).toHaveLength(5)
  expect(() => validateNewTripDay({ items: items.slice(0, 4) }, five, constraints, true, [], ['geo-5'])).toThrow()
  expect(() => validateNewTripDay({ items }, five, { ...constraints, pace: 'active' }, true)).toThrow()
})

it('preserves the exact time and duration of user-reported fixed stops', () => {
  const fixed = [{ placeId: 'geo-1', startTime: '10:00', durationMinutes: 90 }]
  expect(validateNewTripDay({ items: [{ placeId: 'geo-1', startTime: '10:00', durationMinutes: 90 }] }, places, undefined, true, fixed)).toHaveLength(1)
  expect(() => validateNewTripDay({ items: [{ placeId: 'geo-1', startTime: '10:30', durationMinutes: 90 }] }, places, undefined, true, fixed)).toThrow()
  expect(() => validateNewTripDay({ items: [{ placeId: 'geo-2', startTime: '10:00', durationMinutes: 90 }] }, places, undefined, true, fixed)).toThrow()
})

it('recovers from invalid AI timing with a reviewable schedule for verified places', () => {
  const constraints: PlanningConstraints = { pace: 'balanced', startTime: '08:00', endTime: '20:00', foodStop: false, maxWalkingKm: null, maxLegMeters: null }
  const result = fallbackNewTripDay(places, constraints)
  expect(result.map(item => item.placeId)).toEqual(['geo-1', 'geo-2'])
  expect(result[0].startTime).toBe('08:00')
  expect(result[1].startTime).toBe('11:00')
  expect(() => fallbackNewTripDay(places, { ...constraints, endTime: '09:00' })).toThrow()
  const fixed = fallbackNewTripDay(places, constraints, [{ placeId: 'geo-1', startTime: '09:00', durationMinutes: 60 }])
  expect(fixed.find(item => item.placeId === 'geo-1')).toMatchObject({ startTime: '09:00', durationMinutes: 60 })
  expect(() => fallbackNewTripDay(places, { ...constraints, endTime: '09:00' }, [{ placeId: 'geo-1', startTime: '09:00', durationMinutes: 60 }])).toThrow()
})
