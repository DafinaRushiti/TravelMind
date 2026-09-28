import { walkingDirections, walkingRoute } from './routing-service'

describe('Mapbox walking routes', () => {
  const originalKey = process.env.MAPBOX_ACCESS_TOKEN
  it('explains a distant reported position without asking Mapbox for a walking route', async () => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch')
    await expect(walkingDirections([9.19, 45.46], [21.16, 42.66])).rejects.toMatchObject({ code: 'TOO_FAR' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('preserves a provider no-route result instead of a temporary outage message', async () => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-key'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ code: 'NoRoute', routes: [] }) } as Response)
    await expect(walkingDirections([21.16, 42.66], [21.163, 42.659])).rejects.toMatchObject({ code: 'NO_ROUTE' })
  })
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

  it('joins overlapping provider batches without losing a leg on a larger itinerary', async () => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-key'
    const coordinates: [number, number][] = Array.from({ length: 30 }, (_, index) => [9.19 + index * 0.001, 45.46])
    const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async input => {
      const url = input as URL
      const points = url.pathname.split('/').at(-1)!.split(';').map(point => point.split(',').map(Number))
      return { ok: true, json: async () => ({ code: 'Ok', routes: [{ distance: (points.length - 1) * 100, duration: (points.length - 1) * 60, geometry: { type: 'LineString', coordinates: points }, legs: points.slice(1).map(() => ({ distance: 100, duration: 60 })) }] }) } as Response
    })
    const result = await walkingRoute(coordinates)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.legs).toHaveLength(29)
    expect(result.geometry.coordinates).toEqual(coordinates)
    expect(result.distanceMeters).toBe(2900)
  })

  it('rejects a response missing the expected walking leg', async () => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-key'
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ code: 'Ok', routes: [{
      distance: 1200, duration: 900, geometry: { type: 'LineString', coordinates: [[2.17, 41.4], [2.18, 41.41]] }, legs: [],
    }] }) } as Response)
    await expect(walkingRoute([[2.17, 41.4], [2.18, 41.41]])).rejects.toMatchObject({ code: 'UNAVAILABLE' })
  })

  it('requests and validates turn instructions for a walking destination', async () => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ code: 'Ok', routes: [{
      distance: 180, duration: 150, geometry: { type: 'LineString', coordinates: [[9.19, 45.46], [9.1916, 45.4642]] },
      legs: [{ steps: [{ distance: 180, duration: 150, maneuver: { instruction: 'Walk north on Via Torino' } }] }],
    }] }) } as Response)
    await expect(walkingDirections([9.19, 45.46], [9.1916, 45.4642])).resolves.toMatchObject({
      distanceMeters: 180, steps: [{ instruction: 'Walk north on Via Torino', distanceMeters: 180 }],
    })
    expect((fetchMock.mock.calls[0][0] as URL).searchParams.get('steps')).toBe('true')
  })

  it('distinguishes rejected credentials from malformed directions data', async () => {
    process.env.MAPBOX_ACCESS_TOKEN = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 401 } as Response)
    await expect(walkingDirections([9.19, 45.46], [9.1916, 45.4642])).rejects.toMatchObject({ code: 'UNAVAILABLE', reason: 'http_error', status: 401 })
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ code: 'Ok', routes: [] }) } as Response)
    await expect(walkingDirections([9.19, 45.46], [9.1916, 45.4642])).rejects.toMatchObject({ code: 'UNAVAILABLE', reason: 'invalid_response' })
  })
})
