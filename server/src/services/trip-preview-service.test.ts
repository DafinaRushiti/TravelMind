import { previewDates, previewTrip } from './trip-preview-service'

describe('unsaved trip destination and day preview', () => {
  const mapboxKey = process.env.MAPBOX_ACCESS_TOKEN
  const geoapifyKey = process.env.GEOAPIFY_API_KEY
  const input = { destination_id: 'barcelona-id', destination_name: 'Barcelona', destination_country: 'Spain', start_date: '2028-02-28', end_date: '2028-03-01' }

  beforeEach(() => { process.env.MAPBOX_ACCESS_TOKEN = 'mapbox-test'; process.env.GEOAPIFY_API_KEY = 'geoapify-test' })
  afterEach(() => {
    if (mapboxKey === undefined) delete process.env.MAPBOX_ACCESS_TOKEN
    else process.env.MAPBOX_ACCESS_TOKEN = mapboxKey
    if (geoapifyKey === undefined) delete process.env.GEOAPIFY_API_KEY
    else process.env.GEOAPIFY_API_KEY = geoapifyKey
    jest.restoreAllMocks()
  })

  it('includes every date across a leap day and rejects invalid or oversized ranges', () => {
    expect(previewDates(input.start_date, input.end_date)).toEqual([
      { day_number: 1, date: '2028-02-28' }, { day_number: 2, date: '2028-02-29' }, { day_number: 3, date: '2028-03-01' },
    ])
    expect(previewDates('2027-02-29', '2027-03-01')).toBeNull()
    expect(previewDates('2028-03-01', '2028-02-28')).toBeNull()
    expect(previewDates('2028-01-01', '2029-01-02')).toBeNull()
  })

  it('rechecks the selected city and obtains its IANA timezone from reverse geocoding', async () => {
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: true, json: async () => ({ features: [{ properties: { mapbox_id: 'barcelona-id', name: 'Barcelona', feature_type: 'place', coordinates: { longitude: 2.17, latitude: 41.39 }, context: { country: { name: 'Spain' } } } }] }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ results: [{ country: 'Spain', timezone: { name: 'Europe/Madrid' } }] }) } as Response)
    const preview = await previewTrip(input)
    expect(preview.destination.timezone).toBe('Europe/Madrid')
    expect(preview.days).toHaveLength(3)
    expect(preview.saved).toBe(false)
    expect((fetchMock.mock.calls[1][0] as URL).hostname).toBe('api.geoapify.com')
  })

  it('rejects a city that no longer matches the provider result', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [] }) } as Response)
    await expect(previewTrip(input)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect((fetchMock.mock.calls[1][0] as URL).searchParams.get('types')).toBe('region')
  })

  it('fails closed when providers disagree about country or timezone is invalid', async () => {
    jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: true, json: async () => ({ features: [{ properties: { mapbox_id: 'barcelona-id', name: 'Barcelona', feature_type: 'place', coordinates: { longitude: 2.17, latitude: 41.39 }, context: { country: { name: 'Spain' } } } }] }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ results: [{ country: 'France', timezone: { name: 'Europe/Paris' } }] }) } as Response)
    await expect(previewTrip(input)).rejects.toMatchObject({ code: 'UNAVAILABLE' })
  })
})
