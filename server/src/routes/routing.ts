import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { getItinerary } from '../services/itinerary-service'
import { RoutingProviderError, walkingRoute } from '../services/routing-service'
import { tripError } from './trips'

export const routingRouter = Router()
routingRouter.get('/trips/:tripId/days/:dayId/route', requireAuth, async (request, response) => {
  const tripId = z.string().uuid().safeParse(request.params.tripId)
  const dayId = z.string().uuid().safeParse(request.params.dayId)
  if (!tripId.success || !dayId.success) return sendError(response, 400, 'INVALID_ROUTE', 'Trip or day ID is invalid.')
  const { db, userId } = response.locals.auth as AuthContext
  let day
  try {
    const itinerary = await getItinerary(db, userId, tripId.data)
    day = itinerary.days.find(value => value.id === dayId.data)
  } catch (cause) { return tripError(response, cause) }
  if (!day) return sendError(response, 404, 'DAY_NOT_FOUND', 'Trip day not found.')
  const stops = day.items.filter(item => item.place_longitude !== null && item.place_latitude !== null)
  if (stops.length < 2) return response.json({ route: null })
  if (stops.length > 25) return sendError(response, 422, 'TOO_MANY_STOPS', 'Walking route supports up to 25 place stops per day.')
  try {
    const route = await walkingRoute(stops.map(item => [item.place_longitude!, item.place_latitude!]))
    response.json({ route: { ...route, stopIds: stops.map(item => item.id), provider: 'Mapbox' } })
  } catch (cause) {
    if (cause instanceof RoutingProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'ROUTING_NOT_CONFIGURED', 'Walking routes are not configured.')
    sendError(response, 502, 'ROUTING_UNAVAILABLE', 'Walking route is temporarily unavailable.')
  }
})
