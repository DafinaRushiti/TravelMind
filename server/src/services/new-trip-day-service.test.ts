import { explainDayChange, explicitJourneyTimeBudget, fallbackNewTripDay, fitRemainingVisitTimes, generateNewTripDay, interpretJourneyTimeBudget, nearDestination, resolveRequestedVisitTimes, validateNewTripDay, type PlanningConstraints } from './new-trip-day-service'
import * as provider from './ai-provider-request'
import { recoverDefaultNewTripDay } from './new-trip-day-service'

it('never turns untimed surprise-me meal defaults into invented fixed times', async () => {
  const mock = jest.spyOn(provider, 'fetchAiProvider')
  try {
    expect(await resolveRequestedVisitTimes('Surprise me. Breakfast at Cafe Sol near the start of the day; dinner at La Mesa near the end; coffee at Cafe Luna.', places)).toEqual([])
    expect(await resolveRequestedVisitTimes('exploring local beaches, enjoying nightlife, tasting local cuisine, visiting historical sites Breakfast at La bufalina near the start of the day; dinner at Simbiosis near the end; coffee at Bocateria.', places)).toEqual([])
    expect(mock).not.toHaveBeenCalled()
  } finally { mock.mockRestore() }
})

it.each(['Coffee at three', 'Kaffee um drei', 'Kafe në orën tre'])('still interprets a written user clock preference: %s', async preferences => {
  const choices = [{ ...places[0], category: 'catering.cafe' }]
  const mock = jest.spyOn(provider, 'fetchAiProvider').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: '{"requestedTimes":[{"placeId":"p1","role":"coffee","time":"15:00"}]}' } }] }) } as Response)
  try { expect(await resolveRequestedVisitTimes(preferences, choices)).toEqual([{ placeId: choices[0].id, startTime: '15:00', durationMinutes: 30 }]) }
  finally { mock.mockRestore() }
})

it('recovers a dense default day without changing a reserved coffee time or substituting places', () => {
  const options = Array.from({ length: 8 }, (_, index) => ({ ...places[0], id: `default-${index}` }))
  const constraints: PlanningConstraints = { pace: 'balanced', startTime: '08:00', endTime: '20:00', foodStop: false, maxWalkingKm: null, maxLegMeters: null }
  const fixed = [{ placeId: options[3].id, startTime: '15:00', durationMinutes: 30 }]
  const recovered = recoverDefaultNewTripDay(options, constraints, fixed)
  expect(recovered).toHaveLength(8)
  expect(recovered.find(item => item.placeId === options[3].id)).toMatchObject(fixed[0])
  expect(() => validateNewTripDay({ items: recovered.map(({ placeId, startTime, durationMinutes }) => ({ placeId, startTime, durationMinutes })) }, options, constraints, false, fixed)).not.toThrow()
})

it('does not make an impossible reserved visit fit by moving or shortening it', () => {
  const constraints: PlanningConstraints = { pace: 'balanced', startTime: '08:00', endTime: '09:00', foodStop: false, maxWalkingKm: null, maxLegMeters: null }
  expect(() => recoverDefaultNewTripDay(places, constraints, [{ placeId: 'geo-1', startTime: '09:00', durationMinutes: 60 }])).toThrow('INVALID_OUTPUT')
})

const places = [
  { id: 'geo-1', name: 'Museum', address: null, latitude: 41.39, longitude: 2.17 },
  { id: 'geo-2', name: 'Park', address: null, latitude: 41.4, longitude: 2.18 },
]

it('keeps a requested 3 pm coffee time in recovery while leaving untimed preferences flexible', async () => {
  const choices = [...places, { ...places[0], id: 'coffee', name: 'Cafe', category: 'catering.cafe' }]
  const mock = jest.spyOn(provider, 'fetchAiProvider').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ requestedTimes: [{ placeId: 'p3', role: 'coffee', time: '15:00' }] }) } }] }) } as Response)
  try {
    const timing = await resolveRequestedVisitTimes('Two sights and coffee at 3 pm', choices)
    const recovered = fallbackNewTripDay(choices, undefined, timing)
    expect(recovered.find(item => item.placeId === 'coffee')).toMatchObject({ startTime: '15:00', durationMinutes: 30 })
    expect(timing).toHaveLength(1)
    mock.mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: '{"requestedTimes":[]}' } }] }) } as Response)
    expect(await resolveRequestedVisitTimes('A relaxed day of art', choices)).toEqual([])
  } finally { mock.mockRestore() }
})

