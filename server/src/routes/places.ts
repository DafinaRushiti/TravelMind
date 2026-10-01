import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { PlaceProviderError, searchNamedPlaces, searchPlaces } from '../services/place-service'
import { getPlacePhotoFallback } from '../services/place-photo-fallback-service'
import { getGooglePhotoPlaceId } from '../services/google-place-photo-service'
import { DestinationProviderError, resolveDestinationCenter } from '../services/destination-service'
import { AiToolError, executeAiTool } from '../services/ai-tool-service'
import { getTrip, TripServiceError } from '../services/trip-service'
import { nearDestination } from '../services/new-trip-day-service'
import { previewTrip } from '../services/trip-preview-service'

const querySchema = z.object({
  lon: z.string().trim().min(1).transform(Number).pipe(z.number().finite().min(-180).max(180)),
  lat: z.string().trim().min(1).transform(Number).pipe(z.number().finite().min(-90).max(90)),
  category: z.enum(['sights', 'restaurants', 'cafes', 'parks', 'shopping', 'museums', 'beaches']),
}).strict()
const tripSearchQuery = z.object({ category: z.enum(['sights', 'restaurants', 'cafes', 'parks', 'shopping', 'museums', 'beaches']) }).strict()

export const placesRouter = Router()
placesRouter.get('/trip/:tripId', requireAuth, async (request, response) => {
  const tripId = z.string().uuid().safeParse(request.params.tripId)
  const query = tripSearchQuery.safeParse(request.query)
  if (!tripId.success || !query.success) return sendError(response, 400, 'INVALID_TRIP_PLACE_SEARCH', 'Trip or place category is invalid.')
  const { db, userId } = response.locals.auth as AuthContext
  try {
    const trip = await getTrip(db, userId, tripId.data)
    const center = await resolveDestinationCenter(trip.destination_name, trip.destination_country)
    const result = await searchPlaces(center.longitude, center.latitude, query.data.category)
    response.json({ places: result.places.filter(place => nearDestination(place, center)) })
  } catch (cause) {
    if (cause instanceof TripServiceError) return sendError(response, cause.code === 'NOT_FOUND' ? 404 : 502, cause.code === 'NOT_FOUND' ? 'TRIP_NOT_FOUND' : 'TRIP_UNAVAILABLE', 'Trip could not be loaded.')
    if (cause instanceof DestinationProviderError) return sendError(response, cause.code === 'NOT_FOUND' ? 422 : cause.code === 'NOT_CONFIGURED' ? 503 : 502, 'DESTINATION_UNAVAILABLE', 'Trip destination could not be verified.')
    if (cause instanceof PlaceProviderError) return sendError(response, cause.code === 'NOT_CONFIGURED' ? 503 : 502, 'PLACES_UNAVAILABLE', 'Places could not be loaded.')
    return sendError(response, 502, 'PLACES_UNAVAILABLE', 'Places could not be loaded.')
  }
})
const discoverySchema = z.object({
  destination_id: z.string().min(1).max(512),
  destination_name: z.string().min(1).max(200),
  destination_country: z.string().max(120).nullable(),
  start_date: z.string().min(10).max(10),
  end_date: z.string().min(10).max(10),
  category: z.enum(['sights', 'restaurants', 'cafes', 'parks', 'shopping', 'museums', 'beaches']),
}).strict()

placesRouter.post('/discover', requireAuth, async (request, response) => {
  const parsed = discoverySchema.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_DISCOVERY', 'Destination or category is invalid.')
  try {
    const result = await executeAiTool(response.locals.auth as AuthContext, { name: 'discover_destination_places', arguments: parsed.data })
    response.json({ destination: result.destination, places: result.tool === 'discover_destination_places' ? result.places : [] })
  } catch (cause) {
    if (cause instanceof AiToolError) return sendError(response, cause.code === 'UNAUTHORIZED' ? 401 : 400, 'INVALID_DISCOVERY', 'Destination or category is invalid.')
    if (cause instanceof DestinationProviderError) {
      if (cause.code === 'NOT_FOUND') return sendError(response, 400, 'DESTINATION_NOT_VERIFIED', 'Choose and verify a destination again.')
      return sendError(response, cause.code === 'NOT_CONFIGURED' ? 503 : 502, 'DESTINATION_UNAVAILABLE', 'Destination verification is unavailable.')
    }
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'PLACES_NOT_CONFIGURED', 'Place search is not configured.')
    sendError(response, 502, 'PLACES_UNAVAILABLE', 'Place search is temporarily unavailable.')
  }
})
const namedPlaceSchema = discoverySchema.omit({ category: true }).extend({ name: z.string().trim().min(2).max(160) }).strict()
placesRouter.post('/named', requireAuth, async (request, response) => {
  const parsed = namedPlaceSchema.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PLACE_NAME', 'Enter a place name and verified destination.')
  try {
    const verified = await previewTrip(parsed.data)
    const center = verified.destination
    const result = await searchNamedPlaces(center.longitude, center.latitude, parsed.data.name)
    response.json({ places: result.places.filter(place => nearDestination(place, center)) })
  } catch (cause) {
    if (cause instanceof DestinationProviderError) return sendError(response, cause.code === 'NOT_FOUND' ? 400 : cause.code === 'NOT_CONFIGURED' ? 503 : 502, 'DESTINATION_UNAVAILABLE', 'Destination verification is unavailable.')
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'PLACES_NOT_CONFIGURED', 'Place search is not configured.')
    sendError(response, 502, 'PLACES_UNAVAILABLE', 'Named place search is temporarily unavailable.')
  }
})
placesRouter.get('/:id/google-photo', requireAuth, async (request, response) => {
  const parsed = z.string().min(1).max(512).safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PLACE_ID', 'Place ID is invalid.')
  response.set('Cache-Control', 'no-store')
  try { response.json({ googlePlaceId: await getGooglePhotoPlaceId(parsed.data) }) }
  catch { sendError(response, 502, 'PLACE_IMAGE_UNAVAILABLE', 'Place photos are temporarily unavailable.') }
})
placesRouter.get('/:id/image', requireAuth, async (request, response) => {
  const parsed = z.string().min(1).max(512).safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PLACE_ID', 'Place ID is invalid.')
  try { response.json({ image: await getPlacePhotoFallback(parsed.data) }) }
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
