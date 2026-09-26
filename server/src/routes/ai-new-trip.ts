import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { aiConfigured } from '../services/ai-service'
import { AiUsageError, finishAiUsage, reserveAiUsage } from '../services/ai-usage-service'
import { DestinationProviderError } from '../services/destination-service'
import { NewTripDayError, explainDayChange, fallbackNewTripDay, generateNewTripDay, nearDestination, planningConstraintsSchema, validateNewTripDay } from '../services/new-trip-day-service'
import { getPlaceDetails, PlaceProviderError } from '../services/place-service'
import { previewTrip } from '../services/trip-preview-service'
import { applyNewTripProposal, createMultiDayTripProposal, createNewTripProposal, getNewTripProposal, NewTripProposalError } from '../services/new-trip-proposal-service'
import { executeAiTool } from '../services/ai-tool-service'
import { walkingRoute } from '../services/routing-service'
import { reviewWalkingSchedule } from '../services/schedule-feasibility-service'
import { AutomaticTripPlanError, selectAutomaticTripPlaces } from '../services/automatic-trip-planning-service'
import { suggestTripPlaceReplacement, TripPlaceReplacementError } from '../services/trip-place-replacement-service'

const baseBodySchema = z.object({
  destination_id: z.string().min(1).max(512), destination_name: z.string().min(1).max(200),
  destination_country: z.string().max(120).nullable(), start_date: z.string(), end_date: z.string(),
  day_date: z.string(), place_ids: z.array(z.string().min(1).max(512)).min(1).max(4),
  preferences: z.string().max(500).default(''),
  constraints: planningConstraintsSchema.optional(),
}).strict()
const fixedStopBody = z.object({ place_id: z.string().min(1).max(512), start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), duration_minutes: z.number().int().min(15).max(240) }).strict()
const dayPreviewBody = baseBodySchema.extend({ fixed_stops: z.array(fixedStopBody).max(4).optional() }).refine(value => new Set(value.place_ids).size === value.place_ids.length && (value.fixed_stops ?? []).every(item => value.place_ids.includes(item.place_id)) && new Set((value.fixed_stops ?? []).map(item => item.place_id)).size === (value.fixed_stops ?? []).length)
const revisionBody = baseBodySchema.extend({ request: z.string().trim().min(3).max(1000), fixed_stops: z.array(fixedStopBody).max(4).optional(), items: z.array(z.object({ place_id: z.string().min(1).max(512), start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), duration_minutes: z.number().int().min(15).max(240) }).strict()).min(1).max(4) }).refine(value => value.items.length === value.place_ids.length && new Set(value.place_ids).size === value.place_ids.length && value.items.every(item => value.place_ids.includes(item.place_id)) && (value.fixed_stops ?? []).every(item => value.items.some(current => current.place_id === item.place_id && current.start_time === item.start_time && current.duration_minutes === item.duration_minutes)))
const automaticSelectionBody = z.object({
  destination_id: z.string().min(1).max(512), destination_name: z.string().min(1).max(200),
  destination_country: z.string().max(120).nullable(), start_date: z.string(), end_date: z.string(),
  interests: z.array(z.string().trim().min(1).max(60)).max(8), pace: z.enum(['relaxed', 'balanced', 'packed']).nullable(),
  fixed_stops: z.array(fixedStopBody.extend({ day_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })).max(8).optional(),
  excluded_place_ids: z.array(z.string().min(1).max(512)).max(20).optional(),
}).strict().refine(value => new Set((value.fixed_stops ?? []).map(item => item.place_id)).size === (value.fixed_stops ?? []).length)
const replacementBody = z.object({
  destination_id: z.string().min(1).max(512), destination_name: z.string().min(1).max(200),
  destination_country: z.string().max(120).nullable(), start_date: z.string(), end_date: z.string(),
  day_date: z.string(), place_ids: z.array(z.string().min(1).max(512)).min(1).max(4),
  fixed_place_ids: z.array(z.string().min(1).max(512)).max(4), excluded_place_ids: z.array(z.string().min(1).max(512)).max(20).optional(), request: z.string().trim().min(3).max(1000),
}).strict().refine(value => new Set(value.place_ids).size === value.place_ids.length && value.fixed_place_ids.every(id => value.place_ids.includes(id)))

