import { getPlacePhotoFallback } from './place-photo-fallback-service'
import { getPlaceImage } from './place-image-service'
import { getPexelsPlaceImage } from './pexels-place-image-service'
jest.mock('./place-image-service')
jest.mock('./pexels-place-image-service')
beforeEach(() => jest.resetAllMocks())
it('retains a matched image without requesting stock photography', async () => {
  jest.mocked(getPlaceImage).mockResolvedValue({ sourceName: 'Wikimedia Commons' } as Awaited<ReturnType<typeof getPlaceImage>>)
  expect(await getPlacePhotoFallback('place')).toEqual({ sourceName: 'Wikimedia Commons' })
  expect(getPexelsPlaceImage).not.toHaveBeenCalled()
})
it.each([false, true])('uses labelled inspiration when matching is absent or unavailable (%s)', async failure => {
  if (failure) jest.mocked(getPlaceImage).mockRejectedValue(new Error('provider down'))
  else jest.mocked(getPlaceImage).mockResolvedValue(null)
  jest.mocked(getPexelsPlaceImage).mockResolvedValue({ label: 'Travel inspiration for Paris' } as Awaited<ReturnType<typeof getPexelsPlaceImage>>)
  expect(await getPlacePhotoFallback('place')).toEqual({ label: 'Travel inspiration for Paris' })
})
it('returns a null result for the local illustration when both providers fail', async () => {
  jest.mocked(getPlaceImage).mockRejectedValue(new Error('down'))
  jest.mocked(getPexelsPlaceImage).mockRejectedValue(new Error('down'))
  await expect(getPlacePhotoFallback('place')).resolves.toBeNull()
})
