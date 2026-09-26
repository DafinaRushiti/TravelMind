import { getGuidePlaceDetails, getPlaceDetails, searchNamedPlaces, searchPlaces } from './place-service'

describe('Geoapify place search', () => {
  const originalKey = process.env.GEOAPIFY_API_KEY
  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEOAPIFY_API_KEY
    else process.env.GEOAPIFY_API_KEY = originalKey
    jest.restoreAllMocks()
  })

  it('uses a bounded nearby search and returns only validated named places', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true, json: async () => ({ features: [
        { properties: { place_id: 'poi-1', name: 'Sagrada Familia', lat: 41.4036, lon: 2.1744, categories: ['tourism.sights'], formatted: 'Barcelona, Spain' } },
        { properties: { place_id: 'poi-2', lat: 41.4, lon: 2.17, categories: ['tourism.sights'] } },
      ] }),
    } as Response)
    const result = await searchPlaces(2.17, 41.4, 'sights')
    expect(result.places).toEqual([expect.objectContaining({ id: 'poi-1', name: 'Sagrada Familia', provider: 'Geoapify' })])
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBeInstanceOf(URL)
    const query = url as URL
    expect(query.searchParams.get('categories')).toBe('tourism.sights')
    expect(query.searchParams.get('filter')).toBe('circle:2.17,41.4,2000')
    expect(query.searchParams.get('limit')).toBe('20')
    expect(options?.signal).toBeInstanceOf(AbortSignal)
  })

  it('rejects malformed provider results without exposing the key', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: { place_id: 'poi-1', name: 'Bad coordinate', lat: 1000, lon: 2 } }] }) } as Response)
    await expect(searchPlaces(2, 41, 'sights')).rejects.toMatchObject({ code: 'UNAVAILABLE' })
  })

  it('queries the provider mall category for a shopping request', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [] }) } as Response)
    await searchPlaces(9.19, 45.46, 'shopping')
    const url = fetchMock.mock.calls[0][0] as URL
    expect(url.searchParams.get('categories')).toBe('commercial.shopping_mall')
  })

  it('searches a reported fixed-place name near the verified city and excludes unrelated names', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [
      { properties: { place_id: 'cathedral', name: 'Duomo di Milano', lat: 45.46, lon: 9.19 } },
      { properties: { place_id: 'different', name: 'Random Shop', lat: 45.46, lon: 9.19 } },
    ] }) } as Response)
    const result = await searchNamedPlaces(9.19, 45.46, 'Duomo di Milano')
    expect(result.places.map(place => place.id)).toEqual(['cathedral'])
    const url = fetchMock.mock.calls[0][0] as URL
    expect(url.searchParams.get('name')).toBe('Duomo di Milano')
    expect(url.searchParams.get('limit')).toBe('10')
  })

  it('accepts only a matching named Geoapify details feature for saving', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: {
      feature_type: 'details', place_id: 'poi-1', name: 'Sagrada Familia', lat: 41.4036, lon: 2.1744,
      categories: ['tourism.sights'], formatted: 'Barcelona, Spain',
    } }] }) } as Response)
    expect(await getPlaceDetails('poi-1')).toEqual({
      external_place_id: 'poi-1', name: 'Sagrada Familia', latitude: 41.4036,
      longitude: 2.1744, category: 'tourism.sights', address: 'Barcelona, Spain',
    })
    const url = fetchMock.mock.calls[0][0] as URL
    expect(url.searchParams.get('features')).toBe('details')
  })

  it('preserves the requested Places ID when Geoapify gives the details feature a different ID', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: {
      feature_type: 'details', place_id: 'different', name: 'Sagrada Familia', lat: 41.4036, lon: 2.1744,
    } }] }) } as Response)
    await expect(getPlaceDetails('requested')).resolves.toMatchObject({
      external_place_id: 'requested', name: 'Sagrada Familia', latitude: 41.4036, longitude: 2.1744,
    })
  })

  it('rejects a missing named details feature', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [] }) } as Response)
    await expect(getPlaceDetails('requested')).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('shows guide details only for the same named, nearby place', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: {
      feature_type: 'details', place_id: 'different', name: 'Duomo di Milano', lat: 45.464, lon: 9.191,
      description: 'The cathedral in Milan.', website: 'https://www.duomomilano.it/',
    } }] }) } as Response)
    await expect(getGuidePlaceDetails('requested', 'Duomo di Milano', 45.464, 9.191)).resolves.toEqual({ description: 'The cathedral in Milan.', website: 'https://www.duomomilano.it/' })
    await expect(getGuidePlaceDetails('requested', 'Other place', 45.464, 9.191)).resolves.toBeNull()
    await expect(getGuidePlaceDetails('requested', 'Duomo di Milano', 44, 9.191)).resolves.toBeNull()
    expect((fetchMock.mock.calls[0][0] as URL).searchParams.get('id')).toBe('requested')
  })
})
