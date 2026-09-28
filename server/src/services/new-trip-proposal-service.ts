import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { verifiedOriginSchema } from './trip-origin-service'

export const newTripOperationSchema = z.object({
  placeId: z.string().min(1).max(512), name: z.string().min(1).max(160),
  latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180),
  category: z.string().max(120).nullable(), address: z.string().max(300).nullable(),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), durationMinutes: z.number().int().min(15).max(240),
}).strict()
export const multiDayOperationSchema = newTripOperationSchema.extend({ dayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) })
export const fixedCommitmentSchema = z.object({ dayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), placeId: z.string().min(1).max(512), startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), durationMinutes: z.number().int().min(15).max(240) }).strict()
const proposalSchema = z.object({
  origin: verifiedOriginSchema.nullable().optional(),
  id: z.string().uuid(), user_id: z.string().uuid(), title: z.string(),
  destination_name: z.string(), destination_country: z.string().nullable(), destination_timezone: z.string(),
  start_date: z.string(), end_date: z.string(), day_date: z.string(),
  operations: z.array(newTripOperationSchema).min(1),
  multi_day_operations: z.array(multiDayOperationSchema).nullable().optional(),
  fixed_commitments: z.array(fixedCommitmentSchema).max(8).optional(),
  status: z.enum(['pending', 'applied']), created_at: z.string(), expires_at: z.string(),
  applied_at: z.string().nullable(), trip_id: z.string().uuid().nullable(),
})
export type NewTripProposal = z.infer<typeof proposalSchema>
export class NewTripProposalError extends Error {
  constructor(public readonly code: 'NOT_FOUND' | 'EXPIRED' | 'INVALID' | 'UNAVAILABLE') { super(code) }
}
function mapError(error: { message: string } | null) {
  if (!error) return
  if (error.message === 'AI_NEW_TRIP_NOT_FOUND') throw new NewTripProposalError('NOT_FOUND')
  if (error.message === 'AI_NEW_TRIP_EXPIRED') throw new NewTripProposalError('EXPIRED')
  if (error.message === 'AI_NEW_TRIP_INVALID') throw new NewTripProposalError('INVALID')
  throw new NewTripProposalError('UNAVAILABLE')
}
function parse(data: unknown) {
  const result = proposalSchema.safeParse(data)
  if (!result.success) throw new NewTripProposalError('UNAVAILABLE')
  return result.data
}
export async function createNewTripProposal(db: SupabaseClient, fields: {
  title: string; destination_name: string; destination_country: string | null; destination_timezone: string;
  start_date: string; end_date: string; day_date: string; origin?: z.infer<typeof verifiedOriginSchema> | null; operations: z.infer<typeof newTripOperationSchema>[];
}) {
  if (fields.origin) return createMultiDayTripProposal(db, { ...fields, operations: fields.operations.map(item => ({ ...item, dayDate: fields.day_date })) })
  const { data, error } = await db.rpc('create_ai_new_trip_proposal', {
    p_title: fields.title, p_destination_name: fields.destination_name, p_destination_country: fields.destination_country,
    p_destination_timezone: fields.destination_timezone, p_start_date: fields.start_date,
    p_end_date: fields.end_date, p_day_date: fields.day_date, p_operations: fields.operations,
  })
  mapError(error)
  return parse(data)
}
export async function createMultiDayTripProposal(db: SupabaseClient, fields: {
  title: string; destination_name: string; destination_country: string | null; destination_timezone: string;
  start_date: string; end_date: string; operations: z.infer<typeof multiDayOperationSchema>[];
  origin?: z.infer<typeof verifiedOriginSchema> | null;
  fixed_commitments?: z.infer<typeof fixedCommitmentSchema>[];
}) {
  const { data, error } = await db.rpc(fields.origin ? 'create_ai_multi_day_trip_proposal_with_origin' : fields.fixed_commitments?.length ? 'create_ai_multi_day_trip_proposal_with_commitments' : 'create_ai_multi_day_trip_proposal', {
    p_title: fields.title, p_destination_name: fields.destination_name, p_destination_country: fields.destination_country,
    p_destination_timezone: fields.destination_timezone, p_start_date: fields.start_date,
    p_end_date: fields.end_date, p_operations: fields.operations,
    ...(fields.origin ? { p_origin: fields.origin, p_fixed_commitments: fields.fixed_commitments ?? [] } : {}),
    ...(!fields.origin && fields.fixed_commitments?.length ? { p_fixed_commitments: fields.fixed_commitments } : {}),
  })
  mapError(error)
  return parse(data)
}
export async function getNewTripProposal(db: SupabaseClient, userId: string, proposalId: string) {
  const { data, error } = await db.from('ai_new_trip_proposals').select('*').eq('id', proposalId).eq('user_id', userId).maybeSingle()
  mapError(error)
  if (!data) throw new NewTripProposalError('NOT_FOUND')
  return parse(data)
}
export async function applyNewTripProposal(db: SupabaseClient, proposalId: string) {
  const { data, error } = await db.rpc('apply_ai_new_trip_proposal', { p_proposal_id: proposalId })
  mapError(error)
  return parse(data)
}
