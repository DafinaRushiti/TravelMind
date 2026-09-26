import { Router, type Response } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { aiConfigured } from '../services/ai-service'
import { AiUsageError, finishAiUsage, reserveAiUsage } from '../services/ai-usage-service'
import { applyDayRevision, createDayRevision, DayRevisionError, getDayRevision, type DayRevisionProposal } from '../services/ai-day-revision-service'
import { explainDayChange, generateNewTripDay, NewTripDayError, planningConstraintsSchema } from '../services/new-trip-day-service'
import { getItinerary } from '../services/itinerary-service'
import { walkingRoute } from '../services/routing-service'
import { reviewWalkingSchedule } from '../services/schedule-feasibility-service'
import { tripError } from './trips'

const id = z.string().uuid()
const bodySchema = z.object({ trip_id: id, day_id: id, request: z.string().trim().min(3).max(1000), preferences: z.string().max(500).default(''), constraints: planningConstraintsSchema.optional(), allow_fixed_changes: z.boolean().default(false) }).strict()
export const aiDayRevisionRouter = Router()
aiDayRevisionRouter.use(requireAuth)

function proposalError(response: Response, cause: unknown) {
  if (cause instanceof DayRevisionError) {
    if (cause.code === 'NOT_FOUND') return sendError(response, 404, 'AI_REVISION_NOT_FOUND', 'Revision not found.')
    if (cause.code === 'STALE') return sendError(response, 409, 'AI_REVISION_STALE', 'Your trip changed. Prepare a new revision.')
    if (cause.code === 'EXPIRED') return sendError(response, 410, 'AI_REVISION_EXPIRED', 'This revision expired. Prepare a new one.')
    if (cause.code === 'INVALID') return sendError(response, 400, 'AI_REVISION_INVALID', 'Revision details are invalid.')
  }
  return sendError(response, 502, 'AI_REVISION_UNAVAILABLE', 'Revision storage is temporarily unavailable.')
}

function present(proposal: DayRevisionProposal, day: Awaited<ReturnType<typeof getItinerary>>['days'][number] | undefined) {
  const kept = new Set(proposal.operations.map(operation => operation.itemId))
  const fixed_changes = day?.items.filter(item => item.is_fixed && (!kept.has(item.id) || proposal.operations.some(operation => operation.itemId === item.id && (operation.startTime !== item.start_time?.slice(0, 5) || operation.durationMinutes !== item.duration_minutes)))).map(item => item.title) ?? []
  return { id: proposal.id, trip_id: proposal.trip_id, day_id: proposal.day_id, base_revision: proposal.base_revision,
    status: proposal.status, expires_at: proposal.expires_at,
    fixed_changes,
    removed: day?.items.filter(item => !kept.has(item.id)).map(item => item.title) ?? [],
    items: proposal.operations.map(operation => {
      const item = day?.items.find(value => value.id === operation.itemId)
      return { item_id: operation.itemId, name: item?.title ?? 'Stop unavailable', start_time: operation.startTime, duration_minutes: operation.durationMinutes }
    }) }
}

