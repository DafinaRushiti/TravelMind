import type { AuthContext } from '../middleware/auth'
import * as aiProvider from './ai-provider-request'
import * as toolService from './ai-tool-service'
import * as previewService from './trip-preview-service'
import { resolveRequestedPlaceMix } from './requested-place-mix-service'
jest.mock('./requested-place-mix-service', () => ({ resolveRequestedPlaceMix: jest.fn().mockResolvedValue(null) }))
import { discoveryCategories, recoverSparseSelection, recoverDefaultSelection, selectAutomaticTripPlaces, validateAutomaticSelection } from './automatic-trip-planning-service'

it('recovers a five-day Tokyo selection without substituting extra restaurants for sights', () => {
  const dates = Array.from({ length: 5 }, (_, index) => `2026-10-0${index + 1}`)
  const candidates = [
    ...Array.from({ length: 12 }, (_, index) => ({ ...places[1], id: `restaurant-${index}`, category: 'catering.restaurant.japanese' })),
    ...Array.from({ length: 6 }, (_, index) => ({ ...places[1], id: `cafe-${index}`, category: 'catering.cafe.coffee' })),
    ...Array.from({ length: 10 }, (_, index) => ({ ...places[1], id: `sight-${index}`, category: 'tourism.sights.memorial' })),
  ]
  const result = recoverDefaultSelection(dates, candidates, 8)
  expect(result).toHaveLength(5)
  for (const day of result) {
    expect(day.place_ids).toHaveLength(5)
    expect(day.place_ids.filter(id => id.startsWith('restaurant'))).toHaveLength(2)
    expect(day.place_ids.filter(id => id.startsWith('cafe'))).toHaveLength(1)
    expect(day.place_ids.filter(id => id.startsWith('sight'))).toHaveLength(2)
  }
})

const places = [
  { id: 'mall-1', name: 'Verified mall', latitude: 45.46, longitude: 9.19, category: 'commercial.shopping_mall', address: 'Milan', provider: 'Geoapify' as const, attribution: 'Geoapify' },
  { id: 'sight-1', name: 'Verified sight', latitude: 45.47, longitude: 9.18, category: 'tourism.sights', address: 'Milan', provider: 'Geoapify' as const, attribution: 'Geoapify' },
]

it('rejects a cafe replacing a requested sight even when the exact stop count is correct', () => {
  const options = ['catering.restaurant', 'catering.restaurant', 'catering.cafe', 'catering.cafe', 'tourism.sights'].map((category, index) => ({ ...places[1], id: `mix-${index}`, category }))
  expect(() => validateAutomaticSelection({ days: [{ date: '2028-10-02', place_ids: options.map(p => p.id) }] }, ['2028-10-02'], options, 5, [], [], true, { meals: 2, cafes: 1, sights: 2 })).toThrow('INVALID_OUTPUT')
})

it('validates category quantities on every day and accepts a cafes-only mix', () => {
  const options = ['catering.cafe', 'catering.cafe', 'tourism.sights', 'tourism.sights'].map((category, index) => ({ ...places[1], id: `coffee-${index}`, category }))
  const mix = { meals: 0, cafes: 2, sights: 2 }
  expect(validateAutomaticSelection({ days: [{ date: '2028-10-02', place_ids: options.map(p => p.id) }] }, ['2028-10-02'], options, 4, [], [], true, mix)).toHaveLength(1)
  const second = options.map(p => ({ ...p, id: p.id + '-next', category: 'catering.restaurant' }))
  expect(() => validateAutomaticSelection({ days: [{ date: '2028-10-02', place_ids: options.map(p => p.id) }, { date: '2028-10-03', place_ids: second.map(p => p.id) }] }, ['2028-10-02', '2028-10-03'], [...options, ...second], 4, [], [], true, mix)).toThrow('INVALID_OUTPUT')
})

