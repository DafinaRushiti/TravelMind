import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'
import { tripError } from './trips'
import { clearTripOrigin, getTripOrigin, OriginError, searchTripOrigins, setTripOrigin } from '../services/trip-origin-service'

const id = z.string().uuid()
const query = z.string().trim().min(3).max(160)
const saveBody = z.object({ query, place_id: z.string().min(1).max(512), return_to_origin: z.boolean().default(false), kind: z.enum(['stay', 'start']), expected_revision: z.number().int().nonnegative() }).strict()
const clearBody = z.object({ expected_revision: z.number().int().nonnegative() }).strict()
export const tripOriginRouter = Router()
tripOriginRouter.use('/trips/:tripId/origin', requireAuth)

tripOriginRouter.get('/trips/:tripId/origin', async (request, response) => {
  const tripId = id.safeParse(request.params.tripId)
  if (!tripId.success) return sendError(response, 400, 'INVALID_TRIP_ID', 'Invalid trip ID.')
  const { db, userId } = response.locals.auth as AuthContext
  try { response.json({ origin: await getTripOrigin(db, userId, tripId.data) }) } catch (cause) { tripError(response, cause) }
})

tripOriginRouter.post('/trips/:tripId/origin/search', async (request, response) => {
  const tripId = id.safeParse(request.params.tripId)
  const parsed = z.object({ query }).strict().safeParse(request.body)
  if (!tripId.success || !parsed.success) return sendError(response, 400, 'INVALID_ORIGIN_SEARCH', 'Enter a hotel or address in this destination.')
  const { db, userId } = response.locals.auth as AuthContext
  try { response.json({ choices: await searchTripOrigins(db, userId, tripId.data, parsed.data.query) }) }
  catch (cause) { if (cause instanceof OriginError) return sendError(response, cause.code === 'NOT_CONFIGURED' ? 503 : 502, 'ORIGIN_SEARCH_UNAVAILABLE', 'Could not verify this starting place. Try again.'); tripError(response, cause) }
})

tripOriginRouter.put('/trips/:tripId/origin', async (request, response) => {
  const tripId = id.safeParse(request.params.tripId)
  const parsed = saveBody.safeParse(request.body)
  if (!tripId.success || !parsed.success) return sendError(response, 400, 'INVALID_ORIGIN', 'Choose a verified starting place.')
  const { db, userId } = response.locals.auth as AuthContext
  try { response.json({ origin: await setTripOrigin(db, userId, tripId.data, parsed.data.expected_revision, parsed.data.query, parsed.data.place_id, parsed.data.kind, parsed.data.return_to_origin) }) }
  catch (cause) { if (cause instanceof OriginError) return sendError(response, cause.code === 'NOT_FOUND' ? 422 : 502, 'ORIGIN_NOT_VERIFIED', 'This starting place could not be verified. Search again.'); tripError(response, cause) }
})

tripOriginRouter.delete('/trips/:tripId/origin', async (request, response) => {
  const tripId = id.safeParse(request.params.tripId)
  const parsed = clearBody.safeParse(request.body)
  if (!tripId.success || !parsed.success) return sendError(response, 400, 'INVALID_ORIGIN', 'Trip revision is required.')
  const { db, userId } = response.locals.auth as AuthContext
  try { await clearTripOrigin(db, userId, tripId.data, parsed.data.expected_revision); response.status(204).send() }
  catch (cause) { tripError(response, cause) }
})
