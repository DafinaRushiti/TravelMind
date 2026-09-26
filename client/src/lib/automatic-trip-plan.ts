import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { VerifiedTripPreview } from '../components/TripDestinationPreview'
import type { DiscoveryPlace } from '../components/TripPlaceDiscovery'
import { initialDayPlanSettings, type DayPlanPreview } from '../components/NewTripDayPreview'

export type AutomaticFixedStop = { day_date: string; place_id: string; start_time: string; duration_minutes: number }

export async function buildAutomaticTripPlan(session: Session, trip: VerifiedTripPreview, interests: string[], pace: 'relaxed' | 'balanced' | 'packed' | null, fixedStops: AutomaticFixedStop[] = [], excludedPlaceIds: string[] = []): Promise<{ places: DiscoveryPlace[]; plans: DayPlanPreview[] }> {
  const selection = { destination_id: trip.destination.id, destination_name: trip.destination.name,
    destination_country: trip.destination.country, start_date: trip.days[0].date,
    end_date: trip.days[trip.days.length - 1].date }
  const choice = await authenticatedRequest<{ places: DiscoveryPlace[]; days: { date: string; place_ids: string[] }[] }>(session, '/api/ai/new-trip/select-places', {
    method: 'POST', body: JSON.stringify({ ...selection, interests, pace, fixed_stops: fixedStops, excluded_place_ids: excludedPlaceIds }),
  })
  const settings = initialDayPlanSettings(interests, pace)
  const plans: DayPlanPreview[] = []
  const selected: DiscoveryPlace[] = []
  for (const day of choice.days) {
    const places = day.place_ids.map(id => choice.places.find(place => place.id === id)).filter((place): place is DiscoveryPlace => Boolean(place))
    if (!places.length) break
    const result = await authenticatedRequest<{ preview: DayPlanPreview }>(session, '/api/ai/new-trip/day-preview', {
      method: 'POST', body: JSON.stringify({ ...selection, day_date: day.date, place_ids: places.map(place => place.id),
        preferences: settings.preferences, constraints: settings.constraints, fixed_stops: fixedStops.filter(stop => stop.day_date === day.date).map(({ place_id, start_time, duration_minutes }) => ({ place_id, start_time, duration_minutes })) }),
    })
    selected.push(...places)
    plans.push(result.preview)
  }
  if (!plans.length) throw new Error('The day plan could not be built. Try Choose with me.')
  return { places: selected, plans }
}
