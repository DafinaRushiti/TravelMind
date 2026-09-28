import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { aiConfigured, AiProviderError, askAiGuide, askAiGuideWithDiscovery, askAiGuideWithProposal, type TripChangeContext } from '../services/ai-service'
import { AiUsageError, finishAiUsage, reserveAiUsage } from '../services/ai-usage-service'
import { extractPlanningContext, planningContextSchema, validatePlanningContext } from '../services/planning-context-service'
import { getTrip } from '../services/trip-service'
import { tripError } from './trips'
import { previewTrip } from '../services/trip-preview-service'
import { DestinationProviderError, resolveDestinationCenter } from '../services/destination-service'
import { getItinerary } from '../services/itinerary-service'
import { listFavorites } from '../services/favorite-service'

const bodySchema = z.object({
  message: z.string().trim().min(1).max(2000),
  language: z.enum(['en', 'sq', 'de']).optional(),
  trip_id: z.string().uuid().optional(),
  day_id: z.string().uuid().optional(),
  destination_selection: z.object({
    destination_id: z.string().min(1).max(512), destination_name: z.string().min(1).max(200),
    destination_country: z.string().max(120).nullable(), start_date: z.string(), end_date: z.string(),
  }).strict().optional(),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(1000) }).strict()).max(6)
    .refine(items => items.reduce((length, item) => length + item.content.length, 0) <= 4000).default([]),
}).strict().refine(value => !(value.trip_id && value.destination_selection) && (!value.day_id || Boolean(value.trip_id)))

