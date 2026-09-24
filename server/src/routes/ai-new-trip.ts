import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { aiConfigured } from '../services/ai-service'
import { AiUsageError, finishAiUsage, reserveAiUsage } from '../services/ai-usage-service'
import { DestinationProviderError } from '../services/destination-service'
import { NewTripDayError, generateNewTripDay, nearDestination, validateNewTripDay } from '../services/new-trip-day-service'
import { getPlaceDetails, PlaceProviderError } from '../services/place-service'
import { previewTrip } from '../services/trip-preview-service'
import { applyNewTripProposal, createMultiDayTripProposal, createNewTripProposal, getNewTripProposal, NewTripProposalError } from '../services/new-trip-proposal-service'
import { executeAiTool } from '../services/ai-tool-service'
import { walkingRoute } from '../services/routing-service'

const bodySchema = z.object({
  destination_id: z.string().min(1).max(512), destination_name: z.string().min(1).max(200),
  destination_country: z.string().max(120).nullable(), start_date: z.string(), end_date: z.string(),
  day_date: z.string(), place_ids: z.array(z.string().min(1).max(512)).min(1).max(4),
  preferences: z.string().max(500).default(''),
}).strict().refine(value => new Set(value.place_ids).size === value.place_ids.length)

export const aiNewTripRouter = Router()
aiNewTripRouter.use(requireAuth)

const proposalBody = z.object({
  title: z.string().trim().min(1).max(160),
  destination_id: z.string().min(1).max(512), destination_name: z.string().min(1).max(200),
  destination_country: z.string().max(120).nullable(), start_date: z.string(), end_date: z.string(),
  day_date: z.string(), items: z.array(z.object({
    place_id: z.string().min(1).max(512), start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    duration_minutes: z.number().int().min(15).max(240),
  }).strict()).min(1).max(4),
}).strict()
const proposalId = z.string().uuid()
const multiDayBody = z.object({
  title: z.string().trim().min(1).max(160), destination_id: z.string().min(1).max(512),
  destination_name: z.string().min(1).max(200), destination_country: z.string().max(120).nullable(),
  start_date: z.string(), end_date: z.string(),
  days: z.array(z.object({ date: z.string(), items: z.array(z.object({
    place_id: z.string().min(1).max(512), start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    duration_minutes: z.number().int().min(15).max(240),
  }).strict()).min(1).max(4) }).strict()).min(1).max(20),
}).strict().refine(value => value.days.reduce((count, day) => count + day.items.length, 0) <= 20)
  .refine(value => new Set(value.days.map(day => day.date)).size === value.days.length)
  .refine(value => { const ids = value.days.flatMap(day => day.items.map(item => item.place_id)); return new Set(ids).size === ids.length })

function proposalError(response: Parameters<typeof sendError>[0], cause: unknown) {
  if (cause instanceof NewTripProposalError) {
    if (cause.code === 'NOT_FOUND') return sendError(response, 404, 'NEW_TRIP_PROPOSAL_NOT_FOUND', 'Proposal not found.')
    if (cause.code === 'EXPIRED') return sendError(response, 410, 'NEW_TRIP_PROPOSAL_EXPIRED', 'This preview expired. Prepare a new one.')
    if (cause.code === 'INVALID') return sendError(response, 400, 'NEW_TRIP_PROPOSAL_INVALID', 'Proposal details are invalid.')
  }
  return sendError(response, 502, 'NEW_TRIP_PROPOSAL_UNAVAILABLE', 'Proposal storage is temporarily unavailable.')
}

aiNewTripRouter.post('/proposals', async (request, response) => {
  const parsed = proposalBody.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_NEW_TRIP_PROPOSAL', 'Trip or planned stops are invalid.')
  const auth = response.locals.auth as AuthContext
  const { db } = auth
  let preview: Awaited<ReturnType<typeof previewTrip>>
  try { preview = await previewTrip(parsed.data) }
  catch (cause) {
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_FOUND') return sendError(response, 400, 'DESTINATION_NOT_VERIFIED', 'Choose and verify a destination again.')
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'DESTINATION_NOT_CONFIGURED', 'Destination verification is not configured.')
    return sendError(response, 502, 'DESTINATION_UNAVAILABLE', 'Destination verification is unavailable.')
  }
  if (!preview.days.some(day => day.date === parsed.data.day_date)) return sendError(response, 400, 'INVALID_DAY_DATE', 'Choose a day within the trip dates.')
  let details: Awaited<ReturnType<typeof getPlaceDetails>>[]
  try { details = await Promise.all(parsed.data.items.map(item => getPlaceDetails(item.place_id))) }
  catch (cause) {
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_FOUND') return sendError(response, 400, 'PLACE_NOT_VERIFIED', 'One of these places could not be verified.')
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'PLACES_NOT_CONFIGURED', 'Place verification is not configured.')
    return sendError(response, 502, 'PLACES_UNAVAILABLE', 'Place verification is unavailable.')
  }
  const candidates = details.map(place => ({ id: place.external_place_id, name: place.name, address: place.address, latitude: place.latitude, longitude: place.longitude }))
  if (candidates.some(place => !nearDestination(place, preview.destination))) return sendError(response, 400, 'PLACE_OUTSIDE_DESTINATION', 'Choose places near the selected city.')
  let items: ReturnType<typeof validateNewTripDay>
  try { items = validateNewTripDay({ items: parsed.data.items.map(item => ({ placeId: item.place_id, startTime: item.start_time, durationMinutes: item.duration_minutes })) }, candidates) }
  catch { return sendError(response, 400, 'INVALID_NEW_TRIP_SCHEDULE', 'Planned times or places are invalid.') }
  try {
    const proposal = await createNewTripProposal(db, {
      title: parsed.data.title, destination_name: preview.destination.name, destination_country: preview.destination.country,
      destination_timezone: preview.destination.timezone, start_date: parsed.data.start_date,
      end_date: parsed.data.end_date, day_date: parsed.data.day_date,
      operations: items.map(item => ({ placeId: item.placeId, name: item.place.name, latitude: item.place.latitude,
        longitude: item.place.longitude, category: details.find(place => place.external_place_id === item.placeId)?.category ?? null,
        address: item.place.address, startTime: item.startTime, durationMinutes: item.durationMinutes })),
    })
    response.status(201).json({ proposal })
  } catch (cause) { proposalError(response, cause) }
})

