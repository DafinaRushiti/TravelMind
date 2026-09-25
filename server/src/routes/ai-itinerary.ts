import { Router, type Response } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { aiConfigured } from '../services/ai-service'
import { AiUsageError, finishAiUsage, reserveAiUsage } from '../services/ai-usage-service'
import { AiProposalError, applyAiProposal, createAiProposal, getAiProposal } from '../services/ai-proposal-service'
import { getFavorite, listFavorites } from '../services/favorite-service'
import { DestinationProviderError, resolveDestinationCenter } from '../services/destination-service'
import { getItinerary } from '../services/itinerary-service'
import { generateItinerary, ItineraryGenerationError } from '../services/itinerary-generation-service'
import { tripError } from './trips'

const id = z.string().uuid()
const generateBody = z.object({ trip_id: id, day_id: id, preferences: z.string().trim().max(500).default('') }).strict()

function proposalError(response: Response, cause: unknown) {
  if (cause instanceof AiProposalError) {
    if (cause.code === 'NOT_FOUND') return sendError(response, 404, 'AI_PROPOSAL_NOT_FOUND', 'Proposal not found.')
    if (cause.code === 'STALE') return sendError(response, 409, 'AI_PROPOSAL_STALE', 'Your trip changed. Generate a new proposal.')
    if (cause.code === 'EXPIRED') return sendError(response, 410, 'AI_PROPOSAL_EXPIRED', 'This proposal expired. Generate a new one.')
    if (cause.code === 'INVALID') return sendError(response, 400, 'AI_PROPOSAL_INVALID', 'Proposal details are invalid.')
  }
  return sendError(response, 502, 'AI_PROPOSAL_UNAVAILABLE', 'Proposal storage is temporarily unavailable.')
}

export const aiItineraryRouter = Router()
aiItineraryRouter.use(requireAuth)