it('repairs a category-invalid selection rather than accepting its correct total count', async () => {
  const key = process.env.OPENROUTER_API_KEY
  const model = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  const options = ['catering.restaurant', 'catering.restaurant', 'catering.cafe', 'catering.cafe', 'tourism.sights', 'tourism.sights'].map((category, index) => ({ ...places[1], id: `repair-${index}`, category }))
  try {
    jest.mocked(resolveRequestedPlaceMix).mockResolvedValueOnce({ meals: 2, cafes: 1, sights: 2 })
    jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, provider: 'Mapbox', timezone: 'Europe/Rome' }, days: [{ date: '2028-10-02', day_number: 1 }], saved: false })
    jest.spyOn(toolService, 'executeAiTool').mockImplementation(async (_auth, call) => {
      const parsed = toolService.aiToolRequestSchema.parse(call)
      if (parsed.name !== 'discover_destination_places') throw new Error('Wrong tool')
      const category = parsed.arguments.category === 'restaurants' ? 'catering.restaurant' : parsed.arguments.category === 'cafes' ? 'catering.cafe' : 'tourism.sights'
      return { tool: parsed.name, places: options.filter(place => place.category === category), destination: {} } as never
    })
    const response = (ids: string[]) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ days: [{ date: '2028-10-02', place_ids: ids }] }) } }] }) } as Response)
    const provider = jest.spyOn(aiProvider, 'fetchAiProvider').mockResolvedValueOnce(response(['p1', 'p2', 'p3', 'p4', 'p5'])).mockResolvedValueOnce(response(['p1', 'p2', 'p3', 'p5', 'p6']))
    const result = await selectAutomaticTripPlaces({ userId: 'user', db: {} } as AuthContext, { destination_id: 'city-1', destination_name: 'Milan', destination_country: 'Italy', start_date: '2028-10-02', end_date: '2028-10-02', interests: ['one cafe, two sights, breakfast and dinner'], pace: 'balanced', target_stops_per_day: 5 })
    expect(provider).toHaveBeenCalledTimes(2)
    expect(result.places.filter(p => p.category.startsWith('tourism.sights'))).toHaveLength(2)
    expect(result.places.filter(p => p.category.startsWith('catering.cafe'))).toHaveLength(1)
  } finally {
    if (key === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = key
    if (model === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = model
    jest.restoreAllMocks()
  }
})

it.each([
  { label: 'missing day', value: { days: [{ date: '2028-10-02', place_ids: ['mall-1'] }] } },
  { label: 'duplicate day', value: { days: [{ date: '2028-10-02', place_ids: ['mall-1'] }, { date: '2028-10-02', place_ids: ['sight-1'] }] } },
  { label: 'outside trip dates', value: { days: [{ date: '2028-10-01', place_ids: ['mall-1'] }, { date: '2028-10-03', place_ids: ['sight-1'] }] } },
  { label: 'empty selection', value: { days: [{ date: '2028-10-02', place_ids: [] }, { date: '2028-10-03', place_ids: ['sight-1'] }] } },
  { label: 'missing selection field', value: { days: [{ date: '2028-10-02' }, { date: '2028-10-03', place_ids: ['sight-1'] }] } },
  { label: 'non-string provider reference', value: { days: [{ date: '2028-10-02', place_ids: [123] }, { date: '2028-10-03', place_ids: ['sight-1'] }] } },
])('rejects a selection with $label before it becomes a trip proposal', ({ value }) => {
  expect(() => validateAutomaticSelection(value, ['2028-10-02', '2028-10-03'], places, 1)).toThrow('INVALID_OUTPUT')
})

it('orders a valid multi-day result chronologically without moving places to another day', () => {
  expect(validateAutomaticSelection({ days: [{ date: '2028-10-03', place_ids: ['sight-1'] }, { date: '2028-10-02', place_ids: ['mall-1'] }] }, ['2028-10-02', '2028-10-03'], places, 1)).toEqual([{ date: '2028-10-02', place_ids: ['mall-1'] }, { date: '2028-10-03', place_ids: ['sight-1'] }])
})

it('searches food, malls, and sights when requested', () => {
  expect(discoveryCategories(['monuments', 'malls', 'local food'])).toEqual(['restaurants', 'shopping', 'sights'])
})

it('accepts bounded verified choices for each day', () => {
  expect(validateAutomaticSelection({ days: [
    { date: '2028-10-02', place_ids: ['mall-1'] },
    { date: '2028-10-03', place_ids: ['sight-1'] },
  ] }, ['2028-10-02', '2028-10-03'], places, 2)).toHaveLength(2)
})

