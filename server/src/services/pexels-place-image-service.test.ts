import { getPexelsPlaceImage, getPexelsDestinationImage } from './pexels-place-image-service'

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
  expect(global.fetch).toHaveBeenCalledWith(expect.objectContaining({ hostname: 'api.pexels.com' }), expect.objectContaining({ headers: { Authorization: 'pexels-test' } }))
})