export const aiNewTripRouter = Router()
aiNewTripRouter.use(requireAuth)

aiNewTripRouter.post('/replace-place', async (request, response) => {
  const parsed = replacementBody.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PLACE_REPLACEMENT', 'Choose a drafted day and ask for one place replacement.')
  const auth = response.locals.auth as AuthContext
  let reservationId: string
  try { reservationId = await reserveAiUsage(auth.db, auth) }
  catch (cause) {
    if (cause instanceof AiUsageError && cause.code === 'DAILY_LIMIT') return sendError(response, 429, 'AI_DAILY_LIMIT', 'Daily AI Guide limit reached. Try again tomorrow (UTC).')
    if (cause instanceof AiUsageError && cause.code === 'CONCURRENT_LIMIT') return sendError(response, 429, 'AI_CONCURRENT_LIMIT', 'An AI Guide response is already in progress. Try again shortly.')
    return sendError(response, 503, 'AI_USAGE_UNAVAILABLE', 'AI Guide usage checks are temporarily unavailable.')
  }
  const controller = new AbortController()
  response.on('close', () => { if (!response.writableEnded) controller.abort() })
  let result: Awaited<ReturnType<typeof suggestTripPlaceReplacement>> | undefined
  let failure: unknown
  try { result = await suggestTripPlaceReplacement(auth, parsed.data, controller.signal) }
  catch (cause) { failure = cause }
  try { await finishAiUsage(auth.db, reservationId, Boolean(result)) }
  catch { console.error('AI usage finalization failed; reservation will expire.') }
  if (!result) {
    if (failure instanceof TripPlaceReplacementError && failure.code === 'FIXED_STOP') return sendError(response, 422, 'FIXED_STOP', 'This is a fixed stop. Change the commitment before replacing it.')
    if (failure instanceof TripPlaceReplacementError && failure.code === 'NO_PLACES') return sendError(response, 422, 'NO_VERIFIED_PLACES', 'No verified replacement was found. Try another category.')
    if (failure instanceof TripPlaceReplacementError && failure.code === 'INVALID_OUTPUT') return sendError(response, 502, 'AI_INVALID_OUTPUT', 'I could not identify a valid replacement. Name the stop and what you want instead.')
    if (failure instanceof TripPlaceReplacementError && failure.code === 'INVALID_PLACE') return sendError(response, 400, 'PLACE_NOT_VERIFIED', 'The drafted places or day could not be verified.')
    return sendError(response, 502, 'PLACE_REPLACEMENT_UNAVAILABLE', 'Place replacement is temporarily unavailable.')
  }
  response.json(result)
})

