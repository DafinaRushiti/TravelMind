import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

export class AiUsageError extends Error {
  constructor(public readonly code: 'DAILY_LIMIT' | 'CONCURRENT_LIMIT' | 'UNAVAILABLE') { super(code) }
}

export async function reserveAiUsage(db: SupabaseClient): Promise<string> {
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
  const { data, error } = await db.rpc('finish_ai_request', { p_reservation_id: reservationId, p_success: success })
  if (error || data !== true) throw new AiUsageError('UNAVAILABLE')
}
