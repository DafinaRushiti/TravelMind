import { getPlaceImage } from './place-image-service'

describe('place images', () => {
  const originalKey = process.env.GEOAPIFY_API_KEY
  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEOAPIFY_API_KEY
    else process.env.GEOAPIFY_API_KEY = originalKey
    jest.restoreAllMocks()
  })

  it('returns a Commons thumbnail only with its author and license', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: true, json: async () => ({ features: [{ properties: { feature_type: 'details', wiki_and_media: { image: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Test_place.jpg' } } }] }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ query: { pages: { '1': { title: 'File:Test_place.jpg', imageinfo: [{ thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Test_place.jpg/640px-Test_place.jpg', mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Test_place.jpg', extmetadata: { Artist: { value: '<a>Jane Doe</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0/' } } }] } } } }) } as Response)
    await expect(getPlaceImage('image-place-1')).resolves.toMatchObject({ credit: 'Jane Doe', license: 'CC BY-SA 4.0' })
    expect((fetchMock.mock.calls[1][0] as URL).hostname).toBe('commons.wikimedia.org')
    await getPlaceImage('image-place-1')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not use a non-Commons image', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, json: async () => ({ features: [{ properties: { feature_type: 'details', wiki_and_media: { image: 'https://unrelated.example/photo.jpg' } } }] }) } as Response)
    await expect(getPlaceImage('image-place-2')).resolves.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('uses a nearby Wikidata entity image when Geoapify has no direct image', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: true, json: async () => ({ features: [{ properties: { feature_type: 'details', lat: 41.4036, lon: 2.1744, wiki_and_media: { wikidata: 'https://www.wikidata.org/wiki/Q48435' } } }] }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ entities: { Q48435: { claims: {
        P625: [{ mainsnak: { datavalue: { value: { latitude: 41.4035, longitude: 2.1743 } } } }],
        P18: [{ rank: 'normal', mainsnak: { datavalue: { value: 'Sagrada Familia.jpg' } } }],
      } } } }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ query: { pages: { '1': { title: 'File:Sagrada Familia.jpg', imageinfo: [{ thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Sagrada_Familia.jpg/640px-Sagrada_Familia.jpg', mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Sagrada_Familia.jpg', extmetadata: { Artist: { value: 'Jane Doe' }, LicenseShortName: { value: 'CC BY-SA 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/4.0/' } } }] } } } }) } as Response)
    await expect(getPlaceImage('wikidata-place-1')).resolves.toMatchObject({ credit: 'Jane Doe', license: 'CC BY-SA 4.0' })
    expect((fetchMock.mock.calls[1][0] as URL).hostname).toBe('www.wikidata.org')
    expect(fetchMock.mock.calls[1][1]).toEqual(expect.objectContaining({ headers: expect.objectContaining({ 'User-Agent': expect.stringContaining('TravelMind') }) }))
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('rejects a far-away Wikidata image instead of mislabeling the place', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: true, json: async () => ({ features: [{ properties: { feature_type: 'details', lat: 41.4036, lon: 2.1744, wiki_and_media: { wikidata: 'Q48435' } } }] }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ entities: { Q48435: { claims: {
        P625: [{ mainsnak: { datavalue: { value: { latitude: 41.4136, longitude: 2.1744 } } } }],
        P18: [{ mainsnak: { datavalue: { value: 'Wrong place.jpg' } } }],
      } } } }) } as Response)
    await expect(getPlaceImage('wikidata-place-2')).resolves.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('rejects noncommercial Commons licenses even for a linked image', async () => {
    process.env.GEOAPIFY_API_KEY = 'test-key'
    jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce({ ok: true, json: async () => ({ features: [{ properties: { feature_type: 'details', wiki_and_media: { image: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Restricted.jpg' } } }] }) } as Response)
      .mockResolvedValueOnce({ ok: true, json: async () => ({ query: { pages: { '1': { title: 'File:Restricted.jpg', imageinfo: [{ thumburl: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Restricted.jpg', mime: 'image/jpeg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Restricted.jpg', extmetadata: { Artist: { value: 'Jane Doe' }, LicenseShortName: { value: 'CC BY-NC 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-nc/4.0/' } } }] } } } }) } as Response)
    await expect(getPlaceImage('restricted-place-1')).resolves.toBeNull()
  })
})
