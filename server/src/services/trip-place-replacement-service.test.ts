import { suggestTripPlaceReplacement, TripPlaceReplacementError } from './trip-place-replacement-service'
import * as provider from './ai-provider-request'
import * as tools from './ai-tool-service'
import * as places from './place-service'
import * as trips from './trip-preview-service'
import type { AuthContext } from '../middleware/auth'

const input = { destination_id: 'city-1', destination_name: 'Milan', destination_country: 'Italy',
  start_date: '2026-09-25', end_date: '2026-09-30', day_date: '2026-09-25',
  place_ids: ['museum-1', 'park-1'], fixed_place_ids: [] as string[], request: 'Replace the museum with a mall' }
const auth = { userId: 'user-1', db: {} } as AuthContext
const reply = (content: string) => ({ ok: true, json: async () => ({ choices: [{ message: { content } }] }) } as Response)

beforeEach(() => {
  process.env.OPENROUTER_API_KEY = 'test-key'
  process.env.OPENROUTER_MODEL = 'test-model'
  jest.spyOn(trips, 'previewTrip').mockResolvedValue({ destination: { id: 'city-1', name: 'Milan', country: 'Italy', latitude: 45.46, longitude: 9.19 }, days: [{ date: '2026-09-25' }] } as Awaited<ReturnType<typeof trips.previewTrip>>)
  jest.spyOn(places, 'getPlaceDetails').mockImplementation(async id => ({ external_place_id: id, name: id === 'museum-1' ? 'Museum' : 'Park', latitude: 45.46, longitude: 9.19, category: 'tourism', address: null }) as Awaited<ReturnType<typeof places.getPlaceDetails>>)
  jest.spyOn(tools, 'executeAiTool').mockResolvedValue({ tool: 'discover_destination_places', places: [
    { id: 'mall-1', name: 'Mall', latitude: 45.46, longitude: 9.19, category: 'commercial.shopping_mall', address: null, provider: 'Geoapify', attribution: 'Geoapify' },
    { id: 'park-1', name: 'Park', latitude: 45.46, longitude: 9.19, category: 'leisure', address: null, provider: 'Geoapify', attribution: 'Geoapify' },
  ] } as Awaited<ReturnType<typeof tools.executeAiTool>>)
})
afterEach(() => { jest.restoreAllMocks(); delete process.env.OPENROUTER_API_KEY; delete process.env.OPENROUTER_MODEL })

it('replaces only the model-selected current stop with a verified new candidate', async () => {
  jest.spyOn(provider, 'fetchAiProvider').mockResolvedValueOnce(reply('{"target":"s1","category":"shopping"}'))
    .mockResolvedValueOnce(reply('{"replacement":"p1"}'))
  const result = await suggestTripPlaceReplacement(auth, input)
  expect(result.target_place_id).toBe('museum-1')
  expect(result.replacement.id).toBe('mall-1')
  expect(tools.executeAiTool).toHaveBeenCalledWith(auth, expect.objectContaining({ arguments: expect.objectContaining({ category: 'shopping' }) }))
})

it('rejects a fixed stop before discovering replacements', async () => {
  jest.spyOn(provider, 'fetchAiProvider').mockResolvedValue(reply('{"target":"s1","category":"shopping"}'))
  await expect(suggestTripPlaceReplacement(auth, { ...input, fixed_place_ids: ['museum-1'] })).rejects.toMatchObject({ code: 'FIXED_STOP' } satisfies Partial<TripPlaceReplacementError>)
  expect(tools.executeAiTool).not.toHaveBeenCalled()
})

it('rejects invented candidate references after one repair', async () => {
  jest.spyOn(provider, 'fetchAiProvider').mockResolvedValueOnce(reply('{"target":"s1","category":"shopping"}'))
    .mockResolvedValue(reply('{"replacement":"p20"}'))
  await expect(suggestTripPlaceReplacement(auth, input)).rejects.toMatchObject({ code: 'INVALID_OUTPUT' } satisfies Partial<TripPlaceReplacementError>)
})

it('does not offer a place already drafted on another day', async () => {
  jest.spyOn(provider, 'fetchAiProvider').mockResolvedValue(reply('{"target":"s1","category":"shopping"}'))
  await expect(suggestTripPlaceReplacement(auth, { ...input, excluded_place_ids: ['mall-1'] })).rejects.toMatchObject({ code: 'NO_PLACES' } satisfies Partial<TripPlaceReplacementError>)
})

it('leaves the replacement undecided when the AI provider fails', async () => {
  jest.spyOn(provider, 'fetchAiProvider').mockRejectedValue(new Error('Provider outage'))
  await expect(suggestTripPlaceReplacement(auth, input)).rejects.toMatchObject({ code: 'UNAVAILABLE' } satisfies Partial<TripPlaceReplacementError>)
  expect(tools.executeAiTool).not.toHaveBeenCalled()
})