it.each([
  [{ placeId: 'invented', role: 'visit', time: '15:00' }],
  [{ placeId: 'p1', role: 'coffee', time: '15:00' }],
  [{ placeId: 'p1', role: 'visit', time: '25:00' }],
  [{ placeId: 'p1', role: 'visit', time: '10:00' }, { placeId: 'p1', role: 'visit', time: '15:00' }],
])('rejects invalid preferred-time mappings rather than falling back without their times: %j', async (...entries) => {
  const mock = jest.spyOn(provider, 'fetchAiProvider').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ requestedTimes: entries }) } }] }) } as Response)
  try { await expect(resolveRequestedVisitTimes('Visit at 3 pm', places)).rejects.toMatchObject({ code: 'INVALID_OUTPUT' }) }
  finally { mock.mockRestore() }
})

it('does not start another model request when preferences are empty', async () => {
  const mock = jest.spyOn(provider, 'fetchAiProvider')
  try { expect(await resolveRequestedVisitTimes('', places)).toEqual([]); expect(mock).not.toHaveBeenCalled() }
  finally { mock.mockRestore() }
})

it('repairs omitted explicit meal and coffee times instead of accepting an incomplete valid mapping', async () => {
  const choices = [
    { ...places[0], category: 'catering.restaurant' },
    { ...places[1], category: 'catering.restaurant' },
    { ...places[0], id: 'coffee', category: 'catering.cafe' },
  ]
  const meal = [{ placeId: 'p1', role: 'breakfast', time: '09:00' }, { placeId: 'p2', role: 'dinner', time: '19:00' }]
  const response = (requestedTimes: unknown) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ requestedTimes }) } }] }) }) as Response
  const mock = jest.spyOn(provider, 'fetchAiProvider').mockResolvedValueOnce(response(meal)).mockResolvedValueOnce(response([...meal, { placeId: 'p3', role: 'coffee', time: '15:00' }]))
  try {
    const pins = await resolveRequestedVisitTimes('Breakfast at 09:00, coffee at 3 pm and dinner at 19:00', choices)
    expect(pins.find(pin => pin.placeId === 'coffee')?.startTime).toBe('15:00')
    expect(pins).toHaveLength(3)
    expect(mock).toHaveBeenCalledTimes(2)
    mock.mockResolvedValue(response(meal))
    await expect(resolveRequestedVisitTimes('Coffee at 3 pm', choices)).rejects.toMatchObject({ code: 'INVALID_OUTPUT' })
  } finally { mock.mockRestore() }
})

it('accepts an untimed model sight alongside explicit meal times without reserving a made-up sight time', async () => {
  const choices = [{ ...places[0], category: 'catering.restaurant' }, places[1], { ...places[0], id: 'dinner', category: 'catering.restaurant' }]
  const mock = jest.spyOn(provider, 'fetchAiProvider').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ requestedTimes: [{ placeId: 'p1', role: 'breakfast', time: '08:30' }, { placeId: 'p2', role: 'visit', time: '' }, { placeId: 'p3', role: 'dinner', time: '18:00' }] }) } }] }) } as Response)
  try {
    expect((await resolveRequestedVisitTimes('Breakfast 08:30, one sight, dinner 18:00', choices)).map(pin => pin.startTime)).toEqual(['08:30', '18:00'])
  } finally { mock.mockRestore() }
})

it('fits estimated flexible durations into the budget without moving a fixed booking', () => {
  const items = validateNewTripDay({ items: [{ placeId: 'geo-1', startTime: '16:00', durationMinutes: 60 }, { placeId: 'geo-2', startTime: '17:30', durationMinutes: 60 }] }, places)
  expect(fitRemainingVisitTimes(items, '15:40', 60, [])).toEqual([expect.objectContaining({ placeId: 'geo-1', startTime: '16:00', durationMinutes: 40 })])
  const fixed = [{ placeId: 'geo-2', startTime: '17:30', durationMinutes: 60 }]
  expect(fitRemainingVisitTimes(items, '15:40', 60, fixed)[1]).toEqual(items[1])
})

it('fits an AI draft with adjacent visits before enforcing final walking buffers', async () => {
  const oldKey = process.env.OPENROUTER_API_KEY
  const oldModel = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_API_KEY = 'test-key'; process.env.OPENROUTER_MODEL = 'test-model'
  const providerCall = jest.spyOn(provider, 'fetchAiProvider').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ items: [{ placeId: 'p1', startTime: '16:00', durationMinutes: 60 }, { placeId: 'p2', startTime: '17:00', durationMinutes: 60 }] }) } }] }) } as Response)
  try {
    const result = await generateNewTripDay('2026-09-27', 'Barcelona', '', places, undefined, { pace: 'full', foodStop: false, startTime: '08:00', endTime: '20:00', maxWalkingKm: null, maxLegMeters: null }, { request: 'We have an hour left', items: [], journey: { localTime: '15:40', completedPlaceIds: [], remainingMinutes: 60 } })
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ placeId: 'geo-1', startTime: '16:00', durationMinutes: 40 })
    expect(result.remainingMinutes).toBe(60)
  } finally {
    providerCall.mockRestore()
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = oldKey
    if (oldModel === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = oldModel
  }
})