aiDayRevisionRouter.post('/proposals', async (request, response) => {
  const parsed = bodySchema.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_AI_REVISION', 'Trip, day, request, or constraints are invalid.')
  if (!aiConfigured()) return sendError(response, 503, 'AI_NOT_CONFIGURED', 'AI Guide is not configured yet.')
  const { db, userId } = response.locals.auth as AuthContext
  let itinerary: Awaited<ReturnType<typeof getItinerary>>
  try { itinerary = await getItinerary(db, userId, parsed.data.trip_id) }
  catch (cause) { return tripError(response, cause) }
  const day = itinerary.days.find(value => value.id === parsed.data.day_id)
  if (!day) return sendError(response, 404, 'DAY_NOT_FOUND', 'Trip day not found.')
  if (day.items.length < 1 || day.items.length > 5 || day.items.some(item => item.place_latitude === null || item.place_longitude === null || (item.is_fixed && (item.start_time === null || item.duration_minutes === null)))) return sendError(response, 422, 'DAY_NOT_REVISION_READY', 'Choose a day with one to five mapped places. Fixed stops must already have a time and duration.')
  const candidates = day.items.map(item => ({ id: item.id, name: item.title, address: item.place_address, latitude: item.place_latitude!, longitude: item.place_longitude!, category: item.place_category }))
  if (parsed.data.constraints?.foodStop && !candidates.some(item => /catering|restaurant|cafe|food|dining/i.test(item.category ?? ''))) return sendError(response, 422, 'FOOD_STOP_UNAVAILABLE', 'Choose a restaurant or cafe stop before requiring food in this plan.')
  let reservationId: string
  try { reservationId = await reserveAiUsage(db, response.locals.auth as AuthContext) }
  catch (cause) {
    if (cause instanceof AiUsageError && cause.code === 'DAILY_LIMIT') return sendError(response, 429, 'AI_DAILY_LIMIT', 'Daily AI Guide limit reached. Try again tomorrow (UTC).')
    if (cause instanceof AiUsageError && cause.code === 'CONCURRENT_LIMIT') return sendError(response, 429, 'AI_CONCURRENT_LIMIT', 'An AI Guide response is already in progress. Try again shortly.')
    return sendError(response, 503, 'AI_USAGE_UNAVAILABLE', 'AI Guide usage checks are temporarily unavailable.')
  }
  const before = day.items.filter(item => item.start_time !== null && item.duration_minutes !== null).map(item => ({ placeId: item.id, name: item.title, startTime: item.start_time!.slice(0, 5), durationMinutes: item.duration_minutes! }))
  const unscheduledIds = day.items.filter(item => item.start_time === null || item.duration_minutes === null).map(item => item.id)
  const controller = new AbortController()
  response.on('close', () => { if (!response.writableEnded) controller.abort() })
  let generated: Awaited<ReturnType<typeof generateNewTripDay>> | undefined
  let failure: unknown
  const fixedStops = parsed.data.allow_fixed_changes ? [] : day.items.filter(item => item.is_fixed).map(item => ({ placeId: item.id, startTime: item.start_time!.slice(0, 5), durationMinutes: item.duration_minutes! }))
  try { generated = await generateNewTripDay(day.date, itinerary.trip.destination_name, parsed.data.preferences, candidates, controller.signal, parsed.data.constraints, { request: parsed.data.request, items: before }, fixedStops, unscheduledIds) }
  catch (cause) { failure = cause }
  if (!generated) {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return sendError(response, 502, failure instanceof NewTripDayError && failure.code === 'INVALID_OUTPUT' ? 'AI_INVALID_OUTPUT' : 'AI_UNAVAILABLE', 'The requested change could not be planned. Please try again.')
  }
  if (generated.length === before.length && generated.every((item, index) => item.placeId === before[index].placeId && item.startTime === before[index].startTime && item.durationMinutes === before[index].durationMinutes)) {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return sendError(response, 422, 'NO_CHANGE_PROPOSED', 'No change was proposed. Try a more specific request.')
  }
  const fixedChanged = day.items.filter(old => old.is_fixed && !generated.some(item => item.placeId === old.id && item.startTime === old.start_time?.slice(0, 5) && item.durationMinutes === old.duration_minutes))
  if (fixedChanged.length && !parsed.data.allow_fixed_changes) {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return sendError(response, 422, 'FIXED_COMMITMENT_CHANGE', `The suggestion changes a user-reported fixed stop: ${fixedChanged.map(item => item.title).join(', ')}. Choose to allow this explicitly or edit the request.`)
  }
  let route: Awaited<ReturnType<typeof walkingRoute>> | null = null
  if (generated.length > 1) {
    try { route = await walkingRoute(generated.map(item => [item.place.longitude, item.place.latitude])) }
    catch { /* Missing route is shown unless it is needed to enforce a requested limit. */ }
  }
  const constraints = parsed.data.constraints
  if (generated.length > 1 && constraints?.maxWalkingKm != null && (!route || route.distanceMeters > constraints.maxWalkingKm * 1000)) {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return sendError(response, 422, 'WALKING_LIMIT_UNVERIFIED', 'The walking route is unavailable or exceeds your limit.')
  }
  if (generated.length > 1 && constraints?.maxLegMeters != null && (!route || route.legs.some(leg => leg.distanceMeters > constraints.maxLegMeters!))) {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return sendError(response, 422, 'PROXIMITY_LIMIT_UNVERIFIED', 'A walking leg is unavailable or exceeds your proximity limit.')
  }
  const schedule_review = reviewWalkingSchedule(generated.map(item => ({ name: item.place.name, startTime: item.startTime, durationMinutes: item.durationMinutes })), route)
  if (schedule_review.status === 'conflict') {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return sendError(response, 422, 'SCHEDULE_TRAVEL_CONFLICT', schedule_review.conflicts.join(' '))
  }
  let proposal: DayRevisionProposal
  try { proposal = await createDayRevision(db, itinerary.trip.id, day.id, itinerary.trip.revision, generated.map(item => ({ itemId: item.placeId, startTime: item.startTime, durationMinutes: item.durationMinutes }))) }
  catch (cause) {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return proposalError(response, cause)
  }
  try { await finishAiUsage(db, reservationId, true) } catch { console.error('AI usage finalization failed; reservation will expire.') }
  response.status(201).json({ proposal: { ...present(proposal, day), changes: explainDayChange(before, generated), route, schedule_review } })
})

aiDayRevisionRouter.get('/proposals/:id', async (request, response) => {
  const parsed = id.safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PROPOSAL_ID', 'Proposal ID is invalid.')
  const { db, userId } = response.locals.auth as AuthContext
  try {
    const proposal = await getDayRevision(db, userId, parsed.data)
    const itinerary = await getItinerary(db, userId, proposal.trip_id)
    response.json({ proposal: present(proposal, itinerary.days.find(day => day.id === proposal.day_id)) })
  } catch (cause) { proposalError(response, cause) }
})

aiDayRevisionRouter.post('/proposals/:id/apply', async (request, response) => {
  const parsed = id.safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PROPOSAL_ID', 'Proposal ID is invalid.')
  const { db } = response.locals.auth as AuthContext
  try {
    const proposal = await applyDayRevision(db, parsed.data)
    response.json({ proposal: { id: proposal.id, trip_id: proposal.trip_id, day_id: proposal.day_id, status: proposal.status, applied_revision: proposal.applied_revision } })
  } catch (cause) { proposalError(response, cause) }
})