it('requires five distinct verified places on each day when requested and preserves prior stops', () => {
  const options = Array.from({ length: 10 }, (_, index) => ({ ...places[0], id: `place-${index}` }))
  const days = [
    { date: '2028-10-02', place_ids: options.slice(0, 5).map(place => place.id) },
    { date: '2028-10-03', place_ids: options.slice(5).map(place => place.id) },
  ]
  expect(validateAutomaticSelection({ days }, ['2028-10-02', '2028-10-03'], options, 5, [], [{ day_date: '2028-10-02', place_id: 'place-0' }], true)).toHaveLength(2)
  expect(() => validateAutomaticSelection({ days: [days[0], { ...days[1], place_ids: days[1].place_ids.slice(0, 4) }] }, ['2028-10-02', '2028-10-03'], options, 5, [], [], true)).toThrow('INVALID_OUTPUT')
  expect(() => validateAutomaticSelection({ days }, ['2028-10-02', '2028-10-03'], options, 5, [], [{ day_date: '2028-10-03', place_id: 'place-0' }], true)).toThrow('INVALID_OUTPUT')
})

it('requires a fixed place on its reported date', () => {
  const fixed = [{ day_date: '2028-10-03', place_id: 'mall-1', start_time: '10:00', duration_minutes: 90 }]
  expect(validateAutomaticSelection({ days: [
    { date: '2028-10-02', place_ids: ['sight-1'] },
    { date: '2028-10-03', place_ids: ['mall-1'] },
  ] }, ['2028-10-02', '2028-10-03'], places, 2, fixed)).toHaveLength(2)
  expect(() => validateAutomaticSelection({ days: [
    { date: '2028-10-02', place_ids: ['mall-1'] },
    { date: '2028-10-03', place_ids: ['sight-1'] },
  ] }, ['2028-10-02', '2028-10-03'], places, 2, fixed)).toThrow('INVALID_OUTPUT')
})

it.each([
  { days: [{ date: '2028-10-02', place_ids: ['invented'] }, { date: '2028-10-03', place_ids: ['sight-1'] }] },
  { days: [{ date: '2028-10-02', place_ids: ['mall-1'] }, { date: '2028-10-03', place_ids: ['mall-1'] }] },
  { days: [{ date: '2028-10-02', place_ids: ['mall-1', 'sight-1'] }, { date: '2028-10-03', place_ids: ['sight-1'] }] },
])('rejects invented, duplicate, or over-limit selections', value => {
  expect(() => validateAutomaticSelection(value, ['2028-10-02', '2028-10-03'], places, 1)).toThrow('INVALID_OUTPUT')
})

it('gives the model only verified candidates and returns only validated IDs', async () => {
  const key = process.env.OPENROUTER_API_KEY
  const model = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  try {
    jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, provider: 'Mapbox', timezone: 'Europe/Rome' }, days: [{ date: '2028-10-02', day_number: 1 }], saved: false })
    const discover = jest.spyOn(toolService, 'executeAiTool').mockImplementation(async (_auth, call) => {
      const parsed = toolService.aiToolRequestSchema.parse(call)
      if (parsed.name !== 'discover_destination_places') throw new Error('Wrong tool')
      return { tool: parsed.name, places: parsed.arguments.category === 'shopping' ? [places[0]] : [places[1]], destination: { id: 'city-1', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, provider: 'Mapbox', timezone: 'Europe/Rome' } }
    })
    const provider = jest.spyOn(aiProvider, 'fetchAiProvider')
      .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: '{"days":[' } }] }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ days: [{ date: '2028-10-02', place_ids: ['p1', 'p2'] }] }) } }] }) } as Response)
    const auth = { userId: 'user-a', db: {} } as AuthContext
    const result = await selectAutomaticTripPlaces(auth, { destination_id: 'city-1', destination_name: 'Milan', destination_country: 'Italy', start_date: '2028-10-02', end_date: '2028-10-02', interests: ['malls'], pace: 'balanced', target_stops_per_day: 2 })
    expect(result.days[0].place_ids).toEqual(['mall-1', 'sight-1'])
    expect(provider).toHaveBeenCalledTimes(2)
    const request = JSON.parse(String(provider.mock.calls[0][0].body)) as { messages: { content: string }[] }
    expect(request.messages[1].content).toContain('"id":"p1"')
    expect(request.messages[1].content).not.toContain('"id":"mall-1"')
    expect(discover).toHaveBeenCalledTimes(2)
    expect(discover).toHaveBeenCalledWith(auth, expect.objectContaining({ name: 'discover_destination_places', arguments: expect.objectContaining({ category: 'shopping' }) }))
    provider.mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ days: [{ date: '2028-10-02', place_ids: ['p1'] }] }) } }] }) } as Response)
    const replanned = await selectAutomaticTripPlaces(auth, { destination_id: 'city-1', destination_name: 'Milan', destination_country: 'Italy', start_date: '2028-10-02', end_date: '2028-10-02', interests: ['malls'], pace: 'balanced', target_stops_per_day: 1, excluded_place_ids: ['mall-1'] })
    expect(replanned.days[0].place_ids).toEqual(['sight-1'])
    const followup = JSON.parse(String(provider.mock.calls[2][0].body)) as { messages: { content: string }[] }
    expect(followup.messages[1].content).not.toContain('Verified mall')
  } finally {
    if (key === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = key
    if (model === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = model
    jest.restoreAllMocks()
  }
})

