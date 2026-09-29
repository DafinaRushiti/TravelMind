import { ItemScheduleError, previewItemSchedule, reviewedScheduleSchema, saveItemSchedule } from '../services/item-edit-schedule-service'
import { RoutingProviderError } from '../services/routing-service'
import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { addPlaceToDay, createDay, createItem, deleteDay, deleteItem, getItinerary, moveItem, setItemFixed, TripPlaceError, updateDay, updateItem } from '../services/itinerary-service'
import { tripError } from './trips'
import { PlaceProviderError } from '../services/place-service'
import { DestinationProviderError } from '../services/destination-service'

const id = z.string().uuid()
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
})
const revision = z.number().int().nonnegative()
const dayBody = z.object({ date, expected_revision: revision }).strict()
const deleteBody = z.object({ expected_revision: revision }).strict()
const itemFields = z.object({
  title: z.string().trim().min(1).max(160),
  start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  duration_minutes: z.number().int().positive().nullable(),
  notes: z.string().max(4000).nullable(),
  expected_revision: revision,
}).strict()
const moveBody = z.object({ target_day_id: id, target_position: z.number().int().nonnegative(), expected_revision: revision }).strict()
const placeBody = z.object({ place_id: z.string().min(1).max(512), expected_revision: revision }).strict()
const fixedBody = z.object({ is_fixed: z.boolean(), expected_revision: revision }).strict()

export const itineraryRouter = Router()

