import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { NextFunction, Request, Response } from 'express'
import { sendError } from './errors'

export interface AuthContext { userId: string; email?: string; db: SupabaseClient }

export async function requireAuth(request: Request, response: Response, next: NextFunction) {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) {
    sendError(response, 503, 'AUTH_UNAVAILABLE', 'Authentication is not configured.')
    return
  }

  const match = /^Bearer ([^\s]+)$/.exec(request.get('authorization') ?? '')
  if (!match) {
    sendError(response, 401, 'UNAUTHORIZED', 'A bearer token is required.')
    return
  }

  try {
    const db = createClient(url, key, {
      global: { headers: { Authorization: `Bearer ${match[1]}` } },
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    })
    const { data, error } = await db.auth.getClaims(match[1])
    const claims = data?.claims
    const expectedIssuer = `${url.replace(/\/$/, '')}/auth/v1`
    if (error || !claims || claims.iss !== expectedIssuer || claims.aud !== 'authenticated' ||
      typeof claims.sub !== 'string' || typeof claims.exp !== 'number' || claims.exp <= Math.floor(Date.now() / 1000)) {
      sendError(response, 401, 'UNAUTHORIZED', 'Invalid or expired access token.')
      return
    }
    response.locals.auth = { userId: claims.sub, email: typeof claims.email === 'string' ? claims.email : undefined, db } satisfies AuthContext
    next()
  } catch {
    sendError(response, 503, 'AUTH_UNAVAILABLE', 'Authentication could not be verified.')
  }
}
