import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { checkError, getTrip, TripServiceError } from './trip-service'
import { getPlaceDetails } from './place-service'
import { resolveDestinationCenter } from './destination-service'
import { nearDestination } from './new-trip-day-service'

export class TripPlaceError extends Error {
  constructor(public readonly code: 'OUTSIDE_DESTINATION') { super(code) }
}

export const daySchema = z.object({
  id: z.string().uuid(), trip_id: z.string().uuid(), date: z.string(),
  day_number: z.number().int().positive(), created_at: z.string(),
})
export const itemSchema = z.object({
  id: z.string().uuid(), trip_day_id: z.string().uuid(), title: z.string(), position: z.number().int().nonnegative(),
  start_time: z.string().nullable(), duration_minutes: z.number().int().positive().nullable(),
  notes: z.string().nullable(), created_at: z.string(), updated_at: z.string(),
  place_provider: z.literal('geoapify').nullable(), external_place_id: z.string().nullable(),
  place_latitude: z.number().nullable(), place_longitude: z.number().nullable(),
  place_category: z.string().nullable(), place_address: z.string().nullable(),
  place_source: z.literal('openstreetmap').nullable(), place_retrieved_at: z.string().nullable(),
  is_fixed: z.boolean().default(false),
})
export type TripDay = z.infer<typeof daySchema>
export type TripItem = z.infer<typeof itemSchema>

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (!result.success) throw new TripServiceError('UNAVAILABLE')
  return result.data
}

export async function getItinerary(db: SupabaseClient, userId: string, tripId: string) {
  const trip = await getTrip(db, userId, tripId)
  const { data: rawDays, error: dayError } = await db.from('trip_days').select('*').eq('trip_id', tripId).order('day_number')
  checkError(dayError)
  const days = parse(z.array(daySchema), rawDays)
  if (days.length === 0) return { trip, days: [] }
  const { data: rawItems, error: itemError } = await db.from('trip_items').select('*').in('trip_day_id', days.map(day => day.id)).order('position')
  checkError(itemError)
  const items = parse(z.array(itemSchema), rawItems)
  return { trip, days: days.map(day => ({ ...day, items: items.filter(item => item.trip_day_id === day.id) })) }
}

export async function createDay(db: SupabaseClient, tripId: string, revision: number, date: string) {
  const { data, error } = await db.rpc('create_trip_day', { p_trip_id: tripId, p_expected_revision: revision, p_date: date })
  checkError(error)
  return parse(daySchema, data)
}
export async function updateDay(db: SupabaseClient, dayId: string, revision: number, date: string) {
  const { data, error } = await db.rpc('update_trip_day', { p_day_id: dayId, p_expected_revision: revision, p_date: date })
  checkError(error)
  return parse(daySchema, data)
}
export async function deleteDay(db: SupabaseClient, dayId: string, revision: number) {
  const { data, error } = await db.rpc('delete_trip_day', { p_day_id: dayId, p_expected_revision: revision })
  checkError(error)
  if (data !== true) throw new TripServiceError('UNAVAILABLE')
}

export interface ItemFields { title: string; start_time: string | null; duration_minutes: number | null; notes: string | null }
export async function createItem(db: SupabaseClient, dayId: string, revision: number, fields: ItemFields) {
  const { data, error } = await db.rpc('create_trip_item', {
    p_day_id: dayId, p_expected_revision: revision, p_title: fields.title,
    p_start_time: fields.start_time, p_duration_minutes: fields.duration_minutes, p_notes: fields.notes,
  })
  checkError(error)
  return parse(itemSchema, data)
}
export async function updateItem(db: SupabaseClient, itemId: string, revision: number, fields: ItemFields) {
  const { data, error } = await db.rpc('update_trip_item', {
    p_item_id: itemId, p_expected_revision: revision, p_title: fields.title,
    p_start_time: fields.start_time, p_duration_minutes: fields.duration_minutes, p_notes: fields.notes,
  })
  checkError(error)
  return parse(itemSchema, data)
}
export async function deleteItem(db: SupabaseClient, itemId: string, revision: number) {
  const { data, error } = await db.rpc('delete_trip_item', { p_item_id: itemId, p_expected_revision: revision })
  checkError(error)
  if (data !== true) throw new TripServiceError('UNAVAILABLE')
}

export async function setItemFixed(db: SupabaseClient, itemId: string, revision: number, isFixed: boolean) {
  const { data, error } = await db.rpc('set_trip_item_fixed', { p_item_id: itemId, p_expected_revision: revision, p_is_fixed: isFixed })
  checkError(error)
  return parse(itemSchema, data)
}

export async function moveItem(db: SupabaseClient, itemId: string, targetDayId: string, targetPosition: number, revision: number) {
  const { data, error } = await db.rpc('move_trip_item', {
    p_item_id: itemId, p_target_day_id: targetDayId,
    p_target_position: targetPosition, p_expected_revision: revision,
  })
  checkError(error)
  return parse(itemSchema, data)
}

export async function addPlaceToDay(db: SupabaseClient, userId: string, dayId: string, revision: number, placeId: string) {
  const { data: day, error: dayError } = await db.from('trip_days').select('trip_id').eq('id', dayId).maybeSingle()
  checkError(dayError)
  if (!day) throw new TripServiceError('NOT_FOUND')
  const trip = await getTrip(db, userId, day.trip_id)
  const details = await getPlaceDetails(placeId)
  const center = await resolveDestinationCenter(trip.destination_name, trip.destination_country, {
    longitude: details.longitude, latitude: details.latitude,
  })
  if (!nearDestination(details, center)) throw new TripPlaceError('OUTSIDE_DESTINATION')
  const { data, error } = await db.rpc('add_place_trip_item', {
    p_day_id: dayId, p_expected_revision: revision,
    p_external_place_id: details.external_place_id, p_name: details.name,
    p_latitude: details.latitude, p_longitude: details.longitude,
    p_category: details.category, p_address: details.address,
  })
  checkError(error)
  return parse(itemSchema, data)
}