itineraryRouter.get('/trips/:tripId/itinerary', requireAuth, async (request, response) => {
  const tripId = id.safeParse(request.params.tripId)
  if (!tripId.success) return sendError(response, 400, 'INVALID_TRIP_ID', 'Invalid trip ID.')
  const { db, userId } = response.locals.auth as AuthContext
  try { response.json(await getItinerary(db, userId, tripId.data)) } catch (cause) { tripError(response, cause) }
})
itineraryRouter.post('/trips/:tripId/days', requireAuth, async (request, response) => {
  const tripId = id.safeParse(request.params.tripId)
  const body = dayBody.safeParse(request.body)
  if (!tripId.success || !body.success) return sendError(response, 400, 'INVALID_DAY', 'Trip day details are invalid.')
  const { db } = response.locals.auth as AuthContext
  try { response.status(201).json({ day: await createDay(db, tripId.data, body.data.expected_revision, body.data.date) }) } catch (cause) { tripError(response, cause) }
})
itineraryRouter.put('/trip-days/:dayId', requireAuth, async (request, response) => {
  const dayId = id.safeParse(request.params.dayId)
  const body = dayBody.safeParse(request.body)
  if (!dayId.success || !body.success) return sendError(response, 400, 'INVALID_DAY', 'Trip day details are invalid.')
  const { db } = response.locals.auth as AuthContext
  try { response.json({ day: await updateDay(db, dayId.data, body.data.expected_revision, body.data.date) }) } catch (cause) { tripError(response, cause) }
})
itineraryRouter.delete('/trip-days/:dayId', requireAuth, async (request, response) => {
  const dayId = id.safeParse(request.params.dayId)
  const body = deleteBody.safeParse(request.body)
  if (!dayId.success || !body.success) return sendError(response, 400, 'INVALID_DAY', 'Trip day revision is required.')
  const { db } = response.locals.auth as AuthContext
  try { await deleteDay(db, dayId.data, body.data.expected_revision); response.status(204).send() } catch (cause) { tripError(response, cause) }
})
itineraryRouter.post('/trip-days/:dayId/items', requireAuth, async (request, response) => {
  const dayId = id.safeParse(request.params.dayId)
  const body = itemFields.safeParse(request.body)
  if (!dayId.success || !body.success) return sendError(response, 400, 'INVALID_ITEM', 'Itinerary item details are invalid.')
  const { expected_revision, ...fields } = body.data
  const { db } = response.locals.auth as AuthContext
  try { response.status(201).json({ item: await createItem(db, dayId.data, expected_revision, fields) }) } catch (cause) { tripError(response, cause) }
})
itineraryRouter.put('/trip-items/:itemId', requireAuth, async (request, response) => {
  const itemId = id.safeParse(request.params.itemId)
  const body = itemFields.safeParse(request.body)
  if (!itemId.success || !body.success) return sendError(response, 400, 'INVALID_ITEM', 'Itinerary item details are invalid.')
  const { expected_revision, ...fields } = body.data
  const { db } = response.locals.auth as AuthContext
  try { response.json({ item: await updateItem(db, itemId.data, expected_revision, fields) }) } catch (cause) { tripError(response, cause) }
})
const scheduleBody = itemFields.extend({ reviewed_schedule: reviewedScheduleSchema.optional() })
itineraryRouter.post('/trip-items/:itemId/edit-preview', requireAuth, async (request, response) => {
  const itemId = id.safeParse(request.params.itemId)
  const body = itemFields.safeParse(request.body)
  if (!itemId.success || !body.success) return sendError(response, 400, 'INVALID_ITEM', 'Itinerary item details are invalid.')
  const { expected_revision, ...fields } = body.data
  const { db, userId } = response.locals.auth as AuthContext
  try { response.json(await previewItemSchedule(db, userId, itemId.data, expected_revision, fields)) }
  catch (cause) {
    if (cause instanceof ItemScheduleError) return sendError(response, 422, 'ITEM_SCHEDULE_CONFLICT', cause.message)
    if (cause instanceof RoutingProviderError) return sendError(response, 503, 'WALKING_UNAVAILABLE', 'Walking time could not be checked. Try again; your saved itinerary is unchanged.')
    tripError(response, cause)
  }
})
itineraryRouter.put('/trip-items/:itemId/schedule', requireAuth, async (request, response) => {
  const itemId = id.safeParse(request.params.itemId)
  const body = scheduleBody.safeParse(request.body)
  if (!itemId.success || !body.success) return sendError(response, 400, 'INVALID_ITEM', 'Review the schedule before saving.')
  const { expected_revision, reviewed_schedule, ...fields } = body.data
  const { db, userId } = response.locals.auth as AuthContext
  try { response.json(await saveItemSchedule(db, userId, itemId.data, expected_revision, fields, reviewed_schedule)) }
  catch (cause) {
    if (cause instanceof ItemScheduleError) return sendError(response, 422, 'ITEM_SCHEDULE_CONFLICT', cause.message)
    if (cause instanceof RoutingProviderError) return sendError(response, 503, 'WALKING_UNAVAILABLE', 'Walking time could not be checked. Review again; your saved itinerary is unchanged.')
    tripError(response, cause)
  }
})
itineraryRouter.delete('/trip-items/:itemId', requireAuth, async (request, response) => {
  const itemId = id.safeParse(request.params.itemId)
  const body = deleteBody.safeParse(request.body)
  if (!itemId.success || !body.success) return sendError(response, 400, 'INVALID_ITEM', 'Itinerary item revision is required.')
  const { db } = response.locals.auth as AuthContext
  try { await deleteItem(db, itemId.data, body.data.expected_revision); response.status(204).send() } catch (cause) { tripError(response, cause) }
})
itineraryRouter.post('/trip-items/:itemId/move', requireAuth, async (request, response) => {
  const itemId = id.safeParse(request.params.itemId)
  const body = moveBody.safeParse(request.body)
  if (!itemId.success || !body.success) return sendError(response, 400, 'INVALID_MOVE', 'Item move details are invalid.')
  const { db } = response.locals.auth as AuthContext
  try { response.json({ item: await moveItem(db, itemId.data, body.data.target_day_id, body.data.target_position, body.data.expected_revision) }) } catch (cause) { tripError(response, cause) }
})
itineraryRouter.put('/trip-items/:itemId/fixed', requireAuth, async (request, response) => {
  const itemId = id.safeParse(request.params.itemId)
  const body = fixedBody.safeParse(request.body)
  if (!itemId.success || !body.success) return sendError(response, 400, 'INVALID_FIXED_STOP', 'Fixed-stop choice and trip revision are required.')
  const { db } = response.locals.auth as AuthContext
  try { response.json({ item: await setItemFixed(db, itemId.data, body.data.expected_revision, body.data.is_fixed) }) }
  catch (cause) { tripError(response, cause) }
})
itineraryRouter.post('/trip-days/:dayId/places', requireAuth, async (request, response) => {
  const dayId = id.safeParse(request.params.dayId)
  const body = placeBody.safeParse(request.body)
  if (!dayId.success || !body.success) return sendError(response, 400, 'INVALID_PLACE_ITEM', 'Place ID and trip revision are required.')
  const { db, userId } = response.locals.auth as AuthContext
  try { response.status(201).json({ item: await addPlaceToDay(db, userId, dayId.data, body.data.expected_revision, body.data.place_id) }) }
  catch (cause) {
    if (cause instanceof TripPlaceError) return sendError(response, 422, 'PLACE_OUTSIDE_DESTINATION', 'Choose a place near this trip destination.')
    if (cause instanceof DestinationProviderError) {
      if (cause.code === 'NOT_FOUND') return sendError(response, 422, 'DESTINATION_UNRESOLVED', 'Trip destination could not be verified.')
      return sendError(response, cause.code === 'NOT_CONFIGURED' ? 503 : 502, 'DESTINATION_UNAVAILABLE', 'Destination verification is unavailable.')
    }
    if (cause instanceof PlaceProviderError) {
      if (cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'PLACES_NOT_CONFIGURED', 'Place lookup is not configured.')
      if (cause.code === 'NOT_FOUND') return sendError(response, 404, 'PLACE_NOT_FOUND', 'Place could not be verified.')
      return sendError(response, 502, 'PLACES_UNAVAILABLE', 'Place lookup is temporarily unavailable.')
    }
    tripError(response, cause)
  }
})
