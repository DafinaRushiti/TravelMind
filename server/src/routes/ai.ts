import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { aiConfigured, AiProviderError, askAiGuide } from '../services/ai-service'
import { AiUsageError, finishAiUsage, reserveAiUsage } from '../services/ai-usage-service'
import { extractPlanningContext } from '../services/planning-context-service'
import { getTrip } from '../services/trip-service'
import { tripError } from './trips'

const bodySchema = z.object({
  message: z.string().trim().min(1).max(2000),
  trip_id: z.string().uuid().optional(),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().trim().min(1).max(1000) }).strict()).max(6)
    .refine(items => items.reduce((length, item) => length + item.content.length, 0) <= 4000).default([]),
}).strict()

export const aiRouter = Router()
aiRouter.post('/planning-context', requireAuth, async (request, response) => {
  const parsed = z.object({ message: z.string().trim().min(1).max(2000) }).strict().safeParse(request.body)
  if (!parsed.success) return sendError(response, 400, 'INVALID_AI_REQUEST', 'Trip description is invalid.')
  if (!aiConfigured()) return sendError(response, 503, 'AI_NOT_CONFIGURED', 'AI Guide is not configured yet.')
  const { db } = response.locals.auth as AuthContext
  let reservationId: string
  try { reservationId = await reserveAiUsage(db) }
  catch (cause) {
    if (cause instanceof AiUsageError && cause.code === 'DAILY_LIMIT') return sendError(response, 429, 'AI_DAILY_LIMIT', 'Daily AI Guide limit reached. Try again tomorrow (UTC).')
    if (cause instanceof AiUsageError && cause.code === 'CONCURRENT_LIMIT') return sendError(response, 429, 'AI_CONCURRENT_LIMIT', 'An AI Guide response is already in progress. Try again shortly.')
    return sendError(response, 503, 'AI_USAGE_UNAVAILABLE', 'AI Guide usage checks are temporarily unavailable.')
  }
  const controller = new AbortController()
  response.on('close', () => { if (!response.writableEnded) controller.abort() })
  let preview: Awaited<ReturnType<typeof extractPlanningContext>> | undefined
  try { preview = await extractPlanningContext(parsed.data.message, controller.signal) }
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
  const { db, userId } = response.locals.auth as AuthContext
  let context: { destination?: string; tripSummary?: string } | undefined
  if (parsed.data.trip_id) {
    try {
      const trip = await getTrip(db, userId, parsed.data.trip_id)
      context = { destination: trip.destination_name, tripSummary: `Trip dates ${trip.start_date} through ${trip.end_date}; timezone ${trip.destination_timezone}.` }
    } catch (cause) { return tripError(response, cause) }
  }

  let reservationId: string
  try { reservationId = await reserveAiUsage(db) }
  catch (cause) {
    if (cause instanceof AiUsageError && cause.code === 'DAILY_LIMIT') return sendError(response, 429, 'AI_DAILY_LIMIT', 'Daily AI Guide limit reached. Try again tomorrow (UTC).')
    if (cause instanceof AiUsageError && cause.code === 'CONCURRENT_LIMIT') return sendError(response, 429, 'AI_CONCURRENT_LIMIT', 'An AI Guide response is already in progress. Try again shortly.')
    return sendError(response, 503, 'AI_USAGE_UNAVAILABLE', 'AI Guide usage checks are temporarily unavailable.')
  }

  const controller = new AbortController()
  response.on('close', () => { if (!response.writableEnded) controller.abort() })
  let answer: string | undefined
  let providerError: unknown
  try { answer = await askAiGuide(parsed.data.message, context, parsed.data.history, controller.signal) }
  catch (cause) { providerError = cause }
  try { await finishAiUsage(db, reservationId, Boolean(answer)) }
  catch { console.error('AI usage finalization failed; reservation will expire.') }
  if (!answer) {
    if (providerError instanceof AiProviderError && providerError.code === 'INVALID_INPUT') return sendError(response, 400, 'INVALID_AI_REQUEST', 'Message or conversation history is invalid.')
    return sendError(response, 502, 'AI_UNAVAILABLE', 'AI Guide is temporarily unavailable. Please try again later.')
  }
  response.json({ reply: answer })
})