it.each([['We have an hour left', 60], ['Only half an hour remaining', 30], ['We have 1.5 hours', 90], ['I have two hours and 15 minutes left', 135], ['Just 45 mins to explore', 45], ['We have an hour left; shorten the museum to 30 minutes', 60], ["I'm tired; shorten the gallery to 30 minutes", null]])('normalizes an explicit remaining budget: %s', (message, expected) => {
  expect(explicitJourneyTimeBudget(message)).toBe(expected)
})

it('validates AI interpretation for a less explicit budget', async () => {
  const providerCall = jest.spyOn(provider, 'fetchAiProvider')
  try {
    for (const [message, value] of [['The remaining time is sixty minutes', 60], ['We have no time restriction', null]] as const) {
      providerCall.mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ availableMinutes: value }) } }] }) } as Response)
      expect(await interpretJourneyTimeBudget(message)).toBe(value)
    }
    providerCall.mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: '{"availableMinutes":-1}' } }] }) } as Response)
    await expect(interpretJourneyTimeBudget('The remaining time is invalid')).rejects.toThrow('INVALID_OUTPUT')
  } finally { providerCall.mockRestore() }
})

it('rejects recreated history sharing an unfinished ID and repairs to one remaining visit', async () => {
  const oldKey = process.env.OPENROUTER_API_KEY, oldModel = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_API_KEY = 'test-key'; process.env.OPENROUTER_MODEL = 'test-model'
  const reply = (items: unknown) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ items }) } }] }) }) as Response
  const request = jest.spyOn(provider, 'fetchAiProvider')
    .mockResolvedValueOnce(reply([{ placeId: 'p1', startTime: '09:00', durationMinutes: 60 }, { placeId: 'p1', startTime: '16:10', durationMinutes: 20 }]))
    .mockResolvedValueOnce(reply([{ placeId: 'p1', startTime: '16:10', durationMinutes: 20 }]))
  try {
    const result = await generateNewTripDay('2030-05-01', 'Milan', '', [places[0]], undefined, undefined, { request: 'I am tired. Shorten this visit to 20 minutes. Keep my visited stop unchanged.', items: [{ placeId: places[0].id, startTime: '09:00', durationMinutes: 60 }], journey: { localTime: '16:00', currentPlaceId: places[0].id, completedPlaceIds: [], remainingMinutes: null } })
    expect(result).toHaveLength(1)
    expect(result[0]).toMatchObject({ placeId: places[0].id, startTime: '16:10', durationMinutes: 20 })
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    request.mockRestore()
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = oldKey
    if (oldModel === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = oldModel
  }
})

it('repairs a remaining-time plan while keeping completed history outside the budget', async () => {
  const oldKey = process.env.OPENROUTER_API_KEY
  const oldModel = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  const history = { placeId: 'p1', startTime: '09:00', durationMinutes: 60 }
  const request = jest.spyOn(provider, 'fetchAiProvider')
    .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ remainingMinutes: 60, items: [history, { placeId: 'p2', startTime: '17:00', durationMinutes: 60 }] }) } }] }) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ remainingMinutes: 60, items: [history, { placeId: 'p2', startTime: '16:10', durationMinutes: 30 }] }) } }] }) } as Response)
  try {
    const result = await generateNewTripDay('2026-09-27', 'Barcelona', '', places, undefined, undefined, { request: 'We have one hour left', items: [], journey: { localTime: '16:00', currentPlaceId: 'geo-2', completedPlaceIds: ['geo-1'], remainingMinutes: 60 } }, [{ placeId: 'geo-1', startTime: '09:00', durationMinutes: 60 }])
    expect(result.remainingMinutes).toBe(60)
    expect(result[0].startTime).toBe('09:00')
    expect(result[1].startTime).toBe('16:10')
    expect(request).toHaveBeenCalledTimes(2)
  } finally {
    request.mockRestore()
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = oldKey
    if (oldModel === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = oldModel
  }
})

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

