import { z } from 'zod'
import type { AuthContext } from '../middleware/auth'
import { getItinerary } from './itinerary-service'
import { prepareSavedDayPlan } from './saved-day-planning-service'
import { checkError, TripServiceError } from './trip-service'
import { readJourney } from './journey-service'

const proposalSchema = z.object({ id: z.string().uuid(), trip_id: z.string().uuid(), base_revision: z.number().int(), status: z.enum(['pending', 'applied']), expires_at: z.string(), applied_revision: z.number().int().nullable(), days: z.array(z.unknown()) })
export class SavedPlanProposalError extends Error {
  constructor(public readonly code: 'INVALID' | 'EXPIRED') { super(code) }
}
function parseResult(result: { data: unknown; error: { message: string } | null }) {
  if (result.error?.message === 'SAVED_PLAN_INVALID') throw new SavedPlanProposalError('INVALID')
  if (result.error?.message === 'SAVED_PLAN_EXPIRED') throw new SavedPlanProposalError('EXPIRED')
  checkError(result.error)
  return proposalSchema.parse(result.data)
}
export async function prepareSavedPlanProposal(auth: AuthContext, tripId: string, dayIds: string[], preferences: string, signal?: AbortSignal) {
  const itinerary = await getItinerary(auth.db, auth.userId, tripId)
  if (new Set(dayIds).size !== dayIds.length || dayIds.some(id => !itinerary.days.some(day => day.id === id))) throw new TripServiceError('NOT_FOUND')
  type JourneySnapshot = Pick<NonNullable<Awaited<ReturnType<typeof readJourney>>['journey']>, 'revision' | 'current_item_id' | 'progress'>
  const drafts: (Awaited<ReturnType<typeof prepareSavedDayPlan>> & { journey: JourneySnapshot | null })[] = []
  for (const day of itinerary.days.filter(day => dayIds.includes(day.id))) {
    const { journey } = await readJourney(auth.db, auth.userId, tripId, day.id)
    const draft = await prepareSavedDayPlan(auth, tripId, day.id, preferences, signal, drafts.flatMap(day => day.items.map(item => item.place_id)), dayIds.length, Boolean(journey))
    if (draft.base_revision !== itinerary.trip.revision) throw new TripServiceError('CONFLICT')
    drafts.push({ ...draft, journey: journey ? { revision: journey.revision, current_item_id: journey.current_item_id, progress: journey.progress } : null })
  }
  const stored = parseResult(await auth.db.rpc('create_saved_plan_proposal', { p_trip_id: tripId, p_base_revision: itinerary.trip.revision, p_days: drafts }))
  return { ...stored, days: drafts }
}
export async function applySavedPlanProposal(auth: AuthContext, proposalId: string) {
  return parseResult(await auth.db.rpc('apply_saved_plan_proposal', { p_proposal_id: proposalId }))
}

export async function getSavedPlanProposal(auth: AuthContext, proposalId: string) {
  const result = await auth.db.from('ai_saved_plan_proposals').select('id,trip_id,base_revision,status,expires_at,applied_revision,days').eq('id', proposalId).eq('user_id', auth.userId).maybeSingle()
  checkError(result.error)
  if (!result.data) throw new TripServiceError('NOT_FOUND')
  return proposalSchema.parse(result.data)
}
