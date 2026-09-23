import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, type AuthContext } from '../middleware/auth'
import { sendError } from '../middleware/errors'

const updateProfile = z.object({ full_name: z.string().trim().max(120) }).strict()
export const profilesRouter = Router()

profilesRouter.use(requireAuth)

profilesRouter.get('/', async (_request, response) => {
  const { userId, db } = response.locals.auth as AuthContext
  try {
    const { data, error } = await db.from('profiles').select('id,full_name,avatar_url,created_at,updated_at').eq('id', userId).maybeSingle()
    if (error) throw error
    response.json({ profile: data })
  } catch {
    sendError(response, 502, 'PROFILE_UNAVAILABLE', 'Could not load your profile.')
  }
})

profilesRouter.put('/', async (request, response) => {
  const parsed = updateProfile.safeParse(request.body)
  if (!parsed.success) {
    sendError(response, 400, 'INVALID_PROFILE', 'A valid full name is required (maximum 120 characters).')
    return
  }
  const { userId, db } = response.locals.auth as AuthContext
  try {
    const { data, error } = await db.from('profiles').upsert({ id: userId, full_name: parsed.data.full_name }, { onConflict: 'id' }).select('id,full_name,avatar_url,created_at,updated_at').single()
    if (error) throw error
    response.json({ profile: data })
  } catch {
    sendError(response, 502, 'PROFILE_UNAVAILABLE', 'Could not save your profile.')
  }
})