it('tells the model the exact relaxed-pace gap when repairing a short-gap schedule', async () => {
  const previousKey = process.env.OPENROUTER_API_KEY
  const previousModel = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  const first = { items: [{ placeId: 'p1', startTime: '08:00', durationMinutes: 60 }, { placeId: 'p2', startTime: '09:10', durationMinutes: 60 }] }
  const repaired = { items: [{ placeId: 'p1', startTime: '08:00', durationMinutes: 60 }, { placeId: 'p2', startTime: '09:30', durationMinutes: 60 }] }
  const request = jest.spyOn(provider, 'fetchAiProvider')
    .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(first) } }] }) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(repaired) } }] }) } as Response)
  try {
    const constraints: PlanningConstraints = { pace: 'relaxed', startTime: '08:00', endTime: '20:00', foodStop: false, maxWalkingKm: null, maxLegMeters: null }
    const result = await generateNewTripDay('2026-10-03', 'Tokyo', 'Shopping', places, undefined, constraints)
    expect(result[1].startTime).toBe('09:30')
    const firstBody = JSON.parse(String(request.mock.calls[0][0].body)) as { messages: { content: string }[] }
    const repairBody = JSON.parse(String(request.mock.calls[1][0].body)) as { messages: { content: string }[] }
    expect(firstBody.messages[0].content).toMatch(/30 minutes between visits/)
    expect(repairBody.messages.at(-1)?.content).toMatch(/30 minutes between visits/)
  } finally {
    request.mockRestore()
    if (previousKey === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = previousKey
    if (previousModel === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = previousModel
  }
})

it('gives the AI the exact offending visits and earliest valid time when a relaxed gap is too short', async () => {
  const previousKey = process.env.OPENROUTER_API_KEY
  const previousModel = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  const returned = { items: [{ placeId: 'p1', startTime: '08:00', durationMinutes: 90 }, { placeId: 'p2', startTime: '09:30', durationMinutes: 60 }] }
  const repaired = { items: [{ placeId: 'p1', startTime: '08:00', durationMinutes: 90 }, { placeId: 'p2', startTime: '10:00', durationMinutes: 60 }] }
  const request = jest.spyOn(provider, 'fetchAiProvider')
    .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(returned) } }] }) } as Response)
    .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(repaired) } }] }) } as Response)
  try {
    const constraints: PlanningConstraints = { pace: 'relaxed', startTime: '08:00', endTime: '20:00', foodStop: false, maxWalkingKm: null, maxLegMeters: null }
    const result = await generateNewTripDay('2026-10-03', 'Tokyo', 'Shopping', places, undefined, constraints)
    expect(result.map(item => item.startTime)).toEqual(['08:00', '10:00'])
    expect(request).toHaveBeenCalledTimes(2)
    const repairBody = JSON.parse(String(request.mock.calls[1][0].body)) as { messages: { content: string }[] }
    expect(repairBody.messages.at(-1)?.content).toMatch(/p1 ends at 09:30.*p2 starts at 09:30.*at or after 10:00/)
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
  expect(validateNewTripDay({ items }, five, { ...constraints, pace: 'active' }, true)).toHaveLength(5)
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
  expect(result[1].startTime).toBe('09:45')
  expect(() => fallbackNewTripDay(places, { ...constraints, endTime: '09:00' })).toThrow()
  const fixed = fallbackNewTripDay(places, constraints, [{ placeId: 'geo-1', startTime: '09:00', durationMinutes: 60 }])
  expect(fixed.find(item => item.placeId === 'geo-1')).toMatchObject({ startTime: '09:00', durationMinutes: 60 })
  expect(() => fallbackNewTripDay(places, { ...constraints, endTime: '09:00' }, [{ placeId: 'geo-1', startTime: '09:00', durationMinutes: 60 }])).toThrow()
})

it('keeps fixed and untimed stops in input order when recovering an active journey', () => {
 const options=Array.from({length:4},(_,index)=>({...places[0],id:`ordered-${index}`}))
 const fixed=[{placeId:options[0].id,startTime:'08:00',durationMinutes:60},{placeId:options[1].id,startTime:'11:15',durationMinutes:60}]
 const constraints={pace:'full' as const,foodStop:false,maxWalkingKm:null,maxLegMeters:null,startTime:'06:00',endTime:'23:00'}
 const result=fallbackNewTripDay(options,constraints,fixed,60,{preserveOrder:true})
 expect(result.map(stop=>stop.placeId)).toEqual(options.map(place=>place.id))
 expect(result.map(stop=>stop.startTime)).toEqual(['08:00','11:15','12:15','13:15'])
 expect(()=>fallbackNewTripDay(options,constraints,[...fixed,{placeId:options[3].id,startTime:'08:30',durationMinutes:45}],60,{preserveOrder:true})).toThrow('INVALID_OUTPUT')
})