aiNewTripRouter.post('/select-places', async (request, response) => {
  const parsed = automaticSelectionBody.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_AUTOMATIC_PLAN', 'Trip details are invalid.')
  const auth = response.locals.auth as AuthContext
  let reservationId: string
  try { reservationId = await reserveAiUsage(auth.db, auth) }
  catch (cause) {
    if (cause instanceof AiUsageError && cause.code === 'DAILY_LIMIT') return sendError(response, 429, 'AI_DAILY_LIMIT', 'Daily AI Guide limit reached. Try again tomorrow (UTC).')
    if (cause instanceof AiUsageError && cause.code === 'CONCURRENT_LIMIT') return sendError(response, 429, 'AI_CONCURRENT_LIMIT', 'An AI Guide response is already in progress. Try again shortly.')
    return sendError(response, 503, 'AI_USAGE_UNAVAILABLE', 'AI Guide usage checks are temporarily unavailable.')
  }
  const controller = new AbortController()
  response.on('close', () => { if (!response.writableEnded) controller.abort() })
  let result: Awaited<ReturnType<typeof selectAutomaticTripPlaces>> | undefined
  let failure: unknown
  try { result = await selectAutomaticTripPlaces(auth, parsed.data, controller.signal) }
  catch (cause) { failure = cause }
  try { await finishAiUsage(auth.db, reservationId, Boolean(result)) }
  catch { console.error('AI usage finalization failed; reservation will expire.') }
  if (!result) {
    if (failure instanceof AutomaticTripPlanError && failure.code === 'INVALID_INPUT') return sendError(response, 400, 'AUTOMATIC_PLAN_TOO_LONG', 'Plan at most 14 days automatically.')
    if (failure instanceof AutomaticTripPlanError && failure.code === 'NO_PLACES') return sendError(response, 422, 'NO_VERIFIED_PLACES', 'No verified places were found for this destination.')
    if (failure instanceof AutomaticTripPlanError && failure.code === 'INVALID_OUTPUT') return sendError(response, 502, 'AI_INVALID_OUTPUT', 'The AI place choices were invalid. Try again or choose places yourself.')
    if (failure instanceof DestinationProviderError && failure.code === 'NOT_FOUND') return sendError(response, 400, 'DESTINATION_NOT_VERIFIED', 'Choose and verify the destination again.')
    return sendError(response, 502, 'AUTOMATIC_PLAN_UNAVAILABLE', 'Automatic planning is temporarily unavailable.')
  }
  response.json(result)
})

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
  days: z.array(z.object({ date: z.string(), max_walking_km: z.number().min(0.1).max(30).nullable().optional(), max_leg_meters: z.number().int().min(1).max(10000).nullable().optional(), items: z.array(z.object({
    place_id: z.string().min(1).max(512), start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    duration_minutes: z.number().int().min(15).max(240),
  }).strict()).min(1).max(4) }).strict()).min(1).max(20),
  fixed_commitments: z.array(z.object({ day_date: z.string(), place_id: z.string().min(1).max(512), start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), duration_minutes: z.number().int().min(15).max(240) }).strict()).max(8).optional(),
}).strict().refine(value => value.days.reduce((count, day) => count + day.items.length, 0) <= 20)
  .refine(value => new Set(value.days.map(day => day.date)).size === value.days.length)
  .refine(value => { const ids = value.days.flatMap(day => day.items.map(item => item.place_id)); return new Set(ids).size === ids.length })
  .refine(value => (value.fixed_commitments ?? []).every(fixed => value.days.some(day => day.date === fixed.day_date && day.items.some(item => item.place_id === fixed.place_id && item.start_time === fixed.start_time && item.duration_minutes === fixed.duration_minutes))))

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
  let walking: Awaited<ReturnType<typeof walkingRoute>> | null = null
  if (items.length > 1) { try { walking = await walkingRoute(items.map(item => [item.place.longitude, item.place.latitude])) } catch { /* Show an unverified route. */ } }
  const schedule_review = reviewWalkingSchedule(items.map(item => ({ name: item.place.name, startTime: item.startTime, durationMinutes: item.durationMinutes })), walking)
  if (schedule_review.status === 'conflict') return sendError(response, 422, 'SCHEDULE_TRAVEL_CONFLICT', schedule_review.conflicts.join(' '))
  try {
    const proposal = await createNewTripProposal(db, {
      title: parsed.data.title, destination_name: preview.destination.name, destination_country: preview.destination.country,
      destination_timezone: preview.destination.timezone, start_date: parsed.data.start_date,
      end_date: parsed.data.end_date, day_date: parsed.data.day_date,
      operations: items.map(item => ({ placeId: item.placeId, name: item.place.name, latitude: item.place.latitude,
        longitude: item.place.longitude, category: details.find(place => place.external_place_id === item.placeId)?.category ?? null,
        address: item.place.address, startTime: item.startTime, durationMinutes: item.durationMinutes })),
    })
    response.status(201).json({ proposal: { ...proposal, schedule_reviews: [{ day_date: parsed.data.day_date, ...schedule_review }] } })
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
  const schedule_reviews = await Promise.all(parsed.data.days.map(async day => {
    const stops = operations.filter(item => item.dayDate === day.date)
    let walking: Awaited<ReturnType<typeof walkingRoute>> | null = null
    if (stops.length > 1) { try { walking = await walkingRoute(stops.map(item => [item.longitude, item.latitude])) } catch { /* Show an unverified route. */ } }
    if (stops.length > 1 && day.max_walking_km != null && (!walking || walking.distanceMeters > day.max_walking_km * 1000)) return { day_date: day.date, ...reviewWalkingSchedule(stops.map(item => ({ name: item.name, startTime: item.startTime, durationMinutes: item.durationMinutes })), walking), limitExceeded: 'WALKING_LIMIT_UNVERIFIED' }
    if (stops.length > 1 && day.max_leg_meters != null && (!walking || walking.legs.some(leg => leg.distanceMeters > day.max_leg_meters!))) return { day_date: day.date, ...reviewWalkingSchedule(stops.map(item => ({ name: item.name, startTime: item.startTime, durationMinutes: item.durationMinutes })), walking), limitExceeded: 'PROXIMITY_LIMIT_UNVERIFIED' }
    return { day_date: day.date, ...reviewWalkingSchedule(stops.map(item => ({ name: item.name, startTime: item.startTime, durationMinutes: item.durationMinutes })), walking) }
  }))
  const exceeded = schedule_reviews.find(review => 'limitExceeded' in review)
  if (exceeded && 'limitExceeded' in exceeded) return sendError(response, 422, exceeded.limitExceeded, `${exceeded.day_date}: walking route is unavailable or exceeds your selected limit.`)
  const conflict = schedule_reviews.find(review => review.status === 'conflict')
  if (conflict) return sendError(response, 422, 'SCHEDULE_TRAVEL_CONFLICT', `${conflict.day_date}: ${conflict.conflicts.join(' ')}`)
  try {
    const proposal = await createMultiDayTripProposal(db, { title: parsed.data.title, destination_name: preview.destination.name,
      destination_country: preview.destination.country, destination_timezone: preview.destination.timezone,
      start_date: parsed.data.start_date, end_date: parsed.data.end_date, operations,
      fixed_commitments: parsed.data.fixed_commitments?.map(item => ({ dayDate: item.day_date, placeId: item.place_id, startTime: item.start_time, durationMinutes: item.duration_minutes })) })
    response.status(201).json({ proposal: { ...proposal, schedule_reviews } })
  } catch (cause) { proposalError(response, cause) }
})

