import { originRequest } from '../components/NewTripOriginPicker'
import type { Session } from '@supabase/supabase-js'
import { authenticatedRequest } from '../services/authenticated-api'
import type { VerifiedTripPreview } from '../components/TripDestinationPreview'
import type { DiscoveryPlace } from '../components/TripPlaceDiscovery'
import type { DayPlanPreview, DayPlanSettings } from '../components/NewTripDayPreview'

export async function replaceTripPlace(session: Session, trip: VerifiedTripPreview, current: DayPlanPreview, settings: DayPlanSettings, request: string, excludedPlaceIds: string[] = []) {
  const selection = { destination_id: trip.destination.id, destination_name: trip.destination.name,
    destination_country: trip.destination.country, start_date: trip.days[0].date,
    end_date: trip.days[trip.days.length - 1].date }
  const fixed = current.items.filter(item => item.is_fixed)
  const result = await authenticatedRequest<{ target_place_id: string; replacement: DiscoveryPlace }>(session, '/api/ai/new-trip/replace-place', {
    method: 'POST', body: JSON.stringify({ ...selection, day_date: current.day_date,
      place_ids: current.items.map(item => item.place_id), fixed_place_ids: fixed.map(item => item.place_id), excluded_place_ids: excludedPlaceIds, request }),
  })
  const placeIds = current.items.map(item => item.place_id === result.target_place_id ? result.replacement.id : item.place_id)
  const planned = await authenticatedRequest<{ preview: DayPlanPreview }>(session, '/api/ai/new-trip/day-preview', {
    method: 'POST', body: JSON.stringify({ ...selection, origin: originRequest(trip.origin), day_date: current.day_date, place_ids: placeIds,
      preferences: settings.preferences, constraints: settings.constraints,
      fixed_stops: fixed.map(item => ({ place_id: item.place_id, start_time: item.start_time, duration_minutes: item.duration_minutes })) }),
  })
  return { ...result, preview: planned.preview }
}
