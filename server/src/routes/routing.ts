import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { getItinerary } from '../services/itinerary-service'
import { RoutingProviderError, walkingDirections, walkingRoute } from '../services/routing-service'
import { tripError } from './trips'
import { getTripOrigin } from '../services/trip-origin-service'

export const routingRouter = Router()
routingRouter.get('/trips/:tripId/days/:dayId/route', requireAuth, async (request, response) => {
  const tripId = z.string().uuid().safeParse(request.params.tripId)
  const dayId = z.string().uuid().safeParse(request.params.dayId)
  if (!tripId.success || !dayId.success) return sendError(response, 400, 'INVALID_ROUTE', 'Trip or day ID is invalid.')
  const { db, userId } = response.locals.auth as AuthContext
  let day
  let origin: Awaited<ReturnType<typeof getTripOrigin>> = null
  try {
    const itinerary = await getItinerary(db, userId, tripId.data)
    day = itinerary.days.find(value => value.id === dayId.data)
    origin = await getTripOrigin(db, userId, tripId.data)
  } catch (cause) { return tripError(response, cause) }
  if (!day) return sendError(response, 404, 'DAY_NOT_FOUND', 'Trip day not found.')
  const stops = day.items.filter(item => item.place_longitude !== null && item.place_latitude !== null)
  if (stops.length + (origin ? 1 : 0) < 2) return response.json({ route: null, origin })
  try {
    const coordinates: [number, number][] = [...(origin ? [[origin.longitude, origin.latitude] as [number, number]] : []), ...stops.map(item => [item.place_longitude!, item.place_latitude!] as [number, number]), ...(origin?.return_to_origin ? [[origin.longitude, origin.latitude] as [number, number]] : [])]
    const route = await walkingRoute(coordinates)
    response.json({ route: { ...route, stopIds: stops.map(item => item.id), provider: 'Mapbox' }, origin })
  } catch (cause) {
    if (cause instanceof RoutingProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'ROUTING_NOT_CONFIGURED', 'Walking routes are not configured.')
    sendError(response, 502, 'ROUTING_UNAVAILABLE', 'Walking route is temporarily unavailable.')
  }
})

const directionsBody = z.object({
  target_item_id: z.string().uuid(),
  position: z.object({ latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180) }).strict(),
}).strict()

routingRouter.post('/trips/:tripId/days/:dayId/directions', requireAuth, async (request, response) => {
  const tripId = z.string().uuid().safeParse(request.params.tripId)
  const dayId = z.string().uuid().safeParse(request.params.dayId)
  const body = directionsBody.safeParse(request.body)
  if (!tripId.success || !dayId.success || !body.success) return sendError(response, 400, 'INVALID_DIRECTIONS', 'Choose a mapped stop and a valid current position.')
  const { db, userId } = response.locals.auth as AuthContext
  let day: Awaited<ReturnType<typeof getItinerary>>['days'][number] | undefined
  try { day = (await getItinerary(db, userId, tripId.data)).days.find(value => value.id === dayId.data) }
  catch (cause) { return tripError(response, cause) }
  if (!day) return sendError(response, 404, 'DAY_NOT_FOUND', 'Trip day not found.')
  const stop = day.items.find(item => item.id === body.data.target_item_id)
  if (!stop || stop.place_longitude === null || stop.place_latitude === null) return sendError(response, 404, 'STOP_NOT_FOUND', 'Mapped stop not found on this trip day.')
  try {
    const directions = await walkingDirections([body.data.position.longitude, body.data.position.latitude], [stop.place_longitude, stop.place_latitude])
    response.json({ directions, destination: { id: stop.id, name: stop.title, latitude: stop.place_latitude, longitude: stop.place_longitude } })
  } catch (cause) {
    console.info(JSON.stringify({ event: 'walking_directions_failed', requestId: response.locals.requestId,
      code: cause instanceof RoutingProviderError ? cause.code : 'UNEXPECTED',
      reason: cause instanceof RoutingProviderError ? cause.reason : undefined,
      status: cause instanceof RoutingProviderError ? cause.status : undefined }))
    if (cause instanceof RoutingProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'ROUTING_NOT_CONFIGURED', 'Walking directions are not configured.')
    if (cause instanceof RoutingProviderError && cause.code === 'TOO_FAR') return sendError(response, 422, 'WALKING_POSITION_TOO_FAR', 'Your reported location is over 100 km from this stop. Check your device location or use the day map to preview your trip.')
    if (cause instanceof RoutingProviderError && cause.code === 'NO_ROUTE') return sendError(response, 422, 'WALKING_ROUTE_NOT_FOUND', 'Mapbox could not find a walkable connection from your reported location to this stop. Check your position or use the day map.')
    sendError(response, 502, 'ROUTING_UNAVAILABLE', 'Walking directions are temporarily unavailable.')
  }
})
