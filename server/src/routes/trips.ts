import { Router, type Response } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { reviewTripDay, addReviewedTripDay, createTrip, createTripWithDays, deleteTrip, getTrip, listTrips, TripServiceError, updateTrip } from '../services/trip-service'
import { DestinationProviderError } from '../services/destination-service'
import { previewDates, previewTrip } from '../services/trip-preview-service'
import { getPexelsDestinationImage } from '../services/pexels-place-image-service'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
})
const fieldsObject = z.object({
  title: z.string().trim().min(1).max(160),
  destination_name: z.string().trim().min(1).max(160),
  destination_country: z.string().trim().min(1).max(120).nullable(),
  destination_timezone: z.string().trim().min(1).max(80),
  start_date: date, end_date: date,
}).strict()
const fields = fieldsObject.refine(value => value.end_date >= value.start_date)
const verifiedCreateBody = z.object({
  title: z.string().trim().min(1).max(160),
  destination_id: z.string().trim().min(1).max(512),
  destination_name: z.string().trim().min(1).max(200),
  destination_country: z.string().trim().min(1).max(120).nullable(),
  start_date: date, end_date: date,
}).strict()
const updateBody = fieldsObject.extend({
  expected_revision: z.number().int().nonnegative(),
  status: z.enum(['draft', 'upcoming', 'active', 'completed']),
}).refine(value => value.end_date >= value.start_date)
const deleteBody = z.object({ expected_revision: z.number().int().nonnegative() }).strict()
const id = z.string().uuid()
const page = z.coerce.number().int().min(1).max(100)

export function tripError(response: Response, cause: unknown) {
  if (cause instanceof TripServiceError) {
    if (cause.code === 'NOT_FOUND') return sendError(response, 404, 'TRIP_NOT_FOUND', 'Trip not found.')
    if (cause.code === 'CONFLICT') return sendError(response, 409, 'TRIP_CONFLICT', 'Trip changed or dates conflict with planned days. Refresh and try again.')
    if (cause.code === 'INVALID_TRIP') return sendError(response, 400, 'INVALID_TRIP', 'Trip details are invalid.')
  }
  sendError(response, 502, 'TRIP_UNAVAILABLE', 'Trip data is temporarily unavailable.')
}

export const tripsRouter = Router()
tripsRouter.use(requireAuth)

tripsRouter.get('/', async (request, response) => {
  const parsed = page.safeParse(request.query.page ?? '1')
  if (!parsed.success) return sendError(response, 400, 'INVALID_PAGE', 'Page must be between 1 and 100.')
  const { db, userId } = response.locals.auth as AuthContext
  try { response.json(await listTrips(db, userId, parsed.data)) } catch (cause) { tripError(response, cause) }
})

tripsRouter.get('/:id', async (request, response) => {
  const parsed = id.safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_TRIP_ID', 'Invalid trip ID.')
  const { db, userId } = response.locals.auth as AuthContext
  try { response.json({ trip: await getTrip(db, userId, parsed.data) }) } catch (cause) { tripError(response, cause) }
})

tripsRouter.get('/:id/image', async (request, response) => {
  const parsed = id.safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_TRIP_ID', 'Invalid trip ID.')
  const { db, userId } = response.locals.auth as AuthContext
  try {
    const trip = await getTrip(db, userId, parsed.data)
    response.json({ image: await getPexelsDestinationImage(trip.destination_name, trip.destination_country) })
  } catch (cause) {
    if (cause instanceof TripServiceError) return tripError(response, cause)
    sendError(response, 502, 'TRIP_IMAGE_UNAVAILABLE', 'Destination photo is temporarily unavailable.')
  }
})

tripsRouter.post('/', async (request, response) => {
  const parsed = fields.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_TRIP', 'Trip details are invalid.')
  const { db } = response.locals.auth as AuthContext
  try { response.status(201).json({ trip: await createTrip(db, parsed.data) }) } catch (cause) { tripError(response, cause) }
})

tripsRouter.post('/verified', async (request, response) => {
  const parsed = verifiedCreateBody.safeParse(request.body)
  if (!parsed.success || !previewDates(parsed.data.start_date, parsed.data.end_date)) return sendError(response, 400, 'INVALID_TRIP', 'Choose a verified city and valid dates for a trip of at most 366 days.')
  const { db } = response.locals.auth as AuthContext
  try {
    const preview = await previewTrip(parsed.data)
    const trip = await createTripWithDays(db, {
      title: parsed.data.title,
      destination_name: preview.destination.name,
      destination_country: preview.destination.country,
      destination_timezone: preview.destination.timezone,
      start_date: parsed.data.start_date, end_date: parsed.data.end_date,
    })
    response.status(201).json({ trip })
  } catch (cause) {
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_FOUND') return sendError(response, 400, 'DESTINATION_NOT_VERIFIED', 'Choose a city from the destination results and try again.')
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'DESTINATIONS_NOT_CONFIGURED', 'Destination verification is not configured.')
    if (cause instanceof DestinationProviderError) return sendError(response, 502, 'DESTINATIONS_UNAVAILABLE', 'Destination verification is temporarily unavailable.')
    tripError(response, cause)
  }
})

tripsRouter.put('/:id', async (request, response) => {
  const tripId = id.safeParse(request.params.id)
  const parsed = updateBody.safeParse(request.body)
  if (!tripId.success || !parsed.success) return sendError(response, 400, 'INVALID_TRIP', 'Trip details are invalid.')
  const { expected_revision, status, ...tripFields } = parsed.data
  const { db } = response.locals.auth as AuthContext
  try { response.json({ trip: await updateTrip(db, tripId.data, expected_revision, tripFields, status) }) } catch (cause) { tripError(response, cause) }
})

tripsRouter.delete('/:id', async (request, response) => {
  const tripId = id.safeParse(request.params.id)
  const parsed = deleteBody.safeParse(request.body)
  if (!tripId.success || !parsed.success) return sendError(response, 400, 'INVALID_TRIP', 'Trip ID and revision are required.')
  const { db } = response.locals.auth as AuthContext
  try { await deleteTrip(db, tripId.data, parsed.data.expected_revision); response.status(204).send() } catch (cause) { tripError(response, cause) }
})


tripsRouter.post('/:id/day-review', async (request, response) => {
  const tripId = id.safeParse(request.params.id)
  const body = z.object({ date }).strict().safeParse(request.body)
  if (!tripId.success || !body.success) return sendError(response, 400, 'INVALID_DAY', 'Choose a valid date.')
  const { db, userId } = response.locals.auth as AuthContext
  try { response.json({ review: await reviewTripDay(db, userId, tripId.data, body.data.date) }) } catch (cause) { tripError(response, cause) }
})
tripsRouter.post('/:id/reviewed-days', async (request, response) => {
  const tripId = id.safeParse(request.params.id)
  const body = z.object({ date, expected_revision: z.number().int().nonnegative(), extend: z.boolean() }).strict().safeParse(request.body)
  if (!tripId.success || !body.success) return sendError(response, 400, 'INVALID_DAY', 'Review a valid day before confirming.')
  const { db } = response.locals.auth as AuthContext
  try { response.status(201).json(await addReviewedTripDay(db, tripId.data, body.data.expected_revision, body.data.date, body.data.extend)) } catch (cause) { tripError(response, cause) }
})
