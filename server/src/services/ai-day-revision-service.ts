import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

export const dayRevisionOperationSchema = z.object({
  itemId: z.string().uuid(), startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  durationMinutes: z.number().int().min(15).max(240),
}).strict()
const proposalSchema = z.object({
  id: z.string().uuid(), user_id: z.string().uuid(), trip_id: z.string().uuid(), day_id: z.string().uuid(),
  base_revision: z.number().int().nonnegative(), operations: z.array(dayRevisionOperationSchema).min(1),
  status: z.enum(['pending', 'applied']), created_at: z.string(), expires_at: z.string(),
  applied_at: z.string().nullable(), applied_revision: z.number().int().nonnegative().nullable(),
  journey_revision: z.number().int().nonnegative().nullable().optional(), locked_items: z.array(z.unknown()).nullable().optional(),
})
export type DayRevisionProposal = z.infer<typeof proposalSchema>
export class DayRevisionError extends Error {
  constructor(public readonly code: 'NOT_FOUND' | 'STALE' | 'EXPIRED' | 'INVALID' | 'UNAVAILABLE') { super(code) }
}
function parse(data: unknown) {
  const result = proposalSchema.safeParse(data)
  if (!result.success) throw new DayRevisionError('UNAVAILABLE')
  return result.data
}
function check(error: { message: string } | null) {
  if (!error) return
  if (['AI_PROPOSAL_NOT_FOUND', 'TRIP_NOT_FOUND'].includes(error.message)) throw new DayRevisionError('NOT_FOUND')
  if (error.message === 'AI_PROPOSAL_STALE' || error.message === 'JOURNEY_CHANGED' || error.message === 'JOURNEY_LOCKED_STOP') throw new DayRevisionError('STALE')
  if (error.message === 'AI_PROPOSAL_EXPIRED') throw new DayRevisionError('EXPIRED')
  if (error.message === 'AI_PROPOSAL_INVALID') throw new DayRevisionError('INVALID')
  throw new DayRevisionError('UNAVAILABLE')
}
export async function createDayRevision(db: SupabaseClient, tripId: string, dayId: string, revision: number, operations: z.infer<typeof dayRevisionOperationSchema>[], journeyRevision?: number) {
  const { data, error } = journeyRevision === undefined
    ? await db.rpc('create_ai_day_revision_proposal', { p_trip_id: tripId, p_day_id: dayId, p_base_revision: revision, p_operations: operations })
    : await db.rpc('create_journey_day_revision_proposal', { p_trip_id: tripId, p_day_id: dayId, p_base_revision: revision, p_journey_revision: journeyRevision, p_operations: operations })
  check(error)
  return parse(data)
}
export async function getDayRevision(db: SupabaseClient, userId: string, id: string) {
  const { data, error } = await db.from('ai_day_revision_proposals').select('*').eq('id', id).eq('user_id', userId).maybeSingle()
  check(error)
  if (!data) throw new DayRevisionError('NOT_FOUND')
  return parse(data)
}
export async function applyDayRevision(db: SupabaseClient, id: string) {
  const { data, error } = await db.rpc('apply_ai_day_revision_proposal', { p_proposal_id: id })
  check(error)
  return parse(data)
}