it('accepts seven verified stops on each of three days, beyond the previous total limit', () => {
  const options = Array.from({ length: 21 }, (_, index) => ({ ...places[1], id: `larger-${index}` }))
  const dates = ['2028-10-02', '2028-10-03', '2028-10-04']
  const days = dates.map((date, index) => ({ date, place_ids: options.slice(index * 7, index * 7 + 7).map(place => place.id) }))
  expect(validateAutomaticSelection({ days }, dates, options, 7, [], [], true)).toHaveLength(3)
})

it('defaults to eight verified stops with two meals, one coffee and five sights', async () => {
  const key = process.env.OPENROUTER_API_KEY
  const model = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  const options = Array.from({ length: 8 }, (_, index) => ({ ...places[1], id: `default-${index}`, category: index < 2 ? 'catering.restaurant' : index === 2 ? 'catering.cafe' : 'tourism.sights' }))
  try {
    jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, provider: 'Mapbox', timezone: 'Europe/Rome' }, days: [{ date: '2028-10-02', day_number: 1 }], saved: false })
    jest.spyOn(toolService, 'executeAiTool').mockImplementation(async (_auth, call) => {
      const parsed = toolService.aiToolRequestSchema.parse(call)
      if (parsed.name !== 'discover_destination_places') throw new Error('Wrong tool')
      const category = parsed.arguments.category === 'restaurants' ? 'catering.restaurant' : parsed.arguments.category === 'cafes' ? 'catering.cafe' : 'tourism.sights'
      return { tool: parsed.name, places: options.filter(place => place.category === category), destination: {} } as never
    })
    const provider = jest.spyOn(aiProvider, 'fetchAiProvider').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ days: [{ date: '2028-10-02', place_ids: options.map((_, index) => `p${index + 1}`) }] }) } }] }) } as Response)
    const result = await selectAutomaticTripPlaces({ userId: 'user', db: {} } as AuthContext, { destination_id: 'city-1', destination_name: 'Milan', destination_country: 'Italy', start_date: '2028-10-02', end_date: '2028-10-02', interests: [], pace: null })
    expect(result.days[0].place_ids).toHaveLength(8)
    const prompt = JSON.parse(String(provider.mock.calls[0][0].body)).messages[1].content
    expect(JSON.parse(prompt).dailyMix).toEqual({ meals: 2, coffee: 1, sights: 5 })
    provider.mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ days: [{ date: '2028-10-02', place_ids: ['p1', 'p2', 'p4'] }] }) } }] }) } as Response)
    await selectAutomaticTripPlaces({ userId: 'user', db: {} } as AuthContext, { destination_id: 'city-1', destination_name: 'Milan', destination_country: 'Italy', start_date: '2028-10-02', end_date: '2028-10-02', interests: ['breakfast at 08:30', 'one sight', 'dinner at 18:00'], pace: null, target_stops_per_day: 3 })
    const exactPrompt = JSON.parse(JSON.parse(String(provider.mock.calls[1][0].body)).messages[1].content)
    expect(exactPrompt.dailyMix).toBeNull()
    expect(exactPrompt.interests).toContain('one sight')
  } finally {
    if (key === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = key
    if (model === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = model
    jest.restoreAllMocks()
  }
})

