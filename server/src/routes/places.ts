import { Router } from 'express'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { PlaceProviderError, searchPlaces } from '../services/place-service'
import { getPlaceImage } from '../services/place-image-service'
import { previewTrip } from '../services/trip-preview-service'
import { DestinationProviderError } from '../services/destination-service'

const querySchema = z.object({
  lon: z.string().trim().min(1).transform(Number).pipe(z.number().finite().min(-180).max(180)),
  lat: z.string().trim().min(1).transform(Number).pipe(z.number().finite().min(-90).max(90)),
  category: z.enum(['sights', 'restaurants', 'cafes', 'parks']),
}).strict()

export const placesRouter = Router()
const discoverySchema = z.object({
  destination_id: z.string().min(1).max(512),
  destination_name: z.string().min(1).max(200),
  destination_country: z.string().max(120).nullable(),
  start_date: z.string().min(10).max(10),
  end_date: z.string().min(10).max(10),
  category: z.enum(['sights', 'restaurants', 'cafes', 'parks']),
}).strict()

placesRouter.post('/discover', requireAuth, async (request, response) => {
  const parsed = discoverySchema.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_DISCOVERY', 'Destination or category is invalid.')
  try {
    const preview = await previewTrip(parsed.data)
    const result = await searchPlaces(preview.destination.longitude, preview.destination.latitude, parsed.data.category)
    response.json({ destination: preview.destination, places: result.places })
  } catch (cause) {
    if (cause instanceof DestinationProviderError) {
      if (cause.code === 'NOT_FOUND') return sendError(response, 400, 'DESTINATION_NOT_VERIFIED', 'Choose and verify a destination again.')
      return sendError(response, cause.code === 'NOT_CONFIGURED' ? 503 : 502, 'DESTINATION_UNAVAILABLE', 'Destination verification is unavailable.')
    }
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'PLACES_NOT_CONFIGURED', 'Place search is not configured.')
    sendError(response, 502, 'PLACES_UNAVAILABLE', 'Place search is temporarily unavailable.')
  }
})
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
