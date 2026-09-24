import { Router } from 'express'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { PlaceProviderError, searchPlaces } from '../services/place-service'
import { getPlaceImage } from '../services/place-image-service'

const querySchema = z.object({
  lon: z.string().trim().min(1).transform(Number).pipe(z.number().finite().min(-180).max(180)),
  lat: z.string().trim().min(1).transform(Number).pipe(z.number().finite().min(-90).max(90)),
  category: z.enum(['sights', 'restaurants', 'cafes', 'parks']),
}).strict()

export const placesRouter = Router()
placesRouter.get('/:id/image', requireAuth, async (request, response) => {
  const parsed = z.string().min(1).max(512).safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PLACE_ID', 'Place ID is invalid.')
  try { response.json({ image: await getPlaceImage(parsed.data) }) }
  catch (cause) {
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'PLACES_NOT_CONFIGURED', 'Place images are not configured.')
    sendError(response, 502, 'PLACE_IMAGE_UNAVAILABLE', 'Place image is temporarily unavailable.')
  }
})
placesRouter.get('/search', requireAuth, async (request, response) => {
  const parsed = querySchema.safeParse(request.query)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PLACE_SEARCH', 'Search location or category is invalid.')
  try { response.json(await searchPlaces(parsed.data.lon, parsed.data.lat, parsed.data.category)) }
  catch (cause) {
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'PLACES_NOT_CONFIGURED', 'Place search is not configured.')
    sendError(response, 502, 'PLACES_UNAVAILABLE', 'Place search is temporarily unavailable.')
  }
})