aiItineraryRouter.post('/proposals', async (request, response) => {
  const parsed = generateBody.safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_AI_ITINERARY', 'Trip, day, or preferences are invalid.')
  if (!aiConfigured()) return sendError(response, 503, 'AI_NOT_CONFIGURED', 'AI Guide is not configured yet.')
  const { db, userId } = response.locals.auth as AuthContext
  let itinerary: Awaited<ReturnType<typeof getItinerary>>
  try { itinerary = await getItinerary(db, userId, parsed.data.trip_id) }
  catch (cause) { return tripError(response, cause) }
  const day = itinerary.days.find(value => value.id === parsed.data.day_id)
  if (!day) return sendError(response, 404, 'DAY_NOT_FOUND', 'Trip day not found.')
  let favorites: Awaited<ReturnType<typeof listFavorites>>['favorites']
  try {
    const center = await resolveDestinationCenter(itinerary.trip.destination_name, itinerary.trip.destination_country)
    favorites = (await listFavorites(db, userId, 1, center)).favorites
  } catch (cause) {
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'DESTINATIONS_NOT_CONFIGURED', 'Destination lookup is not configured.')
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_FOUND') return sendError(response, 422, 'DESTINATION_UNRESOLVED', 'Trip destination could not be verified. Check its city and country before planning.')
    if (cause instanceof DestinationProviderError) return sendError(response, 502, 'DESTINATIONS_UNAVAILABLE', 'Destination lookup is temporarily unavailable.')
    return sendError(response, 502, 'FAVORITES_UNAVAILABLE', 'Saved places are temporarily unavailable.')
  }
  const existingIds = new Set(day.items.map(value => value.external_place_id).filter(Boolean))
  const candidates = favorites.filter(value => !existingIds.has(value.external_place_id)).slice(0, 12)
  if (candidates.length === 0) return sendError(response, 422, 'NO_SAVED_PLACES', `No saved places near ${itinerary.trip.destination_name} are available for this day. Explore places there or add one directly to your trip.`)

  let reservationId: string
  try { reservationId = await reserveAiUsage(db, response.locals.auth as AuthContext) }
  catch (cause) {
    if (cause instanceof AiUsageError && cause.code === 'DAILY_LIMIT') return sendError(response, 429, 'AI_DAILY_LIMIT', 'Daily AI Guide limit reached. Try again tomorrow (UTC).')
    if (cause instanceof AiUsageError && cause.code === 'CONCURRENT_LIMIT') return sendError(response, 429, 'AI_CONCURRENT_LIMIT', 'An AI Guide response is already in progress. Try again shortly.')
    return sendError(response, 503, 'AI_USAGE_UNAVAILABLE', 'AI Guide usage checks are temporarily unavailable.')
  }

  const controller = new AbortController()
  response.on('close', () => { if (!response.writableEnded) controller.abort() })
  let proposal: Awaited<ReturnType<typeof createAiProposal>> | undefined
  let failure: unknown
  try {
    const generated = await generateItinerary(day.date, itinerary.trip.destination_name, parsed.data.preferences, candidates, day.items, controller.signal)
    const operations = generated.items.map(item => ({ dayId: day.id, favoriteId: item.favoriteId, startTime: item.startTime, durationMinutes: item.durationMinutes }))
    proposal = await createAiProposal(db, itinerary.trip.id, itinerary.trip.revision, operations)
  } catch (cause) { failure = cause }
  try { await finishAiUsage(db, reservationId, Boolean(proposal)) }
  catch { console.error('AI usage finalization failed; reservation will expire.') }
  if (!proposal) {
    if (failure instanceof AiProposalError) return proposalError(response, failure)
    if (failure instanceof ItineraryGenerationError && failure.code === 'INVALID_OUTPUT') return sendError(response, 502, 'AI_INVALID_OUTPUT', 'The generated plan was invalid. Please try again.')
    return sendError(response, 502, 'AI_UNAVAILABLE', 'AI itinerary generation is temporarily unavailable.')
  }
  response.status(201).json({ proposal: {
    id: proposal.id, trip_id: proposal.trip_id, base_revision: proposal.base_revision,
    status: proposal.status, expires_at: proposal.expires_at,
    items: proposal.operations.map(operation => {
      const favorite = candidates.find(value => value.id === operation.favoriteId)
      return { day_id: operation.dayId, favorite_id: operation.favoriteId, name: favorite?.name ?? 'Saved place', address: favorite?.address ?? null, latitude: favorite?.latitude ?? null, longitude: favorite?.longitude ?? null, start_time: operation.startTime, duration_minutes: operation.durationMinutes }
    }),
  } })
})

aiItineraryRouter.get('/proposals/:id', async (request, response) => {
  const proposalId = id.safeParse(request.params.id)
  if (!proposalId.success) return sendError(response, 400, 'INVALID_PROPOSAL_ID', 'Proposal ID is invalid.')
  const { db, userId } = response.locals.auth as AuthContext
  try {
    const proposal = await getAiProposal(db, userId, proposalId.data)
    const itinerary = await getItinerary(db, userId, proposal.trip_id)
    const items = await Promise.all(proposal.operations.map(async operation => {
      const favorite = await getFavorite(db, userId, operation.favoriteId).catch(() => null)
      const day = itinerary.days.find(value => value.id === operation.dayId)
      return { day_id: operation.dayId, date: day?.date ?? null, favorite_id: operation.favoriteId,
        name: favorite?.name ?? 'Saved place unavailable', address: favorite?.address ?? null,
        start_time: operation.startTime, duration_minutes: operation.durationMinutes }
    }))
    response.json({ proposal: { ...proposal, items } })
  }
  catch (cause) { proposalError(response, cause) }
})

aiItineraryRouter.post('/proposals/:id/apply', async (request, response) => {
  const proposalId = id.safeParse(request.params.id)
  if (!proposalId.success) return sendError(response, 400, 'INVALID_PROPOSAL_ID', 'Proposal ID is invalid.')
  const { db } = response.locals.auth as AuthContext
  try {
    const proposal = await applyAiProposal(db, proposalId.data)
    response.json({ proposal: { id: proposal.id, trip_id: proposal.trip_id, status: proposal.status, applied_revision: proposal.applied_revision } })
  } catch (cause) { proposalError(response, cause) }
})
