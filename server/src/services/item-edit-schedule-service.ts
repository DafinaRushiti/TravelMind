import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { getItinerary, itemSchema, type ItemFields } from './itinerary-service'
import { checkError, TripServiceError } from './trip-service'
import { readJourney } from './journey-service'
import { walkingRoute } from './routing-service'

export class ItemScheduleError extends Error {}
type Stop = { id: string; title: string; start_time: string | null; duration_minutes: number | null; is_fixed?: boolean }
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const clock = (value: number) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
export const reviewedScheduleSchema = z.array(z.object({ id: z.string().uuid(), start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable() }).strict()).min(1).max(200)

export function cascadeItemTimes<T extends Stop>(stops: T[], itemId: string, start: string | null, duration: number | null, legs: number[], completed = new Set<string>()) {
  const index = stops.findIndex(stop => stop.id === itemId)
  if (index < 0) throw new ItemScheduleError('The stop could not be found.')
  if (completed.has(itemId)) throw new ItemScheduleError('This visit is completed. Its time and duration are preserved.')
  if (stops[index].is_fixed && (stops[index].start_time?.slice(0, 5) !== start || stops[index].duration_minutes !== duration)) throw new ItemScheduleError('Unmark this fixed plan before changing its time or duration.')
  if (!start || !duration) throw new ItemScheduleError('Set a start time and duration before adjusting the schedule.')
  const result = stops.map(stop => ({ ...stop }))
  result[index].start_time = start; result[index].duration_minutes = duration
  for (let i = index; i < result.length; i++) {
    const stop = result[i]
    if (i > index && stop.start_time === null && stop.duration_minutes === null) continue
    const previous = result[i - 1]
    if (previous) {
      if (!previous.start_time || !previous.duration_minutes) throw new ItemScheduleError(`Set the start time and duration for ${previous.title} first.`)
      const earliest = minutes(previous.start_time) + previous.duration_minutes + Math.ceil((legs[i - 1] ?? 0) / 60)
      if (i === index && minutes(start) < earliest) throw new ItemScheduleError('This start time overlaps an earlier stop or its walking time.')
      if (i > index && (!stop.start_time || minutes(stop.start_time) < earliest)) {
        if (stop.is_fixed) throw new ItemScheduleError(`This edit conflicts with the fixed plan ${stop.title}. Change the edited visit or review the booking first.`)
        if (completed.has(stop.id)) throw new ItemScheduleError(`This edit conflicts with completed visit ${stop.title}. Its time is preserved.`)
        stop.start_time = clock(earliest)
      }
    }
    if (!stop.start_time || !stop.duration_minutes) throw new ItemScheduleError(`Set a start time and duration for ${stop.title} first.`)
    if (minutes(stop.start_time) + stop.duration_minutes >= 1440) throw new ItemScheduleError('These visits would run past midnight. Shorten the visit or choose another day.')
  }
  return result
}

export async function previewItemSchedule(db: SupabaseClient, userId: string, itemId: string, revision: number, fields: ItemFields) {
  const { data: item, error } = await db.from('trip_items').select('trip_day_id').eq('id', itemId).maybeSingle()
  checkError(error)
  if (!item) throw new TripServiceError('NOT_FOUND')
  const { data: day, error: dayError } = await db.from('trip_days').select('trip_id').eq('id', item.trip_day_id).maybeSingle()
  checkError(dayError)
  if (!day) throw new TripServiceError('NOT_FOUND')
  const itinerary = await getItinerary(db, userId, day.trip_id)
  if (itinerary.trip.revision !== revision) throw new TripServiceError('CONFLICT')
  const stops = itinerary.days.find(value => value.id === item.trip_day_id)!.items
  const { journey } = await readJourney(db, userId, day.trip_id, item.trip_day_id)
  const completed = new Set(Object.entries(journey?.progress ?? {}).filter(([, status]) => status === 'visited' || status === 'skipped').map(([id]) => id))
  const legs = await Promise.all(stops.slice(1).map(async (stop, index) => {
    const previous = stops[index]
    if (previous.place_longitude === null || previous.place_latitude === null || stop.place_longitude === null || stop.place_latitude === null) return null
    const route = await walkingRoute([[previous.place_longitude, previous.place_latitude], [stop.place_longitude, stop.place_latitude]])
    return route.durationSeconds
  }))
  const schedule = cascadeItemTimes(stops, itemId, fields.start_time, fields.duration_minutes, legs.map(leg => leg ?? 0), completed)
  return { schedule: schedule.map(stop => ({ id: stop.id, title: stop.id === itemId ? fields.title : stop.title, start_time: stop.start_time, duration_minutes: stop.duration_minutes, previous_start_time: stops.find(original => original.id === stop.id)!.start_time })), journey_revision: journey?.revision ?? null,
    note: legs.some(leg => leg === null) ? 'Some stops have no map coordinates. Those walking gaps are unverified; allow extra travel time.' : 'Later flexible stops shift only when needed, with Mapbox walking time included. Stop order stays unchanged.' }
}

export async function saveItemSchedule(db: SupabaseClient, userId: string, itemId: string, revision: number, fields: ItemFields, reviewed?: z.infer<typeof reviewedScheduleSchema>) {
  const preview = await previewItemSchedule(db, userId, itemId, revision, fields)
  const schedule = preview.schedule.map(stop => ({ id: stop.id, start_time: stop.start_time?.slice(0, 5) ?? null }))
  if (reviewed && JSON.stringify(schedule) !== JSON.stringify(reviewed)) throw new ItemScheduleError('The schedule changed. Review the updated times before saving.')
  const { data, error } = await db.rpc('update_trip_item_schedule', { p_item_id: itemId, p_expected_revision: revision, p_title: fields.title, p_start_time: fields.start_time, p_duration_minutes: fields.duration_minutes, p_notes: fields.notes, p_schedule: schedule, p_journey_revision: preview.journey_revision })
  if (error?.code === 'PGRST202' || error?.code === '42883') throw new ItemScheduleError('Schedule editing needs the latest database migration. Your itinerary has not changed.')
  if (error?.message.includes('SCHEDULE_')) throw new ItemScheduleError('The itinerary or journey changed. Review the schedule again before saving.')
  checkError(error)
  return { item: itemSchema.parse(data), schedule_note: preview.note }
}
