import { getPlaceImage } from './place-image-service'
import { getPexelsPlaceImage } from './pexels-place-image-service'

export async function getPlacePhotoFallback(placeId: string) {
  const matched = await getPlaceImage(placeId).catch(() => null)
  if (matched) return matched
  // Destination inspiration remains explicitly labelled; it is not venue evidence.
  return getPexelsPlaceImage(placeId).catch(() => null)
}
