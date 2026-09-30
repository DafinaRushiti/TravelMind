import { getGooglePhotoPlaceId, photoPlaceMatch } from './google-place-photo-service'
import { getPlaceDetails } from './place-service'

jest.mock('./place-service', () => ({ getPlaceDetails: jest.fn() }))
const place = { external_place_id: 'geo', name: 'Cercle Artistic de Sant lluc', latitude: 41.385, longitude: 2.173, address: 'Barcelona', category: 'sight' }
const candidate = { id: 'google-id', displayName: { text: 'Cercle Artístic de Sant Lluc' }, location: { latitude: 41.387, longitude: 2.173 } }
beforeEach(() => {
  process.env.GOOGLE_PLACES_API_KEY = 'test-only'
  jest.mocked(getPlaceDetails).mockResolvedValue(place)
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ places: [candidate] }) })
})
afterEach(() => { delete process.env.GOOGLE_PLACES_API_KEY })

it('matches accents and nearby entrances but rejects another place or a distant namesake', () => {
  expect(photoPlaceMatch(place, candidate)).not.toBeNull()
  expect(photoPlaceMatch(place, { ...candidate, displayName: { text: 'Barcelona Art Museum' } })).toBeNull()
  expect(photoPlaceMatch(place, { ...candidate, location: { latitude: 41.4, longitude: 2.173 } })).toBeNull()
})
it('deduplicates concurrent lookups and retains only the matching Google ID', async () => {
  expect(await Promise.all([getGooglePhotoPlaceId('same'), getGooglePhotoPlaceId('same')])).toEqual(['google-id', 'google-id'])
  await expect(getGooglePhotoPlaceId('same')).resolves.toBe('google-id')
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledWith('https://places.googleapis.com/v1/places:searchText', expect.objectContaining({ headers: expect.objectContaining({ 'X-Goog-FieldMask': 'places.id,places.displayName,places.location' }) }))
})
it.each([['Aquaeductus Romanus', 'Roman Aqueduct'], ['Estamperia San José', 'Estamperia Sant Josep']])('matches supported local-name variants: %s', (name, googleName) => {
  expect(photoPlaceMatch({ ...place, name }, { ...candidate, displayName: { text: googleName } })).not.toBeNull()
})
it('accepts a provider-supplied original name but rejects a nearby school namesake', () => {
  expect(photoPlaceMatch({ ...place, name: 'Untranslated name', alternateNames: [candidate.displayName.text] }, candidate)).not.toBeNull()
  expect(photoPlaceMatch({ ...place, name: 'Eugenio d’Ors' }, { ...candidate, displayName: { text: 'Institut Eugeni d’Ors' } })).toBeNull()
})
it('retries an original provider name when the first query has no match', async () => {
  jest.mocked(getPlaceDetails).mockResolvedValue({ ...place, alternateNames: ['Original local name'] })
  jest.mocked(fetch).mockResolvedValueOnce({ ok: true, json: async () => ({ places: [] }) } as Response)
  await expect(getGooglePhotoPlaceId('original-name')).resolves.toBe('google-id')
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(JSON.parse(jest.mocked(fetch).mock.calls[1][1]!.body as string).textQuery).toContain('Original local name')
})
it('does not choose between two similarly plausible places', async () => {
  jest.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ places: [candidate, { ...candidate, id: 'other-id' }] }) } as Response)
  await expect(getGooglePhotoPlaceId('ambiguous')).resolves.toBeNull()
})
it('does not call Google when unconfigured', async () => {
  delete process.env.GOOGLE_PLACES_API_KEY
  await expect(getGooglePhotoPlaceId('unconfigured')).resolves.toBeNull()
  expect(fetch).not.toHaveBeenCalled()
})
it('surfaces a provider outage without caching it as a missing match', async () => {
  jest.mocked(fetch).mockResolvedValueOnce({ ok: false } as Response)
  await expect(getGooglePhotoPlaceId('retry')).rejects.toThrow('unavailable')
  await expect(getGooglePhotoPlaceId('retry')).resolves.toBe('google-id')
})
