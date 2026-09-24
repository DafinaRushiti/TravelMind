import { destinationBounds, resolveDestinationCenter, searchDestinations } from './destination-service'

describe('Mapbox destination search', () => {
  const originalKey = process.env.MAPBOX_ACCESS_TOKEN
  afterEach(() => {
    if (originalKey === undefined) delete process.env.MAPBOX_ACCESS_TOKEN
    else process.env.MAPBOX_ACCESS_TOKEN = originalKey
    jest.restoreAllMocks()
  })

  it('requests at most five city results and validates coordinates', async () => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-token'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true, json: async () => ({ features: [{ properties: {
        mapbox_id: 'city-1', name: 'Barcelona', feature_type: 'place',
        coordinates: { longitude: 2.17, latitude: 41.39 }, context: { country: { name: 'Spain' } },
      } }] }),
    } as Response)
    expect(await searchDestinations('Barcelona')).toEqual({ destinations: [
      { id: 'city-1', name: 'Barcelona', country: 'Spain', longitude: 2.17, latitude: 41.39, provider: 'Mapbox' },
    ] })
    const url = fetchMock.mock.calls[0][0] as URL
    expect(url.searchParams.get('types')).toBe('place')
    expect(url.searchParams.get('limit')).toBe('5')
    expect(url.searchParams.get('autocomplete')).toBe('false')
  })

  it('fails closed on malformed provider data', async () => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-token'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: { name: 'Missing ID' } }] }) } as Response)
    await expect(searchDestinations('Barcelona')).rejects.toMatchObject({ code: 'UNAVAILABLE' })
  })

  it('resolves only an exact city and country before bounding nearby places', async () => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-token'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [
      { properties: { mapbox_id: 'paris', name: 'Paris', feature_type: 'place', coordinates: { longitude: 2.35, latitude: 48.86 }, context: { country: { name: 'France' } } } },
      { properties: { mapbox_id: 'barcelona', name: 'Barcelona', feature_type: 'place', coordinates: { longitude: 2.17, latitude: 41.39 }, context: { country: { name: 'Spain' } } } },
    ] }) } as Response)
    const center = await resolveDestinationCenter('Barcelona', 'Spain')
    expect(center).toEqual({ longitude: 2.17, latitude: 41.39 })
    const bounds = destinationBounds(center)
    expect(2.17).toBeGreaterThan(bounds.west)
    expect(48.86).toBeGreaterThan(bounds.north)
    await expect(resolveDestinationCenter('Barcelona', 'France')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})