aiNewTripRouter.get('/proposals/:id', async (request, response) => {
  const parsed = proposalId.safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PROPOSAL_ID', 'Proposal ID is invalid.')
  const { db, userId } = response.locals.auth as AuthContext
  try {
    const proposal = await getNewTripProposal(db, userId, parsed.data)
    const dates = [...new Set((proposal.multi_day_operations ?? proposal.operations.map(operation => ({ ...operation, dayDate: proposal.day_date }))).map(operation => operation.dayDate))]
    const schedule_reviews = await Promise.all(dates.map(async date => {
      const stops = (proposal.multi_day_operations ?? proposal.operations.map(operation => ({ ...operation, dayDate: proposal.day_date }))).filter(operation => operation.dayDate === date)
      let route: Awaited<ReturnType<typeof walkingRoute>> | null = null
      if (stops.length > 1) { try { route = await walkingRoute(stops.map(stop => [stop.longitude, stop.latitude])) } catch { /* Recovered review explains an unavailable route. */ } }
      return { day_date: date, ...reviewWalkingSchedule(stops.map(stop => ({ name: stop.name, startTime: stop.startTime, durationMinutes: stop.durationMinutes })), route) }
    }))
    response.json({ proposal: { ...proposal, schedule_reviews } })
  }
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
  const parsed = dayPreviewBody.safeParse(request.body)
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
  const candidates = places.map(place => ({ id: place.external_place_id, name: place.name, address: place.address, latitude: place.latitude, longitude: place.longitude, category: place.category }))
  if (candidates.some(place => !nearDestination(place, preview.destination))) return sendError(response, 400, 'PLACE_OUTSIDE_DESTINATION', 'Choose places near the selected city.')
  const fixedStops = (parsed.data.fixed_stops ?? []).map(item => ({ placeId: item.place_id, startTime: item.start_time, durationMinutes: item.duration_minutes }))
  if (fixedStops.length) { try { validateNewTripDay({ items: fixedStops }, candidates, undefined, true) } catch { return sendError(response, 400, 'INVALID_FIXED_COMMITMENT', 'Resolve fixed-plan places and times before planning.') } }
  let reservationId: string
  try { reservationId = await reserveAiUsage(db, response.locals.auth as AuthContext) }
  catch (cause) {
    if (cause instanceof AiUsageError && cause.code === 'DAILY_LIMIT') return sendError(response, 429, 'AI_DAILY_LIMIT', 'Daily AI Guide limit reached. Try again tomorrow (UTC).')
    if (cause instanceof AiUsageError && cause.code === 'CONCURRENT_LIMIT') return sendError(response, 429, 'AI_CONCURRENT_LIMIT', 'An AI Guide response is already in progress. Try again shortly.')
    return sendError(response, 503, 'AI_USAGE_UNAVAILABLE', 'AI Guide usage checks are temporarily unavailable.')
  }
  const controller = new AbortController()
  response.on('close', () => { if (!response.writableEnded) controller.abort() })
  let items: Awaited<ReturnType<typeof generateNewTripDay>> | undefined
  let failure: unknown
  let provisionalSchedule = false
  try { items = await generateNewTripDay(parsed.data.day_date, preview.destination.name, parsed.data.preferences, candidates, controller.signal, parsed.data.constraints, undefined, fixedStops) }
  catch (cause) { failure = cause }
  if (!items && failure instanceof NewTripDayError && failure.code === 'INVALID_OUTPUT') {
    try { items = fallbackNewTripDay(candidates, parsed.data.constraints, fixedStops); provisionalSchedule = true }
    catch { /* Keep the original validation error when no safe schedule fits. */ }
  }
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
  if (parsed.data.constraints?.maxWalkingKm !== null && parsed.data.constraints?.maxWalkingKm !== undefined && (!route || route.distanceMeters > parsed.data.constraints.maxWalkingKm * 1000) && items.length > 1) return sendError(response, 422, 'WALKING_LIMIT_UNVERIFIED', 'The walking route is unavailable or exceeds your limit. Choose closer places or adjust the limit.')
  if (parsed.data.constraints?.maxLegMeters !== null && parsed.data.constraints?.maxLegMeters !== undefined && (!route || route.legs.some(leg => leg.distanceMeters > parsed.data.constraints!.maxLegMeters!)) && items.length > 1) return sendError(response, 422, 'PROXIMITY_LIMIT_UNVERIFIED', 'A walking leg is unavailable or exceeds your proximity limit.')
  const scheduleReview = reviewWalkingSchedule(items.map(item => ({ name: item.place.name, startTime: item.startTime, durationMinutes: item.durationMinutes })), route)
  if (scheduleReview.status === 'conflict') return sendError(response, 422, 'SCHEDULE_TRAVEL_CONFLICT', scheduleReview.conflicts.join(' '))
  response.json({ preview: { destination: preview.destination, day_date: parsed.data.day_date, items: items.map(item => ({ place_id: item.placeId, name: item.place.name, address: item.place.address, latitude: item.place.latitude, longitude: item.place.longitude, start_time: item.startTime, duration_minutes: item.durationMinutes, duration_is_suggestion: true, is_fixed: fixedStops.some(fixed => fixed.placeId === item.placeId) })), route, route_unavailable: routeUnavailable, max_walking_km: parsed.data.constraints?.maxWalkingKm ?? null, max_leg_meters: parsed.data.constraints?.maxLegMeters ?? null, schedule_review: scheduleReview, provisional_schedule: provisionalSchedule, saved: false } })
})