it('offers unused verified non-meal places to fill short default days without repeating selected stops', async () => {
  const key = process.env.OPENROUTER_API_KEY
  const model = process.env.OPENROUTER_MODEL
  process.env.OPENROUTER_API_KEY = 'test'
  process.env.OPENROUTER_MODEL = 'test'
  const dates = ['2028-10-02', '2028-10-03']
  const options = Array.from({ length: 16 }, (_, index) => ({ ...places[1], id: `candidate-${index}`, category: index < 4 ? 'catering.restaurant' : index < 6 ? 'catering.cafe' : 'tourism.sights' }))
  try {
    jest.spyOn(previewService, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19, provider: 'Mapbox', timezone: 'Europe/Rome' }, days: dates.map((date, index) => ({ date, day_number: index + 1 })), saved: false })
    jest.spyOn(toolService, 'executeAiTool').mockImplementation(async (_auth, call) => {
      const parsed = toolService.aiToolRequestSchema.parse(call)
      if (parsed.name !== 'discover_destination_places') throw new Error('Wrong tool')
      const category = parsed.arguments.category === 'restaurants' ? 'catering.restaurant' : parsed.arguments.category === 'cafes' ? 'catering.cafe' : 'tourism.sights'
      return { tool: parsed.name, places: options.filter(place => place.category === category), destination: {} } as never
    })
    jest.spyOn(aiProvider, 'fetchAiProvider').mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ days: [
      { date: dates[0], place_ids: ['p1', 'p2', 'p5', 'p7', 'p8'] },
      { date: dates[1], place_ids: ['p3', 'p4', 'p6', 'p9', 'p10'] },
    ] }) } }] }) } as Response)
    const result = await selectAutomaticTripPlaces({ userId: 'user', db: {} } as AuthContext, { destination_id: 'city-1', destination_name: 'Milan', destination_country: 'Italy', start_date: dates[0], end_date: dates[1], interests: [], pace: 'balanced' })
    expect(result.days.map(day => day.place_ids.length)).toEqual([5, 5])
    expect(result.alternates).toHaveLength(6)
    expect(result.alternates?.every(place => place.category.startsWith('tourism.sights'))).toBe(true)
    expect(result.alternates?.every(place => !result.places.some(selected => selected.id === place.id))).toBe(true)
  } finally {
    if (key === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = key
    if (model === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = model
    jest.restoreAllMocks()
  }
})


it('offers a single verified place for a three-day sparse destination without repeating it', () => {
  expect(recoverSparseSelection(['2026-10-01', '2026-10-02', '2026-10-03'], [places[1]], 8)).toEqual([{ date: '2026-10-01', place_ids: ['sight-1'] }])
})
it('keeps sparse explicit roles honest and reserves a fixed stop on its actual date', () => {
  const dates = ['2026-10-01', '2026-10-02', '2026-10-03']
  expect(recoverSparseSelection(dates, places, 5, [{ day_date: dates[2], place_id: 'sight-1' }], { meals: 2, cafes: 1, sights: 2 })).toEqual([{ date: dates[2], place_ids: ['sight-1'] }])
  expect(recoverSparseSelection(dates, [], 8)).toEqual([])
})

it('keeps available meals and coffee while using verified alternative categories for surprise me', () => {
  const options = ['catering.restaurant', 'catering.restaurant', 'catering.cafe', 'leisure.park'].map((category, index) => ({ ...places[1], id: 'alternative-' + index, category }))
  expect(recoverSparseSelection(['2026-10-01'], options, 8)[0].place_ids).toEqual(options.map(place => place.id))
  expect(recoverSparseSelection(['2026-10-01'], [options[3]], 8)[0].place_ids).toEqual([options[3].id])
})
