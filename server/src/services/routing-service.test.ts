import { walkingRoute } from './routing-service'

describe('Mapbox walking routes', () => {
  const originalKey = process.env.MAPBOX_ACCESS_TOKEN
  afterEach(() => {
    if (originalKey === undefined) delete process.env.MAPBOX_ACCESS_TOKEN
    else process.env.MAPBOX_ACCESS_TOKEN = originalKey
    jest.restoreAllMocks()
  })

  it('returns Mapbox distance, duration, geometry, and matching legs', async () => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ code: 'Ok', routes: [{
      distance: 1200, duration: 900, geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.41]] },
      legs: [{ distance: 1200, duration: 900 }],
    }] }) } as Response)
    await expect(walkingRoute([[2.17, 41.4], [2.18, 41.41]])).resolves.toMatchObject({ distanceMeters: 1200, durationSeconds: 900, legs: [{ distanceMeters: 1200, durationSeconds: 900 }] })
    const url = fetchMock.mock.calls[0][0] as URL
    expect(url.pathname).toContain('/directions/v5/mapbox/walking/2.17,41.4;2.18,41.41')
    expect(url.searchParams.get('geometries')).toBe('geojson')
  })

  it('rejects a response missing the expected walking leg', async () => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-key'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ code: 'Ok', routes: [{
      distance: 1200, duration: 900, geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.41]] }, legs: [],
    }] }) } as Response)
    await expect(walkingRoute([[2.17, 41.4], [2.18, 41.41]])).rejects.toMatchObject({ code: 'UNAVAILABLE' })
  })
})