aiNewTripRouter.post('/multi-day-proposals', async (request, response) => {
  const parsed = multiDayBody.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_NEW_TRIP_PROPOSAL', 'Trip or planned stops are invalid.')
  const { db } = response.locals.auth as AuthContext
  let preview: Awaited<ReturnType<typeof previewTrip>>
  try { preview = await previewTrip(parsed.data) }
  catch (cause) {
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_FOUND') return sendError(response, 400, 'DESTINATION_NOT_VERIFIED', 'Choose and verify a destination again.')
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'DESTINATION_NOT_CONFIGURED', 'Destination verification is not configured.')
    return sendError(response, 502, 'DESTINATION_UNAVAILABLE', 'Destination verification is unavailable.')
  }
  if (parsed.data.days.some(day => !preview.days.some(value => value.date === day.date))) return sendError(response, 400, 'INVALID_DAY_DATE', 'Choose days within the trip dates.')
  const requested = parsed.data.days.flatMap(day => day.items)
  let details: Awaited<ReturnType<typeof getPlaceDetails>>[]
  try { details = await Promise.all(requested.map(item => getPlaceDetails(item.place_id))) }
  catch (cause) {
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_FOUND') return sendError(response, 400, 'PLACE_NOT_VERIFIED', 'One of these places could not be verified.')
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'PLACES_NOT_CONFIGURED', 'Place verification is not configured.')
    return sendError(response, 502, 'PLACES_UNAVAILABLE', 'Place verification is unavailable.')
  }
  const candidates = details.map(place => ({ id: place.external_place_id, name: place.name, address: place.address, latitude: place.latitude, longitude: place.longitude }))
  if (candidates.some(place => !nearDestination(place, preview.destination))) return sendError(response, 400, 'PLACE_OUTSIDE_DESTINATION', 'Choose places near the selected city.')
  let operations: { dayDate: string; placeId: string; name: string; latitude: number; longitude: number; category: string | null; address: string | null; startTime: string; durationMinutes: number }[]
  try {
    operations = parsed.data.days.flatMap(day => validateNewTripDay({ items: day.items.map(item => ({ placeId: item.place_id, startTime: item.start_time, durationMinutes: item.duration_minutes })) }, candidates.filter(candidate => day.items.some(item => item.place_id === candidate.id)))
      .map(item => ({ dayDate: day.date, placeId: item.placeId, name: item.place.name, latitude: item.place.latitude,
        longitude: item.place.longitude, category: details.find(place => place.external_place_id === item.placeId)?.category ?? null,
        address: item.place.address, startTime: item.startTime, durationMinutes: item.durationMinutes })))
  } catch { return sendError(response, 400, 'INVALID_NEW_TRIP_SCHEDULE', 'Planned times or places are invalid.') }
  try {
    const proposal = await createMultiDayTripProposal(db, { title: parsed.data.title, destination_name: preview.destination.name,
      destination_country: preview.destination.country, destination_timezone: preview.destination.timezone,
      start_date: parsed.data.start_date, end_date: parsed.data.end_date, operations })
    response.status(201).json({ proposal })
  } catch (cause) { proposalError(response, cause) }
})

aiNewTripRouter.get('/proposals/:id', async (request, response) => {
  const parsed = proposalId.safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PROPOSAL_ID', 'Proposal ID is invalid.')
  const { db, userId } = response.locals.auth as AuthContext
  try { response.json({ proposal: await getNewTripProposal(db, userId, parsed.data) }) }
  catch (cause) { proposalError(response, cause) }
})

