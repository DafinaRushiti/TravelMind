import { Router } from 'express'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { PlaceProviderError, searchPlaces } from '../services/place-service'

const querySchema = z.object({
  lon: z.string().trim().min(1).transform(Number).pipe(z.number().finite().min(-180).max(180)),
  lat: z.string().trim().min(1).transform(Number).pipe(z.number().finite().min(-90).max(90)),
  category: z.enum(['sights', 'restaurants', 'cafes', 'parks']),
}).strict()

export const placesRouter = Router()
placesRouter.get('/search', requireAuth, async (request, response) => {
  const parsed = querySchema.safeParse(request.query)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PLACE_SEARCH', 'Search location or category is invalid.')
  try { response.json(await searchPlaces(parsed.data.lon, parsed.data.lat, parsed.data.category)) }
  catch (cause) {
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'PLACES_NOT_CONFIGURED', 'Place search is not configured.')
    sendError(response, 502, 'PLACES_UNAVAILABLE', 'Place search is temporarily unavailable.')
  }
})
