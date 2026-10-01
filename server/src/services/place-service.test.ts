import { getGuidePlaceDetails, getPlaceDetails, searchNamedPlaces, searchPlaces } from './place-service'

describe('Geoapify place search', () => {
  it.each([
    ['restaurants', ['catering', 'catering.restaurant', 'catering.restaurant.japanese'], 'catering.restaurant.japanese'],
    ['cafes', ['catering', 'catering.cafe'], 'catering.cafe'],
    ['sights', ['tourism', 'tourism.sights', 'tourism.sights.monument'], 'tourism.sights.monument'],
    ['museums', ['entertainment', 'entertainment.culture', 'entertainment.culture.gallery'], 'entertainment.culture.gallery'],
    ['beaches', ['beach', 'beach.beach_resort'], 'beach.beach_resort'],
  ] as const)('retains specific provider categories for %s', async (category, categories, expected) => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: { place_id: 'verified', feature_type: 'details', name: 'Verified place', lat: 35.68, lon: 139.69, categories } }] }) } as Response)
    expect((await searchPlaces(139.69, 35.68, category)).places[0].category).toBe(expected)
    expect((await getPlaceDetails('verified')).category).toBe(expected)
  })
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
        { properties: { place_id: 'poi-3', name: null, lat: 41.4, lon: 2.17, categories: ['tourism.sights'] } },
        { properties: { place_id: 'poi-4', name: 12, lat: 41.4, lon: 2.17, categories: ['tourism.sights'] } },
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

  it.each([['museums', 'entertainment.museum,entertainment.culture'], ['beaches', 'beach']])('uses the precise Geoapify filter for %s', async (category, expected) => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [] }) } as Response)
    await searchPlaces(2.17, 41.4, category as 'museums' | 'beaches')
    const url = fetchMock.mock.calls[0][0] as URL
    expect(url.searchParams.get('categories')).toBe(expected)
    expect(url.searchParams.get('limit')).toBe('20')
  })

  it('shows a provider English name for Japanese places while preserving the place ID', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: {
      place_id: 'tokyo-shop', feature_type: 'details', name: '京王モール', name_international: { en: 'Keio Mall', ja: '京王モール' }, lat: 35.69, lon: 139.70,
    } }] }) } as Response)
    const searched = await searchPlaces(139.70, 35.69, 'shopping')
    expect(searched.places[0]).toMatchObject({ id: 'tokyo-shop', name: 'Keio Mall', originalName: '京王モール' })
    expect((fetchMock.mock.calls[0][0] as URL).searchParams.get('lang')).toBe('en')
    await expect(getPlaceDetails('tokyo-shop')).resolves.toMatchObject({ external_place_id: 'tokyo-shop', name: 'Keio Mall' })
  })

  it('rejects malformed provider results without exposing the key', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: { place_id: 'poi-1', name: 'Bad coordinate', lat: 1000, lon: 2 } }] }) } as Response)
    await expect(searchPlaces(2, 41, 'sights')).rejects.toMatchObject({ code: 'UNAVAILABLE', diagnostic: { operation: 'search', reason: 'invalid_response', category: 'sights', offset: 0 } })
  })

  it('keeps only safe status and category details when place search fails', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 429 } as Response)
    await expect(searchPlaces(2, 41, 'restaurants', 20)).rejects.toMatchObject({
      code: 'UNAVAILABLE', diagnostic: { operation: 'search', reason: 'http_status', status: 429, category: 'restaurants', offset: 20 },
    })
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

  it('uses the provider English name when an exact details feature has no primary name', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: {
      feature_type: 'details', place_id: 'requested', name_international: { en: 'Old Bazaar' }, lat: 42.21, lon: 20.74,
      categories: ['tourism.sights'],
    } }] }) } as Response)
    await expect(getPlaceDetails('requested')).resolves.toMatchObject({ external_place_id: 'requested', name: 'Old Bazaar' })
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