aiNewTripRouter.post('/proposals/:id/apply', async (request, response) => {
  const parsed = proposalId.safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PROPOSAL_ID', 'Proposal ID is invalid.')
  const auth = response.locals.auth as AuthContext
  const { db } = auth
  try {
    const proposal = await applyNewTripProposal(db, parsed.data)
    response.json({ proposal: { id: proposal.id, status: proposal.status, trip_id: proposal.trip_id, applied_at: proposal.applied_at } })
  } catch (cause) { proposalError(response, cause) }
})

aiNewTripRouter.post('/day-preview', async (request, response) => {
  const parsed = bodySchema.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_DAY_PREVIEW', 'Choose a trip day and one to four distinct places.')
  if (!aiConfigured()) return sendError(response, 503, 'AI_NOT_CONFIGURED', 'AI Guide is not configured yet.')
  const auth = response.locals.auth as AuthContext
  const { db } = auth
  let preview: Awaited<ReturnType<typeof previewTrip>>
  try { preview = await previewTrip(parsed.data) }
  catch (cause) {
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_FOUND') return sendError(response, 400, 'DESTINATION_NOT_VERIFIED', 'Choose and verify a destination again.')
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'DESTINATION_NOT_CONFIGURED', 'Destination verification is not configured.')
    return sendError(response, 502, 'DESTINATION_UNAVAILABLE', 'Destination verification is unavailable.')
  }
  if (!preview.days.some(day => day.date === parsed.data.day_date)) return sendError(response, 400, 'INVALID_DAY_DATE', 'Choose a day within the trip dates.')
  let places: Awaited<ReturnType<typeof getPlaceDetails>>[]
  try { places = await Promise.all(parsed.data.place_ids.map(getPlaceDetails)) }
  catch (cause) {
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_FOUND') return sendError(response, 400, 'PLACE_NOT_VERIFIED', 'One of these places could not be verified.')
    if (cause instanceof PlaceProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'PLACES_NOT_CONFIGURED', 'Place verification is not configured.')
    return sendError(response, 502, 'PLACES_UNAVAILABLE', 'Place verification is unavailable.')
  }
  const candidates = places.map(place => ({ id: place.external_place_id, name: place.name, address: place.address, latitude: place.latitude, longitude: place.longitude }))
  if (candidates.some(place => !nearDestination(place, preview.destination))) return sendError(response, 400, 'PLACE_OUTSIDE_DESTINATION', 'Choose places near the selected city.')
  let reservationId: string
  try { reservationId = await reserveAiUsage(db) }
  catch (cause) {
    if (cause instanceof AiUsageError && cause.code === 'DAILY_LIMIT') return sendError(response, 429, 'AI_DAILY_LIMIT', 'Daily AI Guide limit reached. Try again tomorrow (UTC).')
    if (cause instanceof AiUsageError && cause.code === 'CONCURRENT_LIMIT') return sendError(response, 429, 'AI_CONCURRENT_LIMIT', 'An AI Guide response is already in progress. Try again shortly.')
    return sendError(response, 503, 'AI_USAGE_UNAVAILABLE', 'AI Guide usage checks are temporarily unavailable.')
  }
  const controller = new AbortController()
  response.on('close', () => { if (!response.writableEnded) controller.abort() })
  let items: Awaited<ReturnType<typeof generateNewTripDay>> | undefined
  let failure: unknown
  try { items = await generateNewTripDay(parsed.data.day_date, preview.destination.name, parsed.data.preferences, candidates, controller.signal) }
  catch (cause) { failure = cause }
  try { await finishAiUsage(db, reservationId, Boolean(items)) }
  catch { console.error('AI usage finalization failed; reservation will expire.') }
  if (!items) {
    if (failure instanceof NewTripDayError && failure.code === 'INVALID_OUTPUT') return sendError(response, 502, 'AI_INVALID_OUTPUT', 'The generated day plan was invalid. Please try again.')
    return sendError(response, 502, 'AI_UNAVAILABLE', 'AI day planning is temporarily unavailable.')
  }
  let route: Awaited<ReturnType<typeof walkingRoute>> | null = null
  let routeUnavailable = false
  if (items.length > 1) {
    try {
      const result = await executeAiTool(auth, { name: 'calculate_walking_route', arguments: {
        destination_id: parsed.data.destination_id, destination_name: parsed.data.destination_name,
        destination_country: parsed.data.destination_country, start_date: parsed.data.start_date,
        end_date: parsed.data.end_date, place_ids: items.map(item => item.placeId),
      } })
      route = result.tool === 'calculate_walking_route' ? result.route : null
    }
    catch { routeUnavailable = true }
  }
  response.json({ preview: { destination: preview.destination, day_date: parsed.data.day_date, items: items.map(item => ({ place_id: item.placeId, name: item.place.name, address: item.place.address, latitude: item.place.latitude, longitude: item.place.longitude, start_time: item.startTime, duration_minutes: item.durationMinutes, duration_is_suggestion: true })), route, route_unavailable: routeUnavailable, saved: false } })
})
