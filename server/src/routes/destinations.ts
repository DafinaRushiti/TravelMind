import { Router } from 'express'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { DestinationProviderError, searchDestinations } from '../services/destination-service'

const querySchema = z.object({ q: z.string().trim().min(3).max(100) }).strict()
export const destinationsRouter = Router()

destinationsRouter.get('/search', requireAuth, async (request, response) => {
  const parsed = querySchema.safeParse(request.query)
  if (!parsed.success) return sendError(response, 400, 'INVALID_DESTINATION_SEARCH', 'Search text must be 3–100 characters.')
  try { response.json(await searchDestinations(parsed.data.q)) }
  catch (cause) {
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'DESTINATIONS_NOT_CONFIGURED', 'Destination search is not configured.')
    sendError(response, 502, 'DESTINATIONS_UNAVAILABLE', 'Destination search is temporarily unavailable.')
  }
})
