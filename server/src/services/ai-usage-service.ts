import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import type { AuthContext } from '../middleware/auth'

const localReservations = new Map<string, { userId: string; expiresAt: number }>()

function developmentExemption(auth?: Pick<AuthContext, 'userId' | 'email'>): auth is Pick<AuthContext, 'userId' | 'email'> {
  const allowedEmail = process.env.AI_DEV_UNLIMITED_EMAIL?.trim().toLowerCase()
  const localOrigin = process.env.CLIENT_URL
  if (!auth?.userId || !auth.email || !allowedEmail || process.env.NODE_ENV !== 'development' || !localOrigin) return false
  try {
    return ['localhost', '127.0.0.1'].includes(new URL(localOrigin).hostname) && auth.email.toLowerCase() === allowedEmail
  } catch { return false }
}

export class AiUsageError extends Error {
  constructor(public readonly code: 'DAILY_LIMIT' | 'CONCURRENT_LIMIT' | 'UNAVAILABLE') { super(code) }
}

export async function reserveAiUsage(db: SupabaseClient, auth?: Pick<AuthContext, 'userId' | 'email'>): Promise<string> {
  if (developmentExemption(auth)) {
    const now = Date.now()
    for (const [id, reservation] of localReservations) if (reservation.expiresAt <= now) localReservations.delete(id)
    if ([...localReservations.values()].some(reservation => reservation.userId === auth.userId)) throw new AiUsageError('CONCURRENT_LIMIT')
    const id = `dev:${randomUUID()}`
    localReservations.set(id, { userId: auth.userId, expiresAt: now + 45_000 })
    return id
  }
  const { data, error } = await db.rpc('reserve_ai_request')
  if (error) {
    if (error.message === 'AI_DAILY_LIMIT') throw new AiUsageError('DAILY_LIMIT')
    if (error.message === 'AI_CONCURRENT_LIMIT') throw new AiUsageError('CONCURRENT_LIMIT')
    throw new AiUsageError('UNAVAILABLE')
  }
  const parsed = z.string().uuid().safeParse(data)
  if (!parsed.success) throw new AiUsageError('UNAVAILABLE')
  return parsed.data
}

export async function finishAiUsage(db: SupabaseClient, reservationId: string, success: boolean): Promise<void> {
  if (reservationId.startsWith('dev:')) {
    localReservations.delete(reservationId)
    return
  }
  const { data, error } = await db.rpc('finish_ai_request', { p_reservation_id: reservationId, p_success: success })
  if (error || data !== true) throw new AiUsageError('UNAVAILABLE')
}