aiNewTripRouter.post('/revise-day-preview', async (request, response) => {
  const parsed = revisionBody.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_DAY_REVISION', 'Choose an existing preview and describe the change.')
  if (!aiConfigured()) return sendError(response, 503, 'AI_NOT_CONFIGURED', 'AI Guide is not configured yet.')
  const auth = response.locals.auth as AuthContext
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
  const candidates = places.map(place => ({ id: place.external_place_id, name: place.name, address: place.address, latitude: place.latitude, longitude: place.longitude, category: place.category }))
  if (candidates.some(place => !nearDestination(place, preview.destination))) return sendError(response, 400, 'PLACE_OUTSIDE_DESTINATION', 'Choose places near the selected city.')
  const before = parsed.data.items.map(item => ({ placeId: item.place_id, startTime: item.start_time, durationMinutes: item.duration_minutes, name: candidates.find(place => place.id === item.place_id)?.name }))
  const fixedStops = (parsed.data.fixed_stops ?? []).map(item => ({ placeId: item.place_id, startTime: item.start_time, durationMinutes: item.duration_minutes }))
  try { validateNewTripDay({ items: before.map(({ placeId, startTime, durationMinutes }) => ({ placeId, startTime, durationMinutes })) }, candidates) }
  catch { return sendError(response, 400, 'INVALID_DAY_REVISION', 'The current preview is invalid. Generate a new one.') }
  let reservationId: string
  try { reservationId = await reserveAiUsage(auth.db, auth) }
  catch (cause) {
    if (cause instanceof AiUsageError && cause.code === 'DAILY_LIMIT') return sendError(response, 429, 'AI_DAILY_LIMIT', 'Daily AI Guide limit reached. Try again tomorrow (UTC).')
    return sendError(response, 503, 'AI_USAGE_UNAVAILABLE', 'AI Guide usage checks are temporarily unavailable.')
  }
  const controller = new AbortController()
  response.on('close', () => { if (!response.writableEnded) controller.abort() })
  let items: Awaited<ReturnType<typeof generateNewTripDay>> | undefined
  let failure: unknown
  try { items = await generateNewTripDay(parsed.data.day_date, preview.destination.name, parsed.data.preferences, candidates, controller.signal, parsed.data.constraints, { request: parsed.data.request, items: before }, fixedStops) }
  catch (cause) { failure = cause }
  try { await finishAiUsage(auth.db, reservationId, Boolean(items)) }
  catch { console.error('AI usage finalization failed; reservation will expire.') }
  if (!items) return sendError(response, 502, failure instanceof NewTripDayError && failure.code === 'INVALID_OUTPUT' ? 'AI_INVALID_OUTPUT' : 'AI_UNAVAILABLE', 'The requested revision could not be planned. Please try again.')
  let route: Awaited<ReturnType<typeof walkingRoute>> | null = null
  let routeUnavailable = false
  if (items.length > 1) {
    try { route = await walkingRoute(items.map(item => [item.place.longitude, item.place.latitude])) }
    catch { routeUnavailable = true }
  }
  if (items.length > 1 && parsed.data.constraints?.maxWalkingKm != null && (!route || route.distanceMeters > parsed.data.constraints.maxWalkingKm * 1000)) return sendError(response, 422, 'WALKING_LIMIT_UNVERIFIED', 'The walking route is unavailable or exceeds your limit.')
  if (items.length > 1 && parsed.data.constraints?.maxLegMeters != null && (!route || route.legs.some(leg => leg.distanceMeters > parsed.data.constraints!.maxLegMeters!))) return sendError(response, 422, 'PROXIMITY_LIMIT_UNVERIFIED', 'A walking leg is unavailable or exceeds your proximity limit.')
  const scheduleReview = reviewWalkingSchedule(items.map(item => ({ name: item.place.name, startTime: item.startTime, durationMinutes: item.durationMinutes })), route)
  if (scheduleReview.status === 'conflict') return sendError(response, 422, 'SCHEDULE_TRAVEL_CONFLICT', scheduleReview.conflicts.join(' '))
  response.json({ preview: { destination: preview.destination, day_date: parsed.data.day_date, items: items.map(item => ({ place_id: item.placeId, name: item.place.name, address: item.place.address, latitude: item.place.latitude, longitude: item.place.longitude, start_time: item.startTime, duration_minutes: item.durationMinutes, duration_is_suggestion: true, is_fixed: fixedStops.some(fixed => fixed.placeId === item.placeId) })), route, route_unavailable: routeUnavailable, max_walking_km: parsed.data.constraints?.maxWalkingKm ?? null, max_leg_meters: parsed.data.constraints?.maxLegMeters ?? null, schedule_review: scheduleReview, saved: false }, changes: explainDayChange(before, items) })
})
