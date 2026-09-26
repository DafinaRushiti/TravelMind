import { z } from 'zod'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getItinerary } from './itinerary-service'
import { checkError, TripServiceError } from './trip-service'

export const journeySchema = z.object({ day_id: z.string().uuid(), trip_id: z.string().uuid(), user_id: z.string().uuid(), current_item_id: z.string().uuid().nullable(), progress: z.record(z.enum(['arrived', 'visited', 'skipped'])), revision: z.number().int().nonnegative(), itinerary_revision: z.number().int().nonnegative(), started_at: z.string(), updated_at: z.string() })
export const journeyActionSchema = z.object({ action: z.enum(['start', 'resume', 'arrive', 'visited', 'skip', 'next']), item_id: z.string().uuid().nullable().default(null), expected_revision: z.number().int().nonnegative(), expected_trip_revision: z.number().int().nonnegative() }).strict()
export class JourneyError extends Error { constructor(public readonly code: string) { super(code) } }
export async function readJourney(db: SupabaseClient, userId: string, tripId: string, dayId: string) {
  const itinerary = await getItinerary(db, userId, tripId)
  const day = itinerary.days.find(value => value.id === dayId)
  if (!day) throw new TripServiceError('NOT_FOUND')
  const { data, error } = await db.from('trip_journeys').select('*').eq('trip_id', tripId).eq('day_id', dayId).eq('user_id', userId).maybeSingle()
  if (error?.code === '42P01' || error?.code === 'PGRST205') throw new JourneyError('JOURNEY_SETUP_REQUIRED')
  checkError(error)
  const journey = data ? journeySchema.parse(data) : null
  return { journey, itineraryChanged: Boolean(journey && journey.itinerary_revision !== itinerary.trip.revision), day, trip: itinerary.trip }
}
export async function advanceJourney(db: SupabaseClient, tripId: string, dayId: string, input: z.infer<typeof journeyActionSchema>) {
  const { data, error } = await db.rpc('advance_trip_journey', { p_trip_id: tripId, p_day_id: dayId, p_action: input.action, p_item_id: input.item_id, p_expected_revision: input.expected_revision, p_expected_trip_revision: input.expected_trip_revision })
  if (error?.code === '42883' || error?.code === 'PGRST202') throw new JourneyError('JOURNEY_SETUP_REQUIRED')
  if (error?.message.startsWith('JOURNEY_')) throw new JourneyError(error.message)
  checkError(error)
  return journeySchema.parse(data)
}
