import { Router, type Response } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { aiConfigured } from '../services/ai-service'
import { AiUsageError, finishAiUsage, reserveAiUsage } from '../services/ai-usage-service'
import { applyDayRevision, createDayRevision, DayRevisionError, getDayRevision, type DayRevisionProposal } from '../services/ai-day-revision-service'
import { explainDayChange, generateNewTripDay, interpretJourneyTimeBudget, NewTripDayError, planningConstraintsSchema } from '../services/new-trip-day-service'
import { getItinerary } from '../services/itinerary-service'
import { walkingRoute } from '../services/routing-service'
import { reviewWalkingSchedule } from '../services/schedule-feasibility-service'
import { tripError } from './trips'
import { getTripOrigin } from '../services/trip-origin-service'
import { readJourney } from '../services/journey-service'

const id = z.string().uuid()
const bodySchema = z.object({ trip_id: id, day_id: id, request: z.string().trim().min(3).max(1000), preferences: z.string().max(500).default(''), constraints: planningConstraintsSchema.optional(), allow_fixed_changes: z.boolean().default(false), journey_only: z.boolean().default(false) }).strict()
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
  if (day.items.length < 1 || day.items.some(item => item.place_latitude === null || item.place_longitude === null || (item.is_fixed && (item.start_time === null || item.duration_minutes === null)))) return sendError(response, 422, 'DAY_NOT_REVISION_READY', 'Choose a day with mapped places. Fixed stops must already have a time and duration.')
  let journeyState: Awaited<ReturnType<typeof readJourney>> | null = null
  if (parsed.data.journey_only) {
    try { journeyState = await readJourney(db, userId, itinerary.trip.id, day.id) }
    catch { return sendError(response, 502, 'JOURNEY_UNAVAILABLE', 'Journey progress could not be checked. Try again.') }
  }
  if (parsed.data.journey_only && (!journeyState?.journey || journeyState.itineraryChanged)) return sendError(response, 409, 'JOURNEY_CHANGED', 'Start or resume this journey before revising its remaining stops.')
  const lockedIds = new Set(day.items.filter(item => item.is_fixed || ['visited', 'skipped'].includes(journeyState?.journey?.progress[item.id] ?? '')).map(item => item.id))
  const completedIds = new Set(day.items.filter(item => ['visited', 'skipped'].includes(journeyState?.journey?.progress[item.id] ?? '')).map(item => item.id))
  if (parsed.data.journey_only && day.items.some(item => lockedIds.has(item.id) && (!item.start_time || !item.duration_minutes))) return sendError(response, 422, 'JOURNEY_LOCKED_STOP', 'Give completed or fixed stops a time and duration in Plan before adapting this day.')
  const candidates = day.items.map(item => ({ id: item.id, name: item.title, address: item.place_address, latitude: item.place_latitude!, longitude: item.place_longitude!, category: item.place_category }))
  const remainingCandidates = parsed.data.journey_only ? candidates.filter(item => !completedIds.has(item.id)) : candidates
  if (!remainingCandidates.length) return sendError(response, 422, 'JOURNEY_COMPLETE', 'This day is complete. Choose another day to plan.')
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
  const fixedStops = parsed.data.allow_fixed_changes && !parsed.data.journey_only ? [] : day.items.filter(item => lockedIds.has(item.id)).map(item => ({ placeId: item.id, startTime: item.start_time!.slice(0, 5), durationMinutes: item.duration_minutes! }))
  const localNow = parsed.data.journey_only ? new Intl.DateTimeFormat('en-GB', { timeZone: itinerary.trip.destination_timezone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()) : null
  const currentStop = day.items.find(item => item.id === journeyState?.journey?.current_item_id)
  const journeyRequest = parsed.data.journey_only ? `${parsed.data.request}\nThis is an active journey. It is ${localNow} in the trip destination. The current stop is ${currentStop?.title ?? 'not selected'}. When the traveler says 'it is closed' without naming a place, they mean the current stop. Adapt only unfinished flexible stops and preserve fixed stops. Completed history is preserved separately by the backend and is not in your candidates. A closure or fatigue is the traveler's report, not a verified live fact.` : parsed.data.request
  try {
    const remainingMinutes = parsed.data.journey_only ? await interpretJourneyTimeBudget(parsed.data.request, controller.signal) : null
    const planned = await generateNewTripDay(day.date, itinerary.trip.destination_name, parsed.data.preferences, remainingCandidates, controller.signal, parsed.data.constraints, { request: journeyRequest, items: before.filter(item => !completedIds.has(item.placeId)), journey: parsed.data.journey_only && localNow ? { localTime: localNow, currentPlaceId: currentStop?.id, completedPlaceIds: [], remainingMinutes } : undefined }, fixedStops.filter(item => !completedIds.has(item.placeId)), unscheduledIds)
    const history = day.items.filter(item => completedIds.has(item.id)).map(item => ({ placeId: item.id, startTime: item.start_time!.slice(0, 5), durationMinutes: item.duration_minutes!, place: candidates.find(place => place.id === item.id)! }))
    generated = Object.assign([...history, ...planned], { remainingMinutes: planned.remainingMinutes })
  }
  catch (cause) { failure = cause }
  if (!generated) {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return sendError(response, 502, failure instanceof NewTripDayError && failure.code === 'INVALID_OUTPUT' ? 'AI_INVALID_OUTPUT' : 'AI_UNAVAILABLE', 'The requested change could not be planned. Please try again.')
  }
  if (parsed.data.journey_only && day.items.some((old, index) => {
    if (!lockedIds.has(old.id)) return false
    const next = generated.find(item => item.placeId === old.id)
    return !next || next.startTime !== old.start_time?.slice(0, 5) || next.durationMinutes !== old.duration_minutes || (completedIds.has(old.id) && generated[index]?.placeId !== old.id)
  })) {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return sendError(response, 422, 'JOURNEY_LOCKED_STOP', 'The suggestion would change a completed or fixed stop. Try a different request.')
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
  let origin: Awaited<ReturnType<typeof getTripOrigin>> = null
  try { origin = await getTripOrigin(db, userId, itinerary.trip.id) } catch { try { await finishAiUsage(db, reservationId, false) } catch { /* Reservation expires. */ }; return sendError(response, 502, 'ORIGIN_UNAVAILABLE', 'Your starting place could not load. Try again before reviewing the route.') }
  const firstRemaining = parsed.data.journey_only ? generated.findIndex(item => !completedIds.has(item.placeId)) : 0
  const routeItems = parsed.data.journey_only && completedIds.size && firstRemaining > 0 ? generated.slice(firstRemaining - 1) : generated
  const routeOrigin = origin && (!parsed.data.journey_only || completedIds.size === 0) ? origin : null
  if (routeItems.length + (routeOrigin ? 1 : 0) + (origin?.return_to_origin ? 1 : 0) > 1) {
    try { route = await walkingRoute([...(routeOrigin ? [[routeOrigin.longitude, routeOrigin.latitude] as [number, number]] : []), ...routeItems.map(item => [item.place.longitude, item.place.latitude] as [number, number]), ...(origin?.return_to_origin ? [[origin.longitude, origin.latitude] as [number, number]] : [])]) }
    catch { /* Missing route is shown unless it is needed to enforce a requested limit. */ }
  }
  const constraints = parsed.data.constraints
  if (parsed.data.journey_only && localNow && generated.remainingMinutes != null) {
    const remaining = generated.filter(item => !completedIds.has(item.placeId))
    const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
    const now = minutes(localNow)
    const first = remaining[0]
    const last = remaining.at(-1)
    const firstWalk = routeItems.length > remaining.length || routeOrigin ? Math.ceil((route?.legs[0]?.durationSeconds ?? 0) / 60) : 0
    const returnWalk = origin?.return_to_origin ? Math.ceil((route?.legs.at(-1)?.durationSeconds ?? 0) / 60) : 0
    if (!first || !last || (!route && routeItems.length > 1) || minutes(first.startTime) < now + firstWalk || minutes(last.startTime) + last.durationMinutes + returnWalk > now + generated.remainingMinutes) {
      try { await finishAiUsage(db, reservationId, false) } catch { /* Reservation expires. */ }
      return sendError(response, 422, 'REMAINING_TIME_CONFLICT', 'This suggestion does not fit your remaining time with walking and fixed stops. Ask for fewer stops or more time; your trip is unchanged.')
    }
  }
  if (routeItems.length + (routeOrigin ? 1 : 0) + (origin?.return_to_origin ? 1 : 0) > 1 && constraints?.maxWalkingKm != null && (!route || route.distanceMeters > constraints.maxWalkingKm * 1000)) {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return sendError(response, 422, 'WALKING_LIMIT_UNVERIFIED', 'The walking route is unavailable or exceeds your limit.')
  }
  if (routeItems.length + (routeOrigin ? 1 : 0) + (origin?.return_to_origin ? 1 : 0) > 1 && constraints?.maxLegMeters != null && (!route || route.legs.some(leg => leg.distanceMeters > constraints.maxLegMeters!))) {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return sendError(response, 422, 'PROXIMITY_LIMIT_UNVERIFIED', 'A walking leg is unavailable or exceeds your proximity limit.')
  }
  const schedule_review = reviewWalkingSchedule(routeItems.map(item => ({ name: item.place.name, startTime: item.startTime, durationMinutes: item.durationMinutes })), route, routeOrigin?.name, origin?.return_to_origin, origin?.name)
  if (schedule_review.status === 'conflict') {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return sendError(response, 422, 'SCHEDULE_TRAVEL_CONFLICT', schedule_review.conflicts.join(' '))
  }
  let proposal: DayRevisionProposal
  try { proposal = await createDayRevision(db, itinerary.trip.id, day.id, itinerary.trip.revision, generated.map(item => ({ itemId: item.placeId, startTime: item.startTime, durationMinutes: item.durationMinutes })), journeyState?.journey?.revision) }
  catch (cause) {
    try { await finishAiUsage(db, reservationId, false) } catch { console.error('AI usage finalization failed; reservation will expire.') }
    return proposalError(response, cause)
  }
  try { await finishAiUsage(db, reservationId, true) } catch { console.error('AI usage finalization failed; reservation will expire.') }
  response.status(201).json({ proposal: { ...present(proposal, day), changes: explainDayChange(before, generated), route, route_scope: parsed.data.journey_only ? 'remaining' : 'full_day', schedule_review } })
})

