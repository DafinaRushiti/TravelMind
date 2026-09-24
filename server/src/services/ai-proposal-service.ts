import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

export const proposalOperationSchema = z.object({
  dayId: z.string().uuid(), favoriteId: z.string().uuid(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  durationMinutes: z.number().int().min(15).max(240),
}).strict()
export const proposalSchema = z.object({
  id: z.string().uuid(), user_id: z.string().uuid(), trip_id: z.string().uuid(),
  base_revision: z.number().int().nonnegative(),
  operations: z.array(proposalOperationSchema).min(1).max(8),
  status: z.enum(['pending', 'applied']),
  created_at: z.string(), expires_at: z.string(),
  applied_at: z.string().nullable(), applied_revision: z.number().int().nonnegative().nullable(),
})
export type AiProposal = z.infer<typeof proposalSchema>
export class AiProposalError extends Error {
  constructor(public readonly code: 'NOT_FOUND' | 'STALE' | 'EXPIRED' | 'INVALID' | 'UNAVAILABLE') { super(code) }
}

function parseProposal(data: unknown): AiProposal {
  const parsed = proposalSchema.safeParse(data)
  if (!parsed.success) throw new AiProposalError('UNAVAILABLE')
  return parsed.data
}
function mapError(error: { message: string } | null) {
  if (!error) return
  if (['AI_PROPOSAL_NOT_FOUND', 'TRIP_NOT_FOUND'].includes(error.message)) throw new AiProposalError('NOT_FOUND')
  if (error.message === 'AI_PROPOSAL_STALE') throw new AiProposalError('STALE')
  if (error.message === 'AI_PROPOSAL_EXPIRED') throw new AiProposalError('EXPIRED')
  if (error.message === 'AI_PROPOSAL_INVALID') throw new AiProposalError('INVALID')
  throw new AiProposalError('UNAVAILABLE')
}

export async function createAiProposal(db: SupabaseClient, tripId: string, baseRevision: number, operations: z.infer<typeof proposalOperationSchema>[]) {
  const { data, error } = await db.rpc('create_ai_itinerary_proposal', { p_trip_id: tripId, p_base_revision: baseRevision, p_operations: operations })
  mapError(error)
  return parseProposal(data)
}

export async function applyAiProposal(db: SupabaseClient, proposalId: string) {
  const { data, error } = await db.rpc('apply_ai_itinerary_proposal', { p_proposal_id: proposalId })
  mapError(error)
  return parseProposal(data)
}

export async function getAiProposal(db: SupabaseClient, userId: string, proposalId: string) {
  const { data, error } = await db.from('ai_itinerary_proposals').select('*').eq('id', proposalId).eq('user_id', userId).maybeSingle()
  mapError(error)
  if (!data) throw new AiProposalError('NOT_FOUND')
  return parseProposal(data)
}
