import { getPexelsPlaceImage, getPexelsDestinationImage, pexelsCacheMetrics } from './pexels-place-image-service'

jest.mock('./place-service', () => ({ ...jest.requireActual('./place-service'), getPlaceDetails: jest.fn().mockResolvedValue({ name: 'Small Monument', address: 'Barcelona, Spain' }) }))
const original = process.env.PEXELS_API_KEY
it('shares cached destination photos across trips to the same city and country', async () => {
  process.env.PEXELS_API_KEY = 'pexels-test'
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ photos: [{ photographer: 'Author', photographer_url: 'https://www.pexels.com/@author', url: 'https://www.pexels.com/photo/2', src: { landscape: 'https://images.pexels.com/2.jpg', large: 'https://images.pexels.com/2.jpg' } }] }) })
  const first = await getPexelsDestinationImage('Milan', 'Italy')
  expect(first).toMatchObject({ label: 'Travel inspiration for Milan, Italy', credit: 'Author' })
  expect(await getPexelsDestinationImage('Milan', 'Italy')).toEqual(first)
  expect(global.fetch).toHaveBeenCalledTimes(1)
})
afterEach(() => { if (original === undefined) delete process.env.PEXELS_API_KEY; else process.env.PEXELS_API_KEY = original; jest.restoreAllMocks() })

it('returns an attributed travel image and keeps the key in the authorization header', async () => {
  process.env.PEXELS_API_KEY = 'pexels-test'
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ photos: [{
    alt: 'Barcelona street', photographer: 'Photo Author', photographer_url: 'https://www.pexels.com/@author',
    url: 'https://www.pexels.com/photo/1', src: { landscape: 'https://images.pexels.com/photo.jpg', large: 'https://images.pexels.com/large.jpg' },
  }] }) })
  await expect(getPexelsPlaceImage('pexels-1')).resolves.toMatchObject({ credit: 'Photo Author', label: 'Travel inspiration for Barcelona, Spain' })
  expect((jest.mocked(global.fetch).mock.calls[0][0] as URL).searchParams.get('query')).toBe('Barcelona, Spain city travel')
  expect(global.fetch).toHaveBeenCalledWith(expect.objectContaining({ hostname: 'api.pexels.com' }), expect.objectContaining({ headers: { Authorization: 'pexels-test' } }))
})

it('coalesces simultaneous requests for the same destination and records the avoided call', async () => {
  process.env.PEXELS_API_KEY = 'pexels-test'
  const before = pexelsCacheMetrics()
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ photos: [{ photographer: 'Author', photographer_url: 'https://www.pexels.com/@author', url: 'https://www.pexels.com/photo/3', src: { landscape: 'https://images.pexels.com/3.jpg', large: 'https://images.pexels.com/3.jpg' } }] }) })
  const [first, second] = await Promise.all([getPexelsDestinationImage('Naples', 'Italy'), getPexelsDestinationImage('Naples', 'Italy')])
  expect(first).toEqual(second)
  expect(global.fetch).toHaveBeenCalledTimes(1)
  expect(pexelsCacheMetrics().joined - before.joined).toBe(1)
  expect(pexelsCacheMetrics().upstreamCalls - before.upstreamCalls).toBe(1)
})
