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
    expect(url.searchParams.get('types')).toBe('place,locality')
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

it('finds a coastal locality in the requested country and excludes unrelated country matches', async () => {
  process.env.MAPBOX_ACCESS_TOKEN = 'test-token'
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [
    { properties: { mapbox_id: 'dhermi', name: 'Dhermi', feature_type: 'locality', coordinates: { longitude: 19.63, latitude: 40.15 }, context: { country: { name: 'Albania' } } } },
    { properties: { mapbox_id: 'thermi', name: 'Thermi', feature_type: 'place', coordinates: { longitude: 23, latitude: 40.54 }, context: { country: { name: 'Greece' } } } },
  ] }) } as Response)
  const result = await searchDestinations('Dhermi, Albania')
  expect(result.destinations.map(place => place.id)).toEqual(['dhermi'])
  const url = fetchMock.mock.calls[0][0] as URL
  expect(url.searchParams.get('country')).toBe('al')
  expect(url.searchParams.get('types')).toBe('place,locality')
  jest.restoreAllMocks()
})

 it('uses a known saved stop to resolve duplicate Milan names without accepting distant or ambiguous locations', async () => {
  process.env.MAPBOX_ACCESS_TOKEN = 'test-token'
  jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [9.19, 12.17].map((longitude,index) => ({ properties: {mapbox_id: `milan-${index}`, name:'Milan',feature_type:'place',coordinates:{longitude,latitude:45.46},context:{country:{name:'Italy'}}} })) }) } as Response)
  await expect(resolveDestinationCenter('Milan','Italy')).rejects.toMatchObject({code:'NOT_FOUND'})
  expect(await resolveDestinationCenter('Milan','Italy',{longitude:9.19,latitude:45.46})).toEqual({longitude:9.19,latitude:45.46})
  await expect(resolveDestinationCenter('Milan','Italy',{longitude:20,latitude:40})).rejects.toMatchObject({code:'NOT_FOUND'})
  jest.restoreAllMocks()
 })

it('resolves an exact provider region when a named destination has only borough city results', async () => {
  process.env.MAPBOX_ACCESS_TOKEN = 'test-token'
  const feature = (name: string, type: string) => ({ properties: { mapbox_id: name, name, feature_type: type, coordinates: { longitude: 139.69, latitude: 35.69 }, context: { country: { name: 'Japan' } } } })
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValueOnce({ ok: true, json: async () => ({ features: [feature('Nerima', 'place')] }) } as Response).mockResolvedValueOnce({ ok: true, json: async () => ({ features: [feature('Tokyo', 'region'), feature('Other', 'region')] }) } as Response)
  try {
    await expect(resolveDestinationCenter('Tokyo', 'Japan')).resolves.toEqual({ longitude: 139.69, latitude: 35.69 })
    expect((fetchMock.mock.calls[1][0] as URL).searchParams.get('types')).toBe('region')
  } finally { jest.restoreAllMocks() }
})

it('keeps normal verified choices if the region fallback fails', async () => {
  process.env.MAPBOX_ACCESS_TOKEN = 'test-token'
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('Network unavailable')).mockResolvedValueOnce({ ok: true, json: async () => ({ features: [{ properties: { mapbox_id: 'milan', name: 'Milan', feature_type: 'place', coordinates: { longitude: 9.19, latitude: 45.46 }, context: { country: { name: 'Italy' } } } }] }) } as Response)
  try { expect((await searchDestinations('Mil')).destinations[0].name).toBe('Milan') } finally { jest.restoreAllMocks() }
})

it('canonicalizes deprecated country aliases before calling Mapbox', async () => {
  process.env.MAPBOX_ACCESS_TOKEN = 'test-token'
  const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: { mapbox_id: 'paris', name: 'Paris', feature_type: 'place', coordinates: { longitude: 2.35, latitude: 48.86 }, context: { country: { name: 'France' } } } }] }) } as Response)
  try {
    await searchDestinations('Paris, France')
    expect((fetchMock.mock.calls[0][0] as URL).searchParams.get('country')).toBe('fr')
  } finally { jest.restoreAllMocks() }
})
