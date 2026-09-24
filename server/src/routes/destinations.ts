import { Router } from 'express'
import { z } from 'zod'
import { requireAuth } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { DestinationProviderError, searchDestinations } from '../services/destination-service'
import { previewDates, previewTrip } from '../services/trip-preview-service'

const querySchema = z.object({ q: z.string().trim().min(3).max(100) }).strict()
const previewSchema = z.object({
  destination_id: z.string().trim().min(1).max(512),
  destination_name: z.string().trim().min(1).max(200),
  destination_country: z.string().trim().min(1).max(120).nullable(),
  start_date: z.string(), end_date: z.string(),
}).strict()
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

destinationsRouter.post('/trip-preview', requireAuth, async (request, response) => {
  const parsed = previewSchema.safeParse(request.body)
  if (!parsed.success || !previewDates(parsed.data.start_date, parsed.data.end_date)) return sendError(response, 400, 'INVALID_TRIP_PREVIEW', 'Choose valid dates in order, for a trip of at most 366 days.')
  try { response.json(await previewTrip(parsed.data)) }
  catch (cause) {
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_FOUND') return sendError(response, 400, 'DESTINATION_NOT_VERIFIED', 'Choose a city from the destination results and try again.')
    if (cause instanceof DestinationProviderError && cause.code === 'NOT_CONFIGURED') return sendError(response, 503, 'DESTINATIONS_NOT_CONFIGURED', 'Destination verification is not configured.')
    sendError(response, 502, 'DESTINATIONS_UNAVAILABLE', 'Destination verification is temporarily unavailable.')
  }
})