export const aiRouter = Router()
aiRouter.post('/planning-context', requireAuth, async (request, response) => {
  const parsed = z.object({ message: z.string().trim().min(1).max(2000), context: planningContextSchema.optional() }).strict().safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_AI_REQUEST', 'Trip description is invalid.')
  if (parsed.data.context) {
    try { validatePlanningContext(parsed.data.context) }
    catch { return sendError(response, 400, 'INVALID_AI_REQUEST', 'Previous trip brief is invalid.') }
  }
  if (!aiConfigured()) return sendError(response, 503, 'AI_NOT_CONFIGURED', 'AI Guide is not configured yet.')
  const auth = response.locals.auth as AuthContext
  const { db } = auth
  let reservationId: string
  try { reservationId = await reserveAiUsage(db, auth) }
  catch (cause) {
    if (cause instanceof AiUsageError && cause.code === 'DAILY_LIMIT') return sendError(response, 429, 'AI_DAILY_LIMIT', 'Daily AI Guide limit reached. Try again tomorrow (UTC).')
    if (cause instanceof AiUsageError && cause.code === 'CONCURRENT_LIMIT') return sendError(response, 429, 'AI_CONCURRENT_LIMIT', 'An AI Guide response is already in progress. Try again shortly.')
    return sendError(response, 503, 'AI_USAGE_UNAVAILABLE', 'AI Guide usage checks are temporarily unavailable.')
  }
  const controller = new AbortController()
  response.on('close', () => { if (!response.writableEnded) controller.abort() })
  let preview: Awaited<ReturnType<typeof extractPlanningContext>> | undefined
  try { preview = await extractPlanningContext(parsed.data.message, parsed.data.context, controller.signal) }
  catch { /* A malformed or unavailable provider response is never sent to the client. */ }
  try { await finishAiUsage(db, reservationId, Boolean(preview)) }
  catch { console.error('AI usage finalization failed; reservation will expire.') }
  if (!preview) return sendError(response, 502, 'AI_UNAVAILABLE', 'AI Guide could not prepare a trip brief. Please try again.')
  response.json(preview)
})
aiRouter.post('/chat', requireAuth, async (request, response) => {
  const parsed = bodySchema.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_AI_REQUEST', 'Message or conversation history is invalid.')
  if (!aiConfigured()) return sendError(response, 503, 'AI_NOT_CONFIGURED', 'AI Guide is not configured yet.')
  const auth = response.locals.auth as AuthContext
  const { db, userId } = auth
  let context: { destination?: string; tripSummary?: string } | undefined
  let changeContext: TripChangeContext | undefined
  if (parsed.data.destination_selection) {
    try { await previewTrip(parsed.data.destination_selection) }
    catch (cause) {
      if (cause instanceof DestinationProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'DESTINATIONS_NOT_CONFIGURED', 'Destination verification is not configured.')
      if (cause instanceof DestinationProviderError && cause.code === 'UNAVAILABLE') return sendError(response, 502, 'DESTINATIONS_UNAVAILABLE', 'Destination verification is temporarily unavailable.')
      return sendError(response, 400, 'DESTINATION_NOT_VERIFIED', 'Choose a verified city and valid trip dates.')
    }
  }
  if (parsed.data.trip_id) {
    try {
      const trip = await getTrip(db, userId, parsed.data.trip_id)
      context = { destination: trip.destination_name, tripSummary: `Trip dates ${trip.start_date} through ${trip.end_date}; timezone ${trip.destination_timezone}.` }
    } catch (cause) { return tripError(response, cause) }
  }
  if (parsed.data.trip_id && parsed.data.day_id) {
    let owned: Awaited<ReturnType<typeof getItinerary>>
    try { owned = await getItinerary(db, userId, parsed.data.trip_id) }
    catch (cause) { return tripError(response, cause) }
    const day = owned.days.find(value => value.id === parsed.data.day_id)
    if (!day) return sendError(response, 404, 'DAY_NOT_FOUND', 'Trip day not found.')
    try {
      const center = await resolveDestinationCenter(owned.trip.destination_name, owned.trip.destination_country)
      const favorites = (await listFavorites(db, userId, 1, center)).favorites
      const existing = new Set(day.items.map(value => value.external_place_id).filter(Boolean))
      const candidates = favorites.filter(value => !existing.has(value.external_place_id)).slice(0, 12)
        .map(value => ({ id: value.id, name: value.name, address: value.address }))
      if (candidates.length) changeContext = {
        tripId: owned.trip.id, dayId: day.id, date: day.date, destination: owned.trip.destination_name,
        revision: owned.trip.revision, candidates,
      }
    } catch {
      // A provider or favorites failure must not break ordinary, read-only chat.
      changeContext = undefined
    }
  }

  let reservationId: string
  try { reservationId = await reserveAiUsage(db, auth) }
  catch (cause) {
    if (cause instanceof AiUsageError && cause.code === 'DAILY_LIMIT') return sendError(response, 429, 'AI_DAILY_LIMIT', 'Daily AI Guide limit reached. Try again tomorrow (UTC).')
    if (cause instanceof AiUsageError && cause.code === 'CONCURRENT_LIMIT') return sendError(response, 429, 'AI_CONCURRENT_LIMIT', 'An AI Guide response is already in progress. Try again shortly.')
    return sendError(response, 503, 'AI_USAGE_UNAVAILABLE', 'AI Guide usage checks are temporarily unavailable.')
  }

  const controller = new AbortController()
  response.on('close', () => { if (!response.writableEnded) controller.abort() })
  let answer: { reply: string; places?: unknown[]; proposal?: unknown } | undefined
  let providerError: unknown
  try {
    answer = parsed.data.destination_selection
      ? await askAiGuideWithDiscovery(parsed.data.message, parsed.data.destination_selection, response.locals.auth as AuthContext, parsed.data.history, controller.signal, parsed.data.language ?? 'en')
      : changeContext
        ? await askAiGuideWithProposal(parsed.data.message, changeContext, response.locals.auth as AuthContext, parsed.data.history, controller.signal, parsed.data.language ?? 'en')
        : { reply: await askAiGuide(parsed.data.message, context, parsed.data.history, controller.signal, parsed.data.language ?? 'en') }
  }
  catch (cause) { providerError = cause }
  try { await finishAiUsage(db, reservationId, Boolean(answer)) }
  catch { console.error('AI usage finalization failed; reservation will expire.') }
  if (!answer) {
    if (providerError instanceof AiProviderError && providerError.code === 'INVALID_INPUT') return sendError(response, 400, 'INVALID_AI_REQUEST', 'Message or conversation history is invalid.')
    return sendError(response, 502, 'AI_UNAVAILABLE', 'AI Guide is temporarily unavailable. Please try again later.')
  }
  response.json(parsed.data.destination_selection ? { ...answer, destination_id: parsed.data.destination_selection.destination_id } : answer)
})