aiDayRevisionRouter.get('/proposals/:id', async (request, response) => {
  const parsed = id.safeParse(request.params.id)
  if (!parsed.success) return sendError(response, 400, 'INVALID_PROPOSAL_ID', 'Proposal ID is invalid.')
  const { db, userId } = response.locals.auth as AuthContext
  try {
    const proposal = await getDayRevision(db, userId, parsed.data)
    const itinerary = await getItinerary(db, userId, proposal.trip_id)
    const day = itinerary.days.find(day => day.id === proposal.day_id)
    if (proposal.status === 'applied') return response.json({ proposal: present(proposal, day) })
    if (itinerary.trip.revision !== proposal.base_revision) throw new DayRevisionError('STALE')
    const origin = await getTripOrigin(db, userId, proposal.trip_id)
    const completed = new Set<string>()
    if (proposal.journey_revision != null) {
      const owned = await readJourney(db, userId, proposal.trip_id, proposal.day_id)
      if (owned.journey?.revision !== proposal.journey_revision) throw new DayRevisionError('STALE')
      for (const [itemId, state] of Object.entries(owned.journey.progress)) if (state === 'visited' || state === 'skipped') completed.add(itemId)
    }
    const stops = proposal.operations.map(operation => ({ operation, item: day?.items.find(item => item.id === operation.itemId) }))
    const firstRemaining = stops.findIndex(stop => !completed.has(stop.operation.itemId))
    const remaining = completed.size && firstRemaining > 0 ? stops.slice(firstRemaining - 1) : stops
    const routeOrigin = completed.size ? null : origin
    let route: Awaited<ReturnType<typeof walkingRoute>> | null = null
    if (remaining.every(stop => stop.item?.place_latitude != null && stop.item.place_longitude != null) && remaining.length + (routeOrigin ? 1 : 0) + (origin?.return_to_origin ? 1 : 0) > 1) {
      try { route = await walkingRoute([...(routeOrigin ? [[routeOrigin.longitude, routeOrigin.latitude] as [number, number]] : []), ...remaining.map(stop => [stop.item!.place_longitude!, stop.item!.place_latitude!] as [number, number]), ...(origin?.return_to_origin ? [[origin.longitude, origin.latitude] as [number, number]] : [])]) }
      catch { /* Recovery displays an unverified route rather than an invented total. */ }
    }
    const schedule_review = reviewWalkingSchedule(remaining.map(stop => ({ name: stop.item?.title ?? 'Stop unavailable', startTime: stop.operation.startTime, durationMinutes: stop.operation.durationMinutes })), route, routeOrigin?.name, origin?.return_to_origin, origin?.name)
    response.json({ proposal: { ...present(proposal, day), origin, route, schedule_review } })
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
