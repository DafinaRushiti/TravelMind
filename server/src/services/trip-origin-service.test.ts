import { fetchProvider } from './provider-request'
import { resolveDestinationCenter } from './destination-service'
import { searchDestinationOrigins, searchTripOrigins, verifyNewTripOrigin, OriginError } from './trip-origin-service'
import { getItinerary } from './itinerary-service'
import type { SupabaseClient } from '@supabase/supabase-js'
jest.mock('./itinerary-service')
jest.mock('./provider-request')
jest.mock('./destination-service')
beforeEach(() => {
  jest.resetAllMocks(); process.env.GEOAPIFY_API_KEY = 'test'
  jest.mocked(resolveDestinationCenter).mockResolvedValue({ latitude: 45.46, longitude: 9.19 } as never)
  jest.mocked(fetchProvider).mockResolvedValue({ ok: true, json: async () => ({ results: [{ place_id: 'hotel', name: 'Verified Hotel', formatted: 'Via Test 1, Milan, Italy', lat: 45.46, lon: 9.19 }, { place_id: 'wrong-city', name: 'Other Hotel', formatted: 'Berlin', lat: 52.5, lon: 13.4 }] }) } as Response)
})
it('returns nearby provider matches and rejects a conflicting city even if provider filtering fails', async () => {
  const choices = await searchDestinationOrigins('Milan', 'Italy', 'Hotel')
  expect(choices.map(choice => choice.id)).toEqual(['hotel'])
  const url = new URL(String(jest.mocked(fetchProvider).mock.calls[0][0]))
  expect(url.searchParams.get('text')).toBe('Hotel, Milan, Italy')
  expect(url.searchParams.get('filter')).toBe('circle:9.19,45.46,25000')
})
it('re-verifies the reviewed ID and derives coordinates rather than trusting client coordinates', async () => {
  const input = { query: 'Hotel', place_id: 'hotel', kind: 'stay' as const, return_to_origin: true }
  expect(await verifyNewTripOrigin({ name: 'Milan', country: 'Italy' }, input)).toMatchObject({ external_place_id: 'hotel', latitude: 45.46, longitude: 9.19, return_to_origin: true })
  await expect(verifyNewTripOrigin({ name: 'Milan', country: 'Italy' }, { ...input, place_id: 'invented' })).rejects.toBeInstanceOf(OriginError)
})
it('skips optional origin lookup and reports provider failure without inventing a location', async () => {
  expect(await verifyNewTripOrigin({ name: 'Milan', country: 'Italy' })).toBeNull()
  expect(fetchProvider).not.toHaveBeenCalled()
  jest.mocked(fetchProvider).mockRejectedValue(new Error('Offline'))
  await expect(searchDestinationOrigins('Milan', 'Italy', 'Hotel')).rejects.toMatchObject({ code: 'UNAVAILABLE' })
})

it('uses an owned provider-backed stop to disambiguate a saved-trip hotel search', async () => {
  jest.mocked(getItinerary).mockResolvedValue({ trip: { destination_name: 'Milan', destination_country: 'Italy' }, days: [{ items: [{ place_provider: 'geoapify', place_longitude: 9.19, place_latitude: 45.46 }] }] } as never)
  const db = {} as SupabaseClient
  expect((await searchTripOrigins(db, 'owner', 'trip', 'Hotel')).map(choice => choice.id)).toEqual(['hotel'])
  expect(getItinerary).toHaveBeenCalledWith(db, 'owner', 'trip')
  expect(resolveDestinationCenter).toHaveBeenCalledWith('Milan', 'Italy', { longitude: 9.19, latitude: 45.46 })
})
