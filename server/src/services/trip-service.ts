import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

export const tripSchema = z.object({
  id: z.string().uuid(), user_id: z.string().uuid(), title: z.string(),
  destination_name: z.string(), destination_country: z.string().nullable(),
  destination_timezone: z.string(), start_date: z.string(), end_date: z.string(),
  status: z.enum(['draft', 'upcoming', 'active', 'completed']),
  revision: z.number().int().nonnegative(), created_at: z.string(), updated_at: z.string(),
})
export type Trip = z.infer<typeof tripSchema>

export class TripServiceError extends Error {
  constructor(public readonly code: 'NOT_FOUND' | 'CONFLICT' | 'INVALID_TRIP' | 'UNAVAILABLE') { super(code) }
}

export function checkError(error: { code?: string; message: string } | null) {
  if (!error) return
  if (error.message === 'TRIP_NOT_FOUND') throw new TripServiceError('NOT_FOUND')
  if (error.message === 'TRIP_CONFLICT' || error.message === 'TRIP_DATE_CONFLICT' || error.message === 'TRIP_POSITION_CONFLICT' || error.code === '23505') throw new TripServiceError('CONFLICT')
  if (['22007', '22008', '23502', '23514', '22P02'].includes(error.code ?? '')) throw new TripServiceError('INVALID_TRIP')
  throw new TripServiceError('UNAVAILABLE')
}

function parseTrip(data: unknown): Trip {
  const parsed = tripSchema.safeParse(data)
  if (!parsed.success) throw new TripServiceError('UNAVAILABLE')
  return parsed.data
}

export interface TripFields {
  title: string; destination_name: string; destination_country: string | null;
  destination_timezone: string; start_date: string; end_date: string;
}

export async function listTrips(db: SupabaseClient, userId: string, page: number) {
  const from = (page - 1) * 50
  const { data, error } = await db.from('trips').select('*').eq('user_id', userId)
    .order('updated_at', { ascending: false }).order('id', { ascending: false }).range(from, from + 50)
  checkError(error)
  if (!Array.isArray(data)) throw new TripServiceError('UNAVAILABLE')
  return { trips: data.slice(0, 50).map(parseTrip), page, hasMore: data.length > 50 }
}

export async function getTrip(db: SupabaseClient, userId: string, id: string) {
  const { data, error } = await db.from('trips').select('*').eq('id', id).eq('user_id', userId).maybeSingle()
  checkError(error)
  if (!data) throw new TripServiceError('NOT_FOUND')
  return parseTrip(data)
}

export async function createTrip(db: SupabaseClient, fields: TripFields) {
  const { data, error } = await db.rpc('create_trip', {
    p_title: fields.title, p_destination_name: fields.destination_name,
    p_destination_country: fields.destination_country, p_destination_timezone: fields.destination_timezone,
    p_start_date: fields.start_date, p_end_date: fields.end_date,
  })
  checkError(error)
  return parseTrip(data)
}

export async function createTripWithDays(db: SupabaseClient, fields: TripFields) {
  const { data, error } = await db.rpc('create_trip_with_days', {
    p_title: fields.title, p_destination_name: fields.destination_name,
    p_destination_country: fields.destination_country, p_destination_timezone: fields.destination_timezone,
    p_start_date: fields.start_date, p_end_date: fields.end_date,
  })
  checkError(error)
  return parseTrip(data)
}

export async function updateTrip(db: SupabaseClient, id: string, expectedRevision: number, fields: TripFields, status: Trip['status']) {
  const { data, error } = await db.rpc('update_trip', {
    p_trip_id: id, p_expected_revision: expectedRevision,
    p_title: fields.title, p_destination_name: fields.destination_name,
    p_destination_country: fields.destination_country, p_destination_timezone: fields.destination_timezone,
    p_start_date: fields.start_date, p_end_date: fields.end_date, p_status: status,
  })
  checkError(error)
  return parseTrip(data)
}

export async function deleteTrip(db: SupabaseClient, id: string, expectedRevision: number) {
  const { data, error } = await db.rpc('delete_trip', { p_trip_id: id, p_expected_revision: expectedRevision })
  checkError(error)
  if (data !== true) throw new TripServiceError('UNAVAILABLE')
}


export async function reviewTripDay(db: SupabaseClient, userId: string, tripId: string, date: string) {
  const trip = await getTrip(db, userId, tripId)
  if (date < trip.start_date || (Date.parse(date) - Date.parse(trip.start_date)) / 86400000 >= 366) throw new TripServiceError('INVALID_TRIP')
  const { data: existing, error } = await db.from('trip_days').select('id').eq('trip_id', tripId).eq('date', date).maybeSingle()
  checkError(error)
  if (existing) throw new TripServiceError('CONFLICT')
  return { trip_id: trip.id, expected_revision: trip.revision, date, old_end_date: trip.end_date, end_date: date > trip.end_date ? date : trip.end_date, extend: date > trip.end_date }
}
export async function addReviewedTripDay(db: SupabaseClient, tripId: string, revision: number, date: string, extend: boolean) {
  const { data, error } = await db.rpc('add_reviewed_trip_day', { p_trip_id: tripId, p_expected_revision: revision, p_date: date, p_extend: extend })
  checkError(error)
  return z.object({ trip: tripSchema, day: z.object({ id: z.string().uuid(), date: z.string(), day_number: z.number().int() }) }).parse(data)
}
