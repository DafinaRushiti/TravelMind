import { Router, type Response } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { deleteFavorite, FavoriteServiceError, listFavorites, saveFavorite } from '../services/favorite-service'
import { PlaceProviderError } from '../services/place-service'
import { getTrip } from '../services/trip-service'
import { tripError } from './trips'
import { DestinationProviderError, resolveDestinationCenter } from '../services/destination-service'

const page = z.coerce.number().int().min(1).max(100)
const id = z.string().uuid()
const body = z.object({ place_id: z.string().min(1).max(512) }).strict()

function favoriteError(response: Response, cause: unknown) {
  if (cause instanceof FavoriteServiceError && cause.code === 'NOT_FOUND') return sendError(response, 404, 'FAVORITE_NOT_FOUND', 'Saved place not found.')
  if (cause instanceof PlaceProviderError) {
    if (cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'PLACES_NOT_CONFIGURED', 'Place lookup is not configured.')
    if (cause.code === 'NOT_FOUND') return sendError(response, 404, 'PLACE_NOT_FOUND', 'Place could not be verified.')
    return sendError(response, 502, 'PLACES_UNAVAILABLE', 'Place lookup is temporarily unavailable.')
  }
  sendError(response, 502, 'FAVORITES_UNAVAILABLE', 'Saved places are temporarily unavailable.')
}

export const favoritesRouter = Router()
favoritesRouter.use(requireAuth)

favoritesRouter.get('/', async (request, response) => {
  const parsed = page.safeParse(request.query.page ?? '1')
  if (!parsed.success) return sendError(response, 400, 'INVALID_PAGE', 'Page must be between 1 and 100.')
  const tripId = request.query.trip_id === undefined ? null : id.safeParse(request.query.trip_id)
  if (tripId && !tripId.success) return sendError(response, 400, 'INVALID_TRIP_ID', 'Trip ID is invalid.')
  const { db, userId } = response.locals.auth as AuthContext
  let center: Awaited<ReturnType<typeof resolveDestinationCenter>> | undefined
  if (tripId) {
    let trip: Awaited<ReturnType<typeof getTrip>>
    try { trip = await getTrip(db, userId, tripId.data) } catch (cause) { return tripError(response, cause) }
    try { center = await resolveDestinationCenter(trip.destination_name, trip.destination_country) }
    catch (cause) {
      if (cause instanceof DestinationProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'DESTINATIONS_NOT_CONFIGURED', 'Destination lookup is not configured.')
      if (cause instanceof DestinationProviderError && cause.code === 'NOT_FOUND') return sendError(response, 422, 'DESTINATION_UNRESOLVED', 'Trip destination could not be verified.')
      return sendError(response, 502, 'DESTINATIONS_UNAVAILABLE', 'Destination lookup is temporarily unavailable.')
    }
  }
  try { response.json(await listFavorites(db, userId, parsed.data, center)) } catch (cause) { favoriteError(response, cause) }
})

favoritesRouter.post('/', async (request, response) => {
  const parsed = body.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_FAVORITE', 'A valid Geoapify place ID is required.')
  const { db } = response.locals.auth as AuthContext
  try { response.status(201).json({ favorite: await saveFavorite(db, parsed.data.place_id) }) } catch (cause) { favoriteError(response, cause) }
})

favoritesRouter.delete('/:id', async (request, response) => {
  const parsed = id.safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_FAVORITE_ID', 'Invalid saved-place ID.')
  const { db } = response.locals.auth as AuthContext
  try { await deleteFavorite(db, parsed.data); response.status(204).send() } catch (cause) { favoriteError(response, cause) }
})
