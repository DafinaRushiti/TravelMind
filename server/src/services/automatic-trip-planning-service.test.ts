import type { AuthContext } from '../middleware/auth'
import * as aiProvider from './ai-provider-request'
import * as toolService from './ai-tool-service'
import * as previewService from './trip-preview-service'
import { discoveryCategories, selectAutomaticTripPlaces, validateAutomaticSelection } from './automatic-trip-planning-service'

const places = [
  { id: 'mall-1', name: 'Verified mall', latitude: 45.46, longitude: 9.19, category: 'commercial.shopping_mall', address: 'Milan', provider: 'Geoapify' as const, attribution: 'Geoapify' },
  { id: 'sight-1', name: 'Verified sight', latitude: 45.47, longitude: 9.18, category: 'tourism.sights', address: 'Milan', provider: 'Geoapify' as const, attribution: 'Geoapify' },
]

it('searches food, malls, and sights when requested', () => {
  expect(discoveryCategories(['monuments', 'malls', 'local food'])).toEqual(['restaurants', 'shopping', 'sights'])
})

it('accepts bounded verified choices for each day', () => {
  expect(validateAutomaticSelection({ days: [
    { date: '2028-10-02', place_ids: ['mall-1'] },
    { date: '2028-10-03', place_ids: ['sight-1'] },
  ] }, ['2028-10-02', '2028-10-03'], places, 2)).toHaveLength(2)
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
    const result = await selectAutomaticTripPlaces(auth, { destination_id: 'city-1', destination_name: 'Milan', destination_country: 'Italy', start_date: '2028-10-02', end_date: '2028-10-02', interests: ['malls'], pace: 'balanced' })
    expect(result.days[0].place_ids).toEqual(['mall-1', 'sight-1'])
    expect(provider).toHaveBeenCalledTimes(2)
    const request = JSON.parse(String(provider.mock.calls[0][0].body)) as { messages: { content: string }[] }
    expect(request.messages[1].content).toContain('"id":"p1"')
    expect(request.messages[1].content).not.toContain('"id":"mall-1"')
    expect(discover).toHaveBeenCalledTimes(2)
    expect(discover).toHaveBeenCalledWith(auth, expect.objectContaining({ name: 'discover_destination_places', arguments: expect.objectContaining({ category: 'shopping' }) }))
    provider.mockResolvedValueOnce({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ days: [{ date: '2028-10-02', place_ids: ['p1'] }] }) } }] }) } as Response)
    const replanned = await selectAutomaticTripPlaces(auth, { destination_id: 'city-1', destination_name: 'Milan', destination_country: 'Italy', start_date: '2028-10-02', end_date: '2028-10-02', interests: ['malls'], pace: 'balanced', excluded_place_ids: ['mall-1'] })
    expect(replanned.days[0].place_ids).toEqual(['sight-1'])
    const followup = JSON.parse(String(provider.mock.calls[2][0].body)) as { messages: { content: string }[] }
    expect(followup.messages[1].content).not.toContain('Verified mall')
  } finally {
    if (key === undefined) delete process.env.OPENROUTER_API_KEY; else process.env.OPENROUTER_API_KEY = key
    if (model === undefined) delete process.env.OPENROUTER_MODEL; else process.env.OPENROUTER_MODEL = model
    jest.restoreAllMocks()
  }
})
